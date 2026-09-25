# ADR-006 — Material e elevação

**Data:** 2026-09-25
**Estado:** aceito
**Substitui:** nada. Complementa o ADR-004 (forma) e o DC-001 (direção da UI).
**Não afeta:** as três leis clínicas, que continuam íntegras e verificadas.

## Contexto

O pedido foi direto: o front-end inteiro — landing e painéis — no nível dos sites
premiados. O ADR-004 já tinha enfrentado uma versão disso, quando o acabamento foi
reprovado como "cara de protótipo", e respondeu com **layout**: sidebar, trilha,
cabeçalho de página, faixa de indicadores, pílula de filtro.

Aquilo era necessário e não foi suficiente. Um ano de uso depois, as telas têm a
estrutura certa e continuam parecendo desenhadas pela metade. Auditoria das 45
telas em duas larguras mostrou que a causa não é layout nem cor — é **ausência de
matéria**. Toda superfície do sistema é a mesma receita:

```
border: 1px solid var(--color-borda);
box-shadow: 0 1px 2px …, 0 4px 12px …;
transition: colors 150ms;
```

Isso produz um retângulo correto. Não produz um objeto.

## O problema, nomeado

Três ausências específicas, e nenhuma delas é cor:

1. **Sombra de uma ou duas camadas, em preto.** Sombra preta sobre creme
   acinzenta o papel: o `#fbf9ef` vira sujo em vez de sombreado. Uma camada só
   produz o halo chapado que denuncia o cartão de template.

2. **Nenhuma luz no topo.** É o detalhe que o olho lê como "objeto sob uma luz"
   em vez de "área pintada". Sem `inset 0 1px 0` claro na quina de cima, nenhuma
   elevação convence, por mais camadas de sombra que se empilhe embaixo.

3. **Transição só de cor, em 150ms linear.** O movimento que acontece debaixo do
   dedo centenas de vezes por plantão. Curva errada aí faz o painel parecer lento
   mesmo rodando a 60 quadros.

## Decisão

Existe um sistema de material, com cinco níveis nomeados **por uso**, não por
número — nível inventado no meio do caminho é como escala de sombra morre:

| Token | Onde vive |
|---|---|
| `--elevacao-plano` | fundo: tabela, linha de lista, campo |
| `--elevacao-apoiado` | cartão de conteúdo — o nível mais comum |
| `--elevacao-erguido` | cartão sob o cursor, cabeçalho fixo |
| `--elevacao-flutuante` | modal, menu, folha |
| `--elevacao-afundada` | o poço: busca, trilho de progresso, estado vazio |
| `--elevacao-invertida` | sobre o azul profundo, onde luz branca vira giz |

Cada um carrega as três coisas juntas: **três camadas de sombra** (contato ·
forma · difusão), **em tinta** `rgba(20,32,26,…)` e nunca preto, e **luz no topo**.

Acompanham o sistema:

- **Escala tipográfica** em razão 1.2 (terça menor), de 11px a 48px. Razão larga
  faz o nível 5 encostar no corpo num painel que tem seis níveis na mesma tela.
- **Curvas por intenção** — `--ease-interface` (padrão), `--ease-chegada` (o que
  aparece), `--ease-partida` (o que sai, sempre mais rápido que o que chega) — e
  quatro durações, de `--tempo-toque` (120ms) a `--tempo-cena` (560ms).
- **Classes `.superficie*`**, que trazem o filete dentro da elevação. `border`
  ocupa caixa e empurra conteúdo: cartão com borda e cartão sem borda nunca
  alinham na mesma grade. Como `box-shadow` interno, o filete existe e não ocupa
  espaço nenhum.

## O que NÃO muda

**Nada de cor.** Este ADR não cria, move nem afrouxa um único token cromático. A
lei inviolável 1 (sage, âmbar e terracota significam classificação e nada mais) e
a lei inviolável 2 (nenhum token de risco no app do paciente) seguem exatamente
como o ADR-004 e o ADR-005 as deixaram, e `scripts/conformidade.mjs` continua
verde.

Isso é a decisão de fundo deste documento, e vale registrar por escrito porque o
pedido que o originou pedia o contrário do que parece: "nível dos premiados" em
produto clínico **não** pode virar cor decorativa, motion pesado nem cromático por
seção. Se a enfermeira perde o vermelho no meio de um arco-íris bonito, o
acabamento custou uma leitura de alerta. O teto de craft sobe por tipografia,
matéria, densidade, coreografia e detalhe — que é de onde ele sobe no Linear, no
Vercel e em qualquer instrumento que precise ser bonito sem mentir.

## Consequências

