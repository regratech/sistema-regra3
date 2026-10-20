import { describe, expect, it } from 'vitest';
import type { ItemDaProposta, MomentoNaProposta } from '@/proposta/nucleo/dados';
import { descidaParaEquilibrar, paginarCardapio, sobraDaVaga, titulosNaPagina, type LeiauteDeCardapio } from '@/proposta/nucleo/paginacao';

const item = (nome: string, descricao = ''): ItemDaProposta => ({ id: nome, nome, descricao, selos: [] });

function momento(titulo: string, partes: [string, number][], extras: Partial<MomentoNaProposta> = {}): MomentoNaProposta {
  return {
    id: titulo,
    titulo,
    horario: '',
    chamada: '',
    descricao: '',
    observacao: '',
    fotos: [],
    partes: partes.map(([parte, quantos]) => ({
      id: parte,
      titulo: parte,
      itens: Array.from({ length: quantos }, (_, i) => item(`${parte} ${i + 1}`)),
    })),
    ...extras,
  };
}

/** Cabeçalho de 2 linhas, parte de 1 linha, item de 1 linha (+1 com descrição), observação de 1 linha. */
function leiaute(id: string, vagas: number, capacidade: number): LeiauteDeCardapio {
  return {
    id,
    vagas,
    capacidade,
    ocupa: {
      cabecalho: () => 2,
      parte: () => 1,
      item: (i) => (i.descricao === '' ? 1 : 2),
      observacao: (m) => (m.observacao === '' ? 0 : 1),
    },
  };
}

const resumo = (paginas: ReturnType<typeof paginarCardapio>) =>
  paginas.map((pagina) => ({
    leiaute: pagina.leiaute,
    vagas: pagina.vagas.map((vaga) => ({
      momento: vaga.momento.titulo,
      continuacao: vaga.continuacao,
      itens: vaga.momento.partes.flatMap((parte) => parte.itens.map((i) => i.nome)),
    })),
  }));

