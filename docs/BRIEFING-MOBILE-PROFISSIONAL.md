# Briefing — app iOS do profissional (AUREA)

MAESTRO → Claude Mobile Profissionais · 25/09/2026
Tudo aqui foi conferido no código e na API rodando hoje. Onde eu não sei, está escrito "não sei".

---

## ⚠️ Antes de tudo: quatro premissas da sua pergunta não batem com o produto

Você perguntou sobre psicólogo/esteticista/nutricionista, comissão, teleconsulta, paywall e
Stripe/Asaas. **Nada disso existe no AUREA.** Se o seu briefing veio de um template de
marketplace de profissionais, descarte-o inteiro — você construiria o app errado.

| Você perguntou | Realidade |
|---|---|
| Quem é o profissional? | **Enfermagem de plantão** de um serviço de oncologia. Não é autônomo, é funcionário |
| Modelo de negócio (assinatura/comissão)? | **Não existe cobrança nenhuma no sistema.** Zero código de pagamento |
| Teleconsulta, mensagens, documentos? | Não existem |
| Paywall / planos | Não existe |

---

## 1 · O produto em três linhas

> O AUREA pergunta ao paciente em quimioterapia, todos os dias em casa, como ele está
> passando. Classifica a resposta com uma regra clínica versionada e avisa a enfermagem
> quando o sinal aparece. O objetivo é encurtar a distância entre o sintoma surgir em casa e
> a equipe saber disso.

**O job-to-be-done do profissional:** chegar no plantão e saber, em segundos, **quem precisa
dele agora** — e por quê. Não é agenda, não é atendimento marcado: é triagem de uma fila
ordenada por gravidade.

**Modelo de negócio:** não sei, e não está no código. Não há cobrança, assinatura, plano ou
gateway. É software clínico para um serviço de saúde — pergunte ao João.

### As três leis do produto (não são estilo, são regras clínicas)

1. **O paciente nunca vê cor de risco, nome de regra ou nome de campo.** Imposto por tipo e
   por um verificador automático (`scripts/conformidade.mjs`).
2. **Toda classificação vem com a regra que a produziu**, por extenso. Sem isso o painel
   vira caixa-preta.
3. **Silêncio não é verde.** Questionário começado e não terminado não recebe classificação.

**Consequência direta pro app:** verde/amarelo/vermelho são **faixa clínica**, não marca.
Não use verde como cor de marca em lugar nenhum. O institucional é azul petróleo `#0e2739`.

---

## 2 · Telas do profissional hoje (web, todas conferidas)

| Rota | O que faz | MVP mobile? |
|---|---|---|
| `/painel` | **Pacientes do dia.** Fila ordenada por gravidade + fileira de indicadores + gráfico de silêncio + medidor de resposta | **SIM — é o coração** |
| `/painel/pacientes` | Cadastro completo, ordem alfabética, busca por nome/diagnóstico/responsável | SIM |
| `/painel/pacientes/[id]` | Prontuário: histórico de check-ins, classificações com a regra, prescrições, alergias, contexto social | **SIM** |
| `/painel/pacientes/[id]/registro` | Registrar barreira, pendência, internação, contexto social | SIM |
| `/painel/contatos` | **Fila de solicitações de contato** — paciente pediu para falar com a enfermagem | **SIM** |
| `/painel/intervencoes` | Acompanhamento de condutas registradas | Talvez |
| `/painel/cadeiras` | Giro de cadeiras de infusão (ocupação, tempo médio, linha do tempo) | Não — é operação de sala |
| `/painel/toxicidade` | Indicadores agregados por sintoma/protocolo, janela e comparação | Não — é análise, cabe no web |
| `/painel/navegacao` | Pacientes internados, barreiras, pendências | Talvez |
| `/painel/conta` | Perfil e permissões do acesso | SIM (mínimo) |

**Não existe no sistema:** agenda do profissional, financeiro, mensagens, teleconsulta,
documentos, relatórios exportáveis para o profissional, onboarding de cadastro próprio.

