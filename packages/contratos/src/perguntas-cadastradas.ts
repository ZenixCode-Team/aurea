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
