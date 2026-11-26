import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import {
  caminhoDaIdeia,
  dentroDoCaminho,
  ideiasDosCaminhos,
  ideiasSugeridas,
  ideiasSugeridasPorBloco,
  indexarCatalogo,
  ligacaoTrazIdeia,
  ligacoesDoBloco,
  produtosDasFontes,
  verificarReferencias,
} from './catalogo';
import { catalogoSchema, type Catalogo, type Ideia, type TipoCardapio } from './modelo';

const ids = (ideias: Ideia[]) => ideias.map((i) => i.id);
const STICK = 'gm-013-stick-caprese-mucarela-de-bufala-tomate-cereja-e-folhas-de-m';

describe('indexarCatalogo', () => {
  it('monta mapas por id', () => {
    const indice = indexarCatalogo(CATALOGO_MINI);
    expect(indice.produtos.get('aj-11')?.nome).toBe('Coca');
    expect(indice.blocos.get('aj-massas')?.escolher).toBe(1);
    expect(indice.tipos.get('almoco-jantar-tipo-2')?.grupos).toHaveLength(3);
    expect(indice.servicos.get('almoco-jantar')?.disponivel).toBe(true);
  });
});

describe('produtosDasFontes', () => {
  const indice = indexarCatalogo(CATALOGO_MINI);

  it('junta blocos e produtos na ordem das fontes, sem repetir', () => {
    const ids = produtosDasFontes(indice, [
      { tipo: 'bloco', blocoId: 'aj-molho-de-salada' },
      { tipo: 'produtos', produtosIds: ['aj-188', 'aj-160'] },
    ]).map((p) => p.id);
    expect(ids).toEqual(['aj-160', 'aj-188']);
  });

  it('filtra pelo subgrupo quando a fonte indica um', () => {
    const ids = produtosDasFontes(indice, [{ tipo: 'bloco', blocoId: 'aj-bebidas-s-alcool', subgrupoId: 'aj-bebidas-s-alcool--sucos' }]).map((p) => p.id);
    expect(ids).toEqual(['aj-17', 'aj-18']);
  });
});

describe('verificarReferencias', () => {
  const copia = (): Catalogo => structuredClone(CATALOGO_MINI);

  it('aceita o catálogo mini', () => {
    expect(catalogoSchema.safeParse(CATALOGO_MINI).success).toBe(true);
    expect(verificarReferencias(CATALOGO_MINI)).toEqual([]);
  });

  it('aponta ids inexistentes e repetidos', () => {
    const catalogo = copia();
    catalogo.tipos[0].grupos[0].fontes = [{ tipo: 'bloco', blocoId: 'aj-nao-existe' }];
    catalogo.tipos[0].grupos[2].fontes = [{ tipo: 'produtos', produtosIds: ['aj-999'] }];
    catalogo.servicos[0].blocosComplementares.push('aj-fantasma');
    catalogo.produtos.push({ ...catalogo.produtos[0] });
    catalogo.produtos[1].subgrupoId = 'aj-bebidas-s-alcool--chas';
    expect(verificarReferencias(catalogo)).toEqual([
      'produto repetido: aj-11',
      'serviço almoco-jantar: complemento aj-fantasma não existe',
      'tipo almoco-jantar-tipo-2, grupo entrada: bloco aj-nao-existe não existe',
      'tipo almoco-jantar-tipo-2, grupo toppings: produto aj-999 não existe',
      'produto aj-17: subgrupo aj-bebidas-s-alcool--chas não existe',
    ]);
  });

  it('exige ligação em todo grupo de serviço disponível', () => {
    const catalogo = copia();
    catalogo.tipos[0].grupos[1].fontes = [];
    expect(verificarReferencias(catalogo)).toEqual(['tipo almoco-jantar-tipo-2, grupo massa: grupo sem ligação com a base']);
    catalogo.servicos[0].disponivel = false;
    expect(verificarReferencias(catalogo)).toEqual([]);
  });

  it('confere o grupo de origem dos grupos derivados', () => {
    const catalogo = copia();
    catalogo.tipos[0].grupos[1].derivadoDe = 'proteina';
    expect(verificarReferencias(catalogo)).toEqual(['tipo almoco-jantar-tipo-2, grupo massa: grupo de origem proteina não existe']);
  });

  it('aponta ligações do Módulo 4 repetidas e as de grupo que nenhum tipo do serviço tem', () => {
    const catalogo = copia();
    const ligacao = {
      servicoId: 'almoco-jantar',
      grupoId: 'massa',
      rotulo: 'massa',
      fontes: [{ tipo: 'bloco' as const, blocoId: 'aj-massas' }],
      faltantes: [],
      origem: { arquivo: 'teste' },
    };
    catalogo.ligacoes.push(ligacao);
    expect(verificarReferencias(catalogo)).toEqual([]);
    catalogo.ligacoes.push({ ...ligacao }, { ...ligacao, grupoId: 'sobremesa', rotulo: 'sobremesa' });
    expect(verificarReferencias(catalogo)).toEqual([
      'ligação repetida: almoco-jantar/massa',
      'ligação almoco-jantar/sobremesa: nenhum tipo do serviço tem esse grupo',
    ]);
  });
});