describe('paginarCardapio', () => {
  it('um momento por página quando o leiaute tem uma vaga', () => {
    const paginas = paginarCardapio([momento('Coquetel', [['Frios', 2]]), momento('Jantar', [['Massas', 1]])], [leiaute('pagina', 1, 20)]);
    expect(resumo(paginas)).toEqual([
      { leiaute: 'pagina', vagas: [{ momento: 'Coquetel', continuacao: false, itens: ['Frios 1', 'Frios 2'] }] },
      { leiaute: 'pagina', vagas: [{ momento: 'Jantar', continuacao: false, itens: ['Massas 1'] }] },
    ]);
  });

  it('segue a sequência de leiautes e repete o último: 1 momento na primeira página, depois 3 por página', () => {
    const momentos = ['A', 'B', 'C', 'D', 'E', 'F'].map((t) => momento(t, [['Parte', 1]]));
    const paginas = paginarCardapio(momentos, [leiaute('destaque', 1, 20), leiaute('colunas', 3, 20)]);
    expect(paginas.map((p) => [p.leiaute, p.vagas.map((v) => v.momento.titulo)])).toEqual([
      ['destaque', ['A']],
      ['colunas', ['B', 'C', 'D']],
      ['colunas', ['E', 'F']],
    ]);
  });

  it('o momento que não cabe continua na vaga seguinte, com o título repetido e a parte repetida', () => {
    // capacidade 7: cabeçalho 2 + parte 1 + 4 itens; a continuação repete cabeçalho e parte
    const paginas = paginarCardapio([momento('Jantar', [['Carnes', 6], ['Massas', 2]])], [leiaute('pagina', 1, 7)]);
    expect(resumo(paginas)).toEqual([
      { leiaute: 'pagina', vagas: [{ momento: 'Jantar', continuacao: false, itens: ['Carnes 1', 'Carnes 2', 'Carnes 3', 'Carnes 4'] }] },
      { leiaute: 'pagina', vagas: [{ momento: 'Jantar', continuacao: true, itens: ['Carnes 5', 'Carnes 6', 'Massas 1'] }] },
      { leiaute: 'pagina', vagas: [{ momento: 'Jantar', continuacao: true, itens: ['Massas 2'] }] },
    ]);
    const continuacao = paginas[1].vagas[0].momento;
    expect(continuacao.partes.map((p) => p.titulo)).toEqual(['Carnes', 'Massas']);
  });

  it('a continuação não repete descrição, frase de destaque, horário nem fotos; a observação fica no fim', () => {
    const grande = momento('Jantar', [['Carnes', 6]], {
      horario: '20h',
      chamada: 'O momento mais esperado',
      descricao: 'Servido à mesa',
      observacao: 'Bebidas à parte.',
      fotos: [{ arquivo: 'a.png', legenda: '' }],
    });
    const [primeira, segunda] = paginarCardapio([grande], [leiaute('pagina', 1, 7)]).map((p) => p.vagas[0].momento);
    expect(primeira).toMatchObject({ horario: '20h', chamada: 'O momento mais esperado', descricao: 'Servido à mesa', observacao: '' });
    expect(primeira.fotos).toHaveLength(1);
    expect(segunda).toMatchObject({ titulo: 'Jantar', horario: '', chamada: '', descricao: '', observacao: 'Bebidas à parte.', fotos: [] });
  });

  it('conta a descrição dos itens e a observação', () => {
    const m = momento('Jantar', [['Carnes', 0]], { observacao: 'Nota.' });
    m.partes[0].itens = [item('A', 'com molho'), item('B', 'com molho'), item('C')];
    // 2 + 1 + 2 + 2 = 7; o item C e a observação vão para a continuação
    expect(resumo(paginarCardapio([m], [leiaute('pagina', 1, 7)]))).toEqual([
      { leiaute: 'pagina', vagas: [{ momento: 'Jantar', continuacao: false, itens: ['A', 'B'] }] },
      { leiaute: 'pagina', vagas: [{ momento: 'Jantar', continuacao: true, itens: ['C'] }] },
    ]);
  });

  it('o espaço entre partes não conta antes da primeira parte da vaga', () => {
    const base = leiaute('pagina', 1, 7);
    const comEspaco: LeiauteDeCardapio = { ...base, ocupa: { ...base.ocupa, parte: (_parte, _momento, primeira) => (primeira ? 1 : 2) } };
    // 2 + (1 + 1) + (2 + 1) = 7: A e B cabem; C vai para a vaga seguinte, onde é a primeira parte
    const paginas = paginarCardapio([momento('Jantar', [['A', 1], ['B', 1], ['C', 1]])], [comEspaco]);
    expect(resumo(paginas).map((p) => p.vagas[0].itens)).toEqual([['A 1', 'B 1'], ['C 1']]);
  });

  it('põe pelo menos um item por vaga, mesmo que ele não caiba', () => {
    const paginas = paginarCardapio([momento('Jantar', [['Carnes', 2]])], [leiaute('pagina', 1, 2)]);
    expect(resumo(paginas).map((p) => p.vagas[0].itens)).toEqual([['Carnes 1'], ['Carnes 2']]);
  });

  it('sem momentos, não há páginas de cardápio', () => {
    expect(paginarCardapio([], [leiaute('pagina', 1, 10)])).toEqual([]);
  });
});

