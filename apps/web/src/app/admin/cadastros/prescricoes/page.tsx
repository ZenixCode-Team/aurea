'use client';

/**
 * Cadastro de prescrições.
 *
 * A escrita chega no servidor: `criarPrescricao` grava via
 * `POST /admin/pacientes/:id/prescricoes`. Paciente e medicamento são
 * escolhidos por id — nome digitado à mão não aponta para ninguém, e foi assim
 * que a versão anterior desta tela fingia gravar sem nunca gravar de fato.
 *
 * A lista de prescrições é por paciente: a API não tem uma rota "todas as
 * prescrições de todo mundo", então a tela pede que se escolha um paciente
 * primeiro, em vez de percorrer cada paciente cadastrado numa chamada por vez.
 *
 * O banco ainda não tem coluna própria para dose e via — só para `posologia`.
 * Elas continuam no formulário porque são dado clínico que não pode se perder,
 * mas entram compostas dentro do texto de `posologia` que é de fato gravado, e a
 * tela mostra essa composição antes do envio para que ela nunca seja mágica.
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
import { formatarData } from '@/sistema/formato';
import {
  ErroDaFonte,
  buscarEquipe,
  buscarMedicamentos,
  buscarPacientesCadastrados,
  buscarPrescricoes,
  criarPrescricao,
} from '@/sistema/fonte';
import type { PacienteCadastrado, PessoaDaEquipe, PrescricaoCadastrada } from '@/sistema/fonte';
import type { Medicamento } from '@/sistema/tipos';

/* ==========================================================================
   Formulário
   ========================================================================== */

interface FormularioDePrescricao {
  medicamentoId: string;
  dose: string;
  via: string;
  posologia: string;
  iniciadaEm: string;
  prescritaPorId: string;
}

const FORMULARIO_VAZIO: FormularioDePrescricao = {
  medicamentoId: '',
  dose: '',
  via: '',
  posologia: '',
  iniciadaEm: '',
  prescritaPorId: '',
};

type ErrosDoFormulario = Partial<Record<keyof FormularioDePrescricao, string>>;

function validar(formulario: FormularioDePrescricao): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};
  if (!formulario.medicamentoId) erros.medicamentoId = 'Selecione um medicamento.';
  if (!formulario.dose.trim()) erros.dose = 'Informe a dose.';
  if (!formulario.via.trim()) erros.via = 'Informe a via.';
  if (!formulario.posologia.trim()) erros.posologia = 'Informe a posologia.';
  if (!formulario.iniciadaEm) erros.iniciadaEm = 'Informe o início do período.';
  return erros;
}

/**
 * O texto que de fato vai para a coluna `posologia` do banco.
 *
 * Dose e via não têm coluna própria ainda, então precisam viajar dentro deste
 * texto para não se perder — e a tela mostra exatamente este resultado antes de
 * enviar, para que a composição nunca seja invisível para quem prescreve.
 */
function comporPosologia(partes: { dose: string; via: string; posologia: string }): string {
  return [partes.dose, partes.via, partes.posologia]
    .map((parte) => parte.trim())
    .filter((parte) => parte.length > 0)
    .join(' · ');
}

/* ==========================================================================
   Página
   ========================================================================== */

type EstadoDeCarregamento = 'carregando' | 'pronto' | 'erro';

