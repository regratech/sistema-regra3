import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { indexarCatalogo } from './catalogo';
import { criarCardapio } from './criar-cardapio';
import {
  BIBLIOTECA_VAZIA,
  bibliotecaDeFormatosSchema,
  conferirBiblioteca,
  formatoComoTipo,
  indiceComNomes,
  mesmasPartes,
  rotuloDaParte,
  tipoDoCardapio,
} from './formatos';
import { cardapioSchema, type FormatoProprio } from './modelo';

const indice = indexarCatalogo(CATALOGO_MINI);

const EXECUTIVO: FormatoProprio = {
  id: 'proprio-1',
  servicoId: 'almoco-jantar',
  nome: 'Almoço executivo',
  partes: [
    { id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] },
    { id: 'parte-2', nome: 'Acompanhamentos', quantidade: null, blocosIds: ['aj-guarnicao', 'aj-massas'] },
  ],
};

const cardapioNovo = () => criarCardapio({ id: 'c1', nome: 'Casamento', agora: '2026-09-21T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras);

describe('formatos próprios', () => {
  it('cada parte vira um grupo, como nos tipos da Regra 3: o nome da parte, a quantidade e os blocos como fontes', () => {
    const tipo = formatoComoTipo(EXECUTIVO);
    expect(tipo).toMatchObject({ id: 'proprio-1', servicoId: 'almoco-jantar', nome: 'Almoço executivo' });
    expect(tipo.grupos).toEqual([
      { id: 'parte-1', rotulo: 'Entradas', quantidade: 2, fontes: [{ tipo: 'bloco', blocoId: 'aj-saladas-verdes' }], faltantes: [] },
      {
        id: 'parte-2',
        rotulo: 'Acompanhamentos',
        quantidade: null,
        fontes: [
          { tipo: 'bloco', blocoId: 'aj-guarnicao' },
          { tipo: 'bloco', blocoId: 'aj-massas' },
        ],
        faltantes: [],
      },
    ]);
  });

  it('no cartão, a parte aparece como nos tipos: "2 entradas", ou só o nome quando não tem número', () => {
    expect(rotuloDaParte(EXECUTIVO.partes[0])).toBe('2 entradas');
    expect(rotuloDaParte(EXECUTIVO.partes[1])).toBe('Acompanhamentos');
  });

  it('o tipo do cardápio é a cópia do formato próprio, quando há; senão, o tipo da Regra 3 pelo id', () => {
    const cardapio = { ...cardapioNovo(), servicoId: 'almoco-jantar', tipoId: 'almoco-jantar-tipo-2' };
    expect(tipoDoCardapio(cardapio, indice)?.nome).toBe('Tipo 2');
    const comCopia = { ...cardapio, tipoId: 'proprio-1', formatoProprio: EXECUTIVO };
    expect(tipoDoCardapio(comCopia, indice)).toEqual(formatoComoTipo(EXECUTIVO));
    expect(tipoDoCardapio(cardapioNovo(), indice)).toBeNull();
  });

  it('um cardápio novo não tem cópia, e um cardápio salvo antes dos formatos abre sem ela', () => {
    expect(cardapioNovo().formatoProprio).toBeNull();
    const { formatoProprio: _semCopia, ...salvoAntes } = cardapioNovo();
    expect(cardapioSchema.parse(salvoAntes).formatoProprio).toBeNull();
  });

  it('os nomes trocados valem no índice; a base continua com o nome original', () => {
    const renomeado = indiceComNomes(indice, { 'almoco-jantar-tipo-2': 'Almoço completo', 'nao-existe': 'Nada' });
    expect(renomeado.tipos.get('almoco-jantar-tipo-2')?.nome).toBe('Almoço completo');
    expect(renomeado.tipos.has('nao-existe')).toBe(false);
    expect(indice.tipos.get('almoco-jantar-tipo-2')?.nome).toBe('Tipo 2');
    expect(renomeado.catalogo.tipos[0].nome).toBe('Tipo 2');
    expect(indiceComNomes(indice, {})).toBe(indice);
  });

  it('a biblioteca vazia é uma biblioteca válida', () => {
    expect(bibliotecaDeFormatosSchema.parse(BIBLIOTECA_VAZIA)).toEqual({ formatos: [], nomes: {} });
  });

  it('confere a biblioteca contra a base: serviço que existe (mesmo sem produtos), blocos que existem, ids sem repetição, nomes de formatos da base', () => {
    const comBrunch = indexarCatalogo({
      ...CATALOGO_MINI,
      servicos: [...CATALOGO_MINI.servicos, { ...CATALOGO_MINI.servicos[0], id: 'brunch', nome: 'Brunch', disponivel: false, tiposIds: [] }],
    });
    expect(conferirBiblioteca({ formatos: [EXECUTIVO], nomes: { 'almoco-jantar-tipo-2': 'Almoço completo' } }, indice)).toEqual([]);
    expect(conferirBiblioteca({ formatos: [{ ...EXECUTIVO, servicoId: 'sem-servico' }], nomes: {} }, indice)).toEqual([
      'Almoço executivo: serviço não encontrado',
    ]);
    // A família ainda sem produtos na base aceita formatos seus (pedido de 02/10/2026)
    expect(conferirBiblioteca({ formatos: [{ ...EXECUTIVO, servicoId: 'brunch' }], nomes: {} }, comBrunch)).toEqual([]);
    const semBloco = { ...EXECUTIVO, partes: [{ ...EXECUTIVO.partes[0], blocosIds: ['aj-nao-existe'] }] };
    expect(conferirBiblioteca({ formatos: [semBloco], nomes: {} }, indice)).toEqual(['Almoço executivo: bloco aj-nao-existe não encontrado na base']);
    const partesRepetidas = { ...EXECUTIVO, partes: [EXECUTIVO.partes[0], EXECUTIVO.partes[0]] };
    expect(conferirBiblioteca({ formatos: [partesRepetidas], nomes: {} }, indice)).toEqual(['Almoço executivo: parte parte-1 repetida']);
    expect(conferirBiblioteca({ formatos: [EXECUTIVO, EXECUTIVO], nomes: {} }, indice)).toEqual(['formato proprio-1 repetido']);
    expect(conferirBiblioteca({ formatos: [], nomes: { 'tipo-que-nao-existe': 'X' } }, indice)).toEqual([
      'nome trocado de um formato que não existe na base: tipo-que-nao-existe',
    ]);
  });

  it('duas versões do formato têm as mesmas partes quando só o nome mudou', () => {
    expect(mesmasPartes(EXECUTIVO, { ...EXECUTIVO, nome: 'Executivo' })).toBe(true);
    expect(mesmasPartes(EXECUTIVO, { ...EXECUTIVO, partes: [EXECUTIVO.partes[0]] })).toBe(false);
    expect(mesmasPartes(EXECUTIVO, { ...EXECUTIVO, partes: [{ ...EXECUTIVO.partes[0], quantidade: 3 }, EXECUTIVO.partes[1]] })).toBe(false);
  });
});
