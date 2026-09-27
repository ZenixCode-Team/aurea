/**
 * A rede que não existia.
 *
 * `apps/web` não tinha um único teste, e os cinco defeitos desta leva estavam
 * todos aqui. Cada caso abaixo é um deles, escrito para FALHAR se voltar.
 *
 * As amostras são a resposta REAL da API rodando, copiadas do `curl` — não um
 * mock inventado a partir do tipo. Mock derivado do tipo prova que o tipo é
 * igual a ele mesmo, que é exatamente o que deixou os defeitos passarem.
 */

import { describe, expect, it } from 'vitest';
import {
  adaptarRetornoDoCheckin,
  adaptarSolicitacaoDaFila,
  adaptarSolicitacaoDoPaciente,
  paginaDe,
  retornoDoCheckin,
  solicitacaoDaFila,
  solicitacaoDoPaciente,
} from './contratos-da-api';
import { ehSomenteData, formatarData } from './formato';

/* Resposta real de GET /painel/solicitacoes-de-contato, com o `aguardando` que a
   rota manda junto do envelope. */
const RESPOSTA_DA_FILA = {
  itens: [
    {
      id: '3b931d7b-d999-4d89-a54a-e4ab5b7d569b',
      solicitadaEm: '2026-09-25T20:22:13.818Z',
      sessaoId: null,
      paciente: { id: 'd095a5d3-07f0-440e-8b49-19e62187f396', nome: 'Paciente Dois (fictício)' },
    },
  ],
  proximoCursor: null,
  aguardando: 1,
};

/* Resposta real de GET /paciente/solicitacoes-de-contato. */
const RESPOSTA_DO_PACIENTE = {
  itens: [
    {
      id: '3b931d7b-d999-4d89-a54a-e4ab5b7d569b',
      solicitadaEm: '2026-09-25T20:22:13.818Z',
      atendidaEm: null,
      sessaoId: null,
      atendida: false,
    },
  ],
  proximoCursor: null,
};

describe('fila de contatos do painel', () => {
  it('aceita a resposta real da API, inclusive com campo a mais no envelope', () => {
    expect(paginaDe(solicitacaoDaFila).safeParse(RESPOSTA_DA_FILA).success).toBe(true);
  });

  it('recusa a resposta sem `solicitadaEm` — o campo cuja ausência derrubou a tela', () => {
    const semData = { ...RESPOSTA_DA_FILA.itens[0] } as Record<string, unknown>;
    delete semData.solicitadaEm;
    const resultado = paginaDe(solicitacaoDaFila).safeParse({
      ...RESPOSTA_DA_FILA,
      itens: [{ ...semData, criadaEm: '2026-09-25T20:22:13.818Z' }],
    });
    expect(resultado.success).toBe(false);
  });

  it('entrega `criadaEm` preenchido — sem ele, o `sort` da fila lança TypeError', () => {
    const [primeira] = RESPOSTA_DA_FILA.itens.map(adaptarSolicitacaoDaFila);
    expect(primeira.criadaEm).toBe('2026-09-25T20:22:13.818Z');
    /* A prova do defeito original: era isto que quebrava a página inteira. */
    expect(() => primeira.criadaEm.localeCompare(primeira.criadaEm)).not.toThrow();
  });

  it('não inventa telefone nem motivo quando a API não manda', () => {
    const [primeira] = RESPOSTA_DA_FILA.itens.map(adaptarSolicitacaoDaFila);
    expect(primeira.paciente.telefone).toBeNull();
    expect(primeira.motivo).toBeNull();
  });
});

describe('solicitações do próprio paciente', () => {
  it('aceita a resposta real da API', () => {
    expect(paginaDe(solicitacaoDoPaciente).safeParse(RESPOSTA_DO_PACIENTE).success).toBe(true);
  });

  it('deriva a situação de `atendida`, nos dois sentidos', () => {
    const [aberta] = RESPOSTA_DO_PACIENTE.itens.map(adaptarSolicitacaoDoPaciente);
    expect(aberta.situacao).toBe('ABERTA');

    const atendida = adaptarSolicitacaoDoPaciente({
      ...RESPOSTA_DO_PACIENTE.itens[0],
      atendida: true,
      atendidaEm: '2026-09-25T21:00:00.000Z',
    });
    expect(atendida.situacao).toBe('ATENDIDA');
  });

  it('pedido ATENDIDO não conta como aberto — era o que travava o formulário para sempre', () => {
    const historico = [
      adaptarSolicitacaoDoPaciente({
        ...RESPOSTA_DO_PACIENTE.itens[0],
        atendida: true,
        atendidaEm: '2026-09-25T21:00:00.000Z',
      }),
    ];
    /* A mesma expressão da tela. Com `situacao` indefinido ela casava sempre,
       porque `undefined !== 'ATENDIDA'`, e o paciente nunca mais conseguia pedir
       contato. */
    expect(historico.find((s) => s.situacao !== 'ATENDIDA')).toBeUndefined();
  });

  it('entrega `criadaEm` utilizável por Intl — era `undefined` e lançava RangeError', () => {
    const [primeira] = RESPOSTA_DO_PACIENTE.itens.map(adaptarSolicitacaoDoPaciente);
    expect(() =>
      new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(
        new Date(primeira.criadaEm),
      ),
    ).not.toThrow();
  });
});

