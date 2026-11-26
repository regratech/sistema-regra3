import type { ServicoAdicional } from '../adicionais';
import { CONDICOES_PADRAO, SOBRE_NOS_PADRAO, type MeuBuffet } from '../buffet';
import { nomeDaProposta } from '../copia-para-cliente';
import type { Cardapio, Evento, Momento, Selo } from '../modelo';
import { titulosFixos } from '../formatos';
import { momentoNovo, momentosDaProposta, titulosDaEstrutura } from '../proposta/momentos';
import { TEXTOS_DOS_MODELOS } from '../proposta/textos-dos-modelos';
import { acharItem, acharSecao } from './apoio';
import { ErroComando, type ContextoComando } from './tipos';

/**
 * Páginas que a equipe pode desativar (pedido de 30/09/2026: cada página do modelo fica ativa ou desativada). Quais
 * delas cada modelo deixa desativar fica no manifesto dele; as páginas do cardápio seguem a Estrutura.
 */
export const PAGINAS_OPCIONAIS = ['capa', 'historia', 'saudacao', 'evento', 'investimento', 'adicionais', 'sobreNos'] as const;
export type PaginaOpcional = (typeof PAGINAS_OPCIONAIS)[number];

const CHAVE_DE_TEXTO = /^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z0-9-]+)*$/;
const ARQUIVO = /^[\w-]+(\.[\w-]+)*$/;
const COR = /^#[0-9a-fA-F]{6}$/;
const FOTOS_POR_MOMENTO = 5;

/** Textos do momento que a equipe edita (seção 9.1). */
export type CampoDoMomento = 'titulo' | 'horario' | 'chamada' | 'descricao' | 'observacao';

/** Texto da validade na página "Investimento" (texto dos modelos da Regra 3, com os dias dos textos dos modelos). */
export const textoDaValidade = (dias: number): string => `Proposta válida por ${dias} dias a contar da data de envio.`;

export function definirEvento(cardapio: Cardapio, campo: keyof Evento, valor: string): void {
  // Na proposta de um cliente, o nome automático ("Festa de 15 anos — novo cliente") acompanha o nome do cliente
  const automatico = cardapio.uso === 'cliente' && campo === 'cliente' && cardapio.nome === nomeDaProposta(cardapio.baseNome, cardapio.evento.cliente ?? '');
  if (valor.trim() === '') delete cardapio.evento[campo];
  else cardapio.evento[campo] = valor;
  if (automatico) cardapio.nome = nomeDaProposta(cardapio.baseNome, valor);
}

/**
 * Escolhe o modelo de proposta. Na primeira escolha, a proposta começa com os textos dos modelos (seção 5.6) e com
 * o "Sobre nós" e as condições da Regra 3: o que a equipe mudar depois fica só neste cardápio. Nome, logo, contatos,
 * cidade e história do buffet são de cada cardápio (passos 1 e 6) e não vêm daqui.
 */
export function escolherTemplate(cardapio: Cardapio, templateId: string, buffet: MeuBuffet): void {
  if (templateId.trim() === '') throw new ErroComando('Escolha um modelo de proposta');
  const primeiraVez = cardapio.proposta.templateId === null;
  cardapio.proposta.templateId = templateId;
  if (primeiraVez) comecarComTextosPadrao(cardapio, buffet);
  // Os textos próprios do modelo (ex.: o rodapé do Modelo 01) entram quando a equipe ainda não escreveu os dela.
  const { textos } = cardapio.proposta;
  for (const [chave, valor] of Object.entries(TEXTOS_DOS_MODELOS[templateId] ?? {})) {
    if (!(chave in textos)) textos[chave] = valor;
  }
}

function comecarComTextosPadrao(cardapio: Cardapio, buffet: MeuBuffet): void {
  const { textos } = cardapio.proposta;
  const padrao: Record<string, string> = {
    'capa.frase': buffet.frase,
    saudacao: buffet.saudacao,
    'investimento.formaPagamento': buffet.formaPagamento,
    'investimento.validade': textoDaValidade(buffet.validadeDias),
    'adicionais.abertura': buffet.textoAdicionais,
    'sobreNos.texto': SOBRE_NOS_PADRAO,
    'sobreNos.condicoes': CONDICOES_PADRAO.join('\n'),
  };
  for (const [chave, valor] of Object.entries(padrao)) {
    if (!(chave in textos)) textos[chave] = valor;
  }
}

