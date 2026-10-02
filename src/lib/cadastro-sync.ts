// Quando um CADASTRO muda, toda tela que mostra aquele nome tem de concordar.
//
// O pedido do dono (29/09/2026): ele trocou o nome em Meus dados e o histórico
// continuou com o antigo. O banco passou a levar o nome para todas as cópias
// (migrações 20260929140000 e 20260929150000), mas a TELA guardava a leitura
// de antes: Meus dados não avisava ninguém, o TeamManager derrubava só a
// própria lista, o cadastro do cliente só a lista de clientes. Quem voltava
// para o funil, a agenda ou as operações via o nome velho até recarregar.
//
// A REGRA, num lugar só, no molde de acoes-sync.ts e agenda-cache.ts: toda
// tela que grava pessoa, cliente ou fornecedor chama o helper do seu cadastro.
// Sempre por PREFIXO de chave, porque quem edita não sabe o escopo de quem lê
// (a chave termina no buffet, no dono, no id do registro ou em 'todos').
//
// Duas formas de avisar:
//   1. As telas DO PRÓPRIO cadastro (a lista de clientes, a ficha, a equipe)
//      buscam na hora: é o que está aberto atrás do formulário.
//   2. As telas de detalhe que copiam a leitura para um formulário (a operação,
//      o faturamento, o compromisso) só ficam marcadas como velhas
//      (`refetchType: 'none'`), como o acoes-sync explica. O cliente novo que
//      nasce dentro do seletor de cliente da operação é o caso: refazer a
//      operação por baixo reabriria o formulário dela e jogaria fora o que a
//      pessoa escolheu. Marcada como velha, ela busca sozinha na próxima vez
//      que for aberta.
//
// Quem criar uma tela nova que mostra nome de pessoa, cliente ou fornecedor
// acrescenta a chave dela aqui e no teste (src/test/cadastro-sync.test.ts).
import type { QueryClient } from '@tanstack/react-query';
import { invalidarAcoesDeCampanha, invalidarAcoesDeOperacao } from '@/lib/acoes-sync';

type Chave = readonly unknown[];

const buscarJa = (qc: QueryClient, chaves: Chave[]) =>
  chaves.forEach((queryKey) => qc.invalidateQueries({ queryKey }));

const marcarVelha = (qc: QueryClient, chaves: Chave[]) =>
  chaves.forEach((queryKey) => qc.invalidateQueries({ queryKey, refetchType: 'none' }));

/**
 * O nome do buffet. Hoje ele é o nome do dono em Meus dados (é o que o
 * crm_buffets e o my_buffet_name mostram), então muda junto com a pessoa.
 */
export function invalidarBuffets(qc: QueryClient) {
  buscarJa(qc, [
    ['crm', 'buffets'],               // seletor de buffet do Comercial e do admin
    ['admin', 'whatsapp', 'buffets'], // a tela do WhatsApp do admin
    ['buffet-name'],                  // o rótulo do buffet no menu do membro
    ['admin-owners'],                 // o seletor de usuário do admin (o dono é o buffet)
  ]);
}

/**
 * Depois de gravar nome, foto, e-mail, cargo, papel ou acesso de uma PESSOA:
 * Meus dados, Minha equipe, a edição do dono pelo admin e a equipe de evento.
 */
