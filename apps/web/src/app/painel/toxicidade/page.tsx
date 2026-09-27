'use client';

/**
 * Bloco 5 dos prints — indicadores de toxicidade.
 *
 * Duas leituras de gestão que hoje exigiriam abrir paciente por paciente: o que mais
 * apareceu na janela, e qual sintoma cada protocolo produz.
 *
 * ## A cor aqui é lei, não gosto
 *
 * Nenhuma barra usa `--color-risco-*`. Isto é contagem de operação, não classificação
 * de ninguém, e a regra 3 do ADR-005 é explícita: série de gráfico sai de
 * `--color-dado-*` por índice. A paleta é fria de propósito — gráfico neste produto
 * deve parecer de outro lugar, porque é informação de operação e não sinal clínico.
 * `scripts/conformidade.mjs` barra a violação inversa; esta é a mesma regra pelo lado
 * de cá.
 *
 * ## Amostra pequena é dita
 *
 * Percentual sobre poucas sessões parece preciso e não é. Abaixo do mínimo a tela
 * avisa em vez de exibir 33% com cara de estatística.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Bloco,
  CabecalhoDePainel,
  CartaoDeIndicador,
  LinhaDeIndicadores,
} from '@/componentes/sistema/painel';
import {
  Aviso,
  CabecalhoDaTabela,
  Carregando,
  Celula,
  EstadoVazio,
  LinhaDaTabela,
  Tabela,
} from '@/componentes/sistema/primitivos';
import { ErroDaFonte, buscarIndicadoresDeToxicidade } from '@/sistema/fonte';
import type { IndicadoresDeToxicidade } from '@/sistema/tipos';

/** ADR-005: por índice, sempre. Nunca escolhida por "combina com o sintoma". */
const CORES_DE_DADO = [
  'var(--color-dado-1)',
  'var(--color-dado-2)',
  'var(--color-dado-3)',
  'var(--color-dado-4)',
  'var(--color-dado-5)',
  'var(--color-dado-neutro)',
];

const ROTULO_DO_SINTOMA: Record<string, string> = {
  FEBRE: 'Febre',
  DIARREIA: 'Diarreia',
  NAUSEA_VOMITO: 'Náusea e vômito',
  DOR: 'Dor',
  FALTA_DE_AR: 'Falta de ar',
};

