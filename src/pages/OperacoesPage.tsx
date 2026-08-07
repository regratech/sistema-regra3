// Operações — eventos fechados em execução, agrupados por mês.
// Mesma estrutura do Calendário de Ações de Vendas, mas cada card é uma
// OPERAÇÃO (cliente, convidados, valor, local) com o andamento do checklist.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useMembership } from '@/hooks/use-membership';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { getOperacoes, getTodasAcoes, getTipos, deleteOperacao, type Operacao } from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ClipboardList, Plus, Search, Users, MapPin, UserCircle2, ListChecks, Pencil, Trash2,
} from 'lucide-react';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export default function OperacoesPage() {
  const { user } = useAuth();
  const { isMember, canEdit } = useMembership();
  const podeEditar = !isMember || canEdit;
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [busca, setBusca] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState('');
  const [excluir, setExcluir] = useState<Operacao | null>(null);
  // Popup de criar/editar: null fechado, 'nova' criação, ou a operação em edição.
  const [form, setForm] = useState<'nova' | Operacao | null>(null);

  const { data: operacoes = [], isLoading } = useQuery({ queryKey: ['operacoes'], enabled: !!user, queryFn: getOperacoes });
  const { data: acoes = [] } = useQuery({ queryKey: ['operacao-acoes-todas'], enabled: !!user, queryFn: getTodasAcoes });
  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], enabled: !!user, queryFn: () => getTipos(false) });

  const tipoLabel = useMemo(() => Object.fromEntries(tipos.map((x) => [x.key, x.label])), [tipos]);

  // Andamento por operação (concluídas / total).
  const progresso = useMemo(() => {
    const mapa: Record<string, { total: number; done: number }> = {};
    acoes.forEach((a) => {
      const p = (mapa[a.operacao_id] ??= { total: 0, done: 0 });
      p.total++;
      if (a.status === 'Concluído') p.done++;
    });
    return mapa;
  }, [acoes]);

  const q = busca.trim().toLowerCase();
  const visiveis = useMemo(
    () => operacoes.filter((o) =>
      (!tipoFiltro || o.tipo_key === tipoFiltro) &&
      (!q || [o.name, o.cliente_nome, o.local_evento, o.titulo_negocio, o.responsible]
        .some((v) => (v ?? '').toLowerCase().includes(q)))
    ),
    [operacoes, q, tipoFiltro]
  );

  // Agrupamento por mês, na ordem do calendário.
  const porMes = useMemo(() => {
    const mapa = new Map<string, Operacao[]>();
    visiveis.forEach((o) => {
      const k = o.event_date.slice(0, 7);
      (mapa.get(k) ?? mapa.set(k, []).get(k)!).push(o);
    });
    return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visiveis]);

  useSetHeaderActions(
    podeEditar ? (
      <Button onClick={() => setForm('nova')}>
        <Plus className="mr-1.5 h-4 w-4" /> Nova operação
      </Button>
    ) : null,
    [podeEditar]
  );

  const confirmarExclusao = async () => {
    if (!excluir) return;
    try {
      await deleteOperacao(excluir.id);
      toast.success('Operação excluída');
      setExcluir(null);
      qc.invalidateQueries({ queryKey: ['operacoes'] });
      qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    }
  };

  return (
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6">
      <BarraFixa>
        <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold text-foreground md:text-3xl lg:hidden">
          <ClipboardList className="h-6 w-6 text-primary" /> Operações
        </h1>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por evento, cliente, local..." className="pl-9" />
          </div>
          <div className="flex items-center gap-2">
            <select value={tipoFiltro} onChange={(e) => setTipoFiltro(e.target.value)}
              className="glass-input min-w-0 flex-1 rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 sm:flex-none">
              <option value="">Todos os tipos</option>
              {tipos.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
            {podeEditar && (
              <Button onClick={() => setForm('nova')} className="shrink-0 lg:hidden">
                <Plus className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Nova operação</span>
              </Button>
            )}
          </div>
        </div>
      </BarraFixa>

      {isLoading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : porMes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">
          <p className="mb-2 font-medium text-foreground">Nenhuma operação {q || tipoFiltro ? 'encontrada' : 'cadastrada'}.</p>
          <p className="text-sm">
            {podeEditar
              ? 'Fechou um evento? Clique em "Nova operação" para montar o checklist dele.'
              : 'As operações do buffet aparecem aqui.'}
          </p>
        </div>
      ) : (
        porMes.map(([mes, ops]) => (
          <section key={mes} className="mb-8 animate-fade-in">
            <h2 className="mb-3 text-lg font-bold capitalize text-foreground">
              {format(parseISO(mes + '-01'), 'MMMM yyyy', { locale: ptBR })}
            </h2>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {ops.map((o) => {
                const p = progresso[o.id];
                const pct = p && p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
                return (
                  <div key={o.id} className="glass-strong flex flex-col rounded-xl p-4 shadow-sm">
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-primary">
                          {format(parseISO(o.event_date), 'dd/MM/yyyy')}
                        </p>
                        <h3 className="truncate text-[15px] font-bold text-foreground" title={o.name}>{o.name}</h3>
                        {o.titulo_negocio && (
                          <p className="truncate text-xs text-muted-foreground">{o.titulo_negocio}</p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        {tipoLabel[o.tipo_key] ?? o.tipo_key}
                      </span>
                    </div>

                    <div className="mb-3 mt-1 space-y-1 text-[12.5px] text-muted-foreground">
                      {o.cliente_nome && (
                        <p className="flex items-center gap-1.5 truncate">
                          <UserCircle2 className="h-3.5 w-3.5 shrink-0" /> {o.cliente_nome}
                        </p>
                      )}
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {o.convidados != null && (
                          <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {o.convidados}</span>
                        )}
                        {o.valor_proposta != null && <span>{brl.format(Number(o.valor_proposta))}</span>}
                      </p>
                      {o.local_evento && (
                        <p className="flex items-center gap-1.5 truncate">
                          <MapPin className="h-3.5 w-3.5 shrink-0" /> {o.local_evento}
                        </p>
                      )}
                      {o.responsible && <p className="truncate">Responsável: {o.responsible}</p>}
                    </div>

                    {/* Andamento do checklist */}
                    <div className="mb-3">
                      <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                        <span>Andamento</span>
                        <span>{p ? `${pct}% · ${p.done}/${p.total}` : 'sem ações'}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div className="mt-auto flex items-center gap-1.5">
                      <Link to={`/operacoes/${o.id}`} className="flex-1">
                        <Button variant="outline" className="w-full">
                          <ListChecks className="mr-1.5 h-4 w-4" /> Ver ações
                        </Button>
                      </Link>
                      {podeEditar && (
                        <>
                          <button type="button" onClick={() => setForm(o)} title="Editar operação"
                            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => setExcluir(o)} title="Excluir operação"
                            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}

      <OperacaoFormDialog
        open={!!form}
        onOpenChange={(o) => { if (!o) setForm(null); }}
        operacao={form === 'nova' ? null : form}
        // Criou → abre direto o checklist novo; editou → a lista já recarrega.
        onSalvo={(op) => { if (form === 'nova') navigate(`/operacoes/${op.id}`); }}
      />

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title="Excluir operação"
        description={`"${excluir?.name ?? ''}" e todas as ações dela serão excluídas. Deseja continuar?`}
        confirmLabel="Excluir"
        onConfirm={confirmarExclusao}
      />
    </div>
  );
}
