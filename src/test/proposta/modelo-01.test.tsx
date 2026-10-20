import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CONDICOES_PADRAO } from '@/proposta/nucleo/padroes';
import type { DadosProposta, MomentoNaProposta } from '@/proposta/nucleo/dados';
import { paginarCardapio } from '@/proposta/nucleo/paginacao';
import { FolhaDaPagina } from '@/proposta/modelos/comum/previa';
import { LEIAUTE_CARDAPIO_01 } from '@/proposta/modelos/modelo-01/cardapio';
import { FOTOS_DO_MODELO_01 } from '@/proposta/modelos/modelo-01/fotos';
import { modelo01 } from '@/proposta/modelos/modelo-01/index';

const apoio = { urlDaFoto: (arquivo: string) => `/fotos/${arquivo}` };

function momento(id: string, partes: [string, string[]][], extras: Partial<MomentoNaProposta> = {}): MomentoNaProposta {
  return {
    id,
    titulo: id,
    horario: '',
    chamada: '',
    descricao: '',
    observacao: '',
    fotos: [],
    partes: partes.map(([titulo, nomes], i) => ({
      id: `${id}-${i}`,
      titulo,
      itens: nomes.map((nome, j) => ({ id: `${id}-${i}-${j}`, nome, descricao: '', selos: [] })),
    })),
    ...extras,
  };
}

function dados(mudar: Partial<DadosProposta> = {}): DadosProposta {
  return {
    buffet: { nome: 'Buffet Sabor', logo: null, instagram: '@sabor', telefone: '(11) 1234-5678' },
    capa: { frase: 'Muito mais que comida', foto: null },
    historia: 'Nossa história',
    saudacao: 'Olá, Ana!',
    evento: {
      cliente: 'Ana',
      telefone: '',
      email: '',
      tipoEvento: 'Casamento',
      data: '22 de dezembro de 2026',
      horarioFim: '',
      horario: '',
      local: '',
      tipoRecepcao: '',
      cerimonial: '',
      cidade: 'São Paulo',
      convidados: '100',
      linhaData: 'São Paulo, 21 de setembro de 2026',
    },
    momentos: [momento('Jantar', [['Massas', ['Nhoque']]])],
    investimento: {
      porPessoa: 'R$ 150,00',
      total: 'R$ 15.000,00',
      encargosPct: 15,
      convidados: '100',
      formaPagamento: 'Pix',
      validade: 'Proposta válida por 10 dias a contar da data de envio.',
    },
    adicionais: {
      abertura: 'Eleve a sua festa.',
      itens: [{ id: 'ilha', titulo: 'Ilha gastronômica', descricao: 'Sabores', foto: null, porPessoa: 'R$ 30,00' }],
    },
    sobreNos: { texto: 'Sobre o buffet', condicoes: ['Condição 1', 'Condição 2'] },
    textos: {},
    fotos: {},
    cores: {},
    ...mudar,
  };
}

const paginas = (d: DadosProposta) => modelo01.paginas(d, apoio);

function mostrar(d: DadosProposta, chave: string) {
  const pagina = paginas(d).find((p) => p.chave === chave);
  if (!pagina) throw new Error(`sem a página ${chave}`);
  return render(<FolhaDaPagina modelo={modelo01} dados={d} pagina={pagina} />).container;
}

