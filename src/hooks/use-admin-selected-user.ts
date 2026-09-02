import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useIsAdmin } from './use-is-admin';
import { listarBuffets } from '@/lib/crm-store';

// Quem o ADMIN está olhando. O app tem dois seletores para a MESMA coisa:
//   • Operações / Próximas Ações / Calendário escolhem o USUÁRIO (dono).
//   • O CRM escolhe o BUFFET (empresa).
// São dois nomes para a mesma pessoa, e o `crm_buffets` já traz os dois ids
// juntos — então cada troca escreve nas duas chaves. Sem isso, escolher "Casa
// de Arte" no CRM e ir para Operações caía num usuário diferente, e o admin
// tinha que reescolher a cada aba.
const KEY = 'r3.adminSelectedUser';
const KEY_CRM = 'r3.crmEscopo';

const gravar = (chave: string, valor: string | null) => {
  try {
    if (valor) localStorage.setItem(chave, valor);
    else localStorage.removeItem(chave);
  } catch { /* storage indisponível: segue só em memória */ }
};

export function useAdminSelectedUser(): [string | null, (id: string | null) => void] {
  const { isAdmin } = useIsAdmin();
  // Mesma chave de cache do CrmEscopoProvider: a lista não é buscada duas vezes.
  const { data: buffets = [] } = useQuery({
    queryKey: ['crm', 'buffets'],
    enabled: isAdmin,
    staleTime: 5 * 60_000,
    queryFn: listarBuffets,
  });

  const [id, setIdState] = useState<string | null>(() => {
    try { return localStorage.getItem(KEY); } catch { return null; }
  });

  const setId = (v: string | null) => {
    setIdState(v);
    gravar(KEY, v);
    // Espelha no escopo do CRM. Sem buffet correspondente (lista ainda
    // carregando, ou usuário sem empresa) a chave do CRM fica como estava —
    // melhor manter o que havia do que apontar para o lugar errado.
    const buffet = v ? buffets.find((b) => b.dono_user_id === v) : null;
    if (buffet) gravar(KEY_CRM, buffet.empresa_id);
  };

  return [id, setId];
}
