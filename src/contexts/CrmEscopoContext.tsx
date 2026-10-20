// Escopo de visualização do CRM.
//
// Usuário comum enxerga só o próprio buffet. O admin do Regra 3 escolhe no
// seletor: um buffet específico ou "Todos os buffets" — e, ao olhar o CRM de
// outra pessoa, a edição some (o RLS também só libera leitura entre buffets).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useCrm } from '@/hooks/use-crm-empresa';
import { listarBuffets } from '@/lib/crm-store';
import type { Buffet } from '@/lib/crm';

export const MEU = 'meu';
export const TODOS = 'todos';
const KEY = 'r3.crmEscopo';
/** Mesma escolha, com o id do dono — é o que as outras abas leem. */
const KEY_USUARIO = 'r3.adminSelectedUser';

interface EscopoCrm {
  valor: string;                 // 'meu' | 'todos' | <empresa_id>
  setValor: (v: string) => void;
  isAdmin: boolean;
  buffets: Buffet[];
  empresaFiltro: string | null;  // null = sem filtro no banco (ver todos)
  /** Empresa que recebe um registro NOVO. null = ambíguo (visão "todos"). */
  empresaAlvo: string | null;
  verTodos: boolean;
  ehMeu: boolean;
  /** Alterar o que já existe. */
  podeEditar: boolean;
  /** Criar registro novo — exige um buffet de destino sem ambiguidade. */
  podeCriar: boolean;
  nomeEscopo: string | null;     // null enquanto o nome do buffet não resolveu
  escopoPronto: boolean;
  nomeDoBuffet: (empresaId: string) => string;
}

const Ctx = createContext<EscopoCrm>({
  valor: MEU,
  setValor: () => {},
  isAdmin: false,
  buffets: [],
  empresaFiltro: null,
  empresaAlvo: null,
  verTodos: false,
  ehMeu: true,
  podeEditar: false,
  podeCriar: false,
  nomeEscopo: null,
  escopoPronto: false,
  nomeDoBuffet: () => '',
});

export function CrmEscopoProvider({ children }: { children: ReactNode }) {
  const { isAdmin } = useIsAdmin();
  const { empresaId, podeEditar: podeEditarBase } = useCrm();

  const [salvo, setSalvo] = useState<string | null>(() => {
    try { return localStorage.getItem(KEY); } catch { return null; }
  });

  const { data: buffets, isSuccess } = useQuery({
    queryKey: ['crm', 'buffets'],
    enabled: !!empresaId,
    staleTime: 5 * 60_000,
    queryFn: listarBuffets,
  });

  const lista = useMemo(() => buffets ?? [], [buffets]);

  const setValor = (v: string) => {
    setSalvo(v);
    try { localStorage.setItem(KEY, v); } catch { /* segue só em memória */ }

    // Espelha no seletor de USUÁRIO das outras abas (Operações, Próximas
    // Ações, Calendário): é a mesma pessoa com outro nome, e sem isto o admin
    // reescolhia o buffet toda vez que trocava de módulo.
    const alvo = v === TODOS ? null : lista.find((b) => b.empresa_id === (v === MEU ? empresaId : v));
    try {
      if (alvo?.dono_user_id) localStorage.setItem(KEY_USUARIO, alvo.dono_user_id);
      else if (v === TODOS) localStorage.removeItem(KEY_USUARIO);
    } catch { /* segue só em memória */ }
  };

  // "Todos os buffets" saiu do seletor (pedido do dono, 14/10/2026): o admin
  // vê sempre um buffet por vez. Começa no próprio, e quem tinha "todos"
  // guardado também cai nele.
  const bruto = !isAdmin ? MEU : (salvo && salvo !== TODOS ? salvo : MEU);
  const ehEspecifico = bruto !== MEU && bruto !== TODOS;
  const achado = ehEspecifico ? lista.find((b) => b.empresa_id === bruto) ?? null : null;

  // Seleção órfã: o buffet guardado sumiu da lista (apagado, ou passou a ser
  // filtrado). Sem isto o rótulo ficaria preso num "—" para sempre.
  const orfa = ehEspecifico && isSuccess && !achado;
  const valor = orfa ? MEU : bruto;

  useEffect(() => {
    if (!orfa) return;
    setSalvo(null);
    try { localStorage.removeItem(KEY); } catch { /* segue só em memória */ }
  }, [orfa]);

  const value = useMemo<EscopoCrm>(() => {
    const ehMeu = valor === MEU;
    const verTodos = valor === TODOS;

    // 'meu' precisa filtrar explicitamente: para o admin o RLS devolve tudo.
    const empresaFiltro = ehMeu ? empresaId : verTodos ? null : valor;

    // Onde um registro NOVO nasce. Em "todos os buffets" não há resposta certa,
    // então criar fica desligado — melhor do que adivinhar e gravar no lugar
    // errado.
    const empresaAlvo = ehMeu ? empresaId : verTodos ? null : valor;

    const nomeEscopo =
      verTodos ? 'Todos os buffets'
      : ehMeu ? 'Meu buffet'
      : achado?.nome ?? null;   // null: lista ainda carregando

    // Admin edita o CRM de qualquer buffet; o usuário comum, só o próprio.
    const podeEditar = isAdmin ? true : podeEditarBase && ehMeu;

    return {
      valor,
      setValor,
      isAdmin,
      buffets: lista,
      empresaFiltro,
      empresaAlvo,
      verTodos,
      ehMeu,
      podeEditar,
      podeCriar: podeEditar && !!empresaAlvo,
      nomeEscopo,
      escopoPronto: nomeEscopo !== null,
      nomeDoBuffet: (id) => lista.find((b) => b.empresa_id === id)?.nome ?? '',
    };
  }, [valor, achado, lista, empresaId, isAdmin, podeEditarBase]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * Leva o escopo para fora da casca do CRM. O cabeçalho do app (TopBar) fica
 * fora do CrmEscopoProvider: o que a casca manda para lá (o seletor de buffet)
 * perderia o escopo e não apareceria. A casca embrulha o que manda com isto.
 */
export function PonteDoEscopo({ valor, children }: { valor: EscopoCrm; children: ReactNode }) {
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useEscopo() {
  return useContext(Ctx);
}
