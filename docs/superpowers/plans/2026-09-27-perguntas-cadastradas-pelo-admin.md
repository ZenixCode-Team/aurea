# Perguntas cadastradas pelo admin — Plano de implementação (Fase A)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o admin cadastra, pelo app AUREA Plantão, perguntas novas dentro dos 5 sintomas do check-in. Elas passam a aparecer na hora para o paciente (iOS e web), são gravadas, aparecem para a enfermagem e podem virar gatilho de alerta por uma regra de limiar, sem precisar de deploy.

**Architecture:** a árvore passa a ter duas camadas. A **base** (as perguntas de hoje) continua em código, em `@aurea/contratos`. As **cadastradas** ficam na tabela `perguntas_cadastradas`. A API monta a árvore efetiva com `montarArvore(base, cadastradas)` a cada requisição. A árvore deixa de ser uma constante importada e passa a ser **parâmetro** de todas as funções puras que a usam (validação do envio, motor, integridade do conjunto). Todos os clientes (paciente iOS/web e Plantão) leem perguntas e rótulos pela API, nunca de cópia local.

**Tech Stack:** Fastify + Zod + Prisma/MySQL, pnpm workspaces, vitest, Next (web), SwiftUI iOS 17+ (@Observable), XcodeGen.

**Spec:** a decisão está registrada na conversa com o dono do produto em 27/09/2026 e fica em `docs/decisoes/ADR-006-perguntas-cadastradas-pelo-admin.md` (Task 1). Resumo verbatim do pedido: *"tudo no sistema tem que poder ser cadastrado pelo admin… o admin pode cadastrar perguntas novas"* / *"não é mudar algo que já foi respondido, é poder cadastrar novas perguntas para os pacientes responderem"*.

**Repos / worktrees (branch `feat/emoji-nas-perguntas` → depois `feat/perguntas-cadastradas`):**
- API/web/pacotes: `/Users/joaolopes/Projetos-Zenix/_worktrees/aurea-emoji`
- Plantão iOS: `/Users/joaolopes/Projetos-Zenix/_worktrees/aurea-ios-emoji`
- Paciente iOS: `/Users/joaolopes/Projetos-Zenix/_worktrees/aurea-ios-paciente-emoji`

**Fora de escopo (Fase B, outro plano):** criar **sintoma** novo, o que exige trocar `enum Sintoma` por tabela em limiares, orientações, respostas, intervenções, mural e fila. Também ficam fora: editar ou excluir perguntas base e uma tela web de cadastro de perguntas.

## Global Constraints

- Nomes de variáveis, funções e tipos em **português**, no idioma e com a densidade de comentários do código ao redor (comentário explica o PORQUÊ).
- **Lei 1:** o paciente nunca vê cor de risco, nome de regra **nem nome de campo**. O `campo` de pergunta cadastrada (`cad_…`) nunca aparece em tela; opção de lista nunca aparece pelo `valor`, sempre pelo `rotulo`.
- Pergunta com resposta gravada **não tem o texto editado**, só pode ser desativada. Pergunta base não é editável nem desativável.
- Pergunta cadastrada é **opcional** na validação (`obrigatoria: false`). Rascunho de check-in iniciado antes da pergunta existir não pode ser recusado.
- Pergunta cadastrada só gera alerta por `RegraDeLimiar`, que passa pelo fluxo existente de rascunho → comparar → publicar.
- Sem dependências novas em nenhum repo.
- Proibido `prisma migrate reset` ou qualquer comando que apague dados no banco local (é compartilhado).
- Proibido commitar direto na `main`. Git de escrita (commit/push) **só com autorização do João**. Os passos "Commit" abaixo significam *preparar a mensagem e pedir OK*.
- Commits em PT-BR, conventional, **sem** linha `Co-Authored-By`.

## Review Focus

1. **App do paciente com árvore velha em cache ou rascunho.** Envio sem a pergunta nova é aceito, e a classificação não fica "incompleta" por causa dela. Teste na Task 3 e na Task 4.
2. **Pergunta de lista cadastrada.** O paciente vê o rótulo ("Barriga inchada"), nunca `op_x7k2`. O servidor aceita `valorTexto` = `valor` da opção. Testes na Task 2 (rótulos na árvore), na Task 9 (web) e na Task 10 (decode iOS).
3. **Desativar pergunta que uma regra do conjunto publicado usa.** A API recusa com 409 e diz qual conjunto usa a pergunta. Teste na Task 7.
4. **Pergunta cadastrada dependente de outra pergunta de sim ou não** (inclusive de outra cadastrada). Ela só aparece e só é validada quando a condição é satisfeita. Testes na Task 3 e na Task 4.
5. **Enfermagem vendo resposta de pergunta cadastrada** no prontuário e na regra disparada. Aparece o texto da pergunta, nunca `cad_…`. Testes na Task 8 e na Task 11 (rótulo no Plantão).

---

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `docs/decisoes/ADR-006-perguntas-cadastradas-pelo-admin.md` (novo) | Emenda ao ADR-003: base em código, extensões como dado |
| `packages/contratos/src/sintomas.ts` | Tipos da árvore (`rotulosDasOpcoes`, `obrigatoria`, `origem`), `ArvoreDeTriagem`, base com rótulos, `buscarRamo/buscarCampo(…, arvore)` |
| `packages/contratos/src/perguntas-cadastradas.ts` (novo) | `PerguntaCadastrada`, `montarArvore`, `validarNovaPergunta`, `gerarCampoCadastrado` |
| `packages/contratos/src/triagem.ts` | `validarContraArvore(envio, arvore)` respeitando `obrigatoria` |
| `packages/triagem/src/motor.ts` | `classificar(…, arvore)`, `conferirIntegridadeDoConjunto(conjunto, arvore)` |
| `apps/api/prisma/schema.prisma` + migration | `PerguntaCadastrada`, `enum TipoDeCampo` |
| `apps/api/src/servicos/arvore.ts` (novo) | `carregarArvore({ incluirInativas })`: lê o banco e monta |
| `apps/api/src/rotas/triagem.ts`, `servicos/triagem.ts`, `servicos/conjunto-de-limiares.ts`, `rotas/admin.ts` | Passam a usar a árvore carregada |
| `apps/api/src/rotas/perguntas.ts` (novo) | `GET/POST/PATCH /admin/perguntas` |
| `apps/api/src/rotas/painel.ts` | Resposta e regra disparada levam `pergunta` resolvida no servidor |
| `apps/web/src/sistema/fonte.ts`, `app/app/checkin/*`, `app/admin/limiares/*` | Árvore via API e rótulo de opção via `rotulosDasOpcoes` |
| Plantão `Funcoes/Admin/Limiares/NomesDoAlgoritmo.swift` | Campos para regra vêm de `GET /admin/perguntas` |
| Plantão `Dados/Modelos/Clinico.swift` | Rótulo de campo desconhecido vem do servidor |
| Plantão `Funcoes/Admin/Perguntas/*` | Detalhe do sintoma + formulário "Nova pergunta" |
| Paciente `Dados/Modelos/Triagem.swift`, `Dados/Rotulos.swift`, `Funcoes/Checkin/*` | `rotulosDasOpcoes` e `obrigatoria` |

---

### Task 1: ADR-006

**Files:**
- Create: `docs/decisoes/ADR-006-perguntas-cadastradas-pelo-admin.md`
- Modify: `docs/decisoes/README.md` (acrescentar a linha no índice, no formato das outras)

**Interfaces:** nenhuma.

- [ ] **Step 1: Escrever o ADR**

