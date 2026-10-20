import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DadosProposta, MomentoNaProposta } from '@/proposta/nucleo/dados';
import { paginarCardapio } from '@/proposta/nucleo/paginacao';
import { EXEMPLO_02 } from '@/test/proposta/exemplos/exemplo-02';
import { FolhaDaPagina } from '@/proposta/modelos/comum/previa';
import { larguraDoTexto } from '@/proposta/modelos/comum/larguras';
import { ALTURA_DO_PAINEL_ALTO, espacosDaColagem, LEIAUTE_EVENTO, LEIAUTE_PAGINA_INTEIRA, LEIAUTE_PAINEIS, PaginaInteira, tamanhoDoSerifado, tamanhoDoTituloAMao } from '@/proposta/modelos/modelo-02/cardapio';
import { FOTOS_DO_MODELO_02 } from '@/proposta/modelos/modelo-02/fotos';
import { modelo02 } from '@/proposta/modelos/modelo-02/index';
import { estiloDaFormaDePagamento, tamanhoDosRotulos } from '@/proposta/modelos/modelo-02/paginas';
import { PAINEL, tamanhoDoTituloDoPainel } from '@/proposta/modelos/modelo-02/pecas';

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

const itens = (quantos: number, prefixo = 'Item') => Array.from({ length: quantos }, (_, i) => `${prefixo} ${i + 1}`);

/** Momentos de uma parte, com um item cada: M1, M2… */
const momentos = (quantos: number) => Array.from({ length: quantos }, (_, i) => momento(`M${i + 1}`, [['Parte', [`Prato ${i + 1}`]]]));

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
    momentos: [momento('Coquetel', [['Salgados', ['Coxinha']]]), momento('Jantar', [['Massas', ['Nhoque']]])],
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

const paginas = (d: DadosProposta) => modelo02.paginas(d, apoio);

function mostrar(d: DadosProposta, chave: string) {
  const pagina = paginas(d).find((p) => p.chave === chave);
  if (!pagina) throw new Error(`sem a página ${chave}`);
  return render(<FolhaDaPagina modelo={modelo02} dados={d} pagina={pagina} />).container;
}

/** Endereço da foto mostrada no espaço com esse rótulo. */
const fotoMostrada = (pagina: HTMLElement, rotulo: string) => pagina.querySelector(`[aria-label="${rotulo}"] image`)?.getAttribute('href');

const textoDo = (pagina: HTMLElement, nome: string) => pagina.querySelector(`[data-campo="${nome}"]`)?.textContent;

/** Resumo da paginação: leiaute de cada página e, por vaga, o momento, se é continuação e quantos itens. */
const paginacao = (lista: MomentoNaProposta[]) =>
  paginarCardapio(lista, modelo02.manifesto.cardapio).map((pagina) => [
    pagina.leiaute,
    pagina.vagas.map((vaga) => [vaga.momento.titulo, vaga.continuacao, vaga.momento.partes.flatMap((parte) => parte.itens).length]),
  ]);

describe('Modelo 02 — páginas', () => {
  it('segue a ordem do modelo: capa, o evento (com o 1º momento), cardápio, investimento e adicionais, sobre nós', () => {
    expect(paginas(EXEMPLO_02).map((p) => [p.chave, p.tipo, p.titulo])).toEqual([
      ['capa', 'capa', 'Capa'],
      ['evento', 'evento', 'O evento'],
      ['cardapio-1', 'cardapio', 'Cardápio 1'],
      ['cardapio-2', 'cardapio', 'Cardápio 2'],
      ['cardapio-3', 'cardapio', 'Cardápio 3'],
      ['investimento', 'investimento', 'Investimento e adicionais'],
      ['sobreNos', 'sobreNos', 'Sobre nós'],
    ]);
  });

  it('não tem história, saudação nem contracapa, mesmo com os textos ligados', () => {
    const chaves = paginas(dados()).map((p) => p.chave);
    expect(chaves).toEqual(['capa', 'evento', 'cardapio-1', 'investimento', 'sobreNos']);
    expect(modelo02.manifesto.opcionais).not.toContain('historia');
    expect(modelo02.manifesto.opcionais).not.toContain('saudacao');
    // Desativar o que o modelo não tem não muda nada
    expect(paginas(dados({ desligadas: ['historia', 'saudacao'] })).map((p) => p.chave)).toEqual(chaves);
  });

  it('páginas ativas e desativadas: capa, investimento e sobre nós saem quando desativadas e voltam quando ativadas', () => {
    expect(modelo02.manifesto.opcionais).toEqual(['capa', 'investimento', 'adicionais', 'sobreNos']);
    const todas = paginas(dados()).map((p) => p.chave);
    for (const tipo of ['capa', 'investimento', 'sobreNos']) {
      expect(paginas(dados({ desligadas: [tipo] })).map((p) => p.chave)).toEqual(todas.filter((chave) => chave !== tipo));
    }
    expect(paginas(dados({ desligadas: [] })).map((p) => p.chave)).toEqual(todas);
    expect(paginas(dados({ desligadas: ['capa', 'investimento', 'adicionais', 'sobreNos'] })).map((p) => p.chave)).toEqual(['evento', 'cardapio-1']);
  });

  it('a página O evento leva o 1º título do cardápio: fica mesmo na lista das desativadas, e as do cardápio também', () => {
    expect(modelo02.manifesto.opcionais).not.toContain('evento');
    const todas = paginas(dados()).map((p) => p.chave);
    const d = dados({ desligadas: ['evento', 'cardapio'] });
    expect(paginas(d).map((p) => p.chave)).toEqual(todas);
    const evento = mostrar(d, 'evento');
    expect(textoDo(evento, 'evento.cliente')).toBe('Cliente: Ana');
    expect(within(evento).getByText('Coxinha')).toBeInTheDocument();
  });

  it('a página O evento existe mesmo sem momentos, só com os dados do evento', () => {
    const semMomentos = dados({ momentos: [] });
    expect(paginas(semMomentos).map((p) => p.chave)).toEqual(['capa', 'evento', 'investimento', 'sobreNos']);
    const evento = mostrar(semMomentos, 'evento');
    expect(within(evento).getByText('O evento')).toBeInTheDocument();
    expect(textoDo(evento, 'evento.cliente')).toBe('Cliente: Ana');
    expect(evento.querySelector('[data-campo^="momento."]')).toBeNull();
  });

  // Desde 16/10/2026 só a linha com valor aparece (sem local, vale a cidade).
  it('O evento: os rótulos com o valor na mesma linha, só os preenchidos', () => {
    const evento = mostrar(dados(), 'evento');
    expect([...evento.querySelectorAll('.m02-rotulos > p')].map((p) => p.textContent)).toEqual([
      'Cliente: Ana',
      'Local: São Paulo',
      'Data: 22 de dezembro de 2026',
      'Convidados: 100',
    ]);
    expect(textoDo(evento, 'evento.convidados')).toBe('Convidados: 100');
    const completo = mostrar(dados({ evento: { ...dados().evento, horario: '19:30', horarioFim: '23:00', telefone: '(11) 99999-0000', tipoRecepcao: 'Coquetel' } }), 'evento');
    expect(textoDo(completo, 'evento.horario')).toBe('Horário: 19:30 às 23:00');
    expect(textoDo(completo, 'evento.telefone')).toBe('Telefone: (11) 99999-0000');
    expect(textoDo(completo, 'evento.tipoRecepcao')).toBe('Tipo de recepção: Coquetel');
  });

  it('O evento: valores compridos diminuem os rótulos para caberem antes da foto do 1º momento', () => {
    const evento = {
      ...dados().evento,
      cliente: 'Ana Carolina Ferreira e Rafael Augusto Mendes',
      local: 'Espaço Villa Toscana, Rodovia Dom Pedro I, km 128, Campinas',
      tipoRecepcao: 'Coquetel volante e jantar',
      email: 'ana.carolina.ferreira@gmail.com',
      cerimonial: 'Assessoria Momentos Especiais',
    };
    const rotulos = (d: DadosProposta) => mostrar(d, 'evento').querySelector('.m02-rotulos') as HTMLElement;
    const pt = parseFloat(rotulos(dados({ evento })).style.fontSize);
    expect([12, 10.5]).toContain(pt);
    // Com os valores curtos, ou sem momento embaixo, fica no tamanho do modelo (o do estilo).
    expect(rotulos(dados()).style.fontSize).toBe('');
    expect(rotulos(dados({ evento, momentos: [] })).style.fontSize).toBe('');
    expect(tamanhoDosRotulos(['Cliente: Ana'], true)).toBe(13.8);
  });

  it('capa: "proposta", o nome do buffet e a data do evento; sem data, a linha fica vazia; sem a frase da capa', () => {
    const capa = mostrar(dados(), 'capa');
    expect(within(capa).getByText('proposta')).toBeInTheDocument();
    expect(textoDo(capa, 'buffet.nome')).toBe('Buffet Sabor');
    expect(textoDo(capa, 'evento.data')).toBe('22 de dezembro de 2026');
    expect(capa.querySelector('[data-campo="capa.frase"]')).toBeNull();
    expect(within(capa).queryByText(/Muito mais que comida/)).toBeNull();
    const semData = dados({ evento: { ...dados().evento, data: '' } });
    expect(textoDo(mostrar(semData, 'capa'), 'evento.data')).toBe('');
  });

  it('rodapé: o Instagram no lugar do site do modelo e o telefone, em todas as páginas menos a capa', () => {
    const d = dados();
    for (const pagina of paginas(d)) {
      const folha = mostrar(d, pagina.chave);
      if (pagina.chave === 'capa') {
        expect(folha.querySelector('[data-campo="buffet.instagram"]')).toBeNull();
      } else {
        expect(textoDo(folha, 'buffet.instagram')).toBe('@sabor');
        expect(textoDo(folha, 'buffet.telefone')).toBe('(11) 1234-5678');
      }
    }
  });

  it('sem logo, o espaço fica vazio; com logo, aparece na capa, em O evento e no Sobre nós', () => {
    expect(within(mostrar(dados(), 'capa')).queryByAltText('Logo')).toBeNull();
    const comLogo = dados({ buffet: { ...dados().buffet, logo: 'logo.png' } });
    for (const chave of ['capa', 'evento', 'sobreNos']) {
      expect(within(mostrar(comLogo, chave)).getByAltText('Logo')).toHaveAttribute('src', '/fotos/logo.png');
    }
    expect(within(mostrar(comLogo, 'cardapio-1')).queryByAltText('Logo')).toBeNull();
  });

  it('modelo escuro: é um logo só (decisão da dona de 06/10/2026), o mesmo das páginas claras, na capa, em O evento e em Sobre nós', () => {
    const d = dados({ buffet: { ...dados().buffet, logo: 'unico.png' } });
    expect(d.buffet).not.toHaveProperty('logoEscuro');
    for (const chave of ['capa', 'evento', 'sobreNos']) {
      const logos = within(mostrar(d, chave)).getAllByAltText('Logo');
      expect(logos, chave).toHaveLength(1);
      expect(logos[0], chave).toHaveAttribute('src', '/fotos/unico.png');
    }
  });

  it('usa as cores escolhidas no lugar das do modelo', () => {
    const folha = mostrar(dados({ cores: { fundo: '#000000' } }), 'capa').querySelector('.folha') as HTMLElement;
    expect(folha.style.getPropertyValue('--cor-fundo')).toBe('#000000');
    expect(folha.style.getPropertyValue('--cor-destaque')).toBe('#bf9056');
    expect(folha.style.getPropertyValue('--cor-titulo')).toBe('#ffd9b6');
    expect(folha.style.getPropertyValue('--cor-texto')).toBe('#ffffff');
  });

  it('marca as fotos do modelo com o campo do editor', () => {
    const d = dados({ capa: { frase: '', foto: 'capa.png' }, fotos: { evento: 'evento.png', investimento: 'inv.png', sobreNos: 'sobre.png' } });
    const imagem = (chave: string, campo: string) => mostrar(d, chave).querySelector(`[data-campo="${campo}"] image`)?.getAttribute('href');
    expect(imagem('capa', 'foto.capa')).toBe('/fotos/capa.png');
    expect(imagem('evento', 'foto.evento')).toBe('/fotos/evento.png');
    expect(imagem('investimento', 'foto.investimento')).toBe('/fotos/inv.png');
    expect(imagem('sobreNos', 'foto.sobreNos')).toBe('/fotos/sobre.png');
  });
});

