import { describe, expect, it } from 'vitest';
import {
  MINIMO_PARA_PERCENTUAL_CONFIAVEL,
  montarIndicadoresDeToxicidade,
  type OcorrenciaDeSintoma,
  type SessaoNaJanela,
} from './indicadores-de-toxicidade.js';

const HOJE = new Date('2026-09-03T12:00:00.000Z');

function ocorrencia(
  parcial: Partial<OcorrenciaDeSintoma> & { sintoma: OcorrenciaDeSintoma['sintoma'] },
): OcorrenciaDeSintoma {
  return {
    classificacao: 'AMARELO',
    protocolo: 'FOLFOX',
    sessaoId: parcial.quando ?? 's-1',
    quando: '2026-09-01T10:00:00.000Z',
    ...parcial,
  };
}

/**
 * O universo de sessões, que é o denominador por protocolo.
 *
 * Existe como helper separado de `ocorrencia` porque a confusão entre os dois é o defeito
 * que este arquivo passou a cobrir: sessão sem sintoma É uma sessão, e não é ocorrência.
 */
function sessao(sessaoId: string, protocolo: string | null = 'FOLFOX', quando = '2026-09-01T10:00:00.000Z'): SessaoNaJanela {
  return { sessaoId, protocolo, quando };
}

describe('montarIndicadoresDeToxicidade', () => {
  it('calcula a taxa sobre o total de sessões, não sobre as ocorrências', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [
        ocorrencia({ sintoma: 'NAUSEA_VOMITO' }),
        ocorrencia({ sintoma: 'NAUSEA_VOMITO', quando: '2026-09-02T10:00:00.000Z' }),
        ocorrencia({ sintoma: 'DOR' }),
      ],
      10,
      HOJE,
    );

    const nausea = indicadores.taxas.find((t) => t.sintoma === 'NAUSEA_VOMITO');
    /* 2 de 10 sessões = 20%. Se o denominador fossem as 3 ocorrências, daria 66%. */
    expect(nausea?.percentual).toBe(20);
    expect(nausea?.totalDeSessoes).toBe(10);
  });

  /* A regra que impede todo protocolo de aparecer com 100% de tudo. */
  it('não conta sintoma classificado como verde', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [
        ocorrencia({ sintoma: 'DOR', classificacao: 'VERDE' }),
        ocorrencia({ sintoma: 'FEBRE', classificacao: 'VERMELHO' }),
      ],
      10,
      HOJE,
    );

    expect(indicadores.taxas.map((t) => t.sintoma)).toEqual(['FEBRE']);
  });

  it('ignora ocorrência fora da janela de 30 dias', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [
        ocorrencia({ sintoma: 'FEBRE', quando: '2026-06-01T10:00:00.000Z' }),
        ocorrencia({ sintoma: 'DOR' }),
      ],
      10,
      HOJE,
    );

    expect(indicadores.taxas.map((t) => t.sintoma)).toEqual(['DOR']);
  });

  it('ordena os sintomas do mais frequente para o menos', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [
        ocorrencia({ sintoma: 'DOR' }),
        ocorrencia({ sintoma: 'NAUSEA_VOMITO', quando: '2026-08-29T10:00:00.000Z' }),
        ocorrencia({ sintoma: 'NAUSEA_VOMITO', quando: '2026-08-30T10:00:00.000Z' }),
        ocorrencia({ sintoma: 'NAUSEA_VOMITO', quando: '2026-08-31T10:00:00.000Z' }),
      ],
      10,
      HOJE,
    );

    expect(indicadores.taxas[0]?.sintoma).toBe('NAUSEA_VOMITO');
  });

  it('aponta o sintoma mais frequente de cada protocolo', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [
        ocorrencia({ sintoma: 'DIARREIA', protocolo: 'FOLFOX', quando: '2026-09-01T08:00:00.000Z' }),
        ocorrencia({ sintoma: 'DIARREIA', protocolo: 'FOLFOX', quando: '2026-09-02T08:00:00.000Z' }),
        ocorrencia({ sintoma: 'DOR', protocolo: 'FOLFOX', quando: '2026-09-01T09:00:00.000Z' }),
        ocorrencia({ sintoma: 'NAUSEA_VOMITO', protocolo: 'AC-T', quando: '2026-09-01T08:00:00.000Z' }),
      ],
      20,
      HOJE,
      30,
      undefined,
      [
        sessao('2026-09-01T08:00:00.000Z'),
        sessao('2026-09-02T08:00:00.000Z'),
        sessao('2026-09-01T09:00:00.000Z'),
        sessao('2026-09-01T08:00:00.000Z-act', 'AC-T'),
      ],
    );

    const folfox = indicadores.porProtocolo.find((p) => p.protocolo === 'FOLFOX');
    const act = indicadores.porProtocolo.find((p) => p.protocolo === 'AC-T');

    expect(folfox?.sintomaMaisFrequente).toBe('DIARREIA');
    expect(act?.sintomaMaisFrequente).toBe('NAUSEA_VOMITO');
  });

  /* Uma sessão com três sintomas é UMA sessão. Contá-la três vezes inflaria o
     denominador de quem tem paciente mais sintomático. */
  it('conta sessão uma vez só, mesmo com vários sintomas', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [
        ocorrencia({ sintoma: 'DOR', sessaoId: 's-9' }),
        ocorrencia({ sintoma: 'FEBRE', sessaoId: 's-9' }),
        ocorrencia({ sintoma: 'DIARREIA', sessaoId: 's-9' }),
      ],
      10,
      HOJE,
      30,
      undefined,
      [sessao('s-9')],
    );

    expect(indicadores.porProtocolo[0]?.totalDeSessoes).toBe(1);
  });

  /* O outro lado da mesma moeda: duas sessões diferentes no mesmo instante continuam
     sendo duas. É o caso que quebrava quando id e data eram o mesmo campo. */
  it('conta duas sessões distintas mesmo com a mesma data', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [
        ocorrencia({ sintoma: 'DOR', sessaoId: 's-1' }),
        ocorrencia({ sintoma: 'DOR', sessaoId: 's-2' }),
      ],
      10,
      HOJE,
      30,
      undefined,
      [sessao('s-1'), sessao('s-2')],
    );

    expect(indicadores.porProtocolo[0]?.totalDeSessoes).toBe(2);
  });

  it('marca amostra insuficiente em vez de fingir precisão', () => {
    const poucas = montarIndicadoresDeToxicidade(
      [ocorrencia({ sintoma: 'DOR' })],
      3,
      HOJE,
    );
    const bastante = montarIndicadoresDeToxicidade(
      [ocorrencia({ sintoma: 'DOR' })],
      MINIMO_PARA_PERCENTUAL_CONFIAVEL,
      HOJE,
    );

    expect(poucas.amostraSuficiente).toBe(false);
    expect(bastante.amostraSuficiente).toBe(true);
  });

  it('não divide por zero quando não houve sessão', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [ocorrencia({ sintoma: 'DOR' })],
      0,
      HOJE,
    );

    expect(indicadores.taxas[0]?.percentual).toBe(0);
    expect(Number.isNaN(indicadores.taxas[0]?.percentual)).toBe(false);
  });

  it('ignora ocorrência sem protocolo na tabela por protocolo', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [ocorrencia({ sintoma: 'DOR', protocolo: null })],
      10,
      HOJE,
      30,
      undefined,
      [sessao('s-1', null)],
    );

    expect(indicadores.porProtocolo).toHaveLength(0);
    /* Mas continua contando na taxa geral: o sintoma aconteceu. */
    expect(indicadores.taxas).toHaveLength(1);
  });

  it('não quebra com data inválida', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [ocorrencia({ sintoma: 'DOR', quando: 'não é data' })],
      10,
      HOJE,
    );

    expect(indicadores.taxas).toHaveLength(0);
  });
});