export default function PaginaDePrescricoes() {
  const [estado, setEstado] = useState<EstadoDeCarregamento>('carregando');
  const [mensagemDeErro, setMensagemDeErro] = useState<string | null>(null);
  const [pacientes, setPacientes] = useState<readonly PacienteCadastrado[]>([]);
  const [medicamentos, setMedicamentos] = useState<readonly Medicamento[]>([]);
  const [equipe, setEquipe] = useState<readonly PessoaDaEquipe[]>([]);

  const [pacienteSelecionadoId, setPacienteSelecionadoId] = useState('');
  const [prescricoes, setPrescricoes] = useState<readonly PrescricaoCadastrada[]>([]);
  const [estadoDaLista, setEstadoDaLista] = useState<EstadoDeCarregamento>('carregando');
  const [mensagemDeErroDaLista, setMensagemDeErroDaLista] = useState<string | null>(null);

  const [modalAberto, setModalAberto] = useState(false);
  const [formulario, setFormulario] = useState<FormularioDePrescricao>(FORMULARIO_VAZIO);
  const [erros, setErros] = useState<ErrosDoFormulario>({});
  const [enviando, setEnviando] = useState(false);
  const [erroDoEnvio, setErroDoEnvio] = useState<string | null>(null);

  /* Quem tem `profissionalId` nulo (a conta antiga sem ficha) não pode assinar
     prescrição e não entra na lista de quem prescreveu. */
  const prescritoresAptos = useMemo(
    () => equipe.filter((pessoa) => pessoa.funcao === 'MEDICO' && pessoa.profissionalId !== null),
    [equipe],
  );

  const pacienteSelecionado = pacientes.find((paciente) => paciente.id === pacienteSelecionadoId) ?? null;
  const previaDaPosologia = comporPosologia(formulario);

  const indicadores = useMemo(
    () => ({
      total: prescricoes.length,
      ativas: prescricoes.filter((prescricao) => prescricao.ativa).length,
      semPrescritor: prescricoes.filter((prescricao) => prescricao.prescritaPor === null).length,
      medicamentosDistintos: new Set(prescricoes.map((prescricao) => prescricao.medicamento.id)).size,
    }),
    [prescricoes],
  );

  useEffect(() => {
    carregarCadastros();
  }, []);

  useEffect(() => {
    if (pacienteSelecionadoId) void carregarPrescricoes(pacienteSelecionadoId);
  }, [pacienteSelecionadoId]);

  async function carregarCadastros() {
    setEstado('carregando');
    setMensagemDeErro(null);
    try {
      const [pacientesCarregados, medicamentosCarregados, equipeCarregada] = await Promise.all([
        buscarPacientesCadastrados(),
        buscarMedicamentos(),
        buscarEquipe(),
      ]);
      setPacientes(pacientesCarregados);
      setMedicamentos(medicamentosCarregados);
      setEquipe(equipeCarregada);
      setEstado('pronto');

      if (pacientesCarregados.length === 0) {
        setPrescricoes([]);
        setEstadoDaLista('pronto');
      } else {
        setPacienteSelecionadoId((atual) => atual || (pacientesCarregados[0]?.id ?? ''));
      }
    } catch (erro) {
      setMensagemDeErro(
        erro instanceof ErroDaFonte ? erro.message : 'Não foi possível carregar os cadastros.',
      );
      setEstado('erro');
    }
  }

  async function carregarPrescricoes(pacienteId: string) {
    setEstadoDaLista('carregando');
    setMensagemDeErroDaLista(null);
    try {
      const prescricoesCarregadas = await buscarPrescricoes(pacienteId);
      setPrescricoes(prescricoesCarregadas);
      setEstadoDaLista('pronto');
    } catch (erro) {
      setMensagemDeErroDaLista(
        erro instanceof ErroDaFonte ? erro.message : 'Não foi possível carregar as prescrições.',
      );
      setEstadoDaLista('erro');
    }
  }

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

  async function enviar() {
    const errosEncontrados = validar(formulario);
    setErros(errosEncontrados);
    if (Object.keys(errosEncontrados).length > 0) return;
    if (!pacienteSelecionadoId) return;

    setEnviando(true);
    setErroDoEnvio(null);
    try {
      await criarPrescricao({
        pacienteId: pacienteSelecionadoId,
        medicamentoId: formulario.medicamentoId,
        posologia: previaDaPosologia,
        iniciadaEm: formulario.iniciadaEm,
        prescritaPorId: formulario.prescritaPorId,
      });
      setModalAberto(false);
      await carregarPrescricoes(pacienteSelecionadoId);
    } catch (erro) {
      setErroDoEnvio(
        erro instanceof ErroDaFonte ? erro.message : 'Não foi possível gravar a prescrição.',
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
          { rotulo: 'Prescrições' },
        ]}
        titulo="Prescrições"
        descricao="Associa um medicamento, dose, via e posologia a um paciente."
        acao={
          <Botao onClick={abrirModal} disabled={estado !== 'pronto' || !pacienteSelecionadoId}>
            Nova prescrição
          </Botao>
        }
      />

      {estado === 'carregando' && <Carregando linhas={5} />}

      {estado === 'erro' && (
        <Aviso tom="grave" titulo="Não foi possível carregar os cadastros">
          <div className="flex items-center justify-between gap-4">
            <span>{mensagemDeErro}</span>
            <Botao variante="secundario" tamanho="compacto" onClick={carregarCadastros}>
              Tentar novamente
            </Botao>
          </div>
        </Aviso>
      )}

      {estado === 'pronto' && pacientes.length === 0 && (
        <EstadoVazio
          titulo="Nenhum paciente cadastrado"
          descricao="Cadastre um paciente antes de registrar uma prescrição."
        />
      )}

      {estado === 'pronto' && pacientes.length > 0 && (
        <>
          <div className="mb-6 flex flex-col gap-1.5 sm:max-w-sm">
            <label htmlFor="prescricao-paciente-ativo" className="text-sm font-medium text-[var(--color-texto)]">
              Paciente
            </label>
            <select
              id="prescricao-paciente-ativo"
              value={pacienteSelecionadoId}
              onChange={(evento) => setPacienteSelecionadoId(evento.target.value)}
              className={juntar(
                'rounded-[var(--radius-sistema)] border border-[var(--color-borda-forte)] bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                'focus:border-[var(--color-texto-suave)]',
              )}
            >
              {pacientes.map((paciente) => (
                <option key={paciente.id} value={paciente.id}>
                  {paciente.nome}
                </option>
              ))}
            </select>
          </div>

          {estadoDaLista === 'carregando' && <Carregando linhas={5} />}

          {estadoDaLista === 'erro' && (
            <Aviso tom="grave" titulo="Não foi possível carregar as prescrições">
              <div className="flex items-center justify-between gap-4">
                <span>{mensagemDeErroDaLista}</span>
                <Botao
                  variante="secundario"
                  tamanho="compacto"
                  onClick={() => carregarPrescricoes(pacienteSelecionadoId)}
                >
                  Tentar novamente
                </Botao>
              </div>
            </Aviso>
          )}

          {estadoDaLista === 'pronto' && prescricoes.length === 0 && (
            <EstadoVazio
              titulo="Nenhuma prescrição cadastrada"
              descricao={`Cadastre a primeira prescrição de ${pacienteSelecionado?.nome ?? 'quem está selecionado'} para começar.`}
              acao={<Botao onClick={abrirModal}>Nova prescrição</Botao>}
            />
          )}

          {estadoDaLista === 'pronto' && prescricoes.length > 0 && (
            <>
              {/*
                "Sem prescritor registrado" no lugar de "pacientes distintos": a lista já
                está presa a um paciente só, então contar pacientes distintos aqui sempre
                daria 1. Quem assinou é a lacuna que de fato varia — e que importa saber
                que existe.
              */}
              <LinhaDeIndicadores forma="separado">
                <CartaoDeIndicador
                  destaque
                  rotulo="Prescrições cadastradas"
                  valor={indicadores.total}
                  tom="neutro"
                />
                <CartaoDeIndicador
                  rotulo="Ativas"
                  valor={indicadores.ativas}
                  apoio="sem encerramento registrado"
                  tom="neutro"
                />
                <CartaoDeIndicador
                  rotulo="Sem prescritor registrado"
                  valor={indicadores.semPrescritor}
                  tom={indicadores.semPrescritor > 0 ? 'amarelo' : 'neutro'}
                />
                <CartaoDeIndicador
                  rotulo="Medicamentos distintos"
                  valor={indicadores.medicamentosDistintos}
                  tom="neutro"
                />
              </LinhaDeIndicadores>

              <Bloco
                titulo={`Prescrições de ${pacienteSelecionado?.nome ?? ''}`}
                descricao="Medicamento, prescritor e posologia de cada prescrição cadastrada."
                semPadding
              >
                <Tabela rotulo="Prescrições cadastradas" larguraMinima="56rem">
                  <CabecalhoDaTabela colunas={[
                      { rotulo: 'Medicamento', largura: '14rem' },
                      { rotulo: 'Prescrito por', largura: '12rem' },
                      { rotulo: 'Início', largura: '8rem' },
                      { rotulo: 'Situação', largura: '8rem' },
                      { rotulo: 'Posologia' },
                    ]} />
                  <tbody>
                    {prescricoes.map((prescricao) => (
                      <LinhaDaTabela key={prescricao.id}>
                        <Celula>
                          {prescricao.medicamento.nome}
                          {prescricao.medicamento.principioAtivo ? ` (${prescricao.medicamento.principioAtivo})` : ''}
                        </Celula>
                        <Celula>{prescricao.prescritaPor?.nome ?? 'Não registrado'}</Celula>
                        <Celula mono inteira>{formatarData(prescricao.iniciadaEm)}</Celula>
                        <Celula>{prescricao.ativa ? 'Ativa' : 'Encerrada'}</Celula>
                        <Celula>{prescricao.posologia}</Celula>
                      </LinhaDaTabela>
                    ))}
                  </tbody>
                </Tabela>
              </Bloco>
            </>
          )}
        </>
      )}

      <Modal
        aberto={modalAberto}
        titulo="Nova prescrição"
        descricao={`Todos os campos marcados com * são obrigatórios. Gravada para ${pacienteSelecionado?.nome ?? 'o paciente selecionado'}.`}
        aoFechar={fecharModal}
        rodape={
          <>
            <Botao variante="secundario" onClick={fecharModal} disabled={enviando}>
              Cancelar
            </Botao>
            <Botao onClick={enviar} disabled={enviando}>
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
          {erroDoEnvio && (
            <Aviso tom="grave" titulo="Não foi possível gravar a prescrição">
              {erroDoEnvio}
            </Aviso>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="prescricao-medicamento" className="text-sm font-medium text-[var(--color-texto)]">
              Medicamento *
            </label>
            <select
              id="prescricao-medicamento"
              value={formulario.medicamentoId}
              onChange={(evento) =>
                setFormulario((atual) => ({ ...atual, medicamentoId: evento.target.value }))
              }
              className={juntar(
                'rounded-[var(--radius-sistema)] border bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                erros.medicamentoId
                  ? 'border-[var(--color-risco-vermelho)]'
                  : 'border-[var(--color-borda-forte)] focus:border-[var(--color-texto-suave)]',
              )}
            >
              <option value="">Selecione…</option>
              {medicamentos.map((medicamento) => (
                <option key={medicamento.id} value={medicamento.id}>
                  {medicamento.nome}
                  {medicamento.principioAtivo ? ` (${medicamento.principioAtivo})` : ''}
                </option>
              ))}
            </select>
            {erros.medicamentoId && (
              <p role="alert" className="text-xs text-[var(--color-risco-vermelho)]">
                {erros.medicamentoId}
              </p>
            )}
          </div>

          <Campo
            rotulo="Dose *"
            placeholder="Ex.: 8 mg"
            mono
            value={formulario.dose}
            onChange={(evento) => setFormulario((atual) => ({ ...atual, dose: evento.target.value }))}
            erro={erros.dose}
          />

          <Campo
            rotulo="Via *"
            placeholder="Ex.: Oral"
            value={formulario.via}
            onChange={(evento) => setFormulario((atual) => ({ ...atual, via: evento.target.value }))}
            erro={erros.via}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="prescricao-posologia" className="text-sm font-medium text-[var(--color-texto)]">
              Posologia *
            </label>
            <textarea
              id="prescricao-posologia"
              rows={3}
              placeholder="Ex.: a cada 8 horas, se náusea"
              value={formulario.posologia}
              onChange={(evento) =>
                setFormulario((atual) => ({ ...atual, posologia: evento.target.value }))
              }
              aria-invalid={erros.posologia ? true : undefined}
              className={juntar(
                'rounded-[var(--radius-sistema)] border bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                erros.posologia
                  ? 'border-[var(--color-risco-vermelho)]'
                  : 'border-[var(--color-borda-forte)] focus:border-[var(--color-texto-suave)]',
              )}
            />
            {erros.posologia && (
              <p role="alert" className="text-xs text-[var(--color-risco-vermelho)]">
                {erros.posologia}
              </p>
            )}
          </div>

          {/* O banco só tem coluna para `posologia` — dose e via não têm campo
              próprio ainda, então viajam compostas dentro dela. Sem esta prévia, a
              composição seria invisível para quem prescreve. */}
          <Aviso tom="informacao" titulo="Será gravado na posologia">
            <p className="font-mono text-sm text-[var(--color-texto)]">
              {previaDaPosologia || 'Preencha dose, via e posologia para ver a prévia.'}
            </p>
            <p className="mt-1 text-xs">
              O banco ainda não tem coluna própria para dose e via — por isso elas entram
              compostas dentro do texto de posologia.
            </p>
          </Aviso>

          <Campo
            rotulo="Início do período *"
            type="date"
            value={formulario.iniciadaEm}
            onChange={(evento) =>
              setFormulario((atual) => ({ ...atual, iniciadaEm: evento.target.value }))
            }
            erro={erros.iniciadaEm}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="prescricao-prescritor" className="text-sm font-medium text-[var(--color-texto)]">
              Prescrito por
            </label>
            <select
              id="prescricao-prescritor"
              value={formulario.prescritaPorId}
              onChange={(evento) =>
                setFormulario((atual) => ({ ...atual, prescritaPorId: evento.target.value }))
              }
              className={juntar(
                'rounded-[var(--radius-sistema)] border bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                'border-[var(--color-borda-forte)] focus:border-[var(--color-texto-suave)]',
              )}
            >
              <option value="">Sem prescritor registrado</option>
              {prescritoresAptos.map((pessoa) => (
                <option key={pessoa.profissionalId} value={pessoa.profissionalId ?? ''}>
                  {pessoa.nome ?? 'Sem nome'}
                  {pessoa.registroDoConselho ? ` — ${pessoa.registroDoConselho}` : ''}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>
    </>
  );
}
