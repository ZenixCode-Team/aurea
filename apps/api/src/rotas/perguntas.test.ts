import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { prisma } from '../prisma.js';
import { ErroDaApi } from '../erros.js';
import { autenticacao } from '../autenticacao/plugin.js';
import { abrirSessao } from '../autenticacao/sessao.js';
import { rotasDePerguntas } from './perguntas.js';
import { rotasDeTriagem } from './triagem.js';

/**
 * Prova das rotas `/admin/perguntas` contra MySQL de verdade — mesmo molde de
 * `paciente.test.ts` e `admin-sintomas.test.ts`. Precisa de banco:
 *
 *   DATABASE_URL="mysql://root@localhost:3306/aurea_prumo" PROVA_DE_BANCO=1 \
 *     pnpm --filter @aurea/api test
 *
 * Marca própria (`PROVA_PERGUNTAS`), limpa antes e depois — o banco é compartilhado, e
 * esta prova toca `RegraDeLimiar` do conjunto ATIVO e `SessaoDeTriagem`/
 * `RespostaDeSintoma` de um paciente sintético, então a limpeza cobre as quatro tabelas.
 */

const COM_BANCO = process.env.PROVA_DE_BANCO === '1';

const MARCA = 'PROVA_PERGUNTAS';
const EMAIL_DE_QUEM_EDITA = 'prova-perguntas-edita@aurea.local';
const EMAIL_DA_ENFERMAGEM = 'prova-perguntas-enfermagem@aurea.local';
const CPF_DO_PACIENTE = '90000000099';

interface Contexto {
  app: FastifyInstance;
  tokenDeQuemEdita: string;
  tokenDaEnfermagem: string;
  tokenDoPaciente: string;
}

const contexto = {} as Contexto;

// Campos de PerguntaCadastrada criados durante a prova — apagados no final, um a um,
// em vez de por prefixo: o campo é aleatório (`cad_...`), não carrega a marca.
const camposCriados: string[] = [];

async function montarAppDaProva(): Promise<FastifyInstance> {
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

  await app.register(rotasDePerguntas);
  await app.register(rotasDeTriagem);

  await app.ready();
  return app;
}

/** `Usuario` da prova — email de admin/enfermagem OU cpf do paciente sintético. */
const nossosUsuariosFiltro = {
  OR: [{ email: { in: [EMAIL_DE_QUEM_EDITA, EMAIL_DA_ENFERMAGEM] } }, { cpf: CPF_DO_PACIENTE }],
};

async function limparProvaAnterior() {
  await prisma.regraDeLimiar.deleteMany({ where: { justificativa: { startsWith: MARCA } } });
  await prisma.logDeAcesso.deleteMany({ where: { usuario: nossosUsuariosFiltro } });
  await prisma.sessaoDeTriagem.deleteMany({ where: { paciente: { usuario: { cpf: CPF_DO_PACIENTE } } } });
  await prisma.usuario.deleteMany({ where: nossosUsuariosFiltro });
  await prisma.perguntaCadastrada.deleteMany({ where: { pergunta: { startsWith: MARCA } } });
}

async function criarFixtures() {
  const senhaHash = await hash('prova-perguntas-sem-uso', 10);

  const [usuarioQueEdita, usuarioEnfermagem, usuarioPaciente] = await Promise.all([
    prisma.usuario.create({
      data: {
        email: EMAIL_DE_QUEM_EDITA,
        senhaHash,
        perfil: 'ADMINISTRADOR',
        permissoes: { create: [{ permissao: 'EDITAR_ALGORITMO' }] },
      },
    }),
    prisma.usuario.create({
      data: {
        email: EMAIL_DA_ENFERMAGEM,
        senhaHash,
        perfil: 'PROFISSIONAL',
        permissoes: { create: [{ permissao: 'ATENDER_PLANTAO' }] },
      },
    }),
    prisma.usuario.create({
      data: { cpf: CPF_DO_PACIENTE, senhaHash, perfil: 'PACIENTE' },
    }),
  ]);

  await prisma.paciente.create({
    data: {
      usuarioId: usuarioPaciente.id,
      nome: `${MARCA} Paciente`,
      dataNascimento: new Date('1980-01-01T12:00:00Z'),
      diagnostico: 'Diagnóstico sintético',
    },
  });

  const [sessaoQueEdita, sessaoEnfermagem, sessaoPaciente] = await Promise.all([
    abrirSessao(usuarioQueEdita.id),
    abrirSessao(usuarioEnfermagem.id),
    abrirSessao(usuarioPaciente.id),
  ]);

  Object.assign(contexto, {
    tokenDeQuemEdita: sessaoQueEdita.token,
    tokenDaEnfermagem: sessaoEnfermagem.token,
    tokenDoPaciente: sessaoPaciente.token,
  } satisfies Omit<Contexto, 'app'>);
}