describe('Modelo 01 — páginas', () => {
  it('segue a ordem do modelo e termina em Sobre nós (sem a contracapa verde)', () => {
    const d = dados({ momentos: [momento('Coquetel', [['Frios', ['Canapé']]]), momento('Jantar', [['Massas', ['Nhoque']]])] });
    expect(paginas(d).map((p) => p.chave)).toEqual([
      'capa',
      'historia',
      'saudacao',
      'evento',
      'cardapio-1',
      'cardapio-2',
      'investimento',
      'adicionais-1',
      'sobreNos',
    ]);
  });

  it('Sobre nós: cada condição da Regra 3 leva o seu ícone, em qualquer posição; a da equipe, o visto', () => {
    const condicoes = [CONDICOES_PADRAO[3], CONDICOES_PADRAO[0], 'Taxa de deslocamento à parte.'];
    const pagina = mostrar(dados({ sobreNos: { texto: 'Sobre o buffet', condicoes } }), 'sobreNos');
    const icones = [...pagina.querySelectorAll('[data-campo="sobreNos.condicoes"] svg')].map((icone) => icone.getAttribute('class'));
    expect(icones).toEqual([
      expect.stringContaining('lucide-baby'),
      expect.stringContaining('lucide-circle-dollar-sign'),
      expect.stringContaining('lucide-check'),
    ]);
  });

  it('história e saudação desligadas não viram página', () => {
    const chaves = paginas(dados({ historia: null, saudacao: null })).map((p) => p.chave);
    expect(chaves).not.toContain('historia');
    expect(chaves).not.toContain('saudacao');
  });

  it('sem adicionais na proposta não há página Adicionais (os exemplos do modelo saíram); com um adicional escolhido, ela volta, na cor do texto (decisão da dona de 06/10/2026)', () => {
    expect(modelo01.manifesto).not.toHaveProperty('adicionaisDeExemplo');
    // Sem adicionais (null) ou com a lista vazia: a página não entra e nenhuma outra traz os exemplos antigos
    for (const sem of [dados({ adicionais: null }), dados({ adicionais: { abertura: 'Eleve a sua festa.', itens: [] } })]) {
      const lista = paginas(sem);
      expect(lista.map((p) => p.chave)).toEqual(['capa', 'historia', 'saudacao', 'evento', 'cardapio-1', 'investimento', 'sobreNos']);
      expect(lista.filter((p) => p.tipo === 'adicionais')).toEqual([]);
      for (const pagina of lista) {
        const folha = render(<FolhaDaPagina modelo={modelo01} dados={sem} pagina={pagina} />).container;
        expect(folha.textContent, pagina.chave).not.toMatch(/Ilha gastronômica|Bar de coquetéis|R\$ 000/);
        expect(folha.querySelector('[data-campo^="adicionais.exemplo"]'), pagina.chave).toBeNull();
      }
    }

    // Com um adicional escolhido, a página volta, só com ele, na cor do texto (sem o vermelho de antes)
    expect(paginas(dados()).filter((p) => p.tipo === 'adicionais').map((p) => p.chave)).toEqual(['adicionais-1']);
    const comUm = mostrar(dados(), 'adicionais-1');
    expect(within(comUm).getByText('Eleve a sua festa.')).toBeInTheDocument();
    expect(comUm.querySelectorAll('.m01-adicional')).toHaveLength(1);
    const ilha = within(comUm).getByText('Ilha gastronômica').closest('.m01-adicional') as HTMLElement;
    expect(ilha.style.color).toBe('');
    expect(comUm.querySelector('.m01-adicional [style*="color"]')).toBeNull();
    expect(comUm.innerHTML).not.toMatch(/ff3131|255, 49, 49/i);
    expect(within(comUm).getByText('R$ 30,00 por pessoa')).toBeInTheDocument();
    expect(within(comUm).queryByText('Bar de coquetéis')).not.toBeInTheDocument();
  });

  it('cada texto de um adicional leva ao campo dele no passo 6 ("adicional.<id>.…"); o título não é clicável e os textos de exemplo antigos não entram', () => {
    // Textos "adicionais.exemplo…" gravados numa proposta de antes de 06/10/2026: não aparecem nem apontam para campo nenhum
    const textos = { 'adicionais.exemplo.1.titulo': 'Mesa de queijos', 'adicionais.exemplo.1.porPessoa': 'R$ 45,00' };
    const pagina = mostrar(dados({ textos }), 'adicionais-1');
    const campo = (nome: string) => pagina.querySelector(`[data-campo="${nome}"]`)?.textContent;
    expect(campo('adicional.ilha.descricao')).toBe('Sabores');
    expect(campo('adicional.ilha.porPessoa')).toBe('R$ 30,00 por pessoa');
    expect(pagina.querySelector('[data-campo="adicional.ilha.foto"]')).not.toBeNull();
    expect([...pagina.querySelectorAll('.m01-adicional [data-campo]')].map((marcado) => marcado.getAttribute('data-campo'))).toEqual([
      'adicional.ilha.descricao',
      'adicional.ilha.porPessoa',
    ]);
    // O título é só texto: não leva a campo nenhum
    const titulo = within(pagina).getByText('Ilha gastronômica');
    expect(titulo.tagName).toBe('H3');
    expect(titulo).not.toHaveAttribute('data-campo');
    expect(within(pagina).queryByText('Mesa de queijos')).not.toBeInTheDocument();
    expect(within(pagina).queryByText('R$ 45,00 por pessoa')).not.toBeInTheDocument();
    expect(pagina.querySelector('[data-campo^="adicionais.exemplo"]')).toBeNull();
  });

  it('páginas ativas e desativadas: cada uma das sete páginas do modelo sai quando desativada e volta quando ativada; as do cardápio ficam sempre', () => {
    expect(modelo01.manifesto.opcionais).toEqual(['capa', 'historia', 'saudacao', 'evento', 'investimento', 'adicionais', 'sobreNos']);
    const todas = paginas(dados()).map((p) => p.chave);
    expect(todas).toEqual(['capa', 'historia', 'saudacao', 'evento', 'cardapio-1', 'investimento', 'adicionais-1', 'sobreNos']);
    for (const tipo of modelo01.manifesto.opcionais) {
      const semEla = paginas(dados({ desligadas: [tipo] }));
      expect(semEla.map((p) => p.tipo)).not.toContain(tipo);
      expect(semEla.map((p) => p.chave)).toEqual(todas.filter((chave) => !chave.startsWith(tipo)));
    }
    // Ativada de novo (fora da lista), a página volta
    expect(paginas(dados({ desligadas: [] })).map((p) => p.chave)).toEqual(todas);
    // Todas desativadas: fica só o cardápio, que segue a Estrutura e não se desativa
    expect(paginas(dados({ desligadas: [...modelo01.manifesto.opcionais, 'cardapio', 'contracapa'] })).map((p) => p.chave)).toEqual(['cardapio-1']);
  });

  it('adicionais desativados: saem todas as páginas de adicionais; sem adicionais na proposta, não há nenhuma para sair', () => {
    const itens = ['a', 'b', 'c'].map((id) => ({ id, titulo: `Adicional ${id}`, descricao: '', foto: null, porPessoa: 'R$ 10,00' }));
    const comTres = { adicionais: { abertura: '', itens } };
    expect(paginas(dados(comTres)).filter((p) => p.tipo === 'adicionais').map((p) => p.chave)).toEqual(['adicionais-1', 'adicionais-2']);
    expect(paginas(dados({ ...comTres, desligadas: ['adicionais'] })).filter((p) => p.tipo === 'adicionais')).toEqual([]);
    expect(paginas(dados({ adicionais: null })).filter((p) => p.tipo === 'adicionais')).toEqual([]);
    expect(paginas(dados({ adicionais: null, desligadas: ['adicionais'] })).filter((p) => p.tipo === 'adicionais')).toEqual([]);
  });

  it('História sem texto mostra a instrução do modelo em vermelho; com texto, só o texto', () => {
    const vazia = mostrar(dados({ historia: '' }), 'historia');
    const titulo = within(vazia).getByText('Descrever pontos como:');
    expect(titulo).toHaveStyle({ color: '#ff3131' });
    const pontos = within(vazia).getByText(/Tempo de experiência/);
    expect(pontos).toHaveStyle({ color: '#ff3131' });
    expect(pontos).toHaveTextContent('História com a gastronomia');
    expect(pontos).toHaveTextContent('Demonstrar proximidade, conhecimento e experiência.');

    const escrita = mostrar(dados(), 'historia');
    expect(within(escrita).getByText('Nossa história')).toBeInTheDocument();
    expect(within(escrita).queryByText('Descrever pontos como:')).not.toBeInTheDocument();
  });

  it('põe dois adicionais por página; a abertura só na primeira', () => {
    const itens = ['a', 'b', 'c'].map((id) => ({ id, titulo: `Adicional ${id}`, descricao: '', foto: null, porPessoa: 'R$ 10,00' }));
    const d = dados({ adicionais: { abertura: 'Eleve a sua festa.', itens } });
    expect(paginas(d).filter((p) => p.tipo === 'adicionais').map((p) => p.titulo)).toEqual(['Adicionais', 'Adicionais 2']);
    expect(within(mostrar(d, 'adicionais-1')).getByText('Eleve a sua festa.')).toBeInTheDocument();
    expect(within(mostrar(d, 'adicionais-2')).queryByText('Eleve a sua festa.')).toBeNull();
    expect(screen.getAllByText('R$ 10,00 por pessoa')).toHaveLength(3);
  });

  it('investimento: com imposto mostra os encargos; com 0% não', () => {
    expect(within(mostrar(dados(), 'investimento')).getByText('R$ 15.000,00 + 15% de encargos fiscais')).toBeInTheDocument();
    const semImposto = dados({ investimento: { ...dados().investimento, encargosPct: 0 } });
    expect(within(mostrar(semImposto, 'investimento')).getByText('R$ 15.000,00')).toBeInTheDocument();
  });

  it('investimento: com adicionais marcados, a composição do valor ("Cardápio R$ … + … por pessoa") aparece numa linha pequena, sem campo editável; sem adicionais, não aparece nada', () => {
    const composicao = 'Cardápio R$ 105,37 + Paella Espanhola R$ 41,98 por pessoa';
    // O texto pode quebrar em linhas: compara sem depender dos espaços entre as palavras
    const semEspacos = (texto: string | null) => (texto ?? '').replace(/[\s\u00a0]+/g, '');
    const comComposicao = mostrar(dados({ investimento: { ...dados().investimento, composicao } }), 'investimento');
    expect(semEspacos(comComposicao.textContent)).toContain(semEspacos(composicao));
    // Não é um campo da proposta: nenhum data-campo leva a ela
    expect([...comComposicao.querySelectorAll('[data-campo]')].some((campo) => semEspacos(campo.textContent).includes('Paella'))).toBe(false);
    // Os valores continuam
    expect(comComposicao.querySelector('[data-campo="investimento.porPessoa"]')).toHaveTextContent('R$ 150,00 por pessoa');
    for (const sem of [dados(), dados({ investimento: { ...dados().investimento, composicao: '' } })]) {
      expect(semEspacos(mostrar(sem, 'investimento').textContent)).not.toContain('Cardápio');
    }
  });

  it('sem logo, o espaço fica vazio; com logo, usa o endereço da foto', () => {
    expect(within(mostrar(dados(), 'capa')).queryByAltText('Logo')).toBeNull();
    const comLogo = dados({ buffet: { ...dados().buffet, logo: 'logo.png' } });
    expect(within(mostrar(comLogo, 'capa')).getByAltText('Logo')).toHaveAttribute('src', '/fotos/logo.png');
  });

  it('é um logo só (decisão da dona de 06/10/2026): o mesmo entra na capa (fundo verde) e nas páginas claras (História e Saudação)', () => {
    const d = dados({ buffet: { ...dados().buffet, logo: 'unico.png' } });
    expect(d.buffet).not.toHaveProperty('logoEscuro');
    for (const chave of ['capa', 'historia', 'saudacao']) {
      expect(within(mostrar(d, chave)).getByAltText('Logo'), chave).toHaveAttribute('src', '/fotos/unico.png');
    }
  });

  it('marca os textos com o campo do editor', () => {
    const capa = mostrar(dados(), 'capa');
    expect(capa.querySelector('[data-campo="capa.frase"]')).toHaveTextContent('“Muito mais que comida”');
    expect(capa.querySelector('[data-campo="buffet.nome"]')).toHaveTextContent('Buffet Sabor');
    expect(mostrar(dados(), 'cardapio-1').querySelector('[data-campo="momento.Jantar.titulo"]')).toHaveTextContent('Jantar');
  });

  it('usa as cores escolhidas no lugar das do modelo', () => {
    const folha = mostrar(dados({ cores: { destaque: '#112233' } }), 'capa').querySelector('.folha') as HTMLElement;
    expect(folha.style.getPropertyValue('--cor-destaque')).toBe('#112233');
    expect(folha.style.getPropertyValue('--cor-texto')).toBe('#000000');
  });
});