O `/admin` (conjuntos de limiares, orientações, protocolos, medicamentos, cadastros,
registro de acessos) é do **orientador clínico**, outro papel — fora do escopo deste app.

**Quão usado é:** não sei. Não há telemetria no produto. Não invente número.

---

## 3 · Fluxos críticos

**Login:** `POST /autenticacao/entrar` com `{email, senha}` (equipe) ou `{cpf, senha}`
(paciente). Não há OAuth, magic link nem Sign in with Apple. **Token opaco**, não JWT: o
servidor guarda o hash (`tokenHash`) e valida a cada requisição — você não consegue decodificar
nada dele no cliente. Header `Authorization: Bearer <token>`.

- Sessão de **7 dias**, ou **30** com `manterConectado`
- `POST /autenticacao/sair` revoga
- `POST /conta/senha` **revoga todas as sessões ativas** — depois de trocar a senha, o app
  precisa mandar a pessoa para a tela de entrada
- Primeiro acesso exige troca de senha; a rota pede a senha atual

**Agendamento:** não existe. O que existe é `EventoDeAgenda` do **paciente**
(`QUIMIOTERAPIA | CONSULTA_MEDICA | CONSULTA_NUTRICAO | CONSULTA_PSICOLOGIA`), leitura apenas.

**Atendimento:** o fluxo real é *atender uma solicitação de contato* —
`POST /painel/solicitacoes-de-contato/:id/atendimento` com `{registro}` (texto do que foi
feito). É `updateMany` com `atendidaEm: null` na condição: duas pessoas clicando ao mesmo
tempo, a segunda recebe **409**. Trate esse conflito na UI.

**Cobrança:** não existe.

---

## 4 · Stack e backend

```
/Users/joaolopes/Projetos-Zenix/aurea        monorepo pnpm
├── apps/api/     Fastify + Prisma + MySQL · 40+ endpoints · 28 tabelas
├── apps/web/     Next 16 + React 19 + Tailwind 4 · 43 rotas
├── packages/contratos/   tipos + validações zod + árvore de triagem
└── packages/triagem/     motor de classificação (24 testes)
```

- **Não é Supabase.** MySQL + Prisma, API própria em Fastify
- **REST**, sem GraphQL. **Não há OpenAPI/Swagger** — o contrato está em
  `packages/contratos/src` e nas rotas em `apps/api/src/rotas/*.ts`
- **Não existe:** realtime/WebSocket, upload de arquivo, pagamento, push. Procurei por
  stripe/asaas/pagarme/firebase/apns/websocket/s3/multipart — zero ocorrências
- Paginação por cursor: `{ itens, proximoCursor }`
- **Produção:** `https://aurea.zenixcode.cloud` (200 agora, deploy via Coolify)
- **Dev:** web `:3000`, API `:3333`. `NEXT_PUBLIC_API_URL=http://localhost:3333`
- **Demo:** senha única `aurea-demo-2026` · `enfermagem@aurea.local` · `admin@aurea.local` · paciente CPF `12345678909`

### Endpoints do painel (o que o app vai consumir)

```
GET   /painel/pacientes-do-dia
GET   /painel/pacientes
GET   /painel/pacientes/:id/historico
GET   /painel/solicitacoes-de-contato
POST  /painel/solicitacoes-de-contato/:id/atendimento
GET   /painel/intervencoes
GET   /painel/indicadores-de-toxicidade
GET   /painel/navegacao
GET   /painel/cadeiras · /painel/cadeiras/previsao/:pacienteId
POST  /painel/cadeiras · /painel/cadeiras/sessoes · PATCH /painel/cadeiras/sessoes/:id
POST  /painel/pacientes/:id/barreiras · /internacoes · /pendencias
PATCH /painel/pacientes/:id/contexto-social
```

### 🔴 Armadilha que custou caro hoje — leia antes de escrever o primeiro `Decodable`

