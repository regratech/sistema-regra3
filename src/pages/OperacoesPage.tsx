// Operações — eventos fechados em execução.
// Mesmo desenho da lista de campanhas (Calendário): grade de cards compactos
// com borda colorida à esquerda. Lá a cor é da categoria do evento; aqui é do
// TIPO da operação (Social, Corporativo…), definida pelo admin.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { useMembership } from '@/hooks/use-membership';
import { useOperacoesEscopo } from '@/hooks/use-operacoes-escopo';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import {
  getOperacoes, getTodasAcoes, getTipos, deleteOperacao,
  COR_TIPO_PADRAO, type Operacao,
} from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import AdminUserPicker from '@/components/AdminUserPicker';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import TipoPicker from '@/components/operacoes/TipoPicker';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import {
  ClipboardList, Plus, Search, Users, MapPin, UserCircle2, ExternalLink, Pencil, Trash2,
} from 'lucide-react';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export default function OperacoesPage() {
  const { isMember, canEdit } = useMembership();
  // Admin vê todos os buffets, então escolhe um; dono/membro já vêm escopados.
  const { isAdmin, buffetId, owners, adminUserId, setAdminUserId, esperando } = useOperacoesEscopo();
  const podeEditar = !isMember || canEdit;
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [busca, setBusca] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState('');
  const [mesAno, setMesAno] = useState('');
  const [excluir, setExcluir] = useState<Operacao | null>(null);
  // Popup de criar/editar: null fechado, 'nova' criação, ou a operação em edição.
  const [form, setForm] = useState<'nova' | Operacao | null>(null);

  const { data: operacoes = [], isLoading } = useQuery({
    queryKey: ['operacoes', buffetId], enabled: !!buffetId, queryFn: () => getOperacoes(buffetId),
  });
  const { data: acoes = [] } = useQuery({
    queryKey: ['operacao-acoes-todas', buffetId], enabled: !!buffetId, queryFn: () => getTodasAcoes(buffetId),
  });
  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], queryFn: () => getTipos(false) });

  const tipoDe = useMemo(
    () => Object.fromEntries(tipos.map((x) => [x.key, x])) as Record<string, (typeof tipos)[number]>,
    [tipos],
  );
  const corDoTipo = (key: string) => tipoDe[key]?.color ?? COR_TIPO_PADRAO;
  const rotuloDoTipo = (key: string) => tipoDe[key]?.label ?? key;

  // Andamento por operação (concluídas / total).
  const progresso = useMemo(() => {
    const mapa: Record<string, { total: number; done: number; pct: number }> = {};
    acoes.forEach((a) => {
      const p = (mapa[a.operacao_id] ??= { total: 0, done: 0, pct: 0 });
      p.total++;
      if (a.status === 'Concluído') p.done++;
    });
    Object.values(mapa).forEach((p) => { p.pct = p.total ? Math.round((p.done / p.total) * 100) : 0; });
    return mapa;
  }, [acoes]);

  const meses = useMemo(
    () => [...new Set(operacoes.map((o) => o.event_date.slice(0, 7)))].sort(),
    [operacoes],
  );

  // Tipos no filtro: os ativos e também os desativados que ainda têm operação
  // (senão sumiria o filtro de um evento que está na tela).
  const tiposVisiveis = useMemo(
    () => tipos.filter((x) => x.active || operacoes.some((o) => o.tipo_key === x.key)),
    [tipos, operacoes],
  );

  const q = busca.trim().toLowerCase();
  const visiveis = useMemo(
    () => operacoes.filter((o) =>
      (!tipoFiltro || o.tipo_key === tipoFiltro) &&
      (!mesAno || o.event_date.startsWith(mesAno)) &&
      (!q || [o.name, o.cliente_nome, o.local_evento, o.titulo_negocio, o.responsible]
        .some((v) => (v ?? '').toLowerCase().includes(q)))
    ),
    [operacoes, q, tipoFiltro, mesAno],
  );

  useSetHeaderActions(
    podeEditar ? (
      <Button onClick={() => setForm('nova')}>
        <Plus className="mr-1.5 h-4 w-4" /> Nova operação
      </Button>
    ) : null,
    [podeEditar],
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
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa>
        <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold text-foreground lg:hidden">
          <ClipboardList className="h-6 w-6 text-primary" /> Operações
        </h1>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {isAdmin && (
            <div className="shrink-0">
              <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />
            </div>
          )}
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar operação..."
              className="glass-input w-full rounded-lg py-2.5 pl-10 pr-4 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div className="flex gap-3">
            <select
              value={mesAno}
              onChange={(e) => setMesAno(e.target.value)}
              className="glass-input min-w-0 flex-1 rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 sm:flex-none"
            >
              <option value="">Todos os meses</option>
              {meses.map((m) => (
                <option key={m} value={m}>{format(parseISO(m + '-01'), 'MMMM yyyy', { locale: ptBR })}</option>
              ))}
            </select>
            {/* Filtro por tipo: dropdown com busca e "Todos os tipos". O admin
                cadastra um tipo novo pelo próprio seletor. */}
            <div className="min-w-0 flex-1 sm:w-52 sm:flex-none">
              <TipoPicker
                tipos={tiposVisiveis}
                value={tipoFiltro}
                onChange={setTipoFiltro}
                permiteTodos
                podeCriar={isAdmin}
              />
            </div>
            {podeEditar && (
              <Button onClick={() => setForm('nova')} className="shrink-0 lg:hidden">
                <Plus className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Nova operação</span>
              </Button>
            )}
          </div>
        </div>
      </BarraFixa>

      {isAdmin && !adminUserId ? (
        <div className="glass rounded-2xl p-12 text-center">
          <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
          <p className="text-lg font-semibold text-muted-foreground">Selecione um usuário para ver as operações</p>
        </div>
      ) : isLoading || esperando ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : visiveis.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <ClipboardList className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
          <p className="text-lg font-semibold text-muted-foreground">Nenhuma operação encontrada</p>
          {podeEditar && !q && !tipoFiltro && !mesAno && (
            <p className="mt-1 text-sm text-muted-foreground">
              Fechou um evento? Clique em “Nova operação” para montar o checklist dele.
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">
          {visiveis.map((o) => {
            const prog = progresso[o.id];
            const cor = corDoTipo(o.tipo_key);
            return (
              <div
                key={o.id}
                className="glass flex min-h-[124px] flex-col rounded-lg p-3 transition-shadow hover:shadow-md"
                style={{ borderLeft: `4px solid ${cor}` }}
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {format(parseISO(o.event_date), 'dd/MM/yyyy')}
                    </p>
                    <h3 className="mt-0.5 truncate text-[15px] font-bold leading-tight text-foreground" title={o.name}>
                      {o.name}
                    </h3>
                    {o.titulo_negocio && (
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{o.titulo_negocio}</p>
                    )}
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold"
                    style={{ backgroundColor: `${cor}22`, color: cor }}
                  >
                    {rotuloDoTipo(o.tipo_key)}
                  </span>
                </div>

                <div className="mb-2 space-y-0.5 text-[11.5px] text-muted-foreground">
                  {o.cliente_nome && (
                    <p className="flex items-center gap-1 truncate">
                      <UserCircle2 className="h-3 w-3 shrink-0" /> {o.cliente_nome}
                    </p>
                  )}
                  <p className="flex flex-wrap items-center gap-x-2.5">
                    {o.convidados != null && (
                      <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> {o.convidados}</span>
                    )}
                    {o.valor_proposta != null && (
                      <span className="font-semibold text-foreground">{brl.format(Number(o.valor_proposta))}</span>
                    )}
                  </p>
                  {o.local_evento && (
                    <p className="flex items-center gap-1 truncate">
                      <MapPin className="h-3 w-3 shrink-0" /> {o.local_evento}
                    </p>
                  )}
                </div>

                {prog && prog.total > 0 && (
                  <div className="mb-2 mt-auto">
                    <div className="mb-0.5 flex items-center justify-between text-[10px] font-medium text-muted-foreground">
                      <span>Andamento</span>
                      <span>{prog.pct}% · {prog.done}/{prog.total}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${prog.pct}%` }} />
                    </div>
                  </div>
                )}

                <div className="mt-auto flex items-center justify-between gap-2">
                  <Link
                    to={`/operacoes/${o.id}`}
                    className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                  >
                    <ExternalLink className="h-3 w-3" /> Ver ações
                  </Link>
                  {o.responsible && (
                    <span className="truncate text-[11px] text-muted-foreground" title={`Responsável: ${o.responsible}`}>
                      {o.responsible}
                    </span>
                  )}
                </div>

                {podeEditar && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      onClick={() => setForm(o)}
                      className="inline-flex items-center gap-1 rounded-md bg-muted px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/70"
                      title="Editar operação"
                    >
                      <Pencil className="h-3 w-3" /> Editar
                    </button>
                    <button
                      onClick={() => setExcluir(o)}
                      className="inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20"
                      title="Excluir operação"
                    >
                      <Trash2 className="h-3 w-3" /> Excluir
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <OperacaoFormDialog
        open={!!form}
        onOpenChange={(o) => { if (!o) setForm(null); }}
        operacao={form === 'nova' ? null : form}
        buffetId={buffetId}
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
