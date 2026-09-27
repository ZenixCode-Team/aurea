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