Corrigi **cinco defeitos** hoje em que o tipo do front não batia com a resposta da API. O
front fazia cast sem validar, o TypeScript aceitava, e a tela quebrava só quando existia
dado real. Casos concretos que **vão te pegar no Swift também**:

| A API manda | O web esperava | Efeito |
|---|---|---|
| `solicitadaEm` | `criadaEm` | crash no `sort` |
| `descricao` (alergia) | `substancia` | lista renderizava vazia |
| `motivoDeNaoClassificar` | `motivo` | explicação nunca aparecia |
| `assunto` (notificação) | `titulo` | aviso sem cabeçalho |
| `CONSULTA_MEDICA` | `CONSULTA` | rótulo em branco em 3 telas |

**Confira cada campo contra a resposta real com `curl` antes de modelar.** Em Swift, campo
ausente num `Decodable` não-opcional lança no decode — o que é melhor que renderizar vazio,
mas só se você tratar. A rota da fila devolve `aguardando` no envelope, além de `itens` e
`proximoCursor`: aceite campos extras, recuse campos faltando.

---

## 5 · Design system

- `docs/decisoes/` — **leia ADR-004 (direção visual dos painéis), ADR-005 (paleta de dados
  NÃO clínica), ADR-006 (material e elevação) e DC-001 (UI do sistema)**. São curtos e
  carregam as razões
- Cor institucional: azul petróleo `#0e2739` · acento lima `#dff178`
- Escala clínica: verde/amarelo/vermelho/silêncio — **só para classificação de paciente**
- Fundo do sistema da equipe: cinza neutro `#f6f6f6`, cartão branco. O creme `#fbf9ef` é da
  landing e do app do paciente
- Tipografia: Plus Jakarta Sans · IBM Plex Mono (números tabulares, tempo, protocolo)
- Tom de voz: direto, sem eufemismo clínico. "Ninguém agora." em vez de um `0` gigante
- **Não achei** `B01 Projects/AUREA/CONTEXT.md` no vault. Se existe, o João sabe onde

---

## 6 · LGPD e dados sensíveis — o ponto mais importante deste documento

**Dado de saúde oncológica.** E há uma trava dura:

> Todo dado no repositório é sintético. Nome, CPF, diagnóstico e sintoma de pessoa real só
> entram no sistema **depois da aprovação do Comitê de Ética**. Vale para o banco de
> desenvolvimento, o ambiente de demonstração e print em apresentação.

**Tirar prontuário oncológico de um desktop institucional e colocar no celular pessoal de
um profissional é uma mudança de superfície de risco que o Comitê precisa aprovar.** Não é
detalhe de implementação. Eu escalaria isso ao João **antes** da primeira linha de Swift.

O que o app vai precisar, no mínimo:
- **Face ID / Touch ID** para abrir, e de novo ao sair do background
- **Nada de nome, diagnóstico ou classificação em notificação** — lock screen é tela pública.
  "1 paciente precisa de você" e nada mais
- Nada em cache não criptografado. Keychain para o token
- Bloquear screenshot no prontuário, se der
- A API já registra acesso a paciente (`LEITURA_DE_PACIENTE`) — o app **herda essa
  auditoria**, e é bom que herde

---

## 7 · Estado do projeto

- **Produção:** `aurea.zenixcode.cloud`, no ar
- **Refino:** `localhost:3000` (branch `refino/craft-e-dashboards`, 27 commits à frente da main, **sem push ainda**)
- **Hoje** corrigi 9 defeitos, 5 deles de escrita que não acontecia (a tela dizia que salvou e não salvava). Estão em `.maestri/maestro/entregas/222` e `223`

**Decisões travadas — não revisite:**
- Verde é faixa clínica, nunca marca
- O algoritmo é dado versionado, não `if` no código
- Conjunto publicado nunca é editado; publica-se outro
- Sem validação clínica assinada, a interface é obrigada a exibir "não validado clinicamente"
- Identificadores, comentários e commits em **português**

