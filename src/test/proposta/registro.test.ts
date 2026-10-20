import { describe, expect, it } from 'vitest';
import { PALETAS } from '@/proposta/modelos/comum/paletas';
import { MODELOS, modeloPorId } from '@/proposta/modelos/registro';

/*
 * Trazido do gerador de cardápios em 16/10/2026 (src/templates/registro.test.ts). Saíram as duas conferências que
 * dependiam do gerador: a família de cada serviço existir em dados/catalogo/servicos.json e o id do serviço passar no
 * servicoDoCardapioSchema (o catálogo e o cardápio do gerador não vieram).
 */

describe('registro dos modelos de proposta', () => {
  it('tem a carta e os três modelos da Regra 3, na ordem da galeria', () => {
    expect(MODELOS.map((modelo) => modelo.manifesto.id)).toEqual(['modelo-carta', 'modelo-01', 'modelo-02', 'modelo-03']);
  });

  it('acha o modelo pelo id; id desconhecido ou vazio dá null', () => {
    // O Modelo 01 é o da carta (do Word); os outros ficaram com os ids de antes e os nomes 02, 03 e 04
    expect(MODELOS.map((modelo) => [modelo.manifesto.id, modelo.manifesto.nome])).toEqual([
      ['modelo-carta', 'Modelo 01'],
      ['modelo-01', 'Modelo 02'],
      ['modelo-02', 'Modelo 03'],
      ['modelo-03', 'Modelo 04'],
    ]);
    expect(modeloPorId('modelo-02')?.manifesto.nome).toBe('Modelo 03');
    expect(modeloPorId('modelo-99')).toBeNull();
    expect(modeloPorId(null)).toBeNull();
  });

  it('cada modelo traz os serviços do arquivo dele, na ordem (fluxo de 30/09/2026)', () => {
    const servicos = (id: string) => modeloPorId(id)?.manifesto.servicos.map((servico) => servico.nome);
    expect(servicos('modelo-carta')).toEqual(['Bebidas', 'Coquetel volante', 'Jantar', 'Sobremesa', 'Lanche da madrugada', 'Mesa de saída']);
    expect(servicos('modelo-01')).toEqual(['Bebidas', 'Coquetel volante', 'Jantar', 'Sobremesa', 'Lanche da madrugada', 'Mesa de saída']);
    expect(servicos('modelo-02')).toEqual(['Coquetel volante', 'Ilha gastronômica', 'Jantar', 'Sobremesas', 'Saída', 'Bebidas']);
    expect(servicos('modelo-03')).toEqual(['Coquetel volante', 'Ilha gastronômica', 'Jantar', 'Sobremesa', 'Lanche da madrugada', 'Saída', 'Bebidas']);
  });

  it('cada serviço dos modelos tem a família de formato dele (pedido de 01/10/2026): o serviço da base cujos formatos lhe servem', () => {
    const FAMILIAS: Record<string, string | null> = {
      Jantar: 'almoco-jantar',
      'Coquetel volante': 'coquetel',
      Sobremesa: 'sobremesas',
      Sobremesas: 'sobremesas',
      'Lanche da madrugada': 'lanche-da-madrugada',
      'Ilha gastronômica': 'ilha-gastronomica',
      // Sem formatos na base: as categorias se escolhem à mão no passo 4
      Bebidas: null,
      'Mesa de saída': null,
      Saída: null,
    };
    for (const { manifesto } of MODELOS) {
      for (const servico of manifesto.servicos) {
        expect([manifesto.id, servico.nome, servico.familia]).toEqual([manifesto.id, servico.nome, FAMILIAS[servico.nome]]);
      }
    }
  });

  it('em cada modelo, os serviços têm nome e ids únicos, que servem de id no cardápio', () => {
    for (const { manifesto } of MODELOS) {
      expect(manifesto.servicos.length).toBeGreaterThan(0);
      expect(new Set(manifesto.servicos.map((servico) => servico.id)).size).toBe(manifesto.servicos.length);
      expect(new Set(manifesto.servicos.map((servico) => servico.nome)).size).toBe(manifesto.servicos.length);
      for (const servico of manifesto.servicos) {
        expect(servico.nome.trim()).not.toBe('');
        expect(servico.id).toMatch(/^[a-z0-9-]+$/);
        // O id não pode ter o separador dos ids dos grupos ("serviço--parte")
        expect(servico.id).not.toContain('--');
      }
    }
  });

  it('o mesmo serviço tem o mesmo id nos modelos que o trazem: trocar de modelo não perde o que já foi montado nele', () => {
    const ids = new Map<string, Set<string>>();
    for (const { manifesto } of MODELOS) {
      for (const servico of manifesto.servicos) ids.set(servico.nome, (ids.get(servico.nome) ?? new Set()).add(servico.id));
    }
    for (const [nome, doNome] of ids) expect([nome, doNome.size]).toEqual([nome, 1]);
    // E nenhum id é usado para dois serviços diferentes
    const nomes = new Map<string, Set<string>>();
    for (const { manifesto } of MODELOS) {
      for (const servico of manifesto.servicos) nomes.set(servico.id, (nomes.get(servico.id) ?? new Set()).add(servico.nome));
    }
    for (const [id, doId] of nomes) expect([id, doId.size]).toEqual([id, 1]);
  });

  it('cada modelo tem papéis de cor, fotos com ids únicos e leiautes de cardápio com foto', () => {
    for (const { manifesto } of MODELOS) {
      expect(manifesto.cores.length).toBeGreaterThan(0);
      expect(new Set(manifesto.fotos.map((foto) => foto.id)).size).toBe(manifesto.fotos.length);
      // A carta (Modelo 01) não tem leiautes de cardápio: o cardápio corre no fluxo
      if (manifesto.id === 'modelo-carta') expect(manifesto.cardapio).toEqual([]);
      else expect(manifesto.cardapio.length).toBeGreaterThan(0);
      for (const leiaute of manifesto.cardapio) expect(leiaute.fotos).toBeGreaterThanOrEqual(1);
    }
  });

  it('cada modelo põe cada paleta em todas as suas cores, e só nelas, com as cores da paleta', () => {
    for (const modelo of MODELOS) {
      for (const paleta of PALETAS) {
        const cores = modelo.coresDaPaleta(paleta);
        expect(Object.keys(cores).sort()).toEqual(modelo.manifesto.cores.map((papel) => papel.id).sort());
        for (const cor of Object.values(cores)) expect([paleta.fundo, paleta.texto, paleta.destaque]).toContain(cor);
      }
    }
  });

  it('as paletas viram as cores de cada modelo como a dona aprovou nas imagens (22/09/2026)', () => {
    const [marfim, preto] = PALETAS;
    // A carta (Modelo 01): destaque no painel, títulos e rodapé; a cor mais escura no texto; a mais clara na capa
    expect(modeloPorId('modelo-carta')?.coresDaPaleta(preto)).toEqual({
      painel: '#d4a94f',
      titulo: '#d4a94f',
      momento: '#d4a94f',
      rodape: '#d4a94f',
      texto: '#15161a',
      parte: '#15161a',
      textoCapa: '#efe9dc',
    });
    // Modelo 02 (modelo-01, página branca): o texto e os ícones ficam com a cor mais escura da paleta
    expect(modeloPorId('modelo-01')?.coresDaPaleta(marfim)).toEqual({ destaque: '#a87a2a', texto: '#2b2620', icones: '#2b2620' });
    expect(modeloPorId('modelo-01')?.coresDaPaleta(preto)).toEqual({ destaque: '#d4a94f', texto: '#15161a', icones: '#15161a' });
    expect(modeloPorId('modelo-02')?.coresDaPaleta(marfim)).toEqual({
      fundo: '#fbf7ef',
      destaque: '#a87a2a',
      titulo: '#a87a2a',
      texto: '#2b2620',
      textoSobreDestaque: '#fbf7ef',
      icone: '#fbf7ef',
      moldura: '#a87a2a',
      tituloCapa: '#2b2620',
    });
    expect(modeloPorId('modelo-03')?.coresDaPaleta(preto)).toEqual({ destaque: '#d4a94f', texto: '#efe9dc', fundo: '#15161a', textoSobreDestaque: '#15161a' });
  });
});
