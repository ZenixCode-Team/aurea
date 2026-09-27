'use client';

/**
 * Cadastro de ciclos.
 *
 * O tratamento escolhido no seletor decide dois papéis ao mesmo tempo: é o
 * recorte da lista de ciclos e é o destino de qualquer ciclo novo. Um estado
 * só para as duas coisas — não dois seletores que podem discordar entre si.
 *
 * `buscarTratamentosCadastrados()`, `buscarCiclos()` e `criarCiclo()`, de
 * `fonte.ts`, são a mesma fronteira que o resto do sistema usa: nenhum dado
 * sintético local, nenhuma gravação fingida.
 *
 * `buscarCiclos` exige um tratamento — não existe rota que liste ciclos de
 * todos os tratamentos de uma vez. Por isso a lista é sempre "os ciclos DESTE
 * tratamento" e recarrega sempre que o tratamento em foco muda.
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
import { formatarData, formatarDistanciaEmDias } from '@/sistema/formato';
import { ErroDaFonte, buscarCiclos, buscarTratamentosCadastrados, criarCiclo } from '@/sistema/fonte';
import type { CicloCadastrado, TratamentoCadastrado } from '@/sistema/fonte';

/* ==========================================================================
   Formulário
   ========================================================================== */

interface FormularioDeCiclo {
  numero: string;
  dataDaSessao: string;
  previsaoDaProxima: string;
}

const FORMULARIO_VAZIO: FormularioDeCiclo = {
  numero: '',
  dataDaSessao: '',
  previsaoDaProxima: '',
};

type ErrosDoFormulario = Partial<Record<keyof FormularioDeCiclo, string>>;

function validar(formulario: FormularioDeCiclo): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};

  if (!formulario.numero.trim()) {
    erros.numero = 'Informe o número do ciclo.';
  } else {
    const numero = Number(formulario.numero);
    if (!Number.isInteger(numero) || numero < 1) {
      erros.numero = 'Informe um número inteiro maior ou igual a 1.';
    }
  }

  if (!formulario.dataDaSessao) erros.dataDaSessao = 'Informe a data da sessão realizada.';

  return erros;
}

/* ==========================================================================
   Página
   ========================================================================== */

type EstadoDeCarregamento = 'carregando' | 'pronto' | 'erro';