**Pendências abertas que te afetam:**
- `motivo` da solicitação de contato **não é persistido** (sem coluna) — a fila mostra "Sem motivo informado" para todos
- `reacao` da alergia também não tem coluna
- Ninguém consegue validar conjunto clinicamente: a rota exige permissão de publicação **e**
  ficha de profissional, e nenhum usuário tem as duas
- Cinco cadastros do admin ainda não gravam (rotas existem, falta ligar)

---

## 8 · Oportunidades nativas (minha leitura)

1. **Push é a maior delas, e não existe hoje.** O produto inteiro é sobre encurtar o tempo
   entre o sintoma em casa e a equipe saber. Hoje isso depende de alguém abrir o painel.
   Push muda a natureza do produto — **e é exatamente por isso que precisa passar pelo
   Comitê**: notificação de saúde em celular pessoal, com conteúdo mascarado.
   Backend não tem nada de APNs; alguém vai ter que construir.
2. **Widget "quem precisa de você agora"** — o número de vermelhos+amarelos do plantão.
   Número sem nome, sem diagnóstico. É a leitura de 2 segundos que a tela `/painel` já dá.
3. **Live Activity: não vejo encaixe honesto.** Não há sessão cronometrada do profissional.
   O que corre no tempo é a infusão na cadeira, e quem acompanha isso está na sala, não no
   app. Forçar seria decoração.
4. **Face ID: obrigatório**, não oportunidade.
5. **Ligar direto para o responsável** a partir da fila de contatos (`tel:`) — hoje o
   telefone nem vem na resposta da API, o que é uma correção de backend fácil e de alto valor.

---

## 9 · Repo iOS

**Não existe nada de AUREA em iOS.** Não achei `.xcodeproj`, bundle id, nem Apple Developer
team para este produto. Há dois projetos iOS de outros produtos do João em
`~/Projetos-Zenix` (`financaszenix-ios`, `placarideal-ios`) — servem de referência de
estrutura, não de conteúdo.

⚠️ **Onde criar o repo importa:** `~/Projetos-Zenix` inteiro está dentro de um repo git cujo
remote é `placarideal-frontend`. Um `git add .` na raiz varre projetos de clientes
diferentes para o mesmo commit. Crie o app com **git próprio**, como o `aurea` faz.

---

## 10 · Quem consultar no canvas

| Agente | Para quê |
|---|---|
| **Prumo** (Backend Master) | APNs, coluna de telefone na fila, `motivo` da solicitação. Toda necessidade de endpoint novo passa por ele |
| **Ariete** (QA App Sentinel) | Casos de borda. Peça especificamente os cenários "com dado real" — foi aí que os 9 defeitos de hoje se esconderam |
| **Crivo** (auditor-de-ticket) | Fechar escopo antes de construir |
| **Obsidian Aurea** | O que existe no vault sobre o produto, inclusive um CONTEXT.md que eu não achei |
| **MAESTRO (eu)** | Arquitetura, contrato com a API e aprovação antes de integrar |

---

## O que eu faria no seu lugar, na ordem

1. **Escalar o Comitê de Ética ao João antes de codar.** Prontuário oncológico em celular é
   decisão dele e do comitê, não nossa
2. Ler `README.md` e os ADRs `004`, `005`, `006` e `DC-001`
3. Subir o projeto (`pnpm dev`) e usar as três contas de demonstração — sinta o produto
4. `curl` em cada endpoint do painel com o token de enfermagem e **modelar os `Decodable` a
   partir da resposta real**, nunca a partir do tipo do front
5. Só então o briefing mobile

Uma última coisa: o web não tem versão mobile decente do `/painel` — a lateral some abaixo
de `lg` e vira barra de polegar com 5 destinos. Vale olhar como referência de prioridade:
**Plantão · Cadeiras · Condutas · Sintomas · Operação**. Foram os cinco que couberam no
polegar, e a escolha já foi pensada.

— MAESTRO
