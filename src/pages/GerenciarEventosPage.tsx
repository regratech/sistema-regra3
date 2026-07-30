import { useState, useEffect, useRef } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useEventCategories } from '@/hooks/use-event-categories';
import {
  getEventCategoriesDb, upsertEventCategory, deleteEventCategory,
  addEventSubcategory, deleteEventSubcategory,
  getTemplates, addTemplate, updateTemplate, deleteTemplate,
  getSuggestedEventsAdmin, addSuggestedEvent, updateSuggestedEvent, deleteSuggestedEvent,
  publishSuggestedEvent, hideSuggestedEventEverywhere, deleteSuggestedEventEverywhere,
  getSuggestedEventActions, addSuggestedEventAction, updateSuggestedEventAction, deleteSuggestedEventAction,
  importCategoryPackToSuggestion, duplicateSuggestedEvent, renameSuggestedBlock, deleteSuggestedBlock,
  DbActionTemplate, DbSuggestedEvent, DbSuggestedEventAction,
} from '@/lib/supabase-store';
import InputDialog from '@/components/InputDialog';
import { DEFAULT_PROGRAMACOES, type EventCategoryDef } from '@/lib/types';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import { toast } from 'sonner';
import { CalendarPlus, Layers, FolderCog, Plus, Trash2, Lock, LockOpen, Eye, EyeOff, Pencil, Copy, ArrowLeft, Download, ChevronRight } from 'lucide-react';

type Aba = 'sugeridos' | 'pacotes' | 'categorias';