export default function PaginaDeIndicadoresDeToxicidade() {
  const [dados, setDados] = useState<IndicadoresDeToxicidade | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    buscarIndicadoresDeToxicidade()
      .then((resultado) => {
        if (!cancelado) setDados(resultado);
      })
      .catch((motivo: unknown) => {
        if (cancelado) return;
        setErro(
          motivo instanceof ErroDaFonte
            ? motivo.message
            : 'Não foi possível carregar os indicadores.',
        );
      });
    return () => {
      cancelado = true;
    };
  }, []);

  /* O total de ocorrências e a variação contra o período anterior.

     A variação SÓ existe quando `janelaAnterior.comparavel` é verdadeiro — o
     motor marca isso como falso quando o período anterior tem amostra pequena
     ou quando quem chamou não soube contá-lo. Sem essa trava, um serviço
     recém-implantado mostraria "+2300%" com cara de descoberta.

     O denominador é `ocorrencias` do período anterior, não sessões: os dois
     lados precisam medir a mesma coisa, e comparar ocorrências com sessões daria
     um número que não significa nada. */
  const ocorrenciasNaJanela = useMemo(
    () => (dados ? dados.taxas.reduce((total, t) => total + t.ocorrencias, 0) : 0),
    [dados],
  );

  const variacaoDeOcorrencias = useMemo(() => {
    if (!dados?.janelaAnterior.comparavel) return null;
    const antes = dados.janelaAnterior.ocorrencias;
    if (antes === 0) return null;

    const percentual = Math.round(((ocorrenciasNaJanela - antes) / antes) * 100);
    return {
      percentual,
      rotulo: `contra ${antes} no período anterior`,
    };
  }, [dados, ocorrenciasNaJanela]);

  return (
    <>
      <CabecalhoDePainel
        trilha={[{ rotulo: 'Plantão', href: '/painel' }, { rotulo: 'Toxicidade' }]}
        titulo="Indicadores de toxicidade"
        descricao="Contagem de operação, não classificação de paciente. Conta o sintoma que passou do limiar; o que ficou dentro dele não é evento de toxicidade."
      />

      {erro && (
        <Aviso tom="grave" titulo="Não foi possível carregar">
          {erro}
        </Aviso>
      )}

      {!dados && !erro && <Carregando />}

      {dados && (
        <>
          {/* Cartões separados, o primeiro com acento — o formato da referência
              de dashboard que o João trouxe.

              A malha de filetes continua existindo e continua certa no plantão,
              onde os seis números são seis leituras da MESMA fila. Aqui não é o
              caso: sessões na janela, sintomas acima do limiar e protocolos com
              registro são três assuntos independentes, e a moldura única os
              fazia parecer um recorte só. */}
          <LinhaDeIndicadores forma="separado">
            <CartaoDeIndicador
              destaque
              rotulo="Sintomas acima do limiar"
              valor={ocorrenciasNaJanela}
              variacao={variacaoDeOcorrencias}
              apoio={`últimos ${dados.diasConsiderados} dias`}
            />
            <CartaoDeIndicador
              rotulo="Sessões na janela"
              valor={dados.totalDeSessoes}
              apoio={`últimos ${dados.diasConsiderados} dias`}
            />
            <CartaoDeIndicador
              rotulo="Protocolos com registro"
              valor={dados.porProtocolo.length}
              apoio={dados.porProtocolo.length === 1 ? 'protocolo' : 'protocolos'}
            />
          </LinhaDeIndicadores>

          {!dados.amostraSuficiente && (
            <Aviso tom="atencao" titulo="Amostra pequena">
              São {dados.totalDeSessoes} sessões nos últimos {dados.diasConsiderados}{' '}
              dias. Os percentuais abaixo são verdadeiros, mas variam muito com uma
              resposta a mais ou a menos. Leia como ordem de grandeza, não como taxa.
            </Aviso>
          )}

          <div className="grid gap-4 xl:grid-cols-2">
            <Bloco
              titulo={`Últimos ${dados.diasConsiderados} dias`}
              descricao="Percentual sobre o total de sessões concluídas na janela, não sobre o total de sintomas."
            >
              {dados.taxas.length === 0 ? (
                <EstadoVazio
                  titulo="Nenhum sintoma acima do limiar"
                  descricao="Ninguém passou do critério na janela. Vale conferir se os check-ins estão sendo respondidos."
                />
              ) : (
                <div>
                  <ul className="flex flex-col gap-4">
                    {dados.taxas.map((taxa, indice) => (
                      <li key={taxa.sintoma}>
                        {/* Colunas de largura fixa, não `justify-between`.

                            Com `justify-between` o percentual e o denominador
                            empurravam um ao outro conforme a largura do número:
                            `23%` e `5%` não têm a mesma medida, então "9 de 40"
                            e "2 de 40" começavam em pontos diferentes e a coluna
                            da direita ficava serrilhada. Numa peça cuja função é
                            comparar quatro valores, desalinhar os valores é
                            desfazer a comparação.

                            `w-14`/`w-16` com `tabular-nums` dá coluna reta até
                            100% e "999 de 999". */}
                        <div className="flex items-baseline gap-3">
                          <span className="min-w-0 flex-1 truncate text-[length:var(--texto-corpo)] text-[var(--color-texto)]">
                            {ROTULO_DO_SINTOMA[taxa.sintoma] ?? taxa.sintoma}
                          </span>
                          <span className="w-14 shrink-0 text-right font-mono text-[length:var(--texto-corpo)] font-medium tabular-nums text-[var(--color-texto)]">
                            {taxa.percentual}%
                          </span>
                          {/* O denominador ao lado do percentual, sempre: "40%"
                              sozinho é número que mente por omissão. */}
                          <span className="w-16 shrink-0 text-right font-mono text-[length:var(--texto-mini)] tabular-nums text-[var(--color-texto-fraco)]">
                            {taxa.ocorrencias} de {taxa.totalDeSessoes}
                          </span>
                        </div>

                        <div
                          className="relative mt-2 h-2.5 w-full overflow-hidden rounded-[var(--radius-pilula)] bg-[var(--color-superficie-baixa)] shadow-[inset_0_1px_2px_rgba(20,32,26,0.06)]"
                          role="img"
                          aria-label={`${ROTULO_DO_SINTOMA[taxa.sintoma] ?? taxa.sintoma}: ${taxa.percentual}% de ${taxa.totalDeSessoes} sessões`}
                        >
                          {/* Marcas de 25, 50 e 75.

                              A escala é 0–100% e tem que continuar sendo: o
                              comprimento da barra significa "fatia das sessões",
                              e reescalar pelo maior valor faria 23% parecer
                              quase tudo. O efeito colateral honesto é que, num
                              serviço saudável, três quartos do trilho ficam
                              vazios — e vazio sem referência lê como peça
                              inacabada, não como número baixo.

                              As marcas resolvem sem mentir: o espaço deixa de
                              ser ausência e passa a ser distância até um valor
                              que a pessoa consegue nomear. */}
                          <span aria-hidden className="absolute inset-0 flex">
                            {[25, 50, 75].map((marca) => (
                              <span
                                key={marca}
                                className="absolute top-0 bottom-0 w-px bg-[var(--color-borda)]"
                                style={{ left: `${marca}%` }}
                              />
                            ))}
                          </span>
                          <div
                            className="relative h-full rounded-[var(--radius-pilula)] transition-[width] duration-[var(--tempo-transicao)] ease-[var(--ease-interface)]"
                            style={{
                              width: `${Math.min(taxa.percentual, 100)}%`,
                              backgroundColor: CORES_DE_DADO[indice % CORES_DE_DADO.length],
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* A régua, uma vez só embaixo de todas as barras. Repetida por
                      barra viraria muro de números; aqui ela nomeia as marcas que
                      atravessam a pilha inteira. */}
                  <div
                    aria-hidden
                    className="relative mt-3 h-4 border-t border-[var(--color-borda)] pt-1"
                  >
                    {[0, 25, 50, 75, 100].map((marca) => (
                      <span
                        key={marca}
                        className="absolute top-1 font-mono text-[length:var(--texto-nano)] tabular-nums text-[var(--color-texto-fraco)]"
                        style={{
                          left: `${marca}%`,
                          transform:
                            marca === 0
                              ? 'none'
                              : marca === 100
                                ? 'translateX(-100%)'
                                : 'translateX(-50%)',
                        }}
                      >
                        {marca}%
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </Bloco>

            <Bloco
              titulo="Toxicidades por protocolo"
              descricao="O sintoma que mais apareceu em cada protocolo. Muda o que a enfermagem pergunta antes de a pessoa reclamar."
            >
              {dados.porProtocolo.length === 0 ? (
                <EstadoVazio
                  titulo="Sem registro por protocolo"
                  descricao="Nenhuma ocorrência na janela veio de paciente com tratamento ativo."
                />
              ) : (
                /* Fragmento porque a tabela ganhou uma irmã: a nota do
                   asterisco. Dois elementos adjacentes num ramo de ternário
                   precisam de um pai, e um `<div>` aqui acrescentaria uma caixa
                   ao layout só para satisfazer a sintaxe. */
                <>
                <Tabela rotulo="Sintoma mais frequente por protocolo" larguraMinima="26rem">
                  <CabecalhoDaTabela
                    colunas={[
                    { rotulo: 'Protocolo' },
                    { rotulo: 'Sintoma mais frequente', largura: '11rem' },
                    { rotulo: 'Sessões', largura: '7.5rem' },
                  ]}
                  />
                  <tbody>
                    {dados.porProtocolo.map((linha) => (
                      <LinhaDaTabela key={linha.protocolo}>
                        <Celula>
                          <span className="text-[var(--color-texto)]">
                            {linha.protocolo}
                          </span>
                        </Celula>
                        <Celula>
                          <span className="text-[var(--color-texto)]">
                            {linha.sintomaMaisFrequente
                              ? (ROTULO_DO_SINTOMA[linha.sintomaMaisFrequente] ??
                                linha.sintomaMaisFrequente)
                              : 'nenhum'}
                          </span>
                          {/* Protocolo sem nenhuma toxicidade na janela agora aparece na
                              tabela — é a informação mais útil que este painel dá. O
                              "0x" ao lado de "nenhum" seria contagem de nada. */}
                          {linha.sintomaMaisFrequente && (
                            <span className="ml-1.5 text-xs text-[var(--color-texto-fraco)]">
                              {linha.ocorrenciasDoMaisFrequente}x
                            </span>
                          )}
                        </Celula>
                        <Celula>
                          {/* Marca, e não a frase repetida linha a linha.

                              "amostra pequena" escrito por extenso em cada linha
                              ocupava mais espaço que o número que qualificava,
                              quebrava a célula em duas alturas e — porque todas
                              as quatro linhas são amostra pequena neste serviço —
                              virava uma coluna de texto idêntico. Aviso que
                              aparece em toda linha deixa de ser aviso.

                              O asterisco marca a linha e a nota embaixo da tabela
                              explica uma vez. `title` e texto para leitor de tela
                              mantêm a informação inteira para quem não vê a nota
                              ou não vê a tela. */}
                          <span className="font-mono tabular-nums text-[var(--color-texto)]">
                            {linha.totalDeSessoes}
                          </span>
                          {!linha.amostraSuficiente && (
                            <>
                              <span
                                aria-hidden
                                title="Amostra pequena: poucas sessões para ler como tendência."
                                className="ml-1 align-super text-[length:var(--texto-mini)] text-[var(--color-texto-fraco)]"
                              >
                                *
                              </span>
                              <span className="sr-only"> — amostra pequena</span>
                            </>
                          )}
                        </Celula>
                      </LinhaDaTabela>
                    ))}
                  </tbody>
                </Tabela>

                {/* A nota só existe quando há linha marcada. Legenda de algo que
                    não está na tela é ruído que ensina a ignorar legenda. */}
                {dados.porProtocolo.some((linha) => !linha.amostraSuficiente) && (
                  <p className="mt-4 text-[length:var(--texto-mini)] leading-relaxed text-[var(--color-texto-fraco)]">
                    <span aria-hidden className="align-super">
                      *
                    </span>{' '}
                    Amostra pequena: poucas sessões no período para ler como tendência. O
                    número está certo; o que ele sugere ainda não se sustenta.
                  </p>
                )}
                </>
              )}
            </Bloco>
          </div>
        </>
      )}
    </>
  );
}
