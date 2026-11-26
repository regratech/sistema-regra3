import type { Bloco, Catalogo, FonteGrupo, Ideia, LigacaoGuia, Produto, SecaoCardapio, Servico, TipoCardapio } from './modelo';

export interface IndiceCatalogo {
  catalogo: Catalogo;
  servicos: ReadonlyMap<string, Servico>;
  tipos: ReadonlyMap<string, TipoCardapio>;
  blocos: ReadonlyMap<string, Bloco>;
  produtos: ReadonlyMap<string, Produto>;
  ideias: ReadonlyMap<string, Ideia>;
}

const porId = <T extends { id: string }>(lista: readonly T[]): Map<string, T> => new Map(lista.map((item) => [item.id, item]));

/** Mapas por id para consultas rápidas (monte uma vez por catálogo). */
export function indexarCatalogo(catalogo: Catalogo): IndiceCatalogo {
  return {
    catalogo,
    servicos: porId(catalogo.servicos),
    tipos: porId(catalogo.tipos),
    blocos: porId(catalogo.blocos),
    produtos: porId(catalogo.produtos),
    ideias: porId(catalogo.ideias),
  };
}

/** Produtos que podem entrar num grupo, na ordem das fontes e sem repetição. */
export function produtosDasFontes(indice: IndiceCatalogo, fontes: readonly FonteGrupo[]): Produto[] {
  const vistos = new Set<string>();
  const lista: Produto[] = [];
  const incluir = (produto: Produto | undefined) => {
    if (!produto || vistos.has(produto.id)) return;
    vistos.add(produto.id);
    lista.push(produto);
  };
  for (const fonte of fontes) {
    if (fonte.tipo === 'produtos') {
      fonte.produtosIds.forEach((id) => incluir(indice.produtos.get(id)));
      continue;
    }
    for (const produto of indice.catalogo.produtos) {
      if (produto.blocoId !== fonte.blocoId) continue;
      if (fonte.subgrupoId && produto.subgrupoId !== fonte.subgrupoId) continue;
      incluir(produto);
    }
  }
  return lista;
}

/** "SEÇÃO > Categoria > Lista" de uma ideia do Guia. */
export function caminhoDaIdeia(ideia: Pick<Ideia, 'secao' | 'categoria' | 'lista'>): string {
  return `${ideia.secao} > ${ideia.categoria} > ${ideia.lista}`;
}

/** true quando o caminho é o prefixo pedido ou fica dentro dele ("ENTRADAS" contém "ENTRADAS > Saladas > Exemplos"). */
export function dentroDoCaminho(caminho: string, prefixo: string): boolean {
  return caminho === prefixo || caminho.startsWith(`${prefixo} > `);
}

/** Ideias do Guia dentro dos caminhos pedidos, na ordem dos caminhos e sem repetição. */
export function ideiasDosCaminhos(indice: IndiceCatalogo, caminhos: readonly string[]): Ideia[] {
  const vistas = new Set<string>();
  const lista: Ideia[] = [];
  for (const prefixo of caminhos) {
    for (const ideia of indice.catalogo.ideias) {
      if (vistas.has(ideia.id) || !dentroDoCaminho(caminhoDaIdeia(ideia), prefixo)) continue;
      vistas.add(ideia.id);
      lista.push(ideia);
    }
  }
  return lista;
}

/** Ligações do Guia de um bloco: sem `subgrupoId`, as do bloco inteiro; com ele, só as daquele subgrupo. */
export function ligacoesDoBloco(indice: IndiceCatalogo, blocoId: string, subgrupoId?: string): LigacaoGuia[] {
  return indice.catalogo.ligacoesGuia.filter(
    (l) => l.alvo.tipo === 'bloco' && l.alvo.blocoId === blocoId && l.alvo.subgrupoId === subgrupoId,
  );
}

/** true quando algum caminho da ligação contém a ideia. */
export function ligacaoTrazIdeia(ligacao: LigacaoGuia, ideia: Pick<Ideia, 'secao' | 'categoria' | 'lista'>): boolean {
  const caminho = caminhoDaIdeia(ideia);
  return ligacao.caminhos.some((prefixo) => dentroDoCaminho(caminho, prefixo));
}