```markdown
# ADR-006 — Perguntas do check-in cadastradas pelo admin

**Estado:** aceito · 27/09/2026 · emenda o ADR-003 ("árvore é código, limiar é dado")

## Contexto
O ADR-003 fixou a árvore de perguntas em código para não construir um montador de
formulário genérico. O dono do produto decidiu que toda adição de conteúdo ao sistema
precisa ser feita pelo admin, sem depender de desenvolvedor, incluindo perguntas novas
para o paciente responder.

## Decisão
1. A árvore tem duas camadas: a **base** (em `@aurea/contratos`, imutável pelo admin) e as
   **cadastradas** (tabela `perguntas_cadastradas`). A árvore efetiva é `montarArvore(base, cadastradas)`.
2. Pergunta cadastrada **só acrescenta**: entra num dos sintomas existentes, é opcional na
   validação e não muda o sentido de nenhuma resposta já dada. Texto só é editável enquanto
   não houver resposta; depois disso, só desativa.
3. Pergunta cadastrada **só vira alerta por regra de limiar**, pelo mesmo fluxo versionado e
   com assinatura clínica do ADR-001. Cadastrar pergunta não muda classificação sozinho.
4. Tipos suportados são os da base (`BOOLEANO`, `NUMERICO`, `INTEIRO`, `OPCAO`). Não há campo sem tipo.
5. Toda função que usava `ARVORE_DE_TRIAGEM` recebe a árvore por parâmetro. Nenhum cliente
   guarda cópia local de pergunta ou rótulo; tudo vem de `GET /triagem/arvore` ou `GET /admin/perguntas`.

## Fora desta decisão
Sintoma novo (Fase B): exige trocar `enum Sintoma` por tabela, com migração de limiares,
orientações, respostas, intervenções, mural e fila de prioridades.

## Consequências
- O motor continua puro, só com um parâmetro a mais.
- O efeito do antitérmico (`motor.ts`, FEBRE/usouAntitermico) continua exclusivo da base.
```

- [ ] **Step 2: Commit** — `docs(adr): ADR-006, perguntas do check-in cadastradas pelo admin`

---

### Task 2: Contratos — árvore como parâmetro, rótulos de opção e `montarArvore`

**Files:**
- Modify: `packages/contratos/src/sintomas.ts`
- Create: `packages/contratos/src/perguntas-cadastradas.ts`
- Modify: `packages/contratos/src/index.ts` (exportar o módulo novo)
- Test: `packages/contratos/src/perguntas-cadastradas.test.ts`

**Interfaces:**
- Produces:
  - `type ArvoreDeTriagem = readonly RamoDeSintoma[]`
  - `DefinicaoDeCampo` ganha `readonly rotulosDasOpcoes?: Readonly<Record<string, string>>`, `readonly obrigatoria?: boolean` (ausente = `true`) e `readonly origem?: 'BASE' | 'CADASTRADA'` (ausente = `'BASE'`)
  - `ARVORE_DE_TRIAGEM` (base) passa a trazer `rotulosDasOpcoes` em `localizacao` e `esforco`
  - `buscarRamo(sintoma: Sintoma, arvore: ArvoreDeTriagem = ARVORE_DE_TRIAGEM): RamoDeSintoma`
  - `buscarCampo(sintoma: Sintoma, campo: string, arvore: ArvoreDeTriagem = ARVORE_DE_TRIAGEM): DefinicaoDeCampo | undefined`
  - `interface OpcaoCadastrada { readonly valor: string; readonly rotulo: string }`
  - `interface PerguntaCadastrada { readonly campo: string; readonly sintoma: Sintoma; readonly pergunta: string; readonly tipo: TipoDeCampo; readonly ajuda?: string | null; readonly unidade?: string | null; readonly minimo?: number | null; readonly maximo?: number | null; readonly casasDecimais?: number | null; readonly opcoes?: readonly OpcaoCadastrada[] | null; readonly dependeDe?: { readonly campo: string; readonly valor: boolean } | null; readonly ordem: number; readonly ativa: boolean }`
  - `montarArvore(base: ArvoreDeTriagem, cadastradas: readonly PerguntaCadastrada[], opcoes?: { incluirInativas?: boolean }): ArvoreDeTriagem`
  - `gerarCampoCadastrado(aleatorio?: () => string): string`, que devolve `cad_` + 10 caracteres `[a-z0-9]`
  - `gerarValorDeOpcao(aleatorio?: () => string): string`, que devolve `op_` + 8 caracteres

> Por que default `= ARVORE_DE_TRIAGEM` só em `buscarRamo/buscarCampo`: o web usa esses nomes em telas de leitura da base. **Nas funções de validação e de motor (Tasks 3 e 4) o parâmetro é obrigatório**, porque esquecer ali seria recusar pergunta cadastrada em produção.

- [ ] **Step 1: Teste que falha**

```ts
// packages/contratos/src/perguntas-cadastradas.test.ts
import { describe, expect, it } from 'vitest';
import { ARVORE_DE_TRIAGEM, buscarCampo, buscarRamo } from './sintomas.js';
import { gerarCampoCadastrado, montarArvore, type PerguntaCadastrada } from './perguntas-cadastradas.js';

const inchaco: PerguntaCadastrada = {
  campo: 'cad_abc1234567',
  sintoma: 'DOR',
  pergunta: 'A barriga está inchada?',
  tipo: 'OPCAO',
  opcoes: [
    { valor: 'op_aaaaaaaa', rotulo: 'Um pouco' },
    { valor: 'op_bbbbbbbb', rotulo: 'Muito' },
  ],
  dependeDe: { campo: 'apresentouDor', valor: true },
  ordem: 10,
  ativa: true,
};

describe('montarArvore', () => {
  it('acrescenta a cadastrada ao fim dos detalhes do sintoma, sem tocar a base', () => {
    const arvore = montarArvore(ARVORE_DE_TRIAGEM, [inchaco]);
    const dor = buscarRamo('DOR', arvore);
    expect(dor.detalhes.at(-1)?.campo).toBe('cad_abc1234567');
    expect(buscarRamo('DOR').detalhes).toHaveLength(2); // base intacta
  });

  it('marca origem, torna opcional e converte opções em valores + rótulos', () => {
    const def = buscarCampo('DOR', 'cad_abc1234567', montarArvore(ARVORE_DE_TRIAGEM, [inchaco]));
    expect(def).toMatchObject({
      origem: 'CADASTRADA',
      obrigatoria: false,
      opcoes: ['op_aaaaaaaa', 'op_bbbbbbbb'],
      rotulosDasOpcoes: { op_aaaaaaaa: 'Um pouco', op_bbbbbbbb: 'Muito' },
    });
  });

  it('ordena cadastradas por ordem e omite inativas, salvo se pedido', () => {
    const b = { ...inchaco, campo: 'cad_b', ordem: 1 };
    const inativa = { ...inchaco, campo: 'cad_c', ordem: 0, ativa: false };
    const campos = (a: ReturnType<typeof montarArvore>) =>
      buscarRamo('DOR', a).detalhes.map((d) => d.campo);
    expect(campos(montarArvore(ARVORE_DE_TRIAGEM, [inchaco, b, inativa]))).toEqual([
      'localizacao', 'intensidade', 'cad_b', 'cad_abc1234567',
    ]);
    expect(campos(montarArvore(ARVORE_DE_TRIAGEM, [inativa], { incluirInativas: true }))).toContain('cad_c');
  });

  it('a base traz rótulo de toda opção fechada', () => {
    const local = buscarCampo('DOR', 'localizacao');
    expect(local?.rotulosDasOpcoes?.ABDOMINAL).toBe('Barriga');
    for (const opcao of local?.opcoes ?? []) expect(local?.rotulosDasOpcoes?.[opcao]).toBeTruthy();
  });
});

describe('gerarCampoCadastrado', () => {
  it('gera chave estável e distinguível da base', () => {
    expect(gerarCampoCadastrado()).toMatch(/^cad_[a-z0-9]{10}$/);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm --filter @aurea/contratos test -- perguntas-cadastradas`
Expected: FAIL, `Cannot find module './perguntas-cadastradas.js'`

- [ ] **Step 3: Implementar em `sintomas.ts`**

