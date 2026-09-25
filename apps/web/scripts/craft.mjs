/**
 * Verificador de craft do sistema AUREA.
 *
 * IRMÃO DE `conformidade.mjs`, E DE PROPÓSITO SEPARADO DELE.
 *
 * `conformidade.mjs` guarda as leis CLÍNICAS: quebrá-las é dano ao paciente, e
 * por isso ele é curto, raríssimo de mudar e nunca ganha exceção. Este guarda a
 * disciplina VISUAL: quebrá-la não machuca ninguém, corrói devagar, e é
 * exatamente por isso que precisa de máquina — ninguém percebe a 31ª tela saindo
 * meio grau fora do tom, e revisão humana já falhou nisso neste projeto (o
 * ADR-004 nasceu de "tá com cara de protótipo").
 *
 * Misturar os dois seria um erro: uma regra de estilo falhando junto com uma lei
 * clínica ensina o time a ignorar a saída vermelha.
 *
 * Uso: node scripts/craft.mjs
 * Sai com código 1 se qualquer regra for violada.
 *
 * ----------------------------------------------------------------------------
 * ⚠️  NENHUMA MENSAGEM DAQUI PODE CONTER SINTAXE DE CLASSE DO TAILWIND
 *
 * O Tailwind 4 descobre as classes varrendo os arquivos do projeto atrás de
 * qualquer string com cara de classe — inclusive dentro de um `.mjs` que nunca
 * chega ao navegador. A primeira versão destas mensagens dizia
 * "use ease-[var(--ease-*)]" como texto de ajuda; o Tailwind leu aquilo como
 * classe, gerou `transition-timing-function: var(--ease-*)`, e o `*` derrubou o
 * parser de CSS. A landing e o /admin passaram a devolver 500 por causa de uma
 * mensagem de erro.
 *
 * Regra: escreva SÓ o nome do token (--tempo-interface). Nada de colchetes:
 * trocar o valor por reticências não resolve, porque o que o Tailwind reconhece
 * é o formato prefixo-colchete, não o conteúdo. A mensagem diz a mesma coisa e
 * deixa de ser um candidato válido.
 *
 * O cinto e o suspensório: `globals.css` também exclui `scripts/` da varredura
 * com `@source not`. As duas defesas existem porque a primeira depende de quem
 * escreve a próxima mensagem lembrar disso.
 *
 * ----------------------------------------------------------------------------
 * O QUE ESTE ARQUIVO NÃO FAZ
 *
 * Ele não julga se a tela está bonita — isso não é automatizável e continua
 * sendo revisão. Ele garante que as decisões JÁ TOMADAS sejam as usadas: que
 * ninguém escreva 15px na mão quando existe `--texto-interface`, nem sombra
 * preta do Tailwind quando existe a escala de elevação do ADR-006.
 *
 * ----------------------------------------------------------------------------
 * POR QUE A LANDING FICA DE FORA
 *
 * `src/components/` (com "s") é a landing; `src/componentes/` é o sistema. São
 * dois vocabulários visuais declarados — a landing vende e segue o ADR-002
 * (display didone, cromático por seção, motion de cinema); o sistema é usado
 * todo dia e segue o ADR-004/006. Impor os tokens de dentro à landing apagaria
 * a diferença que os dois documentos existem para manter.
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

/**
 * O sistema: telas e primitivos. Fora daqui ficam a landing (`components/`) e a
 * bancada de teste (`app/bancada/`), que é ferramenta interna de conferência do
 * motor de triagem — não tem usuário, e enfeitá-la seria trabalho jogado fora.
 */
