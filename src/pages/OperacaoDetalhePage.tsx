// Detalhe da operação: ficha do evento + checklist em blocos.
// O checklist nasce do padrão do tipo (definido pelo admin em "Editar ações de
// eventos"); aqui a equipe executa — status, responsável, observações — e pode
// acrescentar ações próprias.
import { useMemo, useState } from 'react';
import { useNavigate, useParams, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useMembership } from '@/hooks/use-membership';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getOperacao, getAcoesDaOperacao, getTipos, addAcao, updateAcao, deleteAcao,
  aplicarPadraoDoTipo, dataDaAcao, type OperacaoAcao, type StatusAcao,
} from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import ComboboxBusca from '@/components/ComboboxBusca';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  ArrowLeft, Pencil, Plus, Trash2, Users, MapPin, UserCircle2, StickyNote, ClipboardList, Layers,
} from 'lucide-react';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const STATUS: StatusAcao[] = ['Pendente', 'Iniciado', 'Concluído'];

const statusCls = (s: string) =>
  s === 'Concluído' ? 'status-concluido' : s === 'Iniciado' ? 'status-iniciado' : 'status-pendente';

export default function OperacaoDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const membership = useMembership();
  const { isMember, canEdit, isEditor, name: meuNome, ownerId } = membership;
  const donoId = ownerId ?? user?.id ?? '';

  const podeEditarTudo = !isMember || membership.isTeamAdmin;
  // Editor mexe só nas ações em que é o responsável (o RLS garante; a UI avisa).
  const podeEditarAcao = (a: OperacaoAcao) =>
    podeEditarTudo || (isEditor && (a.responsible ?? '') === (meuNome ?? ''));

  const { data: operacao, isLoading } = useQuery({
    queryKey: ['operacao', id], enabled: !!id, queryFn: () => getOperacao(id!),
  });
  const { data: acoes = [] } = useQuery({
    queryKey: ['operacao-acoes', id], enabled: !!id, queryFn: () => getAcoesDaOperacao(id!),
  });
  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], queryFn: () => getTipos(false) });
  const { data: membros = [] } = useQuery({
    queryKey: ['membros', donoId], enabled: !!donoId, queryFn: () => getMyMembers(donoId),
  });
  const nomesEquipe = useMemo(() => membros.map((m) => m.name), [membros]);

  const blocos = useMemo(() => {
    const mapa = new Map<string, OperacaoAcao[]>();
    acoes.forEach((a) => (mapa.get(a.bloco) ?? mapa.set(a.bloco, []).get(a.bloco)!).push(a));
    return [...mapa.entries()];
  }, [acoes]);
  const nomesDosBlocos = useMemo(() => blocos.map(([b]) => b), [blocos]);

  const [editarOperacao, setEditarOperacao] = useState(false);
  const [aplicando, setAplicando] = useState(false);

  // ── Nova ação / editar texto ──
  const [novaAberta, setNovaAberta] = useState(false);
  const [novaBloco, setNovaBloco] = useState('');
  const [novaTexto, setNovaTexto] = useState('');
  const [novaDias, setNovaDias] = useState('');
  const [editAcao, setEditAcao] = useState<OperacaoAcao | null>(null);
  const [editTexto, setEditTexto] = useState('');
  const [editNotas, setEditNotas] = useState('');
  const [excluirAcao, setExcluirAcao] = useState<OperacaoAcao | null>(null);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['operacao-acoes', id] });
    qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
  };

  const aplicarPadrao = async () => {
    if (!id) return;
    setAplicando(true);
    try {
      const n = await aplicarPadraoDoTipo(id);
      toast.success(n === 0
        ? 'O checklist já tem todas as ações padrão deste tipo.'
        : `${n} ação(ões) adicionada(s) do padrão do tipo.`);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao aplicar o padrão');
    } finally {
      setAplicando(false);
    }
  };

  const salvarNova = async () => {
    if (!operacao) return;
    if (!novaBloco.trim()) { toast.error('Escolha ou crie um bloco'); return; }
    if (!novaTexto.trim()) { toast.error('Descreva a ação'); return; }
    try {
      const dias = novaDias.trim() ? Number(novaDias) : null;
      await addAcao({
        operacao_id: operacao.id,
        user_id: operacao.user_id,
        bloco: novaBloco.trim(),
        what_to_do: novaTexto.trim(),
        days_to_delivery: dias,
        delivery_date: dias !== null ? dataDaAcao(operacao.event_date, dias) : null,
        status: 'Pendente',
        responsible: '',
        notes: '',
        is_user_created: true,
      });
      toast.success('Ação adicionada');
      setNovaAberta(false);
      setNovaBloco(''); setNovaTexto(''); setNovaDias('');
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao adicionar');
    }
  };

  const salvarEdicao = async () => {
    if (!editAcao) return;
    try {
      await updateAcao(editAcao.id, { what_to_do: editTexto.trim(), notes: editNotas.trim() });
      setEditAcao(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar');
    }
  };

  const mudar = async (a: OperacaoAcao, patch: Partial<OperacaoAcao>) => {
    try {
      await updateAcao(a.id, patch);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Sem permissão para alterar esta ação');
    }
  };

  const confirmarExcluirAcao = async () => {
    if (!excluirAcao) return;
    try {
      await deleteAcao(excluirAcao.id);
      setExcluirAcao(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!operacao) return <Navigate to="/operacoes" replace />;

  const tipoLabel = tipos.find((x) => x.key === operacao.tipo_key)?.label ?? operacao.tipo_key;
  const hoje = format(new Date(), 'yyyy-MM-dd');

  return (
    <div className="max-w-5xl px-4 pb-4 md:px-8 md:pb-6">
      <BarraFixa>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => navigate('/operacoes')} title="Voltar"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold text-foreground">{operacao.name}</h1>
            <p className="text-[12.5px] text-muted-foreground">
              {format(parseISO(operacao.event_date), 'dd/MM/yyyy')} · {tipoLabel}
            </p>
          </div>
          {podeEditarTudo && (
            <Button variant="outline" onClick={() => setEditarOperacao(true)}>
              <Pencil className="mr-1.5 h-4 w-4" /> Editar
            </Button>
          )}
        </div>
      </BarraFixa>

      {/* Ficha do evento */}
      <section className="glass-strong mb-6 animate-fade-in rounded-2xl p-5 shadow-sm">
        <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {operacao.cliente_nome && (
            <p className="flex items-center gap-1.5 text-foreground">
              <UserCircle2 className="h-4 w-4 text-muted-foreground" /> {operacao.cliente_nome}
            </p>
          )}
          {operacao.titulo_negocio && <p className="text-muted-foreground">{operacao.titulo_negocio}</p>}
          {operacao.convidados != null && (
            <p className="flex items-center gap-1.5 text-foreground">
              <Users className="h-4 w-4 text-muted-foreground" /> {operacao.convidados} convidados
            </p>
          )}
          {operacao.valor_proposta != null && (
            <p className="font-semibold text-foreground">{brl.format(Number(operacao.valor_proposta))}</p>
          )}
          {operacao.local_evento && (
            <p className="flex items-center gap-1.5 text-foreground">
              <MapPin className="h-4 w-4 text-muted-foreground" /> {operacao.local_evento}
            </p>
          )}
          {operacao.responsible && <p className="text-foreground">Responsável: {operacao.responsible}</p>}
        </div>
        {operacao.notes && (
          <p className="mt-3 whitespace-pre-line rounded-lg bg-muted/50 p-3 text-[13px] text-muted-foreground">
            {operacao.notes}
          </p>
        )}
      </section>

      {/* Checklist */}
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
          <ClipboardList className="h-5 w-5 text-primary" /> Checklist da operação
        </h2>
        {canEdit || !isMember ? (
          <div className="flex items-center gap-1.5">
            {/* Útil depois de trocar o tipo da operação: traz o que falta do
                pacote novo, sem tocar no que já está em andamento. */}
            <Button variant="outline" onClick={aplicarPadrao} disabled={aplicando}>
              <Layers className="mr-1.5 h-4 w-4" />
              {aplicando ? 'Aplicando…' : 'Aplicar ações padrão'}
            </Button>
            <Button variant="outline" onClick={() => setNovaAberta(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Adicionar ação
            </Button>
          </div>
        ) : null}
      </div>

      {blocos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Este tipo de evento ainda não tem ações padrão. {podeEditarTudo ? 'Adicione ações por aqui, ou peça ao admin para montar o padrão do tipo.' : ''}
        </div>
      ) : (
        blocos.map(([bloco, lista]) => (
          <section key={bloco} className="mb-5 animate-fade-in">
            <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">{bloco}</h3>
            <div className="overflow-hidden rounded-xl border border-border">
              {lista.map((a, i) => {
                const atrasada = a.status !== 'Concluído' && !!a.delivery_date && a.delivery_date < hoje;
                const podeMexer = podeEditarAcao(a);
                return (
                  <div key={a.id}
                    className={`flex flex-wrap items-center gap-2 px-3 py-2.5 ${i > 0 ? 'border-t border-border/60' : ''} ${a.status === 'Concluído' ? 'opacity-70' : ''}`}>
                    {/* Status */}
                    <select
                      value={a.status}
                      disabled={!podeMexer}
                      onChange={(e) => mudar(a, { status: e.target.value as StatusAcao })}
                      className={`rounded-full px-2 py-1 text-[11.5px] font-semibold focus:outline-none disabled:cursor-not-allowed ${statusCls(a.status)}`}
                    >
                      {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>

                    <div className="min-w-0 flex-1">
                      <p className={`text-[13.5px] text-foreground ${a.status === 'Concluído' ? 'line-through' : ''}`}>
                        {a.what_to_do}
                      </p>
                      {a.notes && (
                        <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-muted-foreground">
                          <StickyNote className="h-3 w-3 shrink-0" /> {a.notes}
                        </p>
                      )}
                    </div>

                    <span className={`shrink-0 text-[12px] ${atrasada ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}
                      title={a.days_to_delivery != null ? `${a.days_to_delivery} dia(s) antes do evento` : undefined}>
                      {a.delivery_date ? format(parseISO(a.delivery_date), 'dd/MM') : '—'}
                    </span>

                    <ResponsavelPicker
                      value={a.responsible ?? ''}
                      options={nomesEquipe}
                      onChange={(nome) => mudar(a, { responsible: nome })}
                      canEdit={podeEditarTudo}
                    />

                    {podeMexer && (
                      <div className="flex shrink-0 items-center">
                        <button type="button" title="Editar ação"
                          onClick={() => { setEditAcao(a); setEditTexto(a.what_to_do); setEditNotas(a.notes ?? ''); }}
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {podeEditarTudo && (
                          <button type="button" title="Excluir ação" onClick={() => setExcluirAcao(a)}
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}

      <OperacaoFormDialog
        open={editarOperacao}
        onOpenChange={setEditarOperacao}
        operacao={operacao}
      />

      {/* Nova ação */}
      <Dialog open={novaAberta} onOpenChange={setNovaAberta}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader><DialogTitle>Adicionar ação</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Bloco</label>
              <ComboboxBusca value={novaBloco} onChange={setNovaBloco} options={nomesDosBlocos}
                placeholder="Escolher ou criar um bloco…" maxLength={60} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">O que fazer</label>
              <Textarea value={novaTexto} onChange={(e) => setNovaTexto(e.target.value)} rows={2} maxLength={300} autoFocus />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Prazo (dias antes do evento)</label>
              <Input type="number" min={0} value={novaDias} onChange={(e) => setNovaDias(e.target.value)} placeholder="Ex.: 15" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNovaAberta(false)}>Cancelar</Button>
            <Button onClick={salvarNova}>Adicionar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Editar texto/observações da ação */}
      <Dialog open={!!editAcao} onOpenChange={(o) => { if (!o) setEditAcao(null); }}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader><DialogTitle>Editar ação</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">O que fazer</label>
              <Textarea value={editTexto} onChange={(e) => setEditTexto(e.target.value)} rows={2} maxLength={300} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Observações</label>
              <Textarea value={editNotas} onChange={(e) => setEditNotas(e.target.value)} rows={2} maxLength={500}
                placeholder="Anotações da execução" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditAcao(null)}>Cancelar</Button>
            <Button onClick={salvarEdicao}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!excluirAcao}
        onOpenChange={(o) => { if (!o) setExcluirAcao(null); }}
        title="Excluir ação"
        description={`"${excluirAcao?.what_to_do ?? ''}" será removida do checklist.`}
        confirmLabel="Excluir"
        onConfirm={confirmarExcluirAcao}
      />
    </div>
  );
}
