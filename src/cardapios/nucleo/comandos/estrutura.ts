import { calcularSecao } from '../calculo/secao';
import { conferirFormato, formatoComoTipo, parteEhTitulo, tipoDoCardapio, titulosDoFormato } from '../formatos';
import type { AjustesItem, Cardapio, FormatoProprio, GrupoTipo, ItemCardapio, ItemProprio, SecaoCardapio, TipoCardapio } from '../modelo';
import { momentoNovo, partesParaMover, titulosDaEstrutura } from '../proposta/momentos';
import {
  acharItem,
  acharSecao,
  categoriasDaSecao,
  itemDaBase,
  mover,
  nomeCurto,
  novaSecaoDeBloco,
  novaSecaoDeGrupo,
  plural,
  produtoDaParte,
} from './apoio';
import { titulosGravados } from './proposta';
import { secaoDeServico } from './servicos';
import { ErroComando, type ContextoComando, type Direcao, type Etapa } from './tipos';

const ETAPAS: readonly Etapa[] = [1, 2, 3, 4, 5, 6];

export function renomearCardapio(cardapio: Cardapio, nome: string): void {
  if (nome.trim() === '') throw new ErroComando('Dê um nome ao cardápio');
  cardapio.nome = nome;
}

export function definirConvidados(cardapio: Cardapio, convidados: number): void {
  if (!Number.isInteger(convidados) || convidados < 1) {
    throw new ErroComando('Informe o número de convidados (um número inteiro, a partir de 1)');
  }
  cardapio.convidados = convidados;
}

export function irParaEtapa(cardapio: Cardapio, etapa: Etapa): void {
  if (!ETAPAS.includes(etapa)) throw new ErroComando('Etapa inválida');
  cardapio.etapa = etapa;
}

export function escolherServico(cardapio: Cardapio, servicoId: string | null, { indice }: ContextoComando, avisos: string[]): void {
  if (servicoId === cardapio.servicoId) return;
  if (servicoId !== null) {
    const servico = indice.servicos.get(servicoId);
    if (!servico) throw new ErroComando('Serviço não encontrado');
    if (!servico.disponivel) throw new ErroComando(`${servico.nome} ainda não tem produtos na base`);
  }
  if (cardapio.secoes.length > 0) avisos.push('As partes do cardápio anterior foram retiradas');
  cardapio.servicoId = servicoId;
  cardapio.tipoId = null;
  cardapio.formatoProprio = null;
  cardapio.secoes = [];
}

/** Serviço do cardápio, para escolher o formato (tipo da Regra 3 ou formato próprio). */
function servicoParaFormato(cardapio: Cardapio): string {
  if (cardapio.servicoId === null) throw new ErroComando('Escolha o serviço antes do formato');
  return cardapio.servicoId;
}

/** Formato da Regra 3 (tipo do Módulo 4). */
export function escolherTipo(cardapio: Cardapio, tipoId: string, contexto: ContextoComando, avisos: string[]): void {
  const servicoId = servicoParaFormato(cardapio);
  const tipo = contexto.indice.tipos.get(tipoId);
  if (!tipo || tipo.servicoId !== servicoId) throw new ErroComando('Este formato não é do serviço escolhido');
  aplicarTipo(cardapio, servicoId, tipo, contexto, avisos);
  cardapio.formatoProprio = null;
}

