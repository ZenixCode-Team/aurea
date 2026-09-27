import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { hash } from 'bcryptjs';
import { EMOJI_PADRAO_DO_SINTOMA, SINTOMAS } from '@aurea/contratos';
import { prisma } from '../prisma.js';
import { ErroDaApi } from '../erros.js';
import { autenticacao } from '../autenticacao/plugin.js';
import { abrirSessao } from '../autenticacao/sessao.js';
import { rotasDeAdmin } from './admin.js';
import { rotasDeTriagem } from './triagem.js';

/**
 * Prova do emoji do sintoma contra MySQL de verdade — mesmo molde de `paciente.test.ts`.
 * Precisa de banco, então NÃO roda por padrão:
 *
 *   DATABASE_URL="mysql://root@localhost:3306/aurea_prumo" PROVA_DE_BANCO=1 \
 *     pnpm --filter @aurea/api test
 *
 * Marca própria (`PROVA_048`) e limpeza no início, para não acumular no banco
 * compartilhado nem colidir com a prova de `paciente.test.ts`.
 */

const COM_BANCO = process.env.PROVA_DE_BANCO === '1';

const EMAIL_DE_QUEM_EDITA = 'prova048-edita@aurea.local';
const EMAIL_DE_QUEM_SO_LE = 'prova048-le@aurea.local';
const EMAIL_DE_QUEM_NAO_PODE = 'prova048-sem-permissao@aurea.local';

interface Contexto {
  app: FastifyInstance;
  tokenDeQuemEdita: string;
  tokenDeQuemSoLe: string;
  tokenDeQuemNaoPode: string;
}

const contexto = {} as Contexto;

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

  await app.register(rotasDeAdmin);
  await app.register(rotasDeTriagem);

  await app.ready();
  return app;
}

async function limparProvaAnterior() {
  const nossosEmails = {
    email: { in: [EMAIL_DE_QUEM_EDITA, EMAIL_DE_QUEM_SO_LE, EMAIL_DE_QUEM_NAO_PODE] },
  };

  await prisma.logDeAcesso.deleteMany({ where: { usuario: nossosEmails } });
  await prisma.usuario.deleteMany({ where: nossosEmails });
}

/**
 * `ApresentacaoDoSintoma` não é dado da prova (não carrega `MARCA`): são as cinco
 * linhas reais que o check-in do paciente lê. Esta prova PUT nelas para testar a
 * rota, e por isso precisa devolver o estado padrão da migration ao final — senão o
 * próximo `pnpm dev` contra este mesmo banco (compartilhado) mostraria emoji de
 * teste, ou nenhum, na tela real do paciente.
 */
async function restaurarApresentacaoPadrao() {
  await prisma.$transaction(
    SINTOMAS.map((sintoma) =>
      prisma.apresentacaoDoSintoma.upsert({
        where: { sintoma },
        update: { emoji: EMOJI_PADRAO_DO_SINTOMA[sintoma], atualizadoPorId: null },
        create: { sintoma, emoji: EMOJI_PADRAO_DO_SINTOMA[sintoma] },
      }),
    ),
  );
}

async function criarFixtures() {
  const senhaHash = await hash('prova-048-sem-uso', 10);

  const [usuarioQueEdita, usuarioQueSoLe, usuarioSemPermissao] = await Promise.all([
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
        email: EMAIL_DE_QUEM_SO_LE,
        senhaHash,
        perfil: 'ADMINISTRADOR',
        permissoes: { create: [{ permissao: 'GERENCIAR_CADASTROS' }] },
      },
    }),
    prisma.usuario.create({
      data: {
        email: EMAIL_DE_QUEM_NAO_PODE,
        senhaHash,
        perfil: 'ADMINISTRADOR',
        permissoes: { create: [{ permissao: 'ATENDER_PLANTAO' }] },
      },
    }),
  ]);

  const [sessaoQueEdita, sessaoQueSoLe, sessaoSemPermissao] = await Promise.all([
    abrirSessao(usuarioQueEdita.id),
    abrirSessao(usuarioQueSoLe.id),
    abrirSessao(usuarioSemPermissao.id),
  ]);

  Object.assign(contexto, {
    tokenDeQuemEdita: sessaoQueEdita.token,
    tokenDeQuemSoLe: sessaoQueSoLe.token,
    tokenDeQuemNaoPode: sessaoSemPermissao.token,
  } satisfies Omit<Contexto, 'app'>);
}

function chamar(
  rota: string,
  token: string | null,
  opcoes: { metodo?: 'GET' | 'PUT'; corpo?: unknown } = {},
) {
  return contexto.app.inject({
    method: opcoes.metodo ?? 'GET',
    url: rota,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: opcoes.corpo as never,
  });
}

