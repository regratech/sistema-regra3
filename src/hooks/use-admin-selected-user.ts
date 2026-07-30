import { useState } from 'react';

// Usuário selecionado pelo ADMIN (Ver Campanhas / Próximas Ações).
// Persistido em localStorage para não se perder ao trocar de aba ou recarregar.
const KEY = 'r3.adminSelectedUser';

export function useAdminSelectedUser(): [string | null, (id: string | null) => void] {
  const [id, setIdState] = useState<string | null>(() => {
    try { return localStorage.getItem(KEY); } catch { return null; }
  });
  const setId = (v: string | null) => {
    setIdState(v);
    try {
      if (v) localStorage.setItem(KEY, v);
      else localStorage.removeItem(KEY);
    } catch { /* storage indisponível: segue só em memória */ }
  };
  return [id, setId];
}