/** Formato próprio da equipe: o cardápio guarda uma cópia (editar ou excluir o formato depois não muda o cardápio). */
export function escolherFormatoProprio(cardapio: Cardapio, formato: FormatoProprio, contexto: ContextoComando, avisos: string[]): void {
  const servicoId = servicoParaFormato(cardapio);
  if (formato.servicoId !== servicoId) throw new ErroComando('Este formato não é do serviço escolhido');
  const problema = conferirFormato(formato, contexto.indice)[0];
  if (problema) throw new ErroComando(problema);
  const anterior = cardapio.formatoProprio?.id === formato.id ? cardapio.formatoProprio.partes : [];
  partesParaTitulos(cardapio, anterior, formato, contexto, avisos);
  aplicarTipo(cardapio, servicoId, formatoComoTipo(formato), contexto, avisos, (grupo) => grupo.rotulo);
  // Versão nova: a parte que continua com o nome da versão anterior ganha o nome novo (o nome dado na Estrutura fica).
  for (const secao of cardapio.secoes) {
    if (secao.origem.tipo !== 'grupo') continue;
    const grupoId = secao.origem.grupoId;
    const parte = formato.partes.find((p) => p.id === grupoId);
    if (parte && secao.titulo === anterior.find((p) => p.id === grupoId)?.nome) secao.titulo = parte.nome;
  }
  // Os títulos principais do formato viram os títulos da Estrutura (o nome dado na Estrutura fica)
  for (const parte of titulosDoFormato(formato)) {
    const gravado = cardapio.proposta.momentos.find((momento) => momento.id === parte.id);
    if (!gravado) cardapio.proposta.momentos.push(momentoNovo(parte.id, parte.nome));
    else if (gravado.titulo === anterior.find((p) => p.id === parte.id)?.nome) gravado.titulo = parte.nome;
  }
  cardapio.formatoProprio = structuredClone(formato);
}

/** Categoria (bloco da base) em que um item conta, entre as da parte; sem saber, a primeira. */
function categoriaDoItem(item: ItemCardapio, blocosIds: readonly string[], { indice }: ContextoComando): string {
  const blocoId = item.itemProprio?.blocoId ?? (item.produtoId === null || item.ideiaId !== undefined ? undefined : indice.produtos.get(item.produtoId)?.blocoId);
  return blocoId !== undefined && blocosIds.includes(blocoId) ? blocoId : blocosIds[0];
}

/**
 * Versão nova de um formato de antes: a parte que tinha categorias e agora é um título principal não perde os itens.
 * Ela vira um título com uma parte por categoria (os itens vão para a parte da categoria deles), no mesmo lugar.
 */
function partesParaTitulos(
  cardapio: Cardapio,
  anterior: FormatoProprio['partes'],
  formato: FormatoProprio,
  contexto: ContextoComando,
  avisos: string[],
): void {
  const tipo = tipoDoCardapio(cardapio, contexto.indice);
  /** Momentos de antes que já passaram os textos e as fotos para um título novo. */
  const herdados = new Set<string>();
  for (const parte of titulosDoFormato(formato)) {
    const antes = anterior.find((p) => p.id === parte.id);
    const secao = cardapio.secoes.find((s) => s.origem.tipo === 'grupo' && s.origem.grupoId === parte.id);
    if (!antes || parteEhTitulo(antes) || !secao) continue;
    const novas: SecaoCardapio[] = [];
    for (const blocoId of antes.blocosIds) {
      const bloco = contexto.indice.blocos.get(blocoId);
      if (bloco) novas.push(novaSecaoDeBloco(bloco, contexto.novoId()));
    }
    if (novas.length === 0) continue;
    // A quantidade da parte de antes continua valendo; com várias categorias, ela não tem de quem ser
    if (antes.quantidade !== null) {
      if (novas.length === 1) novas[0].escolher = antes.quantidade;
      else avisos.push(`${secao.titulo}: a quantidade (${antes.quantidade}) era da parte inteira. Diga quantos itens cada categoria tem`);
    }
    const blocos = novas.map((nova) => (nova.origem.tipo === 'bloco' ? nova.origem.blocoId : ''));
    // O item fica na categoria em que já contava (o item do Guia conta na categoria da ligação dele)
    const contam = new Map(calcularSecao(secao, contexto.indice, tipo, cardapio.convidados ?? 0).itens.map((item) => [item.id, item.blocoId]));
    for (const item of secao.itens) {
      const conta = contam.get(item.id);
      const blocoId = conta !== undefined && blocos.includes(conta) ? conta : categoriaDoItem(item, blocos, contexto);
      novas[blocos.indexOf(blocoId)].itens.push(item);
    }
    cardapio.secoes.splice(cardapio.secoes.indexOf(secao), 1, ...novas);
    const origem = cardapio.proposta.momentos.find((momento) => momento.secoesIds.includes(secao.id));
    for (const momento of cardapio.proposta.momentos) momento.secoesIds = momento.secoesIds.filter((id) => id !== secao.id);
    const gravado = cardapio.proposta.momentos.find((momento) => momento.id === parte.id);
    if (gravado) {
      gravado.secoesIds.push(...novas.map((nova) => nova.id));
      continue;
    }
    const novo = momentoNovo(parte.id, secao.titulo, novas.map((nova) => nova.id));
    // Os textos e as fotos do momento em que a parte estava passam para o primeiro título que sai dele
    if (origem && !herdados.has(origem.id)) {
      herdados.add(origem.id);
      novo.horario = origem.horario;
      novo.chamada = origem.chamada;
      novo.descricao = origem.descricao;
      novo.observacao = origem.observacao;
      novo.fotos = [...origem.fotos];
      novo.legendas = [...origem.legendas];
      novo.paginaPropria = origem.paginaPropria;
    }
    cardapio.proposta.momentos.push(novo);
  }
}