describe.skipIf(!COM_BANCO)('emoji do sintoma', () => {
  beforeAll(async () => {
    contexto.app = await montarAppDaProva();
    await limparProvaAnterior();
    await restaurarApresentacaoPadrao();
    await criarFixtures();
  }, 60_000);

  afterAll(async () => {
    await restaurarApresentacaoPadrao();
  }, 60_000);

  describe('GET /admin/sintomas', () => {
    it('lista os cinco sintomas da árvore, na ordem da árvore, com sugestão de emoji', async () => {
      const resposta = await chamar('/admin/sintomas', contexto.tokenDeQuemEdita);
      expect(resposta.statusCode).toBe(200);

      const corpo = resposta.json();
      expect(corpo.sintomas.map((item: { sintoma: string }) => item.sintoma)).toEqual([
        'FEBRE',
        'DIARREIA',
        'NAUSEA_VOMITO',
        'DOR',
        'FALTA_DE_AR',
      ]);

      const febre = corpo.sintomas[0];
      expect(febre.pergunta).toBe('Você teve febre?');
      expect(febre.emojiSugerido).toBe(EMOJI_PADRAO_DO_SINTOMA.FEBRE);
    });

    it('quem só tem GERENCIAR_CADASTROS também lê (comLeitura aceita as três permissões)', async () => {
      const resposta = await chamar('/admin/sintomas', contexto.tokenDeQuemSoLe);
      expect(resposta.statusCode).toBe(200);
    });

    it('quem não tem nenhuma das três permissões não lê', async () => {
      const resposta = await chamar('/admin/sintomas', contexto.tokenDeQuemNaoPode);
      expect(resposta.statusCode).toBe(403);
    });
  });

  describe('PUT /admin/sintomas/:sintoma/emoji', () => {
    it('grava um emoji válido e devolve o item atualizado', async () => {
      const resposta = await chamar('/admin/sintomas/FEBRE/emoji', contexto.tokenDeQuemEdita, {
        metodo: 'PUT',
        corpo: { emoji: '🤒' },
      });

      expect(resposta.statusCode).toBe(200);
      const corpo = resposta.json();
      expect(corpo.sintoma).toBe('FEBRE');
      expect(corpo.emoji).toBe('🤒');
      expect(corpo.atualizadoEm).not.toBeNull();

      const linha = await prisma.apresentacaoDoSintoma.findUniqueOrThrow({
        where: { sintoma: 'FEBRE' },
      });
      expect(linha.emoji).toBe('🤒');
    });

    it('o emoji gravado aparece em GET /triagem/arvore, no ramo certo', async () => {
      await chamar('/admin/sintomas/DIARREIA/emoji', contexto.tokenDeQuemEdita, {
        metodo: 'PUT',
        corpo: { emoji: '🚽' },
      });

      const resposta = await chamar('/triagem/arvore', null);
      expect(resposta.statusCode).toBe(200);

      const corpo = resposta.json();
      const diarreia = corpo.sintomas.find((ramo: { sintoma: string }) => ramo.sintoma === 'DIARREIA');
      expect(diarreia.emoji).toBe('🚽');
    });

    it('null apaga o emoji configurado', async () => {
      const resposta = await chamar('/admin/sintomas/DIARREIA/emoji', contexto.tokenDeQuemEdita, {
        metodo: 'PUT',
        corpo: { emoji: null },
      });

      expect(resposta.statusCode).toBe(200);
      expect(resposta.json().emoji).toBeNull();
    });

    it('recusa emoji de cor de risco com 400', async () => {
      const resposta = await chamar('/admin/sintomas/DOR/emoji', contexto.tokenDeQuemEdita, {
        metodo: 'PUT',
        corpo: { emoji: '🔴' },
      });

      expect(resposta.statusCode).toBe(400);
      expect(resposta.json().erro).toMatch(/gravidade ou cor de risco/i);
    });

    it('recusa mais de um emoji com 400', async () => {
      const resposta = await chamar('/admin/sintomas/DOR/emoji', contexto.tokenDeQuemEdita, {
        metodo: 'PUT',
        corpo: { emoji: '🤕🤕' },
      });

      expect(resposta.statusCode).toBe(400);
    });

    it('sintoma inexistente devolve 404, não 400', async () => {
      const resposta = await chamar('/admin/sintomas/NAO_EXISTE/emoji', contexto.tokenDeQuemEdita, {
        metodo: 'PUT',
        corpo: { emoji: '🤕' },
      });

      expect(resposta.statusCode).toBe(404);
    });

    it('quem só tem GERENCIAR_CADASTROS não edita — comEdicao exige EDITAR_ALGORITMO', async () => {
      const resposta = await chamar('/admin/sintomas/DOR/emoji', contexto.tokenDeQuemSoLe, {
        metodo: 'PUT',
        corpo: { emoji: '🤕' },
      });

      expect(resposta.statusCode).toBe(403);
    });

    it('registra o acesso de quem editou', async () => {
      const usuario = await prisma.usuario.findUniqueOrThrow({ where: { email: EMAIL_DE_QUEM_EDITA } });

      const acessos = await prisma.logDeAcesso.count({
        where: { usuarioId: usuario.id, acao: 'EDICAO_DE_ALGORITMO' },
      });

      expect(acessos).toBeGreaterThan(0);
    });
  });
});
