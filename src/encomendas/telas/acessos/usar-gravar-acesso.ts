import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { DadosDoEntregador } from '@/encomendas/dominio/entregadores';
import type { DadosDaConta } from '@/encomendas/dominio/usuarios';

interface DadosDoGrupo {
  usuarios: DadosDaConta;
  entregadores: DadosDoEntregador;
}

/**
 * Grava uma conta da equipe (`usuarios`) ou um entregador (`entregadores`) e relê as duas listas: o entregador e a conta
 * dele são a mesma pessoa.
 *
 * O que é enviado pode levar a senha, e o react-query guarda o que foi enviado: quem usa chama `reset()` ao fechar a
 * janela, e com `gcTime: 0` a gravação sai da memória na hora (a que ainda está em andamento, assim que termina).
 * `networkMode: 'always'`: sem internet a gravação falha logo, em vez de ficar guardada com a senha à espera da rede.
 */
export function useGravarAcesso<G extends keyof DadosDoGrupo>(grupo: G) {
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async (dados: DadosDoGrupo[G]) => {
      await chamarRepositorio<unknown>(grupo, 'salvar', dados);
    },
    gcTime: 0,
    networkMode: 'always',
    onSuccess: () => {
      for (const queryKey of [chavesDasEncomendas.usuarios, chavesDasEncomendas.entregadores]) void consultas.invalidateQueries({ queryKey });
    },
  });
}
