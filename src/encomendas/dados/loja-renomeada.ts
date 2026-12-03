import type { QueryClient } from '@tanstack/react-query';
import { enderecoDaLojaDaEntrada, type EntradaNasEncomendas } from './api';

const ENTRADA = ['encomendas', 'entrada'] as const;

/**
 * Depois de mudar o nome da loja (e, com ele, o link da vitrine: `endereco`, o confirmado): a loja é a mesma, mas o nome e
 * o caminho dos endereços de mídia são outros. A origem abre a página de novo no link novo; aqui nada é desmontado, para
 * não perder o que está sendo digitado, e as marcas de lido à espera continuam (são da mesma loja).
 *
 * A ordem importa: primeiro a entrada (é a leitura dela que troca o endereço lembrado em `api.ts`) e só depois o resto,
 * que é reescrito com esse endereço. O guardado de telas fechadas sai: mostraria as fotos no link antigo ao reabrir.
 */
export async function relerALojaRenomeada(consultas: QueryClient, nome: string, endereco?: string): Promise<void> {
  // só a entrada em uso: a de outra conta, guardada nesta aba, seria lida com a sessão desta
  await consultas.refetchQueries({ queryKey: ENTRADA, type: 'active' });
  if (enderecoDaLojaDaEntrada() === undefined) {
    // gravou, mas a entrada não foi relida agora: a tela não fica com o link que já não abre
    consultas.setQueriesData<EntradaNasEncomendas>({ queryKey: ENTRADA, type: 'active' }, (e) => e && { ...e, loja: { ...e.loja, nome, endereco: endereco ?? e.loja.endereco } });
    await consultas.invalidateQueries({ queryKey: ENTRADA, refetchType: 'none' });
  }
  consultas.removeQueries({ queryKey: ['encomendas'], type: 'inactive' });
  void consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
}
