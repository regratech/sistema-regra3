// O e-mail do membro de Minha equipe (pedido do dono, 28/09/2026): a regra
// da tela. A do banco é a migração 20260928200000_membro_com_email.
import { validarEndereco } from '@/lib/email-envio';

/**
 * O e-mail do membro: obrigatório (é o login dele e o endereço da recuperação
 * de senha), no formato certo e um só por equipe. Devolve o endereço limpo ou
 * a frase do problema.
 */
export function conferirEmailDoMembro(
  bruto: string, membros: { id: string; name: string; email?: string | null }[], ignorarId?: string,
): { ok: true; email: string; mensagem?: undefined } | { ok: false; mensagem: string; email?: undefined } {
  if (!bruto.trim()) return { ok: false, mensagem: 'Informe o e-mail do membro' };
  const v = validarEndereco(bruto);
  if (!v.ok) {
    return { ok: false, mensagem: v.sugestao ? `${v.mensagem} Você quis dizer ${v.sugestao}?` : v.mensagem };
  }
  const outro = membros.find((m) => m.id !== ignorarId && (m.email ?? '').trim().toLowerCase() === v.email);
  if (outro) return { ok: false, mensagem: `${outro.name} já está na equipe com esse e-mail` };
  return { ok: true, email: v.email };
}