/** Ideias do Guia sugeridas para uma parte, separadas pela categoria (bloco) de onde vêm. */
export interface IdeiasDeUmaCategoria {
  /** O bloco da ligação; null nas ideias ligadas ao próprio grupo do formato (sem categoria). */
  blocoId: string | null;
  ideias: Ideia[];
}

/**
 * Ideias do Guia sugeridas para uma parte do cardápio (seção 5.7), por categoria: numa parte de bloco, as
 * ligações do bloco; numa parte de grupo, as dos blocos das fontes (ou do subgrupo indicado), na ordem das
 * fontes, e depois as do próprio grupo (sem categoria). Uma ideia aparece uma vez só (na primeira categoria
 * que a traz); categorias sem ideia ficam de fora.
 */
export function ideiasSugeridasPorBloco(indice: IndiceCatalogo, origem: SecaoCardapio['origem'], tipo: TipoCardapio | null): IdeiasDeUmaCategoria[] {
  const grupos: { blocoId: string | null; ligacoes: LigacaoGuia[] }[] = [];
  if (origem.tipo === 'bloco') {
    grupos.push({ blocoId: origem.blocoId, ligacoes: ligacoesDoBloco(indice, origem.blocoId) });
  } else if (tipo) {
    const grupoId = origem.grupoId;
    const grupo = tipo.grupos.find((g) => g.id === grupoId);
    for (const fonte of grupo?.fontes ?? []) {
      if (fonte.tipo === 'bloco') grupos.push({ blocoId: fonte.blocoId, ligacoes: ligacoesDoBloco(indice, fonte.blocoId, fonte.subgrupoId) });
    }
    grupos.push({
      blocoId: null,
      ligacoes: indice.catalogo.ligacoesGuia.filter(
        (l) => l.alvo.tipo === 'grupo' && l.alvo.servicoId === tipo.servicoId && l.alvo.grupoId === grupoId,
      ),
    });
  }
  const vistas = new Set<string>();
  const resultado: IdeiasDeUmaCategoria[] = [];
  for (const { blocoId, ligacoes } of grupos) {
    const ideias = ideiasDosCaminhos(
      indice,
      ligacoes.flatMap((l) => l.caminhos),
    ).filter((ideia) => !vistas.has(ideia.id));
    for (const ideia of ideias) vistas.add(ideia.id);
    if (ideias.length > 0) resultado.push({ blocoId, ideias });
  }
  return resultado;
}

/** As ideias sugeridas para a parte, todas juntas (a ordem de `ideiasSugeridasPorBloco`). */
export function ideiasSugeridas(indice: IndiceCatalogo, origem: SecaoCardapio['origem'], tipo: TipoCardapio | null): Ideia[] {
  return ideiasSugeridasPorBloco(indice, origem, tipo).flatMap((grupo) => grupo.ideias);
}

/**
 * Confere as referências entre as partes do catálogo, as ligações dos serviços disponíveis
 * e as ligações do Guia. Devolve a lista de problemas (vazia quando está tudo certo).
 */
