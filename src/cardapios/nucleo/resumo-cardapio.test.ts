import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste } from '@/cardapios/testes/comandos-apoio';
import { indexarCatalogo } from './catalogo';
import { criarCardapio } from './criar-cardapio';
import { ordenarPorAtualizacao, resumirCardapio } from './resumo-cardapio';

const cardapio = (id: string, atualizadoEm: string) =>
  criarCardapio({ id, nome: `Cardápio ${id}`, agora: atualizadoEm, convidados: 100 }, CATALOGO_MINI.regras);

describe('resumo da lista de cardápios', () => {
  it('leva os dados da lista e o preço do último cálculo salvo', () => {
    const semCalculo = cardapio('c1', '2026-09-17T10:00:00.000Z');
    expect(resumirCardapio(semCalculo)).toEqual({
      id: 'c1',
      nome: 'Cardápio c1',
      servicoId: null,
      tipoId: null,
      formatoNome: null,
      servicos: [],
      convidados: 100,
      etapa: 1,
      status: 'rascunho',
      uso: 'base',
      baseNome: '',
      cliente: '',
      atualizadoEm: '2026-09-17T10:00:00.000Z',
      total: null,
      porConvidado: null,
    });

    const calculado = {
      ...semCalculo,
      ultimoCalculo: { convidados: 100, subtotal: 3620, total: 6033.33, porConvidado: 60.3333, calculadoEm: '2026-09-17T10:05:00.000Z' },
    };
    expect(resumirCardapio(calculado)).toMatchObject({ total: 6033.33, porConvidado: 60.3333 });
  });

  it('leva os nomes dos serviços do modelo usados no cardápio, na ordem deles', () => {
    const comServicos = aplicarTodos(
      cardapio('c1', '2026-09-30T10:00:00.000Z'),
      [
        { tipo: 'usarServico', servicoId: 'servico-jantar', nome: 'Jantar', usar: true, ordem: ['servico-coquetel-volante', 'servico-jantar'] },
        { tipo: 'usarServico', servicoId: 'servico-coquetel-volante', nome: 'Coquetel volante', usar: true, ordem: ['servico-coquetel-volante', 'servico-jantar'] },
      ],
      contextoDeTeste(indexarCatalogo(CATALOGO_MINI)),
    );
    expect(resumirCardapio(comServicos)).toMatchObject({ servicos: ['Coquetel volante', 'Jantar'], servicoId: null, tipoId: null, formatoNome: null });
    // O cardápio gravado antes (com o serviço da base) não tem serviços do modelo
    const deAntes = aplicarTodos(cardapio('c2', '2026-09-20T10:00:00.000Z'), [{ tipo: 'escolherServico', servicoId: 'almoco-jantar' }], contextoDeTeste(indexarCatalogo(CATALOGO_MINI)));
    expect(resumirCardapio({ ...deAntes, fluxo: 1, etapa: 3 })).toMatchObject({ servicos: [], servicoId: 'almoco-jantar', etapa: 3 });
  });

  it('ordena do mais recente para o mais antigo, sem mudar a lista recebida', () => {
    const lista = [
      resumirCardapio(cardapio('antigo', '2026-09-10T10:00:00.000Z')),
      resumirCardapio(cardapio('novo', '2026-09-17T10:00:00.000Z')),
      resumirCardapio(cardapio('meio', '2026-09-15T10:00:00.000Z')),
    ];
    expect(ordenarPorAtualizacao(lista).map((resumo) => resumo.id)).toEqual(['novo', 'meio', 'antigo']);
    expect(lista.map((resumo) => resumo.id)).toEqual(['antigo', 'novo', 'meio']);
  });
});