export function invalidarPessoas(qc: QueryClient) {
  buscarJa(qc, [
    ['profile-me'],          // Meus dados, o menu lateral e o dono como responsável
    ['membership'],          // o nome do membro, que casa com o responsável das ações
    ['members'],             // Minha equipe e as listas de responsável do calendário
    ['admin-all-members'],   // a equipe de cada buffet no painel do admin
    ['grupo-usuarios'],      // quem está em cada grupo de acesso (admin)
    ['crm', 'usuarios'],          // responsável com login (agenda, degustação)
    ['crm', 'pessoas-do-buffet'], // responsável do negócio e do cliente
    ['crm', 'nomes-usuarios'],    // os nomes que o funil e a agenda exibem
    ['crm', 'equipe'],            // a equipe de evento (garçom, bartender)
    ['equipe-do-buffet'],         // responsável nas operações
    // O histórico do negócio (autor e troca de responsável) mora debaixo de
    // ['crm', 'leads', 'historico'].
    ['crm', 'leads'],
    // A linha do tempo das etapas na ficha do cliente traz quem mudou a etapa
    // (usuario(nome)). ['crm', 'leads'] não alcança esta chave.
    ['crm', 'etapas-lead'],
    ['crm', 'compromissos', 'degustacao-da-operacao'], // quem conduz a degustação
    ['operacoes'],           // o responsável da operação vem do vínculo
    ['tickets-admin'],       // os chamados de suporte trazem o nome de quem abriu
  ]);
  // O detalhe da operação vira o formulário dela: só marca.
  marcarVelha(qc, [['operacao']]);
  // As ações de operação mostram o responsável pelo vínculo; as de campanha
  // guardam o NOME, que o banco troca junto (gatilho em calendario.members).
  invalidarAcoesDeOperacao(qc);
  invalidarAcoesDeCampanha(qc, { responsavelMudou: true });
  invalidarBuffets(qc);
}

/**
 * Depois de gravar ou excluir um CLIENTE. Sem o id (a importação), vale para
 * todos. O banco troca as cópias exatas do nome (título do negócio, nome da
 * operação e do faturamento), então essas telas também ficam velhas.
 */
export function invalidarCliente(qc: QueryClient, clienteId?: string | null) {
  const doCliente = (raiz: Chave): Chave => (clienteId ? [...raiz, clienteId] : raiz);
  buscarJa(qc, [
    ['crm', 'clientes'],                       // listas, seletor e dono do telefone
    doCliente(['crm', 'cliente']),             // a ficha do cliente
    doCliente(['crm', 'leads-cliente']),       // aba Negócios da ficha
    doCliente(['operacoes-do-cliente']),       // aba Operações da ficha
  ]);
  // O que é do cliente e sai junto quando ele é excluído. Só com o id: sem
  // ele, a raiz dessas chaves pegaria também as dos fornecedores.
  if (clienteId) {
    buscarJa(qc, [
      ['crm', 'contatos', clienteId],
      ['crm', 'interacoes', clienteId],
      ['crm', 'documentos', clienteId],
    ]);
  }
  marcarVelha(qc, [
    // ['crm', 'leads'] NÃO alcança ['crm', 'leads-cliente']: o React Query
    // compara a chave item a item. Por isso as duas.
    ['crm', 'leads'],            // funil, histórico e voltas da perda
    ['crm', 'compromissos'],     // agenda, degustação e agenda do negócio
    ['crm', 'escala-do-dia'],    // o aviso "também em" leva o nome do cliente
    ['crm', 'eventos-operacao'], // o nome da operação na semana da agenda
    ['operacoes'],
    ['operacao'],
    ['negocios-fechados'],       // a bandeja de negócios fechados das operações
    ['fin', 'receitas'],
    ['fin', 'receita-da-operacao'],
  ]);
}

/** Depois de gravar, importar ou excluir um FORNECEDOR ou PARCEIRO. */
export function invalidarFornecedor(qc: QueryClient, fornecedorId?: string | null) {
  // Não há ficha própria por id: tudo sai da lista, que também alimenta o
  // "indicado por" do cliente.
  buscarJa(qc, [['crm', 'fornecedores']]);
  // O que é dele (documentos e interações), como no cliente.
  if (fornecedorId) {
    buscarJa(qc, [
      ['crm', 'interacoes', fornecedorId],
      ['crm', 'documentos', fornecedorId],
    ]);
  }
  // A agenda traz o nome do fornecedor junto de cada compromisso.
  marcarVelha(qc, [['crm', 'compromissos']]);
}
