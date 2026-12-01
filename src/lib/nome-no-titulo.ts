// O nome que a tela aberta dá ao título do cabeçalho (hoje, o cardápio aberto em /cardapios/:id). A tela chama
// `useNomeNoTitulo(nome)`; o TopBar e a barra da marca (Sidebar) leem com `useNomeDoTitulo()` e passam a `getPageTitle`.
// Ao sair da tela o nome é limpo, para a tela seguinte não herdá-lo.
import { useEffect, useSyncExternalStore } from 'react';

let nomeAtual: string | undefined;
const ouvintes = new Set<() => void>();

function mudar(nome: string | undefined): void {
  if (nome === nomeAtual) return;
  nomeAtual = nome;
  ouvintes.forEach((ouvinte) => ouvinte());
}

const assinar = (ouvinte: () => void) => {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
};

/** Quem mostra o título: o nome que a tela deu, ou `undefined`. */
export function useNomeDoTitulo(): string | undefined {
  return useSyncExternalStore(assinar, () => nomeAtual);
}

/** Quem dá o nome: a tela aberta. `undefined` ou vazio deixa o título padrão da rota. */
export function useNomeNoTitulo(nome: string | undefined): void {
  useEffect(() => {
    mudar(nome?.trim() || undefined);
    return () => mudar(undefined);
  }, [nome]);
}