describe('Modelo 02 — cardápio', () => {
  it('o cardápio do arquivo da Regra 3 pagina como no original', () => {
    expect(paginacao(EXEMPLO_02.momentos)).toEqual([
      ['evento', [['Coquetel volante', false, 8]]],
      ['pagina', [['Ilha Gastronômica', false, 7]]],
      ['paineis', [['Jantar', false, 5], ['Sobremesas', false, 4]]],
      ['paineis', [['Saida', false, 3], ['Bebidas', false, 7]]],
    ]);
  });

  it('o 1º momento vai na página O evento, com a foto redonda, o título e os itens', () => {
    const d = dados({ momentos: [momento('Coquetel', [['Salgados', ['Coxinha', 'Kibe']]], { fotos: [{ arquivo: 'c.png', legenda: '' }] })] });
    const evento = mostrar(d, 'evento');
    expect(textoDo(evento, 'momento.Coquetel.titulo')).toBe('Coquetel');
    expect(evento.querySelector('[data-campo="momento.Coquetel.foto.0"] image')).toHaveAttribute('href', '/fotos/c.png');
    expect([...evento.querySelectorAll('.m02-item')].map((li) => li.textContent)).toEqual(['Coxinha', 'Kibe']);
    expect(evento.querySelector('.m02-marcador')).toBeNull();
  });

  it('O evento leva 8 itens; os outros continuam na página inteira, com o título repetido e as fotos seguintes do momento', () => {
    const coquetel = momento('Coquetel', [['Salgados', itens(10)]], { fotos: [{ arquivo: 'c.png', legenda: '' }, { arquivo: 'd.png', legenda: '' }] });
    expect(paginacao([coquetel])).toEqual([
      ['evento', [['Coquetel', false, 8]]],
      ['pagina', [['Coquetel', true, 2]]],
    ]);
    const continuacao = mostrar(dados({ momentos: [coquetel] }), 'cardapio-1');
    expect([...continuacao.querySelectorAll('[data-campo="momento.Coquetel.titulo"]')]).toHaveLength(2);
    expect(within(continuacao).getByText('Item 10')).toBeInTheDocument();
    // A colagem da continuação usa as fotos 2 a 6 do momento (a 1ª ficou na página O evento); a 2ª foi enviada, as outras são da colagem do modelo
    expect([...continuacao.querySelectorAll('[data-campo^="momento.Coquetel.foto."]')].map((foto) => foto.getAttribute('data-campo'))).toEqual(
      [1, 2, 3, 4, 5].map((n) => `momento.Coquetel.foto.${n}`),
    );
    expect(fotoMostrada(continuacao, 'Foto 2 de Coquetel')).toBe('/fotos/d.png');
    expect(fotoMostrada(continuacao, 'Foto 3 de Coquetel')).toBe(FOTOS_DO_MODELO_02.colagem[1]);
    expect(fotoMostrada(continuacao, 'Foto 6 de Coquetel')).toBe(FOTOS_DO_MODELO_02.colagem[4]);
    expect(continuacao.querySelector('.camera-da-foto')).toBeNull();
  });

  it('um título só, que corre por várias páginas: a colagem na página inteira e, nos painéis, as fotos do arquivo que sobraram, pela ordem', () => {
    const jantar = momento('Jantar', [['Pratos', itens(60)]]);
    expect(paginacao([jantar]).map(([leiaute]) => leiaute)).toEqual(['evento', 'pagina', 'paineis', 'paineis']);
    const padroes = modelo02.fotosDoModelo?.(dados({ momentos: [jantar] })) ?? {};
    const de = (pagina: string) => FOTOS_DO_MODELO_02.cardapio.find((f) => f.pagina === pagina)?.foto;
    // Página O evento: pelo nome; página inteira: a colagem; painéis: as que sobram, na ordem do arquivo
    expect(padroes['momento.Jantar.foto.0']).toBe(de('Jantar'));
    expect([1, 2, 3, 4, 5].map((n) => padroes[`momento.Jantar.foto.${n}`])).toEqual([...FOTOS_DO_MODELO_02.colagem]);
    expect([6, 7, 8, 9].map((n) => padroes[`momento.Jantar.foto.${n}`])).toEqual([de('Coquetel volante'), de('Sobremesas'), de('Saída'), de('Bebidas')]);
    const inteira = mostrar(dados({ momentos: [jantar] }), 'cardapio-1');
    expect(fotoMostrada(inteira, 'Foto 2 de Jantar')).toBe(FOTOS_DO_MODELO_02.colagem[0]);
    const paineis = mostrar(dados({ momentos: [jantar] }), 'cardapio-2');
    expect(fotoMostrada(paineis, 'Foto 7 de Jantar')).toBe(de('Coquetel volante'));
    expect(fotoMostrada(paineis, 'Foto 8 de Jantar')).toBe(de('Sobremesas'));
    const ultima = mostrar(dados({ momentos: [jantar] }), 'cardapio-3');
    expect(fotoMostrada(ultima, 'Foto 9 de Jantar')).toBe(de('Saída'));
    expect(fotoMostrada(ultima, 'Foto 10 de Jantar')).toBe(de('Bebidas'));
  });

  it('na página inteira cabem 8 itens de uma linha; nos painéis, 12 itens seguidos de um momento de uma parte', () => {
    expect(paginacao([momento('A', [['P', ['x']]]), momento('B', [['P', itens(9)]])])[1]).toEqual(['pagina', [['B', false, 8]]]);
    const painel = paginacao([...momentos(2), momento('C', [['P', itens(13)]])]);
    expect(painel[2]).toEqual(['paineis', [['C', false, 12], ['C', true, 1]]]);
  });

  it('a descrição do 1º momento fica no fim da lista, em O evento, e ocupa o lugar de itens', () => {
    const com = momento('Coquetel', [['Salgados', itens(8)]], { descricao: 'Servido em bandejas pelos nossos atendentes.' });
    expect(paginacao([com])).toEqual([
      ['evento', [['Coquetel', false, 6]]],
      ['pagina', [['Coquetel', true, 2]]],
    ]);
    const lista = mostrar(dados({ momentos: [com] }), 'evento').querySelector('.m02-lista-evento') as HTMLElement;
    expect(lista.lastElementChild).toHaveAttribute('data-campo', 'momento.Coquetel.descricao');
  });

  it('página inteira: colagem de 4 fotos e 1 embaixo, do momento; título serifado e à mão; descrição à esquerda', () => {
    const fotos = ['a', 'b', 'c', 'd', 'e'].map((arquivo) => ({ arquivo: `${arquivo}.png`, legenda: '' }));
    const ilha = momento('Ilha', [['Pães', ['Focaccia']]], { titulo: 'Ilha Gastronômica', descricao: 'Sabores que se encontram.', fotos });
    const pagina = mostrar(dados({ momentos: [momento('Coquetel', [['Salgados', ['Coxinha']]]), ilha] }), 'cardapio-1');
    expect([0, 1, 2, 3, 4].map((n) => pagina.querySelector(`[data-campo="momento.Ilha.foto.${n}"] image`)?.getAttribute('href'))).toEqual([
      '/fotos/a.png',
      '/fotos/b.png',
      '/fotos/c.png',
      '/fotos/d.png',
      '/fotos/e.png',
    ]);
    expect(modelo02.manifesto.cardapio.map((leiaute) => [leiaute.id, leiaute.fotos])).toEqual([
      ['evento', 1],
      ['pagina', 5],
      ['paineis', 1],
    ]);
    expect(pagina.querySelector('.m02-titulo-serifado')).toHaveTextContent('Ilha Gastronômica');
    expect(pagina.querySelector('.m02-titulo-a-mao')).toHaveTextContent('Ilha Gastronômica');
    expect(textoDo(pagina, 'momento.Ilha.descricao')).toBe('Sabores que se encontram.');
    expect(pagina.querySelector('.m02-lista-pagina [data-campo="momento.Ilha.descricao"]')).toBeNull();
  });

  it('página inteira com o Jantar: a colagem do modelo (as 5 fotos), como para qualquer título dessa página; a foto do Jantar fica para os outros espaços', () => {
    const d = dados({ momentos: [momento('Coquetel', [['Salgados', ['Coxinha']]]), momento('Jantar', [['Massas', ['Nhoque']]]), momento('Doces', [['Doces', ['Brownie']]]), momento('Estacao', [['Risotos', ['Risoto']]], { titulo: 'Estação de risotos' })] });
    const padroes = modelo02.fotosDoModelo?.(d) ?? {};
    const de = (pagina: string) => FOTOS_DO_MODELO_02.cardapio.find((f) => f.pagina === pagina)?.foto;
    expect([0, 1, 2, 3, 4].map((n) => padroes[`momento.Jantar.foto.${n}`])).toEqual([...FOTOS_DO_MODELO_02.colagem]);
    const pagina = mostrar(d, 'cardapio-1');
    const espacos = [...pagina.querySelectorAll('[data-campo^="momento.Jantar.foto."]')] as HTMLElement[];
    expect(espacos.map((e) => e.getAttribute('data-campo'))).toEqual([0, 1, 2, 3, 4].map((n) => `momento.Jantar.foto.${n}`));
    expect(espacos.map((e) => e.querySelector('image')?.getAttribute('href'))).toEqual([...FOTOS_DO_MODELO_02.colagem]);
    expect(pagina.querySelector('.camera-da-foto')).toBeNull();
    // O 5º espaço (a foto de baixo, à esquerda) nas medidas do modelo
    expect([espacos[4].style.left, espacos[4].style.top, espacos[4].style.width, espacos[4].style.height]).toEqual(['0mm', '234.36mm', '84.95mm', '62.64mm']);
    // A foto do Jantar não foi usada na página inteira: sobra para o título sem nome nos painéis (Doces fica com a das Sobremesas)
    expect(padroes['momento.Doces.foto.0']).toBe(de('Sobremesas'));
    expect(padroes['momento.Estacao.foto.0']).toBe(de('Jantar'));
  });

  it('página inteira com a Ilha gastronômica: as 5 fotos da colagem do modelo, nos 4 espaços de cima e no de baixo', () => {
    const d = dados({ momentos: [momento('Coquetel', [['Salgados', ['Coxinha']]]), momento('Ilha', [['Pães', ['Focaccia']]], { titulo: 'Ilha gastronômica' })] });
    const pagina = mostrar(d, 'cardapio-1');
    const espacos = [...pagina.querySelectorAll('[data-campo^="momento.Ilha.foto."]')] as HTMLElement[];
    expect(espacos.map((e) => e.getAttribute('data-campo'))).toEqual([0, 1, 2, 3, 4].map((n) => `momento.Ilha.foto.${n}`));
    expect(espacos.map((e) => e.querySelector('image')?.getAttribute('href'))).toEqual([...FOTOS_DO_MODELO_02.colagem]);
    expect(pagina.querySelector('.camera-da-foto')).toBeNull();
    // Os 4 espaços de cima são os da colagem do modelo (a 1ª grande à esquerda, duas pequenas embaixo dela, a coluna da direita)
    expect(espacos.slice(0, 4).map((e) => [e.style.left, e.style.top, e.style.width, e.style.height])).toEqual([
      ['0mm', '0mm', '128.32mm', '81.53mm'],
      ['0mm', '83.03mm', '57.18mm', '41.37mm'],
      ['58.68mm', '83.03mm', '69.64mm', '41.37mm'],
      ['129.82mm', '0mm', '80.18mm', '124.4mm'],
    ]);
  });

  it('página inteira sem fotos do modelo (padrões próprios): com nenhuma ou uma foto enviada, a área inteira; com duas, as duas colunas; com três, os 4 espaços e o que falta vazio com a câmera', () => {
    const fotos = (quantas: number) => Array.from({ length: quantas }, (_, i) => ({ arquivo: `${i}.png`, legenda: '' }));
    // Sem padrões do modelo para o título, só as fotos enviadas contam na área de cima
    const pagina = (quantas: number) => {
      const estacao = momento('Estacao', [['Risotos', ['Risoto']]], { titulo: 'Estação de risotos', fotos: fotos(quantas) });
      const d = dados({ momentos: [momento('Coquetel', [['Salgados', ['Coxinha']]]), estacao] });
      return render(<PaginaInteira vaga={{ momento: estacao, continuacao: false }} dados={d} apoio={apoio} padroes={{}} />).container;
    };
    const espacos = (p: HTMLElement) => [...p.querySelectorAll('[data-campo^="momento.Estacao.foto."]')] as HTMLElement[];
    const medidas = (e: HTMLElement) => [e.style.left, e.style.top, e.style.width, e.style.height];
    // Nenhuma: o espaço grande vazio (campo 0) e o de baixo, os dois com a câmera
    const nenhuma = espacos(pagina(0));
    expect(nenhuma.map((e) => e.getAttribute('data-campo'))).toEqual(['momento.Estacao.foto.0', 'momento.Estacao.foto.4']);
    expect(medidas(nenhuma[0])).toEqual(['0mm', '0mm', '210mm', '124.4mm']);
    expect(nenhuma[0].getAttribute('aria-label')).toBe('Foto 1 de Estação de risotos');
    expect(nenhuma.every((e) => e.querySelector('.camera-da-foto') !== null && e.querySelector('image') === null)).toBe(true);
    // Uma: a área inteira com ela
    const uma = espacos(pagina(1));
    expect(uma.map((e) => e.getAttribute('data-campo'))).toEqual(['momento.Estacao.foto.0', 'momento.Estacao.foto.4']);
    expect(medidas(uma[0])).toEqual(['0mm', '0mm', '210mm', '124.4mm']);
    expect(uma[0].querySelector('image')).toHaveAttribute('href', '/fotos/0.png');
    // Duas: as duas colunas (128,32 e 80,18 de largura), com as fotos 1 e 2
    const duas = espacos(pagina(2));
    expect(duas.map((e) => e.getAttribute('data-campo'))).toEqual(['momento.Estacao.foto.0', 'momento.Estacao.foto.1', 'momento.Estacao.foto.4']);
    expect(duas.slice(0, 2).map(medidas)).toEqual([
      ['0mm', '0mm', '128.32mm', '124.4mm'],
      ['129.82mm', '0mm', '80.18mm', '124.4mm'],
    ]);
    expect(duas.slice(0, 2).map((e) => e.querySelector('image')?.getAttribute('href'))).toEqual(['/fotos/0.png', '/fotos/1.png']);
    // Três: os 4 espaços da colagem; o 4º fica vazio, com a câmera; o de baixo também
    const tres = espacos(pagina(3));
    expect(tres.map((e) => e.getAttribute('data-campo'))).toEqual([0, 1, 2, 3, 4].map((n) => `momento.Estacao.foto.${n}`));
    expect(tres.slice(0, 3).map((e) => e.querySelector('image')?.getAttribute('href'))).toEqual(['/fotos/0.png', '/fotos/1.png', '/fotos/2.png']);
    expect(medidas(tres[3])).toEqual(['129.82mm', '0mm', '80.18mm', '124.4mm']);
    expect(tres[3].querySelector('image')).toBeNull();
    expect(tres[3].querySelector('.camera-da-foto')).not.toBeNull();
    expect(tres[4].querySelector('.camera-da-foto')).not.toBeNull();
    // Com as fotos do modelo (a colagem), a área de cima tem sempre os 4 espaços
    const comColagem = mostrar(dados({ momentos: [momento('Coquetel', [['Salgados', ['Coxinha']]]), momento('Estacao', [['Risotos', ['Risoto']]], { titulo: 'Estação de risotos' })] }), 'cardapio-1');
    expect(espacos(comColagem)).toHaveLength(5);
  });

  it('espacosDaColagem: 0 ou 1 foto → a área inteira (com o campo da que há, ou o 0); 2 → as duas colunas; 3 ou mais → os 4 espaços', () => {
    const area = { x: 0, y: 0, largura: 210, altura: 124.4 };
    expect(espacosDaColagem([])).toEqual([{ n: 0, ...area }]);
    expect(espacosDaColagem([2])).toEqual([{ n: 2, ...area }]);
    expect(espacosDaColagem([0, 3])).toEqual([
      { n: 0, x: 0, y: 0, largura: 128.32, altura: 124.4 },
      { n: 3, x: 129.82, y: 0, largura: 80.18, altura: 124.4 },
    ]);
    expect(espacosDaColagem([0, 1, 2])).toEqual([
      { n: 0, x: 0, y: 0, largura: 128.32, altura: 81.53 },
      { n: 1, x: 0, y: 83.03, largura: 57.18, altura: 41.37 },
      { n: 2, x: 58.68, y: 83.03, largura: 69.64, altura: 41.37 },
      { n: 3, x: 129.82, y: 0, largura: 80.18, altura: 124.4 },
    ]);
    expect(espacosDaColagem([0, 1, 2, 3])).toEqual(espacosDaColagem([0, 1, 2]));
  });

  it('painéis: a continuação de um título recebe a próxima foto do modelo que sobrou, na ordem; quando acabam, a câmera', () => {
    const de = (pagina: string) => FOTOS_DO_MODELO_02.cardapio.find((f) => f.pagina === pagina)?.foto;
    const comJantar = dados({ momentos: [...momentos(2), momento('Jantar', [['Pratos', itens(30)]])] });
    expect(paginacao(comJantar.momentos).slice(2)).toEqual([
      ['paineis', [['Jantar', false, 12], ['Jantar', true, 12]]],
      ['paineis', [['Jantar', true, 6]]],
    ]);
    // M1 (O evento) fica com a 1ª livre (Coquetel volante); Jantar, pelo nome; as continuações, com as seguintes que sobraram
    const padroes = modelo02.fotosDoModelo?.(comJantar) ?? {};
    expect(padroes['momento.M1.foto.0']).toBe(de('Coquetel volante'));
    const paineis = mostrar(comJantar, 'cardapio-2');
    expect(fotoMostrada(paineis, 'Foto de Jantar')).toBe(de('Jantar'));
    expect(fotoMostrada(paineis, 'Foto 2 de Jantar')).toBe(de('Sobremesas'));
    expect(paineis.querySelector('[aria-label="Foto 2 de Jantar"]')).toHaveAttribute('data-campo', 'momento.Jantar.foto.1');
    expect(fotoMostrada(mostrar(comJantar, 'cardapio-3'), 'Foto 3 de Jantar')).toBe(de('Saída'));
    // Um título sem nome parecido com seis vagas de painel: Jantar, Sobremesas, Saída e Bebidas pela ordem; depois, a câmera
    const semNome = dados({ momentos: [...momentos(2), momento('Estacao', [['Risotos', itens(70)]], { titulo: 'Estação de risotos' })] });
    expect(paginacao(semNome.momentos).slice(2).map(([, vagas]) => vagas.length)).toEqual([2, 2, 2]);
    const primeira = mostrar(semNome, 'cardapio-2');
    expect(fotoMostrada(primeira, 'Foto de Estação de risotos')).toBe(de('Jantar'));
    expect(fotoMostrada(primeira, 'Foto 2 de Estação de risotos')).toBe(de('Sobremesas'));
    const segunda = mostrar(semNome, 'cardapio-3');
    expect(fotoMostrada(segunda, 'Foto 3 de Estação de risotos')).toBe(de('Saída'));
    expect(fotoMostrada(segunda, 'Foto 4 de Estação de risotos')).toBe(de('Bebidas'));
    const vazios = mostrar(semNome, 'cardapio-4');
    for (const rotulo of ['Foto 5 de Estação de risotos', 'Foto 6 de Estação de risotos']) {
      expect(fotoMostrada(vazios, rotulo), rotulo).toBeUndefined();
      expect(vazios.querySelector(`[aria-label="${rotulo}"] .camera-da-foto`), rotulo).not.toBeNull();
    }
    const padroesSemNome = modelo02.fotosDoModelo?.(semNome) ?? {};
    expect(padroesSemNome).not.toHaveProperty('momento.Estacao.foto.4');
    expect(padroesSemNome).not.toHaveProperty('momento.Estacao.foto.5');
  });

  it('página de painéis com um título só: o painel e a foto ficam altos (as duas linhas); com dois títulos, a altura normal', () => {
    const d = dados({ momentos: [...momentos(2), momento('Jantar', [['Pratos', itens(30)]])] });
    expect(ALTURA_DO_PAINEL_ALTO).toBeCloseTo(253.89, 6);
    const altura = (el: Element | null) => parseFloat((el as HTMLElement).style.height);
    // Dois títulos (as duas vagas são do Jantar): dois painéis e duas fotos, na altura normal
    const cheia = mostrar(d, 'cardapio-2');
    const paineisNormais = [...cheia.querySelectorAll('.m02-painel')];
    expect(paineisNormais).toHaveLength(2);
    for (const painel of paineisNormais) expect(altura(painel)).toBeCloseTo(PAINEL.altura, 6);
    expect(altura(cheia.querySelector('[aria-label="Foto de Jantar"]'))).toBeCloseTo(PAINEL.altura, 6);
    expect(altura(cheia.querySelector('[aria-label="Foto 2 de Jantar"]'))).toBeCloseTo(PAINEL.altura, 6);
    // Um título só: o painel alto, da linha de cima ao fim da linha de baixo; a foto e a caixa da lista crescem junto
    const sozinha = mostrar(d, 'cardapio-3');
    const [painel] = [...sozinha.querySelectorAll('.m02-painel')];
    expect(sozinha.querySelectorAll('.m02-painel')).toHaveLength(1);
    expect(altura(painel)).toBeCloseTo(ALTURA_DO_PAINEL_ALTO, 6);
    expect((painel as HTMLElement).style.top).toBe('21mm');
    const foto = sozinha.querySelector('[aria-label="Foto 3 de Jantar"]') as HTMLElement;
    expect(altura(foto)).toBeCloseTo(ALTURA_DO_PAINEL_ALTO, 6);
    expect(parseFloat(foto.getAttribute('height') ?? '')).toBeCloseTo(ALTURA_DO_PAINEL_ALTO, 6);
    expect(altura(sozinha.querySelector('.m02-lista-painel')) - altura(cheia.querySelector('.m02-lista-painel'))).toBeCloseTo(ALTURA_DO_PAINEL_ALTO - PAINEL.altura, 6);
  });

  it('painéis: dois momentos por página, cada um com a sua foto; a última página pode ter um só', () => {
    const d = dados({ momentos: momentos(5).map((m) => ({ ...m, fotos: [{ arquivo: `${m.id}.png`, legenda: '' }] })) });
    expect(paginacao(d.momentos).map(([leiaute]) => leiaute)).toEqual(['evento', 'pagina', 'paineis', 'paineis']);
    const cheia = mostrar(d, 'cardapio-2');
    expect(cheia.querySelectorAll('.m02-painel')).toHaveLength(2);
    expect(cheia.querySelector('[data-campo="momento.M4.foto.0"] image')).toHaveAttribute('href', '/fotos/M4.png');
    expect(textoDo(cheia, 'momento.M3.titulo')).toBe('M3');
    expect(mostrar(d, 'cardapio-3').querySelectorAll('.m02-painel')).toHaveLength(1);
  });

  it('painel: títulos das partes só com duas partes ou mais; marcador em todos os itens', () => {
    const bebidas = momento('Bebidas', [['Sem álcool', ['Água', 'Suco']], ['Com álcool', ['Vinho']]]);
    const doces = momento('Doces', [['Doces', ['Brownie', 'Sorvete']]]);
    const pagina = mostrar(dados({ momentos: [...momentos(2), bebidas, doces] }), 'cardapio-2');
    expect([...pagina.querySelectorAll('.m02-titulo-da-parte')].map((h) => h.textContent)).toEqual(['Sem álcool', 'Com álcool']);
    expect(pagina.querySelectorAll('.m02-marcador')).toHaveLength(5);
  });

  it('painel: a observação logo depois dos itens e a descrição no espaço de baixo', () => {
    const bebidas = momento('Bebidas', [['Sem álcool', ['Água']], ['Com álcool', ['Vinho']]], {
      observacao: 'Bebidas alcoólicas são fornecidas pelo cliente.',
      descricao: 'Para brindar.',
    });
    const pagina = mostrar(dados({ momentos: [...momentos(2), bebidas] }), 'cardapio-2');
    const lista = pagina.querySelector('.m02-lista-painel') as HTMLElement;
    expect([...lista.children].map((el) => el.className.replace('m02-', ''))).toEqual(['parte', 'parte', 'observacao', 'espaco', 'descricao-no-painel', 'espaco']);
  });

  it('a continuação de um momento com várias partes repete o título da parte', () => {
    const jantar = momento('Jantar', [['Entradas', ['Salada']], ['Pratos', itens(20, 'Prato')]]);
    const d = dados({ momentos: [...momentos(2), jantar] });
    // 1ª vaga: Entradas (1) + 9 pratos; 2ª vaga: os 11 pratos que faltam, com o título "Pratos" repetido.
    expect(paginacao(d.momentos)[2]).toEqual(['paineis', [['Jantar', false, 10], ['Jantar', true, 11]]]);
    const pagina = mostrar(d, 'cardapio-2');
    expect([...pagina.querySelectorAll('.m02-titulo-da-parte')].map((h) => h.textContent)).toEqual(['Entradas', 'Pratos', 'Pratos']);
  });

  it('um título comprido diminui para caber no painel', () => {
    expect(tamanhoDoTituloDoPainel('Jantar')).toBe(46);
    expect(tamanhoDoTituloDoPainel('Jantar franco-americano')).toBeLessThan(46);
    const longo = momento('Jantar', [['Pratos', ['Risoto']]], { titulo: 'Jantar franco-americano' });
    const titulo = mostrar(dados({ momentos: [...momentos(2), longo] }), 'cardapio-2').querySelector('[data-campo="momento.Jantar.titulo"]') as HTMLElement;
    expect(parseFloat(titulo.style.fontSize)).toBeLessThan(46);
  });

  it('um título à mão com uma palavra que não cabe (Almoço/Jantar) diminui até caber, em O evento e na página inteira', () => {
    expect(tamanhoDoTituloAMao('Coquetel volante', 85)).toBe(52);
    const pt = tamanhoDoTituloAMao('Almoço/Jantar', 85);
    expect(pt).toBeLessThan(52);
    expect(larguraDoTexto('Almoço/Jantar', 'Ms Madi 400', pt)).toBeLessThanOrEqual(85);

    const d = dados({ momentos: [momento('A', [['P', ['x']]], { titulo: 'Almoço/Jantar' }), momento('B', [['P', ['y']]], { titulo: 'Almoço/Jantar' })] });
    const tamanho = (pagina: string, id: string) =>
      (mostrar(d, pagina).querySelector(`h2.m02-titulo-a-mao[data-campo="momento.${id}.titulo"]`) as HTMLElement).style.fontSize;
    expect(parseFloat(tamanho('evento', 'A'))).toBeLessThan(52);
    expect(parseFloat(tamanho('cardapio-1', 'B'))).toBeLessThan(52);
    // Os títulos que cabem ficam no tamanho do modelo (o do estilo).
    expect((mostrar(dados(), 'evento').querySelector('h2.m02-titulo-a-mao') as HTMLElement).style.fontSize).toBe('');
  });

  it('o título serifado da página inteira diminui quando uma palavra não cabe (ACOMPANHAMENTOS)', () => {
    expect(tamanhoDoSerifado('Almoço/Jantar')).toBe(23.8);
    expect(tamanhoDoSerifado('Toppings / acompanhamentos')).toBeLessThan(23.8);
    const d = dados({ momentos: [momento('A', [['P', ['x']]]), momento('B', [['P', ['y']]], { titulo: 'Toppings / acompanhamentos' })] });
    const serifado = mostrar(d, 'cardapio-1').querySelector('h2.m02-titulo-serifado') as HTMLElement;
    expect(parseFloat(serifado.style.fontSize)).toBe(tamanhoDoSerifado('Toppings / acompanhamentos'));
  });

  it('um título à mão de 3 linhas desce a lista em O evento e na página inteira', () => {
    const curto = momento('Curto', [['P', ['x']]], { titulo: 'Coquetel volante' });
    const longo = momento('Longo', [['P', ['x']]], { titulo: 'Jantar franco-americano com massas' });
    for (const leiaute of [LEIAUTE_EVENTO, LEIAUTE_PAGINA_INTEIRA]) {
      expect(leiaute.ocupa.cabecalho(curto, false)).toBe(0);
      expect(leiaute.ocupa.cabecalho(longo, false)).toBeGreaterThan(20);
    }
    expect(LEIAUTE_PAINEIS.ocupa.cabecalho(longo, false)).toBe(0);
  });

  it('mostra os selos do item como ícones e a descrição do item embaixo do nome', () => {
    const d = dados({ momentos: [momento('Coquetel', [['Salgados', ['Coxinha']]])] });
    d.momentos[0].partes[0].itens[0].selos = ['veggie', 'semGluten'];
    d.momentos[0].partes[0].itens[0].descricao = 'com catupiry';
    const evento = mostrar(d, 'evento');
    expect(within(evento).getByRole('img', { name: 'Veggie' })).toBeInTheDocument();
    expect(within(evento).getByRole('img', { name: 'Sem glúten' })).toBeInTheDocument();
    expect(evento.querySelector('[data-campo="item.Coquetel-0-0"] .m02-item-descricao')).toHaveTextContent('com catupiry');
  });
});

