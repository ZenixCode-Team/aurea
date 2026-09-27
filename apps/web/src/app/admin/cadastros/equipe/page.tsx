'use client';

/**
 * Cadastro de equipe — profissionais e usuários do sistema.
 *
 * Esta tela passou meses dizendo que "não existe endpoint de escrita para
 * profissional". Era falso: `POST /admin/usuarios/profissional` existe desde a Onda F.
 * O que faltava era a ligação — e o comentário desatualizado foi o que impediu que
 * alguém procurasse. Cadastro guardado em `useState` desaparece no recarregamento.
 *
 * A conta nasce com `perfil` e `senhaProvisoria`, que o formulário não pedia. Sem os
 * dois a API recusa, e é por isso que eles apareceram aqui junto com a ligação: não são
 * enfeite de formulário, são o que faz a conta existir.
 *
 * A regra do produto que a tela precisa deixar visível: quem edita o algoritmo
 * não atende plantão. São responsabilidades separadas de propósito, e a API
 * recusa a chamada cruzada com 403 — o formulário bloqueia a combinação antes de
 * o admin descobrir isso do jeito difícil.
 *
 * Composição conforme o ADR-004: cabeçalho com trilha e contexto, linha de
 * indicadores e a lista dentro de um bloco identificado.
 */

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/componentes/sistema/modal';
import { Bloco, CabecalhoDePainel, CartaoDeIndicador, LinhaDeIndicadores } from '@/componentes/sistema/painel';
import {
  Aviso,
  Botao,
  CabecalhoDaTabela,
  Campo,
  Carregando,
  Celula,
  EstadoVazio,
  LinhaDaTabela,
  Tabela,
  juntar,
} from '@/componentes/sistema/primitivos';
import { ROTULO_DA_FUNCAO } from '@/sistema/formato';
import {
  ErroDaFonte,
  buscarEquipe,
  criarProfissional,
  substituirPermissoes,
  type PessoaDaEquipe,
} from '@/sistema/fonte';
import type { FuncaoProfissional, Permissao } from '@/sistema/tipos';

/* ==========================================================================
   Opções do formulário
   ========================================================================== */

const OPCOES_DE_FUNCAO: readonly FuncaoProfissional[] = [
  'MEDICO',
  'ENFERMEIRO',
  'TECNICO_DE_ENFERMAGEM',
  'NUTRICIONISTA',
  'PSICOLOGO',
  'FARMACEUTICO',
];

interface DefinicaoDePermissao {
  readonly permissao: Permissao;
  readonly rotulo: string;
  readonly explicacao: string;
}

const PERMISSOES: readonly DefinicaoDePermissao[] = [
  {
    permissao: 'ATENDER_PLANTAO',
    rotulo: 'Atender plantão',
    explicacao: 'Vê e responde pacientes no painel de plantão.',
  },
  {
    permissao: 'VER_HISTORICO_DE_PACIENTE',
    rotulo: 'Ver histórico de paciente',
    explicacao: 'Consulta o histórico de check-ins e classificações de um paciente.',
  },
  {
    permissao: 'REGISTRAR_INTERVENCAO',
    rotulo: 'Registrar intervenção',
    explicacao: 'Registra a conduta tomada depois de um contato com o paciente.',
  },
  {
    permissao: 'EDITAR_ALGORITMO',
    rotulo: 'Editar algoritmo',
    explicacao: 'Cria e altera rascunhos de conjuntos de limiares e regras.',
  },
  {
    permissao: 'PUBLICAR_ALGORITMO',
    rotulo: 'Publicar algoritmo',
    explicacao: 'Publica um conjunto de limiares como o ativo em produção.',
  },
  {
    permissao: 'EDITAR_ORIENTACAO',
    rotulo: 'Editar orientação',
    explicacao: 'Escreve e altera os textos de orientação mostrados ao paciente.',
  },
  {
    permissao: 'GERENCIAR_CADASTROS',
    rotulo: 'Gerenciar cadastros',
    explicacao: 'Cadastra pacientes, equipe, tratamentos, ciclos e prescrições.',
  },
  {
    permissao: 'GERENCIAR_USUARIOS',
    rotulo: 'Gerenciar usuários',
    explicacao: 'Cria e altera contas de acesso da equipe.',
  },
  {
    permissao: 'EXPORTAR_CONJUNTO_DE_PESQUISA',
    rotulo: 'Exportar conjunto de pesquisa',
    explicacao: 'Exporta dados anonimizados para pesquisa.',
  },
  {
    permissao: 'VALIDAR_ALGORITMO',
    rotulo: 'Validar algoritmo clinicamente',
    explicacao:
      'Assina que os cortes de um conjunto estão clinicamente certos. Exige ficha de profissional de saúde — é responsabilidade técnica, não operacional.',
  },
];

