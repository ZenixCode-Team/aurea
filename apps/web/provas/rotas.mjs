/**
 * Prova de fumaça das rotas do front.
 *
 * POR QUE ISTO EXISTE
 *
 * `typecheck` e `lint` já passaram verdes neste projeto com **todas as rotas
 * devolvendo 500**. A causa foi uma string com cara de classe do Tailwind dentro
 * da mensagem de erro de um script: ela virou uma regra de CSS inválida, o
 * parser caiu, e nenhum dos dois estágios olhou para lá. O `build` pega esse
 * caso, mas só depois de compilar o projeto inteiro — e não pega nada que
 * dependa de rota, dado ou servidor no ar.
 *
 * Esta prova roda contra o servidor VIVO e responde a uma pergunta que nenhum
 * outro estágio responde: cada rota do sistema devolve 200 e HTML de verdade?
 *
 * NÃO TEM DEPENDÊNCIA, E ISSO É DECISÃO
 *
 * A versão natural disto usaria um navegador de verdade (Playwright), e pegaria
 * também erro de console e de hidratação. O custo seria uma dependência de
 * desenvolvimento e ~150 MB de navegador baixado em toda máquina e em todo CI,
 * para uma prova que roda em segundos com `fetch`. A classe de bug que derrubou
 * este projeto — rota morrendo no servidor — é pega aqui, sem nada disso.
 *
 * Erro de console em página cliente continua fora do alcance desta prova, e
 * continua sendo trabalho de revisão no navegador.
 *
 * Uso:
 *   pnpm dev                    # em outro terminal
 *   node provas/rotas.mjs       # ou: pnpm prova:rotas
 *
 * Sai com código 1 se qualquer rota falhar.
 */

const BASE = process.env.BASE ?? 'http://localhost:3000';

/**
 * Toda rota estática do sistema. As dinâmicas (`[id]`) ficam de fora: exigem
 * um identificador que só existe com banco semeado, e a prova deixaria de rodar
 * em máquina limpa — prova que às vezes falha por motivo alheio é prova que o
 * time aprende a ignorar.
 */
const ROTAS = [
  // Públicas
  '/',
  '/entrar',
  '/entrar/recuperar',
  '/entrar/primeiro-acesso',
  '/consentimento',
  '/nao-autorizado',
  // Paciente
  '/app',
  '/app/checkin',
  '/app/checkin/resultado',
  '/app/historico',
  '/app/agenda',
  '/app/biblioteca',
  '/app/perfil',
  '/app/perfil/alergias',
  /* `/app/perfil/sintomas` NÃO entra: é segmento só dinâmico
     (`sintomas/[sintoma]/`), sem página no caminho nu, e nada no app aponta
     para ele. A primeira execução desta prova acusou 404 ali — era erro da
     lista, não do app, e fica registrado para ninguém "corrigir" criando uma
     página que não tem conteúdo. */
  '/app/conta',
  '/app/notificacoes',
  '/app/contato',
  // Equipe
  '/painel',
  '/painel/pacientes',
  '/painel/toxicidade',
  '/painel/cadeiras',
  '/painel/intervencoes',
  '/painel/navegacao',
  '/painel/contatos',
  '/painel/conta',
  // Administração
  '/admin/limiares',
  '/admin/limiares/novo',
  '/admin/limiares/diferenca',
  '/admin/acessos',
  '/admin/orientacoes',
  '/admin/protocolos',
  '/admin/medicamentos',
  '/admin/cadastros',
  '/admin/cadastros/pacientes',
  '/admin/cadastros/equipe',
  '/admin/cadastros/ciclos',
  '/admin/cadastros/tratamentos',
  '/admin/cadastros/prescricoes',
];

const falhas = [];

/* Em série, e não em paralelo: o servidor de desenvolvimento compila cada rota
   sob demanda na primeira visita. Trinta e nove pedidos de uma vez põem o
   compilador para competir consigo mesmo e produzem timeout que não é bug do
   código — falso vermelho é o que faz prova morrer de desuso. */
for (const rota of ROTAS) {
  try {
    const resposta = await fetch(BASE + rota, {
      headers: { accept: 'text/html' },
      signal: AbortSignal.timeout(45_000),
    });
    const corpo = await resposta.text();

    if (resposta.status !== 200) {
      falhas.push(`${rota} → HTTP ${resposta.status}`);
      continue;
    }
    /* 200 com corpo vazio ou sem `<html>` é rota que respondeu e não renderizou.
       Acontece quando o erro é capturado por uma fronteira e o status continua
       200 — sem esta checagem a prova passaria numa página em branco. */
    if (!corpo.includes('<html')) {
      falhas.push(`${rota} → 200 sem HTML (${corpo.length} bytes)`);
      continue;
    }
    process.stdout.write('.');
  } catch (erro) {
    falhas.push(`${rota} → ${String(erro).slice(0, 80)}`);
  }
}

process.stdout.write('\n');

if (falhas.length === 0) {
  console.log(`✅ Rotas: ${ROTAS.length} responderam 200 com HTML.`);
  process.exit(0);
}

console.error(`❌ Rotas: ${falhas.length} de ${ROTAS.length} falharam.\n`);
for (const falha of falhas) console.error(`  ${falha}`);
console.error('\nO servidor está no ar? `pnpm dev` na raiz do monorepo.');
process.exit(1);
