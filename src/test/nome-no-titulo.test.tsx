// O nome que a tela dá ao título do cabeçalho (o cardápio aberto): aparece enquanto a tela está aberta e some ao sair.
import { act, render, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useNomeDoTitulo, useNomeNoTitulo } from '@/lib/nome-no-titulo';
import { getPageTitle } from '@/lib/page-title';

function Tela({ nome }: { nome: string | undefined }) {
  useNomeNoTitulo(nome);
  return null;
}

describe('nome no título', () => {
  it('o nome da tela aberta vai para o título e some ao sair', () => {
    const leitor = renderHook(() => useNomeDoTitulo());
    expect(leitor.result.current).toBeUndefined();
    const tela = render(<Tela nome="Casamento Ana" />);
    expect(leitor.result.current).toBe('Casamento Ana');
    expect(getPageTitle('/cardapios/abc', leitor.result.current)).toBe('Casamento Ana');
    tela.rerender(<Tela nome="Casamento Ana e Léo" />);
    expect(leitor.result.current).toBe('Casamento Ana e Léo');
    act(() => tela.unmount());
    expect(leitor.result.current).toBeUndefined();
    expect(getPageTitle('/cardapios/abc', leitor.result.current)).toBe('Cardápio');
  });

  it('nome vazio ou só com espaços deixa o título padrão', () => {
    const leitor = renderHook(() => useNomeDoTitulo());
    const tela = render(<Tela nome="   " />);
    expect(leitor.result.current).toBeUndefined();
    tela.unmount();
  });
});
