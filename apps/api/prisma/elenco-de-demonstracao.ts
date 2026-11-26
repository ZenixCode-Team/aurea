/**
 * Elenco fictício da demonstração — a IDENTIDADE das doze pessoas, e só ela.
 *
 * POR QUE ESTE ARQUIVO EXISTE. Dois publicadores montam o mesmo cenário por caminhos
 * diferentes: `dados-de-demonstracao.ts` fala com o banco por Prisma, e
 * `demonstracao-via-api.ts` fala com a API por HTTP. Cada um carregava a sua própria
 * lista de CPFs para os MESMOS doze nomes, e o resultado apareceu no banco de
 * desenvolvimento: onze pessoas em dobro, nome igual e CPF diferente, porque a única
 * restrição dura que o banco tem — `usuarios.cpf` único — nunca chegava a ser testada.
 *
 * A lição é essa: dedupe por listagem é cortesia, e falha aberto (listagem vazia por
 * erro de rede ou de token vira "não existe nada, crie tudo"). Quem de fato impede a
 * duplicata é o índice único do banco, e ele só trabalha se os dois caminhos pedirem a
 * MESMA identidade. Por isso o CPF mora aqui, num lugar só, e nenhum publicador tem
 * licença para inventar o seu.
 *
 * O CENÁRIO de cada pessoa — sintoma, barreira, internação, protocolo — continua em
 * cada publicador, porque é ali que ele difere de propósito. O que não pode divergir é
 * QUEM a pessoa é.
 *
 * TODO MUNDO AQUI É INVENTADO, e o nome carrega a palavra para que nenhum print de
 * apresentação possa ser confundido com dado clínico. Os CPFs são bases conhecidas de
 * teste com dígito verificador correto: o cadastro aceita, e nenhum deles é de gente.
 */

export interface IdentidadeDeDemonstracao {
  nome: string;
  cpf: string;
  sexo: 'FEMININO' | 'MASCULINO';
  /** `YYYY-MM-DD`. Dia civil, sem hora: é data de nascimento, não instante. */
  nascimento: string;
}

export const ELENCO_DE_DEMONSTRACAO: readonly IdentidadeDeDemonstracao[] = [
  { nome: 'Marisa Andrade (fictícia)', cpf: '52998224725', sexo: 'FEMININO', nascimento: '1971-04-12' },
  { nome: 'Rubens Tavares (fictício)', cpf: '87748248800', sexo: 'MASCULINO', nascimento: '1948-09-30' },
  { nome: 'Cleide Barros (fictícia)', cpf: '15350946056', sexo: 'FEMININO', nascimento: '1983-01-22' },
  { nome: 'Otávio Lins (fictício)', cpf: '71428793860', sexo: 'MASCULINO', nascimento: '1966-07-03' },
  { nome: 'Ivone Prado (fictícia)', cpf: '30880324880', sexo: 'FEMININO', nascimento: '1959-11-17' },
  { nome: 'Denise Fontes (fictícia)', cpf: '46011180060', sexo: 'FEMININO', nascimento: '1990-02-08' },
  { nome: 'Hélio Braga (fictício)', cpf: '95524361503', sexo: 'MASCULINO', nascimento: '1955-06-25' },
  { nome: 'Sônia Vasques (fictícia)', cpf: '19238452047', sexo: 'FEMININO', nascimento: '1978-12-01' },
  { nome: 'Wanderley Sales (fictício)', cpf: '63913862005', sexo: 'MASCULINO', nascimento: '1962-03-14' },
  { nome: 'Neusa Correia (fictícia)', cpf: '24184566040', sexo: 'FEMININO', nascimento: '1946-08-19' },
  { nome: 'Gilmar Peçanha (fictício)', cpf: '84931920063', sexo: 'MASCULINO', nascimento: '1974-05-09' },
  { nome: 'Lúcia Amorim (fictícia)', cpf: '40483558007', sexo: 'FEMININO', nascimento: '1987-10-27' },
];

const POR_NOME = new Map(ELENCO_DE_DEMONSTRACAO.map((pessoa) => [pessoa.nome, pessoa]));

/**
 * A identidade de quem o cenário nomeia.
 *
 * Estoura em vez de devolver `undefined` de propósito: nome fora do elenco é erro de
 * digitação no publicador, e deixar passar significaria criar mais uma pessoa fictícia
 * sem CPF combinado — que é exatamente o defeito que este arquivo fecha.
 */
export function identidadeDe(nome: string): IdentidadeDeDemonstracao {
  const pessoa = POR_NOME.get(nome);
  if (!pessoa) {
    throw new Error(
      `"${nome}" não está no elenco de demonstração. Nome novo entra primeiro em ` +
        'elenco-de-demonstracao.ts, com CPF próprio — nunca só no cenário.',
    );
  }
  return pessoa;
}
