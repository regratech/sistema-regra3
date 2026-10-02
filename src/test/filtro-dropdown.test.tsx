// Filtro do app: marcar TODAS as opções é o mesmo que não filtrar.
//
// Pedido do dono em 23/09/2026, olhando a aba Equipe: "atv e intv = todos".
// Marcar "Ativo" e "Inativo" mostrava exatamente as mesmas pessoas que
// "Ativos e inativos", mas o botão dizia "Ativo, Inativo", a opção de todos
// ficava apagada e a borda acendia como se houvesse filtro.
//
// O componente é compartilhado por 15 telas, então a regra se prova aqui uma
// vez só.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FiltroDropdown, { type OpcaoFiltro } from '@/components/FiltroDropdown';

const SITUACOES: OpcaoFiltro[] = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'inativo', label: 'Inativo' },
];

/** Monta o filtro com o menu já aberto. */
function montar(valores: string[], opcoes = SITUACOES, tudoEhTodos = true) {
  const onChange = vi.fn();
  render(
    <FiltroDropdown
      multi
      tudoEhTodos={tudoEhTodos}
      opcoes={opcoes}
      valores={valores}
      onChange={onChange}
      rotuloTodos="Ativos e inativos"
    />,
  );
  const botao = screen.getByRole('button');
  // Pelo teclado: o jsdom não tem PointerEvent de verdade, e é por ele que o
  // Radix abre no clique.
  fireEvent.keyDown(botao, { key: 'Enter' });
  return { onChange, botao };
}

// Nome exato: "Inativo" solto também casa com "Ativos e inativos".
const item = (nome: string) => screen.getByRole('menuitemcheckbox', { name: new RegExp(`^${nome}$`, 'i') });
const marcado = (nome: string) => item(nome).getAttribute('aria-checked') === 'true';

describe('FiltroDropdown: tudo marcado é o mesmo que todos', () => {
  it('marcar a última opção que faltava guarda a lista vazia', () => {
    const { onChange } = montar(['ativo']);
    fireEvent.click(item('Inativo'));
    // Não ['ativo','inativo']: lista vazia é o "todos" que o resto do app lê.
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('com tudo marcado, o botão volta a dizer "todos"', () => {
    const { botao } = montar(['ativo', 'inativo']);
    expect(botao.textContent).toContain('Ativos e inativos');
    expect(botao.textContent).not.toContain('Ativo,');
  });

  it('com tudo marcado, a opção de todos aparece marcada e os itens não', () => {
    montar(['ativo', 'inativo']);
    expect(marcado('Ativos e inativos')).toBe(true);
    expect(marcado('Ativo')).toBe(false);
    expect(marcado('Inativo')).toBe(false);
  });

  it('com tudo marcado, clicar num item deixa só aquele', () => {
    const { onChange } = montar(['ativo', 'inativo']);
    fireEvent.click(item('Ativo'));
    expect(onChange).toHaveBeenCalledWith(['ativo']);
  });

  it('filtro pela metade continua sendo filtro', () => {
    const { botao, onChange } = montar(['ativo']);
    expect(botao.textContent).toContain('Ativo');
    expect(botao.textContent).not.toContain('Ativos e inativos');
    fireEvent.click(item('Ativo'));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('com uma opção só, marcá-la não vira "todos"', () => {
    // Senão o clique se desfazia sozinho e o filtro ficava impossível de usar.
    const { onChange } = montar([], [{ value: 'ativo', label: 'Ativo' }]);
    fireEvent.click(item('Ativo'));
    expect(onChange).toHaveBeenCalledWith(['ativo']);
  });

  it('sem pedir, o filtro continua como sempre foi', () => {
    // A maioria dos filtros do app NÃO pode ganhar isto: onde existe registro
    // que nenhuma opção alcança (pessoa sem função, evento sem categoria),
    // marcar todas ESCONDE esse registro e não marcar nada o MOSTRA.
    const { onChange, botao } = montar(['ativo'], SITUACOES, false);
    fireEvent.click(item('Inativo'));
    expect(onChange).toHaveBeenCalledWith(['ativo', 'inativo']);
    expect(botao.textContent).not.toContain('Ativos e inativos');
  });

  it('valor guardado que não existe mais não impede o "todos"', () => {
    // Filtro salvo com uma função que sumiu da lista: marcar as que sobraram
    // ainda é "todos", e o valor órfão sai junto.
    const { onChange } = montar(['ativo', 'sommelier']);
    fireEvent.click(item('Inativo'));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
