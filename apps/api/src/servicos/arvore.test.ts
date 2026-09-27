import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { linhaParaPergunta } from './arvore.js';

/**
 * `linhaParaPergunta` é pura conversão de tipo (Decimal → number, dependência
 * achatada em duas colunas → objeto), então dá para provar sem banco.
 */
describe('linhaParaPergunta', () => {
  it('converte Decimal, Json e a dependência achatada', () => {
    const p = linhaParaPergunta({
      id: 'x', campo: 'cad_a', sintoma: 'DOR', pergunta: 'Dói ao engolir?', tipo: 'INTEIRO',
      ajuda: null, unidade: null, minimo: new Prisma.Decimal(0), maximo: new Prisma.Decimal(10), casasDecimais: null,
      opcoes: null, dependeDeCampo: 'apresentouDor', dependeDeValor: true, ordem: 3, ativa: true,
      criadaEm: new Date(), criadaPorId: 'u', atualizadaEm: new Date(),
    });
    expect(p).toMatchObject({ minimo: 0, maximo: 10, dependeDe: { campo: 'apresentouDor', valor: true }, ordem: 3 });
  });
});