Acrescentar os três campos opcionais em `DefinicaoDeCampo` com o comentário do porquê (os rótulos viajam com a árvore para nenhum cliente depender de um mapa local, que é como `ABDOMINAL` vazou cru). Exportar `export type ArvoreDeTriagem = readonly RamoDeSintoma[];`. Em `ARVORE_DE_TRIAGEM`, nos campos `localizacao` e `esforco`, acrescentar `rotulosDasOpcoes: ROTULO_DO_LOCAL_DE_DOR` e `rotulosDasOpcoes: ROTULO_DO_ESFORCO` (a declaração dos mapas precisa ficar acima da árvore, como já está). Trocar as assinaturas:

```ts
export function buscarRamo(sintoma: Sintoma, arvore: ArvoreDeTriagem = ARVORE_DE_TRIAGEM): RamoDeSintoma {
  const ramo = arvore.find((candidato) => candidato.sintoma === sintoma);
  if (!ramo) {
    throw new Error(`Sintoma sem ramo na árvore de triagem: ${sintoma}`);
  }
  return ramo;
}

export function buscarCampo(
  sintoma: Sintoma,
  campo: string,
  arvore: ArvoreDeTriagem = ARVORE_DE_TRIAGEM,
): DefinicaoDeCampo | undefined {
  return camposDoRamo(buscarRamo(sintoma, arvore)).find((definicao) => definicao.campo === campo);
}
```

Atualizar o comentário de topo do arquivo: a fronteira agora é "a base é código; o admin só acrescenta (ADR-006)".

- [ ] **Step 4: Implementar `perguntas-cadastradas.ts`**

```ts
import type { ArvoreDeTriagem, DefinicaoDeCampo, Sintoma, TipoDeCampo } from './sintomas.js';

/**
 * Pergunta que o admin acrescentou a um sintoma (ADR-006).
 *
 * Só acrescenta: entra no fim dos detalhes do sintoma, é opcional na validação e
 * nunca muda o sentido de uma resposta já dada.
 */
export interface OpcaoCadastrada {
  /** Gravado em RespostaDeSintoma.valorTexto. Nunca vai à tela: a tela usa `rotulo`. */
  readonly valor: string;
  readonly rotulo: string;
}

export interface PerguntaCadastrada {
  readonly campo: string;
  readonly sintoma: Sintoma;
  readonly pergunta: string;
  readonly tipo: TipoDeCampo;
  readonly ajuda?: string | null;
  readonly unidade?: string | null;
  readonly minimo?: number | null;
  readonly maximo?: number | null;
  readonly casasDecimais?: number | null;
  readonly opcoes?: readonly OpcaoCadastrada[] | null;
  readonly dependeDe?: { readonly campo: string; readonly valor: boolean } | null;
  readonly ordem: number;
  readonly ativa: boolean;
}

const ALFABETO = 'abcdefghijklmnopqrstuvwxyz0123456789';

function sortear(tamanho: number, aleatorio: () => number = Math.random): string {
  let saida = '';
  for (let i = 0; i < tamanho; i += 1) saida += ALFABETO[Math.floor(aleatorio() * ALFABETO.length)];
  return saida;
}

/** `cad_` separa, no banco e nos logs, o que o admin criou do que é base. */
export function gerarCampoCadastrado(aleatorio?: () => number): string {
  return `cad_${sortear(10, aleatorio)}`;
}

export function gerarValorDeOpcao(aleatorio?: () => number): string {
  return `op_${sortear(8, aleatorio)}`;
}

function paraDefinicao(p: PerguntaCadastrada): DefinicaoDeCampo {
  const opcoes = p.opcoes ?? undefined;
  return {
    campo: p.campo,
    pergunta: p.pergunta,
    tipo: p.tipo,
    origem: 'CADASTRADA',
    // Opcional porque um check-in aberto antes da pergunta existir não pode ser recusado.
    obrigatoria: false,
    ...(p.dependeDe ? { dependeDe: p.dependeDe } : {}),
    ...(p.minimo != null ? { minimo: p.minimo } : {}),
    ...(p.maximo != null ? { maximo: p.maximo } : {}),
    ...(p.casasDecimais != null ? { casasDecimais: p.casasDecimais } : {}),
    ...(p.unidade ? { unidade: p.unidade } : {}),
    ...(p.ajuda ? { ajuda: p.ajuda } : {}),
    ...(opcoes
      ? {
          opcoes: opcoes.map((o) => o.valor),
          rotulosDasOpcoes: Object.fromEntries(opcoes.map((o) => [o.valor, o.rotulo])),
        }
      : {}),
  };
}

export function montarArvore(
  base: ArvoreDeTriagem,
  cadastradas: readonly PerguntaCadastrada[],
  opcoes: { incluirInativas?: boolean } = {},
): ArvoreDeTriagem {
  const visiveis = cadastradas
    .filter((p) => opcoes.incluirInativas || p.ativa)
    .slice()
    .sort((a, b) => a.ordem - b.ordem);

  return base.map((ramo) => {
    const extras = visiveis.filter((p) => p.sintoma === ramo.sintoma).map(paraDefinicao);
    return extras.length ? { ...ramo, detalhes: [...ramo.detalhes, ...extras] } : ramo;
  });
}
```

Em `index.ts`: `export * from './perguntas-cadastradas.js';`

- [ ] **Step 5: Rodar e ver passar**

Run: `pnpm --filter @aurea/contratos test && pnpm --filter @aurea/contratos typecheck`
Expected: PASS; os testes antigos de `rotulos-de-opcao.test.ts` continuam verdes.

- [ ] **Step 6: Commit** — `feat(contratos): árvore como parâmetro e perguntas cadastradas acrescentadas à base`

---

### Task 3: Contratos — validação do envio e da pergunta nova

**Files:**
- Modify: `packages/contratos/src/triagem.ts:55-170`
- Modify: `packages/contratos/src/perguntas-cadastradas.ts` (acrescentar `validarNovaPergunta`)
- Test: `packages/contratos/src/perguntas-cadastradas.test.ts`, `packages/contratos/src/triagem.test.ts` (criar se não existir)

**Interfaces:**
- Consumes: `ArvoreDeTriagem`, `montarArvore`, `PerguntaCadastrada` (Task 2)
- Produces:
  - `validarContraArvore(envio: EnvioDeTriagem, arvore: ArvoreDeTriagem): ProblemaDeValidacao[]` (**parâmetro obrigatório**)
  - `interface NovaPergunta { sintoma: Sintoma; pergunta: string; tipo: TipoDeCampo; ajuda?: string | null; unidade?: string | null; minimo?: number | null; maximo?: number | null; casasDecimais?: number | null; opcoes?: readonly string[] | null /* rótulos */; dependeDe?: { campo: string; valor: boolean } | null }`
  - `validarNovaPergunta(nova: NovaPergunta, arvore: ArvoreDeTriagem): string[]` (mensagens PT-BR para o admin; vazio = ok)

- [ ] **Step 1: Testes que falham**