/* ==========================================================================
   Série por dia e comparação com a janela anterior

   Entraram para a dashboard poder responder "está melhorando ou piorando?", que
   é a pergunta de quem abre um painel de indicadores e que o agregado sozinho
   não responde. Tudo aqui é DERIVADO das ocorrências que já existiam — nenhum
   número novo foi inventado para a tela ficar bonita.
   ========================================================================== */

describe('série por dia', () => {
  const HOJE = new Date('2026-09-25T12:00:00-03:00');

  function ocorrenciaEm(quando: string): OcorrenciaDeSintoma {
    return {
      sintoma: 'FEBRE',
      classificacao: 'VERMELHO',
      protocolo: 'FOLFOX',
      sessaoId: `s-${quando}`,
      quando,
    };
  }

  it('devolve uma entrada por dia da janela, inclusive os vazios', () => {
    const r = montarIndicadoresDeToxicidade([ocorrenciaEm('2026-09-25T10:00:00-03:00')], 20, HOJE, 7);

    expect(r.serie).toHaveLength(7);
    expect(r.serie.filter((p) => p.ocorrencias === 0)).toHaveLength(6);
  });

  it('vai do mais antigo para o mais recente', () => {
    const r = montarIndicadoresDeToxicidade([], 20, HOJE, 5);
    const dias = r.serie.map((p) => p.dia);

    expect(dias).toEqual([...dias].sort());
    expect(dias.at(-1)).toBe('2026-09-25');
  });

  it('conta a ocorrência no dia LOCAL, não no dia em UTC', () => {
    /* 21h em Brasília é meia-noite do dia seguinte em UTC. `toISOString()`
       jogaria esta ocorrência para 26/09 e a noite inteira do serviço cairia na
       coluna de amanhã. Este projeto já pagou uma correção por bug de fuso. */
    /* `hoje` no fim do dia de propósito: com `hoje` ao meio-dia a ocorrência das
       21h30 cairia fora da janela por ser posterior a ele, e o teste passaria a
       medir a filtragem em vez do fuso. */
    const fimDoDia = new Date('2026-09-25T23:00:00-03:00');
    const r = montarIndicadoresDeToxicidade(
      [ocorrenciaEm('2026-09-25T21:30:00-03:00')],
      20,
      fimDoDia,
      3,
    );

    expect(r.serie.find((p) => p.dia === '2026-09-25')?.ocorrencias).toBe(1);
    expect(r.serie.some((p) => p.dia === '2026-09-26')).toBe(false);
  });
});

