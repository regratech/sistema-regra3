// O escopo da Precificação (14/10/2026, pedido da dona): o admin da Regra 3
// escolhe um buffet no mesmo seletor do CRM e passa a ver a precificação COMO
// aquele buffet: os orçamentos, clientes e negócios dele, as receitas da base
// e as dele, os preços da região dele, a margem e o imposto do Financeiro dele
// e as diárias da equipe dele. Assim dá para simular como um usuário normal.
//
// O buffet comum não passa por aqui: o escopo é o de Produtos e preços.
import { useMemo, type ReactNode } from 'react';
import { CrmEscopoProvider, PonteDoEscopo, useEscopo } from '@/contexts/CrmEscopoContext';
import BuffetPicker from '@/components/crm/BuffetPicker';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useProdutosEscopo, type ProdutosEscopo } from '@/hooks/use-produtos';

/** Só o admin ganha o escopo do CRM (que cria a empresa do CRM ao abrir). */
export function ComEscopoDoAdmin({ children }: { children: ReactNode }) {
  const { isAdmin, loading } = useIsAdmin();
  if (loading) return null;
  return isAdmin ? <CrmEscopoProvider>{children}</CrmEscopoProvider> : <>{children}</>;
}

export interface PrecificacaoEscopo extends ProdutosEscopo {
  /** O admin está vendo como um buffet. */
  simulando: boolean;
  /** O seletor de buffet para o cabeçalho (só o admin). */
  seletor: ReactNode;
}

export function usePrecificacaoEscopo(): PrecificacaoEscopo {
  const bruto = useProdutosEscopo();
  // O useProdutosEscopo devolve um objeto novo a cada render: sem fixar pelo
  // que tem dentro, o seletor também nascia novo a cada render, e a tela que o
  // põe no cabeçalho (useSetHeaderActions) entrava em laço para o admin
  // (16/10/2026, achado ao juntar a proposta no orçamento).
  const { isAdmin, empresaId, podeEditar, pronto, carregando, erro } = bruto;
  const base = useMemo<ProdutosEscopo>(
    () => ({ isAdmin, empresaId, podeEditar, pronto, carregando, erro }),
    [isAdmin, empresaId, podeEditar, pronto, carregando, erro],
  );
  const crm = useEscopo();
  return useMemo(() => {
    if (!base.isAdmin) return { ...base, simulando: false, seletor: null };
    const alvo = crm.empresaAlvo;
    return {
      ...base,
      // Como o buffet: a empresa dele em tudo, e as leituras de Produtos
      // (preço e região) também as dele.
      isAdmin: false,
      empresaId: alvo,
      podeEditar: true,
      pronto: base.pronto && crm.escopoPronto && !!alvo,
      carregando: base.carregando || !crm.escopoPronto,
      simulando: true,
      seletor: <PonteDoEscopo valor={crm}><BuffetPicker compacto /></PonteDoEscopo>,
    };
  }, [base, crm]);
}