```ts
// em packages/contratos/src/triagem.test.ts
import { describe, expect, it } from 'vitest';
import { ARVORE_DE_TRIAGEM } from './sintomas.js';
import { montarArvore } from './perguntas-cadastradas.js';
import { validarContraArvore } from './triagem.js';

const arvore = montarArvore(ARVORE_DE_TRIAGEM, [
  { campo: 'cad_formiga01', sintoma: 'DOR', pergunta: 'Sente formigamento nas mãos?', tipo: 'BOOLEANO', dependeDe: { campo: 'apresentouDor', valor: true }, ordem: 0, ativa: true },
  { campo: 'cad_formiga02', sintoma: 'DOR', pergunta: 'Quanto, de 0 a 10?', tipo: 'INTEIRO', minimo: 0, maximo: 10, dependeDe: { campo: 'cad_formiga01', valor: true }, ordem: 1, ativa: true },
]);

const dorBase = [
  { campo: 'apresentouDor', valorBooleano: true },
  { campo: 'localizacao', valorTexto: 'CABECA' },
  { campo: 'intensidade', valorNumerico: 5 },
];

describe('validarContraArvore com perguntas cadastradas', () => {
  it('aceita envio sem a cadastrada (app com árvore antiga)', () => {
    expect(validarContraArvore({ sintomas: [{ sintoma: 'DOR', respostas: dorBase }] } as never, arvore)).toEqual([]);
  });

  it('aceita a cadastrada respondida e confere faixa', () => {
    const envio = { sintomas: [{ sintoma: 'DOR', respostas: [...dorBase,
      { campo: 'cad_formiga01', valorBooleano: true }, { campo: 'cad_formiga02', valorNumerico: 11 }] }] };
    expect(validarContraArvore(envio as never, arvore)).toEqual([
      expect.objectContaining({ campo: 'cad_formiga02', problema: 'acima do máximo 10' }),
    ]);
  });

  it('recusa cadastrada dependente respondida sem a condição', () => {
    const envio = { sintomas: [{ sintoma: 'DOR', respostas: [...dorBase,
      { campo: 'cad_formiga01', valorBooleano: false }, { campo: 'cad_formiga02', valorNumerico: 3 }] }] };
    expect(validarContraArvore(envio as never, arvore)[0]?.campo).toBe('cad_formiga02');
  });

  it('continua exigindo as perguntas base', () => {
    const envio = { sintomas: [{ sintoma: 'DOR', respostas: [{ campo: 'apresentouDor', valorBooleano: true }] }] };
    expect(validarContraArvore(envio as never, arvore).map((p) => p.campo)).toEqual(['localizacao', 'intensidade']);
  });
});
```

```ts
// em perguntas-cadastradas.test.ts
import { validarNovaPergunta } from './perguntas-cadastradas.js';

describe('validarNovaPergunta', () => {
  const ok = { sintoma: 'FEBRE', pergunta: 'Você sentiu calafrios?', tipo: 'BOOLEANO' } as const;
  it('aceita pergunta simples', () => expect(validarNovaPergunta(ok, ARVORE_DE_TRIAGEM)).toEqual([]));
  it('recusa pergunta curta demais', () =>
    expect(validarNovaPergunta({ ...ok, pergunta: 'Oi?' }, ARVORE_DE_TRIAGEM)).toContain('Escreva a pergunta com pelo menos 8 letras.'));
  it('lista exige de 2 a 12 opções distintas', () => {
    expect(validarNovaPergunta({ ...ok, tipo: 'OPCAO', opcoes: ['Sim'] }, ARVORE_DE_TRIAGEM)).toContain('Uma lista precisa de 2 a 12 opções.');
    expect(validarNovaPergunta({ ...ok, tipo: 'OPCAO', opcoes: ['A', 'a '] }, ARVORE_DE_TRIAGEM)).toContain('Há opções repetidas.');
  });
  it('número exige mínimo menor que máximo', () =>
    expect(validarNovaPergunta({ ...ok, tipo: 'NUMERICO', minimo: 5, maximo: 5 }, ARVORE_DE_TRIAGEM)).toContain('O mínimo precisa ser menor que o máximo.'));
  it('dependência só de pergunta de sim ou não do mesmo sintoma', () => {
    expect(validarNovaPergunta({ ...ok, dependeDe: { campo: 'temperaturaMaxima', valor: true } }, ARVORE_DE_TRIAGEM))
      .toContain('Só dá para condicionar a uma pergunta de sim ou não deste sintoma.');
    expect(validarNovaPergunta({ ...ok, dependeDe: { campo: 'apresentouDor', valor: true } }, ARVORE_DE_TRIAGEM))
      .toContain('Só dá para condicionar a uma pergunta de sim ou não deste sintoma.');
  });
  it('pergunta que não depende de nada ainda assim só aparece com a porta aberta', () => {
    // documenta a regra: sem dependeDe explícito, a API grava dependeDe = porta/true (Task 7)
    expect(validarNovaPergunta(ok, ARVORE_DE_TRIAGEM)).toEqual([]);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm --filter @aurea/contratos test`
Expected: FAIL (assinatura sem `arvore`; `validarNovaPergunta` inexistente)

- [ ] **Step 3: Implementar**

Em `triagem.ts`: `validarContraArvore(envio, arvore)` passa `arvore` para `buscarRamo`/`buscarCampo`, e no laço de campos troca o bloco "obrigatório e não respondido" por:

```ts
      if (!resposta) {
        // Pergunta cadastrada é opcional (ADR-006): o app pode estar com a árvore de antes dela.
        if (definicao.obrigatoria === false) continue;
        problemas.push({
          sintoma: respostaDoSintoma.sintoma,
          campo: definicao.campo,
          problema: 'obrigatório neste ramo e não respondido',
        });
        continue;
      }
```

Em `conferirTipoEFaixa`, trocar o tipo do parâmetro `definicao` para `DefinicaoDeCampo` (import de `./sintomas.js`).

Em `perguntas-cadastradas.ts`:

```ts
export interface NovaPergunta {
  readonly sintoma: Sintoma;
  readonly pergunta: string;
  readonly tipo: TipoDeCampo;
  readonly ajuda?: string | null;
  readonly unidade?: string | null;
  readonly minimo?: number | null;
  readonly maximo?: number | null;
  readonly casasDecimais?: number | null;
  /** Rótulos, na ordem em que o paciente verá. Os valores são gerados pela API. */
  readonly opcoes?: readonly string[] | null;
  readonly dependeDe?: { readonly campo: string; readonly valor: boolean } | null;
}

/** Mensagens escritas para o admin, não para o desenvolvedor. Vazio = pode gravar. */
export function validarNovaPergunta(nova: NovaPergunta, arvore: ArvoreDeTriagem): string[] {
  const erros: string[] = [];
  const texto = nova.pergunta.trim();
  if (texto.length < 8) erros.push('Escreva a pergunta com pelo menos 8 letras.');
  if (texto.length > 200) erros.push('A pergunta pode ter no máximo 200 letras.');
  if ((nova.ajuda ?? '').trim().length > 240) erros.push('O texto de ajuda pode ter no máximo 240 letras.');

  if (nova.tipo === 'OPCAO') {
    const rotulos = (nova.opcoes ?? []).map((o) => o.trim()).filter(Boolean);
    if (rotulos.length < 2 || rotulos.length > 12) erros.push('Uma lista precisa de 2 a 12 opções.');
    if (new Set(rotulos.map((r) => r.toLocaleLowerCase('pt-BR'))).size !== rotulos.length) erros.push('Há opções repetidas.');
    if (rotulos.some((r) => r.length > 60)) erros.push('Cada opção pode ter no máximo 60 letras.');
  }

  if (nova.tipo === 'NUMERICO' || nova.tipo === 'INTEIRO') {
    if (nova.minimo == null || nova.maximo == null) erros.push('Informe o menor e o maior valor aceitos.');
    else if (nova.minimo >= nova.maximo) erros.push('O mínimo precisa ser menor que o máximo.');
    if (nova.minimo != null && (nova.minimo < -9999 || nova.maximo! > 9999)) erros.push('Use valores entre -9999 e 9999.');
  }

  if (nova.dependeDe) {
    const ramo = arvore.find((r) => r.sintoma === nova.sintoma);
    const alvo = ramo ? [ramo.porta, ...ramo.detalhes].find((d) => d.campo === nova.dependeDe!.campo) : undefined;
    // A porta já é a condição implícita de todo detalhe; condicionar a ela de novo não diz nada.
    if (!alvo || alvo.tipo !== 'BOOLEANO' || alvo.campo === ramo!.porta.campo) {
      erros.push('Só dá para condicionar a uma pergunta de sim ou não deste sintoma.');
    }
  }
  return erros;
}
```

(A API grava `dependeDe = { campo: porta, valor: true }` quando o admin não escolhe condição; ver Task 7. Detalhe sem condição seria perguntado a quem respondeu "não" na porta.)

