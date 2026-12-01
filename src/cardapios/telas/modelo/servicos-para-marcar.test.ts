import { describe, expect, it } from 'vitest';
import type { Servico } from '@/cardapios/nucleo/modelo';
import type { ServicoProprio } from '@/cardapios/nucleo/servicos-proprios';
import type { ServicoDoModelo } from '@/cardapios/modelos/tipos';
import { servicosParaMarcar } from './servicos-para-marcar';

/** Um serviço da base só com o que a lista usa (id e nome). */
const daBase = (id: string, nome: string): Servico => ({ id, nome, disponivel: true, tiposIds: [], blocosComplementares: [], observacoes: [], origem: { arquivo: 'Modulo-4.pdf', pagina: 1 } });

/** A base, na ordem do catálogo. */
const BASE: Servico[] = [
  daBase('coffee-break', 'Coffee break / Welcome coffee'),
  daBase('coquetel', 'Coquetel'),
  daBase('almoco-jantar', 'Almoço/Jantar'),
  daBase('sobremesas', 'Sobremesas'),
];

/** Os serviços de um modelo como o Modelo 02: com família, sem família e com uma família que a base não tem. */
const DO_MODELO: ServicoDoModelo[] = [
  { id: 'servico-bebidas', nome: 'Bebidas', familia: null },
  { id: 'servico-coquetel-volante', nome: 'Coquetel volante', familia: 'coquetel' },
  { id: 'servico-jantar', nome: 'Jantar', familia: 'almoco-jantar' },
  { id: 'servico-mesa-de-saida', nome: 'Mesa de saída', familia: null },
];

const PROPRIOS: ServicoProprio[] = [
  { id: 'servico-proprio-1', nome: 'Café colonial', familia: 'coffee-break' },
  { id: 'servico-proprio-2', nome: 'Mesa de frios', familia: null },
];

const resumo = (lista: ReturnType<typeof servicosParaMarcar>) => lista.map((servico) => `${servico.nome} (${servico.origem})`);

describe('os serviços que o passo 2 oferece (pedido de 02/10/2026)', () => {
  it('os do modelo vêm primeiro, na ordem do modelo; o que tem família entra como o próprio serviço da base, sem repetir; depois o resto da base', () => {
    const lista = servicosParaMarcar(DO_MODELO, BASE, []);
    expect(resumo(lista)).toEqual(['Bebidas (modelo)', 'Coquetel (base)', 'Almoço/Jantar (base)', 'Mesa de saída (modelo)', 'Coffee break / Welcome coffee (base)', 'Sobremesas (base)']);
    // O "Coquetel volante" do modelo virou o Coquetel da base: id, nome e família da base
    expect(lista[1]).toEqual({ id: 'coquetel', nome: 'Coquetel', familia: 'coquetel', origem: 'base' });
    expect(lista[2]).toEqual({ id: 'almoco-jantar', nome: 'Almoço/Jantar', familia: 'almoco-jantar', origem: 'base' });
    // Nenhum serviço aparece duas vezes
    expect(new Set(lista.map((servico) => servico.id)).size).toBe(lista.length);
    expect(lista.map((servico) => servico.id)).not.toContain('servico-coquetel-volante');
    expect(lista.map((servico) => servico.id)).not.toContain('servico-jantar');
  });

  it('o serviço do modelo sem família fica como é (id e nome do modelo, sem família)', () => {
    const lista = servicosParaMarcar(DO_MODELO, BASE, []);
    expect(lista[0]).toEqual({ id: 'servico-bebidas', nome: 'Bebidas', familia: null, origem: 'modelo' });
    expect(lista[3]).toEqual({ id: 'servico-mesa-de-saida', nome: 'Mesa de saída', familia: null, origem: 'modelo' });
  });

  it('o serviço do modelo com uma família que a base não tem fica como é, com a família dele', () => {
    const lista = servicosParaMarcar([{ id: 'servico-lanche', nome: 'Lanche da madrugada', familia: 'lanche-da-madrugada' }], BASE, []);
    expect(lista[0]).toEqual({ id: 'servico-lanche', nome: 'Lanche da madrugada', familia: 'lanche-da-madrugada', origem: 'modelo' });
    expect(lista).toHaveLength(1 + BASE.length);
  });

  it('os serviços do dono do buffet vêm no fim, na ordem da biblioteca, com a família de cada um', () => {
    const lista = servicosParaMarcar(DO_MODELO, BASE, PROPRIOS);
    expect(lista.slice(-2)).toEqual([
      { id: 'servico-proprio-1', nome: 'Café colonial', familia: 'coffee-break', origem: 'proprio' },
      { id: 'servico-proprio-2', nome: 'Mesa de frios', familia: null, origem: 'proprio' },
    ]);
    expect(lista).toHaveLength(6 + PROPRIOS.length);
  });

  it('sem modelo, a lista é a base, na ordem do catálogo, e depois os serviços do dono', () => {
    expect(resumo(servicosParaMarcar([], BASE, PROPRIOS))).toEqual([
      'Coffee break / Welcome coffee (base)',
      'Coquetel (base)',
      'Almoço/Jantar (base)',
      'Sobremesas (base)',
      'Café colonial (proprio)',
      'Mesa de frios (proprio)',
    ]);
    expect(servicosParaMarcar([], [], [])).toEqual([]);
  });
});