/**
 * Uma parte por grupo do formato; partes de grupos que continuam mantêm itens e nome; as extras ficam no fim. As
 * partes novas levam `tituloDaParte` (sem ele, o título da ligação ou do Tipo, como frase).
 */
function aplicarTipo(
  cardapio: Cardapio,
  servicoId: string,
  tipo: TipoCardapio,
  { indice, novoId }: ContextoComando,
  avisos: string[],
  tituloDaParte?: (grupo: GrupoTipo) => string,
): void {
  // As partes dos formatos dos serviços do modelo (fluxo de 30/09/2026) não são deste formato: ficam como estão
  const dosGrupos = new Map<string, SecaoCardapio>();
  for (const secao of cardapio.secoes) {
    if (secao.origem.tipo === 'grupo' && !secaoDeServico(cardapio, secao)) dosGrupos.set(secao.origem.grupoId, secao);
  }
  const doTipo = tipo.grupos.map((grupo) => dosGrupos.get(grupo.id) ?? novaSecaoDeGrupo(indice, servicoId, grupo, novoId(), tituloDaParte?.(grupo)));
  for (const [grupoId, secao] of dosGrupos) {
    if (secao.itens.length > 0 && !tipo.grupos.some((g) => g.id === grupoId)) {
      avisos.push(`${secao.titulo} não faz parte do ${tipo.nome}: ${plural(secao.itens.length, 'item retirado', 'itens retirados')}`);
    }
  }
  cardapio.tipoId = tipo.id;
  cardapio.secoes = [...doTipo, ...cardapio.secoes.filter((s) => s.origem.tipo === 'bloco' || secaoDeServico(cardapio, s))];
}

export function definirSecoesLivres(cardapio: Cardapio, blocosIds: string[], { indice, novoId }: ContextoComando, avisos: string[]): void {
  if (cardapio.servicoId !== null) throw new ErroComando('Só o cardápio criado do zero escolhe as partes livremente');
  if (new Set(blocosIds).size !== blocosIds.length) throw new ErroComando('A mesma parte foi escolhida duas vezes');
  // A mesma categoria pode estar em mais de um título: todas as partes dela ficam
  const atuais = new Map<string, SecaoCardapio[]>();
  for (const secao of cardapio.secoes) {
    if (secao.origem.tipo === 'bloco') atuais.set(secao.origem.blocoId, [...(atuais.get(secao.origem.blocoId) ?? []), secao]);
  }
  const novas = blocosIds.flatMap((blocoId) => {
    const bloco = indice.blocos.get(blocoId);
    if (!bloco) throw new ErroComando('Parte não encontrada na base');
    return atuais.get(blocoId) ?? [novaSecaoDeBloco(bloco, novoId())];
  });
  for (const secao of cardapio.secoes) {
    if (secao.itens.length > 0 && !novas.includes(secao)) {
      avisos.push(`${secao.titulo}: ${plural(secao.itens.length, 'item retirado', 'itens retirados')}`);
    }
  }
  cardapio.secoes = novas;
}

