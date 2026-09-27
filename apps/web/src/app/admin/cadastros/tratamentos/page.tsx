'use client';

/**
 * Cadastro de tratamentos.
 *
 * Paciente, protocolo e médico responsável são escolhidos por id a partir das
 * listas reais (`buscarPacientesCadastrados`, `buscarProtocolos`, `buscarEquipe`) —
 * nome digitado à mão não aponta para ninguém, é por isso que este formulário
 * nunca gravou nada antes. O envio chama `criarTratamento` de verdade e, em
 * sucesso, a lista é recarregada da API — sem inserção otimista, porque quem
 * decide o formato definitivo da linha é o servidor, não este componente.
 *
 * Composição conforme o ADR-004: cabeçalho com trilha e contexto, linha de
 * indicadores e a lista dentro de um bloco identificado.
 */

import { useEffect, useState } from 'react';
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
  buscarPacientesCadastrados,
  buscarProtocolos,
  buscarTratamentosCadastrados,
  criarTratamento,
} from '@/sistema/fonte';
import type { PacienteCadastrado, PessoaDaEquipe, TratamentoCadastrado } from '@/sistema/fonte';
import type { Protocolo } from '@/sistema/tipos';

/* ==========================================================================
   Formulário
   ========================================================================== */

interface FormularioDeTratamento {
  pacienteId: string;
  protocoloId: string;
  medicoResponsavelId: string;
  dataDeInicio: string;
}

const FORMULARIO_VAZIO: FormularioDeTratamento = {
  pacienteId: '',
  protocoloId: '',
  medicoResponsavelId: '',
  dataDeInicio: '',
};

type ErrosDoFormulario = Partial<Record<keyof FormularioDeTratamento, string>>;

function validar(formulario: FormularioDeTratamento): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};
  if (!formulario.pacienteId) erros.pacienteId = 'Selecione um paciente.';
  if (!formulario.protocoloId) erros.protocoloId = 'Selecione um protocolo.';
  // Médico responsável é o único campo opcional: a API aceita tratamento sem um.
  if (!formulario.dataDeInicio) erros.dataDeInicio = 'Informe a data de início.';
  return erros;
}

/* ==========================================================================
   Página
   ========================================================================== */

type EstadoDeCarregamento = 'carregando' | 'pronto' | 'erro';

