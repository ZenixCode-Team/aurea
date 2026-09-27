import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { ErroDaApi } from './erros.js';

/**
 * O tratador de erros da API, num arquivo só e testável sem subir o servidor.
 *
 * POR QUE ELE SAIU DE DENTRO DE `montarServidor`. Enquanto morava lá, a única forma de
 * provar o comportamento era levantar a aplicação inteira — que precisa de banco. Na
 * prática ninguém provou, e ele passou meses devolvendo 500 para erro que é do cliente.
 *
 * A REGRA. Erro previsto vira status previsto. Erro imprevisto vira 500 com mensagem
 * genérica, e o detalhe fica no log: mensagem de erro de banco vazando para o cliente é
 * vazamento de informação, e este banco carrega diagnóstico oncológico.
 */
export function tratarErro(erro: FastifyError, requisicao: FastifyRequest, resposta: FastifyReply) {
  if (erro instanceof ErroDaApi) {
    return resposta.status(erro.status).send({
      erro: erro.message,
      detalhes: erro.detalhes ?? undefined,
    });
  }

  /**
   * Validação que falhou é culpa do cliente, e o cliente precisa saber em qual campo.
   *
   * O código tem 45 chamadas de `schema.parse(...)` soltas nas rotas. `parse` lança
   * `ZodError`, que não tem `statusCode` — então caía no ramo genérico lá embaixo e o
   * cliente recebia "Erro interno." com status 500 por ter digitado um nome de duas
   * letras, ou por mandar `?dias=9999`. Quem chama a API não tinha como distinguir
   * "eu errei" de "o servidor caiu", e a única pista era um log no servidor.
   *
   * Trocar as 45 chamadas por `safeParse` uma a uma trata o sintoma e deixa a próxima
   * escrever `parse` de novo. O piso é aqui: mesmo que alguém esqueça, o cliente recebe
   * 400 com o campo. As rotas que já usam `safeParse` + `requisicaoInvalida` continuam
   * valendo — elas dão uma mensagem melhor, escrita para aquele caso.
   *
   * `issues` vai no corpo porque é sobre o que o PRÓPRIO cliente enviou: nome do campo
   * que ele mandou e por que foi recusado. Não é metadado do banco.
   */
  if (erro instanceof ZodError) {
    return resposta.status(400).send({
      erro: 'Dados de entrada inválidos.',
      detalhes: erro.issues,
    });
  }

  if (erro instanceof Prisma.PrismaClientKnownRequestError) {
    const traduzido = traduzirErroDoPrisma(erro);
    if (traduzido) return resposta.status(traduzido.status).send({ erro: traduzido.mensagem });
  }

  // Erros que o próprio Fastify classifica como culpa do cliente (corpo malformado,
  // limite de requisições) já trazem status e mensagem seguros de repassar.
  const status = erro.statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return resposta.status(status).send({ erro: erro.message });
  }

  // Erro não previsto: o detalhe fica no log do servidor, nunca na resposta.
  requisicao.log.error({ erro }, 'Erro não tratado');
  return resposta.status(500).send({ erro: 'Erro interno.' });
}

/**
 * Os três erros do Prisma que são, na verdade, resposta ao cliente.
 *
 * A mensagem do Prisma NÃO é repassada: ela cita nome de tabela, de coluna e de índice,
 * e isso é desenho interno do banco. O que volta é uma frase nossa. Qualquer outro
 * código (`P1001` sem conexão, `P2024` estouro de pool) continua sendo 500 — é falha do
 * servidor, e o cliente não tem o que fazer com o detalhe.
 */
function traduzirErroDoPrisma(
  erro: Prisma.PrismaClientKnownRequestError,
): { status: number; mensagem: string } | null {
  switch (erro.code) {
    /* Unicidade violada. As rotas que têm uma frase melhor ("Já existe protocolo com
       este nome") tratam antes e nem chegam aqui; este é o piso para as que esquecem. */
    case 'P2002':
      return { status: 409, mensagem: 'Já existe um registro com este valor.' };

    /* `update`/`delete` de linha que não existe. Semanticamente é 404, e vinha como 500
       toda vez que alguém apagava duas abas abertas no mesmo registro. */
    case 'P2025':
      return { status: 404, mensagem: 'Recurso não encontrado.' };

    /* Chave estrangeira: o cliente mandou um id que não aponta para nada, ou tentou
       remover algo que ainda é referido. */
    case 'P2003':
      return { status: 400, mensagem: 'Referência inválida: o registro apontado não existe.' };

    default:
      return null;
  }
}
