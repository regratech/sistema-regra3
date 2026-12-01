/** Apoio dos testes das etapas: o editor com o cardápio pedido, sem rotas nem API. */
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { indiceGravado } from '@/cardapios/testes/catalogo-gravado';
import { ProvedorDoEditor } from '../cardapio/editor';
import { useLojaCardapio } from '../cardapio/loja';
// MUDANÇA NO REGRA+: no gerador o vitest carregava este arquivo como setup das telas; aqui o setup do app é um só.
import './preparar-telas';

function EditorDeTeste({ children }: { children: ReactNode }) {
  const cardapio = useLojaCardapio((estado) => estado.cardapio);
  if (!cardapio) return null;
  return (
    <ProvedorDoEditor indice={indiceGravado()} cardapio={cardapio}>
      {children}
    </ProvedorDoEditor>
  );
}

/**
 * Põe o cardápio na loja e abre as telas pedidas. `cardapioAtual` lê o cardápio depois das alterações;
 * `trocarTelas` mostra outras telas com o mesmo cardápio.
 */
export function abrirEditor(cardapio: Cardapio, telas: ReactNode) {
  useLojaCardapio.getState().carregar(cardapio);
  const usuario = userEvent.setup();
  const tela = render(<EditorDeTeste>{telas}</EditorDeTeste>);
  return {
    usuario,
    cardapioAtual: () => useLojaCardapio.getState().cardapio,
    trocarTelas: (novas: ReactNode) => tela.rerender(<EditorDeTeste>{novas}</EditorDeTeste>),
    ...tela,
  };
}