**Boas.** Os doze pontos que usavam `--sombra-cartao` e `--sombra-elevada`
subiram sozinhos, porque os dois tokens antigos foram reescritos em vez de
substituídos. Qualquer tela nova nasce com material sem decidir nada.

**Ruins.** Dois vocabulários convivem: os tokens `--sombra-*` (que pareiam com
`border` de verdade e por isso não trazem o filete interno) e as classes
`.superficie*` (que trazem). Quem usar os dois no mesmo elemento vê traço duplo.
A regra é: **nasceu agora, usa a classe**.

**Não coberto por verificador.** `conformidade.mjs` guarda as leis clínicas, e
material não é lei clínica. Um cartão com `shadow-md` do Tailwind passa no
verificador e fica cinza no meio do creme. A trava é a revisão.

## Achados registrados

0. **🔴 corrigido — cor clínica no app do paciente.** `BarraDeProgresso` pintava o
   preenchimento com `--color-sage`, que é a faixa verde da escala de triagem (o
   `globals.css` avisa em caixa alta). O componente é compartilhado e aparece na
   tela Hoje do paciente: a pessoa via uma barra **verde enchendo** num produto
   onde verde significa "seu quadro está tranquilo". Quebrava as duas leis de uma
   vez — a 1 (progresso não é classificação) e a 2 (nenhum token de risco no app
   do paciente).

   `conformidade.mjs` não pegava, e o motivo importa mais que o bug: ele procurava
   `--color-risco-` **nos arquivos sob `src/app/app/`**, e a cor estava escrita num
   primitivo em `src/componentes/`. Tela limpa importando componente sujo passa por
   baixo de qualquer regra que olhe só para o caminho da tela.

   Corrigido para o azul institucional, e a lei **"cor clínica não entra por
   componente compartilhado"** foi adicionada ao verificador, com escopo
   `src/componentes/` (não `src/components/`, que é a landing — lá a escala é a
   espinha narrativa declarada). Provado nos dois sentidos: o verificador falha se
   o furo for reintroduzido e passa com a correção.

1. **🔴 corrigido no caminho:** o `hover` do botão principal ia para `#16221a`,
   que é **verde** — resquício de quando o fundo da marca era verde, antes da
   virada para o azul. Um botão que fica verde sob o cursor, num sistema onde
   verde é faixa clínica, é a lei inviolável 1 quebrada por acidente. Agora o
   hover é o mesmo azul, mais claro.

2. **⏳ contrato:** o DC-001 especifica que a linha de paciente do painel mostra
   **o valor observado em mono** (`38,9 °C`). Isso nunca foi construído, e não dá
   para construir: `CartaoDoPainel` não tem campo de valor observado — a linha
   mostra a prosa do motivo, truncada. Exige campo novo na API. Não foi inventado
   dado para preencher a tela.

3. **🟡 divergência assumida com o DC-001:** o DC registra como achado a corrigir
   que `prefers-reduced-motion` congela o movimento em vez de reduzi-lo a 25%.
   Mantive o congelamento. Quem liga "Reduzir movimento" pediu menos movimento, e
   em produto usado por quem está com náusea e sensibilidade vestibular a
   preferência declarada da pessoa vence a visibilidade da identidade visual.

## Adendo — Onda 2 (2026-09-25)

**Escopo corrigido no meio do caminho.** Esta onda começou com uma seção nova na
landing — três artefatos mostrando o produto por dentro. Foi **removida a pedido**:
o pedido era refinar o que existe, não acrescentar. A landing voltou byte a byte
ao estado anterior, numeração das seções inclusive. O que segue abaixo é o que
sobrou, e é tudo refino de código que já estava lá.

**Mono não entra em frase corrida.** O DC-001 manda "valor observado em mono", e a
leitura preguiçosa disso é pôr mono em todo número clínico. Em monoespaçada todo
glifo tem a mesma largura — inclusive a vírgula e o espaço —, então `38,9 °C`
dentro de uma frase sai como `38 , 9  °C`. O mono existe para alinhar **coluna**;
em prosa não há coluna para alinhar. Regra: em frase, `tabular-nums` na sans com
peso; em tabela, mono. Corrigido em `/admin/limiares/diferenca`, onde o valor vinha
depois de um rótulo de operador de largura variável e portanto não alinhava nada.

**A previsão vencida parou de mentir.** Na tela Hoje do paciente, `Math.max(…, 0)`
impedia número negativo e, com isso, fazia a tela afirmar algo falso: "Dia 60 de
21" ao lado de "Faltam 0 dias", barra cheia, data prevista quarenta dias no
passado. Previsão vencida é situação comum (sessão adiada, feita e não registrada,
paciente que faltou). Agora a célula troca de pergunta — quanto **passou**, não
quanto falta — e o denominador impossível some.

