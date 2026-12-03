import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import type { Endereco } from '@/encomendas/dominio/contas';
import type { HorarioDeFuncionamento } from '@/encomendas/dominio/retirada';
import type { ComoMostrarTodas } from '@/encomendas/dominio/todas-na-vitrine';
import type { VitrineAberta } from '@/encomendas/dominio/vitrine-aberta';
import type { ContatoPublico, ModoDaVitrine } from '@/encomendas/dominio/vitrine-publica';

/**
 * A configuração da loja (a `Configuracao` de dados/repositorios.ts da origem). O que o servidor devolver a mais segue na
 * gravação (`{ ...guardada, ...parte }`), mesmo sem tipo aqui.
 */
export interface Configuracao {
  chavePix: string;
  whatsapp: string;
  /** O "Titular do PIX" do Pagamento; nunca é o nome mostrado da loja. */
  nomeDoBuffet?: string;
  /** O nome da loja (o do cadastro): o servidor põe na leitura e nunca grava por aqui (muda por `salvarNomeDaLoja`). */
  nomeOficial?: string;
  enderecoRetirada?: string;
  retirada?: Endereco;
  horarioDeRetirada?: HorarioDeFuncionamento;
  /** Os contatos públicos que a loja mostra no rodapé. Só os preenchidos aparecem. */
  contatoPublico?: ContatoPublico;
  /** Lista ou cartões, à parte no computador e no celular. Sem o campo: lista nos dois. */
  modoDaVitrine?: ModoDaVitrine;
  /** A vitrine aberta ou fechada: a chave manual e o horário automático. Sem o campo: ligada, sem o automático. */
  vitrineAberta?: VitrineAberta;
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
 * As gravações desta tela vão uma de cada vez (`scope`): dois cartões salvos quase juntos leriam a mesma configuração e o
 * segundo gravaria por cima da parte do primeiro.
 */
export function useSalvarConfiguracao(aoSalvar: () => void) {
  const consultas = useQueryClient();
  return useMutation({
    scope: { id: 'encomendas-configuracao' },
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
