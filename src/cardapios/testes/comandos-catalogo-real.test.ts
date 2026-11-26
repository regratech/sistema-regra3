/**
 * Comandos com o catálogo real: nomes das partes vindos das ligações (seção 5.3), troca de tipo (seções 5.4 e 7)
 * e um cardápio montado por comandos que calcula como o exemplo da planilha (seção 6.6).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { aplicarComando } from '@/cardapios/nucleo/comandos/aplicar';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { indiceReal } from './apoio';
import { aplicarTodos, contextoDeTeste, erroDe } from './comandos-apoio';

let indice: IndiceCatalogo;
beforeAll(async () => {
  indice = await indiceReal();
});

function vazio(): Cardapio {
  return criarCardapio({ id: 'real', nome: 'Catálogo real', agora: '2026-09-17T09:00:00.000Z', convidados: 100 }, indice.catalogo.regras);
}

describe('comandos com o catálogo real', () => {
  it('Almoço/Jantar Tipo 2: uma parte por grupo, com os nomes das ligações', () => {
    const c = aplicarTodos(
      vazio(),
      [
        { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
        { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
      ],
      contextoDeTeste(indice),
    );
    expect(c.secoes.map((s) => s.titulo)).toEqual(['Entradas', 'Acompanhamentos', 'Massa', 'Molho da massa', 'Proteínas', 'Toppings']);
  });

  it('Coffee break: do Tipo 2 para o Tipo 1, o petit four sai com aviso e o resto continua', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      vazio(),
      [
        { tipo: 'escolherServico', servicoId: 'coffee-break' },
        { tipo: 'escolherTipo', tipoId: 'coffee-break-tipo-2' },
      ],
      ctx,
    );
    expect(c.secoes.map((s) => s.titulo)).toEqual(['Itens frios', 'Itens quentes', 'Doces', 'Petit four', 'Café, leite, chá', 'Água', 'Sucos']);
    const [, , , petitFour, , agua] = c.secoes;
    const comItens = aplicarTodos(
      c,
      [
        { tipo: 'adicionarItem', secaoId: petitFour.id, produtoId: 'aj-309' },
        { tipo: 'adicionarItem', secaoId: agua.id, produtoId: 'aj-14' },
      ],
      ctx,
    );
    const r = aplicarComando(comItens, { tipo: 'escolherTipo', tipoId: 'coffee-break-tipo-1' }, ctx);
    if (!r.ok) throw new Error(r.erro);
    expect(r.avisos).toEqual(['Petit four não faz parte do Tipo 1: 1 item retirado']);
    expect(r.cardapio.secoes.map((s) => s.titulo)).toEqual(['Itens frios', 'Itens quentes', 'Doces', 'Café, leite, chá', 'Água', 'Sucos']);
    expect(r.cardapio.secoes.find((s) => s.id === agua.id)?.itens.map((i) => i.produtoId)).toEqual(['aj-14']);
  });

  it('Almoço/Jantar: complementos do serviço entram como partes extras; blocos de outro serviço não', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      vazio(),
      [
        { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
        { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-1' },
        { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
      ],
      ctx,
    );
    expect(c.secoes.at(-1)).toMatchObject({ titulo: 'Canapés', origem: { tipo: 'bloco', blocoId: 'aj-canapes' } });
    expect(erroDe(c, { tipo: 'adicionarSecao', blocoId: 'cb-frios' }, ctx)).toBe('Frios não é complemento deste serviço');
  });

  it('cardápio montado por comandos calcula como a planilha (Sobremesas volante: R$ 474,92)', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      vazio(),
      [
        { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
        { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
        { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
      ],
      ctx,
    );
    const sobremesas = c.secoes.at(-1)!;
    const doExemplo = indice.catalogo.produtos.filter((p) => p.blocoId === 'aj-sobremesas-volante' && p.selecionadoNoExemplo);
    const comando = (produtoId: string): Comando => ({ tipo: 'adicionarItem', secaoId: sobremesas.id, produtoId });
    const montado = aplicarTodos(c, doExemplo.map((p) => comando(p.id)), ctx);
    const parte = calcularCardapio(montado, indice).secoes.find((s) => s.id === sobremesas.id)!;
    expect(parte.custo).toBeCloseTo(474.92, 6);
  });
});
