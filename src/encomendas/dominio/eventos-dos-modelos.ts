/**
 * Os eventos de Modelos festa salva (pedido da dona de 11/11/2026): o ADM do Regra 3 cria eventos (o nome, as datas de
 * início e de fim, só para informar, e uma descrição curta, como a dona escolheu) e põe ou tira produtos de cada um; as
 * outras lojas veem cada evento como um cartão, com "Adicionar todos à minha loja" e "Escolher itens". O Natal passa a
 * ser um deles.
 *
 * Ficam numa chave própria nos dados do Regra 3 (`CHAVE_DOS_EVENTOS`), com no máximo `MAXIMO_DE_EVENTOS` eventos e
 * `MAXIMO_DE_ITENS_NO_EVENTO` produtos em cada. Sem a chave (antes da primeira gravação), vale o Natal de antes: todos os
 * produtos oferecidos menos os marcados fora do Natal (`encomendas:modelos-fora-do-natal`); a primeira leitura do ADM do
 * Regra 3 grava essa lista explícita (a partir daí, um produto novo só entra num evento se o Regra 3 puser).
 */
export const CHAVE_DOS_EVENTOS = 'encomendas:modelos-eventos';
/** O id do Natal (o evento que já existia). */
export const ID_DO_NATAL = 'natal';
export const NOME_DO_NATAL = 'Natal';

export const MAXIMO_DE_EVENTOS = 30;
export const MAXIMO_DE_ITENS_NO_EVENTO = 300;
export const MAXIMO_DO_NOME_DO_EVENTO = 60;
export const MAXIMO_DA_DESCRICAO_DO_EVENTO = 200;

/** TEXTOS PARA A DONA APROVAR (eventos). */
export const MENSAGEM_EVENTO_SEM_NOME = 'Escreva o nome do evento.';
export const MENSAGEM_DATA_INVALIDA = 'Confira as datas do evento.';
export const MENSAGEM_FIM_ANTES_DO_INICIO = 'A data de fim precisa ser depois da data de início.';
export const MENSAGEM_NOME_DO_EVENTO_EM_USO = 'Já existe um evento com este nome.';
export const MENSAGEM_EVENTO_DESCONHECIDO = 'Este evento não existe mais. Atualize a página.';
export const MENSAGEM_MAXIMO_DE_EVENTOS = `Você pode ter até ${MAXIMO_DE_EVENTOS} eventos. Exclua um para criar outro.`;
export const MENSAGEM_MAXIMO_DE_ITENS = `Um evento pode ter até ${MAXIMO_DE_ITENS_NO_EVENTO} produtos.`;
export const MENSAGEM_ICONE_INVALIDO = 'Escolha um dos ícones da lista.';

/**
 * Os ícones que o evento pode ter (pedido da dona de 11/11/2026), com o nome que a tela diz. O desenho de cada um fica
 * na tela (`@/componentes/icone-do-evento`). Sem ícone escolhido, o calendário (`ICONE_PADRAO_DO_EVENTO`).
 */
export const ICONES_DOS_EVENTOS = [
  { id: 'calendario', nome: 'Calendário' },
  { id: 'arvore-de-natal', nome: 'Árvore de Natal' },
  // padrão-dos-textos: manter (Páscoa é nome de data)
  { id: 'ovo-de-pascoa', nome: 'Ovo de Páscoa' },
  { id: 'coelho', nome: 'Coelho' },
  { id: 'coracao', nome: 'Coração' },
  { id: 'bolo', nome: 'Bolo' },
  { id: 'presente', nome: 'Presente' },
  { id: 'estrela', nome: 'Estrela' },
  { id: 'flor', nome: 'Flor' },
  { id: 'sol', nome: 'Sol' },
  { id: 'floco-de-neve', nome: 'Floco de neve' },
  { id: 'festa', nome: 'Festa' },
  { id: 'cafe', nome: 'Café' },
  { id: 'vinho', nome: 'Vinho' },
  { id: 'bebe', nome: 'Bebê' },
  { id: 'formatura', nome: 'Formatura' },
] as const;
export type IconeDoEvento = (typeof ICONES_DOS_EVENTOS)[number]['id'];
export const ICONE_PADRAO_DO_EVENTO: IconeDoEvento = 'calendario';
export const ehIconeDoEvento = (v: unknown): v is IconeDoEvento => ICONES_DOS_EVENTOS.some((i) => i.id === v);
/** O ícone do evento para mostrar: o escolhido ou, sem ele (ou um que não existe mais), o calendário. */
export const iconeDoEvento = (e: { icone?: string }): IconeDoEvento => (ehIconeDoEvento(e.icone) ? e.icone : ICONE_PADRAO_DO_EVENTO);

