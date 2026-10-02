// Quem já tem este WhatsApp no buffet.
//
// O WhatsApp é chave única do cliente dentro do buffet (decisão do dono de
// 28/09/2026). Assim que o número digitado fica completo, a tela pergunta ao
// banco se ele já é de alguém, para avisar ANTES do Salvar e oferecer abrir ou
// usar o cadastro que já existe. O salvar confere de novo e o índice único do
// banco é o juiz final; uma falha aqui só deixa de avisar mais cedo.
import { useQuery } from '@tanstack/react-query';
import { clienteComTelefone, type ClienteDoTelefone } from '@/lib/crm-store';
import { chaveDoTelefone, telefoneValido } from '@/lib/telefone';

export function useDonoDoTelefone(
  empresaId: string | null | undefined,
  telefone: string | null | undefined,
  /** O próprio cliente, na edição: ele não conta como repetido. */
  ignorarId?: string | null,
  ativo = true,
): ClienteDoTelefone | null {
  // Só número completo vai ao banco: pela metade ele não é de ninguém, e cada
  // tecla viraria uma consulta.
  const chave = telefoneValido(telefone) ? chaveDoTelefone(telefone) : null;
  const { data } = useQuery({
    // Mora dentro de ['crm', 'clientes']: cadastrar ou excluir um cliente
    // invalida essa raiz e a resposta daqui é lida de novo.
    queryKey: ['crm', 'clientes', 'telefone', empresaId, chave, ignorarId ?? null],
    enabled: ativo && !!empresaId && !!chave,
    staleTime: 0,
    retry: false,
    // A chave com "+" na frente é ela mesma de novo (ver chaveDoTelefone).
    queryFn: () => clienteComTelefone(empresaId!, `+${chave}`, ignorarId),
  });
  return (ativo && chave ? data : null) ?? null;
}