- [ ] **Step 4: Rodar e ver passar**

Run: `pnpm --filter @aurea/contratos test && pnpm --filter @aurea/contratos typecheck`
Expected: PASS

- [ ] **Step 5: Commit** — `feat(contratos): validação aceita perguntas cadastradas como opcionais`

---

### Task 4: Motor — árvore como parâmetro

**Files:**
- Modify: `packages/triagem/src/motor.ts` (`classificar` :52, `ramoCompleto` :165, `conferirIntegridadeDoConjunto` :320)
- Test: `packages/triagem/src/motor.test.ts`

**Interfaces:**
- Consumes: `ArvoreDeTriagem`, `montarArvore`
- Produces:
  - `classificar(respostas, conjunto, contexto, arvore: ArvoreDeTriagem): SaidaDaClassificacao` (4º parâmetro **obrigatório**)
  - `conferirIntegridadeDoConjunto(conjunto: ConjuntoDeLimiares, arvore: ArvoreDeTriagem): string[]`

- [ ] **Step 1: Testes que falham** (acrescentar ao `motor.test.ts`, reaproveitando os construtores de conjunto e contexto que o arquivo já tem; ler o topo do arquivo para usar os mesmos helpers)

```ts
describe('perguntas cadastradas no motor', () => {
  const arvore = montarArvore(ARVORE_DE_TRIAGEM, [
    { campo: 'cad_calafrio1', sintoma: 'FEBRE', pergunta: 'Teve calafrios com tremedeira?', tipo: 'BOOLEANO',
      dependeDe: { campo: 'apresentouFebre', valor: true }, ordem: 0, ativa: true },
  ]);
  const febreSemCadastrada = [
    { sintoma: 'FEBRE', campo: 'apresentouFebre', valorBooleano: true },
    { sintoma: 'FEBRE', campo: 'temperaturaMaxima', valorNumerico: 37.2 },
    { sintoma: 'FEBRE', campo: 'usouAntitermico', valorBooleano: false },
  ] as const;

  it('ramo sem a cadastrada respondida continua completo', () => {
    const saida = classificar(febreSemCadastrada, conjuntoCom([]), contextoPadrao, arvore);
    expect(saida.situacao).not.toBe('NAO_CLASSIFICADA');
  });

  it('regra sobre a cadastrada dispara', () => {
    const regra = regraDe({ sintoma: 'FEBRE', campo: 'cad_calafrio1', operador: 'E_VERDADEIRO', classificacao: 'AMARELO' });
    const saida = classificar([...febreSemCadastrada, { sintoma: 'FEBRE', campo: 'cad_calafrio1', valorBooleano: true }],
      conjuntoCom([regra]), contextoPadrao, arvore);
    expect(JSON.stringify(saida)).toContain('cad_calafrio1');
  });

  it('integridade aceita regra sobre cadastrada e recusa sobre campo que sumiu', () => {
    const regra = regraDe({ sintoma: 'FEBRE', campo: 'cad_calafrio1', operador: 'E_VERDADEIRO', classificacao: 'AMARELO' });
    expect(conferirIntegridadeDoConjunto(conjuntoCom([regra]), arvore)).toEqual([]);
    expect(conferirIntegridadeDoConjunto(conjuntoCom([regra]), ARVORE_DE_TRIAGEM)).toHaveLength(1);
  });
});
```

Se `conjuntoCom`/`regraDe`/`contextoPadrao` não existirem com esses nomes, criar no topo do bloco com o formato de `ConjuntoDeLimiares`/`RegraDeLimiar` que os testes existentes usam, sem inventar campos.

- [ ] **Step 2: Rodar e ver falhar** — `pnpm --filter @aurea/triagem test` → FAIL (aridade)

- [ ] **Step 3: Implementar**
  - `classificar(respostas, conjunto, contexto, arvore)` passa `arvore` para `ramoCompleto(sintoma, indice, arvore)`.
  - `ramoCompleto` usa `buscarRamo(sintoma, arvore)` e, no laço, acrescenta `if (definicao.obrigatoria === false) continue;` antes de conferir a ausência.
  - `conferirIntegridadeDoConjunto(conjunto, arvore)` usa `buscarCampo(regra.sintoma, regra.campo, arvore)`.
  - Atualizar os testes existentes para passar `ARVORE_DE_TRIAGEM` como 4º/2º argumento.

- [ ] **Step 4: Rodar e ver passar** — `pnpm --filter @aurea/triagem test && pnpm --filter @aurea/triagem typecheck` → PASS

- [ ] **Step 5: Commit** — `feat(triagem): motor recebe a árvore e respeita pergunta opcional`

---

### Task 5: Banco — tabela `perguntas_cadastradas`

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (depois de `RespostaDeSintoma`)
- Create: `apps/api/prisma/migrations/20260927140000_perguntas_cadastradas/migration.sql`

**Interfaces:**
- Produces: model Prisma `PerguntaCadastrada`, enum `TipoDeCampo`

- [ ] **Step 1: Schema**

```prisma
enum TipoDeCampo {
  BOOLEANO
  NUMERICO
  INTEIRO
  OPCAO
}

/// Pergunta que o admin acrescentou a um sintoma (ADR-006). Só acrescenta: nunca
/// substitui pergunta base e nunca muda o sentido de resposta já dada.
model PerguntaCadastrada {
  id             String      @id @default(uuid())
  /// Chave gravada em RespostaDeSintoma.campo. Gerada pela API (`cad_…`), imutável.
  campo          String      @unique @db.VarChar(64)
  sintoma        Sintoma
  pergunta       String      @db.VarChar(200)
  tipo           TipoDeCampo
  ajuda          String?     @db.VarChar(240)
  unidade        String?     @db.VarChar(16)
  minimo         Decimal?    @db.Decimal(8, 2)
  maximo         Decimal?    @db.Decimal(8, 2)
  casasDecimais  Int?
  /// [{ valor: "op_…", rotulo: "Muito" }] — o valor é o que se grava; o rótulo, o que se lê.
  opcoes         Json?
  dependeDeCampo String?     @db.VarChar(64)
  dependeDeValor Boolean?
  ordem          Int
  ativa          Boolean     @default(true)
  criadaEm       DateTime    @default(now())
  criadaPorId    String
  atualizadaEm   DateTime    @updatedAt

  @@index([sintoma, ativa, ordem])
  @@map("perguntas_cadastradas")
}
```

- [ ] **Step 2: Migration SQL à mão.** Rodar `pnpm --filter @aurea/api exec prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` só para **ler** o SQL proposto e copiar apenas o `CREATE TABLE perguntas_cadastradas` (utf8mb4, no estilo das migrations vizinhas) para `migration.sql`. Não copiar nada além dessa tabela: se o diff trouxer outras diferenças, é drift do banco local e **não é deste plano**.

- [ ] **Step 3: Aplicar e gerar**

Run: `pnpm --filter @aurea/api exec prisma migrate deploy && pnpm --filter @aurea/api exec prisma generate`
Expected: `1 migration applied` (ou `already applied`). Se reclamar de drift: **parar e relatar**, nunca `reset`.

- [ ] **Step 4: Commit** — `feat(api): tabela de perguntas cadastradas pelo admin`

---

### Task 6: API — árvore carregada do banco em todo lugar

**Files:**
- Create: `apps/api/src/servicos/arvore.ts`
- Modify: `apps/api/src/rotas/triagem.ts:33,92`, `apps/api/src/servicos/triagem.ts:80`, `apps/api/src/servicos/conjunto-de-limiares.ts:112`, `apps/api/src/rotas/admin.ts:105,153`
- Test: `apps/api/src/servicos/arvore.test.ts`

**Interfaces:**
- Consumes: `montarArvore`, `PerguntaCadastrada` (contratos); model `PerguntaCadastrada` (Prisma)
- Produces:
  - `carregarArvore(opcoes?: { incluirInativas?: boolean }): Promise<ArvoreDeTriagem>`
  - `linhaParaPergunta(linha: PerguntaCadastradaDoPrisma): PerguntaCadastrada` (exportada para a Task 7)