export function verificarReferencias(catalogo: Catalogo): string[] {
  const problemas: string[] = [];
  const indice = indexarCatalogo(catalogo);

  const semRepeticao = (rotulo: string, ids: string[]) => {
    const vistos = new Set<string>();
    for (const id of ids) {
      if (vistos.has(id)) problemas.push(`${rotulo}: ${id}`);
      vistos.add(id);
    }
  };
  semRepeticao('serviço repetido', catalogo.servicos.map((s) => s.id));
  semRepeticao('tipo repetido', catalogo.tipos.map((t) => t.id));
  semRepeticao('bloco repetido', catalogo.blocos.map((b) => b.id));
  semRepeticao('produto repetido', catalogo.produtos.map((p) => p.id));
  semRepeticao('linha de equipe repetida', catalogo.regras.equipe.map((e) => e.id));
  semRepeticao('outro valor repetido', catalogo.regras.outrosValores.map((o) => o.id));
  semRepeticao('ideia repetida', catalogo.ideias.map((i) => i.id));
  semRepeticao('ligação repetida', catalogo.ligacoes.map((l) => `${l.servicoId}/${l.grupoId}`));

  const conferirFontes = (onde: string, fontes: readonly FonteGrupo[]) => {
    for (const fonte of fontes) {
      if (fonte.tipo === 'produtos') {
        for (const id of fonte.produtosIds) if (!indice.produtos.has(id)) problemas.push(`${onde}: produto ${id} não existe`);
        continue;
      }
      const bloco = indice.blocos.get(fonte.blocoId);
      if (!bloco) problemas.push(`${onde}: bloco ${fonte.blocoId} não existe`);
      else if (fonte.subgrupoId && !bloco.subgrupos.some((s) => s.id === fonte.subgrupoId)) {
        problemas.push(`${onde}: subgrupo ${fonte.subgrupoId} não existe no bloco ${bloco.id}`);
      }
    }
  };

  for (const servico of catalogo.servicos) {
    for (const tipoId of servico.tiposIds) {
      const tipo = indice.tipos.get(tipoId);
      if (!tipo) problemas.push(`serviço ${servico.id}: tipo ${tipoId} não existe`);
      else if (tipo.servicoId !== servico.id) problemas.push(`serviço ${servico.id}: tipo ${tipoId} é de ${tipo.servicoId}`);
    }
    for (const blocoId of servico.blocosComplementares) {
      if (!indice.blocos.has(blocoId)) problemas.push(`serviço ${servico.id}: complemento ${blocoId} não existe`);
    }
  }

  for (const tipo of catalogo.tipos) {
    const servico = indice.servicos.get(tipo.servicoId);
    if (!servico) problemas.push(`tipo ${tipo.id}: serviço ${tipo.servicoId} não existe`);
    semRepeticao(`grupo repetido no tipo ${tipo.id}`, tipo.grupos.map((g) => g.id));
    for (const grupo of tipo.grupos) {
      const onde = `tipo ${tipo.id}, grupo ${grupo.id}`;
      conferirFontes(onde, grupo.fontes);
      if (grupo.derivadoDe && !tipo.grupos.some((g) => g.id === grupo.derivadoDe)) {
        problemas.push(`${onde}: grupo de origem ${grupo.derivadoDe} não existe`);
      }
      if (servico?.disponivel && grupo.fontes.length === 0 && grupo.faltantes.length === 0) {
        problemas.push(`${onde}: grupo sem ligação com a base`);
      }
    }
  }

  for (const ligacao of catalogo.ligacoes) {
    const onde = `ligação ${ligacao.servicoId}/${ligacao.grupoId}`;
    if (!indice.servicos.has(ligacao.servicoId)) problemas.push(`${onde}: serviço não existe`);
    else if (!catalogo.tipos.some((t) => t.servicoId === ligacao.servicoId && t.grupos.some((g) => g.id === ligacao.grupoId))) {
      problemas.push(`${onde}: nenhum tipo do serviço tem esse grupo`);
    }
    conferirFontes(onde, ligacao.fontes);
  }

  for (const produto of catalogo.produtos) {
    const bloco = indice.blocos.get(produto.blocoId);
    if (!bloco) problemas.push(`produto ${produto.id}: bloco ${produto.blocoId} não existe`);
    else if (produto.subgrupoId && !bloco.subgrupos.some((s) => s.id === produto.subgrupoId)) {
      problemas.push(`produto ${produto.id}: subgrupo ${produto.subgrupoId} não existe`);
    }
  }

  const caminhosDoGuia = [...new Set(catalogo.ideias.map(caminhoDaIdeia))];
  for (const { alvo, caminhos } of catalogo.ligacoesGuia) {
    let onde: string;
    if (alvo.tipo === 'bloco') {
      onde = `ligação do Guia ${alvo.subgrupoId ?? alvo.blocoId}`;
      const bloco = indice.blocos.get(alvo.blocoId);
      if (!bloco) problemas.push(`${onde}: bloco ${alvo.blocoId} não existe`);
      else if (alvo.subgrupoId && !bloco.subgrupos.some((s) => s.id === alvo.subgrupoId)) problemas.push(`${onde}: subgrupo não existe`);
    } else {
      onde = `ligação do Guia ${alvo.servicoId}/${alvo.grupoId}`;
      const existe = catalogo.tipos.some((t) => t.servicoId === alvo.servicoId && t.grupos.some((g) => g.id === alvo.grupoId));
      if (!existe) problemas.push(`${onde}: grupo não existe nos tipos do serviço`);
    }
    for (const prefixo of caminhos) {
      if (!caminhosDoGuia.some((caminho) => dentroDoCaminho(caminho, prefixo))) problemas.push(`${onde}: nenhuma ideia em "${prefixo}"`);
    }
  }
  return problemas;
}
