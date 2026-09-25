'use client';

/**
 * P11 — Alergias. Lista o que já está registrado e permite adicionar uma nova.
 * Sem backend, o novo registro entra em estado local e a pessoa é avisada de que
 * ele vai para conferência da equipe — nada aqui vira "verdade clínica" sozinho.
 */

import { useEffect, useState } from 'react';
import { Bloco, CabecalhoDePainel } from '@/componentes/sistema/painel';
import { Aviso, Botao, Campo, Carregando } from '@/componentes/sistema/primitivos';
import { ErroDaFonte, buscarPerfilDoPaciente, registrarAlergia } from '@/sistema/fonte';
import type { Alergia } from '@/sistema/tipos';

type Fase = 'carregando' | 'erro' | 'pronto';

export default function PaginaDeAlergias() {
  const [fase, setFase] = useState<Fase>('carregando');
  const [alergias, setAlergias] = useState<readonly Alergia[]>([]);
  const [substancia, setSubstancia] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const [confirmacao, setConfirmacao] = useState(false);

  useEffect(() => {
    let cancelado = false;
    buscarPerfilDoPaciente()
      .then((perfil) => {
        if (cancelado) return;
        setAlergias(perfil.alergias);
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
        Não foi possível carregar suas alergias agora. Tente novamente em instantes.
      </Aviso>
    );
  }

  /*
   * 🔴 ISTO SÓ FAZIA `setState`.
   *
   * A tela dizia "este registro será enviado à equipe para conferência" e a
   * alergia não saía do navegador: sumia no refresh e nunca chegou a ninguém.
   * `registrarAlergia` existia em `fonte.ts` e `POST /paciente/alergias`
   * respondia — a tela é que não chamava.
   *
   * Alergia medicamentosa relatada por paciente em quimioterapia é o dado que
   * impede a prescrição errada. Ele não pode depender de a aba continuar aberta.
   *
   * A lista vem do servidor depois de gravar, então o que aparece na tela é o
   * que existe no prontuário — inclusive o `origem: PACIENTE` e o estado de
   * "aguardando conferência" que a equipe vai ver.
   */
  async function adicionar() {
    const descricao = substancia.trim();
    if (!descricao || enviando) return;

    setEnviando(true);
    setFalha(null);
    try {
      await registrarAlergia(descricao);
      const perfil = await buscarPerfilDoPaciente();
      setAlergias(perfil.alergias);
      setSubstancia('');
      setConfirmacao(true);
    } catch (causa: unknown) {
      setFalha(
        causa instanceof ErroDaFonte
          ? causa.message
          : 'Não foi possível registrar agora. Tente de novo em instantes.',
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <CabecalhoDePainel titulo="Alergias" descricao="O que já está registrado e como adicionar uma nova." />

      <Bloco titulo="Alergias registradas">
        {alergias.length === 0 ? (
          <p className="text-sm text-[var(--color-texto-suave)]">
            Nenhuma alergia registrada ainda.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {alergias.map((alergia) => (
              <li key={alergia.id} className="text-sm text-[var(--color-texto)]">
                {alergia.descricao}
              </li>
            ))}
          </ul>
        )}
      </Bloco>

      <Bloco titulo="Adicionar alergia">
        <form
          className="flex flex-col gap-4"
          onSubmit={(evento) => {
            evento.preventDefault();
            void adicionar();
          }}
        >
          <Campo
            rotulo="Substância"
            value={substancia}
            onChange={(evento) => setSubstancia(evento.target.value)}
            placeholder="Ex.: Dipirona"
            required
          />
          {/* ⏳ O campo "Reação" saiu daqui: `AlergiaDoPaciente` não tem coluna
              para ele, e a rota descartava o valor em silêncio. Pedir à pessoa
              que descreva o que sentiu para jogar fora é pior do que não pedir.
              Volta com a migration. */}
          {falha && (
            <Aviso tom="grave" titulo="Não foi registrado">
              {falha}
            </Aviso>
          )}
          <Botao type="submit" tamanho="amplo" disabled={enviando}>
            {enviando ? 'Registrando…' : 'Adicionar'}
          </Botao>
        </form>
      </Bloco>

      {confirmacao && (
        <Aviso tom="informacao">Este registro será enviado à equipe para conferência.</Aviso>
      )}
    </div>
  );
}
