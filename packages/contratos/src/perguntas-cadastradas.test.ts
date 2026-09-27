import { describe, expect, it } from 'vitest';
import {
  ARVORE_DE_TRIAGEM,
  buscarCampo,
  buscarRamo,
  ROTULO_DO_ESFORCO,
  ROTULO_DO_LOCAL_DE_DOR,
} from './sintomas.js';
import {
  gerarCampoCadastrado,
  montarArvore,
  validarNovaPergunta,
  type PerguntaCadastrada,
} from './perguntas-cadastradas.js';

const inchaco: PerguntaCadastrada = {
  campo: 'cad_abc1234567',
  sintoma: 'DOR',
  pergunta: 'A barriga está inchada?',
  tipo: 'OPCAO',
  opcoes: [
    { valor: 'op_aaaaaaaa', rotulo: 'Um pouco' },
    { valor: 'op_bbbbbbbb', rotulo: 'Muito' },
  ],
  dependeDe: { campo: 'apresentouDor', valor: true },
  ordem: 10,
  ativa: true,
};

describe('montarArvore', () => {
  it('acrescenta a cadastrada ao fim dos detalhes do sintoma, sem tocar a base', () => {
    const arvore = montarArvore(ARVORE_DE_TRIAGEM, [inchaco]);
    const dor = buscarRamo('DOR', arvore);
    expect(dor.detalhes.at(-1)?.campo).toBe('cad_abc1234567');
    expect(buscarRamo('DOR').detalhes).toHaveLength(2); // base intacta
  });

  it('marca origem, torna opcional e converte opções em valores + rótulos', () => {
    const def = buscarCampo('DOR', 'cad_abc1234567', montarArvore(ARVORE_DE_TRIAGEM, [inchaco]));
    expect(def).toMatchObject({
      origem: 'CADASTRADA',
      obrigatoria: false,
      opcoes: ['op_aaaaaaaa', 'op_bbbbbbbb'],
      rotulosDasOpcoes: { op_aaaaaaaa: 'Um pouco', op_bbbbbbbb: 'Muito' },
    });
  });

  it('ordena cadastradas por ordem e omite inativas, salvo se pedido', () => {
    const b = { ...inchaco, campo: 'cad_b', ordem: 1 };
    const inativa = { ...inchaco, campo: 'cad_c', ordem: 0, ativa: false };
    const campos = (a: ReturnType<typeof montarArvore>) =>
      buscarRamo('DOR', a).detalhes.map((d) => d.campo);
    expect(campos(montarArvore(ARVORE_DE_TRIAGEM, [inchaco, b, inativa]))).toEqual([
      'localizacao', 'intensidade', 'cad_b', 'cad_abc1234567',
    ]);
    expect(campos(montarArvore(ARVORE_DE_TRIAGEM, [inativa], { incluirInativas: true }))).toContain('cad_c');
  });

  it('a base traz rótulo de toda opção fechada', () => {
    const local = buscarCampo('DOR', 'localizacao');
    expect(local?.rotulosDasOpcoes?.ABDOMINAL).toBe('Barriga');
    for (const opcao of local?.opcoes ?? []) expect(local?.rotulosDasOpcoes?.[opcao]).toBeTruthy();
  });

  it('escreve pro paciente, nunca em termo de prontuário ou identificador cru (ADR-002, lei 1)', () => {
    expect(ROTULO_DO_ESFORCO.EM_REPOUSO).toBe('Mesmo parado, sem fazer esforço');
    for (const rotulo of [...Object.values(ROTULO_DO_LOCAL_DE_DOR), ...Object.values(ROTULO_DO_ESFORCO)]) {
      expect(rotulo.toLowerCase()).not.toContain('repouso');
      expect(rotulo).not.toContain('_');
    }
  });
});

describe('gerarCampoCadastrado', () => {
  it('gera chave estável e distinguível da base', () => {
    expect(gerarCampoCadastrado()).toMatch(/^cad_[a-z0-9]{10}$/);
  });
});

describe('validarNovaPergunta', () => {
  const ok = { sintoma: 'FEBRE', pergunta: 'Você sentiu calafrios?', tipo: 'BOOLEANO' } as const;
  it('aceita pergunta simples', () => expect(validarNovaPergunta(ok, ARVORE_DE_TRIAGEM)).toEqual([]));
  it('recusa pergunta curta demais', () =>
    expect(validarNovaPergunta({ ...ok, pergunta: 'Oi?' }, ARVORE_DE_TRIAGEM)).toContain('Escreva a pergunta com pelo menos 8 letras.'));
  it('lista exige de 2 a 12 opções distintas', () => {
    expect(validarNovaPergunta({ ...ok, tipo: 'OPCAO', opcoes: ['Sim'] }, ARVORE_DE_TRIAGEM)).toContain('Uma lista precisa de 2 a 12 opções.');
    expect(validarNovaPergunta({ ...ok, tipo: 'OPCAO', opcoes: ['A', 'a '] }, ARVORE_DE_TRIAGEM)).toContain('Há opções repetidas.');
  });
  it('número exige mínimo menor que máximo', () =>
    expect(validarNovaPergunta({ ...ok, tipo: 'NUMERICO', minimo: 5, maximo: 5 }, ARVORE_DE_TRIAGEM)).toContain('O mínimo precisa ser menor que o máximo.'));
  it('dependência só de pergunta de sim ou não do mesmo sintoma', () => {
    expect(validarNovaPergunta({ ...ok, dependeDe: { campo: 'temperaturaMaxima', valor: true } }, ARVORE_DE_TRIAGEM))
      .toContain('Só dá para condicionar a uma pergunta de sim ou não deste sintoma.');
    expect(validarNovaPergunta({ ...ok, dependeDe: { campo: 'apresentouDor', valor: true } }, ARVORE_DE_TRIAGEM))
      .toContain('Só dá para condicionar a uma pergunta de sim ou não deste sintoma.');
  });
  it('pergunta que não depende de nada ainda assim só aparece com a porta aberta', () => {
    // documenta a regra: sem dependeDe explícito, a API grava dependeDe = porta/true (Task 7)
    expect(validarNovaPergunta(ok, ARVORE_DE_TRIAGEM)).toEqual([]);
  });
});