export default function GerenciarEventosPage() {
  const { isAdmin, loading } = useIsAdmin();
  const qc = useQueryClient();
  const categorias = useEventCategories();
  const [aba, setAba] = useState<Aba>('sugeridos');

  // ── Eventos sugeridos ──
  const { data: sugeridos = [] } = useQuery({ queryKey: ['suggested-events'], enabled: isAdmin, queryFn: getSuggestedEventsAdmin });
  const [novoNome, setNovoNome] = useState('');
  const [novaData, setNovaData] = useState('');
  const [novoPotencial, setNovoPotencial] = useState('Alto');
  const [novaCat, setNovaCat] = useState('');
  const [novaSub, setNovaSub] = useState('');
  const [novaOrientacao, setNovaOrientacao] = useState('');
  const [publicarJa, setPublicarJa] = useState(true);
  const [salvandoSugestao, setSalvandoSugestao] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteSuggTarget, setDeleteSuggTarget] = useState<DbSuggestedEvent | null>(null);
  // Evento sugerido aberto no editor (dados + ações próprias).
  const [editando, setEditando] = useState<DbSuggestedEvent | null>(null);

  const recarregarSugeridos = () => qc.invalidateQueries({ queryKey: ['suggested-events'] });
  // Publicar/ocultar/excluir muda o calendário dos usuários: derruba o cache das
  // telas de calendário para não exibir uma lista desatualizada.
  const invalidarCalendarios = () => {
    qc.invalidateQueries({ queryKey: ['eventos'] });
    qc.invalidateQueries({ queryKey: ['eventos-progresso'] });
    qc.invalidateQueries({ queryKey: ['proximas-acoes'] });
  };

  const handleCriarSugestao = async () => {
    if (!novoNome.trim() || !novaData) { toast.error('Preencha nome e data.'); return; }
    setSalvandoSugestao(true);
    try {
      const criado = await addSuggestedEvent({
        name: novoNome.trim(), event_date: novaData, sales_potential: novoPotencial,
        event_category: novaCat || null, event_subcategory: novaSub || null,
        suggestion: novaOrientacao.trim() || null, visible: publicarJa,
      });
      if (publicarJa) {
        const n = await publishSuggestedEvent(criado);
        invalidarCalendarios();
        toast.success(`Evento sugerido criado e publicado para ${n} usuário(s).`);
      } else {
        toast.success('Evento sugerido salvo como oculto (ninguém vê ainda).');
      }
      setNovoNome(''); setNovaData(''); setNovaOrientacao(''); setNovaCat(''); setNovaSub('');
      recarregarSugeridos();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao criar o evento sugerido.');
    } finally {
      setSalvandoSugestao(false);
    }
  };

  // Toggle instantâneo: a lista atualiza na hora (cache) e a publicação/ocultação
  // roda por trás; se falhar, desfaz e avisa.
  const handleToggleVisivel = async (s: DbSuggestedEvent) => {
    const novoVisivel = !s.visible;
    qc.setQueryData<DbSuggestedEvent[]>(['suggested-events'], (old) =>
      old ? old.map((x) => (x.id === s.id ? { ...x, visible: novoVisivel } : x)) : old,
    );
    try {
      await updateSuggestedEvent(s.id, { visible: novoVisivel });
      if (novoVisivel) {
        const n = await publishSuggestedEvent({ ...s, visible: true });
        invalidarCalendarios();
        toast.success(n > 0 ? `Publicado para ${n} usuário(s).` : 'Visível — todos já tinham este evento.');
      } else {
        const n = await hideSuggestedEventEverywhere(s);
        invalidarCalendarios();
        toast.success(`Oculto. Sumiu de ${n} calendário(s); quem ligou a campanha ou já iniciou mantém o evento.`);
      }
    } catch (e) {
      qc.setQueryData<DbSuggestedEvent[]>(['suggested-events'], (old) =>
        old ? old.map((x) => (x.id === s.id ? { ...x, visible: s.visible } : x)) : old,
      );
      toast.error((e as Error).message || 'Erro ao alterar a visibilidade.');
    }
  };

  const handleDuplicarSugestao = async (s: DbSuggestedEvent) => {
    setBusyId(s.id);
    try {
      const copia = await duplicateSuggestedEvent(s);
      toast.success(`"${copia.name}" criado (oculto) — ajuste e publique quando quiser.`);
      recarregarSugeridos();
      setEditando(copia);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao duplicar.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExcluirSugestao = async () => {
    if (!deleteSuggTarget) return;
    const alvo = deleteSuggTarget;
    setDeleteSuggTarget(null);
    // Some da lista na hora; se falhar, recarrega e avisa.
    qc.setQueryData<DbSuggestedEvent[]>(['suggested-events'], (old) => old ? old.filter((x) => x.id !== alvo.id) : old);
    try {
      const n = await deleteSuggestedEventEverywhere(alvo);
      invalidarCalendarios();
      toast.success(`"${alvo.name}" excluído — removido do calendário de ${n} usuário(s).`);
    } catch (e) {
      recarregarSugeridos();
      toast.error((e as Error).message || 'Erro ao excluir.');
    }
  };

  // ── Pacotes (ações padrão) ──
  const catKeys = Object.keys(categorias);
  const [pacoteCat, setPacoteCat] = useState('');
  const [pacoteSub, setPacoteSub] = useState('');
  const catSel = pacoteCat || catKeys[0] || '';
  const subsDaCat = categorias[catSel]?.subcategories ?? [];
  const subSel = pacoteSub && subsDaCat.includes(pacoteSub) ? pacoteSub : (subsDaCat[0] ?? '');

  const { data: templates = [] } = useQuery({
    queryKey: ['templates', catSel, subSel],
    enabled: isAdmin && !!catSel && !!subSel,
    queryFn: () => getTemplates(catSel, subSel),
  });
  const recarregarTemplates = () => qc.invalidateQueries({ queryKey: ['templates', catSel, subSel] });

  const [tplEtapa, setTplEtapa] = useState('');
  const [tplTexto, setTplTexto] = useState('');
  const [tplDias, setTplDias] = useState('');
  const [deleteTplTarget, setDeleteTplTarget] = useState<DbActionTemplate | null>(null);

  const handleAddTemplate = async () => {
    if (!tplEtapa.trim() || !tplTexto.trim()) { toast.error('Preencha a etapa e a ação.'); return; }
    try {
      await addTemplate({
        event_category: catSel, event_subcategory: subSel,
        category_key: tplEtapa.trim(), what_to_do: tplTexto.trim(),
        days_to_delivery: tplDias === '' ? null : Number(tplDias),
        sort_order: templates.length + 1, editable: true,
      });
      setTplTexto(''); setTplDias('');
      toast.success('Ação padrão adicionada (vale para os PRÓXIMOS eventos desta categoria).');
      recarregarTemplates();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao adicionar.');
    }
  };

  const patchTemplate = async (id: string, patch: Partial<DbActionTemplate>) => {
    try {
      await updateTemplate(id, patch);
      recarregarTemplates();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar.');
    }
  };

  // ── Categorias ──
  const [novaCatLabel, setNovaCatLabel] = useState('');
  const [novaCatShort, setNovaCatShort] = useState('');
  const [novaCatCor, setNovaCatCor] = useState('#C8912E');
  const [novaSubNome, setNovaSubNome] = useState<Record<string, string>>({});
  const [deleteCatTarget, setDeleteCatTarget] = useState<string | null>(null);
  // Categorias abertas na lista (pode abrir mais de uma ao mesmo tempo).
  const [catsAbertas, setCatsAbertas] = useState<Set<string>>(new Set());
  const toggleCat = (key: string) =>
    setCatsAbertas((p) => {
      const n = new Set(p);
      n.has(key) ? n.delete(key) : n.add(key);
      return n;
    });

  const { data: catsDb } = useQuery({ queryKey: ['event-categories-admin'], enabled: isAdmin, queryFn: getEventCategoriesDb });
  const recarregarCategorias = () => {
    qc.invalidateQueries({ queryKey: ['event-categories-admin'] });
    qc.invalidateQueries({ queryKey: ['event-categories'] });
  };

  const slugify = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

  const handleAddCategoria = async () => {
    if (!novaCatLabel.trim()) { toast.error('Informe o nome da categoria.'); return; }
    const key = slugify(novaCatShort.trim() || novaCatLabel.trim());
    if (!key) { toast.error('Nome inválido.'); return; }
    try {
      await upsertEventCategory({
        key, label: novaCatLabel.trim(),
        short_label: novaCatShort.trim() || novaCatLabel.trim(),
        color: novaCatCor, sort_order: (catsDb?.cats.length ?? 0) + 1,
      });
      setNovaCatLabel(''); setNovaCatShort('');
      toast.success('Categoria criada.');
      recarregarCategorias();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao criar categoria.');
    }
  };

  const handleAddSub = async (categoryKey: string) => {
    const nome = (novaSubNome[categoryKey] ?? '').trim();
    if (!nome) { toast.error('Informe o nome da subcategoria.'); return; }
    try {
      const qtd = catsDb?.subs.filter((s) => s.category_key === categoryKey).length ?? 0;
      await addEventSubcategory(categoryKey, nome, qtd + 1);
      setNovaSubNome((p) => ({ ...p, [categoryKey]: '' }));
      toast.success('Subcategoria criada.');
      recarregarCategorias();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao criar subcategoria (já existe?).');
    }
  };

  const handleDeleteCategoria = async () => {
    if (!deleteCatTarget) return;
    try {
      await deleteEventCategory(deleteCatTarget);
      setDeleteCatTarget(null);
      toast.success('Categoria excluída.');
      recarregarCategorias();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir.');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/eventos" replace />;

  const abaBtn = (key: Aba, Icon: typeof Layers, label: string) => (
    <button
      onClick={() => setAba(key)}
      className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
        aba === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
      }`}
    >
      <Icon className="h-4 w-4" /> {label}
    </button>
  );

  const inputCls = 'glass-input rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <h1 className="mb-4 text-2xl font-bold text-foreground md:text-3xl lg:hidden">Gerenciar Eventos</h1>

      <div className="mb-6 flex flex-wrap gap-2">
        {abaBtn('sugeridos', CalendarPlus, 'Eventos sugeridos')}
        {abaBtn('pacotes', Layers, 'Ações padrão')}
        {abaBtn('categorias', FolderCog, 'Categorias')}
      </div>

      {/* ══ EVENTOS SUGERIDOS — EDITOR ══ */}
      {aba === 'sugeridos' && editando && (
        <SuggestionEditor
          key={editando.id}
          s={editando}
          categorias={categorias}
          onBack={() => { setEditando(null); recarregarSugeridos(); }}
        />
      )}

      {/* ══ EVENTOS SUGERIDOS — LISTA ══ */}
      {aba === 'sugeridos' && !editando && (
        <div className="space-y-6">
          <section className="glass-strong rounded-2xl p-5">
            <h2 className="mb-1 text-lg font-semibold text-foreground">Novo evento sugerido</h2>
            <p className="mb-4 text-sm text-muted-foreground">
              Sugestões aparecem no calendário de todos os usuários (desligadas — cada um decide se fará a campanha).
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <input className={inputCls} placeholder="Nome (ex.: Natal)" value={novoNome} onChange={(e) => setNovoNome(e.target.value)} maxLength={120} />
              <input className={inputCls} type="date" value={novaData} onChange={(e) => setNovaData(e.target.value)} />
              <select className={inputCls} value={novoPotencial} onChange={(e) => setNovoPotencial(e.target.value)}>
                <option value="Alto">Potencial: Alto</option>
                <option value="Médio">Potencial: Médio</option>
                <option value="Baixo">Potencial: Baixo</option>
              </select>
              <select className={inputCls} value={novaCat} onChange={(e) => { setNovaCat(e.target.value); setNovaSub(''); }}>
                <option value="">Categoria...</option>
                {catKeys.map((k) => <option key={k} value={k}>{categorias[k].label}</option>)}
              </select>
              <select className={inputCls} value={novaSub} onChange={(e) => setNovaSub(e.target.value)} disabled={!novaCat}>
                <option value="">Subcategoria...</option>
                {(categorias[novaCat]?.subcategories ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <input className={inputCls} placeholder="Orientação para a campanha (opcional)" value={novaOrientacao} onChange={(e) => setNovaOrientacao(e.target.value)} maxLength={500} />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                <Switch checked={publicarJa} onCheckedChange={setPublicarJa} className="data-[state=checked]:bg-success" />
                Publicar imediatamente para todos os usuários
              </label>
              <Button onClick={handleCriarSugestao} disabled={salvandoSugestao}>
                <Plus className="h-4 w-4" /> {salvandoSugestao ? 'Criando...' : 'Criar evento sugerido'}
              </Button>
            </div>
          </section>

          <section className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2.5">Evento</th>
                  <th className="px-4 py-2.5">Data</th>
                  <th className="px-4 py-2.5">Categoria</th>
                  <th className="px-4 py-2.5">Potencial</th>
                  <th className="px-4 py-2.5">Visível p/ usuários</th>
                  <th className="px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {sugeridos.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">Nenhum evento sugerido ainda.</td></tr>
                ) : sugeridos.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                    <td className="px-4 py-2.5 font-medium text-foreground">{s.name}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{format(parseISO(s.event_date), 'dd/MM/yyyy')}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {s.event_category ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: categorias[s.event_category]?.color }} />
                          {categorias[s.event_category]?.shortLabel ?? s.event_category}{s.event_subcategory ? ` · ${s.event_subcategory}` : ''}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{s.sales_potential}</td>
                    <td className="px-4 py-2.5">
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <Switch checked={s.visible} disabled={busyId === s.id} onCheckedChange={() => handleToggleVisivel(s)} className="data-[state=checked]:bg-success" />
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${s.visible ? 'text-success' : 'text-muted-foreground'}`}>
                          {s.visible ? <><Eye className="h-3.5 w-3.5" /> Visível</> : <><EyeOff className="h-3.5 w-3.5" /> Oculto</>}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => setEditando(s)} title="Editar evento e ações padrão"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => handleDuplicarSugestao(s)} disabled={busyId === s.id} title="Duplicar com as ações"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50">
                          <Copy className="h-4 w-4" />
                        </button>
                        <button onClick={() => setDeleteSuggTarget(s)} title="Excluir do catálogo"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* ══ AÇÕES PADRÃO (PACOTES) ══ */}
      {aba === 'pacotes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select className={inputCls} value={catSel} onChange={(e) => { setPacoteCat(e.target.value); setPacoteSub(''); }}>
              {catKeys.map((k) => <option key={k} value={k}>{categorias[k].label}</option>)}
            </select>
            <select className={inputCls} value={subSel} onChange={(e) => setPacoteSub(e.target.value)}>
              {subsDaCat.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">
              Este pacote é montado automaticamente quando alguém cria um evento desta categoria/subcategoria.
            </p>
          </div>

          <section className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2.5 w-56">Etapa</th>
                  <th className="px-4 py-2.5">O que fazer</th>
                  <th className="px-4 py-2.5 w-28 text-center">Dias p/ entrega</th>
                  <th className="px-4 py-2.5 w-40">Usuário pode editar?</th>
                  <th className="px-4 py-2.5 w-16 text-right"></th>
                </tr>
              </thead>
              <tbody>
                {templates.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    Nenhuma ação padrão nesta categoria/subcategoria ainda — adicione abaixo.
                  </td></tr>
                ) : templates.map((t) => (
                  <tr key={t.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                    <td className="px-4 py-2">
                      <input defaultValue={t.category_key} list="etapas-catalogo" maxLength={80}
                        onBlur={(e) => { if (e.target.value.trim() && e.target.value !== t.category_key) patchTemplate(t.id, { category_key: e.target.value.trim() }); }}
                        className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                    </td>
                    <td className="px-4 py-2">
                      <input defaultValue={t.what_to_do} maxLength={200}
                        onBlur={(e) => { if (e.target.value.trim() && e.target.value !== t.what_to_do) patchTemplate(t.id, { what_to_do: e.target.value.trim() }); }}
                        className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                    </td>
                    <td className="px-4 py-2 text-center">
                      <input type="number" defaultValue={t.days_to_delivery ?? ''}
                        onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== t.days_to_delivery) patchTemplate(t.id, { days_to_delivery: v }); }}
                        className="w-16 rounded-md border border-transparent bg-transparent px-1 py-1 text-center text-sm text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                    </td>
                    <td className="px-4 py-2">
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <Switch checked={t.editable} onCheckedChange={(v) => patchTemplate(t.id, { editable: v })} className="data-[state=checked]:bg-success" />
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${t.editable ? 'text-success' : 'text-muted-foreground'}`}>
                          {t.editable ? <><LockOpen className="h-3.5 w-3.5" /> Editável</> : <><Lock className="h-3.5 w-3.5" /> Travada</>}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button onClick={() => setDeleteTplTarget(t)} title="Excluir ação padrão"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <datalist id="etapas-catalogo">
            {DEFAULT_PROGRAMACOES.map((p) => <option key={p} value={p} />)}
          </datalist>

          <section className="glass-strong rounded-2xl p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Etapa</label>
                <Input value={tplEtapa} onChange={(e) => setTplEtapa(e.target.value)} list="etapas-catalogo" placeholder="Ex.: Posts" maxLength={80} />
              </div>
              <div className="flex-[2]">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">O que fazer</label>
                <Input value={tplTexto} onChange={(e) => setTplTexto(e.target.value)} placeholder="Descreva a ação..." maxLength={200}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleAddTemplate(); }} />
              </div>
              <div className="w-32">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Dias p/ entrega</label>
                <Input type="number" value={tplDias} onChange={(e) => setTplDias(e.target.value)} placeholder="30" />
              </div>
              <Button onClick={handleAddTemplate} className="shrink-0"><Plus className="h-4 w-4" /> Adicionar</Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Mudanças no pacote valem para os <strong>próximos</strong> eventos criados — eventos existentes não são alterados.
            </p>
          </section>
        </div>
      )}

      {/* ══ CATEGORIAS ══ */}
      {aba === 'categorias' && (
        <div className="space-y-6">
          <section className="glass-strong rounded-2xl p-5">
            <h2 className="mb-4 text-lg font-semibold text-foreground">Nova categoria</h2>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome completo</label>
                <Input value={novaCatLabel} onChange={(e) => setNovaCatLabel(e.target.value)} placeholder="Ex.: Ações de Parcerias" maxLength={60} />
              </div>
              <div className="w-full sm:w-44">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome curto</label>
                <Input value={novaCatShort} onChange={(e) => setNovaCatShort(e.target.value)} placeholder="Ex.: Parcerias" maxLength={20} />
              </div>
              <div className="w-full sm:w-28">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Cor</label>
                <input type="color" value={novaCatCor} onChange={(e) => setNovaCatCor(e.target.value)}
                  className="h-10 w-full cursor-pointer rounded-lg border border-border bg-background p-1" />
              </div>
              <Button onClick={handleAddCategoria} className="shrink-0"><Plus className="h-4 w-4" /> Criar</Button>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-border">
            {(catsDb?.cats ?? []).length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhuma categoria cadastrada ainda.</p>
            )}
            {(catsDb?.cats ?? []).map((c) => {
              const subs = (catsDb?.subs ?? []).filter((s) => s.category_key === c.key);
              const aberta = catsAbertas.has(c.key);
              return (
                <div key={c.key} className="border-b border-border last:border-0">
                  {/* Linha da lista — clique abre/fecha as subcategorias */}
                  <div className={`flex items-center gap-2 px-4 py-3 transition-colors ${aberta ? 'bg-primary/[0.04]' : 'hover:bg-primary/[0.03]'}`}>
                    <button
                      onClick={() => toggleCat(c.key)}
                      aria-expanded={aberta}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <ChevronRight className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${aberta ? 'rotate-90' : ''}`} />
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                      <span className="truncate text-sm font-semibold text-foreground">{c.label}</span>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{c.short_label}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {subs.length} {subs.length === 1 ? 'subcategoria' : 'subcategorias'}
                      </span>
                    </button>
                    <button onClick={() => setDeleteCatTarget(c.key)} title="Excluir categoria"
                      className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Conteúdo expandido: subcategorias + adicionar */}
                  {aberta && (
                    <div className="border-t border-border/60 bg-muted/20 px-4 py-3 pl-11">
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {subs.length === 0 && <span className="text-xs text-muted-foreground">Sem subcategorias.</span>}
                        {subs.map((s) => (
                          <span key={s.id} className="inline-flex items-center gap-1 rounded-full border border-border bg-background/60 px-2.5 py-1 text-xs font-medium text-foreground">
                            {s.name}
                            <button onClick={async () => { await deleteEventSubcategory(s.id); recarregarCategorias(); }}
                              title="Remover subcategoria" className="text-muted-foreground transition-colors hover:text-destructive">×</button>
                          </span>
                        ))}
                      </div>
                      <div className="flex max-w-lg gap-2">
                        <Input value={novaSubNome[c.key] ?? ''} onChange={(e) => setNovaSubNome((p) => ({ ...p, [c.key]: e.target.value }))}
                          placeholder="Nova subcategoria..." maxLength={60}
                          onKeyDown={(e) => { if (e.key === 'Enter') handleAddSub(c.key); }} />
                        <Button variant="outline" onClick={() => handleAddSub(c.key)} className="shrink-0"><Plus className="h-4 w-4" /></Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteSuggTarget}
        onOpenChange={(o) => !o && setDeleteSuggTarget(null)}
        title={`Excluir "${deleteSuggTarget?.name}" para TODOS os usuários?`}
        description={
          'Atenção: o evento vai DESAPARECER do calendário de todos os usuários — inclusive de quem já ligou a campanha, atribuiu responsáveis ou concluiu ações. Todo esse trabalho será perdido e não há como desfazer.\n\n' +
          'Se você só quer parar de oferecer o evento daqui pra frente, use o botão "Visível" para ocultar: assim ele some apenas para quem ainda não começou.'
        }
        onConfirm={handleExcluirSugestao}
        confirmLabel="Sim, excluir para todos"
      />
      <ConfirmDialog
        open={!!deleteTplTarget}
        onOpenChange={(o) => !o && setDeleteTplTarget(null)}
        title="Excluir ação padrão?"
        description={`"${deleteTplTarget?.what_to_do}" deixa de entrar nos próximos eventos desta categoria. Eventos já criados não são afetados.`}
        onConfirm={async () => { if (deleteTplTarget) { await deleteTemplate(deleteTplTarget.id); setDeleteTplTarget(null); recarregarTemplates(); toast.success('Ação padrão excluída.'); } }}
        confirmLabel="Excluir"
      />
      <ConfirmDialog
        open={!!deleteCatTarget}
        onOpenChange={(o) => !o && setDeleteCatTarget(null)}
        title="Excluir categoria?"
        description="As subcategorias dela também somem. Eventos existentes mantêm a etiqueta antiga, mas ela some dos formulários. Os pacotes de ações desta categoria deixam de ser aplicados."
        onConfirm={handleDeleteCategoria}
        confirmLabel="Excluir"
      />
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════
// Editor de um evento sugerido: dados + ações padrão PRÓPRIAS do evento.
// ═════════════════════════════════════════════════════════════════════════
function SuggestionEditor({
  s, categorias, onBack,
}: {
  s: DbSuggestedEvent;
  categorias: Record<string, EventCategoryDef>;
  onBack: () => void;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(s.name);
  const [data, setData] = useState(s.event_date);
  const [potencial, setPotencial] = useState(s.sales_potential);
  const [cat, setCat] = useState(s.event_category ?? '');
  const [sub, setSub] = useState(s.event_subcategory ?? '');
  const [orientacao, setOrientacao] = useState(s.suggestion ?? '');
  const [salvando, setSalvando] = useState(false);
  const [importando, setImportando] = useState(false);

  const [novaEtapaOpen, setNovaEtapaOpen] = useState(false);
  const [deleteBlockTarget, setDeleteBlockTarget] = useState<string | null>(null);

  const { data: acoes = [], isFetched } = useQuery({
    queryKey: ['sugg-actions', s.id],
    queryFn: () => getSuggestedEventActions(s.id),
  });
  const recarregar = () => qc.invalidateQueries({ queryKey: ['sugg-actions', s.id] });

  // Evento que ainda não tem ações próprias abre JÁ PREENCHIDO: importa o
  // pacote da categoria automaticamente (uma vez) para o admin editar em cima.
  const autoImportou = useRef(false);
  useEffect(() => {
    if (!isFetched || autoImportou.current) return;
    if (acoes.length > 0) { autoImportou.current = true; return; }
    if (!cat || !sub) return;
    autoImportou.current = true;
    importCategoryPackToSuggestion({ ...s, event_category: cat, event_subcategory: sub })
      .then((n) => { if (n > 0) recarregar(); })
      .catch(() => { /* sem pacote na categoria: segue vazio */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFetched, acoes.length, cat, sub]);

  // Agrupa por etapa (bloco), preservando a ordem.
  const blocos: Record<string, DbSuggestedEventAction[]> = {};
  acoes.forEach((a) => { (blocos[a.category_key] ||= []).push(a); });

  const inputCls = 'glass-input rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  const salvarDados = async () => {
    if (!nome.trim() || !data) { toast.error('Preencha nome e data.'); return; }
    setSalvando(true);
    try {
      await updateSuggestedEvent(s.id, {
        name: nome.trim(), event_date: data, sales_potential: potencial,
        event_category: cat || null, event_subcategory: sub || null,
        suggestion: orientacao.trim() || null,
      });
      toast.success('Dados salvos. Valem para novas publicações e novos usuários.');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  };

  // Adiciona uma ação em branco no bloco (o admin preenche na própria linha).
  const addAcaoNoBloco = async (bloco: string) => {
    try {
      await addSuggestedEventAction({
        suggested_event_id: s.id, category_key: bloco, what_to_do: '',
        days_to_delivery: 30, sort_order: acoes.length + 1, editable: true,
      });
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao adicionar.');
    }
  };

  const criarEtapa = async (nome: string) => {
    const n = nome.trim();
    if (!n) return;
    if (blocos[n]) { toast.error('Essa etapa já existe neste evento.'); return; }
    await addAcaoNoBloco(n);
  };

  const renomearBloco = async (antigo: string, novo: string) => {
    const n = novo.trim();
    if (!n || n === antigo) return;
    try {
      await renameSuggestedBlock(s.id, antigo, n);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao renomear a etapa.');
    }
  };

  const excluirBloco = async () => {
    if (!deleteBlockTarget) return;
    try {
      await deleteSuggestedBlock(s.id, deleteBlockTarget);
      setDeleteBlockTarget(null);
      recarregar();
      toast.success('Etapa excluída.');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir a etapa.');
    }
  };

  const patchAcao = async (id: string, patch: Partial<{ category_key: string; what_to_do: string; days_to_delivery: number | null; editable: boolean }>) => {
    try { await updateSuggestedEventAction(id, patch); recarregar(); }
    catch (e) { toast.error((e as Error).message || 'Erro ao salvar.'); }
  };

  const importarPacote = async () => {
    setImportando(true);
    try {
      const n = await importCategoryPackToSuggestion({ ...s, event_category: cat || null, event_subcategory: sub || null });
      if (n === 0) toast.error('Nada para importar — escolha categoria e subcategoria com pacote.');
      else toast.success(`${n} ações copiadas do pacote da categoria — personalize à vontade.`);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao importar.');
    } finally {
      setImportando(false);
    }
  };

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Voltar aos eventos sugeridos
      </button>

      {/* Dados do evento — no estilo do cabeçalho da página de evento */}
      <section
        className="glass-strong rounded-2xl p-4"
        style={{ borderLeft: categorias[cat]?.color ? `4px solid ${categorias[cat].color}` : undefined }}
      >
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <input
              type="date" value={data} onChange={(e) => setData(e.target.value)}
              className="cursor-pointer rounded bg-transparent px-1 py-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground focus:bg-primary/5 focus:outline-none"
            />
            <input
              value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do evento" maxLength={120}
              className="block w-full rounded bg-transparent px-1 py-0.5 text-xl font-bold text-foreground focus:bg-primary/5 focus:outline-none"
            />
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <select
                value={cat} onChange={(e) => { setCat(e.target.value); setSub(''); }}
                className="cursor-pointer rounded-full border-0 px-2.5 py-1 text-xs font-bold"
                style={{ backgroundColor: categorias[cat]?.color ? categorias[cat].color + '30' : 'hsl(var(--muted))', color: 'hsl(var(--foreground))' }}
              >
                <option value="">Sem categoria</option>
                {Object.keys(categorias).map((k) => <option key={k} value={k}>{categorias[k].label}</option>)}
              </select>
              {cat && (
                <select
                  value={sub} onChange={(e) => setSub(e.target.value)}
                  className="cursor-pointer rounded-full border-0 px-2.5 py-1 text-xs font-bold"
                  style={{ backgroundColor: (categorias[cat]?.color ?? '#888') + '20', color: 'hsl(var(--foreground))' }}
                >
                  <option value="">Subcategoria...</option>
                  {(categorias[cat]?.subcategories ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              )}
            </div>
          </div>
          <select
            value={potencial} onChange={(e) => setPotencial(e.target.value)}
            className={`cursor-pointer rounded-full border-0 px-3 py-1 text-sm font-bold ${potencial === 'Alto' ? 'potencial-alto' : potencial === 'Médio' ? 'potencial-medio' : 'potencial-baixo'}`}
          >
            <option value="Alto">Potencial: Alto</option>
            <option value="Médio">Potencial: Médio</option>
            <option value="Baixo">Potencial: Baixo</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Orientação para a campanha de vendas</label>
          <textarea
            value={orientacao} onChange={(e) => setOrientacao(e.target.value)} rows={2} maxLength={500}
            placeholder="Adicionar orientação..."
            className="glass-input w-full resize-none rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button onClick={salvarDados} disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar dados'}</Button>
          <p className="text-xs text-muted-foreground">Alterações valem para novas publicações e usuários novos — calendários que já receberam o evento não mudam.</p>
        </div>
      </section>

      {/* Ações padrão DESTE evento — blocos por etapa, como na página do evento */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-foreground">Ações padrão deste evento</h2>
          <div className="flex items-center gap-2">
            {acoes.length === 0 && (
              <Button variant="outline" onClick={importarPacote} disabled={importando}>
                <Download className="h-4 w-4" /> {importando ? 'Importando...' : 'Importar pacote da categoria'}
              </Button>
            )}
            <Button onClick={() => setNovaEtapaOpen(true)}>
              <Plus className="h-4 w-4" /> Nova etapa
            </Button>
          </div>
        </div>

        {acoes.length === 0 && (
          cat && sub ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              Montando a sequência a partir do pacote da categoria... Se nada aparecer, a categoria
              ainda não tem pacote — crie as etapas aqui ou monte o pacote na aba "Ações padrão".
            </p>
          ) : (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              Escolha a <strong>categoria e a subcategoria</strong> acima para trazer o pacote pronto,
              ou crie as etapas manualmente com o botão "Nova etapa".
            </p>
          )
        )}

        {Object.entries(blocos).map(([bloco, itens]) => (
          <div key={bloco} className="glass overflow-hidden rounded-2xl">
            {/* Cabeçalho do bloco (etapa) */}
            <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2.5">
              <input
                defaultValue={bloco} maxLength={80} list="etapas-catalogo"
                onBlur={(e) => renomearBloco(bloco, e.target.value)}
                title="Renomear etapa"
                className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
              />
              <div className="flex shrink-0 items-center gap-2">
                <button
                  onClick={() => addAcaoNoBloco(bloco)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
                >
                  <Plus className="h-3.5 w-3.5" /> Adicionar ação
                </button>
                <button
                  onClick={() => setDeleteBlockTarget(bloco)}
                  title="Excluir etapa inteira"
                  className="p-1 text-destructive/60 transition-colors hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Ações do bloco */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2">O que fazer</th>
                    <th className="w-28 px-4 py-2 text-center">Dias p/ entrega</th>
                    <th className="w-44 px-4 py-2">Usuário pode editar?</th>
                    <th className="w-14 px-4 py-2 text-right"></th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((a) => (
                    <tr key={a.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                      <td className="px-4 py-1.5">
                        <input defaultValue={a.what_to_do} maxLength={200} placeholder="Insira a ação…"
                          onBlur={(e) => { if (e.target.value !== a.what_to_do) patchAcao(a.id, { what_to_do: e.target.value.trim() }); }}
                          className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground transition-colors placeholder:text-muted-foreground/40 hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                      </td>
                      <td className="px-4 py-1.5 text-center">
                        <input type="number" defaultValue={a.days_to_delivery ?? ''}
                          onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== a.days_to_delivery) patchAcao(a.id, { days_to_delivery: v }); }}
                          className="w-16 rounded-md border border-transparent bg-transparent px-1 py-1 text-center text-sm text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                      </td>
                      <td className="px-4 py-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-2">
                          <Switch checked={a.editable} onCheckedChange={(v) => patchAcao(a.id, { editable: v })} className="data-[state=checked]:bg-success scale-90" />
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${a.editable ? 'text-success' : 'text-muted-foreground'}`}>
                            {a.editable ? <><LockOpen className="h-3.5 w-3.5" /> Editável</> : <><Lock className="h-3.5 w-3.5" /> Travada</>}
                          </span>
                        </label>
                      </td>
                      <td className="px-4 py-1.5 text-right">
                        <button onClick={async () => { await deleteSuggestedEventAction(a.id); recarregar(); }} title="Excluir ação"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        {acoes.length > 0 && (
          <p className="text-xs text-muted-foreground">
            A sequência vale para as <strong>próximas</strong> publicações deste evento e para usuários novos.
          </p>
        )}
      </section>

      <datalist id="etapas-catalogo">
        {DEFAULT_PROGRAMACOES.map((p) => <option key={p} value={p} />)}
      </datalist>

      <InputDialog
        open={novaEtapaOpen}
        onOpenChange={setNovaEtapaOpen}
        title="Nome da nova etapa"
        defaultValue=""
        placeholder="Ex.: Produção de fotos"
        onConfirm={(nome) => { setNovaEtapaOpen(false); criarEtapa(nome); }}
      />
      <ConfirmDialog
        open={!!deleteBlockTarget}
        onOpenChange={(o) => !o && setDeleteBlockTarget(null)}
        title="Excluir etapa inteira?"
        description={`Todas as ações da etapa "${deleteBlockTarget}" saem do padrão deste evento.`}
        onConfirm={excluirBloco}
        confirmLabel="Excluir"
      />
    </div>
  );
}