**Tracejado fora.** Borda tracejada é a convenção de "solte um arquivo aqui" e de
espaço reservado de protótipo: nas duas leituras ela diz que a área está
inacabada. Saiu do `EstadoVazio` (vazio legítimo no plantão é boa notícia, não
erro) e do atalho "Falar com a enfermagem" no app do paciente, que é um caminho de
verdade. Os dois continuam discretos — discreto não é o mesmo que inacabado.

**O cabeçalho da landing cede ao descer.** A cápsula é fixa sobre 12.655px de
rolagem, e cobria qualquer texto que passasse pelo topo da janela. Agora sai ao
descer e volta ao subir, com limiar de 6px por evento (rolagem por inércia chega
em dezenas de eventos de 1-2px e faria a barra piscar) e zona morta de 240px no
topo, para a hero nunca perder a cápsula. A promessa do ADR-001 continua de pé: o
gesto que traz "Entrar" de volta é subir, que é o gesto de quem está procurando.

## Adendo — Onda 3 (2026-09-25): a disciplina virou máquina

**A escala tipográfica deste ADR estava errada, e o erro merece registro.** Ela
saiu de uma razão de 1.2 a partir de 14px — limpa no papel. Contada no código, não
continha os dois tamanhos mais usados do sistema: 15px (18 ocorrências) e 17px
(12). Razão bonita que não contém o que o produto usa não é escala, é enfeite, e o
efeito prático seria trinta telas seguirem com tamanho avulso porque o token certo
não existia.

A escala foi refeita pelo inverso: contar o que já estava escrito, entender o
PAPEL de cada tamanho, dar nome a ele. `--texto-leitura` não é "17px", é o corpo
do app do paciente — maior de propósito, porque quem lê pode estar no pior dia do
ciclo. Quem for mexer descobre isso pelo nome, sem caçar o ADR. Onde havia
quase-duplicata sem motivo (32px e 34px para o mesmo `h1`, em telas diferentes),
houve colapso; essa parte é correção de inconsistência, não preferência.

**Varredura.** 69 tamanhos avulsos e 9 durações cruas viraram token. O sistema
(`src/app/` + `src/componentes/`) hoje tem **zero** de cada um. A landing ficou de
fora de propósito: `src/components/` segue o ADR-002, que é outro vocabulário
declarado.

**A assinatura do `h1`.** `globals.css` manda que `.titulo` viva só no `h1` — usada
uma vez por tela ela lê como assinatura; repetida nos títulos de bloco vira ruído.
O outro lado dessa regra não estava sendo cobrado: cinco telas tinham `h1` **sem**
ela (as quatro de porta e a biblioteca do paciente), escrito em sans com
`font-semibold`. Eram telas que não assinavam. Unificadas.

### `scripts/craft.mjs` — o irmão do verificador clínico

A disciplina visual agora é verificada por máquina, e o portão tem cinco estágios:
`typecheck · lint · test · conformidade · craft`.

Os dois verificadores são **separados de propósito**. `conformidade.mjs` guarda o
que machuca alguém se quebrar: é curto, raríssimo de mudar, nunca ganha exceção.
`craft.mjs` guarda o que apodrece devagar — e precisa de máquina justamente porque
ninguém percebe a 31ª tela saindo meio grau fora do tom. Revisão humana já falhou
nisso aqui: o ADR-004 nasceu de *"tá com cara de protótipo"*. Juntar os dois
ensinaria o time a ignorar a saída vermelha quando ela fosse "só estilo".

O craft não julga se a tela está bonita — isso não é automatizável e segue sendo
revisão. Ele garante que as decisões **já tomadas** sejam as usadas.

### `pnpm portao` — e por que o build é obrigatório

Durante esta onda, `typecheck` e `lint` passaram **verdes com todas as rotas
devolvendo 500**.

A causa: o Tailwind 4 descobre classes varrendo o projeto atrás de qualquer string
com cara de classe, inclusive dentro de um `.mjs` que nunca chega ao navegador. As
mensagens de erro do `craft.mjs` citavam nomes de classe para ensinar a correção;
o Tailwind leu uma delas como classe de verdade, gerou
`transition-timing-function: var(--ease-*)`, e o `*` derrubou o parser de CSS. Uma
mensagem de ajuda derrubou o site inteiro.

Duas defesas, porque a primeira depende de quem escrever a próxima mensagem
lembrar: as mensagens não usam mais sintaxe de classe, e `globals.css` exclui
`scripts/` da varredura com `@source not`.

