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

export function useClientes() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'clientes', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarClientes(empresaFiltro),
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

export function useLeads() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'leads', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarLeads(empresaFiltro),
  });
}

// Tipos de evento e usuários alimentam os formulários, que só abrem no próprio
// buffet — por isso não seguem o escopo do admin.
export function useUsuarios() {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'usuarios', empresaId],
    enabled: !!empresaId,
    staleTime: 10 * 60_000,
    queryFn: store.listarUsuarios,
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

export function useTiposEvento() {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'tipos-evento', empresaId],
    enabled: !!empresaId,
    staleTime: 10 * 60_000,
    queryFn: store.listarTiposEvento,
  });
}