export function ligarPagina(cardapio: Cardapio, pagina: string, ligada: boolean): void {
  if (!(PAGINAS_OPCIONAIS as readonly string[]).includes(pagina)) throw new ErroComando('Esta página não pode ser desligada');
  const desligadas = cardapio.proposta.paginasDesligadas.filter((p) => p !== pagina);
  cardapio.proposta.paginasDesligadas = ligada ? desligadas : [...desligadas, pagina];
}

/** Momento gravado para mudar (um momento automático passa a ser gravado, com as mesmas partes). */
function momentoParaMudar(cardapio: Cardapio, momentoId: string, contexto: ContextoComando): Momento {
  const gravado = cardapio.proposta.momentos.find((m) => m.id === momentoId);
  if (gravado) return gravado;
  const efetivo = titulosDaEstrutura(cardapio, contexto.indice).find((m) => m.id === momentoId);
  if (!efetivo) throw new ErroComando('Momento não encontrado');
  const { automatico: _automatico, doFormato: _doFormato, ...momento } = efetivo;
  cardapio.proposta.momentos.push(momento);
  return momento;
}

export function definirMomento(
  cardapio: Cardapio,
  momentoId: string,
  campo: CampoDoMomento,
  valor: string,
  contexto: ContextoComando,
): void {
  if (campo === 'titulo' && valor.trim() === '') throw new ErroComando('Dê um título ao momento');
  momentoParaMudar(cardapio, momentoId, contexto)[campo] = valor;
}

/** O título principal numa página só dele na proposta (ou junto dos outros, como o modelo organiza). */
export function definirPaginaPropria(cardapio: Cardapio, momentoId: string, propria: boolean, contexto: ContextoComando): void {
  momentoParaMudar(cardapio, momentoId, contexto).paginaPropria = propria;
}

/**
 * Todos os títulos gravados (os automáticos passam a gravados), para uma mudança de organização: os títulos do
 * formato ficam mesmo sem partes.
 */
export function titulosGravados(cardapio: Cardapio, contexto: ContextoComando): Momento[] {
  return titulosDaEstrutura(cardapio, contexto.indice).map(({ automatico: _automatico, doFormato: _doFormato, ...momento }) => momento);
}

/**
 * Guarda as páginas do cardápio (os títulos, na ordem): as partes ficam na ordem das páginas, e os momentos gravados
 * que estão sem partes à vista (todas marcadas como adicional) continuam guardados.
 */
function guardarPaginas(cardapio: Cardapio, paginas: Momento[]): void {
  const guardados = cardapio.proposta.momentos.filter((gravado) => !paginas.some((pagina) => pagina.id === gravado.id));
  cardapio.proposta.momentos = [...paginas, ...guardados];
  const ordem = paginas.flatMap((pagina) => pagina.secoesIds);
  const porId = new Map(cardapio.secoes.map((secao) => [secao.id, secao]));
  const dasPaginas = ordem.flatMap((id) => porId.get(id) ?? []);
  cardapio.secoes = [...dasPaginas, ...cardapio.secoes.filter((secao) => !ordem.includes(secao.id))];
}

/** O título da página tem textos ou fotos escritos pela equipe? */
const temConteudo = (momento: Momento): boolean =>
  [momento.horario, momento.chamada, momento.descricao, momento.observacao, ...momento.fotos, ...momento.legendas].some((texto) => texto.trim() !== '');

/**
 * Em que página a parte fica (pedido de 29/09/2026, decidido na Estrutura): `novaPagina` = a parte começa uma página
 * nova, e as partes que vêm depois dela na mesma página vão junto; sem isso, a parte (e as que estão com ela) fica na
 * página de antes. Cada página da Estrutura é uma página do cardápio na proposta, com o título dela: a página nova
 * leva o nome da parte que a começa.
 */