function chamar(
  rota: string,
  token: string | null,
  opcoes: { metodo?: 'GET' | 'POST' | 'PATCH'; corpo?: unknown } = {},
) {
  return contexto.app.inject({
    method: opcoes.metodo ?? 'GET',
    url: rota,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: opcoes.corpo as never,
  });
}

async function limparCamposCriados() {
  if (camposCriados.length === 0) return;
  await prisma.perguntaCadastrada.deleteMany({ where: { campo: { in: camposCriados } } });
}

describe.skipIf(!COM_BANCO)('rotas /admin/perguntas', () => {
  beforeAll(async () => {
    contexto.app = await montarAppDaProva();
    await limparProvaAnterior();
    await criarFixtures();
  }, 60_000);

  afterAll(async () => {
    await prisma.regraDeLimiar.deleteMany({ where: { justificativa: { startsWith: MARCA } } });
    await prisma.logDeAcesso.deleteMany({ where: { usuario: nossosUsuariosFiltro } });
    await prisma.sessaoDeTriagem.deleteMany({ where: { paciente: { usuario: { cpf: CPF_DO_PACIENTE } } } });
    await prisma.usuario.deleteMany({ where: nossosUsuariosFiltro });
    await limparCamposCriados();
  }, 60_000);

  it('cria pergunta de lista e ela aparece na árvore do paciente com rótulos', async () => {
    const criada = await chamar('/admin/perguntas', contexto.tokenDeQuemEdita, {
      metodo: 'POST',
      corpo: {
        sintoma: 'DOR',
        pergunta: `${MARCA} Como está o inchaço da barriga?`,
        tipo: 'OPCAO',
        opcoes: ['Um pouco', 'Muito'],
      },
    });

    expect(criada.statusCode).toBe(201);
    const corpoCriada = criada.json();
    camposCriados.push(corpoCriada.campo);

    expect(corpoCriada.origem).toBe('CADASTRADA');
    expect(corpoCriada.editavel).toBe(true);
    expect(corpoCriada.usadaEmRegraPublicada).toBe(false);
    expect(corpoCriada.dependeDe).toEqual({ campo: 'apresentouDor', valor: true });

    const arvore = await chamar('/triagem/arvore', null);
    expect(arvore.statusCode).toBe(200);

    const corpoArvore = arvore.json();
    const dor = corpoArvore.sintomas.find((s: { sintoma: string }) => s.sintoma === 'DOR');
    const def = dor.detalhes.at(-1);

    expect(def.pergunta).toBe(`${MARCA} Como está o inchaço da barriga?`);
    expect(Object.values(def.rotulosDasOpcoes)).toEqual(['Um pouco', 'Muito']);
    expect(def.dependeDe).toEqual({ campo: 'apresentouDor', valor: true });
  });

  it('a pergunta criada aparece em GET /admin/perguntas, dentro do sintoma DOR', async () => {
    const resposta = await chamar('/admin/perguntas', contexto.tokenDeQuemEdita);
    expect(resposta.statusCode).toBe(200);

    const dor = resposta.json().sintomas.find((s: { sintoma: string }) => s.sintoma === 'DOR');
    const pergunta = dor.perguntas.find((p: { campo: string }) => p.campo === camposCriados[0]);

    expect(pergunta).toBeDefined();
    expect(pergunta.porta).toBe(false);
    expect(pergunta.opcoes).toEqual([
      { valor: expect.any(String), rotulo: 'Um pouco' },
      { valor: expect.any(String), rotulo: 'Muito' },
    ]);
  });

  it('recusa quem não tem EDITAR_ALGORITMO', async () => {
    const resposta = await chamar('/admin/perguntas', contexto.tokenDaEnfermagem, {
      metodo: 'POST',
      corpo: { sintoma: 'FEBRE', pergunta: `${MARCA} Você sentiu calafrios fortes?`, tipo: 'BOOLEANO' },
    });

    expect(resposta.statusCode).toBe(403);
  });

  it('recusa editar pergunta base', async () => {
    const resposta = await chamar('/admin/perguntas/temperaturaMaxima', contexto.tokenDeQuemEdita, {
      metodo: 'PATCH',
      corpo: { pergunta: 'Texto novo' },
    });

    expect(resposta.statusCode).toBe(404);
  });

  it('recusa editar o texto depois de respondida', async () => {
    const criada = await chamar('/admin/perguntas', contexto.tokenDeQuemEdita, {
      metodo: 'POST',
      corpo: {
        sintoma: 'FEBRE',
        pergunta: `${MARCA} Você sentiu tontura ao levantar?`,
        tipo: 'BOOLEANO',
      },
    });
    expect(criada.statusCode).toBe(201);
    const campo = criada.json().campo as string;
    camposCriados.push(campo);

    // Check-in real: responde a porta (FEBRE) e os campos obrigatórios da base, mais o
    // campo cadastrado — pela rota de verdade, como o contexto do Task 7 pede.
    const sessao = await chamar('/triagem/sessoes', contexto.tokenDoPaciente, {
      metodo: 'POST',
      corpo: { chaveDeIdempotencia: randomUUID() },
    });
    expect(sessao.statusCode).toBe(201);
    const sessaoId = sessao.json().sessaoId as string;

    const envio = await chamar(`/triagem/sessoes/${sessaoId}/respostas`, contexto.tokenDoPaciente, {
      metodo: 'POST',
      corpo: {
        sintomas: [
          {
            sintoma: 'FEBRE',
            respostas: [
              { campo: 'apresentouFebre', valorBooleano: true },
              // Abaixo do primeiro corte (37,8 °C) — fica VERDE, sem acionar avisos
              // à enfermagem nem qualquer outro efeito colateral na prova.
              { campo: 'temperaturaMaxima', valorNumerico: 36.5 },
              { campo: 'usouAntitermico', valorBooleano: false },
              { campo, valorBooleano: true },
            ],
          },
        ],
      },
    });
    expect(envio.statusCode).toBe(200);

    const respostaGravada = await prisma.respostaDeSintoma.findFirst({ where: { sessaoId, campo } });
    expect(respostaGravada).not.toBeNull();

    const patch = await chamar(`/admin/perguntas/${campo}`, contexto.tokenDeQuemEdita, {
      metodo: 'PATCH',
      corpo: { pergunta: `${MARCA} Texto trocado depois de respondida` },
    });

    expect(patch.statusCode).toBe(409);
    expect(patch.json().erro).toBe('Esta pergunta já tem 1 respostas. Desative e cadastre outra.');
  });

  it('recusa desativar pergunta usada por regra do conjunto publicado', async () => {
    const criada = await chamar('/admin/perguntas', contexto.tokenDeQuemEdita, {
      metodo: 'POST',
      corpo: {
        sintoma: 'DIARREIA',
        pergunta: `${MARCA} Você sentiu cólica forte?`,
        tipo: 'BOOLEANO',
      },
    });
    expect(criada.statusCode).toBe(201);
    const campo = criada.json().campo as string;
    camposCriados.push(campo);

    const conjuntoAtivo = await prisma.conjuntoDeLimiares.findFirstOrThrow({ where: { ativo: true } });

    await prisma.regraDeLimiar.create({
      data: {
        conjuntoId: conjuntoAtivo.id,
        ordem: 9999,
        sintoma: 'DIARREIA',
        campo,
        operador: 'E_VERDADEIRO',
        classificacao: 'AMARELO',
        justificativa: `${MARCA} regra temporária só para esta prova`,
      },
    });

    const patch = await chamar(`/admin/perguntas/${campo}`, contexto.tokenDeQuemEdita, {
      metodo: 'PATCH',
      corpo: { ativa: false },
    });

    expect(patch.statusCode).toBe(409);
    expect(patch.json().erro).toContain(conjuntoAtivo.versao);
    expect(patch.json().erro).toMatch(/Tire a regra antes de desativar\.$/);
  });
});
