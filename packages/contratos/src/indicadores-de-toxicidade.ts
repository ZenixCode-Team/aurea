/**
 * Bloco 5 dos prints — indicadores de toxicidade.
 *
 * Responde duas perguntas de gestão que hoje ninguém consegue responder sem abrir
 * paciente por paciente: **o que mais apareceu nos últimos 30 dias**, e **qual sintoma
 * cada protocolo produz**. A segunda é a que os prints chamam de inteligência
 * assistencial, e com razão: saber que FOLFOX produz diarreia muda o que a enfermagem
 * pergunta antes mesmo de a pessoa reclamar.
 *
 * ## Três regras
 *
 * 1. **Isto NÃO é classificação de paciente.** É contagem de operação. A tela usa a
 *    paleta de dados do ADR-005 (fria, matiz entre 185° e 330°), nunca `--color-risco-*`.
 *    Barra de gráfico com cor de escala clínica seria lida como gravidade, e a regra 3
 *    do ADR-005 existe exatamente para impedir isso.
 * 2. **Percentual precisa de denominador visível.** "Náusea: 40%" sem dizer 40% de quê
 *    é número que mente por omissão. Toda taxa aqui vem acompanhada do total.
 * 3. **Amostra pequena é dita, não escondida.** Três sessões num protocolo produzem
 *    percentuais de 33% e 66% que parecem precisos e não são. O corte é declarado, não
 *    presumido.
 */

import type { Classificacao } from './classificacao.js';
import type { Sintoma } from './sintomas.js';

/** Abaixo disto o percentual é ruído, e a tela precisa dizer isso. */
export const MINIMO_PARA_PERCENTUAL_CONFIAVEL = 10;

export interface OcorrenciaDeSintoma {
  readonly sintoma: Sintoma;
  /** A classificação daquele sintoma naquela sessão. */
  readonly classificacao: Classificacao;
  readonly protocolo: string | null;
  /**
   * Identidade da sessão que produziu a ocorrência.
   *
   * Separado de `quando` porque as duas coisas respondem perguntas diferentes: a data
   * decide se a ocorrência entra na janela, o id decide se duas ocorrências vieram do
   * mesmo check-in. Juntar as duas num campo só fazia três sintomas do mesmo dia
   * contarem como três sessões — ou, quando a data era normalizada, todas as sessões
   * do mês colapsarem em uma.
   */
  readonly sessaoId: string;
  readonly quando: string;
}

/**
 * Uma sessão concluída na janela, com o protocolo do paciente.
 *
 * Existe porque o denominador por protocolo NÃO pode sair das ocorrências. Sessão sem
 * nenhum sintoma amarelo ou vermelho não produz ocorrência nenhuma — e era exatamente
 * essa sessão que sumia da conta, produzindo "Diarreia 9× em 9 sessões" onde o certo era
 * 9 em 40. O número que mentia era o que parecia mais alarmante.
 */
export interface SessaoNaJanela {
  readonly sessaoId: string;
  readonly protocolo: string | null;
  readonly quando: string;
}

export interface TaxaDeSintoma {
  readonly sintoma: Sintoma;
  /** Em quantas sessões o sintoma apareceu com classificação amarela ou vermelha. */
  readonly ocorrencias: number;
  readonly totalDeSessoes: number;
  /** 0 a 100, arredondado. */
  readonly percentual: number;
}

export interface ToxicidadePorProtocolo {
  readonly protocolo: string;
  readonly totalDeSessoes: number;
  readonly sintomaMaisFrequente: Sintoma | null;
  readonly ocorrenciasDoMaisFrequente: number;
  /** Falso quando a amostra é pequena demais para o percentual significar algo. */
  readonly amostraSuficiente: boolean;
}

/** Um dia da janela, com quantas ocorrências caíram nele. */
export interface PontoDaSerie {
  /** `AAAA-MM-DD`, no fuso do serviço. */
  readonly dia: string;
  readonly ocorrencias: number;
}

