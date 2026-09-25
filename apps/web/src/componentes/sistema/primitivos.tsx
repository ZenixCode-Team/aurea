'use client';

/**
 * Primitivos do sistema — do /entrar pra dentro.
 *
 * ESTE MÓDULO É CLIENTE. `Campo` guarda estado próprio (o alternador de mostrar
 * senha), e hook em módulo sem `'use client'` quebra o build de produção sem que
 * typecheck ou lint reclamem — foi exatamente o que aconteceu ao adicionar o
 * alternador. A alternativa seria um arquivo separado só para o campo de senha, e
 * ela perde: o alternador é comportamento do campo, e partir o primitivo em dois
 * para agradar a fronteira servidor/cliente espalharia a decisão por dois lugares.
 * O custo é estes primitivos irem para o pacote do navegador, que é onde as telas
 * que os usam já rodam.
 *
 * Não confundir com `componentes/primitivos.tsx`, que é da landing. São dois
 * vocabulários visuais de propósito: a landing vende, o sistema é usado todo dia
 * por alguém em tratamento e por alguém de plantão.
 *
 * LEI INVIOLÁVEL — `SeloDeRisco` e os tokens `--color-risco-*` só existem no
 * painel da equipe. Se aparecerem em qualquer tela sob `/app`, é bug clínico:
 * o paciente não vê cor de risco, nome de regra nem nome de campo.
 */

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { juntar } from './juntar';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  MouseEventHandler,
  ReactNode,
} from 'react';
import { ROTULO_DA_SITUACAO, ehSomenteData, formatarData, formatarHora } from '@/sistema/formato';
import type { Classificacao, SituacaoNoPainel } from '@/sistema/tipos';

export { juntar };

/* ==========================================================================
   Botão
   ========================================================================== */

type VarianteDeBotao = 'principal' | 'secundario' | 'discreto' | 'perigo';
type TamanhoDeBotao = 'padrao' | 'amplo' | 'compacto';

/**
 * O acabamento do botão (ADR-006).
 *
 * O que havia: preenchimento chapado + `hover:bg-`. Lê como área clicável, não
 * como botão. Três mudanças, e nenhuma delas é cor nova:
 *
 * 1. GRADIENTE DE 6%, não cor chapada. Um botão real recebe mais luz em cima que
 *    embaixo. Seis por cento é abaixo do limiar consciente — ninguém vê o
 *    gradiente, todo mundo vê o volume.
 * 2. LUZ NO TOPO por `inset`, mesmo princípio das superfícies. É o que dá a
 *    quina de cima.
 * 3. O HOVER CLAREIA, o ACTIVE AFUNDA. Clarear sem afundar deixa o botão preso
 *    no ar depois do clique.
 *
 * `--color-superficie-invertida` é o azul profundo da marca. O `hover` de antes
 * ia para `#16221a`, que é VERDE — resquício de quando o fundo da marca era
 * verde (ver o comentário da virada em `globals.css`). Um botão que fica verde
 * ao passar o mouse, num sistema onde verde é faixa clínica, é o erro exato que
 * a lei inviolável 1 proíbe. Agora o hover é o mesmo azul, mais claro.
 */
const ESTILO_DO_BOTAO: Record<VarianteDeBotao, string> = {
  principal: [
    'text-[var(--color-texto-invertido)]',
    'bg-[linear-gradient(to_bottom,#17384d,#0e2739)]',
    'shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_1px_2px_rgba(20,32,26,0.16),0_2px_6px_-1px_rgba(20,32,26,0.12)]',
    'hover:bg-[linear-gradient(to_bottom,#1d445d,#133146)]',
    /* Gradiente de duas paradas iguais e não `bg-[#0e2739]`: a variante pinta
       `background-image`, e trocar só `background-color` no `active` deixaria o
       gradiente por cima — o estado pressionado não apareceria. */
    'active:bg-[linear-gradient(to_bottom,#0e2739,#0e2739)]',
    'active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.3)]',
  ].join(' '),
  secundario: [
    'text-[var(--color-texto)]',
    'bg-[linear-gradient(to_bottom,#ffffff,#f7f4ea)]',
    'shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_0_0_1px_rgba(20,32,26,0.12),0_1px_2px_rgba(20,32,26,0.05)]',
    'hover:bg-[linear-gradient(to_bottom,#ffffff,#fffdf6)]',
    'active:bg-[linear-gradient(to_bottom,#f4f1e2,#f4f1e2)]',
    'active:shadow-[inset_0_1px_2px_rgba(20,32,26,0.12),inset_0_0_0_1px_rgba(20,32,26,0.12)]',
  ].join(' '),
  /* Discreto é o único sem matéria: ele existe para NÃO competir. Ganha
     superfície só sob o cursor, e some de volta. */
  discreto: [
    'text-[var(--color-texto-suave)]',
    'hover:text-[var(--color-texto)] hover:bg-[var(--color-superficie-baixa)]',
    'active:bg-[var(--color-creme-fundo)]',
  ].join(' '),
  perigo: [
    'text-white',
    'bg-[linear-gradient(to_bottom,#b53c26,#a3341f)]',
    'shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(20,32,26,0.16)]',
    'hover:bg-[linear-gradient(to_bottom,#c24429,#ae3922)]',
    'active:bg-[linear-gradient(to_bottom,#a3341f,#a3341f)]',
    'active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.3)]',
  ].join(' '),
};