export interface EventoDosModelos {
  id: string;
  nome: string;
  /** AAAA-MM-DD, só para informar. */
  inicio?: string;
  fim?: string;
  descricao?: string;
  /** O ícone escolhido (`ICONES_DOS_EVENTOS`); sem ele, o calendário. */
  icone?: IconeDoEvento;
  /** Os ids dos produtos no Regra 3, na ordem em que entraram. */
  produtos: string[];
  /** Quando foi criado (ISO); o Natal que veio de antes não tem. */
  criadoEm?: string;
}

export type DadosDoEvento = Pick<EventoDosModelos, 'nome' | 'inicio' | 'fim' | 'descricao' | 'icone'>;

const ehTexto = (v: unknown): v is string => typeof v === 'string';
const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');

/** A data AAAA-MM-DD que existe no calendário. */
function dataValida(v: string): boolean {
  const achado = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!achado) return false;
  const d = new Date(Date.UTC(Number(achado[1]), Number(achado[2]) - 1, Number(achado[3])));
  return d.toISOString().slice(0, 10) === v;
}

/**
 * Os dados de um evento novo ou mudado, conferidos: o nome (obrigatório, sem repetir o de outro evento, `id` é o próprio
 * evento ao mudar), as datas (opcionais, AAAA-MM-DD, o fim não antes do início), a descrição (opcional) e o ícone
 * (opcional, um de `ICONES_DOS_EVENTOS`). Os textos sem os
 * espaços das pontas e cortados no máximo; o vazio sai.
 */
export function conferirDadosDoEvento(dados: Record<string, unknown>, existentes: readonly Pick<EventoDosModelos, 'id' | 'nome'>[], id?: string): DadosDoEvento {
  const texto = (v: unknown, maximo: number) => (ehTexto(v) ? v.trim().slice(0, maximo) : '');
  const nome = texto(dados.nome, MAXIMO_DO_NOME_DO_EVENTO);
  if (!nome) throw new Error(MENSAGEM_EVENTO_SEM_NOME);
  if (existentes.some((e) => e.id !== id && semAcento(e.nome.trim()) === semAcento(nome))) throw new Error(MENSAGEM_NOME_DO_EVENTO_EM_USO);
  const inicio = texto(dados.inicio, 10);
  const fim = texto(dados.fim, 10);
  if ((inicio && !dataValida(inicio)) || (fim && !dataValida(fim))) throw new Error(MENSAGEM_DATA_INVALIDA);
  if (inicio && fim && fim < inicio) throw new Error(MENSAGEM_FIM_ANTES_DO_INICIO);
  const descricao = texto(dados.descricao, MAXIMO_DA_DESCRICAO_DO_EVENTO);
  // o ícone (11/11/2026): só um da lista; sem ele, fica o calendário
  const icone = dados.icone === undefined || dados.icone === '' ? undefined : dados.icone;
  if (icone !== undefined && !ehIconeDoEvento(icone)) throw new Error(MENSAGEM_ICONE_INVALIDO);
  // Regra+: `as IconeDoEvento` só para o tsc sem `strict` (sem ele, a conferência acima não estreita o tipo); nada muda ao rodar
  return { nome, ...(inicio && { inicio }), ...(fim && { fim }), ...(descricao && { descricao }), ...(icone && { icone: icone as IconeDoEvento }) };
}

const dataBr = (v: string) => v.split('-').reverse().join('/');

/** O período do evento como aparece no cartão ("De 01/12/2026 a 25/12/2026"); sem datas, vazio. */
export function periodoDoEvento(e: Pick<EventoDosModelos, 'inicio' | 'fim'>): string {
  if (e.inicio && e.fim) return `De ${dataBr(e.inicio)} a ${dataBr(e.fim)}`;
  if (e.inicio) return `A partir de ${dataBr(e.inicio)}`;
  if (e.fim) return `Até ${dataBr(e.fim)}`;
  return '';
}

/** Os eventos guardados (texto da chave). Nada guardado: `undefined` (vale o Natal de antes); um texto estragado: nenhum. */
export function eventosGuardados(texto: string | null): EventoDosModelos[] | undefined {
  if (texto === null) return undefined;
  try {
    const valor = JSON.parse(texto) as unknown;
    if (!Array.isArray(valor)) return [];
    return valor
      .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && ehTexto((e as EventoDosModelos).id) && ehTexto((e as EventoDosModelos).nome))
      .map((e) => ({ ...(e as unknown as EventoDosModelos), produtos: Array.isArray(e.produtos) ? e.produtos.filter(ehTexto) : [] }));
  } catch {
    return [];
  }
}
