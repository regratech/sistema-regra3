import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { DadosDoEntregador } from '@/encomendas/dominio/entregadores';
import type { DadosDaConta } from '@/encomendas/dominio/usuarios';

interface DadosDoGrupo {
  usuarios: DadosDaConta;
  entregadores: DadosDoEntregador;
}

/** Quanto a gravação espera, no máximo, as listas relidas (ms): a releitura que não volta não prende a janela. */
export const ESPERA_DA_RELEITURA = 5000;

/**
 * Grava uma conta da equipe (`usuarios`) ou um entregador (`entregadores`) e relê as duas listas: o entregador e a conta
 * dele são a mesma pessoa. Só termina com as listas relidas (ou com a releitura falhada): a janela reaberta em seguida não
 * traz, nem grava de volta, os dados de antes. Relê também na recusa, porque o servidor pode ter gravado o cadastro e
 * recusado só o acesso.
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
    onSettled: async () => {
      const chaves = [chavesDasEncomendas.usuarios, chavesDasEncomendas.entregadores];
      let relogio: ReturnType<typeof setTimeout> | undefined;
      const limite = new Promise<void>((pronto) => {
        relogio = setTimeout(pronto, ESPERA_DA_RELEITURA);
      });
      await Promise.race([Promise.all(chaves.map((queryKey) => consultas.invalidateQueries({ queryKey }))), limite]);
      clearTimeout(relogio);
    },
  });
}
