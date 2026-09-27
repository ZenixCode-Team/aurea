import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { tratarErro } from './tratador-de-erros.js';
import { conflito, naoEncontrado, requisicaoInvalida } from './erros.js';

/**
 * O tratador de erros, provado nos DOIS sentidos.
 *
 * Um sentido: erro que é do cliente vira 4xx com a informação de que ele precisa.
 * O outro: erro que é do servidor continua 500 com mensagem genérica, sem vazar nada.
 *
 * O segundo sentido é o que costuma ser esquecido. Um tratador generoso demais devolve
 * a mensagem crua do Prisma — que cita tabela, coluna e índice — para quem mandou um
 * corpo torto. Num banco com diagnóstico oncológico, o desenho do schema não é assunto
 * de quem chama a API.
 *
 * Não precisa de banco: o erro do Prisma é construído à mão, que é exatamente o que ele
 * é na prática — um objeto com um código.
 */

function erroDoPrisma(code: string) {
  return new Prisma.PrismaClientKnownRequestError('mensagem crua do Prisma citando a coluna `email` do índice `usuarios_email_key`', {
    code,
    clientVersion: 'teste',
  });
}

describe('tratador de erros', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = Fastify({ logger: false });
    app.setErrorHandler(tratarErro);

    /* `parse` solto: o padrão que existe 45 vezes nas rotas e que devolvia 500. */
    app.get('/parse-solto', async (requisicao) => {
      const schema = z.object({ dias: z.coerce.number().int().min(7).max(365) });
      return schema.parse(requisicao.query);
    });

    app.get('/prisma/:code', async (requisicao) => {
      const { code } = requisicao.params as { code: string };
      throw erroDoPrisma(code);
    });

    app.get('/erro-da-api', async () => {
      throw requisicaoInvalida('Conjunto inválido.', [{ campo: 'versao' }]);
    });
    app.get('/nao-encontrado', async () => {
      throw naoEncontrado();
    });
    app.get('/conflito', async () => {
      throw conflito('Este conjunto já foi validado.');
    });

    /* Falha de verdade do servidor: nada disso pode chegar ao cliente. */
    app.get('/estourou', async () => {
      throw new Error('conexão com mysql://usuario:senha@host recusada');
    });

    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('erro do cliente vira 4xx com o que ele precisa saber', () => {
    it('`parse` solto que falha devolve 400, e não 500', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/parse-solto?dias=9999' });

      expect(resposta.statusCode).toBe(400);
      expect(resposta.json().erro).toBe('Dados de entrada inválidos.');
    });

    it('a resposta diz QUAL campo foi recusado', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/parse-solto?dias=2' });
      const detalhes = resposta.json().detalhes as Array<{ path: unknown[] }>;

      expect(detalhes.some((problema) => problema.path.includes('dias'))).toBe(true);
    });

    it('unicidade violada é 409, não 500', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/prisma/P2002' });
      expect(resposta.statusCode).toBe(409);
    });

    it('linha inexistente em update/delete é 404, não 500', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/prisma/P2025' });
      expect(resposta.statusCode).toBe(404);
    });

    it('chave estrangeira inválida é 400, não 500', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/prisma/P2003' });
      expect(resposta.statusCode).toBe(400);
    });

    it('ErroDaApi continua mandando o status e os detalhes que a rota escolheu', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/erro-da-api' });

      expect(resposta.statusCode).toBe(400);
      expect(resposta.json().erro).toBe('Conjunto inválido.');
      expect(resposta.json().detalhes).toEqual([{ campo: 'versao' }]);
    });

    it('404 e 409 escritos pela rota chegam como escritos', async () => {
      expect((await app.inject({ method: 'GET', url: '/nao-encontrado' })).statusCode).toBe(404);

      const conflitado = await app.inject({ method: 'GET', url: '/conflito' });
      expect(conflitado.statusCode).toBe(409);
      expect(conflitado.json().erro).toBe('Este conjunto já foi validado.');
    });
  });

  describe('erro do servidor continua 500 e não vaza nada', () => {
    it('erro não previsto é 500 com mensagem genérica', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/estourou' });

      expect(resposta.statusCode).toBe(500);
      expect(resposta.json()).toEqual({ erro: 'Erro interno.' });
    });

    it('a senha do banco que estava na mensagem do erro não aparece no corpo', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/estourou' });
      expect(resposta.body).not.toContain('senha');
      expect(resposta.body).not.toContain('mysql');
    });

    it('código de Prisma que NÃO é do cliente (pool estourado) continua 500', async () => {
      const resposta = await app.inject({ method: 'GET', url: '/prisma/P2024' });

      expect(resposta.statusCode).toBe(500);
      expect(resposta.json()).toEqual({ erro: 'Erro interno.' });
    });

    it('a mensagem crua do Prisma nunca chega ao cliente, nem nos casos traduzidos', async () => {
      for (const code of ['P2002', 'P2025', 'P2003', 'P2024']) {
        const resposta = await app.inject({ method: 'GET', url: `/prisma/${code}` });
        expect(resposta.body).not.toContain('usuarios_email_key');
      }
    });
  });
});
