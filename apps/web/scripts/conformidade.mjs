/**
 * Verificador das leis invioláveis do sistema AUREA.
 *
 * Existe porque as duas primeiras leis são clínicas, não estéticas: quebrá-las é
 * dano ao paciente, não deslize de estilo. Revisão por leitura humana falha em
 * arquivo 30; isto não falha.
 *
 * Uso: node scripts/conformidade.mjs
 * Sai com código 1 se qualquer lei for violada.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const RAIZ = new URL('..', import.meta.url).pathname;
const FONTE = join(RAIZ, 'src');

/**
 * Comentários explicam as proibições — são o único lugar onde os termos podem
 * aparecer, então eles saem antes da verificação.
 *
 * O comentário de bloco vira as MESMAS QUEBRAS DE LINHA que ocupava, e não
 * vazio. Apagá-lo por inteiro encurta o arquivo e desloca a numeração de tudo
 * que vem depois: a primeira violação que este verificador apontou caiu numa
 * linha de `import`, dezenas de linhas acima do problema real. Verificador que
 * aponta a linha errada custa mais tempo do que economiza, e ensina o time a não
 * confiar nele.
 */
function semComentarios(texto) {
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, (bloco) => '\n'.repeat((bloco.match(/\n/g) ?? []).length))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const LEIS = [
  {
    nome: 'Lei 2 — o paciente não vê cor de risco',
    escopo: /^src\/app\/app\//,
    proibido: [
      { padrao: /\bSeloDeRisco\b/, motivo: 'selo de classificação importado no app do paciente' },
      { padrao: /--color-risco-/, motivo: 'token da escala de risco usado no app do paciente' },
      { padrao: /\bClassificacao\b/, motivo: 'tipo de classificação usado no app do paciente' },
      { padrao: /\bregrasDisparadas\b/, motivo: 'explicação por regra exposta ao paciente' },
      /* O app do paciente passou a usar `CartaoDeIndicador`, que aceita `tom` para os
         contadores da escala no painel da equipe. O token de risco mora no componente,
         não na tela — então a regra do `--color-risco-` acima não pegaria um
         `tom="vermelho"` escrito aqui. Esta pega. `Aviso tom="grave"` continua livre:
         "grave" é gravidade de mensagem, não classificação clínica. */
      {
        padrao: /\btom=\{?["']?(verde|amarelo|vermelho|silencio)\b/,
        motivo: 'indicador com tom da escala de risco no app do paciente',
      },
    ],
  },
  {
    /**
     * O vão que deixou passar uma barra de progresso VERDE no app do paciente.
     *
     * A Lei 2 acima varre `src/app/app/`, que é onde as telas do paciente moram.
     * Mas a cor não estava numa tela: estava em `BarraDeProgresso`, dentro de
     * `componentes/sistema/painel.tsx` — um componente compartilhado, escrito com
     * `--color-sage` na mão. A tela do paciente importava o componente limpo, o
     * componente trazia a cor clínica junto, e nenhuma das regras olhava para lá.
     *
     * Por que `sage` e não `--color-risco-verde`: são dois tokens para o mesmo
     * significado. `--color-risco-verde` é a faixa no painel; `--color-sage` é a
     * mesma faixa na paleta de marca, e o próprio `globals.css` avisa em caixa
     * alta que ela é COR CLÍNICA e que por isso não acompanhou a virada do fundo
     * da marca para o azul.
     *
     * O escopo é `componentes/` (os primitivos do sistema, que por definição
     * rodam dentro do app do paciente) e NÃO `components/`, que é a landing —
     * lá a escala de triagem é a espinha narrativa declarada do ADR-002, e verde
     * significando verde é o assunto da página.
     */
    nome: 'Lei 2 — cor clínica não entra por componente compartilhado',
    escopo: /^src\/componentes\//,
    proibido: [
      {
        padrao: /--color-sage\b|\b(?:bg|text|border|from|to|via)-sage\b/,
        motivo: 'sage (a faixa verde da escala) usado em primitivo do sistema',
      },
    ],
  },
  {
    /**
     * O outro vão da Lei 2, irmão do da cor por componente compartilhado.
     *
     * A lei diz que o paciente nunca vê cor de risco, nome de regra NEM NOME DE
     * CAMPO. As regras acima cobriam a cor e a regra; o nome de campo passou.
     *
     * O que aconteceu: a pergunta "Onde dói?" renderizava `{opcao}` direto — o
     * valor de `LOCAIS_DE_DOR`, que é identificador de contrato. Quem estava com
     * dor via, como opções de toque, `ABDOMINAL`, `BOCA_OU_GARGANTA` e
     * `OSSOS_OU_ARTICULACOES`: caixa alta, sublinhado no lugar do espaço, sem
     * acento. O cabeçalho do próprio arquivo jurava que a tela "nunca mostra
     * nome de campo técnico".
     *
     * A regra pega a FORMA do identificador, que é o que se pode verificar
     * mecanicamente: duas ou mais palavras em CAIXA_ALTA ligadas por sublinhado,
     * dentro de JSX. Identificador de uma palavra só (`OUTRO`) escapa — por isso
     * isto é rede, não prova. A trava forte é o mapa de rótulos morar junto do
     * enum, em `@aurea/contratos`, onde quem acrescenta um valor à lista vê o
     * rótulo faltando na linha seguinte.
     */
    nome: 'Lei 2 — o paciente não vê nome de campo',
    escopo: /^src\/app\/app\//,
    proibido: [
      {
        padrao: /[>{]\s*\{?\s*['"`]?[A-Z]{2,}(?:_[A-Z]{2,})+['"`]?\s*\}?\s*[<}]/,
        /* `import`/`export` ficam de fora, e a primeira execução mostrou por
           quê: a regra acusou `import { ROTULO_DA_CATEGORIA }` — que é
           exatamente a SOLUÇÃO do problema, um mapa de rótulos sendo trazido
           para a tela. */
        ignorarLinha: /^\s*(?:import|export)\b/,
        motivo: 'identificador em CAIXA_ALTA renderizado na tela do paciente',
      },
    ],
  },
  {
    nome: 'Lei 1 — cor de risco não decora',
    escopo: /^src\/(componentes|app)\//,
    proibido: [
      {
        padrao: /--color-risco-[a-z]+\)\s*\]?\s*(?:hover|group-hover)/,
        motivo: 'token de risco usado em estado de hover (decoração)',
      },
    ],
  },
  {
    nome: 'ADR-005 — cor de dado não classifica',
    escopo: /^src\//,
    proibido: [
      /* Rede, não prova. Pega o erro realista — alguém pintando classificação com a
         paleta fria porque "ficou bonito". A trava forte é a regra 3 do ADR-005: série
         de gráfico não aceita cor arbitrária, a cor sai de `CORES_DE_DADO` por índice. */
      {
        padrao: /--color-dado-[a-z0-9-]*\)?[^\n]*\b(situacao|classificacao|classificação|risco|FAIXAS)\b/i,
        motivo: 'paleta de dados usada para pintar classificação clínica',
      },
    ],
  },
  {
    nome: 'Tipos — proibido `any`',
    escopo: /^src\//,
    proibido: [{ padrao: /:\s*any\b|<any>|as any\b/, motivo: 'uso de `any`' }],
  },
];

async function* arquivos(diretorio) {
  for (const entrada of await readdir(diretorio, { withFileTypes: true })) {
    const caminho = join(diretorio, entrada.name);
    if (entrada.isDirectory()) {
      yield* arquivos(caminho);
    } else if (/\.(ts|tsx)$/.test(entrada.name)) {
      yield caminho;
    }
  }
}

const violacoes = [];

for await (const caminho of arquivos(FONTE)) {
  const relativo = relative(RAIZ, caminho);
  const conteudo = semComentarios(await readFile(caminho, 'utf8'));

  for (const lei of LEIS) {
    if (!lei.escopo.test(relativo)) continue;
    for (const { padrao, motivo, ignorarLinha } of lei.proibido) {
      const linhas = conteudo.split('\n');
      linhas.forEach((linha, indice) => {
        /* Escape por LINHA, não por lei. Chave de importação tem a mesma forma
           de chave de JSX e nenhum dos dois significados; excluir a lei inteira
           por causa disso tiraria a proteção do arquivo todo. */
        if (ignorarLinha?.test(linha)) return;
        if (padrao.test(linha)) {
          violacoes.push({ lei: lei.nome, arquivo: relativo, linha: indice + 1, motivo });
        }
      });
    }
  }
}

if (violacoes.length === 0) {
  console.log('✅ Conformidade: nenhuma lei inviolável foi quebrada.');
  process.exit(0);
}

console.error(`❌ Conformidade: ${violacoes.length} violação(ões).\n`);
for (const { lei, arquivo, linha, motivo } of violacoes) {
  console.error(`  ${arquivo}:${linha}`);
  console.error(`    ${lei}`);
  console.error(`    → ${motivo}\n`);
}
process.exit(1);