describe('janela anterior', () => {
  const HOJE = new Date('2026-09-25T12:00:00-03:00');

  function ocorrenciaEm(quando: string): OcorrenciaDeSintoma {
    return {
      sintoma: 'FEBRE',
      classificacao: 'VERMELHO',
      protocolo: 'FOLFOX',
      sessaoId: `s-${quando}`,
      quando,
    };
  }

  it('conta as ocorrências do período imediatamente anterior', () => {
    const r = montarIndicadoresDeToxicidade(
      [
        /* Janela atual: (15/09 12h → 25/09 12h]. Anterior: (05/09 12h → 15/09 12h].
           As datas ficam no MIOLO de cada intervalo, longe das bordas — teste de
           contagem que também testa borda falha por dois motivos ao mesmo tempo
           e não diz qual. A borda tem teste próprio abaixo. */
        ocorrenciaEm('2026-09-20T10:00:00-03:00'), // dentro da atual
        ocorrenciaEm('2026-09-10T10:00:00-03:00'), // dentro da anterior
        ocorrenciaEm('2026-09-08T10:00:00-03:00'), // dentro da anterior
      ],
      20,
      HOJE,
      10,
      20,
    );

    expect(r.taxas[0]?.ocorrencias).toBe(1);
    expect(r.janelaAnterior.ocorrencias).toBe(2);
  });

  it('as duas janelas não se sobrepõem nem deixam buraco', () => {
    /* Escrevi este teste depois de tropeçar na fronteira ao montar o de cima.
       Uma ocorrência exatamente no instante que separa as duas janelas tem que
       contar UMA vez, e a atual é quem fica com ela — `dentroDaJanela` usa
       `>= limite`, então o instante do corte pertence a quem começa nele. */
    const corte = new Date(HOJE.getTime() - 10 * 24 * 60 * 60 * 1000);
    const r = montarIndicadoresDeToxicidade(
      [ocorrenciaEm(corte.toISOString())],
      20,
      HOJE,
      10,
      20,
    );

    expect(r.taxas[0]?.ocorrencias ?? 0).toBe(1);
    expect(r.janelaAnterior.ocorrencias).toBe(0);
  });

  it('não é comparável quando quem chamou não soube contar a janela anterior', () => {
    const r = montarIndicadoresDeToxicidade([], 20, HOJE, 30);

    expect(r.janelaAnterior.comparavel).toBe(false);
  });

  it('não é comparável quando a janela anterior tem amostra pequena', () => {
    /* Serviço recém-implantado: "de 1 sessão para 40" viraria uma variação com
       cara de descoberta e sem nenhum significado. */
    const r = montarIndicadoresDeToxicidade([], 40, HOJE, 30, 1);

    expect(r.janelaAnterior.comparavel).toBe(false);
  });

  it('é comparável quando os dois lados têm amostra', () => {
    const r = montarIndicadoresDeToxicidade([], 40, HOJE, 30, 38);

    expect(r.janelaAnterior.comparavel).toBe(true);
    expect(r.janelaAnterior.totalDeSessoes).toBe(38);
  });
});

