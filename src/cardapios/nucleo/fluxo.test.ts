import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste } from '@/cardapios/testes/comandos-apoio';
import { indexarCatalogo } from './catalogo';
import { criarCardapio } from './criar-cardapio';
import { atualizarFluxo } from './fluxo';
import { cardapioSchema, type Cardapio } from './modelo';

const indice = indexarCatalogo(CATALOGO_MINI);

/** Cardápio como os gravados antes do fluxo de 30/09/2026: o serviço da base, um formato só e o passo de antes. */
function gravadoAntes(etapa: Cardapio['etapa']): Cardapio {
  const montado = aplicarTodos(
    criarCardapio({ id: 'c1', nome: 'Casamento', agora: '2026-09-20T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras),
    [
      { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
      { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
    ],
    contextoDeTeste(indice),
  );
  return { ...montado, fluxo: 1, etapa };
}

/** Cardápio gravado no fluxo 2 (30/09/2026, com o passo Estrutura no 5): o passo de então. */
function gravadoNoFluxo2(etapa: Cardapio['etapa']): Cardapio {
  return { ...gravadoAntes(etapa), fluxo: 2 };
}

describe('atualizarFluxo', () => {
  it('o cardápio gravado antes (fluxo 1) abre na mesma tela em que estava, com o número novo dela', () => {
    // Criar → Serviços; Formato → Formato; Estrutura → Itens; Planilha → Planilha; Layout → Modelo; Finalizar → Finalizar
    const novos = ([1, 2, 3, 4, 5, 6] as const).map((etapa) => atualizarFluxo(gravadoAntes(etapa)).etapa);
    expect(novos).toEqual([2, 3, 4, 5, 1, 6]);
  });

  it('o cardápio gravado no fluxo 2 (com a Estrutura) abre na tela equivalente: o que estava na Estrutura abre na Planilha', () => {
    // Modelo, Serviços, Formato e Itens ficam; Estrutura (5) → Planilha (5); Planilha (6) → 5; Finalizar (7) → 6
    const novos = ([1, 2, 3, 4, 5, 6, 7] as const).map((etapa) => atualizarFluxo(gravadoNoFluxo2(etapa)));
    expect(novos.map((cardapio) => cardapio.etapa)).toEqual([1, 2, 3, 4, 5, 5, 6]);
    expect(novos.every((cardapio) => cardapio.fluxo === 3)).toBe(true);
  });

  it('só o passo e o fluxo mudam: o serviço da base, o formato, as partes e os itens continuam iguais, sem serviços do modelo', () => {
    const antes = gravadoAntes(3);
    const copia = structuredClone(antes);
    const depois = atualizarFluxo(antes);
    expect(depois).toEqual({ ...copia, fluxo: 3, etapa: 4 });
    expect(depois.servicos).toEqual([]);
    // O cardápio recebido não é alterado
    expect(antes).toEqual(copia);
    expect(cardapioSchema.safeParse(depois).success).toBe(true);

    // O mesmo para o cardápio do fluxo 2
    const doFluxo2 = gravadoNoFluxo2(7);
    const copiaDo2 = structuredClone(doFluxo2);
    expect(atualizarFluxo(doFluxo2)).toEqual({ ...copiaDo2, fluxo: 3, etapa: 6 });
    expect(doFluxo2).toEqual(copiaDo2);
  });

  it('o cardápio que já está no fluxo novo não muda (nem quando é atualizado duas vezes)', () => {
    for (const etapa of [1, 2, 3, 4, 5, 6] as const) {
      const novo: Cardapio = { ...gravadoAntes(etapa), fluxo: 3 };
      expect(atualizarFluxo(novo)).toBe(novo);
    }
    const umaVez = atualizarFluxo(gravadoAntes(3));
    expect(atualizarFluxo(umaVez)).toBe(umaVez);
    expect(atualizarFluxo(umaVez).etapa).toBe(4);
    const doFluxo2 = atualizarFluxo(gravadoNoFluxo2(5));
    expect(atualizarFluxo(doFluxo2)).toBe(doFluxo2);
    expect(doFluxo2.etapa).toBe(5);
  });

  it('o arquivo gravado antes (sem "fluxo" nem "servicos") é lido como fluxo 1 e atualizado ao abrir', () => {
    const { fluxo: _fluxo, servicos: _servicos, ...arquivo } = gravadoAntes(4);
    const lido = cardapioSchema.parse(arquivo);
    expect(lido).toMatchObject({ fluxo: 1, servicos: [], etapa: 4 });
    expect(atualizarFluxo(lido)).toMatchObject({ fluxo: 3, servicos: [], etapa: 5, servicoId: 'almoco-jantar', tipoId: 'almoco-jantar-tipo-2' });
  });

  it('um cardápio do fluxo de antes com um passo que não era dele abre no passo 1', () => {
    expect(atualizarFluxo(gravadoAntes(7)).etapa).toBe(1);
  });
});
