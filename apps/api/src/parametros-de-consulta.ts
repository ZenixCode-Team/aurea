import { z } from 'zod';

/**
 * Booleano vindo da query string, lido como booleano e não como "string não vazia".
 *
 * POR QUE ESTE ARQUIVO EXISTE. `z.coerce.boolean()` chama `Boolean(valor)`, e em query
 * string TUDO é texto: `Boolean("false")` é `true`, porque a string tem comprimento. O
 * efeito em `GET /painel/intervencoes?incluirResolvidas=false` era o filtro "só as
 * abertas" devolver também as resolvidas — a tela do plantão mostrando pendência
 * encerrada como se ainda estivesse aberta.
 *
 * Nenhum tipo acusa: `z.coerce.boolean()` devolve `boolean`, que é o tipo certo com o
 * valor errado. Só um teste com a string "false" pega.
 *
 * O que é aceito está escrito abaixo, e o que não estiver na lista é recusado com 400 em
 * vez de virar `true` por engano — parâmetro que o cliente escreveu errado precisa dizer
 * que está errado, não escolher um comportamento sozinho.
 */
const VERDADEIROS = ['true', '1', 'sim'] as const;
const FALSOS = ['false', '0', 'nao', 'não'] as const;

export function booleanoDeConsulta(padrao: boolean) {
  return z
    .union([z.boolean(), z.enum([...VERDADEIROS, ...FALSOS])])
    .default(padrao)
    .transform((valor) =>
      typeof valor === 'boolean' ? valor : (VERDADEIROS as readonly string[]).includes(valor),
    );
}