export function adicionarSecao(cardapio: Cardapio, blocoId: string, { indice, novoId }: ContextoComando): void {
  const bloco = indice.blocos.get(blocoId);
  if (!bloco) throw new ErroComando('Parte não encontrada na base');
  if (cardapio.servicoId !== null) {
    const servico = indice.servicos.get(cardapio.servicoId);
    if (!servico?.blocosComplementares.includes(blocoId)) throw new ErroComando(`${bloco.nome} não é complemento deste serviço`);
  }
  if (cardapio.secoes.some((s) => s.origem.tipo === 'bloco' && s.origem.blocoId === blocoId)) {
    throw new ErroComando(`${bloco.nome} já está no cardápio`);
  }
  cardapio.secoes.push(novaSecaoDeBloco(bloco, novoId()));
}

/**
 * Categoria dentro de um título principal (design de 28/09/2026): uma parte do bloco da base, com quantos itens ela
 * tem. Entra depois das partes do título (ou dos títulos de antes), para a proposta seguir a ordem dos títulos.
 */
export function adicionarCategoria(
  cardapio: Cardapio,
  comando: { momentoId: string | null; blocoId: string; quantidade: number | null },
  contexto: ContextoComando,
): void {
  const bloco = contexto.indice.blocos.get(comando.blocoId);
  if (!bloco) throw new ErroComando('Categoria não encontrada na base');
  if (comando.quantidade !== null && (!Number.isInteger(comando.quantidade) || comando.quantidade < 1)) {
    throw new ErroComando('A quantidade de itens precisa ser um número inteiro, a partir de 1');
  }
  if (comando.momentoId === null) {
    // Página nova, no fim: a categoria começa a página, que leva o nome dela
    const paginas = titulosGravados(cardapio, contexto);
    const nova = novaSecaoDeBloco(bloco, contexto.novoId());
    if (comando.quantidade !== null) nova.escolher = comando.quantidade;
    const guardados = cardapio.proposta.momentos.filter((gravado) => !paginas.some((pagina) => pagina.id === gravado.id));
    cardapio.secoes.push(nova);
    paginas.push(momentoNovo(contexto.novoId(), bloco.nome, [nova.id]));
    if (paginas.length > 1) for (const pagina of paginas) pagina.paginaPropria = true;
    cardapio.proposta.momentos = [...paginas, ...guardados];
    return;
  }
  const titulos = titulosDaEstrutura(cardapio, contexto.indice);
  const posicao = titulos.findIndex((titulo) => titulo.id === comando.momentoId);
  if (posicao < 0) throw new ErroComando('Título não encontrado');
  const doTitulo = new Set(titulos[posicao].secoesIds);
  if (cardapio.secoes.some((s) => doTitulo.has(s.id) && s.origem.tipo === 'bloco' && s.origem.blocoId === comando.blocoId)) {
    throw new ErroComando(`${bloco.nome} já está em ${titulos[posicao].titulo}`);
  }
  const secao = novaSecaoDeBloco(bloco, contexto.novoId());
  if (comando.quantidade !== null) secao.escolher = comando.quantidade;

  // Depois da última parte deste título; sem partes, depois das dos títulos de antes
  const ateAqui = new Set(titulos.slice(0, posicao + 1).flatMap((titulo) => titulo.secoesIds));
  const ultima = cardapio.secoes.reduce((achada, s, indice) => (ateAqui.has(s.id) ? indice : achada), -1);
  const momentos = titulosGravados(cardapio, contexto);
  cardapio.secoes.splice(ultima + 1, 0, secao);
  momentos[posicao].secoesIds.push(secao.id);
  // O momento gravado que está sem partes à vista (todas marcadas como adicional) fica guardado, com os textos e as fotos
  const guardados = cardapio.proposta.momentos.filter((gravado) => !momentos.some((momento) => momento.id === gravado.id));
  cardapio.proposta.momentos = [...momentos, ...guardados];
}

