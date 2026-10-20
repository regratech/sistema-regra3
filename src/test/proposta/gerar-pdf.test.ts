// O PDF da proposta e do resumo gerado no navegador (16/10/2026, pedido da dona: "faz o pdf entrar sozinho no
// histórico"). O html2canvas e o jsPDF são de mentira: o jsdom não desenha. O que se confere é o caminho: uma folha
// do PDF por página do modelo, no tamanho do manifesto, a caixa fora da tela que some no fim (também com erro) e o
// resumo comprido repartido em folhas A4.
import { createElement } from 'react';
import html2canvasDeMentira from 'html2canvas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModeloDeProposta, PaginaDaProposta } from '@/proposta/nucleo';
import { PX_POR_MM } from '@/proposta/modelos/comum/previa';
import { fatiasDoResumo, gerarPdfDaProposta, gerarPdfDoResumo } from '@/proposta/gerar-pdf';
import { normalizarAdicional } from '@/proposta/nucleo';
import { APOIO_DA_FIXTURA, fixturaDaProposta } from './fixtura';

interface PdfDeMentira {
  opcoes: { orientation: string; unit: string; format: number[] };
  addPage: ReturnType<typeof vi.fn>;
  addImage: ReturnType<typeof vi.fn>;
  setFillColor: ReturnType<typeof vi.fn>;
  rect: ReturnType<typeof vi.fn>;
  output: ReturnType<typeof vi.fn>;
}

const estado = vi.hoisted(() => ({
  pdfs: [] as unknown[],
  /** O tamanho (bytes) de cada PDF que sai, em ordem; sem nada, 10 bytes. */
  tamanhos: [] as number[],
}));

vi.mock('jspdf', () => ({
  jsPDF: class {
    opcoes: unknown;
    addPage = vi.fn();
    addImage = vi.fn();
    setFillColor = vi.fn();
    rect = vi.fn();
    output = vi.fn(() => new Blob([new Uint8Array(estado.tamanhos.shift() ?? 10)], { type: 'application/pdf' }));
    constructor(opcoes: unknown) {
      this.opcoes = opcoes;
      estado.pdfs.push(this);
    }
  },
}));

vi.mock('html2canvas', () => ({ default: vi.fn() }));
// No jsdom as fotos nunca carregam (a espera iria até os 10 s de cada uma).
vi.mock('@/proposta/esperar-fontes-e-fotos', () => ({ esperarFontesEFotos: vi.fn(async () => {}) }));

const html2canvas = vi.mocked(html2canvasDeMentira);

const imagem = (largura: number, altura: number) =>
  ({ width: largura, height: altura, toDataURL: vi.fn(() => 'data:image/jpeg;base64,AAAA') }) as unknown as HTMLCanvasElement;

const pdfs = () => estado.pdfs as PdfDeMentira[];
const caixaFora = () => document.querySelector('[data-pdf-fora-da-tela]');

function modeloDeMentira(formato: { largura: number; altura: number }, quantas: number): ModeloDeProposta {
  const paginas: PaginaDaProposta[] = Array.from({ length: quantas }, (_, i) => ({
    chave: `p${i}`,
    tipo: 'cardapio',
    titulo: `Página ${i + 1}`,
    conteudo: createElement('p', null, `Conteúdo ${i + 1}`),
  }));
  return {
    manifesto: {
      id: 'modelo-de-mentira',
      nome: 'De mentira',
      servicos: [],
      descricao: '',
      formato,
      opcionais: [],
      cores: [{ id: 'destaque', rotulo: 'Destaque', padrao: '#123456' }],
      fotos: [],
      fraseNaCapa: false,
      adicionaisQueCabem: null,
      cardapio: [],
    },
    paginas: () => paginas,
    coresDaPaleta: () => ({}),
  };
}