describe('Modelo 01 — cardápio', () => {
  const ordem = (pagina: HTMLElement) =>
    [...pagina.querySelectorAll('.m01-conteudo > *')].map((el) => el.className.replace('m01-', '').split(' ')[0]);

  it('sem frase de destaque, a descrição fica no alto, antes da lista', () => {
    const d = dados({ momentos: [momento('Jantar', [['Massas', ['Nhoque']]], { descricao: 'Servido à mesa' })] });
    expect(ordem(mostrar(d, 'cardapio-1'))).toEqual(['descricao', 'parte']);
  });

  it('com frase de destaque, a descrição vai para baixo, depois da lista', () => {
    const d = dados({ momentos: [momento('Sobremesa', [['Doces', ['Brownie']]], { chamada: 'O momento mais esperado', descricao: 'Delicie-se' })] });
    expect(ordem(mostrar(d, 'cardapio-1'))).toEqual(['chamada', 'parte', 'espaco', 'descricao-de-baixo']);
  });

  it('uma lista só sai sem título; com duas partes, cada parte tem título', () => {
    const umaParte = mostrar(dados(), 'cardapio-1');
    expect(umaParte.querySelector('.m01-titulo-da-parte')).toBeNull();
    const duas = dados({ momentos: [momento('Bebidas', [['Sem álcool', ['Suco']], ['Com álcool', ['Vinho']]], { observacao: 'Bebidas do cliente.' })] });
    const pagina = mostrar(duas, 'cardapio-1');
    expect([...pagina.querySelectorAll('.m01-titulo-da-parte')].map((h) => h.textContent)).toEqual(['Sem álcool', 'Com álcool']);
    expect(within(pagina).getByText('Bebidas do cliente.')).toBeInTheDocument();
  });

  it('a continuação de um momento com várias partes repete o título da parte, mesmo com uma parte só', () => {
    const muitos = Array.from({ length: 30 }, (_, i) => `Prato ${i + 1}`);
    const d = dados({ momentos: [momento('Jantar', [['Entradas', ['Salada']], ['Pratos', muitos]])] });
    const continuacao = mostrar(d, 'cardapio-2');
    expect([...continuacao.querySelectorAll('.m01-titulo-da-parte')].map((h) => h.textContent)).toEqual(['Pratos']);
  });

  it('mostra os selos do item como ícones com nome', () => {
    const d = dados({ momentos: [momento('Jantar', [['Massas', ['Nhoque']]])] });
    d.momentos[0].partes[0].itens[0].selos = ['veggie', 'semGluten'];
    const pagina = mostrar(d, 'cardapio-1');
    expect(within(pagina).getByRole('img', { name: 'Veggie' })).toBeInTheDocument();
    expect(within(pagina).getByRole('img', { name: 'Sem glúten' })).toBeInTheDocument();
  });

  it('o jantar do modelo (4 partes, descrição de 4 linhas) cabe numa página, como no arquivo da Regra 3', () => {
    const jantar = momento(
      'Jantar',
      [
        ['Entradas', ['Mix de verdes com manga, gorgonzola ao molho mostarda', 'Salada caprese']],
        ['Acompanhamentos', ['Risoto de aspargos', 'Batatas bravas']],
        ['Massa', ['Sorrentini de ricota com carne seca na manteiga de sálvia.']],
        ['Carne', ['Medalhão de mignon ao molho madeira.']],
      ],
      {
        horario: 'Das 19h30 às 21h\nCom 1 hora e meia de duração',
        descricao:
          'O jantar franco-americano oferece personalização e liberdade aos convidados, permitindo que escolham como servir o seu prato, tornando a experiência agradável e harmoniosa.',
      },
    );
    expect(paginarCardapio([jantar], [LEIAUTE_CARDAPIO_01])).toHaveLength(1);
    const dobrado = { ...jantar, partes: [...jantar.partes, ...jantar.partes.map((p) => ({ ...p, id: `${p.id}-2` }))] };
    expect(paginarCardapio([dobrado], [LEIAUTE_CARDAPIO_01])).toHaveLength(2);
  });
});

