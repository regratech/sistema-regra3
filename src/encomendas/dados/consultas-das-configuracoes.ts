// Os dados das Configurações da loja: as mesmas consultas das Encomendas (adm/frete, adm/cupons, dados/consultas-entregas
// e componentes/identidade-visual), pelo repositório do servidor, e as duas rotas do nome da loja (dados/remotos.ts). A
// configuração está em telas/pedido/dados.ts (useConfiguracao) e telas/produtos/usar-salvar-configuracao.ts; os
// entregadores e os veículos, em telas/pedido/dados.ts.
import { useQuery } from '@tanstack/react-query';
import type { ContatoDoBuffet } from '@/encomendas/dominio/atribuicao';
import type { Cupom } from '@/encomendas/dominio/cupons';
import type { ConfiguracaoDoFrete } from '@/encomendas/dominio/frete';
import type { IdentidadeVisual } from '@/encomendas/dominio/identidade-visual';
import type { ContaDaEquipe } from '@/encomendas/dominio/usuarios';
import { chamarEncomendas } from './api';
import { chamarRepositorio, chavesDasEncomendas } from './repositorio';

/** A configuração do frete. Gravar: `chamarRepositorio<ConfiguracaoDoFrete>('frete', 'salvar', c)`. */
export function useFrete() {
  return useQuery({ queryKey: chavesDasEncomendas.frete, queryFn: () => chamarRepositorio<ConfiguracaoDoFrete>('frete', 'obter') });
}

/** Os cupons de desconto, com os usos. Gravar: `chamarRepositorio<Cupom>('cupons', 'salvar', cupom)`. */
export function useCupons() {
  return useQuery({ queryKey: chavesDasEncomendas.cupons, queryFn: () => chamarRepositorio<Cupom[]>('cupons', 'listar') });
}

/** O contato do responsável, que o entregador vê; `null` = não configurado. Gravar: `contatoDoBuffet.salvar`. */
export function useContatoDoBuffet() {
  return useQuery({
    queryKey: chavesDasEncomendas.contatoDoBuffet,
    queryFn: async () => (await chamarRepositorio<ContatoDoBuffet | null>('contatoDoBuffet', 'obter')) ?? null,
  });
}

/** As contas da equipe (cozinha e entregador), nunca com a senha. Gravar: `usuarios.salvar` (DadosDaConta). */
export function useUsuarios() {
  return useQuery({ queryKey: chavesDasEncomendas.usuarios, queryFn: () => chamarRepositorio<ContaDaEquipe[]>('usuarios', 'listar') });
}

/** O logo, as cores, o banner e a frase da loja. Gravar: `identidade.salvar`, `salvarConjunto` e `removerConjunto`. */
export function useIdentidadeVisual() {
  return useQuery({ queryKey: chavesDasEncomendas.identidade, queryFn: () => chamarRepositorio<IdentidadeVisual>('identidade', 'obter') });
}

/** O link que um nome de loja daria. */
export interface LinkDoNome {
  muda: boolean;
  /** O endereço novo inteiro (`https://menu.festasalva.com.br/<nome>`), quando muda. */
  endereco?: string;
  /** Por que o nome não serve (o texto do servidor). */
  erro?: string;
}

/** O link que o nome daria: `muda` com o endereço novo, para a confirmação, ou o `erro`. Não grava nada. */
export const linkDoNome = (nome: string) => chamarEncomendas<LinkDoNome>(`/api/buffet/link?nome=${encodeURIComponent(nome)}`);

/**
 * Salva o nome da loja e, quando muda, o link da vitrine (a recusa vem em `ErroDasEncomendas`, com o texto do servidor).
 * Quem chama relê a entrada quando o link mudou: o endereço guardado é o de antes.
 */
export async function salvarNomeDaLoja(nome: string): Promise<void> {
  await chamarEncomendas('/api/buffet/nome', { method: 'POST', body: JSON.stringify({ nome }) });
}