export function definirPaginaDaParte(cardapio: Cardapio, secaoId: string, novaPagina: boolean, contexto: ContextoComando, avisos: string[]): void {
  const secao = acharSecao(cardapio, secaoId);
  if (secao.adicional) throw new ErroComando('Uma parte adicional aparece na página Adicionais');
  const paginas = titulosGravados(cardapio, contexto);
  const posicao = paginas.findIndex((pagina) => pagina.secoesIds.includes(secaoId));
  if (posicao < 0) throw new ErroComando('Parte do cardápio não encontrada');
  const pagina = paginas[posicao];
  const lugar = pagina.secoesIds.indexOf(secaoId);
  if (novaPagina && lugar > 0) {
    paginas.splice(posicao + 1, 0, momentoNovo(contexto.novoId(), secao.titulo, pagina.secoesIds.slice(lugar)));
    pagina.secoesIds = pagina.secoesIds.slice(0, lugar);
  } else if (!novaPagina && lugar === 0 && posicao > 0) {
    const anterior = paginas[posicao - 1];
    anterior.secoesIds.push(...pagina.secoesIds);
    if (temConteudo(pagina)) avisos.push(`Os textos e as fotos do título ${pagina.titulo} saíram com a página dele`);
    paginas.splice(posicao, 1);
  } else {
    return;
  }
  for (const uma of paginas) uma.paginaPropria = true;
  guardarPaginas(cardapio, paginas);
}

/** Lista com o valor na posição pedida; as posições vazias ficam como "" e as vazias do fim saem. */
function comValor(lista: readonly string[], posicao: number, valor: string): string[] {
  if (!Number.isInteger(posicao) || posicao < 0 || posicao >= FOTOS_POR_MOMENTO) throw new ErroComando('Posição de foto inválida');
  const nova = [...lista];
  while (nova.length <= posicao) nova.push('');
  nova[posicao] = valor;
  while (nova.length > 0 && nova[nova.length - 1] === '') nova.pop();
  return nova;
}

/** Foto na posição pedida (null tira). */
export function definirFotoMomento(
  cardapio: Cardapio,
  momentoId: string,
  posicao: number,
  arquivo: string | null,
  contexto: ContextoComando,
): void {
  if (arquivo !== null && !ARQUIVO.test(arquivo)) throw new ErroComando('Foto inválida');
  const momento = momentoParaMudar(cardapio, momentoId, contexto);
  momento.fotos = comValor(momento.fotos, posicao, arquivo ?? '');
}

/** Legenda da foto na posição pedida ('' tira). */
export function definirLegendaFoto(cardapio: Cardapio, momentoId: string, posicao: number, legenda: string, contexto: ContextoComando): void {
  const momento = momentoParaMudar(cardapio, momentoId, contexto);
  momento.legendas = comValor(momento.legendas, posicao, legenda);
}

/**
 * Move uma parte para outro momento (ou para um momento novo, com o título da parte). Os momentos passam a
 * ficar todos gravados, para que a organização feita pela equipe não mude sozinha.
 */
export function moverSecaoParaMomento(cardapio: Cardapio, secaoId: string, momentoId: string | null, contexto: ContextoComando): void {
  const secao = acharSecao(cardapio, secaoId);
  if (secao.adicional) throw new ErroComando('Uma parte adicional aparece na página Adicionais, fora dos momentos');
  const momentos = titulosGravados(cardapio, contexto);
  const destino = momentoId === null ? null : momentos.find((m) => m.id === momentoId);
  if (destino === undefined) throw new ErroComando('Momento não encontrado');
  for (const momento of momentos) momento.secoesIds = momento.secoesIds.filter((id) => id !== secaoId);
  if (destino) destino.secoesIds.push(secaoId);
  else momentos.push(momentoNovo(contexto.novoId(), secao.titulo, [secaoId]));
  // Os títulos do formato ficam mesmo sem partes; os outros, sem partes, saem
  const doFormato = new Set(titulosFixos(cardapio).map((parte) => parte.id));
  cardapio.proposta.momentos = momentos.filter((momento) => momento.secoesIds.length > 0 || doFormato.has(momento.id));
}

/** Texto da proposta; vazio apaga (e um valor calculado, como o preço por pessoa, volta ao cálculo). */
export function definirTextoProposta(cardapio: Cardapio, chave: string, valor: string): void {
  if (!CHAVE_DE_TEXTO.test(chave)) throw new ErroComando('Texto da proposta inválido');
  if (valor.trim() === '') delete cardapio.proposta.textos[chave];
  else cardapio.proposta.textos[chave] = valor;
}

