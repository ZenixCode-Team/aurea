import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { hash } from 'bcryptjs';
import { prisma } from '../prisma.js';
import { ErroDaApi } from '../erros.js';
import { autenticacao } from '../autenticacao/plugin.js';
import { abrirSessao } from '../autenticacao/sessao.js';
import { rotasDeTriagem } from './triagem.js';
import { rotasDoPainel } from './painel.js';

/**
 * LEI 1 DO PRODUTO, provada contra MySQL de verdade.
 *
 *   "O paciente nunca vê cor de risco, nome de regra ou nome de campo. Ele recebe
 *    orientação em português escrita pela equipe."
 *
 * Precisa de banco, então NÃO roda por padrão:
 *
 *   DATABASE_URL="mysql://root@localhost:3306/aurea_prumo" PROVA_DE_BANCO=1 \
 *     pnpm --filter @aurea/api test
 *
 * POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE OLHA O CORPO CRU. A lei estava imposta só
 * no CLIENTE: o tipo do web não tinha campo para classificação, então a tela não
 * desenhava a cor, e `scripts/conformidade.mjs` varre o front. A API mandava tudo —
 * `GET /triagem/sessoes/:id` devolvia a entidade crua do Prisma, e o POST de conclusão
 * devolvia `resultado`, `explicacao`, regras disparadas com nome de campo e valor
 * medido. Meses assim, sem nada acusar, porque ninguém olhava o que saía do servidor.
 *
 * A asserção é sobre a STRING JSON da resposta, não sobre o objeto parseado. É o que
 * atravessa a rede e é o que um segundo cliente vai modelar. Campo aninhado três níveis
 * abaixo escapa de uma asserção por propriedade e não escapa desta.
 *
 * As provas são em DOIS sentidos:
 *   - o paciente NÃO recebe cor, regra, explicação nem metadado de algoritmo;
 *   - a equipe CONTINUA recebendo tudo isso em `/painel/*`. Fechar o vazamento cegando
 *     a enfermagem seria trocar um defeito por outro pior: a lei 2 exige que toda
 *     classificação venha com a regra que a produziu.
 */

const COM_BANCO = process.env.PROVA_DE_BANCO === '1';

const MARCA = 'PROVA_LEI1';
const CPF_DO_PACIENTE = '90000000011';
const EMAIL_DA_ENFERMEIRA = 'prova-lei1-enfermagem@aurea.local';
const SENHA = 'prova-lei1-sem-uso';

/**
 * O que NUNCA pode aparecer no corpo de uma resposta ao paciente.
 *
 * Inclui as três cores, as chaves do motor e os metadados do algoritmo. `justificativa`
 * entra porque é o texto clínico do corte ("Temperatura igual ou acima de 38,5 °C…"),
 * escrito para a equipe defender a regra, não para a pessoa ler sobre si.
 */
const PROIBIDO_AO_PACIENTE = [
  'VERMELHO',
  'AMARELO',
  'CLASSIFICADA',
  'resultado',
  'explicacao',
  'regrasDisparadas',
  'porSintoma',
  'justificativa',
  'valorObservado',
  'classificacao',
  'classificacoes',
  'conjuntoDeLimiaresId',
  'versaoDoConjunto',
  'validadoClinicamente',
  'ajustesDaPolitica',
] as const;

function vazamentosEm(corpo: string): string[] {
  return PROIBIDO_AO_PACIENTE.filter((termo) => corpo.includes(termo));
}

interface Contexto {
  app: FastifyInstance;
  tokenDoPaciente: string;
  tokenDaEnfermeira: string;
  pacienteId: string;
  sessaoArquivadaId: string;
  conjuntoId: string;
}

const contexto = {} as Contexto;

async function montarApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(autenticacao);

  app.setErrorHandler((erro: FastifyError, _requisicao, resposta) => {
    if (erro instanceof ErroDaApi) {
      return resposta.status(erro.status).send({ erro: erro.message, detalhes: erro.detalhes });
    }
    const status = erro.statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return resposta.status(status).send({ erro: erro.message });
    }
    return resposta.status(500).send({ erro: 'Erro interno.' });
  });

  await app.register(rotasDeTriagem);
  await app.register(rotasDoPainel);
  await app.ready();
  return app;
}