describe('ideias do Guia', () => {
  const indice = indexarCatalogo(CATALOGO_MINI);
  const tipo2 = indice.tipos.get('almoco-jantar-tipo-2')!;

  it('indexa as ideias e monta o caminho de cada uma', () => {
    const quiche = indice.ideias.get('gm-023-mini-quiche-de-palmito')!;
    expect(caminhoDaIdeia(quiche)).toBe('COQUETEL - ITENS QUENTES > Assado > Exemplos');
    expect(dentroDoCaminho('ENTRADAS > Saladas > Exemplos', 'ENTRADAS')).toBe(true);
    expect(dentroDoCaminho('ENTRADAS > Saladas > Exemplos', 'ENTRADAS > Saladas > Exemplos')).toBe(true);
    expect(dentroDoCaminho('BEBIDAS > Chá gelado > Exemplos', 'BEBIDAS > Chá')).toBe(false);
  });

  it('lista as ideias dos caminhos pedidos, na ordem e sem repetir', () => {
    expect(ids(ideiasDosCaminhos(indice, ['COQUETEL - ITENS QUENTES', 'COQUETEL - ITENS FRIOS', 'COQUETEL - ITENS QUENTES > Assado']))).toEqual([
      'gm-023-mini-quiche-de-palmito',
      STICK,
    ]);
    expect(ideiasDosCaminhos(indice, ['BOLOS'])).toEqual([]);
  });

  it('separa as ligações do bloco das de cada subgrupo e diz se trazem a ideia', () => {
    const doBloco = ligacoesDoBloco(indice, 'aj-bebidas-s-alcool');
    const dosSucos = ligacoesDoBloco(indice, 'aj-bebidas-s-alcool', 'aj-bebidas-s-alcool--sucos');
    expect(doBloco.map((l) => l.caminhos)).toEqual([['BEBIDAS > Suco natural', 'BEBIDAS > Chá gelado']]);
    expect(dosSucos.map((l) => l.caminhos)).toEqual([['BEBIDAS > Suco natural']]);
    expect(ligacoesDoBloco(indice, 'aj-massas')).toEqual([]);
    expect(ligacaoTrazIdeia(dosSucos[0], indice.ideias.get('gm-007-suco-de-abacaxi')!)).toBe(true);
    expect(ligacaoTrazIdeia(dosSucos[0], indice.ideias.get('gm-010-cha-mate-com-limao')!)).toBe(false);
  });

  it('sugere as ideias ligadas ao bloco de uma parte', () => {
    expect(ids(ideiasSugeridas(indice, { tipo: 'bloco', blocoId: 'aj-canapes' }, null))).toEqual([STICK, 'gm-023-mini-quiche-de-palmito']);
    expect(ids(ideiasSugeridas(indice, { tipo: 'bloco', blocoId: 'aj-bebidas-s-alcool' }, null))).toEqual([
      'gm-007-suco-de-abacaxi',
      'gm-010-cha-mate-com-limao',
    ]);
    expect(ideiasSugeridas(indice, { tipo: 'bloco', blocoId: 'aj-massas' }, null)).toEqual([]);
  });

  it('sugere, num grupo, as ideias dos blocos das fontes e as do próprio grupo', () => {
    expect(ids(ideiasSugeridas(indice, { tipo: 'grupo', grupoId: 'entrada' }, tipo2))).toEqual(['gm-045-salada-caesar']);
    expect(ids(ideiasSugeridas(indice, { tipo: 'grupo', grupoId: 'toppings' }, tipo2))).toEqual(['gm-054-farofa-de-banana']);
    expect(ideiasSugeridas(indice, { tipo: 'grupo', grupoId: 'entrada' }, null)).toEqual([]);
    expect(ideiasSugeridas(indice, { tipo: 'grupo', grupoId: 'sobremesa' }, tipo2)).toEqual([]);
  });

  it('separa as ideias sugeridas pela categoria (bloco) de onde vêm; as do próprio grupo ficam sem categoria', () => {
    const porBloco = (grupos: { blocoId: string | null; ideias: Ideia[] }[]) => grupos.map((g) => [g.blocoId, ids(g.ideias)]);
    expect(porBloco(ideiasSugeridasPorBloco(indice, { tipo: 'bloco', blocoId: 'aj-canapes' }, null))).toEqual([
      ['aj-canapes', [STICK, 'gm-023-mini-quiche-de-palmito']],
    ]);
    expect(porBloco(ideiasSugeridasPorBloco(indice, { tipo: 'grupo', grupoId: 'entrada' }, tipo2))).toEqual([['aj-saladas-verdes', ['gm-045-salada-caesar']]]);
    // Toppings: o bloco Molho de salada não tem ligação; a farofa vem da ligação do próprio grupo
    expect(porBloco(ideiasSugeridasPorBloco(indice, { tipo: 'grupo', grupoId: 'toppings' }, tipo2))).toEqual([[null, ['gm-054-farofa-de-banana']]]);
    // Sem ideias, sem grupos
    expect(ideiasSugeridasPorBloco(indice, { tipo: 'bloco', blocoId: 'aj-massas' }, null)).toEqual([]);
    expect(ideiasSugeridasPorBloco(indice, { tipo: 'grupo', grupoId: 'entrada' }, null)).toEqual([]);
  });

  it('usa só a ligação do subgrupo quando a fonte do grupo indica um subgrupo', () => {
    const comSuco: TipoCardapio = {
      ...tipo2,
      grupos: [
        {
          id: 'suco',
          rotulo: '2 tipos de suco',
          quantidade: 2,
          fontes: [{ tipo: 'bloco', blocoId: 'aj-bebidas-s-alcool', subgrupoId: 'aj-bebidas-s-alcool--sucos' }],
          faltantes: [],
        },
      ],
    };
    expect(ids(ideiasSugeridas(indice, { tipo: 'grupo', grupoId: 'suco' }, comSuco))).toEqual(['gm-007-suco-de-abacaxi']);
  });

  it('confere as ligações do Guia e as ideias repetidas', () => {
    const catalogo: Catalogo = structuredClone(CATALOGO_MINI);
    const origem = { arquivo: 'teste' };
    catalogo.ideias.push({ ...catalogo.ideias[0] });
    catalogo.ligacoesGuia.push(
      { alvo: { tipo: 'bloco', blocoId: 'aj-nada' }, caminhos: ['ENTRADAS'], origem },
      { alvo: { tipo: 'bloco', blocoId: 'aj-bebidas-s-alcool', subgrupoId: 'aj-bebidas-s-alcool--chas' }, caminhos: ['BEBIDAS'], origem },
      { alvo: { tipo: 'grupo', servicoId: 'almoco-jantar', grupoId: 'sobremesa' }, caminhos: ['DOCES'], origem },
    );
    expect(verificarReferencias(catalogo)).toEqual([
      'ideia repetida: gm-005-cha-de-camomila',
      'ligação do Guia aj-nada: bloco aj-nada não existe',
      'ligação do Guia aj-bebidas-s-alcool--chas: subgrupo não existe',
      'ligação do Guia almoco-jantar/sobremesa: grupo não existe nos tipos do serviço',
      'ligação do Guia almoco-jantar/sobremesa: nenhuma ideia em "DOCES"',
    ]);
  });
});