beforeEach(() => {
  estado.pdfs.length = 0;
  estado.tamanhos.length = 0;
  html2canvas.mockReset();
  html2canvas.mockImplementation(async () => imagem(1588, 2245));
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('gerarPdfDaProposta', () => {
  it('põe uma página do modelo por folha A4, em pé', { timeout: 30_000 }, async () => {
    const pdf = await gerarPdfDaProposta({ modelo: modeloDeMentira({ largura: 210, altura: 297 }, 3), dados: fixturaDaProposta(), apoio: APOIO_DA_FIXTURA });

    expect(pdf.type).toBe('application/pdf');
    expect(html2canvas).toHaveBeenCalledTimes(3);
    // Cada captura é de uma folha do modelo, com o dobro da resolução e as fotos de outro domínio liberadas.
    for (const [alvo, opcoes] of html2canvas.mock.calls) {
      expect((alvo as HTMLElement).classList.contains('folha')).toBe(true);
      expect(opcoes).toMatchObject({ scale: 2, useCORS: true, backgroundColor: '#ffffff' });
    }
    expect(pdfs()).toHaveLength(1);
    const [doc] = pdfs();
    expect(doc.opcoes).toMatchObject({ orientation: 'portrait', unit: 'mm', format: [210, 297] });
    expect(doc.addPage).toHaveBeenCalledTimes(2);
    expect(doc.addPage).toHaveBeenCalledWith([210, 297], 'portrait');
    expect(doc.addImage).toHaveBeenCalledTimes(3);
    expect(doc.addImage).toHaveBeenCalledWith(expect.stringMatching(/^data:image\/jpeg/), 'JPEG', 0, 0, 210, 297);
    expect(caixaFora()).toBeNull();
  });

  it('no modelo 16:9 a folha é deitada, no tamanho do manifesto', { timeout: 30_000 }, async () => {
    const formato = { largura: 338.67, altura: 190.5 };
    await gerarPdfDaProposta({ modelo: modeloDeMentira(formato, 2), dados: fixturaDaProposta(), apoio: APOIO_DA_FIXTURA });

    const [doc] = pdfs();
    expect(doc.opcoes).toMatchObject({ orientation: 'landscape', format: [338.67, 190.5] });
    expect(doc.addPage).toHaveBeenCalledTimes(1);
    expect(doc.addPage).toHaveBeenCalledWith([338.67, 190.5], 'landscape');
    expect(doc.addImage).toHaveBeenLastCalledWith(expect.any(String), 'JPEG', 0, 0, 338.67, 190.5);
  });

  it('a caixa fora da tela some também quando a captura dá erro', { timeout: 30_000 }, async () => {
    html2canvas.mockRejectedValueOnce(new Error('falhou'));
    let vista: Element | null = null;
    html2canvas.mockImplementationOnce(async () => {
      vista = caixaFora();
      throw new Error('falhou');
    });
    await expect(
      gerarPdfDaProposta({ modelo: modeloDeMentira({ largura: 210, altura: 297 }, 2), dados: fixturaDaProposta(), apoio: APOIO_DA_FIXTURA }),
    ).rejects.toThrow('falhou');
    expect(caixaFora()).toBeNull();

    // Enquanto captura, a caixa está na página (fora da tela, mas com leiaute).
    await expect(
      gerarPdfDaProposta({ modelo: modeloDeMentira({ largura: 210, altura: 297 }, 1), dados: fixturaDaProposta(), apoio: APOIO_DA_FIXTURA }),
    ).rejects.toThrow('falhou');
    expect(vista).not.toBeNull();
    expect((vista as unknown as HTMLElement).style.left).toBe('-100000px');
    expect((vista as unknown as HTMLElement).style.display).not.toBe('none');
    expect(caixaFora()).toBeNull();
  });

  it('na cópia que o html2canvas desenha, a posição do SVG passa para uma caixa em volta dele', { timeout: 30_000 }, async () => {
    const modelo = modeloDeMentira({ largura: 210, altura: 297 }, 1);
    const pagina = {
      chave: 'foto',
      tipo: 'capa' as const,
      titulo: 'Capa',
      conteudo: createElement('svg', { style: { position: 'absolute', left: '100mm', top: '0mm', width: '50mm', height: '50mm' } }, createElement('rect', { width: 10, height: 10 })),
    };
    modelo.paginas = () => [pagina];
    let svgNaCopia: SVGSVGElement | null = null;
    let medidaDaLetra = false;
    html2canvas.mockImplementation(async (alvo, opcoes) => {
      const copia = (alvo as HTMLElement).cloneNode(true) as HTMLElement;
      // O html2canvas põe o estilo calculado inteiro no SVG da cópia.
      const svg = copia.querySelector('svg') as SVGSVGElement;
      svg.style.cssText = getComputedStyle((alvo as HTMLElement).querySelector('svg') as Element).cssText || svg.style.cssText;
      document.body.appendChild(copia);
      await opcoes?.onclone?.(document, copia);
      svgNaCopia = svg;
      medidaDaLetra = [...document.head.querySelectorAll('style')].some((s) => s.textContent?.includes('white-space: nowrap'));
      copia.remove();
      return imagem(1588, 2245);
    });
    await gerarPdfDaProposta({ modelo, dados: fixturaDaProposta(), apoio: APOIO_DA_FIXTURA });

    const svg = svgNaCopia as unknown as SVGSVGElement;
    expect(svg.style.position).toBe('static');
    const caixa = svg.parentElement as HTMLElement;
    expect(caixa.tagName).toBe('DIV');
    expect(caixa.style.position).toBe('absolute');
    expect(caixa.style.left).toBe('100mm');
    // A correção da linha de base das letras vale só enquanto o PDF é gerado.
    expect(medidaDaLetra).toBe(true);
    expect([...document.head.querySelectorAll('style')].some((s) => s.textContent?.includes('white-space: nowrap'))).toBe(false);
  });

  it('passando do limite do histórico, refaz com menos qualidade', { timeout: 30_000 }, async () => {
    const capturada = imagem(1588, 2245);
    html2canvas.mockImplementation(async () => capturada);
    estado.tamanhos.push(10 * 1024 * 1024, 2 * 1024 * 1024);
    const pdf = await gerarPdfDaProposta({ modelo: modeloDeMentira({ largura: 210, altura: 297 }, 1), dados: fixturaDaProposta(), apoio: APOIO_DA_FIXTURA });

    expect(pdf.size).toBe(2 * 1024 * 1024);
    expect(pdfs()).toHaveLength(2);
    expect(vi.mocked(capturada.toDataURL).mock.calls.map((c) => c[1])).toEqual([0.92, 0.8]);
  });

  it('com um modelo de verdade, uma folha por página dele', { timeout: 30_000 }, async () => {
    const { modeloPorId } = await import('@/proposta/nucleo');
    const modelo = modeloPorId('modelo-01');
    const dados = fixturaDaProposta();
    const paginas = modelo.paginas(dados, APOIO_DA_FIXTURA);
    await gerarPdfDaProposta({ modelo, dados, apoio: APOIO_DA_FIXTURA });

    expect(html2canvas).toHaveBeenCalledTimes(paginas.length);
    expect(pdfs()[0].addPage).toHaveBeenCalledTimes(paginas.length - 1);
  });
});

describe('gerarPdfDoResumo', () => {
  const PAELLA = normalizarAdicional({ id: 'estacao-paella', nome: 'Paella Espanhola', grupo: 'Estações Gastronômicas', porConvidado: 25 });
  const props = {
    dados: fixturaDaProposta(),
    investimento: { porConvidadoDoCardapio: 149.9, adicionais: [{ adicional: PAELLA, porConvidado: 25 }], porConvidado: 174.9, total: 26235 },
    urlDaFoto: (a: string) => a,
    hoje: '2026-10-16',
  };

  it('o resumo que cabe numa folha sai numa folha A4', { timeout: 30_000 }, async () => {
    html2canvas.mockImplementation(async () => imagem(1588, 1500));
    await gerarPdfDoResumo(props);

    const [alvo] = html2canvas.mock.calls[0];
    expect((alvo as HTMLElement).classList.contains('resumo-folha')).toBe(true);
    const [doc] = pdfs();
    expect(doc.opcoes).toMatchObject({ orientation: 'portrait', format: [210, 297] });
    expect(doc.addPage).not.toHaveBeenCalled();
    expect(doc.addImage).toHaveBeenCalledTimes(1);
    expect(caixaFora()).toBeNull();
  });

  it('o resumo comprido é repartido em folhas A4 com margem', { timeout: 30_000 }, async () => {
    // 2,2 folhas de altura: corta em 279 mm (margem de baixo de 18 mm) e depois a cada 263 mm (16 em cima, 18 embaixo).
    const largura = 1588;
    const alturaMm = 297 * 2.2;
    html2canvas.mockImplementation(async () => imagem(largura, Math.round((alturaMm / 210) * largura)));
    await gerarPdfDoResumo(props);

    const [doc] = pdfs();
    expect(doc.addPage).toHaveBeenCalledTimes(2);
    const ys = doc.addImage.mock.calls.map((c) => c[3] as number);
    expect(ys[0]).toBeCloseTo(0, 1);
    expect(ys[1]).toBeCloseTo(16 - 279, 1);
    expect(ys[2]).toBeCloseTo(16 - 279 - 263, 1);
    // A mesma imagem em todas as folhas, guardada uma vez (o mesmo apelido).
    expect(new Set(doc.addImage.mock.calls.map((c) => c[6]))).toEqual(new Set(['resumo']));
    // As margens das folhas seguintes são cobertas de branco.
    expect(doc.rect).toHaveBeenCalledWith(0, 0, 210, 16, 'F');
  });
});

describe('fatiasDoResumo', () => {
  const mm = (v: number) => v * PX_POR_MM;

  it('não corta um bloco ao meio: o corte sobe para o começo dele', () => {
    const fatias = fatiasDoResumo(mm(400), [{ topo: mm(270), base: mm(290) }]);
    expect(fatias).toHaveLength(2);
    expect(fatias[0].fim).toBeCloseTo(mm(270));
    expect(fatias[1]).toEqual({ inicio: fatias[0].fim, fim: mm(400) });
  });

  it('o bloco maior que a folha é cortado, e vale o bloco menor de dentro dele', () => {
    const fatias = fatiasDoResumo(mm(400), [
      { topo: mm(20), base: mm(380) },
      { topo: mm(275), base: mm(285) },
    ]);
    expect(fatias[0].fim).toBeCloseTo(mm(275));
  });

  it('cabe numa folha: uma fatia só', () => {
    expect(fatiasDoResumo(mm(297), [])).toEqual([{ inicio: 0, fim: mm(297) }]);
  });
});
