import { describe, expect, it } from 'vitest';
import { ARVORE_DE_TRIAGEM } from './sintomas.js';
import { montarArvore } from './perguntas-cadastradas.js';
import { validarContraArvore } from './triagem.js';

const arvore = montarArvore(ARVORE_DE_TRIAGEM, [
  { campo: 'cad_formiga01', sintoma: 'DOR', pergunta: 'Sente formigamento nas mãos?', tipo: 'BOOLEANO', dependeDe: { campo: 'apresentouDor', valor: true }, ordem: 0, ativa: true },
  { campo: 'cad_formiga02', sintoma: 'DOR', pergunta: 'Quanto, de 0 a 10?', tipo: 'INTEIRO', minimo: 0, maximo: 10, dependeDe: { campo: 'cad_formiga01', valor: true }, ordem: 1, ativa: true },
]);

const dorBase = [
  { campo: 'apresentouDor', valorBooleano: true },
  { campo: 'localizacao', valorTexto: 'CABECA' },
  { campo: 'intensidade', valorNumerico: 5 },
];

describe('validarContraArvore com perguntas cadastradas', () => {
  it('aceita envio sem a cadastrada (app com árvore antiga)', () => {
    expect(validarContraArvore({ sintomas: [{ sintoma: 'DOR', respostas: dorBase }] } as never, arvore)).toEqual([]);
  });

  it('aceita a cadastrada respondida e confere faixa', () => {
    const envio = { sintomas: [{ sintoma: 'DOR', respostas: [...dorBase,
      { campo: 'cad_formiga01', valorBooleano: true }, { campo: 'cad_formiga02', valorNumerico: 11 }] }] };
    expect(validarContraArvore(envio as never, arvore)).toEqual([
      expect.objectContaining({ campo: 'cad_formiga02', problema: 'acima do máximo 10' }),
    ]);
  });

  it('recusa cadastrada dependente respondida sem a condição', () => {
    const envio = { sintomas: [{ sintoma: 'DOR', respostas: [...dorBase,
      { campo: 'cad_formiga01', valorBooleano: false }, { campo: 'cad_formiga02', valorNumerico: 3 }] }] };
    expect(validarContraArvore(envio as never, arvore)[0]?.campo).toBe('cad_formiga02');
  });

  it('continua exigindo as perguntas base', () => {
    const envio = { sintomas: [{ sintoma: 'DOR', respostas: [{ campo: 'apresentouDor', valorBooleano: true }] }] };
    expect(validarContraArvore(envio as never, arvore).map((p) => p.campo)).toEqual(['localizacao', 'intensidade']);
  });
});