/**
 * O defeito do denominador por protocolo, cercado dos dois lados.
 *
 * O número que a tela mostrava era "Diarreia 9× em 9 sessões" — 100% — porque o
 * denominador saía das OCORRÊNCIAS. Sessão do mesmo protocolo sem nenhum sintoma amarelo
 * ou vermelho não produz ocorrência, e por isso não era contada. O erro apontava sempre
 * para cima, e num painel de toxicidade isso significa alarme onde não há.
 *
 * E não era só o percentual: `amostraSuficiente` usava a mesma base, então um protocolo
 * com 9 sessões sintomáticas entre 40 aparecia como amostra abaixo do corte de 10.
 */
describe('denominador por protocolo', () => {
  const NOVE_OCORRENCIAS = Array.from({ length: 9 }, (_, indice) =>
    ocorrencia({ sintoma: 'DIARREIA', sessaoId: `sessao-com-sintoma-${indice}` }),
  );

  /* 40 sessões do protocolo: as 9 que tiveram diarreia e 31 que não tiveram nada. */
  const QUARENTA_SESSOES = [
    ...Array.from({ length: 9 }, (_, i) => sessao(`sessao-com-sintoma-${i}`)),
    ...Array.from({ length: 31 }, (_, i) => sessao(`sessao-sem-sintoma-${i}`)),
  ];

  it('o denominador é toda sessão do protocolo, não só as que tiveram sintoma', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      NOVE_OCORRENCIAS,
      40,
      HOJE,
      30,
      undefined,
      QUARENTA_SESSOES,
    );

    const folfox = indicadores.porProtocolo.find((p) => p.protocolo === 'FOLFOX');

    expect(folfox?.totalDeSessoes).toBe(40);
    expect(folfox?.ocorrenciasDoMaisFrequente).toBe(9);
  });

  it('amostra suficiente é medida no universo, não nas sintomáticas', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      NOVE_OCORRENCIAS,
      40,
      HOJE,
      30,
      undefined,
      QUARENTA_SESSOES,
    );

    expect(indicadores.porProtocolo[0]?.amostraSuficiente).toBe(true);
  });

  /**
   * O protocolo que não adoeceu ninguém é resposta, não ausência de dado — e é a
   * resposta mais útil que este painel pode dar. Esconder fazia parecer que todo
   * protocolo produz toxicidade.
   */
  it('protocolo com sessões e nenhuma ocorrência aparece, com sintoma nulo', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [],
      12,
      HOJE,
      30,
      undefined,
      Array.from({ length: 12 }, (_, i) => sessao(`s-${i}`, 'CARBO-TAXOL')),
    );

    const carbo = indicadores.porProtocolo.find((p) => p.protocolo === 'CARBO-TAXOL');

    expect(carbo?.totalDeSessoes).toBe(12);
    expect(carbo?.sintomaMaisFrequente).toBeNull();
    expect(carbo?.ocorrenciasDoMaisFrequente).toBe(0);
  });

  /* A janela vale para o denominador também: sessão velha não engorda a base. */
  it('sessão fora da janela não entra no denominador', () => {
    const indicadores = montarIndicadoresDeToxicidade(
      [ocorrencia({ sintoma: 'DOR', sessaoId: 'dentro' })],
      10,
      HOJE,
      30,
      undefined,
      [sessao('dentro'), sessao('fora', 'FOLFOX', '2026-01-05T10:00:00.000Z')],
    );

    expect(indicadores.porProtocolo[0]?.totalDeSessoes).toBe(1);
  });

  /**
   * O sentido contrário: quem não informa o universo não recebe tabela por protocolo.
   * Devolver a conta antiga "só com o que eu tenho" é o que produziu o defeito.
   */
  it('sem a lista de sessões, porProtocolo vem vazio em vez de errado', () => {
    const indicadores = montarIndicadoresDeToxicidade(NOVE_OCORRENCIAS, 40, HOJE);

    expect(indicadores.porProtocolo).toHaveLength(0);
    /* As taxas gerais continuam, porque o universo delas foi informado. */
    expect(indicadores.taxas[0]?.totalDeSessoes).toBe(40);
  });
});