/* ==========================================================================
   Formulário
   ========================================================================== */

interface FormularioDeProfissional {
  nome: string;
  funcao: FuncaoProfissional;
  registroDoConselho: string;
  email: string;
  /**
   * ADMINISTRADOR abre a administração inteira; PROFISSIONAL depende das permissões
   * marcadas abaixo. São coisas diferentes, e a API não tem padrão de propósito — quem
   * cadastra precisa dizer qual das duas está criando.
   */
  perfil: 'PROFISSIONAL' | 'ADMINISTRADOR';
  permissoes: readonly Permissao[];
  senhaProvisoria: string;
}

const FORMULARIO_VAZIO: FormularioDeProfissional = {
  nome: '',
  funcao: 'MEDICO',
  registroDoConselho: '',
  email: '',
  perfil: 'PROFISSIONAL',
  permissoes: [],
  senhaProvisoria: '',
};

/** O mesmo piso que a API cobra. Repetido aqui para o erro aparecer antes do 400. */
const MINIMO_DA_SENHA_PROVISORIA = 8;

type ErrosDoFormulario = Partial<
  Record<'nome' | 'registroDoConselho' | 'email' | 'permissoes' | 'senhaProvisoria', string>
>;

const PADRAO_DE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function temConflito(permissoes: readonly Permissao[]): boolean {
  return permissoes.includes('EDITAR_ALGORITMO') && permissoes.includes('ATENDER_PLANTAO');
}

function validar(formulario: FormularioDeProfissional): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};

  if (!formulario.nome.trim()) erros.nome = 'Informe o nome completo.';
  if (!formulario.registroDoConselho.trim()) {
    erros.registroDoConselho = 'Informe o registro do conselho.';
  }
  if (!formulario.email.trim()) {
    erros.email = 'Informe o e-mail.';
  } else if (!PADRAO_DE_EMAIL.test(formulario.email.trim())) {
    erros.email = 'E-mail inválido.';
  }
  if (formulario.senhaProvisoria.length < MINIMO_DA_SENHA_PROVISORIA) {
    erros.senhaProvisoria = `A senha provisória precisa de pelo menos ${MINIMO_DA_SENHA_PROVISORIA} caracteres.`;
  }
  if (temConflito(formulario.permissoes)) {
    erros.permissoes = 'Remova uma das duas permissões em conflito antes de salvar.';
  }

  return erros;
}

/* ==========================================================================
   Página
   ========================================================================== */

type EstadoDeCarregamento = 'carregando' | 'pronto' | 'erro';

