import type { ArvoreDeTriagem, DefinicaoDeCampo, Sintoma, TipoDeCampo } from './sintomas.js';

/**
 * Pergunta que o admin acrescentou a um sintoma (ADR-006).
 *
 * Só acrescenta: entra no fim dos detalhes do sintoma, é opcional na validação e
 * nunca muda o sentido de uma resposta já dada.
 */
export interface OpcaoCadastrada {
  /** Gravado em RespostaDeSintoma.valorTexto. Nunca vai à tela: a tela usa `rotulo`. */
  readonly valor: string;
  readonly rotulo: string;
}

export interface PerguntaCadastrada {
  readonly campo: string;
  readonly sintoma: Sintoma;
  readonly pergunta: string;
  readonly tipo: TipoDeCampo;
  readonly ajuda?: string | null;
  readonly unidade?: string | null;
  readonly minimo?: number | null;
  readonly maximo?: number | null;
  readonly casasDecimais?: number | null;
  readonly opcoes?: readonly OpcaoCadastrada[] | null;
  readonly dependeDe?: { readonly campo: string; readonly valor: boolean } | null;
  readonly ordem: number;
  readonly ativa: boolean;
}

const ALFABETO = 'abcdefghijklmnopqrstuvwxyz0123456789';

function sortear(tamanho: number, aleatorio: () => number = Math.random): string {
  let saida = '';
  for (let i = 0; i < tamanho; i += 1) saida += ALFABETO[Math.floor(aleatorio() * ALFABETO.length)];
  return saida;
}

/** `cad_` separa, no banco e nos logs, o que o admin criou do que é base. */
export function gerarCampoCadastrado(aleatorio?: () => number): string {
  return `cad_${sortear(10, aleatorio)}`;
}

export function gerarValorDeOpcao(aleatorio?: () => number): string {
  return `op_${sortear(8, aleatorio)}`;
}

function paraDefinicao(p: PerguntaCadastrada): DefinicaoDeCampo {
  const opcoes = p.opcoes ?? undefined;
  return {
    campo: p.campo,
    pergunta: p.pergunta,
    tipo: p.tipo,
    origem: 'CADASTRADA',
    // Opcional porque um check-in aberto antes da pergunta existir não pode ser recusado.
    obrigatoria: false,
    ...(p.dependeDe ? { dependeDe: p.dependeDe } : {}),
    ...(p.minimo != null ? { minimo: p.minimo } : {}),
    ...(p.maximo != null ? { maximo: p.maximo } : {}),
    ...(p.casasDecimais != null ? { casasDecimais: p.casasDecimais } : {}),
    ...(p.unidade ? { unidade: p.unidade } : {}),
    ...(p.ajuda ? { ajuda: p.ajuda } : {}),
    ...(opcoes
      ? {
          opcoes: opcoes.map((o) => o.valor),
          rotulosDasOpcoes: Object.fromEntries(opcoes.map((o) => [o.valor, o.rotulo])),
        }
      : {}),
  };
}

/**
 * O que o admin propõe ao cadastrar uma pergunta, antes de virar `PerguntaCadastrada`
 * (campo, valores de opção e `ordem`/`ativa` são gerados ou atribuídos pela API — ver Task 7).
 */
export interface NovaPergunta {
  readonly sintoma: Sintoma;
  readonly pergunta: string;
  readonly tipo: TipoDeCampo;
  readonly ajuda?: string | null;
  readonly unidade?: string | null;
  readonly minimo?: number | null;
  readonly maximo?: number | null;
  readonly casasDecimais?: number | null;
  /** Rótulos, na ordem em que o paciente verá. Os valores são gerados pela API. */
  readonly opcoes?: readonly string[] | null;
  readonly dependeDe?: { readonly campo: string; readonly valor: boolean } | null;
}

/**
 * Mensagens escritas para o admin, não para o desenvolvedor. Vazio = pode gravar.
 *
 * A API grava `dependeDe = { campo: porta, valor: true }` quando o admin não escolhe
 * condição (Task 7): detalhe sem condição seria perguntado a quem respondeu "não" na
 * porta, o que não faz sentido — toda pergunta cadastrada mora dentro de um sintoma
 * cuja porta já é a condição implícita.
 */
export function validarNovaPergunta(nova: NovaPergunta, arvore: ArvoreDeTriagem): string[] {
  const erros: string[] = [];
  const texto = nova.pergunta.trim();
  if (texto.length < 8) erros.push('Escreva a pergunta com pelo menos 8 letras.');
  if (texto.length > 200) erros.push('A pergunta pode ter no máximo 200 letras.');
  if ((nova.ajuda ?? '').trim().length > 240) erros.push('O texto de ajuda pode ter no máximo 240 letras.');

  if (nova.tipo === 'OPCAO') {
    const rotulos = (nova.opcoes ?? []).map((o) => o.trim()).filter(Boolean);
    if (rotulos.length < 2 || rotulos.length > 12) erros.push('Uma lista precisa de 2 a 12 opções.');
    if (new Set(rotulos.map((r) => r.toLocaleLowerCase('pt-BR'))).size !== rotulos.length) erros.push('Há opções repetidas.');
    if (rotulos.some((r) => r.length > 60)) erros.push('Cada opção pode ter no máximo 60 letras.');
  }

  if (nova.tipo === 'NUMERICO' || nova.tipo === 'INTEIRO') {
    if (nova.minimo == null || nova.maximo == null) erros.push('Informe o menor e o maior valor aceitos.');
    else if (nova.minimo >= nova.maximo) erros.push('O mínimo precisa ser menor que o máximo.');
    if (nova.minimo != null && (nova.minimo < -9999 || nova.maximo! > 9999)) erros.push('Use valores entre -9999 e 9999.');
  }

  if (nova.dependeDe) {
    const ramo = arvore.find((r) => r.sintoma === nova.sintoma);
    const alvo = ramo ? [ramo.porta, ...ramo.detalhes].find((d) => d.campo === nova.dependeDe!.campo) : undefined;
    // A porta já é a condição implícita de todo detalhe; condicionar a ela de novo não diz nada.
    if (!alvo || alvo.tipo !== 'BOOLEANO' || alvo.campo === ramo!.porta.campo) {
      erros.push('Só dá para condicionar a uma pergunta de sim ou não deste sintoma.');
    }
  }
  return erros;
}

export function montarArvore(
  base: ArvoreDeTriagem,
  cadastradas: readonly PerguntaCadastrada[],
  opcoes: { incluirInativas?: boolean } = {},
): ArvoreDeTriagem {
  const visiveis = cadastradas
    .filter((p) => opcoes.incluirInativas || p.ativa)
    .slice()
    .sort((a, b) => a.ordem - b.ordem);

  return base.map((ramo) => {
    const extras = visiveis.filter((p) => p.sintoma === ramo.sintoma).map(paraDefinicao);
    return extras.length ? { ...ramo, detalhes: [...ramo.detalhes, ...extras] } : ramo;
  });
}