async function limparProvaAnterior() {
  const nossos = [{ cpf: CPF_DO_PACIENTE }, { email: EMAIL_DA_ENFERMEIRA }];
  await prisma.logDeAcesso.deleteMany({
    where: {
      OR: [{ usuario: { OR: nossos } }, { paciente: { nome: { startsWith: MARCA } } }],
    },
  });
  await prisma.notificacao.deleteMany({ where: { assunto: { contains: MARCA } } });
  await prisma.usuario.deleteMany({ where: { OR: nossos } });
  await prisma.orientacao.deleteMany({ where: { titulo: { startsWith: MARCA } } });
}

describe.skipIf(!COM_BANCO)('lei 1 — o paciente nunca vê cor de risco', () => {
  beforeAll(async () => {
    await limparProvaAnterior();

    const senhaHash = await hash(SENHA, 10);

    const usuarioDoPaciente = await prisma.usuario.create({
      data: { cpf: CPF_DO_PACIENTE, senhaHash, perfil: 'PACIENTE' },
    });

    const usuarioDaEnfermeira = await prisma.usuario.create({
      data: {
        email: EMAIL_DA_ENFERMEIRA,
        senhaHash,
        perfil: 'PROFISSIONAL',
        permissoes: {
          create: [{ permissao: 'ATENDER_PLANTAO' }, { permissao: 'VER_HISTORICO_DE_PACIENTE' }],
        },
      },
    });

    await prisma.profissional.create({
      data: {
        usuarioId: usuarioDaEnfermeira.id,
        nome: `${MARCA} Enfermeira`,
        funcao: 'ENFERMEIRO',
      },
    });

    const paciente = await prisma.paciente.create({
      data: {
        usuarioId: usuarioDoPaciente.id,
        nome: `${MARCA} Paciente`,
        dataNascimento: new Date('1962-05-04T12:00:00Z'),
        diagnostico: 'Diagnóstico sintético da prova da lei 1',
      },
    });

    /**
     * O conjunto ativo é do ambiente, não da prova: "exatamente um conjunto ativo por
     * vez" é invariante do schema, e criar um segundo aqui quebraria o banco para as
     * outras provas. A prova exige que ele exista — sem conjunto ativo o motor devolve
     * NAO_CLASSIFICADA, não haveria cor nenhuma para vazar, e a prova passaria vazia
     * dizendo que está tudo bem. Falhar aqui é o comportamento correto.
     */
    const conjunto = await prisma.conjuntoDeLimiares.findFirst({ where: { ativo: true } });
    expect(
      conjunto,
      'Nenhum conjunto de limiares ativo no banco. Rode o seed antes: sem ele esta prova ' +
        'não tem classificação para vazar e passaria sem provar nada.',
    ).not.toBeNull();

    /**
     * Sessão ARQUIVADA, montada à mão com a classificação mais grave possível e a
     * explicação no formato exato que o motor grava — inclusive `regrasDisparadas` com
     * nome de campo, valor medido e justificativa clínica. É o pior caso: se
     * `GET /triagem/sessoes/:id` deixar escapar qualquer coisa, escapa aqui.
     */
    const sessaoArquivada = await prisma.sessaoDeTriagem.create({
      data: {
        pacienteId: paciente.id,
        chaveDeIdempotencia: `${MARCA}-arquivada-${Date.now()}`,
        estado: 'CONCLUIDA',
        concluidaEm: new Date(),
        respostas: {
          create: [
            { sintoma: 'FEBRE', campo: 'apresentouFebre', valorBooleano: true },
            { sintoma: 'FEBRE', campo: 'temperaturaMaxima', valorNumerico: 39.4 },
          ],
        },
        classificacoes: {
          create: {
            conjuntoDeLimiaresId: conjunto!.id,
            situacao: 'CLASSIFICADA',
            resultado: 'VERMELHO',
            origem: 'ORIGINAL',
            explicacao: {
              porSintoma: [
                {
                  sintoma: 'FEBRE',
                  classificacao: 'VERMELHO',
                  regrasDisparadas: [
                    {
                      regraId: 'regra-ficticia-da-prova',
                      sintoma: 'FEBRE',
                      campo: 'temperaturaMaxima',
                      valorObservado: 39.4,
                      classificacao: 'VERMELHO',
                      justificativa: 'Temperatura igual ou acima de 38,5 °C (texto da prova).',
                    },
                  ],
                },
              ],
              ajustesDaPolitica: [],
              sintomasNaoRespondidos: ['DOR'],
              diaDoCiclo: 7,
            },
          },
        },
      },
    });

    /* Uma orientação entregue, cadastrada com a cor VERMELHO. O par sintoma + cor é o
       critério da equipe para escolher o texto; a cor não pode sair junto com o texto. */
    const conjuntoDeOrientacoes = await prisma.conjuntoDeOrientacoes.findFirst({
      where: { ativo: true },
    });
    if (conjuntoDeOrientacoes) {
      const orientacao = await prisma.orientacao.create({
        data: {
          conjuntoId: conjuntoDeOrientacoes.id,
          sintoma: 'FEBRE',
          classificacao: 'VERMELHO',
          ordem: 99,
          titulo: `${MARCA} Procure atendimento`,
          corpo: 'Vá ao serviço de saúde hoje. Leve seus documentos.',
        },
      });
      await prisma.orientacaoEntregue.create({
        data: { sessaoId: sessaoArquivada.id, orientacaoId: orientacao.id },
      });
    }

    const app = await montarApp();
    contexto.app = app;
    contexto.pacienteId = paciente.id;
    contexto.sessaoArquivadaId = sessaoArquivada.id;
    contexto.conjuntoId = conjunto!.id;
    /* Sessão aberta direto pelo serviço, como nas outras provas: a rota de login não
       está registrada aqui e o que se prova é o corpo da resposta, não o login. */
    const [sessaoDoPaciente, sessaoDaEnfermeira] = await Promise.all([
      abrirSessao(usuarioDoPaciente.id),
      abrirSessao(usuarioDaEnfermeira.id),
    ]);
    contexto.tokenDoPaciente = sessaoDoPaciente.token;
    contexto.tokenDaEnfermeira = sessaoDaEnfermeira.token;
  }, 60_000);

  afterAll(async () => {
    await contexto.app?.close();
    await limparProvaAnterior();
  });

  const comoPaciente = (url: string) => ({
    method: 'GET' as const,
    url,
    headers: {
      origin: 'http://localhost:3210',
      authorization: `Bearer ${contexto.tokenDoPaciente}`,
    },
  });

  describe('GET /triagem/sessoes/:id — check-in reaberto', () => {
    it('não devolve cor, regra, explicação nem metadado de algoritmo', async () => {
      const r = await contexto.app.inject(
        comoPaciente(`/triagem/sessoes/${contexto.sessaoArquivadaId}`),
      );

      expect(r.statusCode).toBe(200);
      expect(vazamentosEm(r.body)).toEqual([]);
    });

    it('devolve o que é do paciente: as respostas dele, a orientação e a instrução', async () => {
      const r = await contexto.app.inject(
        comoPaciente(`/triagem/sessoes/${contexto.sessaoArquivadaId}`),
      );
      const corpo = r.json() as {
        estado: string;
        respostas: Array<{ campo: string }>;
        orientacoes: Array<Record<string, unknown>>;
        pedeContatoComServico: boolean;
      };

      expect(corpo.estado).toBe('CONCLUIDA');
      expect(corpo.respostas.map((r) => r.campo)).toContain('temperaturaMaxima');
      /* Derivado de VERMELHO: a gravidade vira instrução, nunca cor. */
      expect(corpo.pedeContatoComServico).toBe(true);
      expect(corpo.orientacoes.length).toBeGreaterThan(0);
      /* A cor viajava DENTRO de cada orientação, num tipo chamado
         `OrientacaoParaOPaciente`. Correção que só limpasse o topo deixaria isto. */
      for (const orientacao of corpo.orientacoes) {
        expect(orientacao).not.toHaveProperty('classificacao');
        expect(orientacao).toHaveProperty('titulo');
        expect(orientacao).toHaveProperty('corpo');
      }
    });

    it('continua recusando a sessão de outra pessoa', async () => {
      const deOutra = await prisma.sessaoDeTriagem.findFirst({
        where: { pacienteId: { not: contexto.pacienteId } },
        select: { id: true },
      });
      if (!deOutra) return;

      const r = await contexto.app.inject(comoPaciente(`/triagem/sessoes/${deOutra.id}`));
      expect(r.statusCode).toBe(403);
    });
  });

  describe('POST /triagem/sessoes/:id/respostas — conclusão do check-in', () => {
    it('classifica no servidor e não manda a classificação de volta', async () => {
      const abertura = await contexto.app.inject({
        method: 'POST',
        url: '/triagem/sessoes',
        headers: {
          origin: 'http://localhost:3210',
          authorization: `Bearer ${contexto.tokenDoPaciente}`,
        },
        payload: { chaveDeIdempotencia: crypto.randomUUID() },
      });
      expect(abertura.statusCode).toBe(201);
      const { sessaoId } = abertura.json() as { sessaoId: string };

      const conclusao = await contexto.app.inject({
        method: 'POST',
        url: `/triagem/sessoes/${sessaoId}/respostas`,
        headers: {
          origin: 'http://localhost:3210',
          authorization: `Bearer ${contexto.tokenDoPaciente}`,
        },
        payload: {
          sintomas: [
            {
              sintoma: 'FEBRE',
              respostas: [
                { campo: 'apresentouFebre', valorBooleano: true },
                { campo: 'temperaturaMaxima', valorNumerico: 39.6 },
                { campo: 'usouAntitermico', valorBooleano: false },
              ],
            },
          ],
        },
      });

      expect(conclusao.statusCode).toBe(200);

      /**
       * A prova só vale se houve algo a vazar. O motor tem de ter classificado e gravado
       * a explicação com as regras — é isso que a resposta NÃO pode carregar. Sem esta
       * asserção, um dia em que o motor calasse faria a prova passar sem provar nada.
       */
      const gravada = await prisma.classificacao_.findFirst({
        where: { sessaoId, origem: 'ORIGINAL' },
        select: { situacao: true, resultado: true, explicacao: true },
      });
      expect(gravada, 'o motor não gravou classificação — prova vazia').not.toBeNull();
      expect(gravada!.situacao).toBe('CLASSIFICADA');
      expect(gravada!.resultado).not.toBeNull();
      expect(JSON.stringify(gravada!.explicacao)).toContain('regrasDisparadas');

      /* E nada disso atravessa a rede. */
      expect(vazamentosEm(conclusao.body)).toEqual([]);

      const corpo = conclusao.json() as {
        orientacoes: Array<Record<string, unknown>>;
        pedeContatoComServico: boolean;
      };
      expect(typeof corpo.pedeContatoComServico).toBe('boolean');
      for (const orientacao of corpo.orientacoes) {
        expect(orientacao).not.toHaveProperty('classificacao');
      }
    }, 30_000);
  });

  describe('GET /triagem/historico', () => {
    it('não devolve cor nem explicação', async () => {
      const r = await contexto.app.inject(comoPaciente('/triagem/historico'));
      expect(r.statusCode).toBe(200);
      expect(vazamentosEm(r.body)).toEqual([]);
    });
  });

  describe('o outro sentido — a equipe CONTINUA vendo a cor e a regra', () => {
    it('a enfermagem lê resultado e regras disparadas no histórico do painel', async () => {
      const r = await contexto.app.inject({
        method: 'GET',
        url: `/painel/pacientes/${contexto.pacienteId}/historico`,
        headers: {
          origin: 'http://localhost:3210',
          authorization: `Bearer ${contexto.tokenDaEnfermeira}`,
        },
      });

      expect(r.statusCode).toBe(200);
      /* Exatamente o que o paciente não pode ver. Se um dia esta asserção cair, a
         correção da lei 1 cegou a enfermagem e quebrou a lei 2. */
      expect(r.body).toContain('VERMELHO');
      expect(r.body).toContain('regrasDisparadas');
      expect(r.body).toContain('temperaturaMaxima');
      expect(r.body).toContain('validadoClinicamente');
    });

    it('o paciente não alcança a rota do painel', async () => {
      const r = await contexto.app.inject(
        comoPaciente(`/painel/pacientes/${contexto.pacienteId}/historico`),
      );
      expect(r.statusCode).toBe(403);
    });
  });
});