export default function PaginaDeEquipe() {
  const [estado, setEstado] = useState<EstadoDeCarregamento>('carregando');
  const [profissionais, setProfissionais] = useState<readonly PessoaDaEquipe[]>([]);
  const [modalAberto, setModalAberto] = useState(false);
  const [formulario, setFormulario] = useState<FormularioDeProfissional>(FORMULARIO_VAZIO);
  const [erros, setErros] = useState<ErrosDoFormulario>({});
  const [enviando, setEnviando] = useState(false);
  const [erroDoEnvio, setErroDoEnvio] = useState<string | null>(null);
  /**
   * Quem está com as permissões abertas para edição.
   *
   * Separado do formulário de criação de propósito: criar conta e repermissionar conta
   * existente são atos diferentes, e o segundo não pede nome, e-mail nem senha. Misturar
   * os dois num modal só obrigaria a inventar valores para campos que não se aplicam.
   */
  const [emEdicao, setEmEdicao] = useState<PessoaDaEquipe | null>(null);
  const [permissoesEmEdicao, setPermissoesEmEdicao] = useState<readonly Permissao[]>([]);

  useEffect(() => {
    carregar();
  }, []);

  function carregar() {
    return buscarEquipe()
      .then((dados) => {
        setProfissionais(dados);
        setEstado('pronto');
      })
      .catch(() => setEstado('erro'));
  }

  const conflitoAtivo = useMemo(() => temConflito(formulario.permissoes), [formulario.permissoes]);

  function abrirModal() {
    setFormulario(FORMULARIO_VAZIO);
    setErros({});
    setErroDoEnvio(null);
    setModalAberto(true);
  }

  function fecharModal() {
    if (enviando) return;
    setModalAberto(false);
  }

  function abrirPermissoes(pessoa: PessoaDaEquipe) {
    setEmEdicao(pessoa);
    setPermissoesEmEdicao(pessoa.permissoes);
    setErros({});
    setErroDoEnvio(null);
  }

  function fecharPermissoes() {
    if (enviando) return;
    setEmEdicao(null);
  }

  function alternarPermissaoEmEdicao(permissao: Permissao) {
    setPermissoesEmEdicao((atual) =>
      atual.includes(permissao)
        ? atual.filter((item) => item !== permissao)
        : [...atual, permissao],
    );
  }

  async function salvarPermissoes() {
    if (!emEdicao) return;
    if (temConflito(permissoesEmEdicao)) return;

    setEnviando(true);
    setErroDoEnvio(null);

    try {
      await substituirPermissoes(emEdicao.usuarioId, permissoesEmEdicao);
      await carregar();
      setEmEdicao(null);
    } catch (erro) {
      setErroDoEnvio(
        erro instanceof ErroDaFonte
          ? erro.message
          : 'Não foi possível salvar as permissões. Tente novamente.',
      );
    } finally {
      setEnviando(false);
    }
  }

  function alternarPermissao(permissao: Permissao) {
    setFormulario((atual) => ({
      ...atual,
      permissoes: atual.permissoes.includes(permissao)
        ? atual.permissoes.filter((item) => item !== permissao)
        : [...atual.permissoes, permissao],
    }));
  }

  async function enviar() {
    const errosEncontrados = validar(formulario);
    setErros(errosEncontrados);
    if (Object.keys(errosEncontrados).length > 0) return;

    setEnviando(true);
    setErroDoEnvio(null);

    try {
      await criarProfissional({
        nome: formulario.nome.trim(),
        email: formulario.email.trim(),
        funcao: formulario.funcao,
        registroDoConselho: formulario.registroDoConselho.trim(),
        perfil: formulario.perfil,
        permissoes: formulario.permissoes,
        senhaProvisoria: formulario.senhaProvisoria,
      });

      /* A lista volta do servidor, não do que acabei de digitar: é a única forma de a
         tela mostrar o que EXISTE, e não o que eu quis que existisse. */
      await carregar();
      setModalAberto(false);
    } catch (erro) {
      setErroDoEnvio(
        erro instanceof ErroDaFonte
          ? erro.message
          : 'Não foi possível cadastrar. Tente novamente.',
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <CabecalhoDePainel
        trilha={[
          { rotulo: 'Administração' },
          { rotulo: 'Cadastros', href: '/admin/cadastros' },
          { rotulo: 'Equipe' },
        ]}
        titulo="Equipe"
        descricao="Profissionais e usuários do sistema, com função e permissões de acesso."
        acao={<Botao onClick={abrirModal}>Novo profissional</Botao>}
      />

      {estado === 'carregando' && <Carregando linhas={5} />}

      {estado === 'erro' && (
        <Aviso tom="grave" titulo="Não foi possível carregar a equipe">
          Tente novamente em instantes.
        </Aviso>
      )}

      {estado === 'pronto' && profissionais.length === 0 && (
        <EstadoVazio
          titulo="Nenhum profissional cadastrado"
          descricao="Cadastre o primeiro profissional para começar."
          acao={<Botao onClick={abrirModal}>Novo profissional</Botao>}
        />
      )}

      {estado === 'pronto' && profissionais.length > 0 && (
        <>
          {/*
            Um número de capacidade e dois de lacuna.

            Quem administra a equipe não precisa da contagem repetida — precisa saber
            quem não consegue trabalhar: o acesso sem permissão nenhuma entra no
            sistema e não encontra nada, e o profissional sem registro do conselho não
            pode assinar conduta. Os dois passam despercebidos na tabela, porque
            ausência não tem selo.
          */}
          <LinhaDeIndicadores forma="separado">
            <CartaoDeIndicador
              destaque
              rotulo="Profissionais cadastrados"
              valor={profissionais.length}
              tom="neutro"
            />
            <CartaoDeIndicador
              rotulo="Atendem plantão"
              valor={profissionais.filter((p) => p.permissoes.includes('ATENDER_PLANTAO')).length}
              apoio="recebem a fila do dia"
              tom="neutro"
            />
            <CartaoDeIndicador
              rotulo="Sem permissão nenhuma"
              valor={profissionais.filter((p) => p.permissoes.length === 0).length}
              apoio="entram e não encontram nada"
              tom="neutro"
            />
            <CartaoDeIndicador
              rotulo="Sem registro do conselho"
              valor={profissionais.filter((p) => !p.registroDoConselho?.trim()).length}
              apoio="não podem assinar conduta"
              tom="neutro"
            />
          </LinhaDeIndicadores>

          <Bloco
            titulo="Todos os profissionais"
            descricao="Função e registro de conselho de cada profissional cadastrado."
            semPadding
          >
            <Tabela rotulo="Profissionais cadastrados" larguraMinima="52rem">
              <CabecalhoDaTabela colunas={[
                  { rotulo: 'Nome', largura: '16rem' },
                  { rotulo: 'Função', largura: '10rem' },
                  { rotulo: 'Registro do conselho', largura: '12rem' },
                  { rotulo: 'E-mail' },
                  { rotulo: 'Permissões', largura: '11rem' },
                ]} />
              <tbody>
                {/*
                  Conta sem ficha de profissional existe de verdade — o `admin` da seed é
                  uma. Ela entra no sistema, mas não tem nome, função nem registro, e não
                  consegue assinar validação clínica. Mostrar o vazio como vazio é o que
                  torna isso visível; preencher com o e-mail esconderia o problema.
                */}
                {profissionais.map((pessoa) => (
                  <LinhaDaTabela key={pessoa.usuarioId}>
                    <Celula>{pessoa.nome ?? 'Conta sem ficha de profissional'}</Celula>
                    <Celula>{pessoa.funcao ? ROTULO_DA_FUNCAO[pessoa.funcao] : '—'}</Celula>
                    <Celula mono>{pessoa.registroDoConselho ?? '—'}</Celula>
                    <Celula>{pessoa.email ?? '—'}</Celula>
                    <Celula>
                      {/* O número diz o que a linha não dizia: conta com zero permissão
                          entra no sistema e não encontra nada. E é daqui que a permissão
                          de validação clínica chega a quem já está cadastrado. */}
                      <Botao
                        variante="discreto"
                        tamanho="compacto"
                        onClick={() => abrirPermissoes(pessoa)}
                      >
                        {pessoa.permissoes.length === 0
                          ? 'Nenhuma — conceder'
                          : `${pessoa.permissoes.length} — editar`}
                      </Botao>
                    </Celula>
                  </LinhaDaTabela>
                ))}
              </tbody>
            </Tabela>
          </Bloco>
        </>
      )}

      {/*
        Modal separado do de criação. Repermissionar não pede nome, e-mail nem senha, e
        o conflito entre editar algoritmo e atender plantão é o MESMO — a API recusa a
        combinação com 403 nos dois caminhos, e a tela avisa antes nos dois.
      */}
      <Modal
        aberto={emEdicao !== null}
        titulo={`Permissões de ${emEdicao?.nome ?? emEdicao?.email ?? 'conta sem ficha'}`}
        descricao="A lista marcada é o estado final: o que você desmarcar é revogado, com registro de quem mudou e quando."
        aoFechar={fecharPermissoes}
        rodape={
          <>
            <Botao variante="secundario" onClick={fecharPermissoes} disabled={enviando}>
              Cancelar
            </Botao>
            <Botao
              onClick={() => void salvarPermissoes()}
              disabled={enviando || temConflito(permissoesEmEdicao)}
            >
              {enviando ? 'Salvando…' : 'Salvar permissões'}
            </Botao>
          </>
        }
      >
        <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto pr-1">
          {/* Validar algoritmo exige ficha de profissional de saúde no servidor. Conta
              sem ficha pode receber a permissão e ainda tomaria 403 — dizer isso aqui
              evita que alguém conclua que a permissão está quebrada. */}
          {emEdicao?.profissionalId === null && (
            <Aviso tom="atencao" titulo="Conta sem ficha de profissional">
              Validar algoritmo clinicamente também exige ficha de profissional de saúde.
              Esta conta não tem uma, então a permissão não bastaria: ela continuaria
              recebendo 403 ao assinar.
            </Aviso>
          )}

          {PERMISSOES.map(({ permissao, rotulo, explicacao }) => (
            <label key={permissao} className="flex items-start gap-2.5">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-superficie-invertida)]"
                checked={permissoesEmEdicao.includes(permissao)}
                onChange={() => alternarPermissaoEmEdicao(permissao)}
              />
              <span>
                <span className="block text-sm font-medium text-[var(--color-texto)]">{rotulo}</span>
                <span className="block text-xs text-[var(--color-texto-suave)]">{explicacao}</span>
              </span>
            </label>
          ))}

          {temConflito(permissoesEmEdicao) && (
            <Aviso tom="atencao" titulo="Conflito de permissões">
              Quem edita o algoritmo não atende plantão; são responsabilidades separadas de
              propósito, e a API recusa a combinação com 403. Desmarque uma das duas.
            </Aviso>
          )}

          {erroDoEnvio && emEdicao && (
            <Aviso tom="grave" titulo="Não foi possível salvar">
              {erroDoEnvio}
            </Aviso>
          )}
        </div>
      </Modal>

      <Modal
        aberto={modalAberto}
        titulo="Novo profissional"
        descricao="Todos os campos marcados com * são obrigatórios. A conta é criada no servidor e já pode entrar."
        aoFechar={fecharModal}
        rodape={
          <>
            <Botao variante="secundario" onClick={fecharModal} disabled={enviando}>
              Cancelar
            </Botao>
            <Botao onClick={enviar} disabled={enviando || conflitoAtivo}>
              {enviando ? 'Salvando…' : 'Salvar'}
            </Botao>
          </>
        }
      >
        <form
          className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto pr-1"
          onSubmit={(evento) => {
            evento.preventDefault();
            void enviar();
          }}
        >
          <Campo
            rotulo="Nome completo *"
            value={formulario.nome}
            onChange={(evento) => setFormulario((atual) => ({ ...atual, nome: evento.target.value }))}
            erro={erros.nome}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="profissional-funcao" className="text-sm font-medium text-[var(--color-texto)]">
              Função *
            </label>
            <select
              id="profissional-funcao"
              value={formulario.funcao}
              onChange={(evento) =>
                setFormulario((atual) => ({ ...atual, funcao: evento.target.value as FuncaoProfissional }))
              }
              className={juntar(
                'rounded-[var(--radius-sistema)] border border-[var(--color-borda-forte)] bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                'focus:border-[var(--color-texto-suave)]',
              )}
            >
              {OPCOES_DE_FUNCAO.map((funcao) => (
                <option key={funcao} value={funcao}>
                  {ROTULO_DA_FUNCAO[funcao]}
                </option>
              ))}
            </select>
          </div>

          <Campo
            rotulo="Registro do conselho *"
            placeholder="Ex.: CRM-XX 000000"
            value={formulario.registroDoConselho}
            onChange={(evento) =>
              setFormulario((atual) => ({ ...atual, registroDoConselho: evento.target.value }))
            }
            erro={erros.registroDoConselho}
          />

          <Campo
            rotulo="E-mail *"
            type="email"
            value={formulario.email}
            onChange={(evento) => setFormulario((atual) => ({ ...atual, email: evento.target.value }))}
            erro={erros.email}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="profissional-perfil" className="text-sm font-medium text-[var(--color-texto)]">
              Perfil de acesso *
            </label>
            <select
              id="profissional-perfil"
              value={formulario.perfil}
              onChange={(evento) =>
                setFormulario((atual) => ({
                  ...atual,
                  perfil: evento.target.value as FormularioDeProfissional['perfil'],
                }))
              }
              className={juntar(
                'rounded-[var(--radius-sistema)] border border-[var(--color-borda-forte)] bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                'focus:border-[var(--color-texto-suave)]',
              )}
            >
              <option value="PROFISSIONAL">Profissional — só o que as permissões abaixo abrirem</option>
              <option value="ADMINISTRADOR">Administrador — a administração inteira</option>
            </select>
          </div>

          <Campo
            rotulo="Senha provisória *"
            type="password"
            autoComplete="new-password"
            placeholder={`Pelo menos ${MINIMO_DA_SENHA_PROVISORIA} caracteres`}
            value={formulario.senhaProvisoria}
            onChange={(evento) =>
              setFormulario((atual) => ({ ...atual, senhaProvisoria: evento.target.value }))
            }
            erro={erros.senhaProvisoria}
            ajuda="Vale até o primeiro acesso, quando a pessoa é obrigada a trocar. Combine por um canal que não seja o próprio e-mail cadastrado."
          />

          <fieldset className="flex flex-col gap-3 rounded-[var(--radius-sistema)] border border-[var(--color-borda)] p-3">
            <legend className="px-1 text-sm font-medium text-[var(--color-texto)]">Permissões</legend>

            {PERMISSOES.map(({ permissao, rotulo, explicacao }) => (
              <label key={permissao} className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-superficie-invertida)]"
                  checked={formulario.permissoes.includes(permissao)}
                  onChange={() => alternarPermissao(permissao)}
                />
                <span>
                  <span className="block text-sm font-medium text-[var(--color-texto)]">{rotulo}</span>
                  <span className="block text-xs text-[var(--color-texto-suave)]">{explicacao}</span>
                </span>
              </label>
            ))}

            {conflitoAtivo && (
              <Aviso tom="atencao" titulo="Conflito de permissões">
                Quem edita o algoritmo não atende plantão; são responsabilidades separadas de
                propósito, e a API recusa a chamada cruzada com 403. Desmarque uma das duas antes
                de salvar.
              </Aviso>
            )}
            {erros.permissoes && !conflitoAtivo && (
              <p role="alert" className="text-xs text-[var(--color-risco-vermelho)]">
                {erros.permissoes}
              </p>
            )}
          </fieldset>

          {/* O erro do servidor aparece onde a pessoa está olhando, e com o texto que o
              servidor escreveu — e-mail repetido tem mensagem própria. */}
          {erroDoEnvio && (
            <Aviso tom="grave" titulo="Não foi possível cadastrar">
              {erroDoEnvio}
            </Aviso>
          )}
        </form>
      </Modal>
    </>
  );
}
