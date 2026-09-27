import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  ARVORE_DE_TRIAGEM,
  enviarTriagemSchema,
  iniciarTriagemSchema,
  validarContraArvore,
  type Classificacao,
  type Sintoma,
} from '@aurea/contratos';
import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';
import { conflito, naoEncontrado, requisicaoInvalida, semPermissao } from '../erros.js';
import { exigirPaciente } from '../autenticacao/plugin.js';
import { calcularDiaDoCiclo } from '../tempo.js';
import {
  fatiaDoCursor,
  lerPaginacao,
  montarPagina,
  type ChaveDeOrdenacao,
} from '../servicos/paginacao.js';
import { classificarSessao, cicloAtualDoPaciente } from '../servicos/triagem.js';
import { avisarEnfermagem, entregarOrientacoes } from '../servicos/orientacao.js';
import {
  orientacaoParaOPaciente,
  pedeContatoComServico,
  pedeContatoComServicoArquivado,
} from '../servicos/resposta-ao-paciente.js';

export async function rotasDeTriagem(app: FastifyInstance) {
  const autenticado = { preHandler: (requisicao: Parameters<typeof app.autenticar>[0]) => app.autenticar(requisicao) };

  /**
   * A árvore vem do servidor para que o aplicativo não tenha uma cópia própria das
   * perguntas. Duas listas de perguntas divergem sozinhas, e divergir aqui significa
   * gravar resposta em campo que o motor não lê.
   */
  app.get('/triagem/arvore', async () => ({ sintomas: ARVORE_DE_TRIAGEM }));

  app.post('/triagem/sessoes', autenticado, async (requisicao, resposta) => {
    const pacienteId = exigirPaciente(requisicao);

    const analise = iniciarTriagemSchema.safeParse(requisicao.body);
    if (!analise.success) {
      throw requisicaoInvalida('Dados inválidos.', analise.error.issues);
    }

    const { chaveDeIdempotencia } = analise.data;

    // Reenvio por rede instável devolve a mesma sessão em vez de criar um segundo
    // check-in do mesmo dia — dois check-ins do mesmo dia estragam a série histórica.
    const existente = await prisma.sessaoDeTriagem.findUnique({
      where: { chaveDeIdempotencia },
    });

    if (existente) {
      if (existente.pacienteId !== pacienteId) {
        throw conflito('Chave de idempotência já usada por outra pessoa.');
      }
      return resposta.send({ sessaoId: existente.id, estado: existente.estado, reaproveitada: true });
    }

    const ciclo = await cicloAtualDoPaciente(pacienteId);

    const sessao = await prisma.sessaoDeTriagem.create({
      data: { pacienteId, cicloId: ciclo?.id ?? null, chaveDeIdempotencia },
    });

    return resposta.status(201).send({ sessaoId: sessao.id, estado: sessao.estado, reaproveitada: false });
  });

  app.post('/triagem/sessoes/:id/respostas', autenticado, async (requisicao, resposta) => {
    const pacienteId = exigirPaciente(requisicao);
    const { id } = z.object({ id: z.string().uuid() }).parse(requisicao.params);

    const analise = enviarTriagemSchema.safeParse({ ...(requisicao.body as object), sessaoId: id });
    if (!analise.success) {
      throw requisicaoInvalida('Respostas inválidas.', analise.error.issues);
    }

    const problemas = validarContraArvore(analise.data);
    if (problemas.length > 0) {
      throw requisicaoInvalida('Respostas incoerentes com o questionário.', problemas);
    }

    const sessao = await prisma.sessaoDeTriagem.findUnique({
      where: { id },
      include: { paciente: { select: { nome: true } } },
    });

    if (!sessao) throw naoEncontrado('Sessão de triagem não encontrada.');
    if (sessao.pacienteId !== pacienteId) throw semPermissao('Esta sessão é de outra pessoa.');

    const agora = new Date();

    /**
     * Gravar a resposta crua, fechar a sessão e classificar acontecem numa transação
     * só, com trava na linha da sessão (`FOR UPDATE`).
     *
     * Antes eram três passos soltos, e a conferência de estado era uma leitura sem
     * trava. Dois envios simultâneos na mesma sessão produziam isto, em 7 de 20
     * tentativas: o primeiro gravava 36,2 °C e criava a classificação VERDE; o segundo
     * apagava a resposta do primeiro, gravava 41 °C, calculava VERMELHO, encontrava a
     * classificação ORIGINAL já existente e — corretamente — não a sobrescrevia.
     * Resultado no banco: 41 °C carimbado como VERDE, com `regrasDisparadas: []`. O
     * aplicativo mostrava VERMELHO e o painel da enfermagem, VERDE. E como a
     * classificação ORIGINAL é imutável e não existe rota de reprocessamento, o dado
     * nascia errado e ficava errado.
     *
     * A trava também fecha o segundo defeito, este determinístico: a conferência antiga
     * só barrava `CONCLUIDA`, então uma sessão já fechada como `ABANDONADA` pela
     * varredura aceitava resposta horas depois. O paciente via VERMELHO, a enfermagem
     * era avisada, e no histórico ficava uma sessão sem cor nenhuma com 41 °C ao lado.
     */
    const classificacao = await prisma.$transaction(async (tx) => {
      const travadas = await tx.$queryRaw<Array<{ estado: string }>>`
        SELECT estado FROM sessoes_de_triagem WHERE id = ${id} FOR UPDATE
      `;

      const travada = travadas[0];
      if (!travada) throw naoEncontrado('Sessão de triagem não encontrada.');

      // Qualquer estado que não seja "em andamento" recusa. Sessão concluída não recebe
      // resposta nova, e sessão abandonada precisa de check-in novo — retomar uma
      // sessão que o sistema já deu como encerrada faz três fontes contarem histórias
      // diferentes sobre o mesmo dia.
      if (travada.estado === 'CONCLUIDA') {
        throw conflito('Este check-in já foi concluído.');
      }
      if (travada.estado !== 'EM_ANDAMENTO') {
        throw conflito(
          'Este check-in foi encerrado porque ficou muito tempo parado. Comece um novo.',
        );
      }

      // Regra 2 — a resposta crua é persistida sempre, antes de qualquer classificação.
      await tx.respostaDeSintoma.deleteMany({ where: { sessaoId: id } });
      await tx.respostaDeSintoma.createMany({
        data: analise.data.sintomas.flatMap((sintoma) =>
          sintoma.respostas.map((r) => ({
            sessaoId: id,
            sintoma: sintoma.sintoma,
            campo: r.campo,
            valorNumerico: r.valorNumerico ?? null,
            valorBooleano: r.valorBooleano ?? null,
            valorTexto: r.valorTexto ?? null,
            respondidaEm: agora,
          })),
        ),
      });

      await tx.sessaoDeTriagem.update({
        where: { id },
        data: { estado: 'CONCLUIDA', concluidaEm: agora },
      });

      return classificarSessao(id, { cliente: tx });
    });

    const porSintoma =
      classificacao.situacao === 'CLASSIFICADA'
        ? ((classificacao.explicacao as { porSintoma: Array<{ sintoma: Sintoma; classificacao: Classificacao }> })
            .porSintoma ?? [])
        : [];

    const orientacoes = await entregarOrientacoes(id, pacienteId, porSintoma);

    const avisados =
      classificacao.resultado && classificacao.resultado !== 'VERDE'
        ? await avisarEnfermagem(sessao.paciente.nome, id, classificacao.resultado)
        : 0;

    /**
     * Lei 1. Esta resposta vai para o dispositivo do PACIENTE e por isso NÃO carrega
     * `resultado`, `explicacao`, `situacao` da classificação, `versaoDoConjunto` nem
     * `validadoClinicamente`. Todos os cinco trafegavam até aqui, com as regras
     * disparadas por extenso — nome de campo, valor medido e justificativa clínica.
     *
     * `validadoClinicamente` saiu com o resto porque a obrigação que ele carrega é de
     * quem apresenta A COR: sem cor na tela, a marca não tem o que ressalvar, e "sua
     * avaliação não é clinicamente validada" dita a alguém em quimioterapia é alarme sem
     * conteúdo. A equipe continua recebendo a marca em `/painel/*`, que é onde a cor é
     * mostrada. Se o app do paciente precisar avisar que as orientações são provisórias,
     * isso é campo próprio com texto escrito pela equipe, não metadado de algoritmo.
     *
     * `pedeContatoComServico` é a gravidade virada em instrução, calculada no servidor.
     * `enfermagemAvisada` fica por compatibilidade com o cliente web, que ainda deriva a
     * instrução por conta própria — some quando o front passar a ler o campo derivado.
     */
    return resposta.send({
      sessaoId: id,
      estado: 'CONCLUIDA' as const,
      concluidaEm: agora,
      orientacoes,
      pedeContatoComServico: pedeContatoComServico(classificacao.resultado, avisados),
      enfermagemAvisada: avisados > 0,
    });
  });

  /**
   * Um check-in do próprio paciente, reaberto.
   *
   * Esta rota devolvia `return sessao` — a entidade crua do Prisma, com
   * `classificacoes` inteiras: `resultado`, `situacao`, `explicacao` com as regras
   * disparadas (nome de campo, valor medido, justificativa clínica),
   * `conjuntoDeLimiaresId` e a versão do conjunto. Tudo isso saía do servidor para o
   * dispositivo do paciente a cada abertura. A tela do web nunca desenhou porque o tipo
   * dela não tem os campos, e `conformidade.mjs` varre o front — então o vazamento
   * atravessou meses sem aparecer em lugar nenhum.
   *
   * `exigirPaciente` já garante que NENHUM profissional chega aqui (perfil diferente de
   * PACIENTE toma 403), então não há dois públicos a servir: a rota é do paciente e a
   * projeção é a dele. A equipe lê sessão de triagem por `/painel/pacientes/:id/historico`,
   * com a classificação e a explicação completas.
   *
   * Projeção explícita e não `omit`/`exclude`: campo novo no schema precisa ser incluído
   * à mão para aparecer, em vez de vazar por padrão no dia em que alguém acrescentar uma
   * coluna. É a diferença entre errar por esquecer de esconder e errar por esquecer de
   * mostrar — só a segunda é segura.
   */
  app.get('/triagem/sessoes/:id', autenticado, async (requisicao) => {
    const pacienteId = exigirPaciente(requisicao);
    const { id } = z.object({ id: z.string().uuid() }).parse(requisicao.params);

    const sessao = await prisma.sessaoDeTriagem.findUnique({
      where: { id },
      select: {
        id: true,
        pacienteId: true,
        estado: true,
        iniciadaEm: true,
        concluidaEm: true,
        ciclo: { select: { sessaoRealizadaEm: true } },
        /* As respostas que a própria pessoa deu. `campo` é a chave da pergunta do
           questionário, a mesma que o cliente usou para enviar — é o que ela respondeu,
           não nome de campo de regra de risco. `/triagem/historico` segue o mesmo
           critério. */
        respostas: {
          select: {
            sintoma: true,
            campo: true,
            valorNumerico: true,
            valorBooleano: true,
            valorTexto: true,
            respondidaEm: true,
          },
        },
        orientacoesEntregues: {
          select: {
            entregueEm: true,
            orientacao: {
              select: {
                id: true,
                sintoma: true,
                titulo: true,
                corpo: true,
                verbeteId: true,
              },
            },
          },
        },
        /* A classificação é lida para DERIVAR a instrução, e só o booleano sai daqui.
           `origem: ORIGINAL` porque reprocessamento existe para a pesquisa medir o efeito
           de mudar o corte — o que valeu para a pessoa naquele dia é o original. */
        classificacoes: {
          where: { origem: 'ORIGINAL' },
          orderBy: { calculadaEm: 'desc' },
          take: 1,
          select: { resultado: true },
        },
      },
    });

    if (!sessao) throw naoEncontrado('Sessão de triagem não encontrada.');
    if (sessao.pacienteId !== pacienteId) throw semPermissao('Esta sessão é de outra pessoa.');

    return {
      id: sessao.id,
      estado: sessao.estado,
      iniciadaEm: sessao.iniciadaEm,
      concluidaEm: sessao.concluidaEm,
      diaDoCiclo: sessao.ciclo
        ? calcularDiaDoCiclo(sessao.ciclo.sessaoRealizadaEm, sessao.iniciadaEm)
        : null,
      respostas: sessao.respostas,
      orientacoes: sessao.orientacoesEntregues.map((entrega) =>
        orientacaoParaOPaciente(entrega.orientacao),
      ),
      pedeContatoComServico: pedeContatoComServicoArquivado(
        sessao.classificacoes[0]?.resultado ?? null,
      ),
    };
  });

  /** Últimos check-ins do próprio paciente. */
  /**
   * Histórico do próprio paciente.
   *
   * Esta rota carregava três defeitos, corrigidos juntos porque são o mesmo descuido:
   *
   * 1. **Devolvia array cru.** Todo o resto do sistema devolve `{ itens, proximoCursor }`,
   *    e o aplicativo lê `pagina.itens`. Contra a API real a tela de histórico não
   *    carregava — passava despercebido porque as ondas de frontend rodaram em modo
   *    sintético.
   * 2. **Mandava a classificação para o paciente.** `classificacoes { resultado, situacao }`
   *    atravessava a rede: VERMELHO, AMARELO, VERDE. A tela não desenhava, mas qualquer
   *    devtools mostrava. A lei 1 do produto é imposta POR TIPO justamente para não
   *    depender de a tela lembrar de não mostrar — e aqui o tipo carregava o campo. A
   *    rota nem usava a classificação para nada do que devolvia.
   * 3. **Não mandava as respostas.** O aplicativo monta "o que você relatou naquele dia"
   *    a partir de `respostas`, que não vinham no `include`. Mesmo com o envelope certo,
   *    a tela quebraria na linha seguinte.
   *
   * `diaDoCiclo` é derivado com `calcularDiaDoCiclo` a partir da data da sessão de
   * quimioterapia do ciclo, nunca lido de coluna — é a mesma regra do resto da API, e a
   * conta de calendário mora inteira em `tempo.ts`.
   */
  app.get('/triagem/historico', autenticado, async (requisicao) => {
    const pacienteId = exigirPaciente(requisicao);
    const parametros = lerPaginacao(requisicao.query);

    const chave: ChaveDeOrdenacao = { campo: 'iniciadaEm', direcao: 'desc', tipo: 'data' };
    const fatia = fatiaDoCursor<
      Prisma.SessaoDeTriagemWhereInput,
      Prisma.SessaoDeTriagemOrderByWithRelationInput
    >(chave, parametros);

    const linhas = await prisma.sessaoDeTriagem.findMany({
      where: { pacienteId, ...(fatia.filtro ? { AND: [fatia.filtro] } : {}) },
      orderBy: fatia.ordenacao,
      take: fatia.quantidade,
      select: {
        id: true,
        iniciadaEm: true,
        concluidaEm: true,
        estado: true,
        ciclo: { select: { sessaoRealizadaEm: true } },
        respostas: {
          select: {
            sintoma: true,
            campo: true,
            valorNumerico: true,
            valorBooleano: true,
            valorTexto: true,
          },
        },
      },
    });

    const pagina = montarPagina(linhas, chave, parametros);

    return {
      proximoCursor: pagina.proximoCursor,
      itens: pagina.itens.map((sessao) => ({
        id: sessao.id,
        iniciadaEm: sessao.iniciadaEm,
        concluidaEm: sessao.concluidaEm,
        estado: sessao.estado,
        diaDoCiclo: sessao.ciclo
          ? calcularDiaDoCiclo(sessao.ciclo.sessaoRealizadaEm, sessao.iniciadaEm)
          : null,
        respostas: sessao.respostas,
      })),
    };
  });
}
