import { useQuery } from '@tanstack/react-query';
import { FileText, UtensilsCrossed } from 'lucide-react';
import { useMemo } from 'react';
import { calcularCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { montarProposta } from '@/cardapios/nucleo/proposta/dados';
import type { ResumoCardapio } from '@/cardapios/nucleo/resumo-cardapio';
import { api } from '@/cardapios/dados/api';
import { useBuffet, useCatalogo } from '@/cardapios/lib/consultas';
import { EscalaDaFolha, FolhaDaPagina } from '@/cardapios/modelos/comum/previa';
import { modeloPorId } from '@/cardapios/modelos/registro';
import { APOIO_DA_PROPOSTA, hojeNoComputador } from '../proposta/proposta';

/** Largura da capa no cartão (px). */
const LARGURA = 56;

/**
 * O quadro à esquerda do cartão de "Meus cardápios" (pedido de 30/09/2026): com o modelo escolhido, a primeira
 * página dele (a capa), em miniatura; sem modelo (ou enquanto carrega), o ícone de sempre. O cardápio é lido só para
 * isto, numa consulta à parte da tela do cardápio, refeita quando ele muda. Na Lixeira (06/10/2026) o cardápio
 * apagado já vem na lista (`cardapio`): a capa é desenhada dele, sem consulta.
 */
export function CapaDoCartao({ resumo, cardapio: pronto }: { resumo: ResumoCardapio; cardapio?: Cardapio }) {
  const catalogo = useCatalogo();
  const buffet = useBuffet();
  const consulta = useQuery({
    queryKey: ['capa-do-cartao', resumo.id, resumo.atualizadoEm],
    queryFn: () => api.cardapio(resumo.id),
    staleTime: Infinity,
    retry: false,
    enabled: pronto === undefined,
  });
  const cardapio = pronto ?? consulta.data;
  const capa = useMemo(() => {
    if (!cardapio || !catalogo.data) return null;
    const modelo = modeloPorId(cardapio.proposta.templateId);
    if (!modelo) return null;
    try {
      const dados = montarProposta(cardapio, calcularCardapio(cardapio, catalogo.data), catalogo.data, hojeNoComputador(), buffet.data ?? null);
      const pagina = modelo.paginas(dados, APOIO_DA_PROPOSTA)[0];
      return pagina ? { modelo, dados, pagina } : null;
    } catch {
      return null; // um cardápio que não monta a proposta fica com o ícone
    }
  }, [cardapio, catalogo.data, buffet.data]);

  if (!capa)
    return (
      <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-md bg-accent text-primary-forte max-sm:hidden">
        {resumo.uso === 'cliente' ? <FileText className="h-5 w-5" /> : <UtensilsCrossed className="h-5 w-5" />}
      </span>
    );
  return (
    <span aria-hidden data-capa={capa.modelo.manifesto.id} className="pointer-events-none block shrink-0 overflow-hidden rounded-md border border-border/80 shadow-sm max-sm:hidden">
      <EscalaDaFolha manifesto={capa.modelo.manifesto} largura={LARGURA}>
        <FolhaDaPagina modelo={capa.modelo} dados={capa.dados} pagina={capa.pagina} />
      </EscalaDaFolha>
    </span>
  );
}
