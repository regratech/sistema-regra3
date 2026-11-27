import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DadosProposta, MomentoNaProposta } from '@/cardapios/nucleo/proposta/dados';
import { FolhaDaPagina } from './comum/previa';
import { MODELOS } from './registro';

/**
 * Regras que valem para todo modelo, de hoje e os que ainda vão entrar (docs/superpowers/specs/modelos/
 * regras-de-todo-modelo.md, brief da dona de 02/10/2026 e a decisão dela de manter as fotos do modelo): a foto do
 * modelo entra pelo nome do título e, sem nome parecido, as que sobram preenchem os espaços; a foto enviada é só do
 * título dela; o título tem espaço de foto em todas as páginas em que está; sem foto nenhuma, o espaço fica vazio,
 * com a câmera.
 */

const apoio = { urlDaFoto: (arquivo: string) => `/fotos/${arquivo}` };

function momento(titulo: string, quantosItens: number): MomentoNaProposta {
  return {
    id: titulo,
    titulo,
    horario: '',
    chamada: '',
    descricao: '',
    observacao: '',
    fotos: [],
    partes: [
      {
        id: `${titulo}-partes`,
        titulo: 'Pratos',
        itens: Array.from({ length: quantosItens }, (_, i) => ({ id: `${titulo}-${i + 1}`, nome: `Prato ${i + 1}`, descricao: '', selos: [] })),
      },
    ],
  };
}

function dados(momentos: MomentoNaProposta[]): DadosProposta {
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
    momentos,
    investimento: { porPessoa: 'R$ 150,00', total: 'R$ 15.000,00', encargosPct: 0, convidados: '100', formaPagamento: 'Pix', validade: 'Válida por 10 dias.' },
    adicionais: null,
    sobreNos: { texto: 'Sobre o buffet', condicoes: ['Condição 1'] },
    textos: {},
    fotos: {},
    cores: {},
  };
}

/** Os modelos com páginas de cardápio paginadas (a carta corre num fluxo e não tem espaços de foto por título). */
const paginados = MODELOS.filter((modelo) => modelo.manifesto.cardapio.length > 0);

describe.each(MODELOS.map((modelo) => [modelo.manifesto.nome, modelo] as const))('%s — regras de todo modelo', (_nome, modelo) => {
  it('o título com o nome de uma foto do modelo fica com ela, e não com a de outro título que a pegou antes', () => {
    const padroes = modelo.fotosDoModelo?.(dados([momento('Jantar', 3), momento('Serviço Xyz', 3)])) ?? {};
    if (modelo.manifesto.cardapio.length === 0) return;
    const doJantar = padroes['momento.Jantar.foto.0'];
    expect(doJantar).toBeTruthy();
    // Nos modelos da Regra 3, a foto do Jantar; no Modelo Bar, que não tem foto de jantar, a primeira que sobra (as bebidas)
    expect(doJantar).toMatch(/corpo-slide-07|componente-1-slide-04|corpo-3-slide-04|final-3-slide-05/i);
    // O outro título fica com alguma foto do modelo (as que sobram), nunca a do Jantar
    const doOutro = Object.entries(padroes).filter(([campo]) => campo.startsWith('momento.Serviço Xyz.foto.'));
    expect(doOutro.length).toBeGreaterThan(0);
    expect(doOutro.map(([, foto]) => foto)).not.toContain(doJantar);
  });

  it('a foto enviada para um título nunca aparece no espaço de outro título', () => {
    if (modelo.manifesto.cardapio.length === 0) return;
    const comFoto = { ...momento('Jantar', 3), fotos: [{ arquivo: 'minha.jpg', legenda: '' }] };
    const d = dados([comFoto, momento('Sobremesas', 3)]);
    for (const pagina of modelo.paginas(d, apoio).filter((pagina) => pagina.tipo === 'cardapio')) {
      const folha = render(<FolhaDaPagina modelo={modelo} dados={d} pagina={pagina} />).container;
      for (const espaco of folha.querySelectorAll('[data-campo^="momento.Sobremesas.foto."]')) {
        expect(espaco.querySelector('image')?.getAttribute('href') ?? '').not.toContain('minha.jpg');
      }
    }
  });
});

describe.each(paginados.map((modelo) => [modelo.manifesto.nome, modelo] as const))('%s — fotos por página', (_nome, modelo) => {
  const cardapio = (d: DadosProposta) => modelo.paginas(d, apoio).filter((pagina) => pagina.tipo === 'cardapio');
  const espacos = (pagina: HTMLElement, id: string) => [...pagina.querySelectorAll(`svg[aria-label^="Foto"][data-campo^="momento.${id}.foto."], [data-campo^="momento.${id}.foto."]`)];

  it('o título que corre por várias páginas tem os espaços de foto dele em todas elas, com foto do modelo em cada uma', () => {
    const d = dados([momento('Jantar', 60)]);
    const paginas = cardapio(d);
    expect(paginas.length).toBeGreaterThan(1);
    for (const pagina of paginas) {
      const folha = render(<FolhaDaPagina modelo={modelo} dados={d} pagina={pagina} />).container;
      const doJantar = espacos(folha, 'Jantar');
      expect(doJantar.length, pagina.titulo).toBeGreaterThan(0);
      // Nenhum espaço com foto de outro título
      expect(folha.querySelectorAll('[data-campo^="momento."]:not([data-campo^="momento.Jantar."])')).toHaveLength(0);
      // Pelo menos um espaço da página mostra a foto do modelo do Jantar
      expect(doJantar.some((espaco) => espaco.querySelector('image') !== null), pagina.titulo).toBe(true);
    }
  });

  it('quando as fotos do modelo acabam, o espaço fica no padrão do modelo, vazio, com a câmera', () => {
    // Mais títulos sem nome parecido do que fotos do modelo: os últimos ficam com os espaços vazios, com a câmera
    const d = dados(Array.from({ length: 12 }, (_, i) => momento(`Serviço ${i + 1}`, 1)));
    const vazios: Element[] = [];
    for (const pagina of cardapio(d)) {
      const folha = render(<FolhaDaPagina modelo={modelo} dados={d} pagina={pagina} />).container;
      for (const espaco of folha.querySelectorAll('svg[data-campo^="momento."][data-campo*=".foto."]')) {
        if (espaco.querySelector('image') === null) vazios.push(espaco);
      }
    }
    expect(vazios.length).toBeGreaterThan(0);
    for (const espaco of vazios) expect(espaco.querySelector('.camera-da-foto')).not.toBeNull();
  });
});
