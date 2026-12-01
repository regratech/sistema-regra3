import type { Servico } from '@/cardapios/nucleo/modelo';
import type { ServicoProprio } from '@/cardapios/nucleo/servicos-proprios';
import type { ServicoDoModelo } from '@/cardapios/modelos/tipos';

/** Um serviço que o passo 2 oferece para marcar. */
export interface ServicoParaMarcar {
  id: string;
  nome: string;
  /** O serviço da base cujos formatos servem a ele; null = só categorias. */
  familia: string | null;
  origem: 'base' | 'modelo' | 'proprio';
}

/**
 * Os serviços que o passo 2 oferece (pedido de 02/10/2026: "família de formato são serviços, então devem estar para
 * ser selecionados também"): os do modelo, na ordem dele, sendo que o que tem família entra como o próprio serviço da
 * base (o "Jantar" do modelo vira "Almoço/Jantar", sem repetir); depois os outros serviços da base, na ordem dela; por
 * fim, os criados pelo dono do buffet.
 */
export function servicosParaMarcar(doModelo: readonly ServicoDoModelo[], daBase: readonly Servico[], proprios: readonly ServicoProprio[]): ServicoParaMarcar[] {
  const lista: ServicoParaMarcar[] = [];
  const entra = (servico: ServicoParaMarcar) => {
    if (!lista.some((outro) => outro.id === servico.id)) lista.push(servico);
  };
  for (const servico of doModelo) {
    const base = servico.familia === null ? undefined : daBase.find((outro) => outro.id === servico.familia);
    if (base) entra({ id: base.id, nome: base.nome, familia: base.id, origem: 'base' });
    else entra({ id: servico.id, nome: servico.nome, familia: servico.familia, origem: 'modelo' });
  }
  for (const base of daBase) entra({ id: base.id, nome: base.nome, familia: base.id, origem: 'base' });
  for (const proprio of proprios) entra({ id: proprio.id, nome: proprio.nome, familia: proprio.familia, origem: 'proprio' });
  return lista;
}