export default function PaginaDeCiclos() {
  const [estado, setEstado] = useState<EstadoDeCarregamento>('carregando');
  const [mensagemDeErro, setMensagemDeErro] = useState<string | null>(null);
  const [tratamentos, setTratamentos] = useState<readonly TratamentoCadastrado[]>([]);
  const [tratamentoId, setTratamentoId] = useState('');

  const [estadoDosCiclos, setEstadoDosCiclos] = useState<EstadoDeCarregamento>('carregando');
  const [mensagemDeErroDosCiclos, setMensagemDeErroDosCiclos] = useState<string | null>(null);
  const [ciclos, setCiclos] = useState<readonly CicloCadastrado[]>([]);

  const [modalAberto, setModalAberto] = useState(false);
  const [formulario, setFormulario] = useState<FormularioDeCiclo>(FORMULARIO_VAZIO);
  const [erros, setErros] = useState<ErrosDoFormulario>({});
  const [enviando, setEnviando] = useState(false);
  const [erroDeEnvio, setErroDeEnvio] = useState<string | null>(null);

  useEffect(() => {
    carregarTratamentos();
  }, []);

  /* O tratamento em foco decide o recorte da lista — recarrega sempre que ele
     muda, inclusive na primeira vez que `carregarTratamentos` o define.
     Vazio só acontece antes do primeiro tratamento carregar, e nesse momento
     a seção de ciclos nem é exibida — nada para buscar ainda. */
  useEffect(() => {
    if (!tratamentoId) return;
    carregarCiclos(tratamentoId);
  }, [tratamentoId]);

  function carregarTratamentos() {
    setEstado('carregando');
    setMensagemDeErro(null);
    buscarTratamentosCadastrados()
      .then((tratamentosCarregados) => {
        setTratamentos(tratamentosCarregados);
        setTratamentoId((atual) => atual || tratamentosCarregados[0]?.id || '');
        setEstado('pronto');
      })
      .catch((erro: unknown) => {
        setMensagemDeErro(
          erro instanceof ErroDaFonte ? erro.message : 'Não foi possível carregar os tratamentos.',
        );
        setEstado('erro');
      });
  }

  function carregarCiclos(id: string) {
    setEstadoDosCiclos('carregando');
    setMensagemDeErroDosCiclos(null);
    buscarCiclos(id)
      .then((ciclosCarregados) => {
        setCiclos(ciclosCarregados);
        setEstadoDosCiclos('pronto');
      })
      .catch((erro: unknown) => {
        setMensagemDeErroDosCiclos(
          erro instanceof ErroDaFonte ? erro.message : 'Não foi possível carregar os ciclos.',
        );
        setEstadoDosCiclos('erro');
      });
  }

  const tratamentoSelecionado = useMemo(
    () => tratamentos.find((item) => item.id === tratamentoId) ?? null,
    [tratamentos, tratamentoId],
  );

  /*
   * Previsão preenchida não é previsão válida.
   *
   * Ordenar tudo e pegar a primeira devolveria uma sessão de três meses atrás como
   * "próxima" — a tela estaria projetando o passado. E a contagem de campos nulos
   * sozinha mente por omissão: com previsões vencidas, "sem previsão: 0" ao lado
   * de "próxima sessão: nenhuma" fazia a fileira se contradizer em dois cartões
   * vizinhos.
   *
   * Por isso são três estados e não dois: preenchida e à frente, preenchida e
   * vencida (alguém precisa registrar a sessão que aconteceu, ou remarcar), e
   * ausente. `formatarDistanciaEmDias` já resolve "passado vira null" ancorando o
   * dia civil ao meio-dia local — comparar com `new Date(iso).getTime()` cru é
   * como o bug de "mostra um dia a menos" apareceu da última vez.
   */
  const agenda = useMemo(() => {
    const previstas = ciclos
      .map((ciclo) => ciclo.previsaoDaProximaSessao)
      .filter((data): data is string => data !== null);
    const futuras = previstas.filter((data) => formatarDistanciaEmDias(data) !== null).sort();
    return {
      proxima: futuras[0] ?? null,
      vencidas: previstas.length - futuras.length,
      semPrevisao: ciclos.length - previstas.length,
    };
  }, [ciclos]);

  function abrirModal() {
    setFormulario(FORMULARIO_VAZIO);
    setErros({});
    setErroDeEnvio(null);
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
    if (!tratamentoId) return;

    setEnviando(true);
    setErroDeEnvio(null);
    try {
      await criarCiclo({
        tratamentoId,
        numero: Number(formulario.numero),
        sessaoRealizadaEm: formulario.dataDaSessao,
        previsaoDaProximaSessao: formulario.previsaoDaProxima,
      });
      setModalAberto(false);
      /* Recarrega da API em vez de inserir o ciclo recém-criado na memória: o
         servidor decide ordenação e id, e é a única fonte que este formulário
         não controla por completo. */
      carregarCiclos(tratamentoId);
    } catch (erro: unknown) {
      /* A API responde 409 com a mensagem exata quando o número do ciclo já
         existe neste tratamento — é essa mensagem que precisa chegar à tela,
         nunca um texto genérico que esconde o motivo do bloqueio. */
      setErroDeEnvio(erro instanceof ErroDaFonte ? erro.message : 'Não foi possível salvar o ciclo.');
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
          { rotulo: 'Ciclos' },
        ]}
        titulo="Ciclos"
        descricao="Registra a sessão realizada dentro de um tratamento e projeta a próxima."
        acao={
          <Botao onClick={abrirModal} disabled={estado !== 'pronto' || !tratamentoId}>
            Novo ciclo
          </Botao>
        }
      />

      {estado === 'carregando' && <Carregando linhas={5} />}

      {estado === 'erro' && (
        <Aviso tom="grave" titulo="Não foi possível carregar os tratamentos">
          <div className="flex items-center justify-between gap-4">
            <span>{mensagemDeErro}</span>
            <Botao variante="secundario" tamanho="compacto" onClick={carregarTratamentos}>
              Tentar novamente
            </Botao>
          </div>
        </Aviso>
      )}

      {estado === 'pronto' && tratamentos.length === 0 && (
        <EstadoVazio
          titulo="Nenhum tratamento cadastrado"
          descricao="Cadastre um tratamento antes de registrar ciclos — cada ciclo pertence a um tratamento."
        />
      )}

      {estado === 'pronto' && tratamentos.length > 0 && (
        <>
          <div className="mb-6 flex max-w-sm flex-col gap-1.5">
            <label htmlFor="ciclos-tratamento" className="text-sm font-medium text-[var(--color-texto)]">
              Tratamento
            </label>
            <select
              id="ciclos-tratamento"
              value={tratamentoId}
              onChange={(evento) => setTratamentoId(evento.target.value)}
              className={juntar(
                'rounded-[var(--radius-sistema)] border bg-[var(--color-superficie-alta)]',
                'px-3 py-2.5 text-base text-[var(--color-texto)] transition-colors duration-[var(--tempo-toque)] ease-[var(--ease-interface)]',
                'border-[var(--color-borda-forte)] focus:border-[var(--color-texto-suave)]',
              )}
            >
              {tratamentos.map((tratamento) => (
                <option key={tratamento.id} value={tratamento.id}>
                  {tratamento.paciente.nome} — {tratamento.protocolo.nome}
                </option>
              ))}
            </select>
          </div>

          {estadoDosCiclos === 'carregando' && <Carregando linhas={5} />}

          {estadoDosCiclos === 'erro' && (
            <Aviso tom="grave" titulo="Não foi possível carregar os ciclos">
              <div className="flex items-center justify-between gap-4">
                <span>{mensagemDeErroDosCiclos}</span>
                <Botao
                  variante="secundario"
                  tamanho="compacto"
                  onClick={() => carregarCiclos(tratamentoId)}
                >
                  Tentar novamente
                </Botao>
              </div>
            </Aviso>
          )}

          {estadoDosCiclos === 'pronto' && ciclos.length === 0 && (
            <EstadoVazio
              titulo="Nenhum ciclo cadastrado"
              descricao="Cadastre o primeiro ciclo deste tratamento para começar."
              acao={<Botao onClick={abrirModal}>Novo ciclo</Botao>}
            />
          )}

          {estadoDosCiclos === 'pronto' && ciclos.length > 0 && (
            <>
              {/*
                "Com previsão" virou "SEM previsão": a previsão preenchida não pede nada
                de ninguém, e a que falta é uma sessão que não está em agenda nenhuma.
              */}
              <LinhaDeIndicadores forma="separado">
                <CartaoDeIndicador
                  destaque
                  rotulo="Ciclos cadastrados"
                  valor={ciclos.length}
                  tom="neutro"
                />
                <CartaoDeIndicador
                  rotulo="Previsões vencidas"
                  valor={agenda.vencidas}
                  apoio="a data passou sem sessão registrada"
                  tom="neutro"
                />
                <CartaoDeIndicador
                  rotulo="Sem previsão da próxima"
                  valor={agenda.semPrevisao}
                  apoio="próxima sessão fora da agenda"
                  tom="neutro"
                />
                {/* A data, não a contagem: a tela existe para projetar a próxima sessão, e
                    nenhum dos outros três números diz QUANDO ela é. Formato texto porque
                    data no corpo de número quebra em duas linhas. */}
                <CartaoDeIndicador
                  rotulo="Próxima sessão"
                  valor={agenda.proxima === null ? 'nenhuma à frente' : formatarData(agenda.proxima)}
                  apoio={agenda.proxima === null ? 'nada marcado daqui para frente' : 'a mais próxima em agenda'}
                  formato="texto"
                  tom="neutro"
                />
              </LinhaDeIndicadores>

              <Bloco
                titulo="Ciclos deste tratamento"
                descricao="Sessão realizada e previsão da próxima, em ordem de cadastro."
                semPadding
              >
                <Tabela rotulo="Ciclos cadastrados" larguraMinima="36rem">
                  <CabecalhoDaTabela colunas={[
                      { rotulo: 'Número do ciclo', largura: '10rem', alinhamento: 'direita' },
                      { rotulo: 'Data da sessão', largura: '10rem' },
                      { rotulo: 'Previsão da próxima' },
                    ]} />
                  <tbody>
                    {ciclos.map((ciclo) => (
                      <LinhaDaTabela key={ciclo.id}>
                        <Celula mono alinhamento="direita">{ciclo.numero}</Celula>
                        <Celula mono inteira>{formatarData(ciclo.sessaoRealizadaEm)}</Celula>
                        <Celula mono>
                          {ciclo.previsaoDaProximaSessao
                            ? formatarData(ciclo.previsaoDaProximaSessao)
                            : 'Sem previsão'}
                        </Celula>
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
        titulo="Novo ciclo"
        descricao={
          tratamentoSelecionado
            ? `Para ${tratamentoSelecionado.paciente.nome}, protocolo ${tratamentoSelecionado.protocolo.nome}. Campos com * são obrigatórios.`
            : 'Campos com * são obrigatórios.'
        }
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
          {erroDeEnvio && (
            <Aviso tom="grave" titulo="Não foi possível salvar">
              {erroDeEnvio}
            </Aviso>
          )}

          <Campo
            rotulo="Número do ciclo *"
            type="number"
            min={1}
            step={1}
            mono
            value={formulario.numero}
            onChange={(evento) => setFormulario((atual) => ({ ...atual, numero: evento.target.value }))}
            erro={erros.numero}
          />

          <Campo
            rotulo="Data da sessão realizada *"
            type="date"
            value={formulario.dataDaSessao}
            onChange={(evento) =>
              setFormulario((atual) => ({ ...atual, dataDaSessao: evento.target.value }))
            }
            erro={erros.dataDaSessao}
          />

          <Campo
            rotulo="Previsão da próxima sessão"
            ajuda="É previsão, não compromisso agendado; a data real depende de exame, de contagem de leucócitos e da agenda do serviço. Deixe em branco se ainda não houver previsão."
            type="date"
            mono
            value={formulario.previsaoDaProxima}
            onChange={(evento) =>
              setFormulario((atual) => ({ ...atual, previsaoDaProxima: evento.target.value }))
            }
          />
        </form>
      </Modal>
    </>
  );
}
