import type { Classificacao, Sintoma } from '@aurea/contratos';

/**
 * A lei 1 do produto, escrita em código e num lugar só.
 *
 *   "O paciente nunca vê cor de risco, nome de regra ou nome de campo. Ele recebe
 *    orientação em português escrita pela equipe."
 *
 * POR QUE ESTE ARQUIVO EXISTE. A lei estava guardada no CLIENTE: o tipo
 * `RetornoDoCheckin` do web não tinha campo para classificação, então a tela não
 * conseguia mostrar a cor nem por engano, e `scripts/conformidade.mjs` varre o front. A
 * API, no entanto, mandava tudo: `GET /triagem/sessoes/:id` devolvia a entidade crua com
 * `classificacoes`, e o POST de conclusão devolvia `resultado`, `explicacao` e as regras
 * disparadas com nome de campo e valor observado. O dado sempre chegou ao dispositivo do
 * paciente — só não era desenhado.
 *
 * Isso funcionou enquanto havia UM cliente, escrito por quem conhecia a lei. Deixa de
 * funcionar no instante em que existe um segundo: um app modelado a partir da resposta
 * real põe "VERMELHO" na tela de alguém em quimioterapia com uma linha de código, sem
 * ninguém ter decidido nada.
 *
 * A regra daqui para frente: nenhuma rota que um token de PACIENTE alcança devolve
 * entidade crua do Prisma. Ela devolve o que uma destas funções montar. Quem precisar
 * acrescentar campo passa por aqui, e por `paciente-nao-ve-risco.test.ts`.
 *
 * QUEM PRECISA DA COR continua atendido: a equipe lê `resultado`, `explicacao` e as
 * regras disparadas pelas rotas `/painel/*`, que exigem `ATENDER_PLANTAO` ou
 * `VER_HISTORICO_DE_PACIENTE`. Nada foi removido de lá — a lei 2 (toda classificação vem
 * com a regra que a produziu) é da equipe, não do paciente.
 */

/** Classificação bruta como sai do motor ou do banco. NUNCA vai ao paciente. */
type ClassificacaoBruta = Classificacao | null;

/**
 * Orientação como o paciente recebe: o texto que a equipe escreveu, sem a cor que o
 * motor calculou.
 *
 * `sintoma` fica: é o que a própria pessoa relatou, e a tela agrupa a orientação por
 * ele. `verbeteId` fica: é o link para o texto da biblioteca. O que sai é
 * `classificacao` — a cor estava viajando DENTRO de cada orientação, num objeto cujo
 * tipo se chamava `OrientacaoParaOPaciente`. Uma correção que só limpasse o topo da
 * resposta teria deixado a cor exatamente aqui.
 */
export interface OrientacaoParaOPaciente {
  readonly id: string;
  readonly sintoma: Sintoma;
  readonly titulo: string;
  readonly corpo: string;
  readonly verbeteId: string | null;
}

export function orientacaoParaOPaciente(orientacao: {
  id: string;
  sintoma: string;
  titulo: string;
  corpo: string;
  verbeteId: string | null;
}): OrientacaoParaOPaciente {
  return {
    id: orientacao.id,
    sintoma: orientacao.sintoma as Sintoma,
    titulo: orientacao.titulo,
    corpo: orientacao.corpo,
    verbeteId: orientacao.verbeteId,
  };
}

/**
 * A gravidade virada em INSTRUÇÃO: "procure o serviço hoje", nunca "vermelho".
 *
 * Este booleano é a única coisa derivada do risco que o paciente pode receber, e é
 * derivado NO SERVIDOR de propósito. Antes a conta morava no cliente
 * (`fonte.ts`: `resultado === 'VERMELHO' || enfermagemAvisada`), o que obrigava a
 * mandar `resultado` só para o cliente conseguir fazê-la — a própria razão pela qual a
 * cor trafegava. Trazendo a conta para cá, o campo que vazava deixa de ser necessário.
 *
 * ⚠️ PARIDADE DELIBERADA, NÃO DESCUIDO. A fórmula reproduz exatamente o que o cliente
 * calculava hoje, incluindo o defeito: `avisados` é zero quando NINGUÉM tem
 * `ATENDER_PLANTAO`, e nesse caso um AMARELO não pede contato. Ou seja, a instrução que
 * a pessoa recebe depende de quantas concessões de permissão existem no banco, que não é
 * critério clínico. Não mudei isso aqui porque mudar QUANDO alguém em quimioterapia é
 * mandado procurar atendimento é decisão do João, não minha. A recomendação está na
 * resposta ao MAESTRO.
 */
export function pedeContatoComServico(
  resultado: ClassificacaoBruta,
  avisados: number,
): boolean {
  return resultado === 'VERMELHO' || avisados > 0;
}

/**
 * Reconstrução do mesmo booleano para uma sessão do PASSADO.
 *
 * `avisados` não é persistido — só existe no instante da conclusão. O que sobra no banco
 * é o resultado, e `avisarEnfermagem` dispara para todo resultado diferente de VERDE.
 * Então "não é verde" é a reconstrução mais fiel disponível, e erra para o lado seguro:
 * no caso sem ninguém de plantão, diz para procurar o serviço onde a resposta ao vivo
 * teria calado.
 */
export function pedeContatoComServicoArquivado(resultado: ClassificacaoBruta): boolean {
  return resultado !== null && resultado !== 'VERDE';
}
