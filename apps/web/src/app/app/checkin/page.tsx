'use client';

/**
 * P2 — Check-in. A tela mais importante do sistema.
 *
 * Uma pergunta por vez. `buscarArvoreDeTriagem()` devolve ramos (um por sintoma);
 * cada ramo é uma porta booleana seguida de detalhes que só aparecem se a porta
 * for "sim". A árvore inteira é achatada numa lista de passos e, a cada resposta,
 * a lista de passos VISÍVEIS é recalculada a partir de `dependeDe` — assim, dizer
 * "não" numa porta faz os detalhes daquele ramo desaparecerem do fluxo sozinhos.
 *
 * O resultado é renderizado dentro desta mesma página (fase "resultado"), como o
 * briefing permite. `/app/checkin/resultado` existe só como redirecionamento.
 *
 * Lei clínica: esta tela nunca lê nem mostra classificação, regra ou nome de campo
 * técnico — só `RetornoDoCheckin.orientacoes`, que é texto pronto escrito pela equipe.
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Aviso,
  Botao,
  Campo,
  Cartao,
  Carregando,
  EscolhaSimNao,
  EstadoVazio,
  LinkComoBotao,
  Rotulo,
  juntar,
} from '@/componentes/sistema/primitivos';
import { ROTULO_DO_ESFORCO, ROTULO_DO_LOCAL_DE_DOR } from '@aurea/contratos';
import { buscarArvoreDeTriagem, enviarCheckin } from '@/sistema/fonte';
import type {
  CampoDaTriagem,
  RamoDaTriagem,
  RespostasDoCheckin,
  RetornoDoCheckin,
  ValorDeResposta,
} from '@/sistema/tipos';

const CHAVE_CHECKIN_DE_HOJE = 'aurea.checkinDeHoje';

interface Passo {
  readonly rotuloDoRamo: string;
  readonly campo: CampoDaTriagem;
}

function construirPassos(arvore: readonly RamoDaTriagem[]): readonly Passo[] {
  const todos: Passo[] = [];
  for (const ramo of arvore) {
    todos.push({ rotuloDoRamo: ramo.rotulo, campo: ramo.porta });
    for (const detalhe of ramo.detalhes) {
      todos.push({ rotuloDoRamo: ramo.rotulo, campo: detalhe });
    }
  }
  return todos;
}

function estaVisivel(campo: CampoDaTriagem, respostas: RespostasDoCheckin): boolean {
  if (!campo.dependeDe) return true;
  return respostas[campo.dependeDe.campo] === campo.dependeDe.valor;
}

type Fase = 'carregando' | 'erro' | 'perguntas' | 'enviando' | 'resultado';

export default function PaginaDeCheckin() {
  const router = useRouter();
  const [fase, setFase] = useState<Fase>('carregando');
  const [mensagemDeErro, setMensagemDeErro] = useState('');
  const [arvore, setArvore] = useState<readonly RamoDaTriagem[]>([]);
  const [respostas, setRespostas] = useState<RespostasDoCheckin>({});
  const [indice, setIndice] = useState(0);
  const [resultado, setResultado] = useState<RetornoDoCheckin | null>(null);
  /**
   * O Aviso de erro é o mesmo componente para "não carregou o questionário" e
   * "não conseguiu enviar", mas só o segundo caso tem como retentar sem perder
   * trabalho (as respostas já estão no state). Guardamos a origem só pra decidir
   * se o botão "Tentar de novo" aparece — o texto do Aviso já diz qual foi.
   */
  const [origemDoErro, setOrigemDoErro] = useState<'carregar' | 'enviar' | null>(null);

  useEffect(() => {
    let cancelado = false;
    buscarArvoreDeTriagem()
      .then((dados) => {
        if (cancelado) return;
        setArvore(dados);
        setFase('perguntas');
      })
      .catch(() => {
        if (!cancelado) {
          setMensagemDeErro('Não foi possível carregar o questionário de hoje. Tente novamente em instantes.');
          setOrigemDoErro('carregar');
          setFase('erro');
        }
      });
    return () => {
      cancelado = true;
    };
  }, []);

  const todosOsPassos = useMemo(() => construirPassos(arvore), [arvore]);
  const passos = useMemo(
    () => todosOsPassos.filter((passo) => estaVisivel(passo.campo, respostas)),
    [todosOsPassos, respostas],
  );
  const passoAtual = passos[indice];

  async function enviar(respostasFinais: RespostasDoCheckin) {
    setFase('enviando');
    try {
      const retorno = await enviarCheckin(respostasFinais);
      sessionStorage.setItem(CHAVE_CHECKIN_DE_HOJE, JSON.stringify(retorno));
      setResultado(retorno);
      setFase('resultado');
    } catch {
      setMensagemDeErro('Não conseguimos enviar suas respostas agora. Tente de novo em instantes.');
      setOrigemDoErro('enviar');
      setFase('erro');
    }
  }

  function responderEAvancar(valor: ValorDeResposta) {
    if (!passoAtual) return;
    const novasRespostas: RespostasDoCheckin = { ...respostas, [passoAtual.campo.campo]: valor };
    setRespostas(novasRespostas);

    const proximosVisiveis = todosOsPassos.filter((passo) => estaVisivel(passo.campo, novasRespostas));
    const proximoIndice = indice + 1;
    if (proximoIndice >= proximosVisiveis.length) {
      void enviar(novasRespostas);
    } else {
      setIndice(proximoIndice);
    }
  }

  function voltar() {
    if (indice === 0) {
      router.push('/app');
      return;
    }
    setIndice((atual) => atual - 1);
  }

  if (fase === 'carregando') {
    return <Carregando linhas={4} />;
  }

  if (fase === 'erro') {
    return (
      <div className="flex flex-col gap-4">
        <Aviso tom="grave" titulo="Algo não carregou">
          {mensagemDeErro}
        </Aviso>
        {/* Só reenvia quando o erro foi no envio: as respostas já estão no state e
            refazer o questionário do zero seria punir a pessoa por uma falha nossa. */}
        {origemDoErro === 'enviar' && (
          <Botao type="button" tamanho="amplo" onClick={() => void enviar(respostas)}>
            Tentar de novo
          </Botao>
        )}
      </div>
    );
  }

  if (fase === 'resultado') {
    if (!resultado) return <Carregando linhas={4} />;
    return <ResultadoDoCheckin resultado={resultado} />;
  }

  if (fase === 'enviando') {
    return <Carregando linhas={3} />;
  }

  if (passos.length === 0) {
    return (
      <EstadoVazio
        titulo="Nenhuma pergunta disponível agora"
        descricao="Tente novamente em alguns instantes."
      />
    );
  }

  if (!passoAtual) {
    return <Carregando linhas={3} />;
  }

  return (
    /* O questionário ancora POR BAIXO, e isto é decisão de alcance, não de
       composição.
     
       Medido antes: o conteúdo terminava a 330px do topo numa janela de 844px.
       Os dois alvos de toque ficavam no terço SUPERIOR da tela — a região mais
       longe do polegar de quem segura o telefone com uma mão só, que é como
       alguém fraco segura o telefone. Sobravam 500px de creme vazio embaixo,
       exatamente onde a mão está.
     
       `mt-auto` no bloco da pergunta empurra ele e tudo o que vem depois para a
       base do contêiner. O efeito é que o texto CRESCE PARA CIMA quando a
       pergunta é longa ou tem ajuda, e os alvos de toque ficam parados.
     
       Parados é o ponto. Centralizar o bloco também tiraria o vazio, mas faria a
       tela inteira pular a cada pergunta, porque cada tipo de campo tem altura
       diferente — e o DC-001 é explícito: quem está enjoado responde num
       ambiente parado. Âncora embaixo dá as duas coisas: alcance e imobilidade
       onde o dedo encosta.
     
       `16rem` desconta o cabeçalho e a barra inferior do app; `min-h` e não `h`
       para que pergunta comprida faça a página rolar em vez de espremer. */
    <div className="flex min-h-[calc(100svh-16rem)] flex-col gap-6">
      {/* Pontos, não "Pergunta 1 de 5".
          O DC-001 decide isso por extenso, e o motivo é contraintuitivo o
          bastante para valer a repetição aqui: número explícito de passos
          DESANIMA quem está mal. Saber que ainda faltam quatro perguntas é
          motivo para fechar o app no dia em que responder mais importa — e o dia
          em que a pessoa está pior é exatamente o dia com mais perguntas, porque
          cada "sim" abre o ramo de detalhe.

          O ponto diz onde você está sem dizer quanto falta. A tela tinha as duas
          coisas que o documento proíbe: o contador numerado E a barra, que é o
          mesmo número em forma de régua. */}
      <PassosEmPontos atual={indice} total={passos.length} />

      <Rotulo>{passoAtual.rotuloDoRamo}</Rotulo>

      <div className="mt-auto" />

      <PassoDoQuestionario
        key={passoAtual.campo.campo}
        campo={passoAtual.campo}
        valorAtual={respostas[passoAtual.campo.campo] ?? null}
        aoResponder={responderEAvancar}
      />

      <Botao variante="discreto" tamanho="padrao" type="button" onClick={voltar}>
        Voltar
      </Botao>
    </div>
  );
}

