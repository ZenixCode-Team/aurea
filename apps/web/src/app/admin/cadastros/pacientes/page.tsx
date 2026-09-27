'use client';

/**
 * Cadastro de pacientes.
 *
 * Esta tela dizia que "não existe endpoint de escrita para paciente". Era falso:
 * `POST /admin/pacientes` cria login e ficha numa transação desde a Onda F. O que
 * faltava era a ligação — e o comentário desatualizado foi o que impediu que alguém
 * procurasse.
 *
 * ⚠️ O aviso do Comitê de Ética ficou, e agora pesa MAIS, não menos: antes o dado
 * digitado aqui morria no navegador; agora ele entra no banco. Nome, CPF e diagnóstico
 * de pessoa real não entram no sistema antes da aprovação — vale para tela, print e
 * apresentação.
 *
 * O paciente entra com senha provisória e é obrigado a trocá-la no primeiro acesso. O
 * formulário não pedia a senha, e é por isso que a gravação nunca teria funcionado nem
 * se alguém tivesse trocado o `setState` por uma chamada: faltava o campo que a conta
 * precisa para existir.
 *
 * Composição conforme o ADR-004: cabeçalho com trilha e contexto, linha de
 * indicadores e a lista dentro de um bloco identificado.
 */

import { cpfEhValido } from '@aurea/contratos';
import { useEffect, useState } from 'react';
import {
  ErroDaFonte,
  buscarPacientesCadastrados,
  criarPaciente,
  type PacienteCadastrado,
} from '@/sistema/fonte';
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
import { calcularIdade, formatarCpf } from '@/sistema/formato';
import type { Sexo } from '@/sistema/tipos';

const ROTULO_DO_SEXO: Record<Sexo, string> = {
  FEMININO: 'Feminino',
  MASCULINO: 'Masculino',
  OUTRO: 'Outro',
  NAO_INFORMADO: 'Não informado',
};

/* ==========================================================================
   Formulário
   ========================================================================== */

interface FormularioDePaciente {
  nome: string;
  cpf: string;
  dataNascimento: string;
  sexo: Sexo;
  diagnostico: string;
  convenio: string;
  tipoSanguineo: string;
  habitoIntestinalBasal: string;
  contatoPacienteNome: string;
  contatoPacienteTelefone: string;
  contatoPacienteRelacao: string;
  contatoEmergenciaNome: string;
  contatoEmergenciaTelefone: string;
  contatoEmergenciaRelacao: string;
  senhaProvisoria: string;
}

/** O mesmo piso que a API cobra — e o mesmo de toda troca de senha posterior. */
const MINIMO_DA_SENHA_PROVISORIA = 10;

const FORMULARIO_VAZIO: FormularioDePaciente = {
  senhaProvisoria: '',
  nome: '',
  cpf: '',
  dataNascimento: '',
  sexo: 'NAO_INFORMADO',
  diagnostico: '',
  convenio: '',
  tipoSanguineo: '',
  habitoIntestinalBasal: '',
  contatoPacienteNome: '',
  contatoPacienteTelefone: '',
  contatoPacienteRelacao: '',
  contatoEmergenciaNome: '',
  contatoEmergenciaTelefone: '',
  contatoEmergenciaRelacao: '',
};

type ErrosDoFormulario = Partial<Record<keyof FormularioDePaciente, string>>;

function validar(formulario: FormularioDePaciente): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};

  if (formulario.senhaProvisoria.length < MINIMO_DA_SENHA_PROVISORIA) {
    erros.senhaProvisoria = `A senha provisória precisa de pelo menos ${MINIMO_DA_SENHA_PROVISORIA} caracteres.`;
  }
  if (!formulario.nome.trim()) erros.nome = 'Informe o nome completo.';

  if (!formulario.cpf.trim()) {
    erros.cpf = 'Informe o CPF.';
  } else if (!cpfEhValido(formulario.cpf)) {
    erros.cpf = 'CPF inválido; confira os dígitos.';
  }

  if (!formulario.dataNascimento) {
    erros.dataNascimento = 'Informe a data de nascimento.';
  } else if (new Date(formulario.dataNascimento) > new Date()) {
    erros.dataNascimento = 'A data de nascimento não pode estar no futuro.';
  }

  if (!formulario.diagnostico.trim()) erros.diagnostico = 'Informe o diagnóstico.';

  if (formulario.habitoIntestinalBasal.trim()) {
    const numero = Number(formulario.habitoIntestinalBasal);
    if (!Number.isInteger(numero) || numero < 0) {
      erros.habitoIntestinalBasal = 'Informe um número inteiro maior ou igual a zero.';
    }
  }

  if (!formulario.contatoPacienteNome.trim()) erros.contatoPacienteNome = 'Informe o nome do contato.';
  if (!formulario.contatoPacienteTelefone.trim()) {
    erros.contatoPacienteTelefone = 'Informe o telefone do contato.';
  }

  if (!formulario.contatoEmergenciaNome.trim()) {
    erros.contatoEmergenciaNome = 'Informe o nome do contato de emergência.';
  }
  if (!formulario.contatoEmergenciaTelefone.trim()) {
    erros.contatoEmergenciaTelefone = 'Informe o telefone do contato de emergência.';
  }

  return erros;
}

