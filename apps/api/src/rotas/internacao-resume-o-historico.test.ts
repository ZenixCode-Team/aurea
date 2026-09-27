import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { hash } from 'bcryptjs';
import { prisma } from '../prisma.js';
import { autenticacao } from '../autenticacao/plugin.js';
import { abrirSessao } from '../autenticacao/sessao.js';
import { tratarErro } from '../tratador-de-erros.js';
import { rotasDoPainel } from './painel.js';

/**
 * `Paciente.internadoAte` é RESUMO do histórico, não cópia do último POST.
 *
 * O defeito: cada `POST /painel/pacientes/:id/internacoes` escrevia a alta daquela
 * internação por cima do campo, sem olhar as outras. Registrar em setembro um episódio
 * de março apagava a alta de agosto — e a estratificação, que dá 3 pontos a quem teve
 * internação na última semana e 1 a quem teve no último mês, deixava de pontuar.
 *
 * Registro atrasado é o caso COMUM, não o raro: o episódio chega por contrarreferência
 * dias depois. E quem registra não tem como suspeitar, porque a tela não mostra o campo.
 *
 * Precisa de banco:
 *   DATABASE_URL="mysql://root@localhost:3306/aurea_dev" PROVA_DE_BANCO=1 \
 *     pnpm --filter @aurea/api test
 */

const COM_BANCO = process.env.PROVA_DE_BANCO === '1';

const MARCA = 'PROVA_INTERNACAO';
const CPF = '90000000029';
const EMAIL = 'prova-internacao@aurea.local';

const contexto = {} as { app: FastifyInstance; token: string; pacienteId: string };

async function limpar() {
  await prisma.logDeAcesso.deleteMany({
    where: {
      OR: [{ usuario: { OR: [{ cpf: CPF }, { email: EMAIL }] } }, { paciente: { nome: { startsWith: MARCA } } }],
    },
  });
  await prisma.usuario.deleteMany({ where: { OR: [{ cpf: CPF }, { email: EMAIL }] } });
}

function registrar(corpo: Record<string, unknown>) {
  return contexto.app.inject({
    method: 'POST',
    url: `/painel/pacientes/${contexto.pacienteId}/internacoes`,
    headers: { authorization: `Bearer ${contexto.token}` },
    payload: corpo as never,
  });
}

async function internadoAte(): Promise<string | null> {
  const paciente = await prisma.paciente.findUniqueOrThrow({
    where: { id: contexto.pacienteId },
    select: { internadoAte: true },
  });
  return paciente.internadoAte?.toISOString().slice(0, 10) ?? null;
}

describe.skipIf(!COM_BANCO)('internação não apaga alta mais recente', () => {
  beforeAll(async () => {
    const app = Fastify({ logger: false });
    await app.register(autenticacao);
    app.setErrorHandler(tratarErro);
    await app.register(rotasDoPainel);
    await app.ready();

    await limpar();

    const senhaHash = await hash('prova-internacao-sem-uso', 10);

    const usuarioDoPaciente = await prisma.usuario.create({
      data: { cpf: CPF, senhaHash, perfil: 'PACIENTE' },
    });
    const paciente = await prisma.paciente.create({
      data: {
        usuarioId: usuarioDoPaciente.id,
        nome: `${MARCA} Paciente`,
        dataNascimento: new Date('1970-01-01'),
        diagnostico: 'Prova do resumo de internação',
      },
    });

    const usuarioDaEnfermeira = await prisma.usuario.create({
      data: {
        email: EMAIL,
        senhaHash,
        perfil: 'PROFISSIONAL',
        permissoes: { create: [{ permissao: 'ATENDER_PLANTAO' }] },
      },
    });
    await prisma.profissional.create({
      data: { usuarioId: usuarioDaEnfermeira.id, nome: `${MARCA} Enfermeira`, funcao: 'ENFERMEIRO' },
    });

    const sessao = await abrirSessao(usuarioDaEnfermeira.id);

    Object.assign(contexto, { app, token: sessao.token, pacienteId: paciente.id });
  }, 60_000);

  afterAll(async () => {
    await contexto.app?.close();
    await limpar();
  });

  it('a primeira internação define o resumo', async () => {
    const resposta = await registrar({
      motivo: 'Neutropenia febril',
      iniciadaEm: '2026-08-10',
      altaEm: '2026-08-14',
    });

    expect(resposta.statusCode).toBe(201);
    expect(await internadoAte()).toBe('2026-08-14');
  });

  /** O defeito, exatamente como acontecia no plantão. */
  it('registrar um episódio ANTIGO depois não apaga a alta recente', async () => {
    const resposta = await registrar({
      motivo: 'Internação antiga, registrada por contrarreferência',
      iniciadaEm: '2026-03-02',
      altaEm: '2026-03-09',
    });

    expect(resposta.statusCode).toBe(201);
    expect(await internadoAte()).toBe('2026-08-14');
  });

  /** O outro sentido: episódio MAIS novo tem que avançar o resumo. */
  it('registrar um episódio mais recente avança o resumo', async () => {
    const resposta = await registrar({
      motivo: 'Desidratação',
      iniciadaEm: '2026-09-20',
      altaEm: '2026-09-23',
    });

    expect(resposta.statusCode).toBe(201);
    expect(await internadoAte()).toBe('2026-09-23');
  });

  /**
   * A lacuna conhecida, escrita como prova para não ser descoberta de novo por acidente:
   * internação em curso zera o resumo, porque `internadoAte` guarda a ALTA e não existe
   * alta ainda. Quem está internado neste momento deixa de pontuar na estratificação.
   *
   * O teste afirma o comportamento ATUAL, não o desejado. Mudar isso é decisão clínica —
   * quanto pesa estar internado agora — e quando ela existir, é este caso que muda.
   */
  it('internação em curso zera o resumo — lacuna conhecida, não corrigida aqui', async () => {
    const resposta = await registrar({ motivo: 'Em curso', iniciadaEm: '2026-09-26' });

    expect(resposta.statusCode).toBe(201);
    expect(await internadoAte()).toBeNull();
  });

  it('o histórico continua inteiro: quatro episódios gravados', async () => {
    const total = await prisma.internacao.count({ where: { pacienteId: contexto.pacienteId } });
    expect(total).toBe(4);
  });
});
