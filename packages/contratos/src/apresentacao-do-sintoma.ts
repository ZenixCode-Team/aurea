/**
 * Emoji do sintoma — apresentação, não classificação.
 *
 * Cada sintoma ganha um emoji opcional, configurável pelo admin, mostrado ao paciente
 * na pergunta de porta do check-in. É só desenho: o emoji nunca entra em regra de
 * limiar, nunca é lido pelo motor de classificação e nunca aparece nos campos que a
 * API usa para decidir cor de risco.
 *
 * A validação mora aqui, em vez de duplicada na rota de admin e no formulário da web,
 * pela mesma razão de sempre neste pacote: duas implementações do "isso é um emoji
 * válido?" divergem, e o dia em que divergirem é o dia em que o formulário aceita algo
 * que a API recusa (ou o contrário).
 */

import type { RamoDeSintoma, Sintoma } from './sintomas.js';

/**
 * Emojis que sugerem gravidade ou cor de risco.
 *
 * Lei 1 do ADR-001: o paciente nunca vê a classificação. Um sinal de trânsito, um
 * coração colorido ou um símbolo de alerta entrega a mesma informação — "isto é
 * grave" — por uma porta que não é a classificação, mas produz o mesmo efeito. Por
 * isso a lista é recusada na validação, e não deixada como orientação para o admin
 * lembrar sozinho.
 */
export const EMOJIS_PROIBIDOS = [
  '🔴',
  '🟠',
  '🟡',
  '🟢',
  '🔵',
  '🟣',
  '🟤',
  '⚫',
  '⚪',
  '❤️',
  '🧡',
  '💛',
  '💚',
  '⚠️',
  '🚨',
  '❗',
  '❕',
  '‼️',
  '⛔',
  '🛑',
  '✅',
  '❌',
  '🆘',
] as const;

export type ResultadoDaValidacaoDeEmoji =
  | { readonly ok: true; readonly emoji: string | null }
  | { readonly ok: false; readonly motivo: string };

// Um segmentador só, reaproveitado entre chamadas — não depende de locale para separar
// grafemas (a fronteira de cluster de emoji é a mesma em qualquer idioma).
const segmentadorDeGrafemas = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });

// `Extended_Pictographic` é a propriedade Unicode que cobre emoji de verdade sem
// também aceitar dígito, letra ou pontuação — inclusive os que só viram emoji com
// variation selector (ex.: ❤️) ou aparecem soltos como símbolo (ex.: ✅).
const PADRAO_PICTOGRAFICO = /\p{Extended_Pictographic}/u;

/**
 * A regra inteira de "isto é um emoji aceitável para o sintoma" num lugar só.
 *
 * `null` ou string vazia (após trim) é o estado normal antes do admin configurar, e
 * volta como `{ ok: true, emoji: null }` — "sem emoji" não é erro. Qualquer outra
 * entrada precisa ser exatamente UM grafema (contado com `Intl.Segmenter`, não
 * `.length`, porque `.length` conta unidade UTF-16 e quebraria em qualquer emoji com
 * ZWJ, como 😮‍💨) e esse grafema precisa ser pictográfico e não estar na lista
 * proibida.
 */
export function validarEmojiDoSintoma(entrada: string | null): ResultadoDaValidacaoDeEmoji {
  if (entrada === null) return { ok: true, emoji: null };

  const semEspacos = entrada.trim();
  if (semEspacos === '') return { ok: true, emoji: null };

  const grafemas = [...segmentadorDeGrafemas.segment(semEspacos)].map((parte) => parte.segment);

  if (grafemas.length !== 1) {
    return { ok: false, motivo: 'Use só um emoji — nada de texto junto ou mais de um símbolo.' };
  }

  const grafema = grafemas[0] as string;

  if (!PADRAO_PICTOGRAFICO.test(grafema)) {
    return { ok: false, motivo: 'Isso não parece um emoji. Escolha um emoji de verdade.' };
  }

  if ((EMOJIS_PROIBIDOS as readonly string[]).includes(grafema)) {
    return {
      ok: false,
      motivo:
        'Esse emoji sugere gravidade ou cor de risco, e o paciente nunca pode ver essa informação na pergunta.',
    };
  }

  return { ok: true, emoji: grafema };
}

/**
 * O emoji que cada sintoma recebe antes de qualquer configuração do admin.
 *
 * Também é a sugestão mostrada em `/admin/sintomas` (`emojiSugerido`) — o admin vê o
 * que vai aparecer se ele não mexer em nada, em vez de um campo em branco sem contexto.
 */
export const EMOJI_PADRAO_DO_SINTOMA: Record<Sintoma, string> = {
  FEBRE: '🤒',
  DIARREIA: '🚽',
  NAUSEA_VOMITO: '🤢',
  DOR: '🤕',
  FALTA_DE_AR: '😮‍💨',
};

/** Um ramo da árvore de triagem, com o emoji que o paciente vê na pergunta de porta. */
export type RamoComApresentacao = RamoDeSintoma & { readonly emoji: string | null };
