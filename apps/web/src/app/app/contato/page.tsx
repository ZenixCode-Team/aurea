'use client';

/**
 * P8 — Contato. Se já existe um pedido em aberto, mostra o estado dele em vez de
 * um formulário novo — evitar que a pessoa peça a mesma coisa duas vezes.
 *
 * 🔴 O QUE ESTAVA ERRADO AQUI, porque não pode voltar a acontecer:
 *
 * O `onSubmit` não chamava servidor nenhum. Ele trocava um estado local e
 * desenhava "Recebemos seu pedido às 17:15" — enquanto a fila do plantão ficava
 * vazia e o banco não recebia linha nenhuma. Um paciente em quimioterapia pedia
 * contato com a enfermagem, lia que tinha sido recebido, e ninguém do outro lado
 * ficava sabendo.
 *
 * O comentário que estava neste lugar dizia que não existia função de envio em
 * `fonte.ts` e que ela chegaria na Onda F. Ela chegou: `pedirContatoComEnfermagem`
 * está lá desde então, e a rota `POST /paciente/solicitacoes-de-contato` responde.
 * O que não foi feito foi religar a tela — e o comentário desatualizado explicava
 * a ausência com tanta convicção que ninguém foi conferir.
 *
 * A CONFIRMAÇÃO AGORA É O DADO DO SERVIDOR, não um estado local otimista: depois
 * do POST a tela relê as solicitações e cai no ramo de pedido em aberto, com o
 * horário que o servidor gravou. Não existe mais um caminho em que a tela afirme
 * recebimento sem que exista linha no banco — é a classe inteira do defeito que
 * sai, não só esta ocorrência.
 */

import { useEffect, useState } from 'react';
import { CabecalhoDePainel } from '@/componentes/sistema/painel';
import { Aviso, Botao, Cartao, Carregando } from '@/componentes/sistema/primitivos';
import { ErroDaFonte, buscarSolicitacoesDoPaciente, pedirContatoComEnfermagem } from '@/sistema/fonte';
import { formatarHora } from '@/sistema/formato';
import type { SolicitacaoDeContato } from '@/sistema/tipos';

type Fase = 'carregando' | 'erro' | 'pronto';

export default function PaginaDeContato() {
  const [fase, setFase] = useState<Fase>('carregando');
  const [solicitacoes, setSolicitacoes] = useState<readonly SolicitacaoDeContato[]>([]);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    /* Clique duplo em botão de pedido de contato abre dois pedidos, e o segundo
       ocupa lugar na fila de alguém. */
    if (enviando) return;

    setEnviando(true);
    setFalha(null);
    try {
      await pedirContatoComEnfermagem(motivo.trim() === '' ? null : motivo.trim());
      /* Relê em vez de montar a confirmação com o que acabamos de digitar: o que
         a tela mostra passa a ser o que o servidor guardou, inclusive o horário. */
      setSolicitacoes(await buscarSolicitacoesDoPaciente());
      setMotivo('');
    } catch (causa: unknown) {
      setFalha(
        causa instanceof ErroDaFonte
          ? causa.message
          : 'Não foi possível enviar seu pedido agora. Tente de novo em instantes.',
      );
    } finally {
      setEnviando(false);
    }
  }

  useEffect(() => {
    let cancelado = false;
    buscarSolicitacoesDoPaciente()
      .then((dados) => {
        if (cancelado) return;
        setSolicitacoes(dados);
        setFase('pronto');
      })
      .catch(() => {
        if (!cancelado) setFase('erro');
      });
    return () => {
      cancelado = true;
    };
  }, []);

  if (fase === 'carregando') {
    return <Carregando linhas={4} />;
  }

  if (fase === 'erro') {
    return (
      <Aviso tom="grave" titulo="Algo não carregou">
        Não foi possível carregar seus pedidos de contato agora. Tente novamente em instantes.
      </Aviso>
    );
  }

  const solicitacaoAberta = solicitacoes.find((solicitacao) => solicitacao.situacao !== 'ATENDIDA');

  if (solicitacaoAberta) {
    return (
      <div className="flex flex-col gap-4">
        <CabecalhoDePainel titulo="Falar com a enfermagem" descricao="Seu pedido já está com a equipe." />
        <Cartao className="flex flex-col gap-2 p-5">
          <p className="text-base text-[var(--color-texto)]">
            A equipe recebeu seu pedido às {formatarHora(solicitacaoAberta.criadaEm)} e vai entrar em
            contato.
          </p>
          {solicitacaoAberta.motivo && (
            <p className="text-sm text-[var(--color-texto-suave)]">
              Você escreveu: {solicitacaoAberta.motivo}
            </p>
          )}
        </Cartao>
        <p className="text-sm text-[var(--color-texto-fraco)]">
          Este não é um canal de emergência. Se a situação for grave, procure o serviço.
        </p>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={enviar}
    >
      <CabecalhoDePainel
        titulo="Falar com a enfermagem"
        descricao="Conte um pouco do que está sentindo e a equipe entra em contato."
      />
      <p className="text-sm text-[var(--color-texto-suave)]">
        Este não é um canal de emergência. Se a situação for grave, procure o serviço.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="motivo" className="text-sm font-medium text-[var(--color-texto)]">
          Motivo (opcional)
        </label>
        <textarea
          id="motivo"
          rows={4}
          value={motivo}
          onChange={(evento) => setMotivo(evento.target.value)}
          placeholder="Se quiser, conte um pouco do que está sentindo."
          className="rounded-[var(--radius-sistema)] border border-[var(--color-borda-forte)] bg-[var(--color-superficie-alta)] px-3 py-2.5 text-base text-[var(--color-texto)] placeholder:text-[var(--color-texto-fraco)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)] focus:border-[var(--color-texto-suave)]"
        />
      </div>
      {/* A falha aparece ACIMA do botão e não some sozinha: quem não conseguiu
          enviar precisa ler que não conseguiu antes de sair da tela achando que
          conseguiu. */}
      {falha && (
        <Aviso tom="grave" titulo="Seu pedido não foi enviado">
          {falha}
        </Aviso>
      )}
      <Botao type="submit" tamanho="amplo" disabled={enviando}>
        {enviando ? 'Enviando…' : 'Falar com a enfermagem'}
      </Botao>
    </form>
  );
}