/** Quantos itens a parte tem (null = volta à regra do formato ou da base). */
export function definirQuantidadeDaParte(cardapio: Cardapio, secaoId: string, quantidade: number | null): void {
  const secao = acharSecao(cardapio, secaoId);
  if (quantidade === null) {
    delete secao.escolher;
    return;
  }
  if (!Number.isInteger(quantidade) || quantidade < 1) throw new ErroComando('A quantidade de itens precisa ser um número inteiro, a partir de 1');
  secao.escolher = quantidade;
}

export function removerSecao(cardapio: Cardapio, secaoId: string): void {
  const secao = acharSecao(cardapio, secaoId);
  if (secao.origem.tipo === 'grupo') throw new ErroComando('As partes do formato não podem ser retiradas; troque o formato, se precisar');
  cardapio.secoes = cardapio.secoes.filter((s) => s !== secao);
}

/** A parte troca de lugar com a vizinha da mesma página (as adicionais, entre elas). */
export function moverSecao(cardapio: Cardapio, secaoId: string, direcao: Direcao, { indice }: ContextoComando): void {
  const secao = acharSecao(cardapio, secaoId);
  const ids = partesParaMover(cardapio, indice, secaoId);
  const vizinha = cardapio.secoes.find((s) => s.id === ids[ids.indexOf(secaoId) + (direcao === 'cima' ? -1 : 1)]);
  if (!vizinha) return;
  const lugar = cardapio.secoes.indexOf(secao);
  const lugarDaVizinha = cardapio.secoes.indexOf(vizinha);
  cardapio.secoes[lugar] = vizinha;
  cardapio.secoes[lugarDaVizinha] = secao;
}

export function renomearSecao(cardapio: Cardapio, secaoId: string, titulo: string): void {
  if (titulo.trim() === '') throw new ErroComando('Dê um nome à parte');
  acharSecao(cardapio, secaoId).titulo = titulo;
}

export function marcarAdicional(cardapio: Cardapio, secaoId: string, adicional: boolean): void {
  const secao = acharSecao(cardapio, secaoId);
  if (secao.origem.tipo === 'grupo') throw new ErroComando('Só as partes extras podem ser adicionais');
  secao.adicional = adicional;
}

export function adicionarItem(cardapio: Cardapio, secaoId: string, produtoId: string, { indice, novoId }: ContextoComando): void {
  const secao = acharSecao(cardapio, secaoId);
  const produto = produtoDaParte(cardapio, secao, indice, produtoId);
  if (secao.itens.some((i) => i.produtoId === produtoId && itemDaBase(i))) {
    throw new ErroComando(`${nomeCurto(produto.nome)} já está nesta parte`);
  }
  secao.itens.push({ id: novoId(), produtoId, ajustes: {} });
}

/**
 * Item da equipe (Banco de itens): entra numa parte da categoria dele, com a ficha digitada, como os itens do Guia
 * sem produto. O cardápio guarda uma cópia do nome, da categoria e da ficha do cadastro (medida, peso e preço).
 */
export function adicionarItemProprio(cardapio: Cardapio, secaoId: string, itemProprio: ItemProprio, { indice, novoId }: ContextoComando): void {
  const secao = acharSecao(cardapio, secaoId);
  const nome = nomeCurto(itemProprio.nome);
  if (!categoriasDaSecao(cardapio, secao, indice).includes(itemProprio.blocoId)) throw new ErroComando(`${nome} não faz parte de ${secao.titulo}`);
  if (secao.itens.some((i) => i.itemProprio?.id === itemProprio.id)) throw new ErroComando(`${nome} já está nesta parte`);
  const copia: ItemProprio = { id: itemProprio.id, nome: itemProprio.nome, blocoId: itemProprio.blocoId };
  if (itemProprio.medida !== undefined) copia.medida = itemProprio.medida;
  if (itemProprio.pesoUnitario !== undefined) copia.pesoUnitario = itemProprio.pesoUnitario;
  if (itemProprio.precoUnitario !== undefined) copia.precoUnitario = itemProprio.precoUnitario;
  secao.itens.push({ id: novoId(), produtoId: null, itemProprio: copia, ajustes: {} });
}

