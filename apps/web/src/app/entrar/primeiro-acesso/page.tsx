'use client';

/**
 * Troca de senha obrigatória do primeiro acesso.
 *
 * ADR-004: mesma soleira de `/entrar` — coluna estreita de formulário à esquerda,
 * painel institucional com o shader da landing à direita. As três telas de entrada
 * (entrar, primeiro acesso, recuperar) e o consentimento são a mesma porta.
 *
 * Alcançada depois de entrar com senha provisória.
 *
 * 🔴 ATÉ AQUI ELA NÃO TROCAVA SENHA NENHUMA. O envio era
 * `await new Promise((r) => setTimeout(r, 350))` seguido de um redirecionamento
 * para o painel — a pessoa definia a senha, era levada para dentro do sistema, e
 * a provisória continuava valendo no servidor. O comentário deste cabeçalho
 * dizia que não havia backend "ainda (Onda F)"; `POST /conta/senha` existe e
 * funciona, com conferência da senha atual e revogação das sessões.
 *
 * A SENHA ATUAL VIROU CAMPO porque a rota exige — e exige com razão: sem ela,
 * qualquer sessão aberta num computador esquecido trocaria a senha da pessoa.
 *
 * O DESTINO É `/entrar`, e não o painel: a rota revoga todas as sessões ativas
 * ao gravar, inclusive esta. Seguir para dentro com token revogado só troca a
 * tela de senha por uma tela de erro.
 */

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { FundoOrganico } from '@/components/fundo-organico';
import { Aviso, Botao, Campo } from '@/componentes/sistema/primitivos';
import { ErroDaFonte } from '@/sistema/erros';
import { trocarSenha } from '@/sistema/fonte';
import { useSessao } from '@/sistema/sessao';

const TAMANHO_MINIMO_DA_SENHA = 10;

export default function PrimeiroAcessoPage() {
  const [senhaAtual, setSenhaAtual] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [erroConfirmacao, setErroConfirmacao] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const { sair } = useSessao();
  const router = useRouter();

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroSenha(null);
    setErroConfirmacao(null);
    setFalha(null);

    let temErro = false;
    if (senhaAtual.length === 0) {
      setFalha('Informe a senha provisória que você usou para entrar.');
      temErro = true;
    }
    if (senha.length < TAMANHO_MINIMO_DA_SENHA) {
      setErroSenha(`A senha precisa ter pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres.`);
      temErro = true;
    }
    if (confirmacao !== senha) {
      setErroConfirmacao('As duas senhas precisam ser iguais.');
      temErro = true;
    }
    if (temErro) return;

    setEnviando(true);
    setFalha(null);
    try {
      await trocarSenha(senhaAtual, senha);
      /* A sessão já morreu no servidor; descartar a local evita que a próxima
         tela tente usar um token revogado antes de perceber. */
      await sair();
      router.replace('/entrar?senha=trocada');
    } catch (causa: unknown) {
      setFalha(
        causa instanceof ErroDaFonte
          ? causa.message
          : 'Não foi possível trocar a senha agora. Tente de novo em instantes.',
      );
      setEnviando(false);
    }
  }

  return (
    <main className="flex min-h-dvh bg-[var(--color-superficie)]">
      <div className="flex w-full flex-col justify-between bg-[var(--color-superficie)] px-6 py-8 sm:px-12 lg:w-[46%] lg:max-w-[38rem]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[0.5rem] bg-[var(--color-azul-profundo)] font-mono text-sm font-semibold text-[var(--color-lime)]">
            A
          </span>
          <span className="text-sm font-semibold tracking-tight text-[var(--color-texto)]">
            AUREA
          </span>
        </div>

        <div className="mx-auto w-full max-w-[24rem] py-10">
          <h1 className="titulo text-[length:var(--texto-pagina)] leading-tight text-[var(--color-texto)]">
            Defina sua senha
          </h1>
          <p className="mt-2 text-[length:var(--texto-interface)] leading-relaxed text-[var(--color-texto-suave)]">
            A senha provisória que trouxe você até aqui deixa de valer assim que você
            concluir esta troca.
          </p>

          <form onSubmit={aoEnviar} className="mt-6 flex flex-col gap-4" noValidate>
            <Campo
              rotulo="Senha provisória"
              type="password"
              autoComplete="current-password"
              value={senhaAtual}
              onChange={(evento) => setSenhaAtual(evento.target.value)}
              ajuda="A que você recebeu e usou para entrar agora."
              disabled={enviando}
              required
            />
            <Campo
              rotulo="Nova senha"
              type="password"
              autoComplete="new-password"
              value={senha}
              onChange={(evento) => setSenha(evento.target.value)}
              ajuda={`Mínimo de ${TAMANHO_MINIMO_DA_SENHA} caracteres.`}
              erro={erroSenha ?? undefined}
              disabled={enviando}
              required
            />
            <Campo
              rotulo="Confirme a nova senha"
              type="password"
              autoComplete="new-password"
              value={confirmacao}
              onChange={(evento) => setConfirmacao(evento.target.value)}
              erro={erroConfirmacao ?? undefined}
              disabled={enviando}
              required
            />
            {falha && (
              <Aviso tom="grave" titulo="A senha não foi trocada">
                {falha}
              </Aviso>
            )}
            <Botao type="submit" tamanho="amplo" disabled={enviando} className="mt-1">
              {enviando ? 'Salvando…' : 'Salvar e continuar'}
            </Botao>
          </form>
        </div>

        <p className="text-xs text-[var(--color-texto-fraco)]">
          Monitoramento remoto de toxicidade em quimioterapia.
        </p>
      </div>

      <aside
        aria-hidden
        className="relative hidden overflow-hidden bg-[var(--color-azul-profundo)] lg:block lg:flex-1"
      >
        <FundoOrganico paleta="azul" escalas={[2.6, 2.2, 3.1, 2.4]} />
        <div className="grain absolute inset-0" />
        {/*
          Véu de contraste. O campo é animado: a mesma área passa de verde escuro a
          creme claro ao longo da deriva, e texto claro sobre ela fica ilegível em
          metade dos quadros. Um degradê fixo garante o contraste em qualquer estado
          — legibilidade não pode depender do instante em que a pessoa olhou.
        */}
        <div className="absolute inset-0 bg-gradient-to-t from-[rgba(20,32,26,0.72)] via-[rgba(20,32,26,0.28)] to-[rgba(20,32,26,0.12)]" />
        <div className="relative flex h-full flex-col justify-between px-12 py-12">
          <p className="font-mono text-[length:var(--texto-micro)] uppercase tracking-[0.2em] text-[var(--color-creme)]/80">
            {'// primeiro acesso'}
          </p>

          <div className="max-w-[26rem]">
            <p className="display text-[length:var(--texto-marca)] text-[var(--color-creme)]">
              Essa senha
              <br />
              só você conhece.
            </p>
            <p className="mt-5 text-[length:var(--texto-interface)] leading-relaxed text-[var(--color-creme)]/80">
              A senha provisória fazia sentido para chegar até aqui. Daqui em diante,
              a que você escolher agora é a que abre a porta.
            </p>
          </div>

          <p className="text-[length:var(--texto-pergunta)] leading-tight text-[var(--color-creme)]">
            Quase lá.
          </p>
        </div>
      </aside>
    </main>
  );
}