E uma lição de processo: **`typecheck` e `lint` não olham o CSS gerado.** O `build`
é o único estágio que compila o CSS, então ele virou `pnpm portao`
(`verificar && build`), que é o que vale antes de commitar. Está escrito no README
com o motivo, para não virar folclore.

## Adendo — Onda 4 (2026-09-25): refino visual do plantão

Três peças, e as três tinham o mesmo defeito de fundo: **dado repetido ocupando o
lugar de dado ausente.**

**A faixa escura do `/painel`.** Carregava dois números — "Em acompanhamento" e
"Precisam de você". O primeiro era `resumo.total`, exatamente o mesmo valor da
célula "Todos" da faixa de filtros a cem pixels abaixo. Número repetido na mesma
dobra divide a atenção que a faixa existe para concentrar, e faz o campo escuro
parecer decoração com dado por cima.

A faixa **não** foi removida, e isso é decisão: o comentário do código registra
que ela fecha o percurso landing → entrar → plantão com a mesma matéria visual,
em vez de o sistema parecer outro produto depois do login. Essa razão é boa. O que
mudou é que ela passou a carregar UM número — o único da tela que não está em
lugar nenhum: quantas pessoas precisam de alguém agora.

E com ninguém na fila ele deixa de ser algarismo. Um `0` gigante em campo escuro
tem o mesmo peso visual de um `7` gigante: quem chega para o plantão lê "número
grande, alguma coisa acontecendo" e só depois processa que é zero — dois tempos
para uma informação que precisa de zero. Agora diz **"Ninguém agora."**, em corpo
menor e tinta mais fraca. Mesma regra dos zeros da faixa de filtros: ausência é
informação de fundo.

**As vinte e seis pílulas idênticas.** Num dia em que o serviço inteiro está sem
responder — que é o dia comum — a coluna da direita virava vinte e seis selos
"Sem resposta hoje" empilhados. Eles não diziam nada que o marcador colorido à
esquerda já não dissesse, e não diziam nada sobre qual dos vinte e seis era o
pior.

Entrou o tempo de silêncio, que o **DC-001 já pedia na linha** e que nunca foi
construído, embora `diasSemResponder` venha pronto no cartão. Ele entra exatamente
onde a ordenação para de discriminar: `ordenarFilaDePrioridades` ordena por
pontuação e desempata por nome, e a pontuação usa a FAIXA de silêncio, não a
contagem exata — dentro da mesma faixa, quem está há 56 dias e quem está há 22
empatam. O número é a única coisa que separa dois pacientes que a fila trata como
iguais.

(A outra metade da linha-assinatura do DC-001, o valor clínico observado em mono,
segue impossível: `CartaoDoPainel` não tem o campo. Continua pendência de
contrato, e continua sem dado inventado para preencher a tela.)

**O painel de detalhe.** Cinco pares chave→valor de peso igual, e três diziam a
mesma coisa: "Situação: Sem resposta hoje" (o selo acima já dizia, na cor),
"Respondeu hoje: Não" (o mesmo fato, negado) e "Acompanhamento: 56 dias sem
responder" (o mesmo fato, com a medida). Três linhas para um fato, e o número que
importa chegando por último, no mesmo corpo de "Protocolo".

O fato subiu para o cabeçalho, por extenso e em corpo grande — `textoDoEstado` já
escrevia essa frase e ela vivia enterrada numa célula. Embaixo ficou só o que de
fato varia e não está em lugar nenhum: protocolo e dia do ciclo.

### `provas/rotas.mjs`

Prova de fumaça das 38 rotas estáticas contra o servidor vivo. Existe porque
`typecheck` e `lint` já passaram verdes aqui com **todas as rotas em 500**, e o
`build` só pega esse caso depois de compilar o projeto inteiro.

Sem dependência e sem navegador, de propósito: a versão com Playwright pegaria
também erro de console, ao custo de ~150 MB de navegador em toda máquina e todo
CI, para uma prova que roda em segundos com `fetch`.

Ela se pagou na primeira execução, acusando 404 em `/app/perfil/sintomas` — que
era erro da lista (segmento só dinâmico), não do app. O motivo ficou escrito no
arquivo para ninguém "corrigir" criando uma página vazia.

### Um comentário meu que mentia

Ao escrever a coluna de silêncio, afirmei em comentário que "a lista já vem
ordenada por gravidade e depois por silêncio, então os números descem na
vertical". A captura de tela desmentiu na hora: 56, 22, 23, 23, 22. A ordenação
usa a faixa, não a contagem. Corrigido — e registrado aqui porque comentário que
mente é pior que comentário ausente: o ausente faz alguém ler o código, o
mentiroso faz alguém confiar.