describe('Modelo 01 — fotos do próprio modelo', () => {
  /** Endereço da imagem do espaço de foto com este nome (null = espaço vazio, sem imagem). */
  const foto = (pagina: HTMLElement, rotulo: string) => {
    const espaco = pagina.querySelector(`svg[aria-label="${rotulo}"]`);
    if (!espaco) throw new Error(`sem o espaço "${rotulo}"`);
    return espaco.querySelector('image')?.getAttribute('href') ?? null;
  };
  const doCardapio = (pagina: string) => {
    const achada = FOTOS_DO_MODELO_01.cardapio.find((uma) => uma.pagina === pagina);
    if (!achada) throw new Error(`o modelo não tem a foto da página ${pagina}`);
    return achada.foto;
  };
  /** Os espaços de foto das páginas fixas: página, nome do espaço na página e id no manifesto. */
  const ESPACOS: [string, string, string][] = [
    ['capa', 'Foto da capa', 'capa'],
    ['historia', 'Foto da história', 'historia'],
    ['saudacao', 'Foto 1 da saudação', 'saudacao1'],
    ['saudacao', 'Foto 2 da saudação', 'saudacao2'],
    ['saudacao', 'Foto 3 da saudação', 'saudacao3'],
    ['evento', 'Foto de O evento', 'evento'],
    ['investimento', 'Foto do investimento', 'investimento'],
    ['sobreNos', 'Foto de Sobre nós', 'sobreNos'],
  ];

  it('sem foto enviada, cada espaço mostra a foto do modelo que é dele (nenhum fica vazio)', () => {
    // Todo espaço do manifesto tem a sua foto guardada no modelo, e cada uma é uma imagem diferente
    expect(Object.keys(FOTOS_DO_MODELO_01.espacos).sort()).toEqual(modelo01.manifesto.fotos.map((espaco) => espaco.id).sort());
    expect(new Set(Object.values(FOTOS_DO_MODELO_01.espacos)).size).toBe(ESPACOS.length);
    for (const [chave, rotulo, espaco] of ESPACOS) {
      const pagina = mostrar(dados(), chave);
      expect(FOTOS_DO_MODELO_01.espacos[espaco], espaco).toMatch(/\.jpg$/);
      expect(foto(pagina, rotulo), rotulo).toBe(FOTOS_DO_MODELO_01.espacos[espaco]);
      // Com a foto do modelo, não sobra o preenchimento neutro nem a câmera do espaço vazio
      expect(pagina.querySelector(`svg[aria-label="${rotulo}"] .camera-da-foto`), rotulo).toBeNull();
      expect(pagina.querySelector(`svg[aria-label="${rotulo}"] rect[fill]`), rotulo).toBeNull();
    }
    expect(foto(mostrar(dados(), 'cardapio-1'), 'Foto de Jantar')).toBe(doCardapio('Jantar franco-americano'));
    expect(foto(mostrar(dados(), 'adicionais-1'), 'Foto de Ilha gastronômica')).toBe(FOTOS_DO_MODELO_01.adicionais[0].foto);
  });

  it('a foto enviada fica no lugar da do modelo, só no espaço dela', () => {
    const d = dados({
      capa: { frase: 'Muito mais que comida', foto: 'capa-da-ana.jpg' },
      fotos: { historia: 'historia.png', saudacao2: 'mesa.jpg', evento: 'salao.jpg', investimento: 'taca.jpg', sobreNos: 'equipe.jpg' },
      momentos: [momento('Jantar', [['Massas', ['Nhoque']]], { fotos: [{ arquivo: 'nhoque.jpg', legenda: '' }] })],
      adicionais: { abertura: '', itens: [{ id: 'ilha', titulo: 'Ilha gastronômica', descricao: '', foto: 'ilha.webp', porPessoa: 'R$ 30,00' }] },
    });
    expect(foto(mostrar(d, 'capa'), 'Foto da capa')).toBe('/fotos/capa-da-ana.jpg');
    expect(foto(mostrar(d, 'historia'), 'Foto da história')).toBe('/fotos/historia.png');
    const saudacao = mostrar(d, 'saudacao');
    expect(foto(saudacao, 'Foto 2 da saudação')).toBe('/fotos/mesa.jpg');
    // As outras duas da mesma página continuam com as do modelo
    expect(foto(saudacao, 'Foto 1 da saudação')).toBe(FOTOS_DO_MODELO_01.espacos.saudacao1);
    expect(foto(saudacao, 'Foto 3 da saudação')).toBe(FOTOS_DO_MODELO_01.espacos.saudacao3);
    expect(foto(mostrar(d, 'evento'), 'Foto de O evento')).toBe('/fotos/salao.jpg');
    expect(foto(mostrar(d, 'investimento'), 'Foto do investimento')).toBe('/fotos/taca.jpg');
    expect(foto(mostrar(d, 'sobreNos'), 'Foto de Sobre nós')).toBe('/fotos/equipe.jpg');
    expect(foto(mostrar(d, 'cardapio-1'), 'Foto de Jantar')).toBe('/fotos/nhoque.jpg');
    expect(foto(mostrar(d, 'adicionais-1'), 'Foto de Ilha gastronômica')).toBe('/fotos/ilha.webp');
  });

  it('o espaço de um momento com a foto em branco ("") também mostra a do modelo', () => {
    const d = dados({ momentos: [momento('Jantar', [['Massas', ['Nhoque']]], { fotos: [{ arquivo: '', legenda: '' }] })] });
    expect(foto(mostrar(d, 'cardapio-1'), 'Foto de Jantar')).toBe(doCardapio('Jantar franco-americano'));
  });

  it('cardápio com uma página só: sai só ela, com a foto dela, e o modelo continua guardando as 6 do cardápio e as 2 dos adicionais', () => {
    const soJantar = dados();
    expect(paginas(soJantar).filter((p) => p.tipo === 'cardapio').map((p) => p.chave)).toEqual(['cardapio-1']);
    expect(foto(mostrar(soJantar, 'cardapio-1'), 'Foto de Jantar')).toBe(doCardapio('Jantar franco-americano'));
    // Nenhuma foto some do modelo porque o cardápio não usa a página dela
    expect(FOTOS_DO_MODELO_01.cardapio.map((uma) => uma.pagina)).toEqual([
      'Bebidas',
      'Coquetel volante',
      'Jantar franco-americano',
      'Sobremesa',
      'Lanche da madrugada',
      'Mesa de saída',
    ]);
    expect(FOTOS_DO_MODELO_01.adicionais.map((uma) => uma.pagina)).toEqual(['Ilha gastronômica', 'Bar de coquetéis']);
    const todas = [...FOTOS_DO_MODELO_01.cardapio, ...FOTOS_DO_MODELO_01.adicionais].map((uma) => uma.foto);
    expect(new Set(todas).size).toBe(8);
    for (const uma of todas) expect(uma).toMatch(/\.jpg$/);
  });

  it('a página que entra depois recebe a foto que é dela: "Doces" usa a da Sobremesa', () => {
    const d = dados({ momentos: [momento('Jantar', [['Massas', ['Nhoque']]]), momento('Doces', [['Doces', ['Brownie']]])] });
    expect(paginas(d).filter((p) => p.tipo === 'cardapio')).toHaveLength(2);
    expect(foto(mostrar(d, 'cardapio-1'), 'Foto de Jantar')).toBe(doCardapio('Jantar franco-americano'));
    expect(foto(mostrar(d, 'cardapio-2'), 'Foto de Doces')).toBe(doCardapio('Sobremesa'));
  });

  it('um título que não é de nenhuma foto recebe a primeira foto do cardápio que ninguém usou, na ordem do modelo (decisão da dona de 02/10/2026)', () => {
    const d = dados({
      momentos: [
        momento('Ilha de massas', [['Massas', ['Nhoque']]]),
        momento('Jantar', [['Carnes', ['Medalhão']]]),
        momento('Doces', [['Doces', ['Brownie']]]),
        momento('Estação de risotos', [['Risotos', ['Risoto de aspargos']]]),
      ],
    });
    // Jantar e Doces ficam com as deles; as livres, em ordem, são Bebidas e Coquetel volante
    expect(foto(mostrar(d, 'cardapio-1'), 'Foto de Ilha de massas')).toBe(doCardapio('Bebidas'));
    expect(foto(mostrar(d, 'cardapio-2'), 'Foto de Jantar')).toBe(doCardapio('Jantar franco-americano'));
    expect(foto(mostrar(d, 'cardapio-3'), 'Foto de Doces')).toBe(doCardapio('Sobremesa'));
    expect(foto(mostrar(d, 'cardapio-4'), 'Foto de Estação de risotos')).toBe(doCardapio('Coquetel volante'));
    // Nenhum espaço fica com a câmera enquanto o modelo tem foto sobrando
    for (const chave of ['cardapio-1', 'cardapio-4']) expect(mostrar(d, chave).querySelector('.camera-da-foto'), chave).toBeNull();
    const porCampo = modelo01.fotosDoModelo?.(d) ?? {};
    expect(porCampo['momento.Ilha de massas.foto.0']).toBe(doCardapio('Bebidas'));
    expect(porCampo['momento.Estação de risotos.foto.0']).toBe(doCardapio('Coquetel volante'));
  });

  it('a continuação de um momento repete a foto do próprio título (a do modelo, pelo nome), no mesmo campo', () => {
    const muitos = Array.from({ length: 30 }, (_, i) => `Prato ${i + 1}`);
    const d = dados({ momentos: [momento('Jantar', [['Entradas', ['Salada']], ['Pratos', muitos]])] });
    expect(paginas(d).filter((p) => p.tipo === 'cardapio').length).toBeGreaterThanOrEqual(2);
    expect(foto(mostrar(d, 'cardapio-1'), 'Foto de Jantar')).toBe(doCardapio('Jantar franco-americano'));
    const continuacao = mostrar(d, 'cardapio-2');
    expect(foto(continuacao, 'Foto de Jantar')).toBe(doCardapio('Jantar franco-americano'));
    expect(continuacao.querySelector('svg[aria-label="Foto de Jantar"]')).toHaveAttribute('data-campo', 'momento.Jantar.foto.0');
  });

  it('a continuação mostra a foto enviada do título (a 1ª do momento inteiro), no mesmo campo da 1ª página', () => {
    const muitos = Array.from({ length: 30 }, (_, i) => `Prato ${i + 1}`);
    const d = dados({ momentos: [momento('Jantar', [['Entradas', ['Salada']], ['Pratos', muitos]], { fotos: [{ arquivo: 'nhoque.jpg', legenda: '' }] })] });
    const primeira = mostrar(d, 'cardapio-1');
    const continuacao = mostrar(d, 'cardapio-2');
    expect(foto(primeira, 'Foto de Jantar')).toBe('/fotos/nhoque.jpg');
    expect(foto(continuacao, 'Foto de Jantar')).toBe('/fotos/nhoque.jpg');
    expect(continuacao.querySelector('svg[aria-label="Foto de Jantar"]')).toHaveAttribute('data-campo', 'momento.Jantar.foto.0');
    // Clicar na foto da continuação leva ao mesmo campo que o da 1ª página: uma foto só por título
    expect(primeira.querySelector('svg[aria-label="Foto de Jantar"]')?.getAttribute('data-campo')).toBe(continuacao.querySelector('svg[aria-label="Foto de Jantar"]')?.getAttribute('data-campo'));
  });

  it('adicionais: a Ilha gastronômica e o Bar de coquetéis têm cada um a sua foto, em qualquer ordem', () => {
    const [daIlha, doBar] = FOTOS_DO_MODELO_01.adicionais.map((uma) => uma.foto);
    const adicional = (id: string, titulo: string) => ({ id, titulo, descricao: '', foto: null, porPessoa: 'R$ 30,00' });
    const naOrdem = mostrar(dados({ adicionais: { abertura: '', itens: [adicional('ilha', 'Ilha gastronômica'), adicional('bar', 'Bar de coquetéis')] } }), 'adicionais-1');
    expect(foto(naOrdem, 'Foto de Ilha gastronômica')).toBe(daIlha);
    expect(foto(naOrdem, 'Foto de Bar de coquetéis')).toBe(doBar);
    const trocados = mostrar(dados({ adicionais: { abertura: '', itens: [adicional('bar', 'Bar de coquetéis'), adicional('ilha', 'Ilha gastronômica')] } }), 'adicionais-1');
    expect(foto(trocados, 'Foto de Bar de coquetéis')).toBe(doBar);
    expect(foto(trocados, 'Foto de Ilha gastronômica')).toBe(daIlha);
  });

  it('o modelo diz ao editor a foto de cada espaço pelo campo (é a mesma que a página mostra)', () => {
    const d = dados({ momentos: [momento('Jantar', [['Massas', ['Nhoque']]]), momento('Doces', [['Doces', ['Brownie']]])] });
    const porCampo = modelo01.fotosDoModelo?.(d) ?? {};
    expect(porCampo['foto.capa']).toBe(FOTOS_DO_MODELO_01.espacos.capa);
    expect(porCampo['foto.saudacao3']).toBe(FOTOS_DO_MODELO_01.espacos.saudacao3);
    expect(porCampo['momento.Jantar.foto.0']).toBe(doCardapio('Jantar franco-americano'));
    expect(porCampo['momento.Doces.foto.0']).toBe(doCardapio('Sobremesa'));
    expect(porCampo['adicional.ilha.foto']).toBe(FOTOS_DO_MODELO_01.adicionais[0].foto);
    expect(Object.keys(porCampo)).toHaveLength(8 + 2 + 1);
    // Um título sem nome parecido recebe a primeira foto livre, na ordem do modelo (Bebidas), e também entra na lista
    const comEstranho = modelo01.fotosDoModelo?.(dados({ momentos: [...d.momentos, momento('Estação de risotos', [['Risotos', ['Risoto']]])] })) ?? {};
    expect(comEstranho['momento.Estação de risotos.foto.0']).toBe(doCardapio('Bebidas'));
    expect(Object.keys(comEstranho)).toHaveLength(8 + 3 + 1);
  });
});