/**
 * A mesma contagem na janela imediatamente anterior, do mesmo tamanho.
 *
 * Existe para a tela poder dizer "23 contra 31 no mês anterior" em vez de "23" —
 * um número de operação sozinho não diz se a coisa está melhorando ou piorando,
 * e é essa a pergunta de quem abre um painel de indicadores.
 *
 * `comparavel` é o que impede a comparação de mentir: se a janela anterior tem
 * amostra pequena, ou se o serviço simplesmente não tinha registro naquele
 * período (sistema recém-implantado), a variação percentual vira um número
 * enorme e sem sentido. A tela mostra a variação SÓ quando isto é verdadeiro.
 */
export interface JanelaAnterior {
  readonly totalDeSessoes: number;
  readonly ocorrencias: number;
  readonly comparavel: boolean;
}

export interface IndicadoresDeToxicidade {
  readonly diasConsiderados: number;
  readonly totalDeSessoes: number;
  readonly taxas: readonly TaxaDeSintoma[];
  readonly porProtocolo: readonly ToxicidadePorProtocolo[];
  readonly amostraSuficiente: boolean;
  /**
   * Uma entrada POR DIA da janela, inclusive os dias com zero.
   *
   * Os dias vazios entram de propósito: uma série que só traz os dias com
   * ocorrência desenha um gráfico sem buraco, e buraco é informação — três dias
   * seguidos sem nenhum registro num serviço ativo costuma ser falha de coleta,
   * não ausência de sintoma.
   */
  readonly serie: readonly PontoDaSerie[];
  readonly janelaAnterior: JanelaAnterior;
}

/**
 * Um sintoma "aconteceu" quando foi classificado como amarelo ou vermelho.
 *
 * Verde não entra na contagem, e isso é decisão de leitura, não economia: a pergunta
 * do bloco é quanta TOXICIDADE o serviço viu, e sintoma dentro do limiar não é evento
 * de toxicidade. Contá-lo faria todo protocolo aparecer com 100% de tudo.
 */
function contou(ocorrencia: OcorrenciaDeSintoma): boolean {
  return (
    ocorrencia.classificacao === 'AMARELO' || ocorrencia.classificacao === 'VERMELHO'
  );
}

function dentroDaJanela(quando: string, hoje: Date, dias: number): boolean {
  const data = new Date(quando);
  if (Number.isNaN(data.getTime())) return false;
  const limite = new Date(hoje.getTime() - dias * 24 * 60 * 60 * 1000);
  return data >= limite && data <= hoje;
}

/**
 * O dia de uma data, em `AAAA-MM-DD`.
 *
 * `toISOString().slice(0,10)` seria uma linha e estaria errado: ele devolve o dia
 * em UTC, e às 21h de Brasília o dia em UTC já é o seguinte. Num painel que conta
 * ocorrência por dia, isso joga a noite inteira para a coluna de amanhã. Este
 * projeto já pagou uma correção por bug de fuso; a data sai dos componentes
 * locais.
 */
