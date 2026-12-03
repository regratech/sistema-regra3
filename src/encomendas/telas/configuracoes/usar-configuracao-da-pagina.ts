import { useQuery } from '@tanstack/react-query';
import { lidaAoAbrir } from '@/encomendas/dados/consultas-das-configuracoes';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { Configuracao } from '../produtos/usar-salvar-configuracao';

const CONSULTA = { queryKey: chavesDasEncomendas.configuracao, queryFn: () => chamarRepositorio<Configuracao>('configuracao', 'obter') };

/** A configuração, relida sempre que a página abre: os cartões dela só são montados com o que voltou (`lidaAoAbrir`). */
export function useConfiguracaoDaPagina() {
  return lidaAoAbrir(useQuery({ ...CONSULTA, refetchOnMount: 'always' }));
}

/**
 * A configuração para um cartão da página, que acabou de ler: montar o cartão não lê outra vez. Uma segunda leitura
 * chegaria depois de os campos já terem sido preenchidos e seria ignorada.
 */
export function useConfiguracaoDoCartao() {
  return useQuery({ ...CONSULTA, refetchOnMount: false });
}
