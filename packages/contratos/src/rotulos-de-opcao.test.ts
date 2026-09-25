/**
 * Toda opção que a tela do paciente oferece tem rótulo escrito em português.
 *
 * POR QUE ESTE TESTE EXISTE
 *
 * A pergunta "Onde dói?" renderizava o identificador cru do contrato. Quem
 * estava com dor via, como opções de toque: `ABDOMINAL`, `BOCA_OU_GARGANTA`,
 * `OSSOS_OU_ARTICULACOES`, `LOCAL_DO_CATETER` — caixa alta, sublinhado no lugar
 * do espaço, sem acento. É a lei inviolável 1 ao pé da letra: o paciente nunca
 * vê cor de risco, nome de regra NEM NOME DE CAMPO.
 *
 * POR QUE AQUI, E NÃO NO `conformidade.mjs`
 *
 * O verificador de conformidade lê o código-fonte com expressão regular, e esta
 * falha é invisível para ele: a tela escrevia `{opcao}`, uma variável em caixa
 * baixa. O identificador só vira texto em tempo de execução, vindo do dado.
 * Nenhuma regra sobre o fonte alcança isso — tentar seria dar a impressão de
 * proteção sem a proteção.
 *
 * O lugar certo é aqui, onde as listas moram: a checagem não é "o texto tal
 * aparece no arquivo tal", é "toda opção declarada tem tradução". Quem
 * acrescentar um local de dor à lista e esquecer o rótulo quebra este teste na
 * mesma execução, antes de qualquer tela existir.
 */

import { describe, expect, it } from 'vitest';
import {
  ARVORE_DE_TRIAGEM,
  ESFORCOS_COM_FALTA_DE_AR,
  LOCAIS_DE_DOR,
  ROTULO_DO_ESFORCO,
  ROTULO_DO_LOCAL_DE_DOR,
} from './sintomas';

/** Os mapas que a tela consulta, na mesma ordem em que ela consulta. */
const ROTULOS: Record<string, string> = { ...ROTULO_DO_LOCAL_DE_DOR, ...ROTULO_DO_ESFORCO };

/** Identificador de contrato: CAIXA_ALTA, com ou sem sublinhado. */
const PARECE_IDENTIFICADOR = /^[A-Z][A-Z0-9_]*$/;

describe('rótulos das opções do questionário', () => {
  it('toda opção da árvore de triagem tem rótulo', () => {
    const semRotulo: string[] = [];

    for (const ramo of ARVORE_DE_TRIAGEM) {
      /* `porta` é a pergunta de entrada do sintoma e `detalhes` são as que ela
         abre. As duas podem ter opções, então as duas entram — varrer só
         `detalhes` deixaria uma porta de opção passar batido no dia em que
         alguém criar uma. */
      for (const campo of [ramo.porta, ...ramo.detalhes]) {
        for (const opcao of campo.opcoes ?? []) {
          if (!ROTULOS[opcao]) semRotulo.push(`${ramo.sintoma}.${campo.campo} → ${opcao}`);
        }
      }
    }

    expect(semRotulo).toEqual([]);
  });

  it('nenhum rótulo é o próprio identificador', () => {
    /* Preencher o mapa com o identificador "para o teste passar" devolveria o
       bug com uma camada a mais. O rótulo tem que ser texto de gente. */
    const crus = Object.entries(ROTULOS)
      .filter(([, rotulo]) => PARECE_IDENTIFICADOR.test(rotulo))
      .map(([chave]) => chave);

    expect(crus).toEqual([]);
  });

  it('as duas listas estão cobertas inteiras', () => {
    /* Cobre o caso do valor que existe na lista e ainda não entrou na árvore:
       ele vai entrar um dia, e o rótulo precisa estar lá antes. */
    expect(LOCAIS_DE_DOR.filter((l) => !ROTULO_DO_LOCAL_DE_DOR[l])).toEqual([]);
    expect(ESFORCOS_COM_FALTA_DE_AR.filter((e) => !ROTULO_DO_ESFORCO[e])).toEqual([]);
  });
});
