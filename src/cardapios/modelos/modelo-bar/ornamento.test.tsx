// Modelo Bar: os fios do Ornamento ficam ao lado do texto qualquer que seja o tamanho dele (pedido da dona, 02/12: o rótulo
// "Forma de pagamento" passava por cima dos fios, postos para rótulos curtos como "Bar").
import { describe, it, expect } from 'vitest';
import { larguraDoTexto } from '../comum/larguras';
import { vaoDoOrnamento } from './pecas';

describe('Ornamento do Modelo Bar', () => {
  it('os rótulos curtos ficam como sempre (fios a 20 mm do centro)', () => {
    expect(vaoDoOrnamento('Bar', 11)).toBe(20);
    expect(vaoDoOrnamento('continuação', 8)).toBe(20);
  });

  it('o rótulo longo afasta os fios para fora do texto', () => {
    const metade = larguraDoTexto('FORMA DE PAGAMENTO', 'Jost 700', 9, 0.42) / 2;
    const vao = vaoDoOrnamento('Forma de pagamento', 9);
    expect(vao).toBeGreaterThan(20);
    expect(vao).toBeGreaterThanOrEqual(metade + 2.5);
  });
});
