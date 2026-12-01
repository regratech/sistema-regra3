// TEXTO NOVO: teste novo do Regra+ (não existe no gerador): a prova de tela dos "mesmos números".
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { calcularCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { ALMOCO_TIPO_2, cardapioDeTeste, indiceGravado } from '@/cardapios/testes/catalogo-gravado';
import { abrirEditor } from '../testes-apoio/editor-apoio';
import { prepararApi } from '../testes-apoio/telas-apoio';
import { EtapaPlanilha } from './etapa-planilha';

const SALADA_CAPRESE: Comando = { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' };
const MIX_DE_FOLHAS: Comando = { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-144' };

/** Tira o "R$" e o espaço sem quebra do `formatarDinheiro`, como os campos de moeda mostram o valor. */
const semMoeda = (valor: number) => formatarDinheiro(valor).replace(/^R\$\s?/, '');
/** O texto como a tela mostra, com o espaço sem quebra do `formatarDinheiro` como espaço comum. */
const normal = (texto: string) => texto.replace(/\s/g, ' ');

describe('Planilha: os mesmos números do gerador', () => {
  it('Almoço Tipo 2 com 100 convidados, Salada Caprese e Mix de folhas: subtotal, total e por convidado são os do núcleo e os que o gerador calcula', () => {
    prepararApi([]);
    const cardapio = cardapioDeTeste([...ALMOCO_TIPO_2, SALADA_CAPRESE, MIX_DE_FOLHAS]);
    const { resumo, convidados } = calcularCardapio(cardapio, indiceGravado());
    expect(convidados).toBe(100);

    abrirEditor(cardapio, <EtapaPlanilha />);

    const quadro = screen.getByRole('region', { name: 'Resumo' });
    const subtotal = within(quadro).getByText('Custo total').closest('div');
    expect(normal(subtotal?.textContent ?? '')).toContain(normal(formatarDinheiro(resumo.subtotal)));
    expect(within(quadro).getByRole('textbox', { name: 'Preço total' })).toHaveValue(semMoeda(resumo.preco));
    expect(within(quadro).getByRole('textbox', { name: 'Preço por convidado' })).toHaveValue(semMoeda(resumo.porConvidado));

    // Os valores que o `calcularCardapio` do próprio gerador devolveu para este mesmo cardápio (mesmo catálogo, byte a byte)
    expect(resumo.subtotal).toBeCloseTo(3886.1, 2);
    expect(resumo.preco).toBeCloseTo(6476.833333, 5);
    expect(resumo.porConvidado).toBeCloseTo(64.768333, 5);
    expect(normal(subtotal?.textContent ?? '')).toContain('R$ 3.886,10');
    expect(within(quadro).getByRole('textbox', { name: 'Preço total' })).toHaveValue('6.476,83');
    expect(within(quadro).getByRole('textbox', { name: 'Preço por convidado' })).toHaveValue('64,77');
  });
});