/**
 * O progresso do questionário, em pontos.
 *
 * O ponto da vez é uma barra curta, e não um ponto maior: crescer o ponto muda
 * a área e chama atenção como se algo tivesse acontecido ali. Alongar move a
 * leitura na direção da leitura, que é o que "você está aqui" precisa dizer.
 *
 * `aria-hidden` no desenho e a contagem no texto para leitor de tela: a pessoa
 * que navega por áudio PRECISA do número — para ela o argumento de desânimo não
 * se aplica do mesmo jeito, e navegar às cegas sem saber o tamanho do formulário
 * é pior. É a mesma informação, servida de dois jeitos.
 */
function PassosEmPontos({ atual, total }: { atual: number; total: number }) {
  return (
    <div>
      <span className="sr-only" role="status" aria-live="polite">
        Pergunta {atual + 1} de {total}
      </span>
      <div aria-hidden className="flex items-center gap-1.5">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={juntar(
              'h-1.5 rounded-[var(--radius-pilula)] transition-all duration-[var(--tempo-interface)] ease-[var(--ease-interface)]',
              i === atual
                ? 'w-6 bg-[var(--color-texto)]'
                : i < atual
                  ? 'w-1.5 bg-[var(--color-texto)]/35'
                  : 'w-1.5 bg-[var(--color-texto)]/15',
            )}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Como uma opção do questionário é ESCRITA para o paciente.
 *
 * Os dois mapas vivem em `@aurea/contratos`, ao lado das listas que eles
 * traduzem — identificador e jeito de dizê-lo são a mesma decisão, e separá-los
 * é como o próximo valor entra na lista sem rótulo e vaza cru para a tela.
 *
 * Uma função e não um mapa só: os campos de opção do questionário vêm de listas
 * diferentes (local de dor, esforço com falta de ar), e a tela não sabe de qual.
 * Procurar nos dois é mais honesto que obrigar o contrato a fundir listas que
 * não têm nada a ver uma com a outra.
 */
function rotuloDaOpcao(opcao: string): string {
  const mapas: Record<string, string>[] = [ROTULO_DO_LOCAL_DE_DOR, ROTULO_DO_ESFORCO];
  for (const mapa of mapas) {
    const rotulo = mapa[opcao];
    if (rotulo) return rotulo;
  }
  return opcao;
}

/* ==========================================================================
   Um passo do questionário — despacha pelo tipo do campo
   ========================================================================== */

function PassoDoQuestionario({
  campo,
  valorAtual,
  aoResponder,
}: {
  campo: CampoDaTriagem;
  valorAtual: ValorDeResposta;
  aoResponder(valor: ValorDeResposta): void;
}) {
  if (campo.tipo === 'BOOLEANO') {
    return (
      <EscolhaSimNao
        pergunta={campo.pergunta}
        ajuda={campo.ajuda}
        valor={typeof valorAtual === 'boolean' ? valorAtual : null}
        aoEscolher={aoResponder}
      />
    );
  }

  if (campo.tipo === 'OPCAO') {
    return (
      <fieldset className="flex flex-col gap-4">
        {/* `mb-2` pelo mesmo motivo do `EscolhaSimNao`: `<legend>` não participa
            do layout flex do fieldset, então o `gap` não vale para ele. */}
        <legend className="mb-2 text-[length:var(--texto-pergunta)] font-medium leading-[1.25] tracking-[-0.01em] text-[var(--color-texto)]">
          {campo.pergunta}
        </legend>
        {campo.ajuda && (
          <p className="text-[length:var(--texto-leitura)] leading-relaxed text-[var(--color-texto-suave)]">
            {campo.ajuda}
          </p>
        )}
        <div className="flex flex-col gap-3">
          {(campo.opcoes ?? []).map((opcao) => (
            <button
              key={opcao}
              type="button"
              aria-pressed={valorAtual === opcao}
              onClick={() => aoResponder(opcao)}
              className={juntar(
                'flex min-h-14 w-full items-center rounded-[var(--radius-sistema)] border px-5 py-4 text-left',
                'text-[length:var(--texto-opcao)] font-medium',
                'transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                valorAtual === opcao
                  ? 'border-[var(--color-superficie-invertida)] bg-[var(--color-superficie-invertida)] text-[var(--color-texto-invertido)]'
                  : 'border-[var(--color-borda-forte)] bg-[var(--color-superficie-alta)] text-[var(--color-texto)] hover:bg-[var(--color-superficie-baixa)]',
              )}
            >
              {/* 🔴 Era `{opcao}` — o identificador cru do contrato.

                  A tela mostrava `BOCA_OU_GARGANTA` e `OSSOS_OU_ARTICULACOES`
                  como opções de toque para quem está com dor. Nome de campo na
                  cara do paciente é a lei inviolável 1 quebrada ao pé da letra.

                  `rotuloDaOpcao` resolve pelos mapas que moram junto dos enums,
                  em `@aurea/contratos`. O `??` no fim é rede, não desleixo: se
                  alguém acrescentar um valor à lista sem rótulo, a tela mostra o
                  identificador em vez de quebrar — e fica feio o bastante para
                  ser pego na primeira passada. */}
              {rotuloDaOpcao(opcao)}
            </button>
          ))}
        </div>
      </fieldset>
    );
  }

  return (
    <PassoNumerico
      campo={campo}
      valorInicial={typeof valorAtual === 'number' ? valorAtual : null}
      aoConfirmar={aoResponder}
    />
  );
}

function PassoNumerico({
  campo,
  valorInicial,
  aoConfirmar,
}: {
  campo: CampoDaTriagem;
  valorInicial: number | null;
  aoConfirmar(valor: number): void;
}) {
  const [texto, setTexto] = useState(valorInicial === null ? '' : String(valorInicial));
  const [erro, setErro] = useState('');

  function confirmar() {
    const numero = Number(texto.replace(',', '.'));
    if (texto.trim() === '' || Number.isNaN(numero)) {
      setErro('Digite um número.');
      return;
    }
    if (campo.minimo !== undefined && numero < campo.minimo) {
      setErro(`O valor mínimo é ${campo.minimo}.`);
      return;
    }
    if (campo.maximo !== undefined && numero > campo.maximo) {
      setErro(`O valor máximo é ${campo.maximo}.`);
      return;
    }
    setErro('');
    aoConfirmar(numero);
  }

  const limite =
    campo.minimo !== undefined && campo.maximo !== undefined
      ? `Entre ${campo.minimo} e ${campo.maximo}${campo.unidade ? ` ${campo.unidade}` : ''}.`
      : campo.minimo !== undefined
        ? `A partir de ${campo.minimo}${campo.unidade ? ` ${campo.unidade}` : ''}.`
        : campo.maximo !== undefined
          ? `Até ${campo.maximo}${campo.unidade ? ` ${campo.unidade}` : ''}.`
          : null;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(evento) => {
        evento.preventDefault();
        confirmar();
      }}
    >
      <div className="flex flex-col gap-1">
        <p className="text-lg leading-snug text-[var(--color-texto)]">{campo.pergunta}</p>
        {campo.ajuda && <p className="text-sm text-[var(--color-texto-suave)]">{campo.ajuda}</p>}
        {limite && <p className="text-xs text-[var(--color-texto-fraco)]">{limite}</p>}
      </div>
      <Campo
        rotulo={campo.unidade ? `Resposta (${campo.unidade})` : 'Resposta'}
        mono
        inputMode="decimal"
        type="text"
        value={texto}
        erro={erro || undefined}
        onChange={(evento) => setTexto(evento.target.value)}
        autoFocus
      />
      <Botao type="submit" tamanho="amplo">
        Continuar
      </Botao>
    </form>
  );
}