const TAMANHO_DO_BOTAO: Record<TamanhoDeBotao, string> = {
  padrao: 'px-4 py-2.5 text-sm',
  /* Alvo de toque grande: o paciente pode estar com tremor ou fraqueza. */
  amplo: 'w-full px-5 py-4 text-base',
  compacto: 'px-2.5 py-1.5 text-xs',
};

interface PropsDoBotao extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteDeBotao;
  tamanho?: TamanhoDeBotao;
}

export function Botao({
  variante = 'principal',
  tamanho = 'padrao',
  className,
  ...resto
}: PropsDoBotao) {
  return (
    <button
      {...resto}
      className={juntar(
        'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sistema)] font-medium',
        /* `transition-colors` não bastava: as variantes agora mudam SOMBRA e
           posição no clique, e sem elas na lista o afundar era instantâneo
           enquanto a cor deslizava — dois tempos para um gesto só. */
        'transition-[background,box-shadow,transform,color] duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
        'active:translate-y-px',
        'disabled:cursor-not-allowed disabled:opacity-45',
        ESTILO_DO_BOTAO[variante],
        TAMANHO_DO_BOTAO[tamanho],
        className,
      )}
    />
  );
}

/**
 * Um link com aparência de botão.
 *
 * Existe para evitar `<Link><Botao/></Link>`, que produz `<a><button>` — aninhamento
 * interativo inválido. Leitor de tela anuncia dois controles onde há um, e o teclado
 * para duas vezes no mesmo destino. Quem navega, navega; quem age, age.
 */
export function LinkComoBotao({
  href,
  children,
  variante = 'principal',
  tamanho = 'padrao',
  className,
}: {
  href: string;
  children: ReactNode;
  variante?: VarianteDeBotao;
  tamanho?: TamanhoDeBotao;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={juntar(
        'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sistema)] font-medium',
        /* `transition-colors` não bastava: as variantes agora mudam SOMBRA e
           posição no clique, e sem elas na lista o afundar era instantâneo
           enquanto a cor deslizava — dois tempos para um gesto só. */
        'transition-[background,box-shadow,transform,color] duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
        'active:translate-y-px',
        ESTILO_DO_BOTAO[variante],
        TAMANHO_DO_BOTAO[tamanho],
        className,
      )}
    >
      {children}
    </Link>
  );
}

/* ==========================================================================
   Campos
   ========================================================================== */

interface PropsDoCampo extends InputHTMLAttributes<HTMLInputElement> {
  rotulo: string;
  ajuda?: string;
  erro?: string;
  /** Números clínicos vão em mono: valor que se lê errado tem consequência. */
  mono?: boolean;
  /**
   * Só faz sentido com `type="password"`. Fica aqui em `Campo` — não numa tela —
   * porque toda senha do sistema (entrar, primeiro acesso, trocar senha) merece o
   * mesmo alternador; resolver uma vez aqui evita reinventar (e esquecer) em cada tela.
   */
  comAlternadorDeSenha?: boolean;
}