export default function PaginaDeTratamentos() {
  const [estado, setEstado] = useState<EstadoDeCarregamento>('carregando');
  const [mensagemDeErro, setMensagemDeErro] = useState<string | null>(null);
  const [protocolos, setProtocolos] = useState<readonly Protocolo[]>([]);
  const [pacientes, setPacientes] = useState<readonly PacienteCadastrado[]>([]);
  const [medicos, setMedicos] = useState<readonly PessoaDaEquipe[]>([]);
  const [tratamentos, setTratamentos] = useState<readonly TratamentoCadastrado[]>([]);

  const [modalAberto, setModalAberto] = useState(false);
  const [formulario, setFormulario] = useState<FormularioDeTratamento>(FORMULARIO_VAZIO);
  const [erros, setErros] = useState<ErrosDoFormulario>({});
  const [enviando, setEnviando] = useState(false);
  const [erroDoEnvio, setErroDoEnvio] = useState<string | null>(null);

  useEffect(() => {
    carregar();
  }, []);

  function carregar() {
    setEstado('carregando');
    setMensagemDeErro(null);
    Promise.all([
      buscarProtocolos(),
      buscarPacientesCadastrados(),
      buscarEquipe(),
      buscarTratamentosCadastrados(),
    ])
      .then(([protocolosCarregados, pacientesCarregados, equipeCarregada, tratamentosCarregados]) => {
        setProtocolos(protocolosCarregados);
        setPacientes(pacientesCarregados);
        // Quem não tem `profissionalId` não tem ficha de profissional — não pode
        // assinar como médico responsável, então nem entra na lista de escolha.
        setMedicos(
          equipeCarregada.filter(
            (pessoa) => pessoa.funcao === 'MEDICO' && pessoa.profissionalId !== null,
          ),
        );
        setTratamentos(tratamentosCarregados);
        setEstado('pronto');
      })
      .catch((erro: unknown) => {
        setMensagemDeErro(
          erro instanceof ErroDaFonte ? erro.message : 'Não foi possível carregar os tratamentos.',
        );
        setEstado('erro');
      });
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

    setEnviando(true);
    setErroDoEnvio(null);
    try {
      await criarTratamento({
        pacienteId: formulario.pacienteId,
        protocoloId: formulario.protocoloId,
        medicoResponsavelId: formulario.medicoResponsavelId,
        iniciadoEm: formulario.dataDeInicio,
      });
      // Otimista aqui seria inventar o formato da linha; o servidor decide.
      setTratamentos(await buscarTratamentosCadastrados());
      setModalAberto(false);
    } catch (erro: unknown) {
      setErroDoEnvio(
        erro instanceof ErroDaFonte ? erro.message : 'Não foi possível salvar o tratamento.',
      );
    } finally {
      setEnviando(false);
    }
  }

  const totalAtivos = tratamentos.filter((tratamento) => tratamento.ativo).length;

  return (
    <>
      <CabecalhoDePainel
        trilha={[
          { rotulo: 'Administração' },
          { rotulo: 'Cadastros', href: '/admin/cadastros' },
          { rotulo: 'Tratamentos' },
        ]}
        titulo="Tratamentos"
        descricao="Liga um paciente a um protocolo e a um médico responsável."
        acao={
          <Botao onClick={abrirModal} disabled={estado !== 'pronto'}>
            Novo tratamento
          </Botao>
        }
      />

      {estado === 'carregando' && <Carregando linhas={5} />}

      {estado === 'erro' && (
        <Aviso tom="grave" titulo="Não foi possível carregar os tratamentos">
          <div className="flex items-center justify-between gap-4">
            <span>{mensagemDeErro}</span>
            <Botao variante="secundario" tamanho="compacto" onClick={carregar}>
              Tentar novamente
            </Botao>
          </div>
        </Aviso>
      )}

      {estado === 'pronto' && tratamentos.length === 0 && (
        <EstadoVazio
          titulo="Nenhum tratamento cadastrado"
          descricao="Cadastre o primeiro tratamento para começar."
          acao={<Botao onClick={abrirModal}>Novo tratamento</Botao>}
        />
      )}

      {estado === 'pronto' && tratamentos.length > 0 && (
        <>
          <LinhaDeIndicadores forma="separado">
            <CartaoDeIndicador
              destaque
              rotulo="Tratamentos cadastrados"
              valor={tratamentos.length}
              tom="neutro"
            />
            <CartaoDeIndicador
              rotulo="Ativos"
              valor={totalAtivos}
              apoio="acompanhados pelo plantão"
              tom="neutro"
            />
            <CartaoDeIndicador
              rotulo="Inativos"
              valor={tratamentos.length - totalAtivos}
              tom="neutro"
            />
          </LinhaDeIndicadores>

          <Bloco
            titulo="Todos os tratamentos"
            descricao="Paciente, protocolo e estado de cada tratamento cadastrado."
            semPadding
          >
            <Tabela rotulo="Tratamentos cadastrados" larguraMinima="46rem">
              <CabecalhoDaTabela colunas={[
                  { rotulo: 'Paciente', largura: '16rem' },
                  { rotulo: 'Protocolo' },
                  { rotulo: 'Início', largura: '7rem' },
                  { rotulo: 'Estado', largura: '10rem' },
                ]} />
              <tbody>
                {tratamentos.map((tratamento) => (
                  <LinhaDaTabela key={tratamento.id}>
                    <Celula>{tratamento.paciente.nome}</Celula>
                    <Celula>{tratamento.protocolo.nome}</Celula>
                    <Celula mono inteira>{formatarData(tratamento.iniciadoEm)}</Celula>
                    <Celula>{tratamento.ativo ? 'Ativo' : 'Inativo'}</Celula>
                  </LinhaDaTabela>
                ))}
              </tbody>
            </Tabela>
          </Bloco>
        </>
      )}

      <Modal
        aberto={modalAberto}
        titulo="Novo tratamento"
        descricao="Todos os campos são obrigatórios, exceto o médico responsável."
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
          className="flex flex-col gap-4"
          onSubmit={(evento) => {
            evento.preventDefault();
            void enviar();
          }}
        >
          {erroDoEnvio && (
            <Aviso tom="grave" titulo="Não foi possível salvar">
              {erroDoEnvio}
            </Aviso>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="tratamento-paciente" className="text-sm font-medium text-[var(--color-texto)]">
              Paciente *
            </label>
            <select
              id="tratamento-paciente"
              value={formulario.pacienteId}
              onChange={(evento) =>
                setFormulario((atual) => ({ ...atual, pacienteId: evento.target.value }))
              }
              className={juntar(
                'rounded-[var(--radius-sistema)] border bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                erros.pacienteId
                  ? 'border-[var(--color-risco-vermelho)]'
                  : 'border-[var(--color-borda-forte)] focus:border-[var(--color-texto-suave)]',
              )}
            >
              <option value="">Selecione…</option>
              {pacientes.map((paciente) => (
                <option key={paciente.id} value={paciente.id}>
                  {paciente.nome}
                </option>
              ))}
            </select>
            {erros.pacienteId && (
              <p role="alert" className="text-xs text-[var(--color-risco-vermelho)]">
                {erros.pacienteId}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="tratamento-protocolo" className="text-sm font-medium text-[var(--color-texto)]">
              Protocolo *
            </label>
            <select
              id="tratamento-protocolo"
              value={formulario.protocoloId}
              onChange={(evento) =>
                setFormulario((atual) => ({ ...atual, protocoloId: evento.target.value }))
              }
              className={juntar(
                'rounded-[var(--radius-sistema)] border bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                erros.protocoloId
                  ? 'border-[var(--color-risco-vermelho)]'
                  : 'border-[var(--color-borda-forte)] focus:border-[var(--color-texto-suave)]',
              )}
            >
              <option value="">Selecione…</option>
              {protocolos.map((protocolo) => (
                <option key={protocolo.id} value={protocolo.id}>
                  {protocolo.nome}
                </option>
              ))}
            </select>
            {erros.protocoloId && (
              <p role="alert" className="text-xs text-[var(--color-risco-vermelho)]">
                {erros.protocoloId}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="tratamento-medico" className="text-sm font-medium text-[var(--color-texto)]">
              Médico responsável
            </label>
            <select
              id="tratamento-medico"
              value={formulario.medicoResponsavelId}
              onChange={(evento) =>
                setFormulario((atual) => ({ ...atual, medicoResponsavelId: evento.target.value }))
              }
              className={juntar(
                'rounded-[var(--radius-sistema)] border bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                'border-[var(--color-borda-forte)] focus:border-[var(--color-texto-suave)]',
              )}
            >
              <option value="">Sem médico responsável definido</option>
              {medicos.map((medico) => (
                <option key={medico.profissionalId} value={medico.profissionalId ?? ''}>
                  {medico.nome}
                </option>
              ))}
            </select>
          </div>

          <Campo
            rotulo="Data de início *"
            type="date"
            value={formulario.dataDeInicio}
            onChange={(evento) =>
              setFormulario((atual) => ({ ...atual, dataDeInicio: evento.target.value }))
            }
            erro={erros.dataDeInicio}
          />
        </form>
      </Modal>
    </>
  );
}