/* ==========================================================================
   Datas que a API manda como instante, mas que são dia civil
   ========================================================================== */

describe('dia civil vindo como meia-noite UTC', () => {
  it('não perde um dia na conversão para Brasília', () => {
    /* 🔴 Coluna `@db.Date` sai do Prisma como `T00:00:00.000Z`. Meia-noite em UTC
       é 21h do dia ANTERIOR em São Paulo: "tratamento amanhã" aparecia com a data
       de hoje, e a idade calculada a partir do nascimento saía errada na virada. */
    expect(formatarData('2026-09-26T00:00:00.000Z')).toBe('26/09/2026');
    expect(formatarData('2026-09-26')).toBe('26/09/2026');
  });

  it('não mexe em instante de verdade', () => {
    expect(formatarData('2026-09-26T14:30:00.000Z')).toBe('26/09/2026');
  });

  it('reconhece o dia civil para não imprimir uma hora que ninguém registrou', () => {
    expect(ehSomenteData('2026-09-26T00:00:00.000Z')).toBe(true);
    expect(ehSomenteData('2026-09-26T14:30:00.000Z')).toBe(false);
  });
});

describe('conclusão do check-in', () => {
  /**
   * A resposta REAL da API depois da lei 1, copiada de `POST
   * /triagem/sessoes/:id/respostas`. Repare no que NÃO existe: `resultado`,
   * `situacao`, `explicacao`, `conjuntoDeLimiaresId`.
   */
  const RESPOSTA_REAL = {
    sessaoId: '3f2b1a70-8c4e-4d2f-9a11-5c6d7e8f9a0b',
    estado: 'CONCLUIDA',
    concluidaEm: '2026-09-27T14:32:10.000Z',
    orientacoes: [
      { id: 'or-1', sintoma: 'FEBRE', titulo: 'Febre acima de 38 °C', corpo: 'Procure o serviço hoje.', verbeteId: null },
    ],
    pedeContatoComServico: true,
    enfermagemAvisada: false,
  };

  it('a instrução obedecida é a que o SERVIDOR mandou', () => {
    const adaptado = adaptarRetornoDoCheckin(retornoDoCheckin.parse(RESPOSTA_REAL));
    expect(adaptado.pedeContatoComServico).toBe(true);
  });

  /**
   * O caso que a regressão produzia. Antes, a tela calculava
   * `resultado === 'VERMELHO' || enfermagemAvisada`. Com `resultado` fora da resposta
   * e ninguém de plantão para notificar, isso dava `false`: paciente VERMELHO sem a
   * instrução de procurar o serviço. É o cenário deste caso, e ele agora dá `true`.
   */
  it('vermelho sem enfermagem avisada continua mandando procurar o serviço', () => {
    const adaptado = adaptarRetornoDoCheckin(
      retornoDoCheckin.parse({ ...RESPOSTA_REAL, enfermagemAvisada: false }),
    );
    expect(adaptado.pedeContatoComServico).toBe(true);
  });

  it('o corpo da orientação vira o texto que a tela mostra', () => {
    const adaptado = adaptarRetornoDoCheckin(retornoDoCheckin.parse(RESPOSTA_REAL));
    expect(adaptado.orientacoes[0]).toEqual({
      id: 'or-1',
      titulo: 'Febre acima de 38 °C',
      texto: 'Procure o serviço hoje.',
    });
  });

  /**
   * O sentido contrário: se o servidor parar de mandar a instrução, isto precisa
   * ESTOURAR aqui, e não virar `undefined` numa tela de paciente em quimioterapia.
   * Foi a ausência desta recusa que deixou o defeito passar.
   */
  it('resposta sem `pedeContatoComServico` é recusada, não adivinhada', () => {
    const semAInstrucao: Record<string, unknown> = { ...RESPOSTA_REAL };
    delete semAInstrucao.pedeContatoComServico;

    expect(() => retornoDoCheckin.parse(semAInstrucao)).toThrow();
  });
});
