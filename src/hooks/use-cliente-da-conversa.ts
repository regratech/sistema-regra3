// O cliente do CRM ligado à conversa e os negócios dele, para o painel e o
// cartão do contato.
//
// Usa as MESMAS leituras da ficha do cliente (getCliente e
// listarLeadsDoCliente, de crm-store): nada de consulta nova ao banco. O
// buffet de cada linha vem da RLS, como no resto do CRM. Só busca para quem
// abre o cadastro (funcionalidade crm) e só quando a conversa já está ligada a
// um cliente (whatsapp_conversa.cliente_id). As chaves moram debaixo do buffet
// da central (chavesConversas): o cache não é limpo no logout.
import { useQuery } from '@tanstack/react-query';
import { getCliente, listarLeadsDoCliente } from '@/lib/crm-store';
import { chavesConversas } from '@/lib/conversas';

export function useClienteDaConversa(
  empresa: string | null | undefined,
  clienteId: string | null | undefined,
  podeVerCliente: boolean,
) {
  const ligado = podeVerCliente && !!empresa && !!clienteId;
  const clienteQ = useQuery({
    queryKey: chavesConversas.cliente(empresa, clienteId),
    enabled: ligado,
    queryFn: () => getCliente(clienteId as string),
  });
  const negociosQ = useQuery({
    queryKey: chavesConversas.negocios(empresa, clienteId),
    enabled: ligado,
    queryFn: () => listarLeadsDoCliente(clienteId as string),
  });
  return {
    /** Há um cliente ligado e a pessoa pode ver o cadastro dele. */
    ligado,
    cliente: clienteQ.data ?? null,
    negocios: negociosQ.data ?? [],
    carregando: ligado && (clienteQ.isLoading || negociosQ.isLoading),
    erro: ligado && clienteQ.data === undefined && clienteQ.isError,
    erroNegocios: ligado && negociosQ.data === undefined && negociosQ.isError,
  };
}