- [ ] **Step 1: Teste que falha** (unitário, sem banco: testa `linhaParaPergunta`)

```ts
import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { linhaParaPergunta } from './arvore.js';

describe('linhaParaPergunta', () => {
  it('converte Decimal, Json e a dependência achatada', () => {
    const p = linhaParaPergunta({
      id: 'x', campo: 'cad_a', sintoma: 'DOR', pergunta: 'Dói ao engolir?', tipo: 'INTEIRO',
      ajuda: null, unidade: null, minimo: new Prisma.Decimal(0), maximo: new Prisma.Decimal(10), casasDecimais: null,
      opcoes: null, dependeDeCampo: 'apresentouDor', dependeDeValor: true, ordem: 3, ativa: true,
      criadaEm: new Date(), criadaPorId: 'u', atualizadaEm: new Date(),
    });
    expect(p).toMatchObject({ minimo: 0, maximo: 10, dependeDe: { campo: 'apresentouDor', valor: true }, ordem: 3 });
  });
});
```

- [ ] **Step 2:** `pnpm --filter @aurea/api test -- arvore` → FAIL

- [ ] **Step 3: Implementar**

```ts
// apps/api/src/servicos/arvore.ts
import { ARVORE_DE_TRIAGEM, montarArvore, type ArvoreDeTriagem, type OpcaoCadastrada, type PerguntaCadastrada } from '@aurea/contratos';
import type { PerguntaCadastrada as LinhaDePergunta } from '@prisma/client';
import { prisma } from '../prisma.js';

/**
 * A árvore efetiva: base em código + o que o admin cadastrou (ADR-006).
 *
 * Sem cache de propósito: é uma consulta indexada por requisição, e cache aqui é o
 * jeito de o admin salvar uma pergunta e o paciente não vê-la sem ninguém entender por quê.
 */
export async function carregarArvore(opcoes: { incluirInativas?: boolean } = {}): Promise<ArvoreDeTriagem> {
  const linhas = await prisma.perguntaCadastrada.findMany({
    where: opcoes.incluirInativas ? {} : { ativa: true },
    orderBy: { ordem: 'asc' },
  });
  return montarArvore(ARVORE_DE_TRIAGEM, linhas.map(linhaParaPergunta), opcoes);
}

export function linhaParaPergunta(linha: LinhaDePergunta): PerguntaCadastrada {
  return {
    campo: linha.campo,
    sintoma: linha.sintoma,
    pergunta: linha.pergunta,
    tipo: linha.tipo,
    ajuda: linha.ajuda,
    unidade: linha.unidade,
    minimo: linha.minimo === null ? null : Number(linha.minimo),
    maximo: linha.maximo === null ? null : Number(linha.maximo),
    casasDecimais: linha.casasDecimais,
    opcoes: (linha.opcoes as OpcaoCadastrada[] | null) ?? null,
    dependeDe:
      linha.dependeDeCampo && linha.dependeDeValor !== null
        ? { campo: linha.dependeDeCampo, valor: linha.dependeDeValor }
        : null,
    ordem: linha.ordem,
    ativa: linha.ativa,
  };
}
```

Pontos de uso:
- `GET /triagem/arvore`: `const arvore = await carregarArvore();` e mescla do emoji (feito na feature de emoji) sobre `arvore`, e não mais sobre `ARVORE_DE_TRIAGEM`.
- Envio do check-in (`rotas/triagem.ts:92`): `validarContraArvore(analise.data, await carregarArvore({ incluirInativas: true }))`. Com inativas, porque um app aberto antes da desativação ainda pode mandar a resposta, e ela é válida.
- `servicos/triagem.ts:80`: `classificar(respostas, conjunto, {...}, await carregarArvore({ incluirInativas: true }))`.
- `conjunto-de-limiares.ts:112` e `admin.ts:105,153`: `conferirIntegridadeDoConjunto(conjunto, await carregarArvore())`, **só ativas**, para que regra sobre pergunta desativada apareça como problema antes de publicar.

- [ ] **Step 4:** `pnpm --filter @aurea/api typecheck && pnpm --filter @aurea/api test` → PASS

- [ ] **Step 5: Commit** — `feat(api): árvore efetiva carregada do banco na triagem e nos limiares`

---

### Task 7: API — rotas `/admin/perguntas`

**Files:**
- Create: `apps/api/src/rotas/perguntas.ts`
- Modify: `apps/api/src/servidor.ts` (registrar `rotasDePerguntas`, no mesmo padrão das outras)
- Test: `apps/api/src/rotas/perguntas.test.ts` (com banco, `PROVA_DE_BANCO=1`, no padrão de `paciente.test.ts`, com marca `PROVA_PERGUNTAS`)

**Interfaces:**
- Consumes: `carregarArvore`, `linhaParaPergunta` (Task 6); `validarNovaPergunta`, `gerarCampoCadastrado`, `gerarValorDeOpcao` (Tasks 2 e 3); `exigirPermissao`, `registrarAcesso`, `usuarioDa` (`autenticacao/plugin.js`); `requisicaoInvalida`, `naoEncontrado`, `conflito` (`erros.js`)
- Produces (contrato consumido pelo Plantão iOS na Task 11):

```
GET /admin/perguntas                    (EDITAR_ALGORITMO | PUBLICAR_ALGORITMO | GERENCIAR_CADASTROS)
→ { sintomas: [{
      sintoma: "DOR", rotulo: "Dor", emoji: "🤕" | null,
      perguntas: [{
        campo, pergunta, tipo: "BOOLEANO"|"NUMERICO"|"INTEIRO"|"OPCAO",
        origem: "BASE"|"CADASTRADA", porta: boolean, ativa: boolean,
        ajuda?, unidade?, minimo?, maximo?, casasDecimais?,
        opcoes?: [{ valor, rotulo }], dependeDe?: { campo, valor },
        respostas: number,        // quantas RespostaDeSintoma já gravadas
        editavel: boolean,        // CADASTRADA && respostas == 0
        usadaEmRegraPublicada: boolean
      }]
  }] }

POST /admin/perguntas                   (EDITAR_ALGORITMO)
body { sintoma, pergunta, tipo, ajuda?, unidade?, minimo?, maximo?, casasDecimais?, opcoes?: string[], dependeDe?: { campo, valor } }
→ 201 item (mesmo formato de `perguntas[]`) · 400 { mensagem } com a 1ª mensagem de validarNovaPergunta

PATCH /admin/perguntas/:campo           (EDITAR_ALGORITMO)
body { pergunta?, ajuda?, opcoes?: string[], minimo?, maximo?, unidade?, ativa?, ordem? }
→ 200 item
  404 se o campo não é cadastrado (base não se edita)
  409 "Esta pergunta já tem N respostas. Desative e cadastre outra." se mudar texto/opções/faixa com respostas > 0
  409 "A regra do conjunto publicado <versao> usa esta pergunta. Tire a regra antes de desativar." se ativa=false e houver regra no conjunto ativo
```

Regras de gravação:
- Sem `dependeDe`: grava `dependeDeCampo = porta do sintoma`, `dependeDeValor = true`.
- `ordem` nova = `max(ordem do sintoma) + 1`.
- `opcoes` (rótulos) → `[{ valor: gerarValorDeOpcao(), rotulo: rotulo.trim() }]`. Num PATCH sem respostas, as opções são regeradas. Com respostas, recusar (409 acima).
- Todo POST e PATCH chama `registrarAcesso` no mesmo formato dos writes de `admin.ts` (ler um exemplo lá antes).

- [ ] **Step 1: Testes que falham (com banco)**

