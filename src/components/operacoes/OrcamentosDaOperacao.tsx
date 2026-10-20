// Os orçamentos do evento, dentro da operação.
//
// Pedido da dona, 16/10/2026: "na aba de operações pode colocar o orçamento
// também, se acaso queira fazer por lá". A operação mostra os orçamentos do
// negócio que a originou (ou, sem negócio, os do cliente) e abre um novo já
// ligado a ele, com os convidados, a data e o nome do evento. O orçamento em
// si continua sendo feito na tela dele (/produtos/precificacao/:id): aqui só
// a lista e o atalho, para não haver duas telas de orçamento.
//
// Some para quem não tem Produtos e preços liberado (a tela do orçamento é
// dessa funcionalidade, e mostrar o atalho para uma tela que não abre seria
// ruído). O RLS faz o recorte por buffet: só vêm os orçamentos do buffet de
// quem olha.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calculator, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import CodigoBadge from '@/components/CodigoBadge';
import InfoDica from '@/components/InfoDica';
import { useAcesso } from '@/hooks/use-acesso';
import { brl } from '@/lib/financeiro';
import { cn } from '@/lib/utils';
import { orcamentosDoNegocioOuCliente } from '@/lib/precificacao-store';

/**
 * O endereço do orçamento novo já ligado ao evento. Só vão os dados que
 * existem; a tela do orçamento lê estes parâmetros só no orçamento novo.
 */
export function enderecoDoNovoOrcamento(args: {
  leadId: string | null;
  clienteId: string | null;
  convidados: number | null;
  data: string | null;
  nome: string | null;
}): string {
  const p = new URLSearchParams();
  if (args.leadId) p.set('lead', args.leadId);
  if (args.clienteId) p.set('cliente', args.clienteId);
  if (args.convidados != null && args.convidados > 0) p.set('convidados', String(Math.trunc(args.convidados)));
  if (args.data && /^\d{4}-\d{2}-\d{2}/.test(args.data)) p.set('data', args.data.slice(0, 10));
  if (args.nome?.trim()) p.set('nome', args.nome.trim());
  const q = p.toString();
  return `/produtos/precificacao/novo${q ? `?${q}` : ''}`;
}

const dataBr = (iso: string | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

export default function OrcamentosDaOperacao({
  leadId, clienteId, convidados, data, nome, podeCriar,
}: {
  leadId: string | null;
  clienteId: string | null;
  convidados: number | null;
  /** A data do evento (AAAA-MM-DD). */
  data: string | null;
  /** O nome da operação, que vira o nome do orçamento novo. */
  nome: string;
  /** Quem só lê o buffet não cria orçamento. */
  podeCriar: boolean;
}) {
  const { pode } = useAcesso();
  const habilitado = pode('produtos');
  const temVinculo = !!(leadId || clienteId);

  const consulta = useQuery({
    queryKey: ['prec', 'orcamentos', 'da-operacao', leadId, clienteId],
    enabled: habilitado && temVinculo,
    queryFn: () => orcamentosDoNegocioOuCliente({ leadId, clienteId }),
  });

  if (!habilitado) return null;
  const lista = consulta.data ?? [];
  const novo = enderecoDoNovoOrcamento({ leadId, clienteId, convidados, data, nome });

  return (
    <section className="mb-5 rounded-xl border border-border px-4 py-3 text-[13px]" aria-label="Orçamentos do evento">
      <div className="flex flex-wrap items-center gap-2">
        <Calculator className="h-4 w-4 shrink-0 text-muted-foreground" />
        <h2 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Orçamentos</h2>
        <InfoDica compacto rotulo="Sobre os orçamentos do evento">
          {leadId
            ? 'Os orçamentos do negócio deste evento. O novo já nasce ligado a ele, com os convidados, a data e o nome do evento.'
            : 'Os orçamentos do cliente deste evento. O novo já nasce ligado a ele, com os convidados, a data e o nome do evento.'}
        </InfoDica>
        {podeCriar && (
          <Button asChild variant="outline" size="sm" className="ml-auto h-8 text-[12.5px]">
            <Link to={novo}>
              <Plus className="h-3.5 w-3.5" /> Novo orçamento
            </Link>
          </Button>
        )}
      </div>

      {temVinculo && consulta.isLoading && (
        <p className="mt-2 text-[12.5px] text-muted-foreground">Carregando os orçamentos…</p>
      )}
      {consulta.isError && (
        <p className="mt-2 text-[12.5px] text-destructive">Não foi possível carregar os orçamentos.</p>
      )}
      {(!temVinculo || consulta.isSuccess) && lista.length === 0 && (
        <p className="mt-2 text-[12.5px] text-muted-foreground">Nenhum orçamento para este evento ainda.</p>
      )}
      {lista.length > 0 && (
        <ul className="mt-2 divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
          {lista.map((o) => (
            <li key={o.id ?? `${o.nome}-${o.versao}`}>
              <Link
                to={`/produtos/precificacao/${o.id}`}
                title="Abrir o orçamento"
                className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-2.5 py-1.5 transition-colors hover:bg-muted/40 sm:flex-nowrap"
              >
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <CodigoBadge codigo={o.codigo} title="Código do orçamento" />
                  <span className="truncate font-medium text-foreground">{o.nome || 'Orçamento sem nome'}</span>
                  <span className={cn(
                    'shrink-0 rounded px-1.5 text-[11.5px] font-medium leading-[18px]',
                    o.tipo === 'proposta' ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground',
                  )}>
                    {o.tipo === 'proposta' ? 'Proposta' : 'Simulação'}
                  </span>
                  {o.versao > 1 && <span className="shrink-0 text-[12px] text-muted-foreground">versão {o.versao}</span>}
                </span>
                <span className="shrink-0 text-[12.5px] tabular-nums text-muted-foreground">{o.convidados} convidados</span>
                <span className="shrink-0 font-medium tabular-nums text-foreground">{o.preco_total != null ? brl(o.preco_total) : ''}</span>
                <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground" title="Atualizado em">
                  {dataBr(o.atualizado_em)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
