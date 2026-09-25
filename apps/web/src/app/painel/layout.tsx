'use client';

/**
 * Shell do painel da equipe — ADR-004.
 *
 * Barra lateral persistente, no lugar do menu horizontal fino que havia antes. Quem
 * está de plantão alterna entre a lista do dia, um paciente e a fila de contatos
 * dezenas de vezes por turno: a navegação precisa estar sempre no mesmo lugar, com o
 * destino atual marcado, e não competindo por espaço com o título da tela.
 *
 * A identidade de quem está logado subiu para o canto superior direito, que é onde
 * a referência de dashboard a põe. Ela morava no rodapé da barra lateral, e o
 * comentário antigo aqui dizia que esse era o padrão das refs — não era: a ref põe
 * foto, nome e e-mail no topo, e no rodapé da barra ela tem outra coisa. O rodapé
 * ficou só com a saída.
 */

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Guarda } from '@/componentes/sistema/guarda';
import Link from 'next/link';
import {
  AcaoDoTopo,
  Icone,
  IdentidadeDoTopo,
  ShellDePainel,
  type SecaoDeNavegacao,
} from '@/componentes/sistema/painel';
import { Botao, juntar } from '@/componentes/sistema/primitivos';
import { buscarFilaDeContatos } from '@/sistema/fonte';
import { useSessao } from '@/sistema/sessao';

const SECOES: readonly SecaoDeNavegacao[] = [
  {
    titulo: 'Plantão',
    itens: [
      { href: '/painel', rotulo: 'Pacientes do dia', icone: 'pacientes' as const },
      { href: '/painel/pacientes', rotulo: 'Todos os pacientes', icone: 'cadastro' as const },
      { href: '/painel/intervencoes', rotulo: 'Intervenções', icone: 'contato' as const },
      /* "Solicitações de contato" com o contador ao lado passa de 16rem e sai
         truncado no meio da palavra. O nome curto cabe com o número, e o item
         está dentro da seção "Plantão", que já diz de que contato se trata. */
      { href: '/painel/contatos', rotulo: 'Solicitações', icone: 'contato' as const },
      { href: '/painel/cadeiras', rotulo: 'Giro de cadeiras', icone: 'pacientes' as const },
      { href: '/painel/toxicidade', rotulo: 'Toxicidade', icone: 'cadastro' as const },
      { href: '/painel/navegacao', rotulo: 'Navegação', icone: 'cadastro' as const },
    ],
  },
  {
    titulo: 'Você',
    itens: [{ href: '/painel/conta', rotulo: 'Conta', icone: 'conta' as const }],
  },
];

/**
 * Os cinco destinos que cabem no polegar.
 *
 * A lateral tem oito itens; a barra do celular tem cinco, porque seis alvos numa
 * largura de 390px produzem toque de 60px e erro de dedo. Os que ficaram de fora
 * (todos os pacientes, solicitações, conta) continuam alcançáveis pela lateral, que
 * reaparece a partir de `lg`.
 *
 * `rotuloCurto` existe porque "Solicitações de contato" não cabe embaixo de um ícone
 * de 24px. O rótulo inteiro continua no `aria-label`: quem usa leitor de tela ouve o
 * nome completo, não a abreviação que existe só por causa de pixel.
 */
const DESTINOS_NO_POLEGAR = [
  { href: '/painel', rotulo: 'Pacientes do dia', rotuloCurto: 'Plantão', icone: 'pacientes' as const },
  { href: '/painel/cadeiras', rotulo: 'Giro de cadeiras', rotuloCurto: 'Cadeiras', icone: 'pacientes' as const },
  { href: '/painel/intervencoes', rotulo: 'Intervenções', rotuloCurto: 'Condutas', icone: 'contato' as const },
  { href: '/painel/toxicidade', rotulo: 'Toxicidade', rotuloCurto: 'Sintomas', icone: 'cadastro' as const },
  { href: '/painel/navegacao', rotulo: 'Navegação', rotuloCurto: 'Operação', icone: 'cadastro' as const },
] as const;