describe('Modelo 02 — horário e frase de destaque (decisão da dona)', () => {
  const HORARIO = 'Das 18h às 19h20';
  const CHAMADA = 'O momento mais esperado da festa!';
  /** Momento de uma parte com horário e frase de destaque. */
  const comExtras = (id: string, titulo: string, extras: Partial<MomentoNaProposta> = { horario: HORARIO, chamada: CHAMADA }) =>
    momento(id, [['Parte', ['Prato']]], { titulo, ...extras });
  /** O que vem logo depois do título à mão: classes dos irmãos seguintes. */
  const depoisDoTitulo = (pagina: HTMLElement, id: string) => {
    const titulo = pagina.querySelector(`h2.m02-titulo-a-mao[data-campo="momento.${id}.titulo"]`) as HTMLElement;
    const irmaos: string[] = [];
    for (let el = titulo.nextElementSibling; el; el = el.nextElementSibling) irmaos.push(el.getAttribute('data-campo') ?? el.className);
    return irmaos;
  };

  it('O evento: logo depois do título, à esquerda, antes da lista; vazios não aparecem', () => {
    const evento = mostrar(dados({ momentos: [comExtras('Coquetel', 'Coquetel volante')] }), 'evento');
    expect(depoisDoTitulo(evento, 'Coquetel')).toEqual(['momento.Coquetel.horario', 'momento.Coquetel.chamada']);
    expect(textoDo(evento, 'momento.Coquetel.horario')).toBe(HORARIO);
    expect(textoDo(evento, 'momento.Coquetel.chamada')).toBe(CHAMADA);
    expect(evento.querySelector('.m02-horario')).not.toHaveClass('m02-centrado');
    // O bloco do título vem antes da lista.
    const cabeca = evento.querySelector('h2.m02-titulo-a-mao')?.parentElement as HTMLElement;
    expect(cabeca.nextElementSibling).toHaveClass('m02-lista-evento');
    const semExtras = mostrar(dados({ momentos: [comExtras('Coquetel', 'Coquetel volante', {})] }), 'evento');
    expect(semExtras.querySelector('.m02-horario, .m02-chamada')).toBeNull();
    expect(depoisDoTitulo(semExtras, 'Coquetel')).toEqual([]);
  });

  it('O evento: o custo conta as linhas novas; com título de uma linha, elas usam a 2ª linha reservada', () => {
    const custo = (titulo: string, extras: Partial<MomentoNaProposta>) => LEIAUTE_EVENTO.ocupa.cabecalho(comExtras('M', titulo, extras), false);
    // Título de 2 linhas: 3,14 mm + 1 linha de 5,79 (horário); 3,14 + 1 linha de 7,8 (frase de destaque).
    expect(custo('Coquetel volante', {})).toBe(0);
    expect(custo('Coquetel volante', { horario: HORARIO })).toBeCloseTo(3.14 + 5.79, 6);
    expect(custo('Coquetel volante', { chamada: CHAMADA })).toBeCloseTo(3.14 + 7.8, 6);
    expect(custo('Coquetel volante', { horario: HORARIO, chamada: CHAMADA })).toBeCloseTo(3.14 + 5.79 + 3.14 + 7.8, 6);
    expect(custo('Coquetel volante', { horario: 'Das 19h30 às 21h\nCom 1 hora e meia de duração' })).toBeCloseTo(3.14 + 2 * 5.79, 6);
    // Título de 1 linha: os dois cabem na 2ª linha reservada (22,13 mm) e a lista não desce.
    expect(custo('Jantar', { horario: HORARIO, chamada: CHAMADA })).toBe(0);
    // Com o horário, o coquetel do modelo (8 itens) deixa o último para a página seguinte.
    const coquetel = EXEMPLO_02.momentos[0];
    expect(paginacao([{ ...coquetel, horario: HORARIO }])).toEqual([
      ['evento', [['Coquetel volante', false, 7]]],
      ['pagina', [['Coquetel volante', true, 1]]],
    ]);
  });

  it('página inteira: logo depois do título à mão, antes da lista; vazios não aparecem; o custo conta as linhas', () => {
    const ilha = comExtras('Ilha', 'Ilha Gastronômica');
    const pagina = mostrar(dados({ momentos: [momentos(1)[0], ilha] }), 'cardapio-1');
    expect(depoisDoTitulo(pagina, 'Ilha')).toEqual(['momento.Ilha.horario', 'momento.Ilha.chamada']);
    expect(pagina.querySelector('.m02-horario')).not.toHaveClass('m02-centrado');
    const semExtras = mostrar(dados({ momentos: [momentos(1)[0], comExtras('Ilha', 'Ilha Gastronômica', {})] }), 'cardapio-1');
    expect(semExtras.querySelector('.m02-horario, .m02-chamada')).toBeNull();
    const custo = (titulo: string, extras: Partial<MomentoNaProposta>) => LEIAUTE_PAGINA_INTEIRA.ocupa.cabecalho(comExtras('M', titulo, extras), false);
    expect(custo('Ilha Gastronômica', {})).toBe(0);
    expect(custo('Ilha Gastronômica', { horario: HORARIO })).toBeCloseTo(3.12 + 5.79, 6);
    expect(custo('Ilha Gastronômica', { horario: HORARIO, chamada: CHAMADA })).toBeCloseTo(3.12 + 5.79 + 3.12 + 7.8, 6);
    expect(custo('Jantar', { horario: HORARIO, chamada: CHAMADA })).toBe(0);
  });

  it('painel: o horário centrado e a frase de destaque abrem a lista; vazios não aparecem; o custo conta as linhas', () => {
    const d = dados({ momentos: [...momentos(2), comExtras('Jantar', 'Jantar'), comExtras('Doces', 'Doces', {})] });
    const pagina = mostrar(d, 'cardapio-2');
    const [comLista, semLista] = [...pagina.querySelectorAll('.m02-lista-painel')] as HTMLElement[];
    const abertura = comLista.firstElementChild as HTMLElement;
    expect([...abertura.children].map((el) => el.getAttribute('data-campo'))).toEqual(['momento.Jantar.horario', 'momento.Jantar.chamada']);
    expect(abertura.querySelector('.m02-horario')).toHaveClass('m02-centrado');
    expect(semLista.firstElementChild).toHaveClass('m02-parte');
    expect(semLista.querySelector('.m02-horario, .m02-chamada')).toBeNull();
    const custo = (extras: Partial<MomentoNaProposta>) => LEIAUTE_PAINEIS.ocupa.cabecalho(comExtras('M', 'Jantar', extras), false);
    expect(custo({})).toBe(0);
    expect(custo({ horario: HORARIO })).toBeCloseTo(1.7 + 5.79, 6);
    expect(custo({ chamada: CHAMADA })).toBeCloseTo(1.7 + 7.8, 6);
    expect(custo({ horario: HORARIO, chamada: CHAMADA })).toBeCloseTo(1.7 + 5.79 + 1.7 + 7.8, 6);
    // O jantar do modelo enchia o painel: com o horário, a última parte continua na vaga seguinte.
    const [coquetel, ilha, jantar, ...resto] = EXEMPLO_02.momentos;
    expect(paginacao([coquetel, ilha, { ...jantar, horario: 'Das 19h30 às 21h' }, ...resto])[2]).toEqual([
      'paineis',
      [
        ['Jantar', false, 4],
        ['Jantar', true, 1],
      ],
    ]);
  });

  it('a continuação não repete o horário nem a frase de destaque', () => {
    const coquetel = momento('Coquetel', [['Salgados', itens(10)]], { titulo: 'Coquetel volante', horario: HORARIO, chamada: CHAMADA });
    const d = dados({ momentos: [coquetel] });
    expect(textoDo(mostrar(d, 'evento'), 'momento.Coquetel.horario')).toBe(HORARIO);
    const continuacao = mostrar(d, 'cardapio-1');
    expect(continuacao.querySelector('.m02-horario, .m02-chamada')).toBeNull();
  });
});