export function Campo({
  rotulo,
  ajuda,
  erro,
  mono,
  className,
  id,
  comAlternadorDeSenha,
  type,
  ...resto
}: PropsDoCampo) {
  const identificador = id ?? `campo-${rotulo.toLowerCase().replace(/\s+/g, '-')}`;
  const idDaAjuda = ajuda ? `${identificador}-ajuda` : undefined;
  const idDoErro = erro ? `${identificador}-erro` : undefined;
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const mostraAlternador = comAlternadorDeSenha && type === 'password';
  const tipoEfetivo = mostraAlternador && senhaVisivel ? 'text' : type;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={identificador} className="text-sm font-medium text-[var(--color-texto)]">
        {rotulo}
      </label>
      {ajuda && (
        <p id={idDaAjuda} className="text-xs text-[var(--color-texto-fraco)]">
          {ajuda}
        </p>
      )}
      <div className="relative">
        <input
          {...resto}
          type={tipoEfetivo}
          id={identificador}
          aria-describedby={juntar(idDaAjuda, idDoErro) || undefined}
          aria-invalid={erro ? true : undefined}
          className={juntar(
            'w-full rounded-[var(--radius-sistema)] border bg-[var(--color-superficie-alta)] px-3 py-2.5 text-base',
            'text-[var(--color-texto)] placeholder:text-[var(--color-texto-fraco)]',
            'transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
            mono && 'font-mono tabular-nums',
            mostraAlternador && 'pr-16',
            erro
              ? 'border-[var(--color-risco-vermelho)]'
              : 'border-[var(--color-borda-forte)] focus:border-[var(--color-texto-suave)]',
            className,
          )}
        />
        {mostraAlternador && (
          <button
            type="button"
            onClick={() => setSenhaVisivel((atual) => !atual)}
            aria-label={senhaVisivel ? 'Ocultar senha' : 'Mostrar senha'}
            className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-[var(--color-texto-suave)] hover:text-[var(--color-texto)]"
          >
            {senhaVisivel ? 'Ocultar' : 'Mostrar'}
          </button>
        )}
      </div>
      {erro && (
        <p id={idDoErro} role="alert" className="text-xs text-[var(--color-risco-vermelho)]">
          {erro}
        </p>
      )}
    </div>
  );
}

/**
 * Escolha de sim ou não em alvo grande.
 *
 * É o campo mais usado do check-in — toda porta de sintoma é uma destas. Botão
 * pequeno aqui custa uma resposta errada por dia em quem está com tremor.
 */