function diaDe(data: Date): string {
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${data.getFullYear()}-${mes}-${dia}`;
}

/** Uma entrada por dia da janela, os vazios inclusive. Ver `serie` no contrato. */
function montarSerie(
  ocorrencias: readonly OcorrenciaDeSintoma[],
  hoje: Date,
  dias: number,
): PontoDaSerie[] {
  const contagem = new Map<string, number>();
  for (const ocorrencia of ocorrencias) {
    const data = new Date(ocorrencia.quando);
    if (Number.isNaN(data.getTime())) continue;
    const dia = diaDe(data);
    contagem.set(dia, (contagem.get(dia) ?? 0) + 1);
  }

  /* Do mais antigo para o mais recente: é a direção em que a linha do tempo é
     lida, e inverter aqui obrigaria toda tela a lembrar de desinverter. */
  const serie: PontoDaSerie[] = [];
  for (let atras = dias - 1; atras >= 0; atras--) {
    const data = new Date(hoje.getTime() - atras * 24 * 60 * 60 * 1000);
    const dia = diaDe(data);
    serie.push({ dia, ocorrencias: contagem.get(dia) ?? 0 });
  }
  return serie;
}

/**
 * Monta os indicadores.
 *
 * `totalDeSessoes` é o denominador de TODAS as taxas: quantas sessões concluídas
 * houve na janela, e não quantas ocorrências. Sem isso, "40%" seria a fatia do sintoma
 * dentro das ocorrências, que é outro número e leva a outra conclusão.
 */
export function montarIndicadoresDeToxicidade(
  ocorrencias: readonly OcorrenciaDeSintoma[],
  totalDeSessoes: number,
  hoje: Date = new Date(),
  diasConsiderados = 30,
  /**
   * Sessões concluídas na janela IMEDIATAMENTE ANTERIOR, do mesmo tamanho.
   *
   * Opcional porque quem chama pode não ter como contar (o espelho sintético não
   * tem): sem ele a comparação nasce `comparavel: false` e a tela simplesmente
   * não mostra variação — que é melhor que mostrar uma variação inventada.
   */
  totalDeSessoesAnterior?: number,
  /**
   * TODAS as sessões concluídas na janela, com protocolo — inclusive as sem sintoma.
   *
   * Sem esta lista não há denominador honesto por protocolo, e `porProtocolo` volta
   * VAZIO em vez de voltar errado. Quem não consegue contar o universo não publica
   * percentual sobre ele.
   */
  sessoes: readonly SessaoNaJanela[] = [],
): IndicadoresDeToxicidade {
  const naJanela = ocorrencias.filter(
    (o) => contou(o) && dentroDaJanela(o.quando, hoje, diasConsiderados),
  );

  /* A janela anterior tem o mesmo tamanho e termina onde a atual começa.
   *
   * 🔴 A fronteira é EXCLUSIVA no topo, e isso não é detalhe: `dentroDaJanela`
   * usa `data >= limite && data <= referencia`, com as duas pontas inclusivas.
   * Reusá-la aqui fazia a ocorrência que cai no instante exato do corte entrar
   * nas DUAS janelas — contada uma vez como "agora" e outra como "antes", o que
   * infla a base de comparação e faz a variação apontar para o lado errado.
   *
   * O teste de fronteira pegou isso; a primeira versão deste código estava
   * errada. O instante do corte pertence a quem COMEÇA nele, que é a janela
   * atual — é a mesma convenção do `>=` de `dentroDaJanela`. */
  const inicioDaAtual = new Date(hoje.getTime() - diasConsiderados * 24 * 60 * 60 * 1000);
  const inicioDaAnterior = new Date(
    inicioDaAtual.getTime() - diasConsiderados * 24 * 60 * 60 * 1000,
  );
  const naJanelaAnterior = ocorrencias.filter((o) => {
    if (!contou(o)) return false;
    const data = new Date(o.quando);
    if (Number.isNaN(data.getTime())) return false;
    return data >= inicioDaAnterior && data < inicioDaAtual;
  });

  const porSintoma = new Map<Sintoma, number>();
  for (const ocorrencia of naJanela) {
    porSintoma.set(ocorrencia.sintoma, (porSintoma.get(ocorrencia.sintoma) ?? 0) + 1);
  }

  const taxas: TaxaDeSintoma[] = [...porSintoma.entries()]
    .map(([sintoma, contagem]) => ({
      sintoma,
      ocorrencias: contagem,
      totalDeSessoes,
      percentual:
        totalDeSessoes > 0 ? Math.round((contagem / totalDeSessoes) * 100) : 0,
    }))
    .sort((a, b) => b.ocorrencias - a.ocorrencias || a.sintoma.localeCompare(b.sintoma));

  /* Sessões por protocolo, contadas pelo par sessão-protocolo e não por ocorrência:
     uma sessão com três sintomas é UMA sessão, e contá-la três vezes inflaria o
     denominador de quem tem paciente mais sintomático.

     🔴 E o denominador vem de `sessoes`, não de `naJanela`. Enquanto saía das
     ocorrências, ele contava só as sessões que TIVERAM sintoma: "Diarreia 9× em 9
     sessões", 100%, quando o protocolo teve 40 sessões e a taxa real era 23%. O erro
     apontava sempre para cima, e `amostraSuficiente` herdava a mesma base — um protocolo
     com 9 sessões sintomáticas entre 40 parecia ter amostra abaixo do corte.

     As taxas por sintoma sempre usaram `totalDeSessoes`, que é o universo certo. Eram os
     dois números da mesma tela discordando sobre o que é uma sessão. */
  const sessoesPorProtocolo = new Map<string, Set<string>>();
  for (const sessao of sessoes) {
    if (!sessao.protocolo) continue;
    if (!dentroDaJanela(sessao.quando, hoje, diasConsiderados)) continue;

    if (!sessoesPorProtocolo.has(sessao.protocolo)) {
      sessoesPorProtocolo.set(sessao.protocolo, new Set());
    }
    sessoesPorProtocolo.get(sessao.protocolo)!.add(sessao.sessaoId);
  }

  const contagemPorProtocolo = new Map<string, Map<Sintoma, number>>();
  for (const ocorrencia of naJanela) {
    const protocolo = ocorrencia.protocolo;
    if (!protocolo) continue;

    if (!contagemPorProtocolo.has(protocolo)) contagemPorProtocolo.set(protocolo, new Map());
    const mapa = contagemPorProtocolo.get(protocolo)!;
    mapa.set(ocorrencia.sintoma, (mapa.get(ocorrencia.sintoma) ?? 0) + 1);
  }

  /* A lista é dos protocolos que tiveram SESSÃO, não dos que tiveram sintoma. Protocolo
     com 40 sessões e nenhuma toxicidade é resposta à pergunta da tela, não ausência de
     dado — e escondê-lo faria o painel parecer dizer que todo protocolo adoece. */
  const porProtocolo: ToxicidadePorProtocolo[] = [...sessoesPorProtocolo.entries()]
    .map(([protocolo, sessoesDoProtocolo]) => {
      const ordenados = [...(contagemPorProtocolo.get(protocolo) ?? new Map()).entries()].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      );
      const total = sessoesDoProtocolo.size;
      const topo = ordenados[0];

      return {
        protocolo,
        totalDeSessoes: total,
        sintomaMaisFrequente: topo?.[0] ?? null,
        ocorrenciasDoMaisFrequente: topo?.[1] ?? 0,
        amostraSuficiente: total >= MINIMO_PARA_PERCENTUAL_CONFIAVEL,
      };
    })
    .sort((a, b) => b.totalDeSessoes - a.totalDeSessoes || a.protocolo.localeCompare(b.protocolo));

  return {
    diasConsiderados,
    totalDeSessoes,
    taxas,
    porProtocolo,
    amostraSuficiente: totalDeSessoes >= MINIMO_PARA_PERCENTUAL_CONFIAVEL,
    serie: montarSerie(naJanela, hoje, diasConsiderados),
    janelaAnterior: {
      totalDeSessoes: totalDeSessoesAnterior ?? 0,
      ocorrencias: naJanelaAnterior.length,
      /* Comparável só quando quem chamou soube contar a janela anterior E ela
         tem amostra que sustente a conta. Serviço recém-implantado tem zero
         sessões no mês anterior, e "de 0 para 23" viraria uma variação infinita
         com cara de descoberta. */
      comparavel:
        totalDeSessoesAnterior !== undefined &&
        totalDeSessoesAnterior >= MINIMO_PARA_PERCENTUAL_CONFIAVEL,
    },
  };
}
