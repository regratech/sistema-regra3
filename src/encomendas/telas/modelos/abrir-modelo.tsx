import { Navigate } from 'react-router-dom';
import { useProdutos, useReceitas } from '@/encomendas/dados/consultas-da-producao';
import { useEmbalagens } from '@/encomendas/dados/consultas-dos-produtos';
import { JanelaDoProduto } from '../produtos/janela-do-produto';
import { enderecoDaReceita } from '../produtos/produtos-regras';
import { JanelaDoModelo } from './janela-do-modelo';
import { copiaDaReceita, copiaDoProduto, type ItemParaAbrir } from './modelos-regras';

/**
 * Abrir um produto ou uma receita de Modelos festa salva (pedido da dona de 11/11/2026: "abrir produtos e receitas ao
 * clicar", com a informação inteira). O que a loja já tem abre a cópia dela, como em Produtos e Receitas (a janela do
 * produto, com a edição de sempre, e a página da receita). O que a loja ainda não copiou abre a janela só de leitura do
 * Festa salva (`JanelaDoModelo`), com "Copiar para a minha loja". Cada item é lido pelo próprio id: nada de um item passa
 * para outro.
 */
export function AbrirModelo({ aberto, aoFechar }: { aberto: ItemParaAbrir; aoFechar(): void }) {
  if (!aberto.noBuffet) return <JanelaDoModelo key={`${aberto.item}:${aberto.id}`} item={aberto.item} id={aberto.id} aoFechar={aoFechar} />;
  return aberto.item === 'produto' ? <ProdutoDaLoja key={aberto.id} id={aberto.id} aoFechar={aoFechar} /> : <ReceitaDaLoja id={aberto.id} aoFechar={aoFechar} />;
}

// A lista lida antes da cópia ainda não tem o item: enquanto ela é relida, nada aparece, em vez da janela que oferece
// copiar o que a loja já tem. Relida e ainda sem a cópia (saiu agora há pouco), abre o do Festa salva.

function ProdutoDaLoja({ id, aoFechar }: { id: string; aoFechar(): void }) {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  if (!produtos.data || !embalagens.data) return produtos.isError || embalagens.isError ? <JanelaDoModelo item="produto" id={id} aoFechar={aoFechar} /> : null;
  const produto = copiaDoProduto(produtos.data, id);
  if (!produto) return produtos.isFetching ? null : <JanelaDoModelo item="produto" id={id} aoFechar={aoFechar} />;
  return <JanelaDoProduto key={produto.id} produto={produto} embalagens={embalagens.data} aoFechar={aoFechar} />;
}

function ReceitaDaLoja({ id, aoFechar }: { id: string; aoFechar(): void }) {
  const receitas = useReceitas();
  if (!receitas.data) return receitas.isError ? <JanelaDoModelo item="receita" id={id} aoFechar={aoFechar} /> : null;
  const receita = copiaDaReceita(receitas.data, id);
  if (!receita) return receitas.isFetching ? null : <JanelaDoModelo item="receita" id={id} aoFechar={aoFechar} />;
  return <Navigate to={enderecoDaReceita(receita.id)} />;
}