export function EscolhaSimNao({
  pergunta,
  ajuda,
  valor,
  aoEscolher,
}: {
  pergunta: string;
  ajuda?: string;
  valor: boolean | null;
  aoEscolher(valor: boolean): void;
}) {
  return (
    /* As medidas aqui são as do DC-001, e elas são CLÍNICAS, não estéticas: quem
       responde pode estar no pior dia do ciclo, com tremor, fraqueza, visão
       embaçada pelo colírio da sessão. Estavam todas menores do que o documento
       manda — a pergunta em 18px onde o mínimo é 28, a opção em 16px onde o
       mínimo é 20 —, e "menor" aqui significa "mais difícil de responder para
       quem está passando mal".

       `leading-[1.25]` explícito e não `leading-snug`: a pergunta é a linha que
       precisa ser lida de primeira, e o DC-001 fixa a entrelinha junto com o
       corpo. Deixá-la no utilitário faria ela mudar se alguém ajustasse a escala
       do Tailwind. */
    <fieldset className="flex flex-col gap-4">
      {/* `mb-2` explícito, e não o `gap` do fieldset.

          `<legend>` é o elemento mais estranho do HTML: ele é posicionado pelo
          navegador em relação à borda do fieldset e NÃO participa do layout
          flex do pai. O `gap-4` do contêiner não valia para ele, e a pergunta
          nascia colada no primeiro alvo de toque — que é onde ela menos pode
          estar, porque é a distância que separa ler a pergunta de responder por
          engano. */}
      <legend className="mb-2 text-[length:var(--texto-pergunta)] font-medium leading-[1.25] tracking-[-0.01em] text-[var(--color-texto)]">
        {pergunta}
      </legend>
      {ajuda && (
        <p className="text-[length:var(--texto-leitura)] leading-relaxed text-[var(--color-texto-suave)]">
          {ajuda}
        </p>
      )}
      {/* Empilhados, não lado a lado.

          Lado a lado cada alvo fica com 169px numa tela de 390px. Empilhados
          ficam com a largura toda: o alvo dobra sem custar um pixel de altura, e
          quem erra o toque com a mão trêmula erra menos. O gap de 12px é o do
          DC-001, e existe para que um tremor não transforme "Não" em "Sim". */}
      <div className="flex flex-col gap-3">
        {[
          { texto: 'Sim', escolha: true },
          { texto: 'Não', escolha: false },
        ].map(({ texto, escolha }) => (
          <button
            key={texto}
            type="button"
            aria-pressed={valor === escolha}
            onClick={() => aoEscolher(escolha)}
            className={juntar(
              'flex min-h-14 w-full items-center justify-center rounded-[var(--radius-sistema)] border px-5 py-4',
              'text-[length:var(--texto-opcao)] font-medium',
              'transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
              valor === escolha
                ? 'border-[var(--color-superficie-invertida)] bg-[var(--color-superficie-invertida)] text-[var(--color-texto-invertido)]'
                : 'border-[var(--color-borda-forte)] bg-[var(--color-superficie-alta)] text-[var(--color-texto)] hover:bg-[var(--color-superficie-baixa)]',
            )}
          >
            {texto}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/* ==========================================================================
   Superfícies
   ========================================================================== */

/**
 * Cartão — a superfície de conteúdo do sistema.
 *
 * A borda de 1px saiu e virou `inset … 0 0 0 1px` dentro da elevação (ADR-006).
 * Não é preciosismo: `border` ocupa caixa e empurra o conteúdo, então cartão com
 * borda e cartão sem borda nunca alinham na mesma grade. Como `box-shadow`
 * interno, o filete existe visualmente e não ocupa espaço nenhum — duas colunas
 * lado a lado fecham na mesma linha de base.
 *
 * `vivo` liga a resposta ao cursor, e só deve ser ligado quando o cartão INTEIRO
 * leva a algum lugar. Cartão que sobe ao passar o mouse e não faz nada ao clicar
 * é promessa não cumprida — o olho lê elevação como affordance.
 */
export function Cartao({
  children,
  className,
  comoArtigo = false,
  vivo = false,
}: {
  children: ReactNode;
  className?: string;
  comoArtigo?: boolean;
  vivo?: boolean;
}) {
  const Elemento = comoArtigo ? 'article' : 'div';
  return (
    <Elemento className={juntar(vivo ? 'superficie-viva' : 'superficie', className)}>
      {children}
    </Elemento>
  );
}

export function TituloDePagina({
  titulo,
  apoio,
  acao,
}: {
  titulo: string;
  apoio?: string;
  acao?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        {/* `.titulo` é a Bricolage estreitada — a assinatura tipográfica do
            sistema, definida em `globals.css` e que até aqui nenhuma tela do
            painel usava: o h1 saía na sans comum com `font-medium`, que é o
            mesmo peso do título de bloco logo abaixo. Dois níveis com a mesma
            voz não é hierarquia, é repetição. A regra do `globals.css` é que
            ela vive SÓ no h1, e é exatamente aqui. */}
        <h1 className="titulo text-[length:var(--texto-pagina)] text-[var(--color-texto)]">
          {titulo}
        </h1>
        {apoio && (
          <p className="mt-2 text-[length:var(--texto-corpo)] leading-relaxed text-[var(--color-texto-suave)]">
            {apoio}
          </p>
        )}
      </div>
      {acao}
    </header>
  );
}

export function Rotulo({ children }: { children: ReactNode }) {
  return (
    <span className="font-mono text-[length:var(--texto-micro)] font-medium uppercase tracking-[0.18em] text-[var(--color-texto-fraco)]">
      {children}
    </span>
  );
}

/** Número clínico. Sempre mono, sempre tabular — coluna de valores tem que alinhar. */
export function Medida({ children }: { children: ReactNode }) {
  return <span className="font-mono tabular-nums">{children}</span>;
}

/* ==========================================================================
   Estados — vazio, carregando, erro
   ========================================================================== */

export function EstadoVazio({
  titulo,
  descricao,
  acao,
}: {
  titulo: string;
  descricao?: string;
  acao?: ReactNode;
}) {
  return (
    /* A borda tracejada saiu. Tracejado é a convenção de "solte um arquivo aqui"
       e de espaço reservado de protótipo — nas duas leituras ele diz que a área
       está QUEBRADA. Vazio legítimo (nenhum paciente vermelho hoje) é uma boa
       notícia no plantão, e não pode parecer erro.

       No lugar: um poço raso. A área lê como lugar preparado e ainda não
       ocupado, que é a verdade. */
    <div className="superficie-afundada flex flex-col items-center gap-3 px-6 py-14 text-center">
      {/* Traço curto acima do texto. Dá um centro óptico ao bloco: sem ele o
          texto solto no meio de um poço largo flutua sem âncora. */}
      <span aria-hidden className="h-px w-8 bg-[var(--color-borda-forte)]" />
      <p className="text-[length:var(--texto-corpo-amplo)] font-medium text-[var(--color-texto)]">
        {titulo}
      </p>
      {descricao && (
        <p className="max-w-md text-[length:var(--texto-corpo)] leading-relaxed text-[var(--color-texto-suave)]">
          {descricao}
        </p>
      )}
      {acao}
    </div>
  );
}

export function Carregando({ linhas = 3 }: { linhas?: number }) {
  return (
    <div className="flex flex-col gap-2" role="status" aria-live="polite">
      <span className="sr-only">Carregando</span>
      {Array.from({ length: linhas }, (_, indice) => (
        <div
          key={indice}
          /* Varredura, e não `animate-pulse`. Pulsar é a opacidade do bloco
             inteiro indo e voltando: a tela toda respira junto e lê como falha
             de renderização. A varredura é uma luz passando por cima — lê como
             algo sendo preenchido, que é o que está acontecendo.

             A largura decresce por linha (100% · 92% · 84% …, piso em 60%): bloco
             de larguras iguais lê como tabela vazia, larguras irregulares leem
             como texto. */
          className="esqueleto h-10 rounded-[var(--radius-sistema)]"
          style={{
            animationDelay: `${indice * 90}ms`,
            width: `${Math.max(60, 100 - indice * 8)}%`,
          }}
        />
      ))}
    </div>
  );
}

export function Aviso({
  tom = 'informacao',
  titulo,
  children,
}: {
  tom?: 'informacao' | 'atencao' | 'grave';
  titulo?: string;
  children: ReactNode;
}) {
  const estilo = {
    informacao: 'border-[var(--color-borda-forte)] bg-[var(--color-superficie-baixa)]',
    atencao: 'border-[var(--color-risco-amarelo)] bg-[var(--color-risco-amarelo-fundo)]',
    grave: 'border-[var(--color-risco-vermelho)] bg-[var(--color-risco-vermelho-fundo)]',
  }[tom];

  return (
    <div
      role={tom === 'grave' ? 'alert' : 'status'}
      /* `role` sozinho tem `aria-live` implícito na spec, mas nem todo par leitor de
         tela/navegador honra o implícito de forma confiável — o mesmo motivo que já
         faz `Carregando` (acima) declarar os dois juntos. `alert` já é assertivo por
         definição; só os tons não-graves precisam do `polite` explícito. */
      aria-live={tom === 'grave' ? undefined : 'polite'}
      className={juntar('rounded-[var(--radius-sistema)] border px-4 py-3 text-sm', estilo)}
    >
      {titulo && <p className="mb-1 font-medium text-[var(--color-texto)]">{titulo}</p>}
      <div className="text-[var(--color-texto-suave)]">{children}</div>
    </div>
  );
}

/* ==========================================================================
   Tabela — densidade é qualidade no painel
   ========================================================================== */

export function Tabela({
  children,
  rotulo,
  larguraMinima,
}: {
  children: ReactNode;
  rotulo: string;
  /**
   * Largura abaixo da qual a tabela passa a rolar na horizontal em vez de espremer as
   * colunas, ex.: `'62rem'`. Sem isso o navegador reparte o espaco que falta comprimindo
   * as colunas de texto ate elas quebrarem palavra por linha, que foi o que aconteceu
   * com a coluna Descricao da tela de conjuntos.
   */
  larguraMinima?: string;
}) {
  const referencia = useRef<HTMLDivElement>(null);
  const [sobra, setSobra] = useState({ antes: false, depois: false });

  /**
   * Rolagem sem indicio nenhum le como tela cortada, e nao como tela que rola.
   *
   * Dez tabelas rolam na horizontal no celular. Sem marca na borda, a pessoa ve a
   * coluna terminar no meio e conclui que o sistema esta quebrado, que foi a
   * primeira leitura de quem abriu a tela de conjuntos. O desvanecer aparece so no
   * lado que ainda tem conteudo, entao ele tambem diz PARA QUE LADO arrastar.
   *
   * O `tabIndex` acompanha: regiao que rola precisa ser alcancavel pelo teclado, e
   * so entra na ordem de tabulacao quando existe rolagem de fato.
   */
  useEffect(() => {
    const caixa = referencia.current;
    if (!caixa) return;
    const tabela = caixa.firstElementChild;

    /* Arrow, e nao `function medir()`: declaracao de funcao e hoisted, e o
       compilador nao consegue provar que ela so roda depois da guarda de `caixa`,
       entao ele descarta o estreitamento e reclama de null em cada acesso. */
    const medir = () => {
      const alcance = caixa.scrollWidth - caixa.clientWidth;
      setSobra({
        antes: caixa.scrollLeft > 1,
        depois: alcance > 1 && caixa.scrollLeft < alcance - 1,
      });
    };

    medir();
    caixa.addEventListener('scroll', medir, { passive: true });
    /* Observa a TABELA, e nao a caixa: quando as linhas chegam da API, a caixa
       mantem o tamanho e so o conteudo cresce. */
    const observador = new ResizeObserver(medir);
    observador.observe(caixa);
    if (tabela) observador.observe(tabela);
    return () => {
      caixa.removeEventListener('scroll', medir);
      observador.disconnect();
    };
  }, []);

  const rola = sobra.antes || sobra.depois;

  return (
    <div className="relative">
      <div
        ref={referencia}
        className="overflow-x-auto"
        role={rola ? 'region' : undefined}
        aria-label={rola ? `${rotulo}, rola na horizontal` : undefined}
        tabIndex={rola ? 0 : undefined}
      >
        <table
          style={larguraMinima ? { minWidth: larguraMinima } : undefined}
          className="w-full border-collapse text-sm"
        >
          <caption className="sr-only">{rotulo}</caption>
          {children}
        </table>
      </div>

      {sobra.antes && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[var(--color-superficie-alta)] to-transparent"
        />
      )}
      {sobra.depois && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--color-superficie-alta)] to-transparent"
        />
      )}
    </div>
  );
}

/**
 * Data em cima, hora embaixo.
 *
 * `03/08/2026 as 10:11` numa linha so custa 11.5rem de coluna. Quebrado em duas
 * linhas custa 7.5rem e nao perde nada: a hora continua na tela, nao foi para o
 * `title` nem para o detalhe.
 *
 * `ehSomenteData` esta no caminho porque coluna `@db.Date` nao tem hora. Formatar
 * dia civil como instante produziria "00:00", uma hora que ninguem registrou.
 */
export function DataEmDuasLinhas({ iso }: { iso: string }) {
  return (
    <>
      <span className="block">{formatarData(iso)}</span>
      {!ehSomenteData(iso) && (
        <span className="block text-xs text-[var(--color-texto-fraco)]">
          {formatarHora(iso)}
        </span>
      )}
    </>
  );
}

/**
 * Coluna com largura e alinhamento declarados. A forma curta (uma string) continua
 * valendo para as tabelas que nao precisam repartir espaco.
 */
export interface ColunaDaTabela {
  readonly rotulo: string;
  /** Largura declarada, ex.: `'12%'` ou `'9rem'`. */
  readonly largura?: string;
  readonly alinhamento?: 'esquerda' | 'direita';
}

export function CabecalhoDaTabela({
  colunas,
}: {
  colunas: readonly (string | ColunaDaTabela)[];
}) {
  return (
    <thead>
      <tr className="border-b border-[var(--color-borda-forte)]">
        {colunas.map((coluna) => {
          const definicao: ColunaDaTabela =
            typeof coluna === 'string' ? { rotulo: coluna } : coluna;
          return (
            <th
              key={definicao.rotulo}
              scope="col"
              style={definicao.largura ? { width: definicao.largura } : undefined}
              className={juntar(
                'px-3 py-2 font-mono text-[length:var(--texto-micro)] font-medium uppercase text-[var(--color-texto-fraco)]',
                'tracking-[0.14em]',
                /* Cabecalho nao quebra linha. Com espacejamento de 0.14em a quebra
                   separa PUBLICADO de EM e a coluna passa a parecer duas. Quando nao
                   couber, quem cede e a tabela: ela rola na horizontal. */
                'whitespace-nowrap',
                definicao.alinhamento === 'direita' ? 'text-right' : 'text-left',
              )}
            >
              {definicao.rotulo}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

export function LinhaDaTabela({
  children,
  className,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  onClick?: MouseEventHandler<HTMLTableRowElement>;
}) {
  return (
    <tr
      onClick={onClick}
      className={juntar(
        'border-b border-[var(--color-borda)] last:border-0 hover:bg-[var(--color-superficie-baixa)]',
        className,
      )}
    >
      {children}
    </tr>
  );
}

export function Celula({
  children,
  mono = false,
  inteira = false,
  alinhamento,
  className,
}: {
  children: ReactNode;
  mono?: boolean;
  /**
   * Impede a quebra de linha. Data, hora e identificador sao unidades indivisiveis:
   * `03/08/2026 as 10:11` partido em duas linhas vira duas informacoes na leitura.
   */
  inteira?: boolean;
  alinhamento?: 'esquerda' | 'direita';
  className?: string;
}) {
  return (
    <td
      className={juntar(
        'px-3 py-2.5 align-top text-[var(--color-texto)]',
        mono && 'font-mono tabular-nums',
        inteira && 'whitespace-nowrap',
        alinhamento === 'direita' && 'text-right',
        className,
      )}
    >
      {children}
    </td>
  );
}

/* ==========================================================================
   Selo de risco — SOMENTE no painel da equipe
   ========================================================================== */

const ESTILO_DO_SELO: Record<SituacaoNoPainel, string> = {
  VERMELHO:
    'border-[var(--color-risco-vermelho)] bg-[var(--color-risco-vermelho-fundo)] text-[var(--color-risco-vermelho)]',
  AMARELO:
    'border-[var(--color-risco-amarelo)] bg-[var(--color-risco-amarelo-fundo)] text-[var(--color-risco-amarelo)]',
  VERDE:
    'border-[var(--color-risco-verde)] bg-[var(--color-risco-verde-fundo)] text-[var(--color-risco-verde)]',
  SEM_RESPOSTA_HOJE:
    'border-[var(--color-risco-silencio)] bg-[var(--color-risco-silencio-fundo)] text-[var(--color-risco-silencio)]',
  NAO_CLASSIFICADA:
    'border-[var(--color-risco-silencio)] bg-[var(--color-risco-silencio-fundo)] text-[var(--color-risco-silencio)]',
};

/**
 * A escala de triagem como selo.
 *
 * Traz o texto junto da cor de propósito: daltonismo é comum, plantão tem monitor
 * ruim, e classificação lida errado é dano clínico. Cor sozinha nunca é o sinal.
 */
export function SeloDeRisco({
  situacao,
  className,
}: {
  situacao: SituacaoNoPainel | Classificacao;
  className?: string;
}) {
  const chave = situacao as SituacaoNoPainel;
  return (
    <span
      className={juntar(
        'inline-flex items-center gap-1.5 rounded-[var(--radius-pilula)] border px-2.5 py-1',
        'text-xs font-medium',
        ESTILO_DO_SELO[chave],
        className,
      )}
    >
      {/* O ponto reforça a leitura de relance; o texto é que carrega o significado,
          porque daltonismo é comum e monitor de plantão é ruim. */}
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {ROTULO_DA_SITUACAO[chave]}
    </span>
  );
}

/**
 * Marca de conjunto não validado clinicamente.
 *
 * A API devolve `validadoClinicamente: false` enquanto ninguém com responsabilidade
 * clínica assinou os cortes. A interface é obrigada a mostrar — omitir seria
 * apresentar número provisório como se fosse conduta estabelecida.
 */
export function SeloDeNaoValidado() {
  return (
    /* `rounded-full` so fecha bem em conteudo de uma linha. Quebrado, o raio total
       vira uma bolha e o selo deixa de parecer selo. */
    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-[var(--color-borda-forte)] bg-[var(--color-superficie-baixa)] px-2.5 py-0.5 font-mono text-[length:var(--texto-nano)] uppercase tracking-[0.1em] text-[var(--color-texto-suave)]">
      Não validado clinicamente
    </span>
  );
}