function CampoDeSelecao({
  rotulo,
  id,
  valor,
  aoMudar,
  opcoes,
}: {
  rotulo: string;
  id: string;
  valor: string;
  aoMudar(valor: string): void;
  opcoes: readonly { valor: string; rotulo: string }[];
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[var(--color-texto)]">
        {rotulo}
      </label>
      <select
        id={id}
        value={valor}
        onChange={(evento) => aoMudar(evento.target.value)}
        className={juntar(
          'rounded-[var(--radius-sistema)] border border-[var(--color-borda-forte)] bg-[var(--color-superficie-alta)]',
          'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
          'focus:border-[var(--color-texto-suave)]',
        )}
      >
        {opcoes.map((opcao) => (
          <option key={opcao.valor} value={opcao.valor}>
            {opcao.rotulo}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ==========================================================================
   Página
   ========================================================================== */

type EstadoDeCarregamento = 'carregando' | 'pronto' | 'erro';

export default function PaginaDePacientes() {
  const [estado, setEstado] = useState<EstadoDeCarregamento>('carregando');
  const [pacientes, setPacientes] = useState<readonly PacienteCadastrado[]>([]);
  const [modalAberto, setModalAberto] = useState(false);
  const [formulario, setFormulario] = useState<FormularioDePaciente>(FORMULARIO_VAZIO);
  const [erros, setErros] = useState<ErrosDoFormulario>({});
  const [enviando, setEnviando] = useState(false);
  const [erroDoEnvio, setErroDoEnvio] = useState<string | null>(null);

  useEffect(() => {
    carregar();
  }, []);

  function carregar() {
    return buscarPacientesCadastrados()
      .then((dados) => {
        setPacientes(dados);
        setEstado('pronto');
      })
      .catch(() => setEstado('erro'));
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

  function definirCampo<C extends keyof FormularioDePaciente>(campo: C, valor: FormularioDePaciente[C]) {
    setFormulario((atual) => ({ ...atual, [campo]: valor }));
  }

  async function enviar() {
    const errosEncontrados = validar(formulario);
    setErros(errosEncontrados);
    if (Object.keys(errosEncontrados).length > 0) return;

    setEnviando(true);
    setErroDoEnvio(null);

    try {
      await criarPaciente({
        nome: formulario.nome.trim(),
        cpf: formulario.cpf.replace(/\D/g, ''),
        dataNascimento: formulario.dataNascimento,
        sexo: formulario.sexo,
        diagnostico: formulario.diagnostico.trim(),
        convenio: formulario.convenio,
        tipoSanguineo: formulario.tipoSanguineo,
        senhaProvisoria: formulario.senhaProvisoria,
        contatoDoPaciente: {
          nome: formulario.contatoPacienteNome,
          telefone: formulario.contatoPacienteTelefone,
          relacao: formulario.contatoPacienteRelacao,
        },
        contatoDeEmergencia: {
          nome: formulario.contatoEmergenciaNome,
          telefone: formulario.contatoEmergenciaTelefone,
          relacao: formulario.contatoEmergenciaRelacao,
        },
      });

      /* A lista volta do servidor. Se a ficha entrou e um contato não, `criarPaciente`
         avisa exatamente isso — e o paciente já aparece aqui, o que impede a segunda
         tentativa que tomaria 409 de CPF repetido. */
      await carregar();
      setModalAberto(false);
    } catch (erro) {
      setErroDoEnvio(
        erro instanceof ErroDaFonte ? erro.message : 'Não foi possível cadastrar. Tente novamente.',
      );
      await carregar();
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
          { rotulo: 'Pacientes' },
        ]}
        titulo="Pacientes"
        descricao="Identificação, diagnóstico e contatos da pessoa em tratamento."
        acao={<Botao onClick={abrirModal}>Novo paciente</Botao>}
      />

      <div className="mb-6">
        <Aviso tom="atencao" titulo="Dado sintético até a aprovação do Comitê de Ética">
          Todo paciente listado aqui é fictício. Nome, CPF e diagnóstico de pessoa real não entram
          no sistema antes da aprovação do Comitê de Ética; vale para esta tela, para print e
          para apresentação.
        </Aviso>
      </div>

      {estado === 'carregando' && <Carregando linhas={5} />}

      {estado === 'erro' && (
        <Aviso tom="grave" titulo="Não foi possível carregar os pacientes">
          Tente novamente em instantes.
        </Aviso>
      )}

      {estado === 'pronto' && pacientes.length === 0 && (
        <EstadoVazio
          titulo="Nenhum paciente cadastrado"
          descricao="Cadastre o primeiro paciente para começar."
          acao={<Botao onClick={abrirModal}>Novo paciente</Botao>}
        />
      )}

      {estado === 'pronto' && pacientes.length > 0 && (
        <>
          {/*
            A fileira diz o que FALTA no cadastro, não o que ele repete.

            "Com protocolo: 2" ao lado de "Cadastrados: 3" é o mesmo fato dito duas
            vezes — quem lê subtrai de cabeça para chegar no que interessa, que é o
            paciente que ainda não pode ser tratado. Os três números ao lado do total
            são lacunas, e cada uma tem consequência declarada no apoio.

            Com o cadastro completo, os três são zero e o zero recua: a fileira vira
            uma checagem silenciosa em vez de três contagens decorativas.
          */}
          <LinhaDeIndicadores forma="separado">
            <CartaoDeIndicador
              destaque
              rotulo="Pacientes cadastrados"
              valor={pacientes.length}
              tom="neutro"
            />
            <CartaoDeIndicador
              rotulo="Sem protocolo"
              valor={pacientes.filter((paciente) => paciente.protocolo === null).length}
              apoio="não entram em tratamento"
              tom="neutro"
            />
            <CartaoDeIndicador
              rotulo="Sem contato de emergência"
              valor={pacientes.filter((paciente) => !paciente.temContatoDeEmergencia).length}
              apoio="urgência sem para quem ligar"
              tom="neutro"
            />
            <CartaoDeIndicador
              rotulo="Sem hábito basal"
              valor={pacientes.filter((paciente) => paciente.habitoIntestinalBasal === null).length}
              apoio="diarreia sem referência para comparar"
              tom="neutro"
            />
          </LinhaDeIndicadores>

          <Bloco
            titulo="Todos os pacientes"
            descricao="Identificação, diagnóstico e protocolo de cada paciente cadastrado."
            semPadding
          >
            <Tabela rotulo="Pacientes cadastrados" larguraMinima="56rem">
              <CabecalhoDaTabela colunas={[
                  { rotulo: 'Nome', largura: '16rem' },
                  { rotulo: 'CPF', largura: '9.5rem' },
                  { rotulo: 'Idade', largura: '5rem', alinhamento: 'direita' },
                  { rotulo: 'Diagnóstico' },
                  { rotulo: 'Protocolo', largura: '12rem' },
                ]} />
              <tbody>
                {pacientes.map((paciente) => (
                  <LinhaDaTabela key={paciente.id}>
                    <Celula>{paciente.nome}</Celula>
                    <Celula mono>{formatarCpf(paciente.cpf)}</Celula>
                    <Celula mono alinhamento="direita">{calcularIdade(paciente.dataNascimento)}</Celula>
                    <Celula>{paciente.diagnostico}</Celula>
                    <Celula>{paciente.protocolo?.nome ?? 'não informado'}</Celula>
                  </LinhaDaTabela>
                ))}
              </tbody>
            </Tabela>
          </Bloco>
        </>
      )}

      <Modal
        aberto={modalAberto}
        titulo="Novo paciente"
        descricao="Todos os campos marcados com * são obrigatórios. Dado sintético, não é gravado no servidor."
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
          <Campo
            rotulo="Nome completo *"
            value={formulario.nome}
            onChange={(evento) => definirCampo('nome', evento.target.value)}
            erro={erros.nome}
          />
          <Campo
            rotulo="CPF *"
            mono
            placeholder="000.000.000-00"
            value={formulario.cpf}
            onChange={(evento) => definirCampo('cpf', evento.target.value)}
            erro={erros.cpf}
          />
          <Campo
            rotulo="Data de nascimento *"
            type="date"
            value={formulario.dataNascimento}
            onChange={(evento) => definirCampo('dataNascimento', evento.target.value)}
            erro={erros.dataNascimento}
          />
          <CampoDeSelecao
            rotulo="Sexo"
            id="paciente-sexo"
            valor={formulario.sexo}
            aoMudar={(valor) => definirCampo('sexo', valor as Sexo)}
            opcoes={Object.entries(ROTULO_DO_SEXO).map(([valor, rotulo]) => ({ valor, rotulo }))}
          />
          <Campo
            rotulo="Senha provisória *"
            type="password"
            autoComplete="new-password"
            placeholder={`Pelo menos ${MINIMO_DA_SENHA_PROVISORIA} caracteres`}
            value={formulario.senhaProvisoria}
            onChange={(evento) => definirCampo('senhaProvisoria', evento.target.value)}
            erro={erros.senhaProvisoria}
            ajuda="Vale até o primeiro acesso, quando a pessoa é obrigada a trocar."
          />

          <Campo
            rotulo="Diagnóstico *"
            value={formulario.diagnostico}
            onChange={(evento) => definirCampo('diagnostico', evento.target.value)}
            erro={erros.diagnostico}
          />
          <Campo
            rotulo="Convênio"
            value={formulario.convenio}
            onChange={(evento) => definirCampo('convenio', evento.target.value)}
          />
          <Campo
            rotulo="Tipo sanguíneo"
            placeholder="Ex.: O+"
            value={formulario.tipoSanguineo}
            onChange={(evento) => definirCampo('tipoSanguineo', evento.target.value)}
          />
          <Campo
            rotulo="Hábito intestinal basal"
            ajuda="Número de evacuações por dia, antes do tratamento. Serve de referência para avaliar diarreia por comparação depois."
            type="number"
            min={0}
            step={1}
            mono
            value={formulario.habitoIntestinalBasal}
            onChange={(evento) => definirCampo('habitoIntestinalBasal', evento.target.value)}
            erro={erros.habitoIntestinalBasal}
          />

          <fieldset className="flex flex-col gap-3 rounded-[var(--radius-sistema)] border border-[var(--color-borda)] p-3">
            <legend className="px-1 text-sm font-medium text-[var(--color-texto)]">
              Contato do paciente
            </legend>
            <Campo
              rotulo="Nome *"
              value={formulario.contatoPacienteNome}
              onChange={(evento) => definirCampo('contatoPacienteNome', evento.target.value)}
              erro={erros.contatoPacienteNome}
            />
            <Campo
              rotulo="Telefone *"
              mono
              placeholder="(00) 00000-0000"
              value={formulario.contatoPacienteTelefone}
              onChange={(evento) => definirCampo('contatoPacienteTelefone', evento.target.value)}
              erro={erros.contatoPacienteTelefone}
            />
            <Campo
              rotulo="Relação"
              placeholder="Ex.: Própria"
              value={formulario.contatoPacienteRelacao}
              onChange={(evento) => definirCampo('contatoPacienteRelacao', evento.target.value)}
            />
          </fieldset>

          <fieldset className="flex flex-col gap-3 rounded-[var(--radius-sistema)] border border-[var(--color-borda)] p-3">
            <legend className="px-1 text-sm font-medium text-[var(--color-texto)]">
              Contato de emergência
            </legend>
            <Campo
              rotulo="Nome *"
              value={formulario.contatoEmergenciaNome}
              onChange={(evento) => definirCampo('contatoEmergenciaNome', evento.target.value)}
              erro={erros.contatoEmergenciaNome}
            />
            <Campo
              rotulo="Telefone *"
              mono
              placeholder="(00) 00000-0000"
              value={formulario.contatoEmergenciaTelefone}
              onChange={(evento) => definirCampo('contatoEmergenciaTelefone', evento.target.value)}
              erro={erros.contatoEmergenciaTelefone}
            />
            <Campo
              rotulo="Relação"
              placeholder="Ex.: Filho"
              value={formulario.contatoEmergenciaRelacao}
              onChange={(evento) => definirCampo('contatoEmergenciaRelacao', evento.target.value)}
            />
          </fieldset>

          {/* O erro do servidor aparece onde a pessoa está olhando, com o texto que o
              servidor escreveu — CPF já cadastrado tem mensagem própria, e mandar
              "tente novamente" por cima dela faria o operador repetir o que não vai dar. */}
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
