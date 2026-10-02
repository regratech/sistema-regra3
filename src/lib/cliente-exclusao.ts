// Excluir cliente: o que impede e o que sai junto.
//
// Regra do dono (28/09/2026): o cliente só sai do sistema quando não tem nada
// da história de venda ligada a ele. Negócio, contrato, NPS, indicação feita
// por ele, operação e lançamento no Financeiro seguram a exclusão; contatos,
// documentos, histórico e compromissos da agenda são dele e saem junto.
//
// Quem conta é o banco (public.crm_cliente_exclusao) e quem decide é o banco
// de novo, na hora de excluir (public.crm_cliente_excluir). Aqui só moram os
// tipos e o texto que a tela mostra, na mesma ordem das recusas do banco.

export interface BloqueiosDoCliente {
  negocios: number;
  contratos: number;
  nps: number;
  /** Indicações em que este cliente é quem indicou. */
  indicacoes: number;
  operacoes: number;
  /** Lançamentos no Financeiro (public.fin_receita). */
  receitas: number;
}

export interface VaiJuntoComOCliente {
  contatos: number;
  documentos: number;
  interacoes: number;
  compromissos: number;
}

/** A resposta de public.crm_cliente_exclusao. */
export interface ExclusaoDoCliente {
  nome: string;
  /** Quem pergunta pode excluir: dono, admin da equipe ou admin do sistema. */
  pode_excluir: boolean;
  bloqueios: BloqueiosDoCliente;
  vai_junto: VaiJuntoComOCliente;
}

const umOuVarios = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

/**
 * Uma frase por bloqueio, na ordem em que o banco recusa (negócios primeiro).
 * As palavras são as MESMAS da recusa de public.crm_cliente_excluir: a caixa
 * e a mensagem do banco (quando alguém liga um negócio com a caixa aberta)
 * dizem a mesma coisa do mesmo jeito.
 */
const BLOQUEIOS: Array<{
  chave: keyof BloqueiosDoCliente;
  um: string; varios: string; este: string; estes: string;
}> = [
  { chave: 'negocios',   um: 'negócio',                  varios: 'negócios',                  este: 'o negócio',         estes: 'os negócios' },
  { chave: 'contratos',  um: 'contrato',                 varios: 'contratos',                 este: 'o contrato',        estes: 'os contratos' },
  { chave: 'nps',        um: 'resposta de NPS',          varios: 'respostas de NPS',          este: 'a resposta de NPS', estes: 'as respostas de NPS' },
  { chave: 'indicacoes', um: 'indicação registrada',     varios: 'indicações registradas',    este: 'a indicação',       estes: 'as indicações' },
  { chave: 'operacoes',  um: 'operação em Operações',    varios: 'operações em Operações',    este: 'a operação',        estes: 'as operações' },
  { chave: 'receitas',   um: 'lançamento no Financeiro', varios: 'lançamentos no Financeiro', este: 'o lançamento',      estes: 'os lançamentos' },
];

/** O que está no caminho, uma frase por item. Vazio = pode excluir. */
export function frasesDoBloqueio(e: Pick<ExclusaoDoCliente, 'nome' | 'bloqueios'>): string[] {
  return BLOQUEIOS
    .filter(({ chave }) => (e.bloqueios?.[chave] ?? 0) > 0)
    .map(({ chave, um, varios, este, estes }) => {
      const n = e.bloqueios[chave];
      return `${e.nome} tem ${n} ${umOuVarios(n, um, varios)}. `
        + `Exclua ${umOuVarios(n, este, estes)} antes de excluir o cliente.`;
    });
}

const VAI_JUNTO: Array<{ chave: keyof VaiJuntoComOCliente; um: string; varios: string }> = [
  { chave: 'contatos', um: 'contato', varios: 'contatos' },
  { chave: 'documentos', um: 'documento com o arquivo', varios: 'documentos com os arquivos' },
  { chave: 'interacoes', um: 'interação do histórico', varios: 'interações do histórico' },
  { chave: 'compromissos', um: 'compromisso da agenda', varios: 'compromissos da agenda' },
];

/** O que sai junto com o cliente ("3 contatos", "1 compromisso da agenda"). */
export function itensQueVaoJunto(v: VaiJuntoComOCliente | null | undefined): string[] {
  return VAI_JUNTO
    .filter(({ chave }) => (v?.[chave] ?? 0) > 0)
    .map(({ chave, um, varios }) => `${v![chave]} ${umOuVarios(v![chave], um, varios)}`);
}