describe('Modelo 01 — página "só listas" e texturas', () => {
  const conteudo = (pagina: HTMLElement) => pagina.querySelector('.m01-conteudo') as HTMLElement;
  const bebidas = (extras: Partial<MomentoNaProposta> = {}) => momento('Bebidas', [['Sem álcool', ['Suco']], ['Com álcool', ['Vinho']]], extras);

  it('duas partes sem frase nem descrição: a página "só listas", com os títulos das partes sem o sublinhado', () => {
    const pagina = mostrar(dados({ momentos: [bebidas({ observacao: 'Bebidas do cliente.' })] }), 'cardapio-1');
    expect(conteudo(pagina)).toHaveClass('m01-com-titulos', 'm01-so-listas');
    expect([...pagina.querySelectorAll('.m01-titulo-da-parte')].map((h) => h.textContent)).toEqual(['Sem álcool', 'Com álcool']);
    expect(pagina.querySelector('.m01-sublinhado')).toBeNull();
  });

  it('com descrição ou com frase de destaque, não é "só listas": cada título de parte tem o sublinhado', () => {
    for (const extras of [{ descricao: 'Servidas durante toda a festa.' }, { chamada: 'Um brinde' }]) {
      const pagina = mostrar(dados({ momentos: [bebidas(extras)] }), 'cardapio-1');
      expect(conteudo(pagina)).toHaveClass('m01-com-titulos');
      expect(conteudo(pagina)).not.toHaveClass('m01-so-listas');
      expect(pagina.querySelectorAll('.m01-titulo-da-parte')).toHaveLength(2);
      expect(pagina.querySelectorAll('.m01-sublinhado')).toHaveLength(2);
    }
  });

  it('uma lista só, sem frase nem descrição, continua a lista única (não vira "só listas")', () => {
    const pagina = mostrar(dados(), 'cardapio-1');
    expect(conteudo(pagina)).toHaveClass('m01-lista-unica');
    expect(conteudo(pagina)).not.toHaveClass('m01-so-listas');
  });

  it('a continuação de um momento "só listas" continua "só listas", mesmo com uma parte só na página', () => {
    const muitos = Array.from({ length: 30 }, (_, i) => `Bebida ${i + 1}`);
    const d = dados({ momentos: [momento('Bebidas', [['Sem álcool', ['Suco']], ['Com álcool', muitos]])] });
    const continuacao = mostrar(d, 'cardapio-2');
    expect(conteudo(continuacao)).toHaveClass('m01-so-listas');
    expect(continuacao.querySelector('.m01-sublinhado')).toBeNull();
  });

  it('na conta do que cabe, os itens da página "só listas" são maiores (linha de 8,76 mm) que os das outras páginas com títulos (6,85 mm)', () => {
    const { ocupa } = LEIAUTE_CARDAPIO_01;
    const soListas = bebidas();
    const comDescricao = bebidas({ descricao: 'Servidas durante toda a festa.' });
    const suco = soListas.partes[0].itens[0];
    expect(ocupa.item(suco, soListas)).toBeCloseTo(8.76, 5);
    expect(ocupa.item(suco, comDescricao)).toBeCloseTo(6.85, 5);
    // Mais espaço entre as partes (20 mm em vez de 13,6); a primeira parte não leva o espaço de cima
    const [primeira, segunda] = soListas.partes;
    expect(ocupa.parte(segunda, soListas, false) - ocupa.parte(primeira, soListas, true)).toBeCloseTo(20, 5);
    expect(ocupa.parte(segunda, comDescricao, false) - ocupa.parte(primeira, comDescricao, true)).toBeCloseTo(13.6, 5);
  });

  it('as texturas dos cantos são as imagens do arquivo da Regra 3, fora da leitura de tela', () => {
    const texturas = (chave: string) => [...mostrar(dados(), chave).querySelectorAll('img[aria-hidden="true"]')] as HTMLImageElement[];
    const daSaudacao = texturas('saudacao');
    const doEvento = texturas('evento');
    expect(daSaudacao).toHaveLength(1);
    expect(doEvento).toHaveLength(2);
    for (const textura of [...daSaudacao, ...doEvento]) {
      expect(textura).toHaveAttribute('alt', '');
      expect(textura.getAttribute('src')).toMatch(/textura-.*\.png$/);
    }
    // Três cantos, três imagens: alto à esquerda (Saudação), alto à direita e baixo à esquerda (O evento)
    expect(new Set([...daSaudacao, ...doEvento].map((textura) => textura.getAttribute('src'))).size).toBe(3);
    expect(daSaudacao[0].style.left).toBe('0mm');
    expect(doEvento.map((textura) => [textura.style.left, textura.style.top])).toEqual([
      ['177.6mm', '0mm'],
      ['0mm', '215mm'],
    ]);
    // A página de cardápio leva a de baixo à esquerda, a mesma de O evento
    const noCardapio = texturas('cardapio-1');
    expect(noCardapio.map((textura) => textura.getAttribute('src'))).toEqual([doEvento[1].getAttribute('src')]);
  });

  it('investimento: sem forma de pagamento, nem o rótulo aparece (16/10/2026)', () => {
    const sem = mostrar(dados({ investimento: { ...dados().investimento, formaPagamento: '' } }), 'investimento');
    expect(sem.textContent).not.toMatch(/Forma de pagamento/);
    const com = mostrar(dados({ investimento: { ...dados().investimento, formaPagamento: '30% no contrato' } }), 'investimento');
    expect(com.textContent).toMatch(/Forma de pagamento/);
  });
});
