import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  ARVORE_DE_TRIAGEM,
  SINTOMAS,
  TIPOS_DE_CAMPO,
  buscarRamo,
  gerarCampoCadastrado,
  gerarValorDeOpcao,
  validarNovaPergunta,
  type DefinicaoDeCampo,
  type NovaPergunta,
} from '@aurea/contratos';
import type { PerguntaCadastrada as LinhaDePergunta } from '@prisma/client';
import { prisma } from '../prisma.js';
import { conflito, naoEncontrado, requisicaoInvalida } from '../erros.js';
import { exigirPermissao, registrarAcesso, usuarioDa } from '../autenticacao/plugin.js';
import { carregarArvore, linhaParaPergunta } from '../servicos/arvore.js';

/**
 * `/admin/perguntas` — o admin acrescenta pergunta a um sintoma sem deploy (ADR-006).
 *
 * A árvore inteira (base + cadastradas, ativas e inativas) é montada aqui direto das
 * fontes primárias (`ARVORE_DE_TRIAGEM` e a tabela `perguntas_cadastradas`), e não via
 * `carregarArvore()`: quem administra precisa ENXERGAR a pergunta desativada para poder
 * reativá-la, e `carregarArvore()` — usada pelo paciente e pelo motor — some com ela de
 * propósito.
 */

const novaPerguntaSchema = z.object({
  sintoma: z.enum(SINTOMAS),
  pergunta: z.string().min(1).max(200),
  tipo: z.enum(TIPOS_DE_CAMPO),
  ajuda: z.string().max(240).nullable().optional(),
  unidade: z.string().max(16).nullable().optional(),
  minimo: z.number().finite().nullable().optional(),
  maximo: z.number().finite().nullable().optional(),
  casasDecimais: z.number().int().min(0).max(4).nullable().optional(),
  opcoes: z.array(z.string().max(60)).max(12).optional(),
  dependeDe: z.object({ campo: z.string().min(1), valor: z.boolean() }).nullable().optional(),
});

const editarPerguntaSchema = z.object({
  pergunta: z.string().min(1).max(200).optional(),
  ajuda: z.string().max(240).nullable().optional(),
  opcoes: z.array(z.string().max(60)).max(12).optional(),
  minimo: z.number().finite().nullable().optional(),
  maximo: z.number().finite().nullable().optional(),
  unidade: z.string().max(16).nullable().optional(),
  ativa: z.boolean().optional(),
  ordem: z.number().int().min(0).optional(),
});

/** Uma pergunta cadastrada, no formato que a tela de admin lê (Task 7). */
function itemDeCadastrada(linha: LinhaDePergunta, respostas: number, usadaEmRegraPublicada: boolean) {
  const p = linhaParaPergunta(linha);
  return {
    campo: p.campo,
    pergunta: p.pergunta,
    tipo: p.tipo,
    origem: 'CADASTRADA' as const,
    porta: false,
    ativa: p.ativa,
    ajuda: p.ajuda ?? undefined,
    unidade: p.unidade ?? undefined,
    minimo: p.minimo ?? undefined,
    maximo: p.maximo ?? undefined,
    casasDecimais: p.casasDecimais ?? undefined,
    opcoes: p.opcoes ?? undefined,
    dependeDe: p.dependeDe ?? undefined,
    // CADASTRADA e sem resposta nenhuma ainda: editar o texto não reescreve o
    // sentido de um dado já gravado.
    respostas,
    editavel: respostas === 0,
    usadaEmRegraPublicada,
  };
}

/** Uma pergunta da base (código), no mesmo formato — nunca editável nem desativável. */
function itemDeBase(definicao: DefinicaoDeCampo, ehPorta: boolean, respostas: number, usadaEmRegraPublicada: boolean) {
  return {
    campo: definicao.campo,
    pergunta: definicao.pergunta,
    tipo: definicao.tipo,
    origem: 'BASE' as const,
    porta: ehPorta,
    ativa: true,
    ajuda: definicao.ajuda,
    unidade: definicao.unidade,
    minimo: definicao.minimo,
    maximo: definicao.maximo,
    casasDecimais: definicao.casasDecimais,
    opcoes: definicao.opcoes?.map((valor) => ({
      valor,
      rotulo: definicao.rotulosDasOpcoes?.[valor] ?? valor,
    })),
    dependeDe: definicao.dependeDe,
    respostas,
    editavel: false,
    usadaEmRegraPublicada,
  };
}

