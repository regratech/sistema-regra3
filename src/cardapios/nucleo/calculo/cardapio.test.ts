import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { ADICIONAIS_DAS_PLANILHAS, valorPorConvidado } from '../adicionais';
import { indexarCatalogo } from '../catalogo';
import { criarCardapio } from '../criar-cardapio';
import type { Cardapio, SecaoCardapio } from '../modelo';
import { textoAviso } from './avisos';
import { calcularCardapio } from './cardapio';

const indice = indexarCatalogo(CATALOGO_MINI);

function montar(secoes: SecaoCardapio[], convidados: number | null = 100): Cardapio {
  const base = criarCardapio({ id: 'c1', nome: 'Teste', agora: '2026-09-16T12:00:00.000Z', convidados }, CATALOGO_MINI.regras);
  return { ...base, servicoId: 'almoco-jantar', tipoId: 'almoco-jantar-tipo-2', secoes };
}

const entradas: SecaoCardapio = {
  id: 's-entrada',
  origem: { tipo: 'grupo', grupoId: 'entrada' },
  titulo: 'Entradas',
  adicional: false,
  itens: [
    { id: 'i1', produtoId: 'aj-141', ajustes: {} },
    { id: 'i2', produtoId: 'aj-144', ajustes: {} },
  ],
};
const sobremesas: SecaoCardapio = {
  id: 's-sobremesas',
  origem: { tipo: 'bloco', blocoId: 'aj-sobremesas-volante' },
  titulo: 'Sobremesas',
  adicional: false,
  itens: [
    { id: 'i3', produtoId: 'aj-268', ajustes: {} },
    { id: 'i4', produtoId: 'aj-269', ajustes: {} },
  ],
};

