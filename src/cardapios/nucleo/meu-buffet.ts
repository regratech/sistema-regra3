/**
 * Meu buffet (pedido de 01/10/2026): o nome, os contatos e o logo do buffet, guardados uma vez em dados/buffet.json
 * e usados em todos os cardápios e propostas ("o buffet é o mesmo para todos, só muda o cliente"). Era um logo para
 * fundo claro e outro para fundo escuro; em 06/10/2026 a dona decidiu ficar com um só (o campo continua "logoClaro"
 * para não mexer no arquivo já gravado; o "logoEscuro" do arquivo antigo é ignorado e some na próxima gravação).
 */
import { z } from 'zod';

export const perfilDoBuffetSchema = z.object({
  nome: z.string().default(''),
  instagram: z.string().default(''),
  telefone: z.string().default(''),
  /** O logo do buffet (arquivo enviado), em todas as páginas; null = sem logo. */
  logoClaro: z.string().nullable().default(null),
});
export type PerfilDoBuffet = z.infer<typeof perfilDoBuffetSchema>;

/** De quem ainda não preencheu "Meu buffet". */
export const PERFIL_DO_BUFFET_VAZIO: PerfilDoBuffet = { nome: '', instagram: '', telefone: '', logoClaro: null };
