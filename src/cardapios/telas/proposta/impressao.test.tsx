import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import { copiarParaCliente } from '@/cardapios/nucleo/copia-para-cliente';
import { FOTOS_DO_MODELO_01 } from '@/cardapios/modelos/modelo-01/fotos';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirApp, prepararApi } from '../testes-apoio/telas-apoio';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+

/** Almoço Tipo 2 com uma salada nas Entradas e, pedido, o Modelo 01 escolhido. */
function almoco(comModelo = true) {
  return cardapioDeTeste([
    ...ALMOCO_TIPO_2,
    { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
    ...(comModelo ? [{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO } as const] : []),
  ]);
}

/**
 * O jsdom não carrega imagens (nunca avisa que carregou nem que falhou), e a impressão espera cada foto das páginas.
 * Esta imagem de mentira avisa que carregou logo depois de receber o endereço e guarda os endereços pedidos.
 * A troca vale só para o teste: a preparação das telas devolve o `Image` de verdade ao fim de cada um.
 */
function imagensQueCarregam(): string[] {
  const pedidas: string[] = [];
  class ImagemQueCarrega {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(endereco: string) {
      pedidas.push(endereco);
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal('Image', ImagemQueCarrega);
  return pedidas;
}

describe('impressão da proposta', () => {
  it('abre só as páginas, no tamanho do modelo, e chama a impressão do navegador', async () => {
    const cardapio = almoco();
    prepararApi([{ ...cardapio, id: 'cardapio-1' }]);
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    const pedidas = imagensQueCarregam();
    abrirApp(caminhos.impressao('cardapio-1'));

    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    // A impressão só abre depois das fotos: as do próprio modelo (nenhuma foi enviada) estão nas páginas e foram esperadas
    expect(document.querySelector('[aria-label="Foto da capa"] image')).toHaveAttribute('href', FOTOS_DO_MODELO_01.espacos.capa);
    expect(pedidas).toContain(FOTOS_DO_MODELO_01.espacos.capa);
    // capa, história, saudação, o evento, 1 página de cardápio, investimento e sobre nós (sem adicionais na proposta, não há a
    // página Adicionais, decisão da dona de 06/10/2026)
    expect(document.querySelectorAll('.pagina-impressa')).toHaveLength(7);
    expect(document.body.textContent).not.toMatch(/Bar de coquetéis|R\$ 000/);
    expect(document.head.textContent + document.body.innerHTML).toContain('@page { size: 210mm 297mm; margin: 0; }');
    expect(document.title).toBe('Almoço da empresa');
    expect(screen.getByRole('link', { name: 'Voltar ao cardápio' })).toHaveAttribute('href', caminhos.cardapio('cardapio-1'));
  });

  it('a proposta de um cliente volta para a tela curta dela', async () => {
    const base = { ...almoco(), id: 'cardapio-1' };
    prepararApi([base, copiarParaCliente(base, { id: 'p1', agora: '2026-09-20T15:00:00.000Z' })]);
    vi.stubGlobal('print', vi.fn());
    abrirApp(caminhos.impressao('p1'));
    expect(await screen.findByRole('link', { name: 'Voltar ao cardápio' })).toHaveAttribute('href', `${caminhos.proposta('p1')}?passo=visual`);
  });

  it('sem modelo escolhido, não imprime e manda escolher', async () => {
    prepararApi([{ ...almoco(false), id: 'cardapio-1' }]);
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    abrirApp(caminhos.impressao('cardapio-1'));
    expect(await screen.findByText('Escolha um modelo no passo 1 antes de baixar o PDF.')).toBeInTheDocument();
    expect(imprimir).not.toHaveBeenCalled();
  });
});
