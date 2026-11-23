import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { Endereco } from '@/encomendas/dominio/contas';
import type { HorarioDeFuncionamento } from '@/encomendas/dominio/retirada';
import type { ComoMostrarTodas } from '@/encomendas/dominio/todas-na-vitrine';

/**
 * A configuração da loja (a `Configuracao` de dados/repositorios.ts da origem). Ficaram de fora os campos de telas que
 * ainda não vieram para o Regra+ (contatoPublico, modoDaVitrine, vitrineAberta): o servidor os devolve e eles
 * seguem na gravação (`{ ...guardada, ...parte }`), só não têm tipo aqui.
 */
export interface Configuracao {
  chavePix: string;
  whatsapp: string;
  nomeDoBuffet?: string;
  nomeOficial?: string;
  enderecoRetirada?: string;
  retirada?: Endereco;
  horarioDeRetirada?: HorarioDeFuncionamento;
  /** Como "Todas" mostra os produtos (12/11/2026). Sem o campo: com "Ver todas". */
  comoMostrarTodas?: ComoMostrarTodas;
  /** Os destaques de cada categoria em "Todas" (12/11/2026): os ids, na ordem marcada, até 4 por categoria. */
  destaquesNaCategoria?: string[];
  avaliacoesLigadas?: boolean;
  outroBuffet?: boolean;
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