export default function LayoutDoPainel({ children }: { children: React.ReactNode }) {
  const caminho = usePathname();
  const { usuario, sair } = useSessao();
  const router = useRouter();

  /*
   * O contador de quem está esperando contato — o "12+" do Tasks na referência.
   *
   * Ele existe neste item e em nenhum outro porque solicitação é a única coisa do
   * plantão em que alguém está do outro lado ESPERANDO. Pôr número em todo item
   * transformaria a barra numa tabela, e contador que aparece em tudo deixa de ser
   * lido.
   *
   * Recarrega a cada troca de rota, e não num intervalo: quem atende uma
   * solicitação sai da tela dela, e é aí que o número muda. Relógio de fundo
   * gastaria rede de plantão para atualizar um número que ninguém está olhando.
   *
   * O erro derruba o contador e não a barra. Não é engolir falha: a fila tem tela
   * própria, e é lá que a falha precisa aparecer com nome e motivo. Aqui, número
   * errado é pior que número ausente — a enfermagem age por ele.
   */
  const [aguardando, setAguardando] = useState<number | null>(null);

  useEffect(() => {
    let cancelado = false;
    buscarFilaDeContatos()
      .then((fila) => {
        if (cancelado) return;
        setAguardando(fila.filter((solicitacao) => solicitacao.situacao === 'ABERTA').length);
      })
      .catch(() => {
        if (!cancelado) setAguardando(null);
      });
    return () => {
      cancelado = true;
    };
  }, [caminho]);

  const secoes = useMemo(
    () =>
      SECOES.map((secao) => ({
        ...secao,
        itens: secao.itens.map((item) =>
          item.href === '/painel/contatos' && aguardando != null
            ? { ...item, contador: aguardando }
            : item,
        ),
      })),
    [aguardando],
  );

  async function encerrar() {
    await sair();
    router.replace('/entrar');
  }

  return (
    <Guarda perfil="PROFISSIONAL">
      <ShellDePainel
        produto="AUREA"
        contexto="Plantão"
        secoes={secoes}
        caminhoAtual={caminho}
        barraInferior={
          <nav
            aria-label="Navegação do plantão"
            className="border-t border-[var(--color-borda)] bg-[var(--color-superficie-alta)] pb-[env(safe-area-inset-bottom)]"
          >
            <ul className="grid grid-cols-5">
              {DESTINOS_NO_POLEGAR.map((destino) => {
                /* `/painel` casaria com tudo se comparado por prefixo. */
                const ativo =
                  destino.href === '/painel'
                    ? caminho === '/painel'
                    : caminho.startsWith(destino.href);

                return (
                  <li key={destino.href}>
                    <Link
                      href={destino.href}
                      aria-label={destino.rotulo}
                      aria-current={ativo ? 'page' : undefined}
                      className={juntar(
                        'flex flex-col items-center gap-1 rounded-[0.625rem] px-0.5 py-2 text-[length:var(--texto-micro)]',
                        'transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                        ativo
                          ? 'bg-[var(--color-nav-ativo)] font-medium text-[var(--color-texto)]'
                          : 'text-[var(--color-texto-fraco)]',
                      )}
                    >
                      <Icone nome={destino.icone} />
                      <span className="max-w-full truncate">{destino.rotuloCurto}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        }
        /* A única ação do topo é um atalho para a fila de contatos. A ref tem três
           botões redondos; dois deles aqui não teriam destino. */
        acoes={
          <AcaoDoTopo
            titulo="Solicitações de contato"
            href="/painel/contatos"
            icone="contato"
          />
        }
        busca={{ destino: '/painel/pacientes', rotulo: 'Buscar paciente' }}
        identidade={
          <IdentidadeDoTopo nome={usuario?.nome ?? null} papel="Enfermagem" href="/painel/conta" />
        }
        /* O botão ocupa a largura da barra. Quando a identidade saiu daqui para o
           topo, ele ficou sozinho no rodapé e encolheu para o tamanho da palavra:
           42px de largura num rodapé de 232px, que lê como rabisco e não como
           ação. A barra só aparece a partir de `lg`, então o alvo é de mouse — o
           que estava errado era a forma, não o toque. */
        rodape={
          <Botao
            variante="secundario"
            tamanho="compacto"
            onClick={encerrar}
            className="w-full justify-center"
          >
            Sair
          </Botao>
        }
      >
        {children}
      </ShellDePainel>
    </Guarda>
  );
}
