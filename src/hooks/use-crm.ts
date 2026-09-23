// Hooks de leitura do CRM.
//
// Toda consulta espera o `empresaId`: é a chamada de minha_empresa() que cria o
// vínculo usuário → empresa no primeiro acesso. Antes disso o RLS não enxerga
// nada e as listas voltariam vazias sem erro.
//
// As listas também respeitam o escopo do admin (um buffet, ou todos).
import { useQuery } from '@tanstack/react-query';
import { useCrm } from './use-crm-empresa';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import * as store from '@/lib/crm-store';
import type { DonoDocumento, TipoFornecedor } from '@/lib/crm';

export { useCrm };

/**
 * `empresa`: escopo explícito, para os FORMULÁRIOS. Sem ele a lista segue o
 * filtro da tela — e com o admin em "Todos os buffets" o seletor de cliente de
 * um negócio misturava os clientes de todas as contas. O formulário passa a
 * empresa DO REGISTRO e a lista fica só nela.
 */
export function useClientes(empresa?: string | null) {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  const alvo = empresa !== undefined ? empresa : empresaFiltro;
  return useQuery({
    queryKey: ['crm', 'clientes', alvo ?? 'todos'],
    // Com escopo explícito, espera ele resolver: rodar sem filtro traria tudo.
    enabled: !!empresaId && (empresa === undefined || !!empresa),
    queryFn: () => store.listarClientes(alvo),
  });
}

export function useCliente(id: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'cliente', id],
    enabled: !!empresaId && !!id,
    queryFn: () => store.getCliente(id!),
  });
}

export function useContatos(clienteId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'contatos', clienteId],
    enabled: !!empresaId && !!clienteId,
    queryFn: () => store.listarContatos(clienteId!),
  });
}

export function useInteracoes(alvo: { clienteId?: string; fornecedorId?: string; leadId?: string }) {
  const { empresaId } = useCrm();
  const chave = alvo.clienteId ?? alvo.fornecedorId ?? alvo.leadId;
  return useQuery({
    queryKey: ['crm', 'interacoes', chave],
    enabled: !!empresaId && !!chave,
    queryFn: () => store.listarInteracoes(alvo),
  });
}

export function useFornecedores(tipos?: TipoFornecedor[]) {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'fornecedores', empresaFiltro ?? 'todos', tipos?.join(',') ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarFornecedores(tipos, empresaFiltro),
  });
}

export function useDocumentos(dono: DonoDocumento | undefined) {
  const { empresaId } = useCrm();
  const chave = dono ? ('clienteId' in dono ? dono.clienteId : dono.fornecedorId) : undefined;
  return useQuery({
    queryKey: ['crm', 'documentos', chave],
    enabled: !!empresaId && !!chave,
    queryFn: () => store.listarDocumentos(dono!),
  });
}

/** A equipe de evento do buffet (garçom, bartender...), com ou sem login. */
export function useEquipe() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'equipe', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarEquipe(empresaFiltro),
  });
}

export function useLeads() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'leads', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarLeads(empresaFiltro),
  });
}

/**
 * Pessoas do buffet para o campo "responsável": o dono e toda a equipe.
 *
 * Segue o buffet em foco (`empresaAlvo`), e não o `empresaId` de quem está
 * logado: o admin editando o negócio de outro buffet precisa escolher entre a
 * equipe DAQUELE buffet, não da dele.
 */
/** `empresa`: mesmo raciocínio do useClientes — a equipe DO REGISTRO. */
export function useUsuarios(empresa?: string | null) {
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const alvo = empresa ?? empresaAlvo ?? empresaId;
  return useQuery({
    queryKey: ['crm', 'usuarios', alvo],
    enabled: !!alvo,
    staleTime: 10 * 60_000,
    queryFn: () => store.listarUsuarios(alvo),
  });
}

/** A ficha de um negócio — carregada só quando o diálogo dele abre. */
export function useFicha(leadId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'ficha', leadId],
    enabled: !!empresaId && !!leadId,
    queryFn: () => store.getFicha(leadId!),
  });
}

/**
 * Os campos da trava, de todos os negócios do quadro. É uma consulta enxuta
 * (5 colunas) e serve para o cartão mostrar o que falta e para o arrasto
 * avisar antes de tentar mover.
 */
export function useFichasDaColeta() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'fichas-coleta', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarFichasDaColeta(empresaFiltro),
  });
}

export function useLeadsDoCliente(clienteId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'leads-cliente', clienteId],
    enabled: !!empresaId && !!clienteId,
    queryFn: () => store.listarLeadsDoCliente(clienteId!),
  });
}

export function useEtapasDoLead(leadId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'etapas-lead', leadId],
    enabled: !!empresaId && !!leadId,
    queryFn: () => store.listarEtapasDoLead(leadId!),
  });
}

/** Catálogo de tipos do buffet em foco — cada buffet tem o seu. */
export function useTiposEvento() {
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const alvo = empresaAlvo ?? empresaId;
  return useQuery({
    queryKey: ['crm', 'tipos-evento', alvo],
    enabled: !!alvo,
    staleTime: 10 * 60_000,
    queryFn: () => store.listarTiposEvento(alvo),
  });
}
