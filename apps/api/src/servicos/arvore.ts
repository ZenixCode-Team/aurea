import { ARVORE_DE_TRIAGEM, montarArvore, type ArvoreDeTriagem, type OpcaoCadastrada, type PerguntaCadastrada } from '@aurea/contratos';
import type { PerguntaCadastrada as LinhaDePergunta } from '@prisma/client';
import { prisma } from '../prisma.js';

/**
 * A árvore efetiva: base em código + o que o admin cadastrou (ADR-006).
 *
 * Sem cache de propósito: é uma consulta indexada por requisição, e cache aqui é o
 * jeito de o admin salvar uma pergunta e o paciente não vê-la sem ninguém entender por quê.
 */
export async function carregarArvore(opcoes: { incluirInativas?: boolean } = {}): Promise<ArvoreDeTriagem> {
  const linhas = await prisma.perguntaCadastrada.findMany({
    where: opcoes.incluirInativas ? {} : { ativa: true },
    orderBy: { ordem: 'asc' },
  });
  return montarArvore(ARVORE_DE_TRIAGEM, linhas.map(linhaParaPergunta), opcoes);
}

export function linhaParaPergunta(linha: LinhaDePergunta): PerguntaCadastrada {
  return {
    campo: linha.campo,
    sintoma: linha.sintoma,
    pergunta: linha.pergunta,
    tipo: linha.tipo,
    ajuda: linha.ajuda,
    unidade: linha.unidade,
    minimo: linha.minimo === null ? null : Number(linha.minimo),
    maximo: linha.maximo === null ? null : Number(linha.maximo),
    casasDecimais: linha.casasDecimais,
    opcoes: (linha.opcoes as OpcaoCadastrada[] | null) ?? null,
    dependeDe:
      linha.dependeDeCampo && linha.dependeDeValor !== null
        ? { campo: linha.dependeDeCampo, valor: linha.dependeDeValor }
        : null,
    ordem: linha.ordem,
    ativa: linha.ativa,
  };
}