export function adicionarIdeia(
  cardapio: Cardapio,
  comando: { secaoId: string; ideiaId: string; produtoId: string | null; subgrupoId?: string },
  contexto: ContextoComando,
): void {
  const { indice, novoId } = contexto;
  const secao = acharSecao(cardapio, comando.secaoId);
  const ideia = indice.ideias.get(comando.ideiaId);
  if (!ideia) throw new ErroComando('Ideia do Guia não encontrada');
  if (comando.produtoId !== null && !indice.produtos.has(comando.produtoId)) throw new ErroComando('Produto não encontrado na base');
  if (secao.itens.some((i) => i.ideiaId === comando.ideiaId)) throw new ErroComando(`${nomeCurto(ideia.nome)} já está nesta parte`);
  const id = novoId();
  secao.itens.push({ id, produtoId: comando.produtoId, ideiaId: comando.ideiaId, ajustes: {} });
  if (comando.subgrupoId !== undefined) definirSubgrupo(cardapio, id, comando.subgrupoId, contexto);
}

/**
 * Subgrupo escolhido pela equipe para um item do Guia ou da equipe (decisão de 17/09/2026): precisa ser subgrupo do
 * bloco em que o item conta; só vale quando nenhuma ligação do Guia indica o subgrupo.
 */
export function definirSubgrupo(cardapio: Cardapio, itemId: string, subgrupoId: string | null, { indice }: ContextoComando): void {
  const { secao, item } = acharItem(cardapio, itemId);
  if (itemDaBase(item)) throw new ErroComando('Só itens do Guia ou da equipe recebem subgrupo escolhido');
  if (subgrupoId === null) {
    delete item.subgrupoId;
    return;
  }
  const resultado = calcularSecao(secao, indice, tipoDoCardapio(cardapio, indice), cardapio.convidados ?? 0).itens.find(
    (i) => i.id === itemId,
  );
  const bloco = resultado ? indice.blocos.get(resultado.blocoId) : undefined;
  if (!bloco?.subgrupos.some((s) => s.id === subgrupoId)) throw new ErroComando('Este subgrupo não é da parte do item');
  item.subgrupoId = subgrupoId;
}

export function removerItem(cardapio: Cardapio, itemId: string): void {
  const { secao, posicao } = acharItem(cardapio, itemId);
  secao.itens.splice(posicao, 1);
}

export function moverItem(cardapio: Cardapio, itemId: string, direcao: Direcao): void {
  const { secao, posicao } = acharItem(cardapio, itemId);
  mover(secao.itens, posicao, direcao);
}

/** Troca por outro produto da parte, no mesmo lugar; os ajustes do item anterior não valem para o novo. */
export function substituirItem(cardapio: Cardapio, itemId: string, produtoId: string, { indice }: ContextoComando): void {
  const { secao, item, posicao } = acharItem(cardapio, itemId);
  const produto = produtoDaParte(cardapio, secao, indice, produtoId);
  if (secao.itens.some((i) => i.id !== itemId && i.produtoId === produtoId && itemDaBase(i))) {
    throw new ErroComando(`${nomeCurto(produto.nome)} já está nesta parte`);
  }
  secao.itens[posicao] = { id: item.id, produtoId, ajustes: {} };
}

/** Com referência, peso, embalagem e preço vêm do produto; sem ela, a ficha recomeça. Nome e descrição ficam. */
export function definirReferencia(cardapio: Cardapio, itemId: string, produtoId: string | null, { indice }: ContextoComando): void {
  const { item } = acharItem(cardapio, itemId);
  if (itemDaBase(item)) throw new ErroComando('Só itens do Guia ou da equipe usam produto de referência');
  if (produtoId !== null && !indice.produtos.has(produtoId)) throw new ErroComando('Produto não encontrado na base');
  const mantidos: AjustesItem = {};
  if (item.ajustes.nome !== undefined) mantidos.nome = item.ajustes.nome;
  if (item.ajustes.descricao !== undefined) mantidos.descricao = item.ajustes.descricao;
  item.produtoId = produtoId;
  item.ajustes = mantidos;
}