const SISTEMA = (caminho) =>
  (/^src\/app\//.test(caminho) || /^src\/componentes\//.test(caminho)) &&
  !/^src\/app\/bancada\//.test(caminho);

const REGRAS = [
  {
    nome: 'Escala tipográfica — nada de tamanho na mão',
    escopo: SISTEMA,
    proibido: [
      {
        padrao: /text-\[[0-9.]+(?:rem|px)\]/,
        motivo:
          'tamanho de texto avulso; use um token --texto-* da escala; ela vive em globals.css',
      },
    ],
  },
  {
    nome: 'Motion — duração e curva saem de token',
    escopo: SISTEMA,
    proibido: [
      {
        padrao: /\bduration-[0-9]+\b/,
        motivo: 'duração crua; use um token --tempo-* da escala de motion',
      },
      {
        /* Curva crua escrita à mão. `ease-[cubic-bezier(…)]` significa que
           alguém precisou de um movimento que os quatro tokens não cobrem — o
           que pode ser legítimo, mas então merece virar token e ganhar nome,
           não ficar solto numa tela. */
        padrao: /ease-\[cubic-bezier/,
        motivo: 'curva crua; use um token --ease-*, ou promova a curva a token e dê nome a ela',
      },
    ],
  },
  {
    nome: 'Material — a elevação é a do ADR-006',
    escopo: SISTEMA,
    proibido: [
      {
        /* A sombra do Tailwind é preta e de uma camada só. Sobre o creme
           (#fbf9ef) ela acinzenta o papel em vez de sombreá-lo: o fundo fica
           sujo. A escala do ADR-006 é em tinta e em três camadas. */
        padrao: /\bshadow-(?:sm|md|lg|xl|2xl)\b/,
        motivo: 'sombra preta de uma camada do Tailwind; use um token --elevacao-* ou uma classe .superficie',
      },
      {
        padrao: /border-dashed/,
        motivo:
          'tracejado lê como "solte o arquivo aqui" ou espaço reservado de protótipo; use a classe .superficie-afundada',
      },
    ],
  },
  {
    nome: 'Cor — tudo sai de token',
    escopo: SISTEMA,
    proibido: [
      {
        /* Hex dentro de `className` ou `style`. Fora deles o hex é DADO — a cor
           que o ScrollTrigger aplica ao body, a cor de uma faixa numa tabela de
           configuração — e continua permitido. */
        padrao: /(?:className|style)=[^\n]*#[0-9a-fA-F]{3,8}\b/,
        motivo: 'cor escrita na mão; use um token --color-* via var()',
      },
    ],
  },
  {
    nome: 'Hierarquia — o h1 carrega a assinatura',
    escopo: SISTEMA,
    proibido: [
      {
        /* `.titulo` é a Bricolage estreitada, e `globals.css` manda que ela viva
           só no h1 — usada uma vez por tela, ela lê como assinatura; repetida
           nos títulos de bloco, vira ruído. O outro lado da mesma regra é este:
           h1 SEM ela é tela que não assina. Cinco telas estavam assim. */
        padrao: /<h1(?![^>]*\btitulo\b)[^>]*className=/,
        motivo: 'h1 sem a classe `titulo` (a assinatura tipográfica do sistema)',
      },
    ],
  },
];

async function arquivosDe(diretorio) {
  const achados = [];
  for (const entrada of await readdir(diretorio, { withFileTypes: true })) {
    const caminho = join(diretorio, entrada.name);
    if (entrada.isDirectory()) achados.push(...(await arquivosDe(caminho)));
    else if (/\.tsx?$/.test(entrada.name)) achados.push(caminho);
  }
  return achados;
}

const violacoes = [];

for (const caminho of await arquivosDe(FONTE)) {
  const relativo = relative(RAIZ, caminho);
  const bruto = await readFile(caminho, 'utf8');
  const texto = semComentarios(bruto);
  const linhas = texto.split('\n');

  for (const regra of REGRAS) {
    if (!regra.escopo(relativo)) continue;
    for (const { padrao, motivo } of regra.proibido) {
      linhas.forEach((linha, indice) => {
        if (padrao.test(linha)) {
          violacoes.push({ arquivo: relativo, linha: indice + 1, regra: regra.nome, motivo });
        }
      });
    }
  }
}

if (violacoes.length === 0) {
  console.log('✅ Craft: o sistema inteiro sai dos tokens.');
  process.exit(0);
}

console.error(`❌ Craft: ${violacoes.length} desvio(s).\n`);
for (const v of violacoes) {
  console.error(`  ${v.arquivo}:${v.linha}`);
  console.error(`    ${v.regra}`);
  console.error(`    → ${v.motivo}\n`);
}
process.exit(1);