describe('calcularCardapio', () => {
  it('junta partes, equipe e outros custos no resumo', () => {
    const r = calcularCardapio(montar([entradas, sobremesas]), indice);
    expect(r.convidados).toBe(100);
    expect(r.secoes.map((s) => s.custo)).toEqual([266.1, 474.92].map((v) => expect.closeTo(v, 8)));
    expect(r.equipe.find((l) => l.id === 'garcom')?.quantidade).toBe(5);
    expect(r.resumo.cmv).toBeCloseTo(266.1 + 474.92 + 300, 8);
    expect(r.resumo.subtotal).toBeCloseTo(1041.02 + 1200 + 1770 + 150 + 200, 8);
    expect(r.resumo.preco).toBeCloseTo(4361.02 / 0.6, 8);
    expect(r.peso).toEqual({ total: 17000, porPessoa: 170 });
    expect(r.adicionais).toEqual([]);
    expect(r.avisos).toEqual([]);
  });

  it('tira a parte adicional do preço principal e dá a ela um preço próprio', () => {
    const r = calcularCardapio(montar([entradas, { ...sobremesas, adicional: true }]), indice);
    expect(r.resumo.cmv).toBeCloseTo(266.1 + 300, 8);
    expect(r.peso.total).toBe(6000);
    expect(r.adicionais).toHaveLength(1);
    expect(r.adicionais[0]).toMatchObject({ secaoId: 's-sobremesas', titulo: 'Sobremesas' });
    expect(r.adicionais[0].preco).toBeCloseTo(474.92 / 0.6, 8);
    expect(r.adicionais[0].porConvidado).toBeCloseTo(474.92 / 0.6 / 100, 8);
  });

  it('soma os encargos à parte sem mudar o preço exibido', () => {
    const cardapio = montar([entradas]);
    const semImposto = calcularCardapio(cardapio, indice).resumo;
    const comImposto = calcularCardapio({ ...cardapio, percentuais: { ...cardapio.percentuais, impostoPct: 15 } }, indice).resumo;
    expect(comImposto.preco).toBeCloseTo(semImposto.preco, 10);
    expect(comImposto.encargos).toBeCloseTo(semImposto.preco * 0.15, 8);
  });

  it('avisa sem convidados e com preço abaixo do custo', () => {
    const semConvidados = calcularCardapio(montar([entradas], null), indice);
    expect(semConvidados.avisos.map(textoAviso)).toEqual(['Informe o número de convidados']);
    expect(semConvidados.resumo.porConvidado).toBe(0);
    const cardapio = montar([entradas]);
    const prejuizo = calcularCardapio({ ...cardapio, percentuais: { ...cardapio.percentuais, margemPct: -5 } }, indice);
    expect(prejuizo.avisos.map(textoAviso)).toEqual(['O preço está abaixo do custo']);
  });

  it('não altera o cardápio recebido', () => {
    const cardapio = montar([entradas, sobremesas]);
    const copia = structuredClone(cardapio);
    calcularCardapio(cardapio, indice);
    expect(cardapio).toEqual(copia);
  });

  it('calcula o cardápio recém-criado, ainda sem partes', () => {
    const novo = criarCardapio({ id: 'c0', nome: 'Novo', agora: '2026-09-16T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras);
    const r = calcularCardapio(novo, indice);
    expect(r.secoes).toEqual([]);
    expect(r.adicionais).toEqual([]);
    expect(r.avisos).toEqual([]);
    expect(r.peso).toEqual({ total: 0, porPessoa: 0 });
    expect(r.resumo.cmv).toBeCloseTo(300, 8);
    expect(r.resumo.subtotal).toBeCloseTo(300 + 1200 + 1770 + 150 + 200, 8);
    expect(r.resumo.preco).toBeCloseTo(3620 / 0.6, 8);
    expect(r.adicionaisEscolhidos).toEqual([]);
    expect(r.comAdicionais).toEqual({ porConvidado: r.resumo.porConvidado, total: r.resumo.preco });
  });

  const daPlanilha = (id: string) => ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === id) as (typeof ADICIONAIS_DAS_PLANILHAS)[number];

  it('os adicionais do banco escolhidos (pedido de 02/10/2026) entram em comAdicionais pela conta da planilha deles, para estes convidados, sem mudar o preço do cardápio', () => {
    const PAELLA = daPlanilha('estacao-paella');
    const CREPE = daPlanilha('carrinho-crepe');
    const base = montar([entradas, sobremesas]);
    const sem = calcularCardapio(base, indice);
    const r = calcularCardapio({ ...base, adicionaisEscolhidos: [PAELLA, CREPE] }, indice);
    // O resumo (preço do cardápio) e as partes adicionais do cardápio não mudam
    expect(r.resumo).toEqual(sem.resumo);
    expect(r.adicionais).toEqual([]);
    expect(r.secoes).toEqual(sem.secoes);
    // Cada escolhido com o valor da conta da planilha a 100 convidados (R$ 41,98 e R$ 122,89) e o total para eles
    const paella = valorPorConvidado(PAELLA, 100);
    const crepe = valorPorConvidado(CREPE, 100);
    expect(paella).toBeCloseTo(41.98, 2);
    expect(crepe).toBeCloseTo(122.89, 2);
    expect(r.adicionaisEscolhidos).toEqual([
      { id: 'estacao-paella', nome: 'Paella espanhola', porConvidado: paella, total: paella * 100 },
      { id: 'carrinho-crepe', nome: 'Crepe II', porConvidado: crepe, total: crepe * 100 },
    ]);
    expect(r.adicionaisEscolhidos[0].total).toBeCloseTo(4198.35, 2);
    expect(r.comAdicionais.porConvidado).toBeCloseTo(sem.resumo.porConvidado + paella + crepe, 8);
    expect(r.comAdicionais.total).toBeCloseTo(sem.resumo.preco + (paella + crepe) * 100, 8);
    // Com outro número de convidados, a conta do adicional muda (a equipe é fixa): 50 convidados pagam mais por cabeça
    const cinquenta = calcularCardapio({ ...base, convidados: 50, adicionaisEscolhidos: [PAELLA] }, indice);
    expect(cinquenta.adicionaisEscolhidos[0].porConvidado).toBeCloseTo(valorPorConvidado(PAELLA, 50), 8);
    expect(cinquenta.adicionaisEscolhidos[0].porConvidado).toBeCloseTo(52.65, 2);
    expect(cinquenta.adicionaisEscolhidos[0].total).toBeCloseTo(52.65 * 50, 0);
    expect(r.comAdicionais.total).toBeCloseTo(r.comAdicionais.porConvidado * 100, 8);
    expect(r.avisos).toEqual([]);
  });

  it('sem convidados, o total de cada adicional escolhido é zero e o total com adicionais é só o preço; o por convidado soma o valor da planilha deles (os pax dela)', () => {
    const PAELLA = daPlanilha('estacao-paella');
    const r = calcularCardapio({ ...montar([entradas], null), adicionaisEscolhidos: [PAELLA] }, indice);
    const paella = valorPorConvidado(PAELLA, 0);
    expect(paella).toBe(valorPorConvidado(PAELLA, 100));
    expect(r.adicionaisEscolhidos).toEqual([{ id: 'estacao-paella', nome: 'Paella espanhola', porConvidado: paella, total: 0 }]);
    expect(r.resumo.porConvidado).toBe(0);
    expect(r.comAdicionais).toEqual({ porConvidado: paella, total: r.resumo.preco });
    // A ilha também tem a conta da planilha (06/10/2026): a 100 convidados, R$ 105,97 por convidado e R$ 10.596,66 no total
    const ilha = calcularCardapio({ ...montar([entradas]), adicionaisEscolhidos: [daPlanilha('ilha-sobremesas')] }, indice);
    expect(ilha.adicionaisEscolhidos).toHaveLength(1);
    expect(ilha.adicionaisEscolhidos[0]).toMatchObject({ id: 'ilha-sobremesas', nome: 'Ilha de sobremesas e mesa de café' });
    expect(ilha.adicionaisEscolhidos[0].porConvidado).toBeCloseTo(105.97, 2);
    expect(ilha.adicionaisEscolhidos[0].total).toBeCloseTo(10596.66, 2);
    expect(r.avisos.map(textoAviso)).toEqual(['Informe o número de convidados']);
  });

  it('calcular não altera a lista de adicionais escolhidos do cardápio', () => {
    const cardapio = { ...montar([entradas]), adicionaisEscolhidos: [daPlanilha('estacao-paella')] };
    const copia = structuredClone(cardapio);
    calcularCardapio(cardapio, indice);
    expect(cardapio).toEqual(copia);
  });
});