```ts
const COM_BANCO = process.env.PROVA_DE_BANCO === '1';
describe.skipIf(!COM_BANCO)('rotas /admin/perguntas', () => {
  it('cria pergunta de lista e ela aparece na árvore do paciente com rótulos', async () => {
    const criada = await post('/admin/perguntas', admin, {
      sintoma: 'DOR', pergunta: 'Como está o inchaço da barriga?', tipo: 'OPCAO', opcoes: ['Um pouco', 'Muito'],
    });
    expect(criada.status).toBe(201);
    const arvore = await get('/triagem/arvore', paciente);
    const def = arvore.corpo.sintomas.find((s) => s.sintoma === 'DOR').detalhes.at(-1);
    expect(def.pergunta).toBe('Como está o inchaço da barriga?');
    expect(Object.values(def.rotulosDasOpcoes)).toEqual(['Um pouco', 'Muito']);
    expect(def.dependeDe).toEqual({ campo: 'apresentouDor', valor: true });
  });
  it('recusa editar o texto depois de respondida', async () => { /* cria, envia check-in respondendo, PATCH pergunta → 409 */ });
  it('recusa desativar pergunta usada por regra do conjunto publicado', async () => { /* cria regra no conjunto ativo → PATCH ativa:false → 409 com a versão */ });
  it('recusa quem não tem EDITAR_ALGORITMO', async () => { /* token de enfermagem → 403 */ });
  it('recusa editar pergunta base', async () => { /* PATCH /admin/perguntas/temperaturaMaxima → 404 */ });
});
```

Os testes marcados com comentário devem ser escritos por inteiro, usando os helpers de sessão e envio de check-in que `paciente.test.ts` já tem (copiar o padrão, não importar de lá).

- [ ] **Step 2:** `DATABASE_URL=… PROVA_DE_BANCO=1 pnpm --filter @aurea/api test -- perguntas` → FAIL (404 da rota)

- [ ] **Step 3: Implementar `rotas/perguntas.ts`**, com zod para os bodies e toda regra acima. A contagem de respostas sai de `prisma.respostaDeSintoma.groupBy({ by: ['campo'], _count: true })`. `usadaEmRegraPublicada` sai de `prisma.regraDeLimiar.findMany({ where: { conjunto: { ativo: true } }, select: { campo: true } })`. O rótulo do sintoma vem de `ARVORE_DE_TRIAGEM`, o emoji da tabela da feature de emoji.

- [ ] **Step 4:** testes com banco → PASS; `pnpm --filter @aurea/api typecheck && pnpm --filter @aurea/api lint` → limpo

- [ ] **Step 5: Commit** — `feat(api): admin cadastra, edita e desativa perguntas do check-in`

---

### Task 8: API — enfermagem lê o texto da pergunta, nunca a chave

**Files:**
- Modify: `apps/api/src/rotas/painel.ts` (serialização de respostas ~:458 e de `regrasDisparadas` ~:42/:304)
- Test: `apps/api/src/rotas/painel.test.ts` (criar; com banco)

**Interfaces:**
- Produces: todo objeto de resposta ou regra disparada devolvido pelo painel ganha `pergunta: string` (texto da árvore com inativas; fallback = o próprio `campo`, que só acontece em dado corrompido).

- [ ] **Step 1: Descobrir os pontos exatos.** Rodar `grep -n "respostas\|regrasDisparadas\|campo" apps/api/src/rotas/painel.ts` e listar cada `return`/`map` que expõe `campo` ao cliente.
- [ ] **Step 2: Teste que falha:** cria uma pergunta cadastrada e um check-in que a responde, depois chama a rota do prontuário do paciente e espera `pergunta: '<texto>'` junto de `campo: 'cad_…'`.
- [ ] **Step 3: Implementar:** uma vez por requisição, `const arvore = await carregarArvore({ incluirInativas: true })` e um helper local `textoDoCampo(sintoma, campo) => buscarCampo(sintoma, campo, arvore)?.pergunta ?? campo`, aplicado em cada ponto listado.
- [ ] **Step 4:** testes com banco → PASS
- [ ] **Step 5: Commit** — `feat(painel): resposta e regra disparada levam o texto da pergunta`

---

### Task 9: Web — paciente e limiares leem a árvore da API

**Files:**
- Modify: `apps/web/src/sistema/fonte.ts:198-260,656` (árvore via `/triagem/arvore` quando `usandoApi`; no modo sintético continua `ARVORE_DE_TRIAGEM`)
- Modify: `apps/web/src/app/app/checkin/*` (rótulo de opção: `definicao.rotulosDasOpcoes?.[valor] ?? rotuloLocal(valor)`)
- Modify: `apps/web/src/app/admin/limiares/novo/page.tsx`, `[id]/page.tsx`, `diferenca/page.tsx` (lista de campos a partir da árvore carregada)

- [ ] **Step 1: Teste (vitest do web):** a função de rótulo de opção devolve `rotulosDasOpcoes[valor]` para `op_…` e nunca devolve texto que case `/^(op|cad)_/`.
- [ ] **Step 2:** rodar e ver falhar.
- [ ] **Step 3:** implementar. Onde a tela precisa do texto de um campo, usar `buscarCampo(s, c, arvore)`.
- [ ] **Step 4:** `pnpm --filter @aurea/web typecheck && pnpm --filter @aurea/web test && pnpm conformidade && pnpm craft` → limpo
- [ ] **Step 5: Commit** — `feat(web): check-in e limiares usam a árvore servida pela API`

---

### Task 10: Paciente iOS — rótulos da árvore e pergunta opcional

**Files:**
- Modify: `AureaPaciente/Dados/Modelos/Triagem.swift` (`Pergunta` ganha `rotulosDasOpcoes: [String: String]?` e `obrigatoria: Bool` com default `true`)
- Modify: `AureaPaciente/Dados/Rotulos.swift` (resolver primeiro pelo servidor, depois pelo mapa local)
- Modify: `AureaPaciente/Funcoes/Checkin/CampoDeResposta.swift` e `CheckinStore.swift` (rótulo da opção e "pode avançar" sem resposta quando `!obrigatoria`, com botão "Pular esta")
- Test: `AureaPacienteTests/ContratoTests.swift`

**Interfaces:**
- Consumes: JSON de `/triagem/arvore` (Tasks 2 e 6)
- Produces: `Pergunta.rotulo(daOpcao valor: String) -> String`

- [ ] **Step 1: Teste que falha**

```swift
func testPerguntaCadastradaDeLista() throws {
    let json = #"{"campo":"cad_a","pergunta":"Como está o inchaço?","tipo":"OPCAO","origem":"CADASTRADA","obrigatoria":false,"opcoes":["op_1","op_2"],"rotulosDasOpcoes":{"op_1":"Um pouco","op_2":"Muito"}}"#
    let p = try JSONDecoder().decode(Pergunta.self, from: Data(json.utf8))
    XCTAssertEqual(p.rotulo(daOpcao: "op_2"), "Muito")
    XCTAssertFalse(p.obrigatoria)
}
func testPerguntaBaseSemCamposNovosContinuaObrigatoria() throws {
    let json = #"{"campo":"apresentouFebre","pergunta":"Você teve febre?","tipo":"BOOLEANO"}"#
    XCTAssertTrue(try JSONDecoder().decode(Pergunta.self, from: Data(json.utf8)).obrigatoria)
}
```

- [ ] **Step 2:** rodar os testes e ver falhar
- [ ] **Step 3: Implementar**

```swift
    /// Rótulos que o servidor manda junto das opções (ADR-006). Pergunta cadastrada pelo
    /// admin não tem entrada em `Rotulos`, e cair no mapa local seria mostrar `op_…` cru.
    let rotulosDasOpcoes: [String: String]?
    /// Pergunta cadastrada é opcional: o paciente pode pular.
    let obrigatoria: Bool

    func rotulo(daOpcao valor: String) -> String {
        rotulosDasOpcoes?[valor] ?? Rotulos.opcao(valor)
    }
```

