/**
 * O que a API REALMENTE devolve, declarado e verificável.
 *
 * Este arquivo existe porque três defeitos da mesma família chegaram à tela em
 * produção local: a rota mandava `solicitadaEm` e o tipo dizia `criadaEm`; a rota
 * mandava `descricao` e o tipo dizia `substancia`. `chamar<T>` fazia `as T`, o
 * TypeScript ficava satisfeito, e a tela quebrava — ou renderizava vazio — só
 * quando existia dado de verdade. Fila vazia nunca entrou no `sort`; paciente sem
 * histórico nunca chegou ao `formatarHora`.
 *
 * Duas decisões de desenho:
 *
 * 1. SCHEMA, não interface. Interface é promessa em tempo de compilação; schema
 *    confere em tempo de execução, que é quando a API diverge.
 *
 * 2. SEM `chamar`, SEM `fetch`, SEM browser. O módulo é puro de propósito: é o
 *    que permite testar os mapeamentos com a resposta real da API gravada como
 *    amostra, sem subir servidor nem navegador.
 */

import { z } from 'zod';
import type { SolicitacaoDeContato, SolicitacaoNaFila } from './tipos';

/** O envelope de paginação em volta de um formato. */
export function paginaDe<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    itens: z.array(item),
    proximoCursor: z.string().nullable(),
  });
}

/* ==========================================================================
   Solicitações de contato — as duas rotas, que têm formatos DIFERENTES
   ========================================================================== */

/** `GET /painel/solicitacoes-de-contato` — o que a enfermagem vê. */
export const solicitacaoDaFila = z.object({
  id: z.string(),
  solicitadaEm: z.string(),
  sessaoId: z.string().nullable(),
  paciente: z.object({
    id: z.string(),
    nome: z.string(),
    telefone: z.string().nullable().optional(),
  }),
});

/** `GET /paciente/solicitacoes-de-contato` — o que o próprio paciente vê. */
export const solicitacaoDoPaciente = z.object({
  id: z.string(),
  solicitadaEm: z.string(),
  atendidaEm: z.string().nullable(),
  sessaoId: z.string().nullable(),
  atendida: z.boolean(),
});

/**
 * A rota da fila filtra por `atendidaEm: null`: o que chega está aberto por
 * construção. O literal sai quando a API passar a mandar a situação.
 *
 * `motivo` é `null` porque a tabela não tem a coluna — o texto que o paciente
 * escreve é aceito pelo POST e descartado. Preencher com outra coisa aqui seria
 * inventar o que a pessoa disse.
 */
export function adaptarSolicitacaoDaFila(
  item: z.infer<typeof solicitacaoDaFila>,
): SolicitacaoNaFila {
  return {
    id: item.id,
    criadaEm: item.solicitadaEm,
    situacao: 'ABERTA',
    atendidaEm: null,
    motivo: null,
    paciente: {
      id: item.paciente.id,
      nome: item.paciente.nome,
      telefone: item.paciente.telefone ?? null,
    },
  };
}

/**
 * Aqui a situação vem de `atendida`, que a rota manda como booleano — e não de
 * um literal: esta rota devolve o histórico inteiro, aberto e fechado.
 *
 * 🔴 Era exatamente o que faltava: sem `situacao`, a tela fazia
 * `find((s) => s.situacao !== 'ATENDIDA')`, `undefined !== 'ATENDIDA'` dava
 * verdadeiro, e um pedido atendido meses atrás travava o formulário para sempre.
 */
export function adaptarSolicitacaoDoPaciente(
  item: z.infer<typeof solicitacaoDoPaciente>,
): SolicitacaoDeContato {
  return {
    id: item.id,
    criadaEm: item.solicitadaEm,
    situacao: item.atendida ? 'ATENDIDA' : 'ABERTA',
    atendidaEm: item.atendidaEm,
    motivo: null,
  };
}

/* ==========================================================================
   Conclusão do check-in — o quarto da mesma família

   Os três primeiros foram nome de campo divergente. Este é pior: o campo saiu da
   resposta DE PROPÓSITO, pela lei 1, e o front continuou derivando a instrução a
   partir dele.

   `chamar<T>` faz `as T`. `retorno.resultado` virou `undefined`, a comparação com
   'VERMELHO' virou `false`, e sobrou só `enfermagemAvisada`. Nada quebrou, nada
   apareceu no typecheck: um paciente classificado VERMELHO num momento sem ninguém
   de plantão para notificar (`avisados === 0`) deixava de ser instruído a procurar o
   serviço. O servidor tinha calculado `pedeContatoComServico: true` e mandado junto.

   A lição, que é a mesma do resto do arquivo: tirar campo de uma resposta é mudança
   de contrato, e contrato que o cliente deriva sozinho quebra em silêncio. O servidor
   manda a INSTRUÇÃO pronta; o cliente lê a instrução.
   ========================================================================== */

export const retornoDoCheckin = z.object({
  sessaoId: z.string(),
  concluidaEm: z.string().optional(),
  orientacoes: z
    .array(
      z.object({
        id: z.string(),
        titulo: z.string(),
        /* A API manda `corpo`; a tela chama de `texto`. Os dois entram porque o modo
           sintético usa o nome da tela. */
        corpo: z.string().optional(),
        texto: z.string().optional(),
      }),
    )
    .default([]),
  /** A gravidade já virada em instrução pelo servidor. É isto que a tela obedece. */
  pedeContatoComServico: z.boolean(),
});

export function adaptarRetornoDoCheckin(cru: z.infer<typeof retornoDoCheckin>) {
  return {
    sessaoId: cru.sessaoId,
    estado: 'CONCLUIDA' as const,
    concluidaEm: cru.concluidaEm ?? new Date().toISOString(),
    orientacoes: cru.orientacoes.map((orientacao) => ({
      id: orientacao.id,
      titulo: orientacao.titulo,
      texto: orientacao.corpo ?? orientacao.texto ?? '',
    })),
    pedeContatoComServico: cru.pedeContatoComServico,
  };
}