export function definirFotoProposta(cardapio: Cardapio, espaco: string, arquivo: string | null): void {
  if (!CHAVE_DE_TEXTO.test(espaco)) throw new ErroComando('Espaço de foto inválido');
  if (arquivo === null) {
    delete cardapio.proposta.fotos[espaco];
    return;
  }
  if (!ARQUIVO.test(arquivo)) throw new ErroComando('Foto inválida');
  cardapio.proposta.fotos[espaco] = arquivo;
}

export function definirCorProposta(cardapio: Cardapio, papel: string, cor: string | null): void {
  if (!CHAVE_DE_TEXTO.test(papel)) throw new ErroComando('Cor da proposta inválida');
  if (cor === null) {
    delete cardapio.proposta.cores[papel];
    return;
  }
  if (!COR.test(cor)) throw new ErroComando('Use uma cor no formato #RRGGBB');
  cardapio.proposta.cores[papel] = cor.toLowerCase();
}

/** Troca todas as cores de uma vez (a paleta escolhida, num passo só do desfazer); as que faltam voltam às do modelo. */
export function trocarCoresProposta(cardapio: Cardapio, cores: Readonly<Record<string, string>>): void {
  cardapio.proposta.cores = {};
  for (const [papel, cor] of Object.entries(cores)) definirCorProposta(cardapio, papel, cor);
}

export function definirSelos(cardapio: Cardapio, itemId: string, selos: readonly Selo[]): void {
  acharItem(cardapio, itemId);
  const unicos = [...new Set(selos)];
  if (unicos.length === 0) delete cardapio.proposta.selos[itemId];
  else cardapio.proposta.selos[itemId] = unicos;
}

/**
 * Oferece um adicional do banco nesta proposta (pedido de 02/10/2026): a proposta guarda a cópia (nome, descrição, o
 * que inclui e o valor por convidado); escolher de novo o mesmo id atualiza a cópia. Deixar de oferecer tira a cópia
 * e os textos e a foto dele na proposta.
 */
export function escolherAdicional(cardapio: Cardapio, adicional: ServicoAdicional, usar: boolean): void {
  const outros = cardapio.adicionaisEscolhidos.filter((escolhido) => escolhido.id !== adicional.id);
  if (!usar) {
    cardapio.adicionaisEscolhidos = outros;
    delete cardapio.proposta.adicionais[adicional.id];
    delete cardapio.proposta.textos[`adicional.${adicional.id}.porPessoa`];
    return;
  }
  if (adicional.nome.trim() === '') throw new ErroComando('O adicional precisa de um nome');
  const posicao = cardapio.adicionaisEscolhidos.findIndex((escolhido) => escolhido.id === adicional.id);
  const copia: ServicoAdicional = structuredClone(adicional);
  if (posicao < 0) cardapio.adicionaisEscolhidos = [...outros, copia];
  else cardapio.adicionaisEscolhidos = cardapio.adicionaisEscolhidos.map((escolhido, i) => (i === posicao ? copia : escolhido));
}

export function definirAdicionalProposta(
  cardapio: Cardapio,
  secaoId: string,
  mudanca: { campo: 'descricao'; valor: string } | { campo: 'foto'; valor: string | null },
): void {
  // A parte do cardápio marcada como adicional, ou um adicional do banco escolhido para a proposta
  const secao = cardapio.secoes.find((s) => s.id === secaoId);
  const escolhido = cardapio.adicionaisEscolhidos.some((adicional) => adicional.id === secaoId);
  if (!secao && !escolhido) throw new ErroComando('Adicional não encontrado');
  if (secao && !secao.adicional) throw new ErroComando('Esta parte não está marcada como adicional');
  const atual = cardapio.proposta.adicionais[secaoId] ?? { descricao: '' };
  if (mudanca.campo === 'descricao') {
    cardapio.proposta.adicionais[secaoId] = { ...atual, descricao: mudanca.valor };
    return;
  }
  if (mudanca.valor !== null && !ARQUIVO.test(mudanca.valor)) throw new ErroComando('Foto inválida');
  const { foto: _foto, ...semFoto } = atual;
  cardapio.proposta.adicionais[secaoId] = mudanca.valor === null ? semFoto : { ...atual, foto: mudanca.valor };
}

export function concluir(cardapio: Cardapio): void {
  if (cardapio.proposta.templateId === null) throw new ErroComando('Escolha um modelo no passo 1');
  cardapio.status = 'pronto';
}