No `init(from:)`: `rotulosDasOpcoes = try c.decodeIfPresent([String: String].self, forKey: .rotulosDasOpcoes)` e `obrigatoria = try c.decodeIfPresent(Bool.self, forKey: .obrigatoria) ?? true`. Acrescentar as duas chaves em `CodingKeys`. `Rotulos.opcao` é o nome atual da função de lookup local; confirmar em `Rotulos.swift` e usar o nome real. Garantir que `scripts/conformidade.sh` e `LeiUmTests` continuam verdes.

- [ ] **Step 4:** `xcodebuild test` (simulador livre, não os UDIDs em uso pelos portais) → PASS; `scripts/conformidade.sh` → OK
- [ ] **Step 5: Commit** — `feat(checkin): perguntas cadastradas com rótulos do servidor e opção de pular`

---

### Task 11: Plantão iOS — campos da regra e rótulos vindos da API

**Files:**
- Modify: `AureaPlantao/Funcoes/Admin/Limiares/NomesDoAlgoritmo.swift:11-96` (a lista estática vira fallback; a fonte passa a ser `GET /admin/perguntas`)
- Modify: `AureaPlantao/Funcoes/Admin/Limiares/NovoConjuntoView.swift` (carregar os campos antes de montar o seletor)
- Modify: `AureaPlantao/Dados/Modelos/Clinico.swift:97-110` (`observado`: caso default usa `regra.pergunta` quando vier)
- Create: `AureaPlantao/Dados/Modelos/PerguntasDoCheckin.swift` (modelos `Decodable` do contrato da Task 7, compartilhados com a Task 12)

**Interfaces:**
- Consumes: `GET /admin/perguntas` (Task 7); `pergunta` em regra disparada (Task 8)
- Produces: `struct SintomaDoCheckin: Decodable, Identifiable`, `struct PerguntaDoCheckin: Decodable, Identifiable` (campos idênticos ao JSON da Task 7) e `func carregarPerguntas(api: ClienteAPI) async throws -> [SintomaDoCheckin]`

- [ ] **Step 1:** teste de decode do JSON da Task 7 (se o target tiver testes; senão, `#Preview` com JSON fixo e build)
- [ ] **Step 2:** implementar os modelos e o carregamento. No `NovoConjuntoView`, os campos de cada sintoma são `perguntas.filter { $0.ativa }` mapeados para o `Campo(codigo:nome:tipo:unidade:)` existente (`nome` = `pergunta`). Pergunta cadastrada mostra o selo "Cadastrada".
- [ ] **Step 3:** build → `BUILD SUCCEEDED`
- [ ] **Step 4: Commit** — `feat(algoritmo): regra pode usar pergunta cadastrada; rótulos vêm do servidor`

---

### Task 12: Plantão iOS — telas de cadastro de pergunta

**Files:**
- Modify: `AureaPlantao/Funcoes/Admin/**/PerguntasDoCheckInView.swift` (tela criada na feature de emoji). A linha do sintoma passa a navegar para o detalhe; o emoji continua editável lá.
- Create: `AureaPlantao/Funcoes/Admin/Perguntas/SintomaDoCheckinView.swift`
- Create: `AureaPlantao/Funcoes/Admin/Perguntas/NovaPerguntaView.swift`
- Create: `AureaPlantao/Funcoes/Admin/Perguntas/PerguntasStore.swift`

**Interfaces:**
- Consumes: `SintomaDoCheckin`, `PerguntaDoCheckin`, `carregarPerguntas` (Task 11); `POST`/`PATCH /admin/perguntas` (Task 7)

**Especificação de UX (design lead):**
- **SintomaDoCheckinView**: cabeçalho com o emoji grande (tocável, abre o editor de emoji já existente), título = rótulo do sintoma. Em seguida, uma lista na ordem em que o paciente vê:
  - A porta, com o selo "Primeira pergunta".
  - As perguntas base, com o selo "Padrão do AUREA" e o SF Symbol `lock.fill` em `textoSuave`. Não abrem edição.
  - As cadastradas, com o selo "Cadastrada" e `Toggle` de ativa na linha. A linha mostra "N respostas" em apoio suave. Quando `usadaEmRegraPublicada`, mostra o símbolo `bolt.fill` com a legenda "Usada em regra".
  - Condicionais ficam recuadas 16pt, com o texto "Só se ‹pergunta› = Sim".
  - Botão primário fixo no rodapé: "Nova pergunta".
- **NovaPerguntaView** (sheet `.large`, form nativo):
  1. "Pergunta": TextField multilinha, placeholder "Como o paciente vai ler", com contador 0/200.
  2. "Tipo de resposta": seletor em cartões com ícone, usando os tipos do banco: Sim ou não (`BOOLEANO`) · Número (`NUMERICO`, com unidade e casas decimais) · Contagem ou escala (`INTEIRO`; atalho "0 a 10" preenche mínimo 0 e máximo 10) · Lista de opções (`OPCAO`).
  3. Campos condicionais ao tipo: mínimo/máximo/unidade, ou a lista de opções com "Adicionar opção" e reordenação por arrastar.
  4. "Perguntar só se…": menu com as perguntas de sim ou não do sintoma (exceto a porta), com Sim/Não. Padrão: "Sempre que o paciente disser que teve ‹sintoma›".
  5. "Texto de ajuda" (opcional, 240).
  6. **Prévia ao vivo** no topo, rolando junto: o cartão exatamente como o paciente vê, com o mesmo raio, tipografia e controle de resposta.
  7. Rodapé: aviso fixo em `apoio` — "Aparece para os pacientes assim que você salvar. Para virar alerta, crie uma regra em Algoritmo." — e depois o botão "Salvar pergunta".
- Erro 400 ou 409: a mensagem do servidor aparece inline no topo do form, sem alerta modal.
- Sucesso: `.sensoryFeedback(.success)`, fecha a sheet, e a pergunta nova entra na lista com animação `.spring` e destaque de 1,2 s.
- Editar pergunta cadastrada: o mesmo form. Com `editavel == false`, os campos ficam desabilitados e aparece o aviso "Já tem N respostas. Para mudar, desative esta e cadastre outra." com o botão "Desativar".
- Acessibilidade: touch targets ≥ 44pt; selos lidos no label ("Padrão do AUREA, não editável"); a prévia é `accessibilityElement(children: .combine)` com o label "Prévia: ‹pergunta›".

- [ ] **Step 1:** implementar o store (`@Observable`, carregar, criar, alternar ativa com update otimista e reversão em erro)
- [ ] **Step 2:** implementar as views conforme a especificação acima, só com tokens do design system (`Tipo`, `Cor`, `Espaco`, `.superficie`)
- [ ] **Step 3:** build → `BUILD SUCCEEDED`
- [ ] **Step 4: Commit** — `feat(admin): cadastro de perguntas do check-in no app Plantão`

---

### Task 13: Verificação ponta a ponta (design lead, no simulador)

- [ ] API local no ar (`pnpm --filter @aurea/api dev`) com a migration aplicada
- [ ] No Plantão (portal "AUREA Plantão iOS"), como admin: Mais → Perguntas do check-in → Dor → Nova pergunta "Como está o inchaço da barriga?", Lista, com as opções "Um pouco" e "Muito". Capturar screenshot da prévia e da lista.
- [ ] `curl localhost:3333/triagem/arvore`: a pergunta aparece em DOR com `rotulosDasOpcoes`.
- [ ] No paciente iOS: check-in, "teve dor = sim", a pergunta nova aparece com os rótulos, é possível pular, e o envio é aceito.
- [ ] No Plantão, como enfermagem: o prontuário mostra "Como está o inchaço da barriga?: Muito", nunca `cad_`/`op_`.
- [ ] Algoritmo → Novo conjunto: a pergunta nova aparece como campo de regra.
- [ ] Desativar a pergunta usada em regra publicada → mensagem 409 inline.
- [ ] `pnpm verificar` no worktree da API; `BUILD SUCCEEDED` nos dois iOS.
