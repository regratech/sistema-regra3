// Os dois estados em que nenhuma das três telas do Financeiro tem o que mostrar
// — e que só acontecem para o ADMIN, que enxerga todos os buffets:
//
//   1. ainda não escolheu um buffet no seletor;
//   2. escolheu um buffet que nunca abriu o ERP (não existe empresa para ele).
//
// Fica em um lugar só porque a explicação precisa ser a mesma nas três telas:
// "está vazio" e "não é seu" são diagnósticos diferentes, e confundir os dois é
// o que faz alguém achar que o sistema perdeu os dados do aluno.
import { Wallet } from 'lucide-react';
import { Vazio } from '@/components/crm/Campos';
import type { FinanceiroEscopo } from '@/hooks/use-financeiro';

/** Devolve o aviso a mostrar, ou null quando a tela pode seguir normalmente. */
export function estadoDoBuffet(escopo: Pick<FinanceiroEscopo,
  'isAdmin' | 'adminUserId' | 'buffetSemFinanceiro'>): React.ReactNode | null {
  if (!escopo.isAdmin) return null;

  if (!escopo.adminUserId) {
    return (
      <Vazio
        icone={Wallet}
        titulo="Escolha um buffet"
        descricao="Selecione o buffet no seletor acima para ver o financeiro dele."
      />
    );
  }

  if (escopo.buffetSemFinanceiro) {
    return (
      <Vazio
        icone={Wallet}
        titulo="Este buffet ainda não tem financeiro"
        descricao="A conta existe, mas ninguém abriu o CRM nem o Financeiro por lá — então não há empresa criada para pendurar custos e faturamento. Assim que o aluno entrar em qualquer uma das duas telas, os dados aparecem aqui."
      />
    );
  }

  return null;
}