/* ==========================================================================
   Resultado — só orientações em português, nunca classificação
   ========================================================================== */

function ResultadoDoCheckin({ resultado }: { resultado: RetornoDoCheckin }) {
  return (
    <div className="flex flex-col gap-4">
      {/* Mesmo cartão do check-in já feito em "Hoje": é o mesmo resultado visto de
          dentro do fluxo em vez de visto ao reabrir o app depois. */}
      <Cartao className="flex flex-col gap-5 p-6">
        <div>
          <Rotulo>Check-in concluído</Rotulo>
          <p className="mt-2 text-[length:var(--texto-titulo)] font-medium leading-snug text-[var(--color-texto)]">
            Obrigada por responder hoje.
          </p>
        </div>

        {resultado.pedeContatoComServico && (
          <Aviso tom="grave" titulo="Entre em contato com o serviço hoje">
            Pelo que você relatou, a equipe pede que você entre em contato com o serviço ainda
            hoje.
          </Aviso>
        )}

        {/* A divisória só existe se houver o que separar. Sem orientação cadastrada
            para o caso, o bloco inteiro some em vez de deixar um filete seguido de
            nada — que num produto clínico lê como tela quebrada, logo depois de um
            aviso para procurar o serviço.

            O paciente não fica sem instrução: quando `pedeContatoComServico`, o
            aviso grave acima e o botão abaixo dizem o que fazer. O que falta aqui
            é o texto da equipe, e a tela não tem como inventá-lo. */}
        {resultado.orientacoes.length > 0 && (
        <div className="flex flex-col gap-4 border-t border-[var(--color-borda)] pt-4">
          {resultado.orientacoes.map((orientacao) => (
            <div key={orientacao.id} className="flex flex-col gap-1.5">
              <p className="text-base font-medium text-[var(--color-texto)]">
                {orientacao.titulo}
              </p>
              <p className="text-[length:var(--texto-leitura)] leading-relaxed text-[var(--color-texto-suave)]">
                {orientacao.texto}
              </p>
            </div>
          ))}
        </div>
        )}
      </Cartao>

      {resultado.pedeContatoComServico && (
        <LinkComoBotao href="/app/contato" tamanho="amplo">
          Falar com a enfermagem
        </LinkComoBotao>
      )}

      <LinkComoBotao href="/app" variante="secundario" tamanho="amplo">
        Voltar para o início
      </LinkComoBotao>
    </div>
  );
}
