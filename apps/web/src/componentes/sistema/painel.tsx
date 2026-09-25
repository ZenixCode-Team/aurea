'use client';

/**
 * Peças de composição dos painéis — ADR-004.
 *
 * O que estava errado antes não era o tom, era o acabamento: as telas iam direto do
 * título para a tabela, sem hierarquia, sem entrada, sem respiro. Estas peças são a
 * gramática que as duas refs-base compartilham — trilha, título grande com contexto,
 * linha de indicadores, filtro em pílula, barra de progresso.
 *
 * A cor da escala de triagem não entra aqui. Navegação e superfície usam o verde
 * institucional e os neutros; sage, âmbar e terracota continuam significando uma
 * coisa só.
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Children, createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { juntar } from './primitivos';

/* ==========================================================================
   Trilha e cabeçalho
   ========================================================================== */

export interface PassoDaTrilha {
  readonly rotulo: string;
  readonly href?: string;
}

/** Breadcrumb. Diz onde a pessoa está sem obrigá-la a deduzir pelo menu. */
export function Trilha({ passos }: { passos: readonly PassoDaTrilha[] }) {
  return (
    <nav aria-label="Trilha de navegação" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--color-texto-fraco)]">
        {passos.map((passo, indice) => {
          const ultimo = indice === passos.length - 1;
          return (
            <li key={passo.rotulo} className="flex items-center gap-1.5">
              {passo.href && !ultimo ? (
                <Link
                  href={passo.href}
                  className="transition-colors hover:text-[var(--color-texto)]"
                >
                  {passo.rotulo}
                </Link>
              ) : (
                <span
                  className={ultimo ? 'font-medium text-[var(--color-texto)]' : undefined}
                  aria-current={ultimo ? 'page' : undefined}
                >
                  {passo.rotulo}
                </span>
              )}
              {!ultimo && <span aria-hidden>›</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * A entrada da tela.
 *
 * Título grande, e abaixo dele uma linha explicando o que aquela tela mostra. As duas
 * refs fazem isso e o motivo é prático: quem abre um painel clínico pela primeira vez
 * não deveria precisar inferir o recorte dos dados a partir dos nomes das colunas.
 */
export function CabecalhoDePainel({
  trilha,
  titulo,
  descricao,
  acao,
}: {
  trilha?: readonly PassoDaTrilha[];
  titulo: string;
  descricao?: string;
  acao?: ReactNode;
}) {
  return (
    <header className="mb-6">
      {trilha && <Trilha passos={trilha} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="titulo text-[length:var(--texto-pagina)] leading-[1.05] text-[var(--color-texto)]">
            {titulo}
          </h1>
          {descricao && (
            <p className="mt-2 text-sm leading-relaxed text-[var(--color-texto-suave)]">
              {descricao}
            </p>
          )}
        </div>
        {acao && <div className="flex shrink-0 items-center gap-2">{acao}</div>}
      </div>
    </header>
  );
}

/* ==========================================================================
   Indicadores
   ========================================================================== */

/**
 * O formato da fileira, do contêiner para os cartões.
 *
 * `malha` é o padrão porque é o que as telas existentes esperam: quem não
 * envolve os cartões numa `LinhaDeIndicadores` em modo separado continua com a
 * moldura de filetes, sem mudar nada.
 */
const FormaDaFileira = createContext<'malha' | 'separado'>('malha');

/**
 * A grade de indicadores — malha contínua de filete, não cartões soltos.
 *
 * Os números dividem uma moldura só e são separados por 1px, do jeito da ref. A
 * diferença com a versão anterior (cartões com `gap-3`, borda e sombra cada um) não é
 * decorativa: cartão isolado é lido como objeto independente, e estes números são
 * faces do MESMO recorte de dados. Malha diz isso sem legenda.
 *
 * A técnica: cada célula desenha borda direita e inferior, e a grade sobe 1px para
 * fora do contêiner (`-mb-px -mr-px`), que corta as bordas da última coluna e da
 * última linha. Funciona com qualquer quantidade de células, inclusive linha
 * incompleta — que é o caso da metade das telas aqui.
 */
export function LinhaDeIndicadores({
  children,
  colunas = 'painel',
  forma = 'malha',
}: {
  children: ReactNode;
  /**
   * `painel` — 2 no estreito, 4 no largo. É o recorte das telas de equipe.
   * `tres` — 3 em qualquer largura, para o app do paciente: são poucos números e
   * eles precisam caber lado a lado num celular, sem virar uma coluna comprida que
   * empurra o check-in para fora da tela.
   */
  colunas?: 'painel' | 'tres';
  /**
   * `separado` — um cartão por número, com respiro entre eles, um deles em
   * destaque. É a fileira da referência de dashboard e o formato PADRÃO de toda
   * tela que abre com números: plantão, indicadores e cadastros.
   *
   * Ser recorte um do outro não desqualifica: em `/admin/cadastros/tratamentos`
   * os três estados somam o total de propósito, porque a pergunta da tela não é
   * "quantos existem", é como eles se dividem — e a referência faz exatamente
   * isso (total, encerrados, em curso, pendentes).
   *
   * `malha` — uma moldura só, dividida por filetes. Ficou para os números que a
   * pessoa lê como UMA FAIXA CONTÍNUA e não como cartões: as seis faixas da
   * escala, e o resumo do que está sendo montado numa tela de formulário
   * (`/admin/limiares/novo`, a comparação de versões), onde a fileira é apoio e
   * não a manchete. Cartão isolado ali promoveria a contagem a assunto.
   */
  forma?: 'malha' | 'separado';
}) {
  /* A grade segue a QUANTIDADE de indicadores, não um número fixo.
   *
   * 🔴 O que acontecia antes: `lg:grid-cols-4` valia sempre, e onze telas do
   * sistema põem dois ou três números na malha. O resultado era uma ou duas
   * CÉLULAS BRANCAS VAZIAS na direita — em `/painel/toxicidade`, em todas as
   * telas de cadastro, em `/admin/protocolos`, em `/painel/conta`. Um retângulo
   * em branco no topo da página é a coisa que mais faz um painel parecer
   * inacabado, e estava em metade do sistema.
   *
   * O erro de origem é conceitual: a malha foi desenhada como "quatro colunas"
   * quando o que ela é, de fato, é "uma moldura dividida entre os números que
   * existirem". Contar os filhos é o que faz ela ser isso.
   *
   * `Children.count` e não `Children.toArray().length`: contar é o que
   * precisamos, e `toArray` alocaria a lista inteira só para pegar o tamanho.
   */
  const quantos = Children.count(children);

  const grade =
    colunas === 'tres'
      ? 'grid-cols-3'
      : quantos <= 2
        ? 'grid-cols-2'
        : quantos === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-2 lg:grid-cols-4';

  if (forma === 'separado') {
    return (
      <FormaDaFileira.Provider value="separado">
        <div className={juntar('grid gap-4', grade, colunas === 'painel' && 'mb-6')}>
          {children}
        </div>
      </FormaDaFileira.Provider>
    );
  }

  return (
    <div
      className={juntar(
        'superficie overflow-hidden',
        /* A margem é do recorte do painel, onde as telas empilham blocos sem
           contêiner com `gap`. O app do paciente usa coluna com `gap`, e margem
           aqui somaria com ela. */
        colunas === 'painel' && 'mb-6',
      )}
    >
      <div className={juntar('-mr-px -mb-px grid', grade)}>
        {children}
      </div>
    </div>
  );
}

/**
 * Um número dentro da malha.
 *
 * `tom` existe para os indicadores da escala de triagem — e só para eles. Um cartão
 * de contagem qualquer usa o tom neutro; pintar de âmbar um número que não é
 * classificação clínica é exatamente o que o ADR-004 proíbe.
 *
 * `apoio` virou a linha de rodapé do número, no lugar da ref para o "vs last week".
 * Sem seta e sem cor: na ref, verde para cima e vermelho para baixo dizem "melhorou"
 * e "piorou". Aqui verde e vermelho já significam classificação de risco de paciente,
 * e um segundo significado para a mesma cor na mesma tela é o tipo de ambiguidade que
 * este produto não pode ter.
 */
export function CartaoDeIndicador({
  rotulo,
  valor,
  apoio,
  tom = 'neutro',
  formato = 'medida',
  selecionado = false,
  aoClicar,
  variacao = null,
  destaque = false,
  href,
  rotuloDoLink,
}: {
  rotulo: string;
  valor: number | string;
  apoio?: string;
  tom?: 'neutro' | 'verde' | 'amarelo' | 'vermelho' | 'silencio';
  /**
   * `medida` e quantidade: 14 regras, 3 pacientes, 2h30 de espera. Pede corpo grande
   * e `tabular-nums`, porque a pessoa compara numeros entre cartoes.
   *
   * `texto` e nome: `rascunho-0`, `03/08/2026 as 10:11`, `Publicado`. No corpo de
   * 36px um nome estoura a coluna e quebra em duas linhas coladas, porque
   * `leading-none` foi desenhado para uma linha so. Foi assim que `rascunho-0` virou
   * `rascunho-` em cima de `0` na tela de conjuntos.
   *
   * Quem chama declara. Adivinhar pelo tipo do valor daria errado: `formatarDuracao`
   * devolve string e continua sendo medida.
   */
  formato?: 'medida' | 'texto';
  selecionado?: boolean;
  aoClicar?(): void;
  /**
   * A variação contra o período anterior, no formato da referência de dashboard
   * ("Increased from last month").
   *
   * `null` some com a linha inteira, e isso é regra e não conveniência: o motor
   * só devolve comparação quando os dois lados têm amostra que a sustente
   * (`janelaAnterior.comparavel`). Serviço recém-implantado tem zero sessões no
   * mês passado, e "+2300%" teria cara de descoberta sem significar nada.
   *
   * SEM SETA E SEM COR, ao contrário da referência. Duas razões, e a segunda é
   * mais funda que a primeira: verde é faixa clínica (lei inviolável 1), e
   * "subiu" não é bom nem ruim neste produto — mais sintomas acima do limiar
   * pode ser piora do serviço OU melhora da coleta. Quem lê o painel decide; a
   * tela informa.
   */
  variacao?: { percentual: number; rotulo: string } | null;
  /**
   * Preenchimento de acento, como o primeiro cartão da referência.
   *
   * Azul institucional e não o verde de lá: na referência o verde é a marca,
   * aqui ele é a faixa "está tudo bem" da escala de triagem. Mesmo papel, mesma
   * presença, cor que não mente.
   *
   * UM por tela. Dois cartões em destaque é o mesmo que nenhum.
   */
  destaque?: boolean;
  /**
   * O destino da seta no canto superior direito — a assinatura da referência de
   * dashboard.
   *
   * Ela não é enfeite: é a promessa de que o número leva a algum lugar onde ele
   * é detalhado. Cartão com seta que não navega é promessa quebrada, então a
   * seta só existe quando há `href`.
   */
  href?: string;
  /** O texto que o leitor de tela anuncia no lugar da seta. */
  rotuloDoLink?: string;
}) {
  const corDoValor = {
    neutro: 'text-[var(--color-texto)]',
    verde: 'text-[var(--color-risco-verde)]',
    amarelo: 'text-[var(--color-risco-amarelo)]',
    vermelho: 'text-[var(--color-risco-vermelho)]',
    silencio: 'text-[var(--color-risco-silencio)]',
  }[tom];

  const estiloDoValor =
    formato === 'medida'
      ? 'text-[length:var(--texto-numero)] font-semibold leading-none tracking-[-0.02em] tabular-nums'
      : 'text-[length:var(--texto-sub)] font-medium leading-snug tracking-[-0.01em] break-words';

  /**
   * Zero recua.
   *
   * Um `0` em tinta cheia tem o mesmo peso visual de um `26` — a fileira inteira
   * grita junto e o olho não tem para onde ir primeiro. Na captura do plantão,
   * "Vermelho 0 · Amarelo 0 · Sem classificação 0" disputava atenção de igual
   * para igual com os dois números que tinham conteúdo de verdade.
   *
   * Ausência é informação, mas é informação DE FUNDO: a enfermeira precisa saber
   * que não há vermelho hoje, e não precisa que isso brigue com os 26 que estão
   * esperando. Recuar o zero é o que faz a fileira ter uma primeira leitura.
   *
   * Vale só em `medida`. Em `texto` não existe zero — existe nome, e nome nunca
   * é ausência.
   */
  const forma = useContext(FormaDaFileira);

  const ehZero = formato === 'medida' && (valor === 0 || valor === '0');

  const conteudo = (
    <>
      <span
        className={juntar(
          'text-[length:var(--texto-corpo)] font-medium',
          href && 'pr-9',
          destaque ? 'text-[var(--color-creme)]/75' : 'text-[var(--color-texto-suave)]',
        )}
      >
        {rotulo}
      </span>

      {href && (
        /* A seta é um LINK de verdade, não um ícone decorativo sobre um cartão
           clicável: quem navega por teclado precisa alcançá-la, e quem usa
           leitor de tela precisa ouvir para onde ela vai. O `rotuloDoLink` diz
           isso por extenso — "seta" não é destino. */
        <Link
          href={href}
          aria-label={rotuloDoLink ?? `Abrir ${rotulo}`}
          className={juntar(
            'absolute top-4 right-4 flex h-7 w-7 items-center justify-center rounded-full',
            'transition-[background-color,transform] duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
            'hover:-translate-y-px',
            destaque
              ? 'bg-[var(--color-creme)]/12 text-[var(--color-creme)] hover:bg-[var(--color-creme)]/22'
              : 'bg-[var(--color-superficie-baixa)] text-[var(--color-texto-suave)] hover:bg-[var(--color-creme-fundo)] hover:text-[var(--color-texto)]',
          )}
        >
          <span aria-hidden className="text-[length:var(--texto-mini)] leading-none">
            ↗
          </span>
        </Link>
      )}
      {/* `mt-auto` ancora todos os valores na base do cartao. Sem isso, um rotulo que
          quebra em duas linhas empurra o valor para baixo e a fileira inteira perde a
          linha de leitura: foi o que "Aguardam validacao clinica" fez com os tres
          cartoes ao lado dele. */}
      <span
        className={juntar(
          'mt-auto block pt-3',
          estiloDoValor,
          destaque
            ? 'text-[var(--color-creme)]'
            : ehZero
              ? 'text-[var(--color-texto-fraco)]'
              : corDoValor,
        )}
      >
        {valor}
      </span>
      {/* A variação toma o lugar do apoio quando existe: as duas linhas ocupam o
          mesmo posto, e mostrar as duas empilharia dois textos miúdos embaixo do
          número — que é o que faz cartão de indicador virar bula. */}
      {variacao ? (
        <span
          className={juntar(
            'mt-3 flex items-baseline gap-1.5 text-[length:var(--texto-mini)]',
            destaque ? 'text-[var(--color-creme)]/70' : 'text-[var(--color-texto-fraco)]',
          )}
        >
          <span className="font-mono font-medium tabular-nums">
            {variacao.percentual > 0 ? '+' : ''}
            {variacao.percentual}%
          </span>
          <span className="min-w-0 truncate">{variacao.rotulo}</span>
        </span>
      ) : (
        <span
          className={juntar(
            'mt-3 block text-[length:var(--texto-mini)]',
            destaque ? 'text-[var(--color-creme)]/70' : 'text-[var(--color-texto-fraco)]',
          )}
        >
          {apoio ?? ' '}
        </span>
      )}
    </>
  );

  /* Em modo separado o cartão carrega a própria superfície; na malha ele é uma
     célula e quem desenha a moldura é o contêiner. A mesma peça serve os dois
     porque o que muda é o chassi, não o conteúdo. */
  const estiloSeparado = juntar(
    'relative flex h-full flex-col rounded-[var(--radius-amplo)] px-5 py-5 text-left',
    destaque
      ? 'bg-[linear-gradient(145deg,#1d445d,#0e2739)] shadow-[inset_0_1px_0_rgba(180,214,240,0.16),0_2px_6px_-1px_rgba(9,29,42,0.3),0_12px_28px_-8px_rgba(9,29,42,0.35)]'
      : 'superficie-viva',
  );

  const estilo = juntar(
    'relative flex h-full flex-col border-r border-b border-[var(--color-borda)] px-5 py-5 text-left',
    'transition-[background-color] duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
    selecionado ? 'bg-[var(--color-superficie-baixa)]' : 'bg-[var(--color-superficie-alta)]',
    aoClicar && !selecionado && 'hover:bg-[var(--color-superficie-baixa)]',
    /* A célula escolhida ganha um filete de tinta no topo, além do fundo.
       Fundo sozinho não bastava: a diferença entre `#ffffff` e `#f4f1e2` é de
       3% de luminância, e num monitor de plantão com brilho baixo — ou para
       quem enxerga cor de outro jeito — o filtro ativo simplesmente não
       aparecia. O filete é forma, e forma não depende de calibragem de tela. */
    selecionado &&
      'before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-[var(--color-texto)]',
  );

  /* O chassi vem do CONTEXTO, e não de uma prop repassada em cada chamada.
   
     A alternativa seria cada tela passar `forma` aos seus quatro cartões: quatro
     oportunidades de esquecer um e ficar com uma célula de malha solta no meio
     de cartões separados. Com contexto, quem escolhe o formato é quem já decide
     o layout — o contêiner — e o cartão obedece sem que a tela precise saber.
   
     A tentativa anterior renderizava os DOIS chassis e escondia um por CSS. Era
     pior que feio: duplicava o nó no DOM, e o leitor de tela anunciava dois
     botões onde existe um controle. */
  const classes = forma === 'separado' ? estiloSeparado : estilo;

  if (!aoClicar) return <div className={classes}>{conteudo}</div>;

  return (
    <button type="button" aria-pressed={selecionado} onClick={aoClicar} className={classes}>
      {conteudo}
    </button>
  );
}

/* ==========================================================================
   Bloco de conteúdo
   ========================================================================== */

/**
 * O contêiner padrão de qualquer lista, tabela ou gráfico.
 *
 * Título e descrição ficam dentro do bloco, no topo, separados do conteúdo por uma
 * linha — é o padrão dos cartões de gráfico do Airtable, e resolve o problema de
 * tabela solta na página sem dizer o que é.
 */
export function Bloco({
  titulo,
  selo,
  descricao,
  acao,
  children,
  semPadding = false,
}: {
  titulo?: string;
  /** Pastilha ao lado do título, como o "66.9%" da ref. Opcional de propósito. */
  selo?: ReactNode;
  descricao?: string;
  acao?: ReactNode;
  children: ReactNode;
  semPadding?: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-[var(--radius-amplo)] border border-[var(--color-borda)] bg-[var(--color-superficie-alta)] shadow-[var(--sombra-cartao)]">
      {(titulo || acao) && (
        <header
          className={juntar(
            'flex flex-wrap items-start justify-between gap-3 px-5 pt-5',
            /* Filete separando cabeçalho e corpo só quando o corpo vai de borda a
               borda — tabela e lista precisam do corte; bloco com respiro interno não,
               e é assim que a ref monta o cartão do gráfico. */
            semPadding ? 'border-b border-[var(--color-borda)] pb-4' : 'pb-4',
          )}
        >
          <div>
            {/* Sem `.titulo` no `h2`: a Bricolage fica só no `h1`. Em 17px, e repetida
                em cinco blocos na mesma tela, a idiossincrasia dela vira ruído — e o
                título de bloco compete com o `h1` em vez de se subordinar a ele. O peso
                da sans já dá a hierarquia que este nível precisa. */}
            <div className="flex flex-wrap items-center gap-2">
              {titulo && (
                <h2 className="text-[length:var(--texto-leitura)] font-semibold tracking-[-0.01em] text-[var(--color-texto)]">
                  {titulo}
                </h2>
              )}
              {selo}
            </div>
            {descricao && (
              <p className="mt-1 text-sm text-[var(--color-texto-suave)]">{descricao}</p>
            )}
          </div>
          {acao && <div className="flex shrink-0 items-center gap-2">{acao}</div>}
        </header>
      )}
      <div className={semPadding ? undefined : 'px-5 pb-5'}>{children}</div>
    </section>
  );
}

/** Pastilha de destaque ao lado de um título. Neutra: cor aqui não classifica nada. */
export function SeloDeBloco({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[var(--radius-pilula)] bg-[var(--color-superficie-baixa)] px-2 py-0.5 text-xs font-medium tabular-nums text-[var(--color-texto-suave)]">
      {children}
    </span>
  );
}

export function GradeDeBlocos({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">{children}</div>;
}

/* ==========================================================================
   Gráfico de volume — paleta de dados (ADR-005)
   ========================================================================== */

/** As seis séries da paleta não-clínica, na ordem de uso. */
export const CORES_DE_DADO = [
  'var(--color-dado-1)',
  'var(--color-dado-2)',
  'var(--color-dado-3)',
  'var(--color-dado-4)',
  'var(--color-dado-5)',
  'var(--color-dado-neutro)',
] as const;

export interface ColunaDeVolume {
  readonly rotulo: string;
  /** Uma parcela por série, na ordem de `series`. */
  readonly partes: readonly number[];
}

/**
 * Barras empilhadas, em SVG puro.
 *
 * Sem biblioteca de gráfico: são retângulos com altura proporcional, e `recharts`
 * custaria mais em bytes do que todo o design system deste projeto. Quando existir
 * eixo com escala, tooltip ancorado e zoom, aí a dependência se paga — e aí vira ADR.
 *
 * A cor sai de `CORES_DE_DADO` por índice. Nenhuma série aceita cor arbitrária, e isso
 * é a trava: quem quiser pintar uma barra de vermelho precisa alterar este arquivo, e
 * nesse momento vai ler o porquê de não poder.
 *
 * Acessibilidade: a leitura do gráfico nunca depende da cor. Cada coluna tem `title`
 * com os números por extenso, e a legenda repete rótulo e valor em texto.
 */
export function BarrasDeVolume({
  colunas,
  series,
  titulo,
}: {
  colunas: readonly ColunaDeVolume[];
  /** Nome de cada série, na mesma ordem das parcelas. */
  series: readonly string[];
  titulo: string;
}) {
  const totalPorColuna = colunas.map((coluna) =>
    coluna.partes.reduce((soma, parte) => soma + parte, 0),
  );
  const maximo = Math.max(...totalPorColuna, 1);

  return (
    <figure className="flex flex-col gap-4">
      <figcaption className="sr-only">{titulo}</figcaption>

      {/* A área de plotagem precisa de altura RESOLVIDA, não automática: barra com
          `height` em porcentagem mede contra o pai, e pai de altura automática resolve
          para zero — foi assim que a primeira versão desenhou a legenda certa e nenhuma
          barra. Daí a coluna ter altura fixa, a área ser `flex-1` dentro dela e a barra
          ser absoluta ancorada na base. */}
      <div className="flex h-44 gap-1.5" role="img" aria-label={titulo}>
        {colunas.map((coluna, indiceDaColuna) => {
          const total = totalPorColuna[indiceDaColuna] ?? 0;
          return (
            <div
              key={coluna.rotulo}
              className="flex min-w-0 flex-1 flex-col"
              title={`${coluna.rotulo}: ${total}`}
            >
              <div className="relative flex-1">
                {/* Teto de largura: com poucas colunas a barra esticava até virar
                    faixa chapada, que não se lê como gráfico. */}
                <div
                  className="absolute inset-x-0 bottom-0 mx-auto flex max-w-[5rem] flex-col-reverse overflow-hidden rounded-[0.3125rem] bg-[var(--color-superficie-baixa)]"
                  style={{ height: `${Math.max((total / maximo) * 100, total > 0 ? 3 : 0)}%` }}
                >
                  {coluna.partes.map((parte, indiceDaSerie) =>
                    parte === 0 ? null : (
                      <span
                        key={series[indiceDaSerie] ?? indiceDaSerie}
                        style={{
                          height: `${(parte / Math.max(total, 1)) * 100}%`,
                          backgroundColor:
                            CORES_DE_DADO[indiceDaSerie % CORES_DE_DADO.length],
                        }}
                      />
                    ),
                  )}
                </div>
              </div>
              <span className="w-full truncate pt-2 text-center font-mono text-[length:var(--texto-nano)] text-[var(--color-texto-fraco)]">
                {coluna.rotulo}
              </span>
            </div>
          );
        })}
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
        {series.map((serie, indice) => {
          const total = colunas.reduce((soma, coluna) => soma + (coluna.partes[indice] ?? 0), 0);
          if (total === 0) return null;
          return (
            <li
              key={serie}
              className="flex items-center gap-1.5 text-xs text-[var(--color-texto-suave)]"
            >
              <span
                aria-hidden
                className="h-2 w-2 shrink-0 rounded-[2px]"
                style={{ backgroundColor: CORES_DE_DADO[indice % CORES_DE_DADO.length] }}
              />
              {serie}
              <span className="font-mono tabular-nums text-[var(--color-texto-fraco)]">
                {total}
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

/* ==========================================================================
   Filtro em pílula
   ========================================================================== */

export function FiltroEmPilula({
  rotulo,
  valor,
  ativo = false,
  aoClicar,
}: {
  rotulo: string;
  valor?: string;
  ativo?: boolean;
  aoClicar(): void;
}) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={aoClicar}
      className={juntar(
        'inline-flex items-center gap-2 rounded-[var(--radius-pilula)] border px-3.5 py-1.5 text-sm',
        'transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
        ativo
          ? 'border-[var(--color-superficie-invertida)] bg-[var(--color-superficie-invertida)] text-[var(--color-texto-invertido)]'
          : 'border-[var(--color-borda-forte)] bg-[var(--color-superficie-alta)] text-[var(--color-texto-suave)] hover:bg-[var(--color-superficie-baixa)] hover:text-[var(--color-texto)]',
      )}
    >
      {rotulo}
      {valor && <span className="font-mono text-xs tabular-nums opacity-70">{valor}</span>}
    </button>
  );
}

/* ==========================================================================
   Progresso
   ========================================================================== */

/**
 * Barra de proporção — o padrão de "gasto sobre orçado" do Quicken.
 *
 * Aqui serve para dia do ciclo e para adesão ao check-in. Sempre acompanhada do
 * número: barra sozinha comunica ordem de grandeza, não valor, e valor clínico
 * precisa ser lido, não estimado.
 */
export function BarraDeProgresso({
  atual,
  total,
  rotulo,
  descricao,
}: {
  atual: number;
  total: number;
  rotulo?: string;
  descricao?: string;
}) {
  const proporcao = total > 0 ? Math.min(Math.max(atual / total, 0), 1) : 0;

  return (
    <div className="flex flex-col gap-1.5">
      {(rotulo || descricao) && (
        <div className="flex items-baseline justify-between gap-3 text-sm">
          {rotulo && <span className="text-[var(--color-texto-suave)]">{rotulo}</span>}
          {descricao && (
            <span className="font-mono text-xs tabular-nums text-[var(--color-texto-fraco)]">
              {descricao}
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={atual}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label={rotulo ?? 'Progresso'}
        className="h-2 w-full overflow-hidden rounded-[var(--radius-pilula)] bg-[var(--color-superficie-baixa)]"
      >
        <div
          /* 🔴 Era `--color-sage`, e isso era quebra de lei clínica.

             `globals.css` declara, em maiúsculas, que SAGE É COR CLÍNICA: é a
             faixa "está tudo bem" da escala de triagem. Esta barra é usada no
             app do paciente (tela Hoje, "até a próxima sessão prevista"), e ali
             a pessoa via uma barra VERDE enchendo — no produto em que verde
             significa exatamente "seu quadro está tranquilo".

             Duas leis de uma vez: a 1, porque progresso de dias não é
             classificação e portanto não pode usar cor da escala; e a 2, porque
             nenhum token de risco pode aparecer no app do paciente.

             `conformidade.mjs` não pegava: ele procura `--color-risco-` nos
             arquivos sob `src/app/app/`, e aqui a cor era `--color-sage` escrita
             num componente COMPARTILHADO. A lei nova fechou esse vão.

             Azul profundo no lugar. É a cor institucional da marca, e ela existe
             justamente por isto: o fundo da marca era verde e foi trocado para
             azul porque "campo de marca não pode dividir família com sinal de
             risco". Progresso é mobília, e mobília usa a cor da marca. */
          className="h-full rounded-[var(--radius-pilula)] bg-[var(--color-azul-profundo)] transition-[width] duration-[var(--tempo-transicao)] ease-[var(--ease-saida)]"
          style={{ width: `${proporcao * 100}%` }}
        />
      </div>
    </div>
  );
}

/* ==========================================================================
   Barra lateral
   ========================================================================== */

export interface SecaoDeNavegacao {
  readonly titulo?: string;
  readonly itens: readonly {
    readonly href: string;
    readonly rotulo: string;
    /** Glifo do conjunto abaixo. Ícone é âncora de memória, não enfeite. */
    readonly icone?: keyof typeof ICONES;
    /**
     * Contador à direita do item, como o "12+" da referência.
     *
     * Serve a item que acumula pendência — solicitações de contato sem resposta,
     * intervenções em aberto. Não serve a item que só navega: número ao lado de
     * "Conta" não significa nada e ensina a ignorar os que significam.
     *
     * Zero ou ausente some com a pílula. Ver o render.
     */
    readonly contador?: number;
  }[];
}

/**
 * Ícones traçados à mão, em SVG inline.
 *
 * Sem biblioteca de ícones: são oito glifos, e uma dependência inteira para isso
 * custaria mais em bytes do que o sistema todo economiza. Traço de 1.5, cantos
 * arredondados, todos no mesmo grid de 20 — é o que faz um conjunto parecer
 * desenhado junto em vez de colhido de lugares diferentes.
 */
const ICONES = {
  /* Círculo mais cabo, no mesmo traço e na mesma caixa de 20 dos outros: a lupa
     de conjunto diferente aparece na hora ao lado deles, porque a espessura e o
     raio do cabo não batem. */
  lupa: 'M9 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM13.5 13.5 17 17',
  pacientes: 'M3 17.5c0-2.5 2.7-4 6-4s6 1.5 6 4M9 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  contato: 'M4 5.5h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H8l-3.5 2.5V7A1.5 1.5 0 0 1 4 5.5Z',
  conta: 'M10 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3.5 17c0-2.8 2.9-4.5 6.5-4.5s6.5 1.7 6.5 4.5',
  algoritmo: 'M3.5 6h13M3.5 10h13M3.5 14h13M7 3.5v13M13 3.5v13',
  orientacao: 'M5 3.5h10v13l-5-3-5 3v-13ZM8 8h4',
  protocolo: 'M6 3.5h8a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1ZM8 7h4M8 10h4M8 13h2',
  medicamento: 'M7.5 4.5h5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM10 7.5v5M7.5 10h5',
  cadastro: 'M4 16v-1.5c0-1.7 1.8-3 4-3s4 1.3 4 3V16M8 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM14.5 8v4M12.5 10h4',
  auditoria: 'M4 4.5h12v11H4v-11ZM7 8h6M7 11h6M7 14h3',
  /* Glifo do botão que recolhe a barra — o mesmo retângulo dividido da ref. */
  barra: 'M3.5 4.5h13a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM7.5 4.5v11',
  /* Os quatro abaixo são do app do paciente. Mesmo grid de 20 e mesmo traço de 1.5:
     um conjunto desenhado junto, e não glifos colhidos de lugares diferentes. */
  hoje: 'M10 3.5v1.5M10 15v1.5M3.5 10H5M15 10h1.5M5.4 5.4l1 1M13.6 13.6l1 1M14.6 5.4l-1 1M6.4 13.6l-1 1M10 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  historico: 'M10 16.5a6.5 6.5 0 1 0-6.5-6.5M10 6.5V10l2.5 1.5M3.5 10 5.5 8M3.5 10 1.5 8',
  agenda: 'M4.5 5h11a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM3.5 8.5h13M7 3.5v3M13 3.5v3',
  aviso: 'M10 3.5a4.5 4.5 0 0 1 4.5 4.5v3l1.5 2h-12l1.5-2V8A4.5 4.5 0 0 1 10 3.5ZM8.5 15.5a1.5 1.5 0 0 0 3 0',
} as const;

export type NomeDeIcone = keyof typeof ICONES;

export function Icone({ nome }: { nome: NomeDeIcone }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      className="h-[18px] w-[18px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONES[nome]} />
    </svg>
  );
}

/**
 * Um item da navegação está ativo quando é a raiz exata da área ou prefixo do caminho.
 *
 * Sem a distinção, `/painel` ficaria aceso em toda tela do painel. Exportado porque a
 * barra do topo tira daqui o título e o ícone da tela — o mesmo item, um lugar só.
 */
function itemAtivo(secoes: readonly SecaoDeNavegacao[], caminho: string) {
  for (const secao of secoes) {
    for (const item of secao.itens) {
      const ativo =
        item.href.split('/').length <= 2
          ? caminho === item.href
          : caminho.startsWith(item.href);
      if (ativo) return item;
    }
  }
  return null;
}

export function BarraLateral({
  produto,
  contexto,
  secoes,
  caminhoAtual,
  destaque,
  rodape,
  className,
}: {
  produto: string;
  contexto: string;
  secoes: readonly SecaoDeNavegacao[];
  caminhoAtual: string;
  /** Bloco de aviso acima do rodapé — o lugar do "CHANGELOG" na ref. */
  destaque?: ReactNode;
  rodape?: ReactNode;
  /** Só para esconder a lateral onde ela não cabe. Ver `barraInferior` no shell. */
  className?: string;
}) {
  return (
    <aside
      className={juntar(
        'h-dvh w-[16rem] shrink-0 flex-col border-r border-[var(--color-borda)] bg-[var(--color-nav-fundo)]',
        className ?? 'flex',
      )}
    >
      <div className="flex items-center gap-2.5 px-4 py-[0.9375rem]">
        {/* A marca em quadrado: âncora visual fixa, do jeito que Vercel e Mixpanel
            ancoram o topo da barra. */}
        <span className="flex h-7 w-7 items-center justify-center rounded-[0.5rem] bg-[var(--color-azul-profundo)] font-mono text-xs font-semibold text-[var(--color-lime)]">
          A
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight text-[var(--color-texto)]">
            {produto}
          </p>
          <p className="truncate text-xs leading-tight text-[var(--color-texto-fraco)]">
            {contexto}
          </p>
        </div>
      </div>

      <nav aria-label="Navegação principal" className="flex-1 overflow-y-auto px-3 pt-3">
        {secoes.map((secao, indice) => (
          <div key={secao.titulo ?? indice} className="mb-6">
            {secao.titulo && (
              /* Rótulo de seção em caixa normal, como na ref. Versalete com
                 espacejamento largo competia com os próprios itens da lista. */
              /* Versalete espaçado, como o "MENU" e o "GENERAL" da referência.
                 O comentário anterior dizia que caixa alta competia com os itens
                 — competia porque estava no mesmo corpo deles. Em 11px com
                 entreletra larga ela faz o contrário: vira etiqueta de gaveta,
                 some da leitura corrida e só aparece quando o olho procura
                 seção. */
              <p className="rotulo mb-2 px-3 text-[var(--color-texto-fraco)]">
                {secao.titulo}
              </p>
            )}
            <ul className="flex flex-col gap-0.5">
              {secao.itens.map((item) => {
                const ativo = itemAtivo(secoes, caminhoAtual)?.href === item.href;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={ativo ? 'page' : undefined}
                      className={juntar(
                        'flex items-center gap-3 rounded-[0.625rem] px-3 py-2 text-[length:var(--texto-interface)]',
                        'transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                        /* Estado ativo como bloco preenchido, e não como cartão branco
                           com sombra: a barra agora é a mesma superfície do conteúdo, e
                           branco sobre branco não marcava nada. O preenchimento é tinta
                           a 6% — presente sem virar o objeto mais escuro da tela, que
                           num painel clínico precisa ser o paciente em risco. */
                        'relative',
                        /* Barra de acento à esquerda do item ativo, como na
                           referência. O preenchimento sozinho é tinta a 6% — some
                           em monitor de plantão com brilho baixo, e some de vez
                           para quem enxerga contraste de outro jeito. A barra é
                           FORMA, e forma não depende de calibragem de tela.
                        
                           Ela é o único lugar da mobília onde o azul da marca
                           aparece cheio: navegação é mobília e não pode usar a
                           escala clínica (ADR-004), mas precisa de um acento, e o
                           azul institucional existe exatamente para esse papel. */
                        ativo
                          ? [
                              'bg-[var(--color-nav-ativo)] font-medium text-[var(--color-texto)]',
                              'before:absolute before:top-1.5 before:bottom-1.5 before:-left-3',
                              'before:w-[3px] before:rounded-r-full before:bg-[var(--color-azul-profundo)]',
                            ].join(' ')
                          : 'text-[var(--color-texto-suave)] hover:bg-[var(--color-nav-hover)] hover:text-[var(--color-texto)]',
                      )}
                    >
                      {item.icone && <Icone nome={item.icone} />}
                      <span className="min-w-0 flex-1 truncate">{item.rotulo}</span>
                      {/* O contador do item, como o "12+" do Tasks na referência.
                          Só aparece com valor: contador zerado ao lado de um item
                          é ruído que ensina a ignorar contador. */}
                      {item.contador != null && item.contador > 0 && (
                        <span className="shrink-0 rounded-full bg-[var(--color-superficie-baixa)] px-1.5 py-0.5 font-mono text-[length:var(--texto-nano)] font-medium tabular-nums text-[var(--color-texto-suave)]">
                          {item.contador > 99 ? '99+' : item.contador}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {destaque && (
        <div className="border-t border-[var(--color-borda)] px-4 py-4">{destaque}</div>
      )}

      {rodape && (
        <div className="border-t border-[var(--color-borda)] px-4 py-3">{rodape}</div>
      )}

      <p className="px-4 pb-3 text-xs text-[var(--color-texto-fraco)]">
        © {new Date().getFullYear()} AUREA
      </p>
    </aside>
  );
}

/* ==========================================================================
   Barra do topo e shell
   ========================================================================== */

/**
 * Barra do topo.
 *
 * Título e ícone saem do item de navegação ativo — não há prop de título, e isso é
 * intencional: título digitado à mão em cada tela é a coisa que sai do lugar quando
 * alguém renomeia um item do menu e esquece do resto.
 *
 * À direita entram só ações que existem de verdade. A ref tem avião de papel e sino;
 * aqui, botão que não leva a lugar nenhum num painel clínico é pior que ausência de
 * botão — quem está de plantão clica, espera e perde tempo.
 */
export function BarraDoTopo({
  secoes,
  caminhoAtual,
  aoAlternarBarra,
  barraVisivel,
  acoes,
  identidade,
  busca,
  ocultarAlternador,
}: {
  secoes: readonly SecaoDeNavegacao[];
  caminhoAtual: string;
  aoAlternarBarra(): void;
  barraVisivel: boolean;
  acoes?: ReactNode;
  identidade?: ReactNode;
  busca?: { destino: string; rotulo: string };
  /** Some onde a lateral já está escondida: recolher o que não aparece confunde. */
  ocultarAlternador?: boolean;
}) {
  const atual = itemAtivo(secoes, caminhoAtual);

  /* Sem `sticky`: quem rola é a área de conteúdo, não a página. A barra é irmã dela na
     coluna flex e já fica parada por construção — `sticky` aqui seria decoração que
     não faz nada, do tipo que confunde quem vier depois. */
  return (
    <header className="z-10 flex h-[3.75rem] shrink-0 items-center gap-4 border-b border-[var(--color-borda)] bg-[var(--color-superficie-alta)] px-4">
      <button
        type="button"
        onClick={aoAlternarBarra}
        aria-pressed={barraVisivel}
        aria-label={barraVisivel ? 'Recolher a navegação' : 'Mostrar a navegação'}
        className={juntar(
          'h-9 w-9 items-center justify-center rounded-[0.625rem] text-[var(--color-texto-suave)] transition-colors hover:bg-[var(--color-nav-hover)] hover:text-[var(--color-texto)]',
          ocultarAlternador ? 'hidden lg:flex' : 'flex',
        )}
      >
        <Icone nome="barra" />
      </button>

      {atual && (
        <div className="flex min-w-0 items-center gap-2.5 text-[var(--color-texto)]">
          {atual.icone && <Icone nome={atual.icone} />}
          <span className="truncate text-[length:var(--texto-interface)] font-medium">{atual.rotulo}</span>
        </div>
      )}

      {/* A busca do topo, como na referência. Só existe onde o shell declarou um
          destino — o app do paciente não declara e fica sem ela.

          NÃO É UM CAMPO DE TEXTO. É um botão com CARA de campo, e a diferença é
          funcional: campo no cabeçalho de painel rouba o foco do teclado sem
          querer — a enfermagem opera no teclado e digita muito —, e um campo
          que filtra "alguma coisa em algum lugar" precisa de uma tela de
          resultado que este produto ainda não tem.

          O botão leva à lista de pacientes, onde a busca EXISTE e funciona. É a
          promessa que dá para cumprir hoje; quando houver busca global, o
          destino muda e o botão continua o mesmo.

          O atalho é ⌘K por convenção — é o que Linear, Raycast e Notion usam, e
          o dedo de quem trabalha em painel já vai nele sozinho. */}
      {busca && <BuscaDoTopo destino={busca.destino} rotulo={busca.rotulo} />}

      {(acoes || identidade) && (
        <div className="ml-auto flex items-center gap-2">
          {acoes}
          {identidade}
        </div>
      )}
    </header>
  );
}

/**
 * O campo de busca do cabeçalho.
 *
 * Registra ⌘K / Ctrl+K na janela e navega. O `preventDefault` é necessário:
 * ⌘K é "abrir link" em alguns navegadores e o padrão dispararia junto.
 *
 * 🔴 O DESTINO ERA FIXO em `/painel/pacientes`, e o shell é o mesmo do app do
 * paciente: quem estava em quimioterapia via "Buscar paciente" no próprio
 * aplicativo e, ao tocar, era mandado para a lista de pacientes da equipe. A
 * Guarda barra o acesso, então não vazou nada — mas o app oferecia ao paciente
 * uma porta da área clínica, e oferecer já é defeito.
 *
 * Agora quem monta o shell declara o destino, e quem não declara não tem busca.
 * É o tipo que impede a volta do defeito: não existe mais um padrão implícito
 * apontando para o painel.
 */
function BuscaDoTopo({ destino, rotulo }: { destino: string; rotulo: string }) {
  const router = useRouter();
  const DESTINO = destino;

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key !== 'k' && evento.key !== 'K') return;
      if (!evento.metaKey && !evento.ctrlKey) return;
      evento.preventDefault();
      router.push(DESTINO);
    }
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [router]);

  return (
    <Link
      href={DESTINO}
      /* `ml-auto` aqui e não no bloco de ações: a busca é o primeiro elemento
         da direita, e empurrar a partir dela mantém os dois grupos juntos. */
      className={juntar(
        'ml-auto hidden items-center gap-2.5 rounded-[var(--radius-pilula)] py-2 pr-2 pl-3.5 md:flex',
        'bg-[var(--color-superficie-baixa)] text-[var(--color-texto-fraco)]',
        'shadow-[inset_0_0_0_1px_rgba(20,32,26,0.08)]',
        'transition-[background-color,box-shadow,color] duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
        'hover:text-[var(--color-texto-suave)] hover:shadow-[inset_0_0_0_1px_rgba(20,32,26,0.18)]',
      )}
    >
      <Icone nome="lupa" />
      <span className="text-[length:var(--texto-corpo)]">{rotulo}</span>
      {/* A tecla desenhada como tecla: moldura, fundo próprio, mono. Escrita
          como texto corrido ela lê como parte da frase. */}
      <kbd
        aria-hidden
        className="ml-6 rounded-[0.375rem] bg-[var(--color-superficie-alta)] px-1.5 py-0.5 font-mono text-[length:var(--texto-nano)] text-[var(--color-texto-fraco)] shadow-[inset_0_0_0_1px_rgba(20,32,26,0.1)]"
      >
        ⌘K
      </kbd>
    </Link>
  );
}

/**
 * Botão redondo de ação da barra do topo — o formato dos três da ref.
 * Sempre com `titulo`, porque ícone sozinho não diz o que faz.
 */
export function AcaoDoTopo({
  titulo,
  href,
  icone,
  aoClicar,
}: {
  titulo: string;
  href?: string;
  icone: keyof typeof ICONES;
  aoClicar?(): void;
}) {
  const estilo =
    'flex h-9 w-9 items-center justify-center rounded-[0.625rem] border border-[var(--color-borda)] bg-[var(--color-superficie-alta)] text-[var(--color-texto-suave)] transition-colors hover:bg-[var(--color-superficie-baixa)] hover:text-[var(--color-texto)]';

  if (href) {
    return (
      <Link href={href} title={titulo} aria-label={titulo} className={estilo}>
        <Icone nome={icone} />
      </Link>
    );
  }

  return (
    <button type="button" title={titulo} aria-label={titulo} onClick={aoClicar} className={estilo}>
      <Icone nome={icone} />
    </button>
  );
}

/**
 * Quem está logado, no canto superior direito — o bloco de identidade da
 * referência de dashboard.
 *
 * ELA MOSTRA NOME E PAPEL, NÃO NOME E E-MAIL. A referência põe o e-mail na
 * segunda linha; a sessão daqui não carrega e-mail, e inventar um para
 * preencher a forma seria escrever dado falso numa tela clínica. O papel é o que
 * existe e é, além disso, o que muda o que a pessoa vê: quem está de plantão e
 * quem administra o algoritmo leem telas diferentes, e a segunda linha passa a
 * dizer em qual das duas a pessoa está.
 *
 * O bloco inteiro é um link para a Conta. Na referência ele não leva a lugar
 * nenhum, mas um alvo de 200px que não responde ao clique é a primeira coisa que
 * alguém tenta clicar.
 */
export function IdentidadeDoTopo({
  nome,
  papel,
  href,
}: {
  nome: string | null;
  papel: string;
  href: string;
}) {
  /* Sem nome não há inicial: o círculo vira o ícone genérico de pessoa. É o caso
     real do administrador, que tem conta de acesso e não tem ficha. */
  const inicial = nome?.trim()?.[0]?.toUpperCase() ?? null;

  return (
    <Link
      href={href}
      className={juntar(
        'flex items-center gap-2.5 rounded-full py-1 pr-3 pl-1 transition-colors',
        'hover:bg-[var(--color-nav-hover)]',
      )}
    >
      <span
        aria-hidden
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-azul-profundo)] text-[length:var(--texto-interface)] font-semibold text-[var(--color-creme)]"
      >
        {inicial ?? <Icone nome="conta" />}
      </span>
      {/* Some no estreito: a barra do topo já disputa espaço com título e busca,
          e no celular a identidade não é o que a pessoa foi buscar ali. */}
      <span className="hidden min-w-0 flex-col md:flex">
        <span className="truncate text-[length:var(--texto-interface)] font-medium text-[var(--color-texto)]">
          {nome ?? 'Sua conta'}
        </span>
        <span className="truncate text-[length:var(--texto-micro)] leading-tight text-[var(--color-texto-fraco)]">
          {papel}
        </span>
      </span>
    </Link>
  );
}

/**
 * O shell inteiro: barra lateral, barra do topo e área de conteúdo.
 *
 * Existe porque os dois layouts — plantão e administração — montavam a mesma estrutura
 * lado a lado, e toda mudança de forma precisava ser feita duas vezes. Agora muda aqui.
 * A barra lateral rola sozinha e o conteúdo também; só o topo fica fixo.
 */
export function ShellDePainel({
  produto,
  contexto,
  secoes,
  caminhoAtual,
  destaque,
  rodape,
  acoes,
  identidade,
  busca,
  barraInferior,
  larguraDoConteudo = 'ampla',
  fundo = 'sistema',
  children,
}: {
  produto: string;
  contexto: string;
  secoes: readonly SecaoDeNavegacao[];
  caminhoAtual: string;
  destaque?: ReactNode;
  rodape?: ReactNode;
  acoes?: ReactNode;
  /** O bloco de quem está logado, no fim da barra do topo. Ver `IdentidadeDoTopo`. */
  identidade?: ReactNode;
  /** Onde a busca do topo leva. Sem isto, o cabeçalho não tem busca. */
  busca?: { destino: string; rotulo: string };
  /**
   * Navegação alternativa para telas estreitas — na prática, a barra de polegar do
   * app do paciente.
   *
   * Quando vem preenchida, a lateral some abaixo de `lg` e esta barra aparece no
   * lugar. Quando não vem, nada muda: os painéis da equipe e da administração
   * continuam com a lateral em qualquer largura, que é o comportamento que eles já
   * tinham. A escolha de amarrar as duas coisas na MESMA prop é deliberada — quem
   * esconder a lateral no celular é obrigado, pelo tipo, a dizer o que entra no
   * lugar dela. Não existe estado "sem navegação nenhuma".
   */
  barraInferior?: ReactNode;
  /**
   * `ampla` (80rem) para tabela de plantão; `leitura` (56rem) para texto corrido.
   * O app do paciente é texto: 80rem faz a linha passar de 120 caracteres, e aí
   * o olho perde a volta da linha.
   */
  larguraDoConteudo?: 'ampla' | 'leitura';
  /**
   * `sistema` — o cinza neutro da referência, com a barra lateral no mesmo tom e
   * o cartão branco subindo dele. É o painel da equipe e a administração.
   *
   * `creme` — a superfície da marca, que o app do paciente mantém. Não é
   * preferência de tom: o app é texto corrido lido por alguém em quimioterapia,
   * e ele veio da landing, onde o creme é a matéria. Trocar ali quebraria a
   * continuidade que faz a porta parecer parte da mesma casa.
   */
  fundo?: 'sistema' | 'creme';
  children: ReactNode;
}) {
  const [barraVisivel, setBarraVisivel] = useState(true);

  return (
    <div
      className={juntar(
        'flex h-dvh overflow-hidden',
        fundo === 'creme'
          ? 'bg-[var(--color-superficie)]'
          : 'superficie-neutra bg-[var(--color-fundo-sistema)]',
      )}
    >
      {barraVisivel && (
        <BarraLateral
          produto={produto}
          contexto={contexto}
          secoes={secoes}
          caminhoAtual={caminhoAtual}
          destaque={destaque}
          rodape={rodape}
          className={barraInferior ? 'hidden lg:flex' : undefined}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <BarraDoTopo
          secoes={secoes}
          caminhoAtual={caminhoAtual}
          barraVisivel={barraVisivel}
          aoAlternarBarra={() => setBarraVisivel((visivel) => !visivel)}
          acoes={acoes}
          identidade={identidade}
          busca={busca}
          ocultarAlternador={Boolean(barraInferior)}
        />
        <main
          className={juntar(
            'min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-8 md:py-7',
            Boolean(barraInferior) && 'pb-28 lg:pb-7',
          )}
        >
          <div
            className={juntar(
              'mx-auto',
              larguraDoConteudo === 'leitura' ? 'max-w-[56rem]' : 'max-w-[80rem]',
            )}
          >
            {children}
          </div>
        </main>
        {barraInferior ? <div className="lg:hidden">{barraInferior}</div> : null}
      </div>
    </div>
  );
}

/* ==========================================================================
   Gráfico de barras por categoria — a peça "Project Analytics" da referência
   ========================================================================== */

/**
 * Barras verticais com rótulo embaixo, alternando cheia e hachurada.
 *
 * A ALTERNÂNCIA NÃO É ENFEITE. Na referência ela distingue visualmente os dias
 * medidos dos dias sem dado, e aqui ela carrega o mesmo tipo de significado:
 * `destacada` marca a barra que o olho deve pegar primeiro. O resto vem
 * hachurado, que lê como presente-mas-secundário — a mesma linguagem que o
 * DC-001 já usa para "sem resposta" na escala, onde hachura significa pendente
 * e nunca "zero".
 *
 * A cor sai de `CORES_DE_DADO` (ADR-005), nunca da escala de risco: isto é
 * volume de operação, não classificação de paciente.
 *
 * A altura mínima de 2px existe para categoria com valor zero: barra de altura
 * zero some, e sumir é diferente de valer zero — quem varre o gráfico precisa
 * ver que a categoria foi medida e deu nada.
 */
export function BarrasPorCategoria({
  itens,
  altura = 'h-40',
}: {
  itens: readonly {
    rotulo: string;
    rotuloCurto: string;
    valor: number;
    destacada?: boolean;
  }[];
  altura?: string;
}) {
  const maior = Math.max(1, ...itens.map((i) => i.valor));

  return (
    <div>
      <div className={juntar('flex items-end gap-2', altura)}>
        {itens.map((item, indice) => {
          const cor = CORES_DE_DADO[indice % CORES_DE_DADO.length];
          const proporcao = item.valor / maior;

          return (
            /* `h-full` é obrigatório, não zelo.

               A altura da barra é percentual, e percentual resolve contra a
               altura do PAI. Sem `h-full` esta coluna tem altura automática —
               ou seja, a altura do próprio conteúdo — e `height: 60%` de `auto`
               é indefinido: o navegador cai no `max(2px, …)` e TODA barra vira
               um fio de dois pixels. Foi exatamente o que aconteceu: o gráfico
               desenhou cinco fios e nenhuma barra. */
            <div key={item.rotulo} className="flex h-full min-w-0 flex-1 flex-col justify-end">
              {/* O valor mora ACIMA da barra, não dentro.

                  Dentro ele some na barra curta e some de novo na barra escura;
                  acima ele sempre lê, e a coluna de números fica reta porque
                  todas as barras terminam na mesma base. */}
              <span className="mb-1.5 text-center font-mono text-[length:var(--texto-mini)] tabular-nums text-[var(--color-texto-suave)]">
                {item.valor}
              </span>
              <div
                title={`${item.rotulo}: ${item.valor}`}
                className="w-full shrink-0 rounded-t-[var(--radius-sistema)] transition-[height] duration-[var(--tempo-transicao)] ease-[var(--ease-interface)]"
                style={{
                  /* A proporção é da altura ÚTIL — o que sobra depois da linha
                     do número, que ocupa lugar fixo no topo da coluna. Sem
                     descontar, a barra do maior valor empurraria o próprio
                     rótulo para fora do quadro. */
                  height: `max(2px, calc(${Math.round(proporcao * 100)}% - 1.5rem))`,
                  backgroundColor: item.destacada ? cor : 'transparent',
                  backgroundImage: item.destacada
                    ? undefined
                    : `repeating-linear-gradient(135deg, ${cor}40 0 4px, transparent 4px 8px)`,
                  boxShadow: item.destacada ? undefined : `inset 0 0 0 1px ${cor}33`,
                }}
              />
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex gap-2 border-t border-[var(--color-borda)] pt-2">
        {itens.map((item) => (
          <span
            key={item.rotulo}
            title={item.rotulo}
            className="min-w-0 flex-1 truncate text-center text-[length:var(--texto-mini)] text-[var(--color-texto-fraco)]"
          >
            {item.rotuloCurto}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ==========================================================================
   Medidor em arco — a peça "Project Progress" da referência
   ========================================================================== */

/**
 * Um arco de 240° com o percentual no meio.
 *
 * Arco e não círculo fechado: o círculo fechado lê como fatia de pizza, e pizza
 * de duas fatias é o gráfico mais criticado que existe. O arco aberto lê como
 * medidor — vai de um mínimo a um máximo — que é o que este número é.
 *
 * Desenhado em SVG com `stroke-dasharray`, sem biblioteca. A landing já carrega
 * GSAP e Framer Motion; puxar uma biblioteca de gráfico para desenhar UM arco
 * acrescentaria peso ao pacote do sistema, que é o lado do produto usado todo
 * dia num navegador de plantão.
 *
 * A cor é `--color-dado-2` (petróleo, 185°) e não a escala de risco: é proporção
 * de operação, não classificação.
 */
export function MedidorEmArco({
  percentual,
  rotulo,
  apoio,
}: {
  /** 0 a 100. Valores fora da faixa são grampeados. */
  percentual: number;
  rotulo: string;
  apoio?: string;
}) {
  const valor = Math.max(0, Math.min(100, Math.round(percentual)));

  /* Raio 42 num quadro 100×100 com traço de 12: sobra 10 de folga para o traço
     não ser cortado pela borda do `viewBox`. */
  const RAIO = 42;
  const VOLTA = 2 * Math.PI * RAIO;
  /* 240° dos 360° da volta. O arco começa em 150° para ficar simétrico. */
  const ARCO = VOLTA * (240 / 360);

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full max-w-[13rem]">
        <svg viewBox="0 0 100 100" className="w-full" role="img" aria-label={`${rotulo}: ${valor}%`}>
          <g transform="rotate(150 50 50)">
            <circle
              cx="50"
              cy="50"
              r={RAIO}
              fill="none"
              stroke="var(--color-superficie-baixa)"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${ARCO} ${VOLTA}`}
            />
            <circle
              cx="50"
              cy="50"
              r={RAIO}
              fill="none"
              stroke="var(--color-dado-2)"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${(ARCO * valor) / 100} ${VOLTA}`}
              style={{ transition: 'stroke-dasharray var(--tempo-cena) var(--ease-interface)' }}
            />
          </g>
        </svg>

        {/* O número no miolo do arco, não embaixo dele: é o que o arco mede, e
            separá-los faria o olho ler duas peças. */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
          <span className="font-mono text-[length:var(--texto-numero)] font-semibold leading-none tabular-nums text-[var(--color-texto)]">
            {valor}%
          </span>
          <span className="mt-1.5 text-[length:var(--texto-mini)] text-[var(--color-texto-suave)]">
            {rotulo}
          </span>
        </div>
      </div>

      {apoio && (
        <p className="mt-1 text-center text-[length:var(--texto-mini)] leading-relaxed text-[var(--color-texto-fraco)]">
          {apoio}
        </p>
      )}
    </div>
  );
}
