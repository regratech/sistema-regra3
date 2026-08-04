// Funil de vendas em kanban.
// Arrastar e soltar no desktop (sem dependência nova — drag and drop nativo);
// no celular a etapa se troca abrindo o cartão.
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { KanbanSquare, Plus, Clock, Users2, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Campo, Selecao, Vazio } from '@/components/crm/Campos';
import LeadForm from '@/components/crm/LeadForm';
import { useLeads } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { useSetCrmFiltros } from '@/contexts/CrmFiltrosContext';
import { moverLead } from '@/lib/crm-store';
import {
  ETAPAS_FUNIL, MOTIVOS_PERDA, diasDesde, formatBRL, formatData,
  type EtapaFunil, type Lead,
} from '@/lib/crm';
import { cn } from '@/lib/utils';

// Depois destes dias sem andar, o cartão acende: em buffet a maior parte das
// vendas perdidas morre de esquecimento, não de preço.
const DIAS_ALERTA = 7;
const ETAPAS_FINAIS: EtapaFunil[] = ['fechado', 'perdido'];

export default function FunilPage() {
  const qc = useQueryClient();
  const { podeEditar, podeCriar, verTodos, nomeDoBuffet } = useEscopo();
  const { data: leads, isLoading } = useLeads();

  const [form, setForm] = useState<{ aberto: boolean; lead: Lead | null }>({ aberto: false, lead: null });
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<EtapaFunil | null>(null);
  const [perda, setPerda] = useState<{ leadId: string; motivo: string } | null>(null);

  const porEtapa = useMemo(() => {
    const mapa = new Map<EtapaFunil, Lead[]>();
    ETAPAS_FUNIL.forEach((e) => mapa.set(e.value, []));
    (leads ?? []).forEach((l) => mapa.get(l.etapa_funil)?.push(l));
    return mapa;
  }, [leads]);

  async function mover(leadId: string, etapa: EtapaFunil, motivo?: string) {
    try {
      await moverLead(leadId, etapa, motivo);
      qc.invalidateQueries({ queryKey: ['crm', 'leads'] });
    } catch (e) {
      toast.error('Não foi possível mover o cartão', { description: (e as Error).message });
    }
  }

  function soltar(etapa: EtapaFunil) {
    const id = arrastando;
    setArrastando(null);
    setSobre(null);
    if (!id) return;

    const lead = (leads ?? []).find((l) => l.id === id);
    if (!lead || lead.etapa_funil === etapa) return;

    // Perder um lead sem motivo padronizado é perder também o relatório.
    if (etapa === 'perdido') {
      setPerda({ leadId: id, motivo: '' });
      return;
    }
    mover(id, etapa);
  }

  // Contagem e ação moram no cabeçalho fixo do módulo. Precisa vir antes do
  // `return` de carregamento — hook não pode ficar atrás de condição.
  useSetCrmFiltros(
    <div className="flex w-full items-center gap-2">
      <p className="min-w-0 truncate text-[12.5px] text-muted-foreground">
        {(leads ?? []).length} negócio(s) no funil
        {/* A dica de arrastar não serve no celular (não há drag no toque). */}
        {podeEditar && (
          <span className="hidden sm:inline"> · arraste o cartão para mudar de etapa</span>
        )}
      </p>
      {podeCriar && (
        <Button
          className="ml-auto shrink-0 px-2.5 sm:px-4"
          title="Novo negócio"
          onClick={() => setForm({ aberto: true, lead: null })}
        >
          <Plus className="h-4 w-4 sm:mr-1.5" />
          <span className="hidden sm:inline">Novo negócio</span>
        </Button>
      )}
    </div>,
    [leads?.length, podeEditar, podeCriar]
  );

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!leads?.length ? (
        <Vazio
          icone={KanbanSquare}
          titulo="Funil vazio"
          descricao="Cada pedido de orçamento vira um cartão aqui. É assim que nenhum lead fica perdido no WhatsApp pessoal do vendedor."
          acao={
            podeCriar ? (
              <Button onClick={() => setForm({ aberto: true, lead: null })}>
                <Plus className="mr-1.5 h-4 w-4" /> Criar o primeiro
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {ETAPAS_FUNIL.map((etapa) => {
            const itens = porEtapa.get(etapa.value) ?? [];
            const total = itens.reduce((s, l) => s + (l.valor_estimado ?? 0), 0);
            return (
              <section
                key={etapa.value}
                onDragOver={(e) => { if (arrastando) { e.preventDefault(); setSobre(etapa.value); } }}
                onDragLeave={() => setSobre((s) => (s === etapa.value ? null : s))}
                onDrop={() => soltar(etapa.value)}
                className={cn(
                  'flex w-[248px] shrink-0 flex-col rounded-xl border bg-muted/20 transition-colors',
                  sobre === etapa.value ? 'border-primary bg-primary/5' : 'border-border'
                )}
              >
                <header className="flex items-center gap-2 border-b border-border px-3 py-2.5">
                  <span className={cn('h-2 w-2 shrink-0 rounded-full', etapa.cor)} />
                  <h3 className="flex-1 truncate text-[13px] font-semibold text-foreground">{etapa.label}</h3>
                  <span className="rounded-full bg-background px-1.5 text-[11.5px] text-muted-foreground">
                    {itens.length}
                  </span>
                </header>

                {total > 0 && (
                  <p className="px-3 pt-2 text-[11.5px] text-muted-foreground">{formatBRL(total)}</p>
                )}

                <div className="flex flex-1 flex-col gap-2 p-2">
                  {itens.map((l) => (
                    <Cartao
                      key={l.id}
                      lead={l}
                      buffet={verTodos ? nomeDoBuffet(l.empresa_id) : null}
                      arrastavel={podeEditar}
                      onArrastar={() => setArrastando(l.id)}
                      onSoltar={() => setArrastando(null)}
                      onAbrir={() => setForm({ aberto: true, lead: l })}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <LeadForm
        aberto={form.aberto}
        lead={form.lead}
        onFechar={() => setForm({ aberto: false, lead: null })}
      />

      <Dialog open={!!perda} onOpenChange={(v) => !v && setPerda(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Por que este negócio foi perdido?</DialogTitle></DialogHeader>
          <Campo label="Motivo *" dica="Se 'preço' domina em festa infantil mas não em casamento, o problema é posicionamento — não precificação.">
            <Selecao
              value={perda?.motivo ?? ''}
              onChange={(v) => setPerda((p) => (p ? { ...p, motivo: v } : p))}
              vazio="Escolha o motivo"
              options={MOTIVOS_PERDA.map((m) => ({ value: m, label: m }))}
            />
          </Campo>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPerda(null)}>Cancelar</Button>
            <Button
              disabled={!perda?.motivo}
              onClick={async () => {
                if (!perda?.motivo) return;
                await mover(perda.leadId, 'perdido', perda.motivo);
                setPerda(null);
              }}
            >
              Marcar como perdido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Cartao({
  lead, buffet, arrastavel, onArrastar, onSoltar, onAbrir,
}: {
  lead: Lead;
  buffet: string | null;
  arrastavel: boolean;
  onArrastar: () => void;
  onSoltar: () => void;
  onAbrir: () => void;
}) {
  const parado = diasDesde(lead.etapa_alterada_em);
  const esquecido = parado >= DIAS_ALERTA && !ETAPAS_FINAIS.includes(lead.etapa_funil);

  return (
    <article
      draggable={arrastavel}
      onDragStart={onArrastar}
      onDragEnd={onSoltar}
      onClick={onAbrir}
      className={cn(
        'cursor-pointer rounded-lg border bg-background p-2.5 shadow-sm transition-shadow hover:shadow-md',
        esquecido ? 'border-amber-400' : 'border-border'
      )}
    >
      {buffet && (
        <p className="mb-1 truncate rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
          {buffet}
        </p>
      )}
      <p className="truncate text-[13px] font-semibold text-foreground">
        {lead.titulo || lead.cliente?.nome || 'Sem título'}
      </p>
      {lead.titulo && lead.cliente?.nome && (
        <p className="truncate text-[11.5px] text-muted-foreground">{lead.cliente.nome}</p>
      )}

      <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[11.5px] text-muted-foreground">
        {lead.tipo_evento?.nome && <span>{lead.tipo_evento.nome}</span>}
        {lead.data_desejada && (
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3 w-3" />{formatData(lead.data_desejada)}
          </span>
        )}
        {lead.pax_estimado != null && (
          <span className="inline-flex items-center gap-1">
            <Users2 className="h-3 w-3" />{lead.pax_estimado}
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between">
        <span className="text-[12.5px] font-semibold text-foreground">
          {lead.valor_estimado != null ? formatBRL(lead.valor_estimado) : ''}
        </span>
        <span
          className={cn(
            'inline-flex items-center gap-1 text-[11px]',
            esquecido ? 'font-medium text-amber-600' : 'text-muted-foreground'
          )}
          title="Dias parado nesta etapa"
        >
          <Clock className="h-3 w-3" />{parado}d
        </span>
      </div>

      {lead.motivo_perda && (
        <p className="mt-1.5 truncate text-[11px] text-rose-600">{lead.motivo_perda}</p>
      )}
    </article>
  );
}
