/**
 * Serviços do dono do buffet (pedido de 02/10/2026): os serviços que ele cria no passo 2 ficam guardados uma vez em
 * dados/servicos.json e aparecem para marcar em todos os cardápios. O cardápio guarda a cópia do que usa: excluir um
 * serviço daqui não muda os cardápios que já o usam (como nos formatos guardados).
 */
import { z } from 'zod';

/** Começo do id dos serviços criados pelo dono do buffet (pedido de 01/10/2026): não são de nenhum modelo nem da base. */
export const PREFIXO_DO_SERVICO_PROPRIO = 'servico-proprio-';

export const servicoProprioSchema = z.object({
  /** Começa com `PREFIXO_DO_SERVICO_PROPRIO`. */
  id: z.string().min(1),
  nome: z.string().min(1),
  /** O serviço da base cujos formatos servem a ele ('almoco-jantar'…); null = sem formatos (só categorias). */
  familia: z.string().min(1).nullable().default(null),
});
export type ServicoProprio = z.infer<typeof servicoProprioSchema>;

export const bibliotecaDeServicosSchema = z.object({
  servicos: z.array(servicoProprioSchema),
});
export type BibliotecaDeServicos = z.infer<typeof bibliotecaDeServicosSchema>;

/** De quem ainda não criou nenhum serviço. */
export const BIBLIOTECA_DE_SERVICOS_VAZIA: BibliotecaDeServicos = { servicos: [] };
