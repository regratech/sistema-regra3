// Estado e gravação do arrastar-para-reordenar das colunas da tabela de ações.
//
// Mora num hook porque as duas telas (campanhas e operações) mexem no MESMO
// catálogo: reordenar em uma vale para a outra, já que as colunas nativas são
// compartilhadas.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  salvarOrdemDasColunas, type ColunaPersonalizada,
} from '@/lib/colunas-store';
import type { ArrastarColuna } from '@/components/ThArrastavel';

export function useOrdemColunas(
  colunas: ColunaPersonalizada[],
  podeReordenar: boolean,
): ArrastarColuna {
  const qc = useQueryClient();
  const [arrastada, setArrastada] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);

  const soltar = async (destinoId: string) => {
    const origemId = arrastada;
    setArrastada(null);
    setSobre(null);
    if (!origemId || origemId === destinoId) return;

    // A ordem é do catálogo INTEIRO, não só das colunas visíveis nesta etapa:
    // mover na tabela de "Posts" não pode bagunçar a ordem em "E-mail MKT".
    const de = colunas.findIndex((c) => c.id === origemId);
    const para = colunas.findIndex((c) => c.id === destinoId);
    if (de < 0 || para < 0) return;

    const nova = [...colunas];
    const [movida] = nova.splice(de, 1);
    nova.splice(para, 0, movida);

    const ordens = nova.map((c, i) => ({ id: c.id, ordem: (i + 1) * 10 }));
    const reordenadas = nova.map((c, i) => ({ ...c, sort_order: (i + 1) * 10 }));

    // A tabela responde na hora; a gravação vai por trás.
    qc.setQueryData<ColunaPersonalizada[]>(['acao-colunas'], reordenadas);

    try {
      await salvarOrdemDasColunas(ordens);
    } catch {
      toast.error('Não foi possível salvar a ordem das colunas.');
    } finally {
      qc.invalidateQueries({ queryKey: ['acao-colunas'] });
    }
  };

  return { arrastada, sobre, setArrastada, setSobre, soltar, ativo: podeReordenar };
}