export async function rotasDePerguntas(app: FastifyInstance) {
  const autenticar = (requisicao: Parameters<typeof app.autenticar>[0]) => app.autenticar(requisicao);

  const comLeitura = {
    preHandler: [autenticar, exigirPermissao('EDITAR_ALGORITMO', 'PUBLICAR_ALGORITMO', 'GERENCIAR_CADASTROS')],
  };
  const comEdicao = { preHandler: [autenticar, exigirPermissao('EDITAR_ALGORITMO')] };

  app.get('/admin/perguntas', comLeitura, async () => {
    const [linhas, apresentacoes, contagens, regrasNoAtivo] = await Promise.all([
      prisma.perguntaCadastrada.findMany({ orderBy: [{ sintoma: 'asc' }, { ordem: 'asc' }] }),
      prisma.apresentacaoDoSintoma.findMany(),
      prisma.respostaDeSintoma.groupBy({ by: ['campo'], _count: true }),
      prisma.regraDeLimiar.findMany({ where: { conjunto: { ativo: true } }, select: { campo: true } }),
    ]);

    const emojiPorSintoma = new Map(apresentacoes.map((a) => [a.sintoma, a.emoji]));
    const respostasPorCampo = new Map(contagens.map((c) => [c.campo, c._count as unknown as number]));
    const camposComRegra = new Set(regrasNoAtivo.map((r) => r.campo));
    const respostasDe = (campo: string) => respostasPorCampo.get(campo) ?? 0;

    const cadastradasPorSintoma = new Map<string, LinhaDePergunta[]>();
    for (const linha of linhas) {
      const lista = cadastradasPorSintoma.get(linha.sintoma) ?? [];
      lista.push(linha);
      cadastradasPorSintoma.set(linha.sintoma, lista);
    }

    return {
      sintomas: ARVORE_DE_TRIAGEM.map((ramo) => {
        const perguntasBase = [ramo.porta, ...ramo.detalhes].map((definicao) =>
          itemDeBase(
            definicao,
            definicao.campo === ramo.porta.campo,
            respostasDe(definicao.campo),
            camposComRegra.has(definicao.campo),
          ),
        );

        const perguntasCadastradas = (cadastradasPorSintoma.get(ramo.sintoma) ?? []).map((linha) =>
          itemDeCadastrada(linha, respostasDe(linha.campo), camposComRegra.has(linha.campo)),
        );

        return {
          sintoma: ramo.sintoma,
          rotulo: ramo.rotulo,
          emoji: emojiPorSintoma.get(ramo.sintoma) ?? null,
          perguntas: [...perguntasBase, ...perguntasCadastradas],
        };
      }),
    };
  });

  /**
   * Cadastra uma pergunta nova ao fim de um sintoma.
   *
   * `validarNovaPergunta` roda contra a árvore ATIVA (sem inativas): condicionar a uma
   * pergunta desativada não faz sentido, porque quem responde nunca vê essa pergunta.
   */
  app.post('/admin/perguntas', comEdicao, async (requisicao, resposta) => {
    const usuario = usuarioDa(requisicao);
    const analise = novaPerguntaSchema.safeParse(requisicao.body);
    if (!analise.success) {
      throw requisicaoInvalida('Pergunta inválida.', analise.error.issues);
    }

    const dados = analise.data;
    const arvore = await carregarArvore();

    const nova: NovaPergunta = {
      sintoma: dados.sintoma,
      pergunta: dados.pergunta,
      tipo: dados.tipo,
      ajuda: dados.ajuda ?? null,
      unidade: dados.unidade ?? null,
      minimo: dados.minimo ?? null,
      maximo: dados.maximo ?? null,
      casasDecimais: dados.casasDecimais ?? null,
      opcoes: dados.opcoes ?? null,
      dependeDe: dados.dependeDe ?? null,
    };

    const [primeiroErro] = validarNovaPergunta(nova, arvore);
    if (primeiroErro) {
      throw requisicaoInvalida(primeiroErro);
    }

    // Sem dependeDe escolhido: a condição implícita é a porta do próprio sintoma —
    // detalhe cadastrado não faz sentido para quem respondeu "não" na porta.
    const ramo = buscarRamo(dados.sintoma, arvore);
    const dependeDe = dados.dependeDe ?? { campo: ramo.porta.campo, valor: true };

    const agregado = await prisma.perguntaCadastrada.aggregate({
      where: { sintoma: dados.sintoma },
      _max: { ordem: true },
    });
    const ordem = (agregado._max.ordem ?? -1) + 1;

    const opcoes =
      dados.tipo === 'OPCAO'
        ? (dados.opcoes ?? []).map((rotulo) => ({ valor: gerarValorDeOpcao(), rotulo: rotulo.trim() }))
        : undefined;

    const criada = await prisma.perguntaCadastrada.create({
      data: {
        campo: gerarCampoCadastrado(),
        sintoma: dados.sintoma,
        pergunta: dados.pergunta.trim(),
        tipo: dados.tipo,
        ajuda: dados.ajuda ?? null,
        unidade: dados.unidade ?? null,
        minimo: dados.minimo ?? null,
        maximo: dados.maximo ?? null,
        casasDecimais: dados.casasDecimais ?? null,
        opcoes,
        dependeDeCampo: dependeDe.campo,
        dependeDeValor: dependeDe.valor,
        ordem,
        ativa: true,
        criadaPorId: usuario.id,
      },
    });

    await registrarAcesso(requisicao, { acao: 'EDICAO_DE_ALGORITMO', usuarioId: usuario.id });

    return resposta.status(201).send(itemDeCadastrada(criada, 0, false));
  });

  /**
   * Edita, ativa/desativa ou reordena uma pergunta cadastrada.
   *
   * Pergunta base não tem linha em `perguntas_cadastradas` — o `findUnique` abaixo
   * simplesmente não a encontra, e por isso ela nunca é editável por aqui (regra do
   * ADR-006, imposta pela ausência da linha, não por um `if` a parte).
   */
  app.patch('/admin/perguntas/:campo', comEdicao, async (requisicao) => {
    const usuario = usuarioDa(requisicao);
    const { campo } = z.object({ campo: z.string().min(1) }).parse(requisicao.params);

    const analise = editarPerguntaSchema.safeParse(requisicao.body);
    if (!analise.success) {
      throw requisicaoInvalida('Dados inválidos.', analise.error.issues);
    }
    const dados = analise.data;

    const existente = await prisma.perguntaCadastrada.findUnique({ where: { campo } });
    if (!existente) {
      throw naoEncontrado('Esta pergunta não existe, ou é uma pergunta base — pergunta base não é editável.');
    }

    const respostas = await prisma.respostaDeSintoma.count({ where: { campo } });

    const minimoAtual = existente.minimo === null ? null : Number(existente.minimo);
    const maximoAtual = existente.maximo === null ? null : Number(existente.maximo);

    // Texto, opções e faixa mudam o SENTIDO de uma resposta já gravada — uma resposta
    // "Muito" só quer dizer alguma coisa enquanto a opção "Muito" continuar existindo
    // do jeito que era quando a pessoa respondeu.
    const mudaConteudo =
      (dados.pergunta !== undefined && dados.pergunta.trim() !== existente.pergunta) ||
      dados.opcoes !== undefined ||
      (dados.minimo !== undefined && dados.minimo !== minimoAtual) ||
      (dados.maximo !== undefined && dados.maximo !== maximoAtual) ||
      (dados.unidade !== undefined && (dados.unidade ?? null) !== (existente.unidade ?? null));

    if (mudaConteudo && respostas > 0) {
      throw conflito(`Esta pergunta já tem ${respostas} respostas. Desative e cadastre outra.`);
    }

    if (dados.ativa === false) {
      const regraNoAtivo = await prisma.regraDeLimiar.findFirst({
        where: { campo, conjunto: { ativo: true } },
        include: { conjunto: { select: { versao: true } } },
      });
      if (regraNoAtivo) {
        throw conflito(
          `A regra do conjunto publicado ${regraNoAtivo.conjunto.versao} usa esta pergunta. Tire a regra antes de desativar.`,
        );
      }
    }

    // Sem resposta gravada: opções são REGERADAS (valor novo por rótulo), nunca
    // reaproveitadas — reaproveitar o valor antigo escondendo o rótulo novo é o
    // mesmo problema que a Lei 1 existe para evitar, um nível abaixo.
    const opcoes =
      dados.opcoes !== undefined
        ? dados.opcoes.map((rotulo) => ({ valor: gerarValorDeOpcao(), rotulo: rotulo.trim() }))
        : undefined;

    const atualizada = await prisma.perguntaCadastrada.update({
      where: { campo },
      data: {
        ...(dados.pergunta !== undefined ? { pergunta: dados.pergunta.trim() } : {}),
        ...(dados.ajuda !== undefined ? { ajuda: dados.ajuda } : {}),
        ...(opcoes !== undefined ? { opcoes } : {}),
        ...(dados.minimo !== undefined ? { minimo: dados.minimo } : {}),
        ...(dados.maximo !== undefined ? { maximo: dados.maximo } : {}),
        ...(dados.unidade !== undefined ? { unidade: dados.unidade } : {}),
        ...(dados.ativa !== undefined ? { ativa: dados.ativa } : {}),
        ...(dados.ordem !== undefined ? { ordem: dados.ordem } : {}),
      },
    });

    await registrarAcesso(requisicao, { acao: 'EDICAO_DE_ALGORITMO', usuarioId: usuario.id });

    const regrasNoAtivo = await prisma.regraDeLimiar.findMany({
      where: { conjunto: { ativo: true } },
      select: { campo: true },
    });
    const usadaEmRegraPublicada = regrasNoAtivo.some((r) => r.campo === campo);

    return itemDeCadastrada(atualizada, respostas, usadaEmRegraPublicada);
  });
}