describe('Modelo 02 — investimento e adicionais', () => {
  it('investimento e o adicional na mesma página, em painéis; o preço do adicional "por pessoa"', () => {
    const pagina = mostrar(dados(), 'investimento');
    expect(within(pagina).getByText('Investimento')).toBeInTheDocument();
    expect(textoDo(pagina, 'investimento.porPessoa')).toBe('R$ 150,00 por pessoa');
    expect(textoDo(pagina, 'investimento.total')).toBe('R$ 15.000,00 + 15% de encargos fiscais');
    expect(textoDo(pagina, 'investimento.convidados')).toBe('(valor válido para 100 convidados)');
    expect(within(pagina).getByText('Adicionais')).toBeInTheDocument();
    expect(within(pagina).getByText('Ilha gastronômica')).toBeInTheDocument();
    expect(textoDo(pagina, 'adicional.ilha.descricao')).toBe('Sabores');
    expect(textoDo(pagina, 'adicional.ilha.porPessoa')).toBe('R$ 30,00 por pessoa');
    expect(pagina.querySelector('[data-campo="adicional.ilha.foto"]')).not.toBeNull();
    expect(pagina.querySelectorAll('.m02-painel')).toHaveLength(2);
  });

  it('encargos de 0% não aparecem', () => {
    const semImposto = dados({ investimento: { ...dados().investimento, encargosPct: 0 } });
    expect(textoDo(mostrar(semImposto, 'investimento'), 'investimento.total')).toBe('R$ 15.000,00');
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

  it('não mostra a abertura dos adicionais (o modelo não tem)', () => {
    const pagina = mostrar(dados(), 'investimento');
    expect(within(pagina).queryByText('Eleve a sua festa.')).toBeNull();
  });

  it('forma de pagamento (decisão da dona): o rótulo dos Modelos 01 e 03 e o valor embaixo, no estilo dos valores; vazia, não aparece', () => {
    const pagina = mostrar(dados(), 'investimento');
    const rotulo = within(pagina).getByText('Forma de pagamento:');
    const valor = pagina.querySelector('[data-campo="investimento.formaPagamento"]') as HTMLElement;
    const total = pagina.querySelector('[data-campo="investimento.total"]') as HTMLElement;
    expect(valor).toHaveTextContent('Pix');
    expect(rotulo.nextElementSibling).toBe(valor);
    // No tamanho dos valores do investimento (aqui 15 pt: o total "R$ 15.000,00 + …" já diminui as linhas)…
    expect([rotulo.style.fontSize, valor.style.fontSize]).toEqual([total.style.fontSize, total.style.fontSize]);
    // …e em 15,6 pt com os valores do modelo.
    const doModelo = mostrar(EXEMPLO_02, 'investimento');
    expect(within(doModelo).getByText('Forma de pagamento:').style.fontSize).toBe('15.6pt');
    const semPagamento = mostrar(dados({ investimento: { ...dados().investimento, formaPagamento: '' } }), 'investimento');
    expect(within(semPagamento).queryByText('Forma de pagamento:')).toBeNull();
    expect(semPagamento.querySelector('[data-campo="investimento.formaPagamento"]')).toBeNull();
  });

  it('forma de pagamento comprida: quebra em linhas e diminui para os estilos menores do modelo até caber no painel', () => {
    const comprida =
      '50% na assinatura do contrato e 50% até 10 dias antes do evento, por Pix, transferência ou cartão de crédito em até 3 vezes.';
    const muitoComprida = `${comprida} Boleto com acréscimo de 2%. Valores sujeitos a reajuste depois de 30 dias, conforme o contrato assinado.`;
    expect(estiloDaFormaDePagamento('50% na assinatura do contrato e 50% até 10 dias antes do evento.', 15.6)).toEqual({ pt: 15.6, passo: 7.8, espaco: 0 });
    expect(estiloDaFormaDePagamento(comprida, 15.6)).toEqual({ pt: 12, passo: 5.79, espaco: 0.01 });
    expect(estiloDaFormaDePagamento(muitoComprida, 15.6).pt).toBe(9.6);
    // Nunca maior que os valores do investimento (que diminuem com um total comprido).
    expect(estiloDaFormaDePagamento('Pix', 15).pt).toBe(15);
    const pagina = mostrar(dados({ investimento: { ...dados().investimento, formaPagamento: comprida } }), 'investimento');
    const valor = pagina.querySelector('[data-campo="investimento.formaPagamento"]') as HTMLElement;
    expect([valor.style.fontSize, valor.style.lineHeight, valor.style.whiteSpace]).toEqual(['12pt', '5.79mm', 'pre-line']);
    expect(within(pagina).getByText('Forma de pagamento:').style.fontSize).toBe('12pt');
  });

  it('sem adicionais na proposta, a página é só "Investimento", sem o painel de baixo (os exemplos do modelo saíram); com um adicional, vira "Investimento e adicionais" (decisão da dona de 06/10/2026)', () => {
    expect(modelo02.manifesto).not.toHaveProperty('adicionaisDeExemplo');
    for (const sem of [dados({ adicionais: null }), dados({ adicionais: { abertura: '', itens: [] } })]) {
      expect(paginas(sem).find((p) => p.chave === 'investimento')?.titulo).toBe('Investimento');
      const pagina = mostrar(sem, 'investimento');
      expect(pagina.querySelectorAll('.m02-painel')).toHaveLength(1);
      expect(within(pagina).getByText('Investimento')).toBeInTheDocument();
      expect(within(pagina).queryByText('Adicionais')).toBeNull();
      expect(within(pagina).queryByText('Bar de coquetéis')).toBeNull();
      expect(within(pagina).queryByText(/R\$ 000/)).toBeNull();
      expect(pagina.querySelector('.m02-adicional')).toBeNull();
      expect(pagina.querySelector('[data-campo^="adicionais.exemplo"]')).toBeNull();
      expect(pagina.querySelector('[aria-label^="Foto de"] image')).toBeNull();
      // O investimento continua inteiro
      expect(textoDo(pagina, 'investimento.porPessoa')).toBe('R$ 150,00 por pessoa');
      expect(pagina.querySelector('[data-campo="foto.investimento"]')).not.toBeNull();
    }

    // Com um adicional escolhido, o painel de baixo volta, com o adicional na cor do texto (sem o vermelho de antes) e a foto do modelo
    expect(paginas(dados()).find((p) => p.chave === 'investimento')?.titulo).toBe('Investimento e adicionais');
    const comUm = mostrar(dados(), 'investimento');
    expect(comUm.querySelectorAll('.m02-painel')).toHaveLength(2);
    expect(within(comUm).getByText('Adicionais')).toBeInTheDocument();
    const ilha = within(comUm).getByText('Ilha gastronômica').closest('.m02-adicional') as HTMLElement;
    expect(ilha.style.color).toBe('');
    expect(ilha.querySelector('[style*="color"]')).toBeNull();
    expect(comUm.innerHTML).not.toMatch(/ff3131|255, 49, 49/i);
    expect(within(ilha).getByText('R$ 30,00 por pessoa')).toBeInTheDocument();
    expect(comUm.querySelector('[aria-label="Foto de Ilha gastronômica"] image')?.getAttribute('href')).toBe(FOTOS_DO_MODELO_02.adicional);
  });

  it('cada texto do adicional leva ao campo dele no passo 6 ("adicional.<id>.…"); o título não é clicável e os textos de exemplo antigos não entram', () => {
    // Textos "adicionais.exemplo…" gravados numa proposta de antes de 06/10/2026: não aparecem nem apontam para campo nenhum
    const textos = { 'adicionais.exemplo.1.titulo': 'Mesa de queijos', 'adicionais.exemplo.1.porPessoa': 'R$ 45,00' };
    const pagina = mostrar(dados({ textos }), 'investimento');
    expect(textoDo(pagina, 'adicional.ilha.descricao')).toBe('Sabores');
    expect(textoDo(pagina, 'adicional.ilha.porPessoa')).toBe('R$ 30,00 por pessoa');
    expect(pagina.querySelector('[data-campo="adicional.ilha.foto"]')).not.toBeNull();
    expect([...pagina.querySelectorAll('.m02-adicional [data-campo]')].map((marcado) => marcado.getAttribute('data-campo'))).toEqual([
      'adicional.ilha.descricao',
      'adicional.ilha.porPessoa',
    ]);
    const titulo = within(pagina).getByText('Ilha gastronômica');
    expect(titulo.tagName).toBe('H3');
    expect(titulo).not.toHaveAttribute('data-campo');
    expect(within(pagina).queryByText('Mesa de queijos')).toBeNull();
    expect(within(pagina).queryByText('R$ 45,00 por pessoa')).toBeNull();
    expect(pagina.querySelector('[data-campo^="adicionais.exemplo"]')).toBeNull();
  });

  it('adicionais desativados: a página fica só com o painel do investimento e se chama "Investimento"; ativados de novo, o painel volta', () => {
    // Como a proposta chega ao modelo: com os adicionais desativados, os dados vêm sem eles
    const desativados = dados({ adicionais: null, desligadas: ['adicionais'] });
    expect(paginas(desativados).map((p) => p.chave)).toEqual(['capa', 'evento', 'cardapio-1', 'investimento', 'sobreNos']);
    expect(paginas(desativados).find((p) => p.chave === 'investimento')?.titulo).toBe('Investimento');
    const pagina = mostrar(desativados, 'investimento');
    expect(pagina.querySelectorAll('.m02-painel')).toHaveLength(1);
    expect(within(pagina).getByText('Investimento')).toBeInTheDocument();
    expect(within(pagina).queryByText('Adicionais')).toBeNull();
    expect(within(pagina).queryByText('Ilha gastronômica')).toBeNull();
    expect(pagina.querySelector('.m02-adicional')).toBeNull();
    expect(pagina.querySelector('[data-campo^="adicionais.exemplo"]')).toBeNull();
    // O investimento continua inteiro
    expect(textoDo(pagina, 'investimento.porPessoa')).toBe('R$ 150,00 por pessoa');
    expect(pagina.querySelector('[data-campo="foto.investimento"]')).not.toBeNull();

    // Ativados de novo, os adicionais da proposta voltam ao painel
    const ativados = dados({ desligadas: [] });
    expect(paginas(ativados).find((p) => p.chave === 'investimento')?.titulo).toBe('Investimento e adicionais');
    const deVolta = mostrar(ativados, 'investimento');
    expect(deVolta.querySelectorAll('.m02-painel')).toHaveLength(2);
    expect(within(deVolta).getByText('Ilha gastronômica')).toBeInTheDocument();
  });

  it('cabe um adicional: só o primeiro aparece', () => {
    expect(modelo02.manifesto.adicionaisQueCabem).toBe(1);
    const dois = ['ilha', 'bar'].map((id) => ({ id, titulo: `Adicional ${id}`, descricao: '', foto: null, porPessoa: 'R$ 10,00' }));
    const pagina = mostrar(dados({ adicionais: { abertura: '', itens: dois } }), 'investimento');
    expect(within(pagina).getByText('Adicional ilha')).toBeInTheDocument();
    expect(within(pagina).queryByText('Adicional bar')).toBeNull();
    expect(screen.getAllByText('R$ 10,00 por pessoa')).toHaveLength(1);
  });

  it('um total comprido diminui as linhas do investimento para caberem no painel', () => {
    const grande = dados({ investimento: { ...dados().investimento, total: 'R$ 1.250.000,00' } });
    const total = mostrar(grande, 'investimento').querySelector('[data-campo="investimento.total"]') as HTMLElement;
    expect(parseFloat(total.style.fontSize)).toBeLessThan(15.6);
    // "R$ xx,xxx,xx + 15% de encargos fiscais", do modelo, cabe em 15,6 pt.
    const doModelo = mostrar(EXEMPLO_02, 'investimento').querySelector('[data-campo="investimento.total"]') as HTMLElement;
    expect(parseFloat(doModelo.style.fontSize)).toBe(15.6);
  });
});

describe('Modelo 02 — sobre nós', () => {
  it('texto, condições com ícone, validade da proposta e rodapé na cor do fundo', () => {
    const condicoes = EXEMPLO_02.sobreNos.condicoes;
    const pagina = mostrar(dados({ sobreNos: EXEMPLO_02.sobreNos }), 'sobreNos');
    expect(within(pagina).getByText('Sobre nós')).toBeInTheDocument();
    expect(textoDo(pagina, 'sobreNos.texto')).toBe(EXEMPLO_02.sobreNos.texto);
    const linhas = [...pagina.querySelectorAll('[data-campo="sobreNos.condicoes"]')];
    expect(linhas.map((linha) => linha.textContent)).toEqual(condicoes);
    expect(linhas.every((linha) => linha.querySelector('svg') !== null)).toBe(true);
    expect(textoDo(pagina, 'investimento.validade')).toBe('Proposta válida por 10 dias a contar da data de envio.');
  });
});

describe('Modelo 02 — fotos do próprio modelo', () => {
  const foto = (pagina: HTMLElement, rotulo: string) => pagina.querySelector(`[aria-label="${rotulo}"] image`)?.getAttribute('href');
  const lista = (titulo: string) => momento(titulo, [['Itens', ['Um item']]]);

  it('os espaços do modelo mostram a foto dele sem a foto enviada; a enviada entra no lugar', () => {
    const d = dados();
    expect(foto(mostrar(d, 'capa'), 'Foto da capa')).toBe(FOTOS_DO_MODELO_02.espacos.capa);
    expect(foto(mostrar(d, 'evento'), 'Foto de O evento')).toBe(FOTOS_DO_MODELO_02.espacos.evento);
    expect(foto(mostrar(d, 'investimento'), 'Foto do investimento')).toBe(FOTOS_DO_MODELO_02.espacos.investimento);
    expect(foto(mostrar(d, 'sobreNos'), 'Foto de Sobre nós')).toBe(FOTOS_DO_MODELO_02.espacos.sobreNos);
    const enviada = dados({ fotos: { sobreNos: 'equipe.jpg' } });
    expect(foto(mostrar(enviada, 'sobreNos'), 'Foto de Sobre nós')).toBe('/fotos/equipe.jpg');
  });

  it('o cardápio em página inteira fica com as 5 fotos da colagem; os outros títulos, com a foto pelo nome e pela ordem', () => {
    const d = dados({ momentos: [lista('Entradas'), lista('Ilha gastronômica'), lista('Doces'), lista('Bebidas')] });
    const padroes = modelo02.fotosDoModelo?.(d) ?? {};
    const daOrdem = FOTOS_DO_MODELO_02.cardapio[0].foto;
    const de = (pagina: string) => FOTOS_DO_MODELO_02.cardapio.find((f) => f.pagina === pagina)?.foto;
    // 1º título (na página O evento): sem nome parecido, a primeira foto livre (a do Coquetel volante)
    expect(padroes['momento.Entradas.foto.0']).toBe(daOrdem);
    const evento = mostrar(d, 'evento');
    expect(foto(evento, 'Foto de Entradas')).toBe(daOrdem);
    expect(evento.querySelector('.camera-da-foto')).toBeNull();
    // 2º título: página inteira, com a colagem
    expect([0, 1, 2, 3, 4].map((n) => padroes[`momento.Ilha gastronômica.foto.${n}`])).toEqual([...FOTOS_DO_MODELO_02.colagem]);
    // painéis: "Doces" usa a das Sobremesas; "Bebidas", a dela
    expect(padroes['momento.Doces.foto.0']).toBe(de('Sobremesas'));
    expect(padroes['momento.Bebidas.foto.0']).toBe(de('Bebidas'));
    expect(foto(mostrar(d, 'cardapio-2'), 'Foto de Doces')).toBe(de('Sobremesas'));
  });

  it('a foto enviada de um título nunca entra na página de outro; as do modelo preenchem o que sobra, na ordem', () => {
    const de = (pagina: string) => FOTOS_DO_MODELO_02.cardapio.find((f) => f.pagina === pagina)?.foto;
    // Doces com a foto enviada: só na página dele; Saída fica com a do modelo (pelo nome)
    const doces = momento('Doces', [['Itens', ['Brownie']]], { fotos: [{ arquivo: 'brownie.jpg', legenda: '' }] });
    const d = dados({ momentos: [lista('Coquetel volante'), lista('Jantar'), doces, lista('Saída')] });
    const paineis = mostrar(d, 'cardapio-2');
    expect(foto(paineis, 'Foto de Doces')).toBe('/fotos/brownie.jpg');
    expect(foto(paineis, 'Foto de Saída')).toBe(de('Saída'));
    for (const chave of ['evento', 'cardapio-1']) {
      expect([...mostrar(d, chave).querySelectorAll('image')].map((img) => img.getAttribute('href')), chave).not.toContain('/fotos/brownie.jpg');
    }
    // As do modelo: Coquetel e Saída pelo nome; o Jantar (página inteira) leva a colagem, e a foto do Jantar sobra para quem não tem nome
    const padroes = modelo02.fotosDoModelo?.(dados({ momentos: [lista('Coquetel volante'), lista('Jantar'), lista('Doces'), lista('Mesa de frios')] })) ?? {};
    expect(padroes['momento.Coquetel volante.foto.0']).toBe(de('Coquetel volante'));
    expect([0, 1, 2, 3, 4].map((n) => padroes[`momento.Jantar.foto.${n}`])).toEqual([...FOTOS_DO_MODELO_02.colagem]);
    expect(padroes['momento.Doces.foto.0']).toBe(de('Sobremesas'));
    expect(padroes['momento.Mesa de frios.foto.0']).toBe(de('Jantar'));
  });

  it('todas as fotos ficam guardadas no modelo, mesmo com um cardápio de um título só', () => {
    const d = dados({ momentos: [lista('Jantar')] });
    expect(modelo02.fotosDoModelo?.(d)['momento.Jantar.foto.0']).toBe(FOTOS_DO_MODELO_02.cardapio.find((f) => f.pagina === 'Jantar')?.foto);
    expect(FOTOS_DO_MODELO_02.cardapio).toHaveLength(5);
    expect(FOTOS_DO_MODELO_02.colagem).toHaveLength(5);
    expect(Object.keys(FOTOS_DO_MODELO_02.espacos)).toEqual(['capa', 'evento', 'investimento', 'sobreNos']);
  });

  it('o adicional do cardápio recebe a foto do modelo e fica na cor do texto', () => {
    const pagina = mostrar(dados(), 'investimento');
    const adicional = pagina.querySelector('.m02-adicional') as HTMLElement;
    expect(adicional.style.color).toBe('');
    expect(pagina.querySelectorAll('image')[1]?.getAttribute('href')).toBe(FOTOS_DO_MODELO_02.adicional);
  });

  it('o fundo das páginas de painéis é a imagem do arquivo da Regra 3', () => {
    const fundo = mostrar(dados(), 'investimento').querySelector('.m02-fundo-dos-paineis') as HTMLElement;
    expect(fundo.style.backgroundImage).toContain('fundo-slides-04-05-06');
  });
});