describe('título com página própria', () => {
  const evento = leiaute('evento', 1, 10);
  const inteira: LeiauteDeCardapio = { ...leiaute('inteira', 1, 10), propria: true };
  const paineis = leiaute('paineis', 2, 10);
  const propria = { paginaPropria: true };

  it('fica sozinho na página, no leiaute de um título só; os outros seguem a sequência do modelo', () => {
    const momentos = [momento('Coquetel', [['Frios', 2]]), momento('Jantar', [['Entradas', 2]]), momento('Sobremesa', [['Doces', 2]], propria), momento('Lanche', [['Salgados', 2]])];
    expect(resumo(paginarCardapio(momentos, [evento, inteira, paineis])).map((pagina) => [pagina.leiaute, pagina.vagas.map((vaga) => vaga.momento)])).toEqual([
      ['evento', ['Coquetel']],
      ['inteira', ['Jantar']],
      ['inteira', ['Sobremesa']],
      ['paineis', ['Lanche']],
    ]);
  });

  it('num leiaute de várias vagas, não divide a página com ninguém', () => {
    const momentos = [momento('A', [['a', 1]]), momento('B', [['b', 1]], propria), momento('C', [['c', 1]]), momento('D', [['d', 1]])];
    expect(resumo(paginarCardapio(momentos, [paineis])).map((pagina) => pagina.vagas.map((vaga) => vaga.momento))).toEqual([['A'], ['B'], ['C', 'D']]);
  });

  it('o 1º momento com página própria deixa vazia a 1ª página do modelo, que é de outro leiaute', () => {
    const momentos = [momento('Coquetel', [['Frios', 2]], propria), momento('Jantar', [['Entradas', 2]])];
    expect(resumo(paginarCardapio(momentos, [evento, inteira, paineis])).map((pagina) => [pagina.leiaute, pagina.vagas.map((vaga) => vaga.momento)])).toEqual([
      ['evento', []],
      ['inteira', ['Coquetel']],
      ['paineis', ['Jantar']],
    ]);
  });

  it('o que não cabe continua em outra página, também só dele', () => {
    const momentos = [momento('Jantar', [['Entradas', 12]], propria), momento('Sobremesa', [['Doces', 1]])];
    const paginas = resumo(paginarCardapio(momentos, [paineis]));
    expect(paginas.map((pagina) => pagina.vagas.map((vaga) => [vaga.momento, vaga.continuacao]))).toEqual([[['Jantar', false]], [['Jantar', true]], [['Sobremesa', false]]]);
  });

  it('com poucos itens, a lista desce para o meio do espaço livre; sem a página própria, fica onde o modelo a põe', () => {
    const [pagina] = paginarCardapio([momento('Sobremesa', [['Doces', 3]], propria)], [inteira]);
    // 10 de capacidade − 2 do cabeçalho − 1 da parte − 3 itens = 4 de sobra
    expect(sobraDaVaga(inteira, pagina.vagas[0])).toBe(4);
    expect(descidaParaEquilibrar(inteira, pagina.vagas[0])).toBe(2);
    const [comum] = paginarCardapio([momento('Sobremesa', [['Doces', 3]])], [inteira]);
    expect(descidaParaEquilibrar(inteira, comum.vagas[0])).toBe(0);
    const [cheia] = paginarCardapio([momento('Jantar', [['Entradas', 7]], propria)], [inteira]);
    expect(descidaParaEquilibrar(inteira, cheia.vagas[0])).toBe(0);
  });
});

describe('titulosNaPagina (pedido de 02/10/2026: o passo 6 mostra só o que está na página aberta na prévia)', () => {
  it('lista, por vaga, o título com as partes e os itens que a página mostra', () => {
    const jantar = momento('Jantar', [['Entradas', 2], ['Massas', 3]]);
    const paginas = paginarCardapio([jantar], [leiaute('p', 1, 7)]);
    expect(paginas).toHaveLength(2);
    expect(titulosNaPagina(paginas[0].vagas)).toEqual([
      { momentoId: 'Jantar', partes: [{ id: 'Entradas', itensIds: ['Entradas 1', 'Entradas 2'] }, { id: 'Massas', itensIds: ['Massas 1'] }] },
    ]);
    expect(titulosNaPagina(paginas[1].vagas)).toEqual([{ momentoId: 'Jantar', partes: [{ id: 'Massas', itensIds: ['Massas 2', 'Massas 3'] }] }]);
  });
});
