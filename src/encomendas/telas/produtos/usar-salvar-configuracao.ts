import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { ComoMostrarTodas } from '@/encomendas/dominio/todas-na-vitrine';

/**
 * A configuração da loja como as telas de Produtos a usam: só os campos que elas mexem têm tipo; o resto (PIX, retirada,
 * contatos, frete…) passa como está guardado.
 */
export interface Configuracao {
  /** Como "Todas" mostra os produtos (12/11/2026). Sem o campo: com "Ver todas". */
  comoMostrarTodas?: ComoMostrarTodas;
  /** Os destaques de cada categoria em "Todas" (12/11/2026): os ids, na ordem marcada, até 4 por categoria. */
  destaquesNaCategoria?: string[];
  [campo: string]: unknown;
}

/**
 * Grava uma parte da configuração; o resto é relido na hora de gravar e continua como está guardado (a outra parte
 * pode ter acabado de ser salva). A parte também pode ser feita do que está guardado (mudar um só campo de dentro dela).
 */
export function useSalvarConfiguracao(aoSalvar: () => void) {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async (parte: Partial<Configuracao> | ((guardada: Configuracao) => Partial<Configuracao>)) => {
      const guardada = await chamarRepositorio<Configuracao>('configuracao', 'obter');
      return chamarRepositorio<void>('configuracao', 'salvar', { ...guardada, ...(typeof parte === 'function' ? parte(guardada) : parte) });
    },
    onSuccess: () => {
      aoSalvar();
      void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.configuracao });
    },
  });
}
