import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  EscalaDaFolha,
  FolhaDaPagina,
  ImpressaoDaProposta,
  MODELOS,
  PALETAS,
  PX_POR_MM,
  modeloPorId,
  valorPorConvidado,
  normalizarAdicional,
  formatarDinheiro,
} from '@/proposta/nucleo';
import { APOIO_DA_FIXTURA, MOMENTOS_DA_FIXTURA, fixturaDaProposta } from './fixtura';

/**
 * O módulo da proposta no Regra+ (16/10/2026): os 4 modelos recebem a proposta montada à mão (fixtura.ts), pela porta
 * de entrada (src/proposta/nucleo/index.ts), do jeito que as telas vão usar.
 */

const textoDasPaginas = (id: string) => {
  const modelo = modeloPorId(id);
  if (!modelo) throw new Error(`modelo ${id}`);
  const dados = fixturaDaProposta();
  const paginas = modelo.paginas(dados, APOIO_DA_FIXTURA);
  const { container } = render(
    <>
      {paginas.map((pagina) => (
        <FolhaDaPagina key={pagina.chave} modelo={modelo} dados={dados} pagina={pagina} />
      ))}
    </>,
  );
  return { paginas, texto: container.textContent ?? '', container };
};

describe('a proposta do Regra+ nos 4 modelos', () => {
  it.each(MODELOS.map((modelo) => modelo.manifesto.id))('%s: monta as páginas com chaves únicas, cada uma numa folha do tamanho do modelo, e mostra todos os itens e o valor por pessoa', (id) => {
    const { paginas, texto, container } = textoDasPaginas(id);
    expect(paginas.length).toBeGreaterThan(2);
    expect(new Set(paginas.map((pagina) => pagina.chave)).size).toBe(paginas.length);
    // Cada página numa folha do tamanho do modelo
    const modelo = modeloPorId(id);
    const folhas = container.querySelectorAll('.folha');
    expect(folhas).toHaveLength(paginas.length);
    expect((folhas[0] as HTMLElement).style.width).toBe(`${modelo?.manifesto.formato.largura}mm`);
    // O conteúdo da proposta
    for (const momento of MOMENTOS_DA_FIXTURA) {
      for (const parte of momento.partes) for (const item of parte.itens) expect(texto, `${id}: ${item.nome}`).toContain(item.nome);
    }
    expect(texto.replace(/\s/g, ' ')).toContain(formatarDinheiro(189.9).replace(/\s/g, ' '));
  });

  it('as páginas desligadas pela equipe saem (as que o modelo deixa desligar)', () => {
    for (const modelo of MODELOS) {
      if (!modelo.manifesto.opcionais.includes('investimento')) continue;
      const tipos = (desligadas: string[]) => modelo.paginas(fixturaDaProposta({ desligadas }), APOIO_DA_FIXTURA).map((pagina) => pagina.tipo);
      if (!tipos([]).includes('investimento')) continue;
      expect(tipos(['investimento']), modelo.manifesto.id).not.toContain('investimento');
    }
  });

  it('cada paleta vira as cores de cada modelo e entra na folha como variável CSS', () => {
    for (const modelo of MODELOS) {
      const cores = modelo.coresDaPaleta(PALETAS[1]);
      const dados = fixturaDaProposta({ cores });
      const [capa] = modelo.paginas(dados, APOIO_DA_FIXTURA);
      const { container, unmount } = render(<FolhaDaPagina modelo={modelo} dados={dados} pagina={capa} />);
      const folha = container.querySelector('.folha') as HTMLElement;
      for (const [papel, cor] of Object.entries(cores)) expect(folha.style.getPropertyValue(`--cor-${papel}`)).toBe(cor);
      unmount();
    }
  });

  it('a miniatura reduz a folha para a largura pedida', () => {
    const modelo = MODELOS[0];
    const dados = fixturaDaProposta();
    const [capa] = modelo.paginas(dados, APOIO_DA_FIXTURA);
    const { container } = render(
      <EscalaDaFolha manifesto={modelo.manifesto} largura={240}>
        <FolhaDaPagina modelo={modelo} dados={dados} pagina={capa} />
      </EscalaDaFolha>,
    );
    const caixa = container.firstElementChild as HTMLElement;
    expect(caixa.style.width).toBe('240px');
    const escala = 240 / (210 * PX_POR_MM);
    expect(Number.parseFloat(caixa.style.height)).toBeCloseTo(297 * PX_POR_MM * escala, 3);
  });
});

describe('impressão da proposta (ImpressaoDaProposta)', () => {
  it('uma página do modelo por folha, @page no tamanho do modelo e a impressão abre depois das fotos', async () => {
    class ImagemQueCarrega {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_endereco: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', ImagemQueCarrega);
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    const modelo = modeloPorId('modelo-03');
    if (!modelo) throw new Error('modelo-03');
    const dados = fixturaDaProposta();
    const paginas = modelo.paginas(dados, APOIO_DA_FIXTURA);
    const { container } = render(<ImpressaoDaProposta manifesto={modelo.manifesto} cores={dados.cores} paginas={paginas} nomeDoArquivo="Proposta Mariana" />);
    expect(container.querySelectorAll('.pagina-impressa')).toHaveLength(paginas.length);
    const { largura, altura } = modelo.manifesto.formato;
    expect(container.innerHTML).toContain(`@page { size: ${largura}mm ${altura}mm; margin: 0; }`);
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    expect(document.title).toBe('Proposta Mariana');
    vi.unstubAllGlobals();
  });

  it('sem imprimir sozinho, só mostra as páginas', () => {
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    const modelo = MODELOS[0];
    const dados = fixturaDaProposta();
    render(<ImpressaoDaProposta manifesto={modelo.manifesto} cores={dados.cores} paginas={modelo.paginas(dados, APOIO_DA_FIXTURA)} imprimirSozinho={false} />);
    expect(imprimir).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('adicionais pela porta de entrada', () => {
  it('normalizarAdicional aplica os padrões e o valor fechado vale por convidado', () => {
    const adicional = normalizarAdicional({ id: 'carrinho-churros', nome: 'Carrinho de churros', porConvidado: 15 });
    expect(adicional).toMatchObject({ grupo: '', pax: 100, itens: [], equipe: [], outros: [], margemPct: 0 });
    expect(valorPorConvidado(adicional, 150)).toBe(15);
    expect(() => normalizarAdicional({ id: '', nome: 'x' })).toThrow();
  });
});
