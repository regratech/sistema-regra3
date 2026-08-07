import { useState, useEffect, useMemo, useRef } from 'react';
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
  getActionCatalog, getTemplateCounts, renameTemplateBlock, deleteTemplateBlock,
  updateTemplateOrder, updateSuggestedActionOrder,
  DbActionTemplate, DbSuggestedEvent, DbSuggestedEventAction,
} from '@/lib/supabase-store';
import ComboboxBusca from '@/components/ComboboxBusca';
import BarraFixa from '@/components/BarraFixa';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DEFAULT_PROGRAMACOES, type EventCategoryDef } from '@/lib/types';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import { toast } from 'sonner';
import { CalendarPlus, Layers, Plus, Trash2, Lock, LockOpen, Eye, EyeOff, Pencil, Copy, ArrowLeft, Download, ChevronRight, ChevronUp, ChevronDown, ArrowUp, ArrowDown, ArrowUpDown, Search, X } from 'lucide-react';

type Aba = 'sugeridos' | 'pacotes';

// ── Ordenação da lista de eventos sugeridos ──
type CampoOrdem = 'name' | 'event_date' | 'event_category' | 'sales_potential' | 'visible';
// Alto primeiro na ordem crescente — é o que o admin quer ver no topo.
const POTENCIAL_RANK: Record<string, number> = { Alto: 0, 'Médio': 1, Baixo: 2 };
// Etapas oferecidas nos dropdowns: primeiro as do método (na ordem canônica),
// depois as que o admin criou por conta própria, em ordem alfabética.
function montarEtapas(doBanco: string[] | undefined): string[] {
  const extras = (doBanco ?? [])
    .filter((e) => !DEFAULT_PROGRAMACOES.includes(e))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return [...DEFAULT_PROGRAMACOES, ...extras];
}

// O que o PRÓXIMO clique faz, para o tooltip da coluna.
const DICA_ORDEM: Record<CampoOrdem, [string, string]> = {
  name: ['A → Z', 'Z → A'],
  event_date: ['Mais antiga primeiro', 'Mais recente primeiro'],
  event_category: ['A → Z', 'Z → A'],
  sales_potential: ['Alto primeiro', 'Baixo primeiro'],
  visible: ['Visíveis primeiro', 'Ocultos primeiro'],
};

// Renumera tudo ao mover um bloco (etapa) para cima/baixo: os blocos trocam de
// lugar e as ações mantêm a ordem interna. Devolve só as linhas cujo
// sort_order muda (e o mapa completo, para atualizar a tela na hora), ou null
// se o movimento não é possível.
function moverBlocoCalc<T extends { id: string; category_key: string; sort_order: number }>(
  itens: T[], bloco: string, dir: -1 | 1,
): { updates: Array<{ id: string; sort_order: number }>; nova: Map<string, number> } | null {
  const ordenados = [...itens].sort((a, b) => a.sort_order - b.sort_order);
  const nomes: string[] = [];
  ordenados.forEach((t) => { if (!nomes.includes(t.category_key)) nomes.push(t.category_key); });
  const i = nomes.indexOf(bloco), j = i + dir;
  if (i < 0 || j < 0 || j >= nomes.length) return null;
  [nomes[i], nomes[j]] = [nomes[j], nomes[i]];
  const nova = new Map<string, number>();
  let n = 1;
  for (const nome of nomes) for (const t of ordenados) if (t.category_key === nome) nova.set(t.id, n++);
  const updates = ordenados
    .filter((t) => nova.get(t.id) !== t.sort_order)
    .map((t) => ({ id: t.id, sort_order: nova.get(t.id)! }));
  return updates.length ? { updates, nova } : null;
}

// Busca tolerante: ignora acento e caixa.
const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

/** Cabeçalho de coluna que ordena a tabela. */
function ThOrd<C extends string>({ campo, label, cls = '', ordem, onOrdenar, dicas }: {
  campo: C;
  label: string;
  cls?: string;
  ordem: { campo: C; asc: boolean };
  onOrdenar: (campo: C) => void;
  dicas: Record<C, [string, string]>;
}) {
  const ativo = ordem.campo === campo;
  const Icon = !ativo ? ArrowUpDown : ordem.asc ? ArrowUp : ArrowDown;
  return (
    <th className={`px-4 py-2.5 ${cls}`}>
      <button
        onClick={() => onOrdenar(campo)}
        title={`Ordenar: ${dicas[campo][ativo && ordem.asc ? 1 : 0]}`}
        // uppercase/tracking explícitos: <button> não herda text-transform do <tr>
        className={`inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:text-foreground ${ativo ? 'text-foreground' : ''}`}
      >
        {label}
        <Icon className={`h-3 w-3 shrink-0 ${ativo ? 'text-primary' : 'opacity-40'}`} />
      </button>
    </th>
  );
}

/** Campo de busca com ícone e botão de limpar. */
function CampoBusca({ value, onChange, placeholder, className = '' }: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="glass-input w-full rounded-lg py-2 pl-9 pr-8 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      {value && (
        <button
          onClick={() => onChange('')} title="Limpar busca"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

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
  const [ordem, setOrdem] = useState<{ campo: CampoOrdem; asc: boolean }>({ campo: 'event_date', asc: true });
  const [buscaSugeridos, setBuscaSugeridos] = useState('');

  // Clicar na mesma coluna inverte; em outra, começa pela ordem crescente.
  const ordenarPor = (campo: CampoOrdem) =>
    setOrdem((o) => (o.campo === campo ? { campo, asc: !o.asc } : { campo, asc: true }));

  const sugeridosVisiveis = useMemo(() => {
    const chave = (s: DbSuggestedEvent): string | number => {
      switch (ordem.campo) {
        case 'name': return s.name.toLocaleLowerCase('pt-BR');
        case 'event_date': return s.event_date;
        // Sem categoria vai para o fim, independente da direção não fazer sentido lá.
        case 'event_category': return s.event_category
          ? `${categorias[s.event_category]?.shortLabel ?? s.event_category} ${s.event_subcategory ?? ''}`.toLocaleLowerCase('pt-BR')
          : '￿';
        case 'sales_potential': return POTENCIAL_RANK[s.sales_potential] ?? 9;
        case 'visible': return s.visible ? 0 : 1;
      }
    };
    const cmp = (a: DbSuggestedEvent, b: DbSuggestedEvent) => {
      const ka = chave(a), kb = chave(b);
      const r = typeof ka === 'number' && typeof kb === 'number'
        ? ka - kb
        : String(ka).localeCompare(String(kb), 'pt-BR');
      // Empate: data e depois nome, para a lista não "dançar" a cada render.
      return r !== 0 ? r : a.event_date.localeCompare(b.event_date) || a.name.localeCompare(b.name, 'pt-BR');
    };
    // A busca cobre o que está visível na linha: nome, categoria e subcategoria.
    const termo = normalizar(buscaSugeridos.trim());
    const filtrados = termo === '' ? sugeridos : sugeridos.filter((s) => normalizar(
      [s.name, s.event_category ? categorias[s.event_category]?.shortLabel ?? s.event_category : '', s.event_subcategory ?? ''].join(' '),
    ).includes(termo));
    return [...filtrados].sort((a, b) => (ordem.asc ? cmp(a, b) : -cmp(a, b)));
  }, [sugeridos, ordem, categorias, buscaSugeridos]);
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
      setBuscaSugeridos(''); // o novo evento não pode nascer escondido pela busca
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
  const recarregarTemplates = () => {
    qc.invalidateQueries({ queryKey: ['templates', catSel, subSel] });
    qc.invalidateQueries({ queryKey: ['template-counts'] });
  };

  // Abre a aba "Ações padrão" já posicionada na categoria/subcategoria — é o
  // caminho da aba Categorias para montar o pacote que o usuário recebe.
  const abrirPacote = (catKey: string, subName: string) => {
    setPacoteCat(catKey);
    setPacoteSub(subName);
    setBuscaTpl('');
    setAba('pacotes');
  };

  // Catálogo que alimenta os dropdowns de etapa/ação.
  const { data: catalogo } = useQuery({ queryKey: ['action-catalog'], enabled: isAdmin, queryFn: getActionCatalog });
  const etapasOpcoes = useMemo(() => montarEtapas(catalogo?.etapas), [catalogo]);

  const [deleteTplTarget, setDeleteTplTarget] = useState<DbActionTemplate | null>(null);
  const [deleteTplBlockTarget, setDeleteTplBlockTarget] = useState<string | null>(null);
  const [buscaTpl, setBuscaTpl] = useState('');

  // Diálogo de adicionar ação/etapa ao pacote. etapaFixa preenchida = veio do
  // "Adicionar ação" de um bloco; null = "Nova etapa" (escolhe no diálogo).
  const [tplDlgOpen, setTplDlgOpen] = useState(false);
  const [tplDlgEtapaFixa, setTplDlgEtapaFixa] = useState<string | null>(null);
  const [tplDlgEtapa, setTplDlgEtapa] = useState('');
  const [tplDlgAcao, setTplDlgAcao] = useState('');
  const [tplDlgDias, setTplDlgDias] = useState('30');
  const abrirDlgTpl = (bloco: string | null) => {
    setTplDlgEtapaFixa(bloco);
    setTplDlgEtapa(bloco ?? '');
    setTplDlgAcao('');
    setTplDlgDias('30');
    setTplDlgOpen(true);
  };

  const templatesVisiveis = useMemo(() => {
    const termo = normalizar(buscaTpl.trim());
    const filtrados = termo === '' ? templates
      : templates.filter((t) => normalizar(`${t.category_key} ${t.what_to_do}`).includes(termo));
    return [...filtrados].sort((a, b) => a.sort_order - b.sort_order);
  }, [templates, buscaTpl]);

  // Blocos por etapa, na ordem do pacote — o mesmo formato que o usuário vê
  // dentro do evento.
  const blocosTpl = useMemo(() => {
    const b: Record<string, DbActionTemplate[]> = {};
    templatesVisiveis.forEach((t) => { (b[t.category_key] ||= []).push(t); });
    return b;
  }, [templatesVisiveis]);

  // "Nova etapa": catálogo menos as etapas que este pacote já tem.
  const etapasNovaOpcoes = useMemo(() => {
    const jaTem = new Set(templates.map((t) => t.category_key));
    return montarEtapas(catalogo?.etapas).filter((e) => !jaTem.has(e));
  }, [catalogo, templates]);

  // Ações oferecidas no diálogo: as já usadas na etapa alvo, menos as que o
  // bloco já tem (para não duplicar).
  const acoesTplOpcoes = useMemo(() => {
    const etapa = tplDlgEtapa.trim();
    if (!etapa) return [];
    const jaNoBloco = new Set(templates.filter((t) => t.category_key === etapa).map((t) => t.what_to_do.trim()));
    return (catalogo?.acoesPorEtapa[etapa] ?? []).filter((a) => !jaNoBloco.has(a));
  }, [catalogo, tplDlgEtapa, templates]);

  const handleAddTemplate = async () => {
    const etapa = tplDlgEtapa.trim(), texto = tplDlgAcao.trim();
    if (!etapa || !texto) return;
    setTplDlgOpen(false);
    try {
      await addTemplate({
        event_category: catSel, event_subcategory: subSel,
        category_key: etapa, what_to_do: texto,
        days_to_delivery: tplDlgDias.trim() === '' ? null : Number(tplDlgDias),
        sort_order: templates.length + 1, editable: true,
      });
      // Limpa a busca: senão a ação recém-criada nasce filtrada para fora e dá
      // a impressão de que o botão não fez nada.
      setBuscaTpl('');
      toast.success(`Ação adicionada em "${etapa}" — vale para os PRÓXIMOS eventos desta categoria.`);
      recarregarTemplates();
      // a etapa/ação nova passa a aparecer nos dropdowns
      qc.invalidateQueries({ queryKey: ['action-catalog'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao adicionar.');
    }
  };

  const renomearBlocoTpl = async (antigo: string, novo: string) => {
    const n = novo.trim();
    if (!n || n === antigo) return;
    try {
      await renameTemplateBlock(catSel, subSel, antigo, n);
      recarregarTemplates();
      qc.invalidateQueries({ queryKey: ['action-catalog'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao renomear a etapa.');
    }
  };

  const excluirBlocoTpl = async () => {
    if (!deleteTplBlockTarget) return;
    try {
      await deleteTemplateBlock(catSel, subSel, deleteTplBlockTarget);
      setDeleteTplBlockTarget(null);
      recarregarTemplates();
      toast.success('Etapa excluída do pacote.');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir a etapa.');
    }
  };

  // Ordem real dos blocos (do pacote inteiro, ignorando a busca) — decide
  // quais setas de mover ficam ativas.
  const ordemBlocosTpl = useMemo(() => {
    const nomes: string[] = [];
    [...templates].sort((a, b) => a.sort_order - b.sort_order)
      .forEach((t) => { if (!nomes.includes(t.category_key)) nomes.push(t.category_key); });
    return nomes;
  }, [templates]);

  const moverBlocoTpl = async (bloco: string, dir: -1 | 1) => {
    const calc = moverBlocoCalc(templates, bloco, dir);
    if (!calc) return;
    // Otimista: a tela reordena na hora; se falhar, recarrega do banco.
    qc.setQueryData<DbActionTemplate[]>(['templates', catSel, subSel], (old) =>
      old ? [...old.map((t) => ({ ...t, sort_order: calc.nova.get(t.id) ?? t.sort_order }))].sort((a, b) => a.sort_order - b.sort_order) : old);
    try {
      await updateTemplateOrder(calc.updates);
      recarregarTemplates();
    } catch (e) {
      recarregarTemplates();
      toast.error((e as Error).message || 'Erro ao mover a etapa.');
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
  const [deleteCatTarget, setDeleteCatTarget] = useState<string | null>(null);

  const { data: catsDb } = useQuery({ queryKey: ['event-categories-admin'], enabled: isAdmin, queryFn: getEventCategoriesDb });
  const { data: tplCounts } = useQuery({ queryKey: ['template-counts'], enabled: isAdmin, queryFn: getTemplateCounts });
  // Devolve a promessa: quem cria uma subcategoria e já vai abrir o pacote dela
  // precisa esperar a lista chegar, senão cai na subcategoria errada.
  const recarregarCategorias = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['event-categories-admin'] }),
      qc.invalidateQueries({ queryKey: ['event-categories'] }),
    ]);

  const slugify = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

  // ── Criar categoria/subcategoria de dentro de "Ações padrão" ──────────────
  // Uma subcategoria não existe solta: ou entra numa categoria que já existe,
  // ou a categoria é criada junto, no mesmo passo. Terminado, cai direto no
  // pacote da subcategoria nova — que é onde o trabalho de verdade acontece.
  const [deleteSubTarget, setDeleteSubTarget] = useState<{ cat: string; sub: string } | null>(null);
  const [dlgNovaCat, setDlgNovaCat] = useState(false);
  const [modoCat, setModoCat] = useState<'existente' | 'nova'>('existente');
  const [catEscolhida, setCatEscolhida] = useState('');
  const [subNovaNome, setSubNovaNome] = useState('');
  const [criandoCat, setCriandoCat] = useState(false);

  const abrirDlgNovaCat = () => {
    setModoCat(catKeys.length ? 'existente' : 'nova');
    setCatEscolhida(catSel || catKeys[0] || '');
    setNovaCatLabel(''); setNovaCatShort(''); setNovaCatCor('#C8912E');
    setSubNovaNome('');
    setDlgNovaCat(true);
  };

  const criarCategoriaESub = async () => {
    const sub = subNovaNome.trim();
    if (!sub) { toast.error('Informe o nome da subcategoria.'); return; }

    let catKey = catEscolhida;
    setCriandoCat(true);
    try {
      if (modoCat === 'nova') {
        const label = novaCatLabel.trim();
        if (!label) { toast.error('Informe o nome da categoria.'); return; }
        catKey = slugify(novaCatShort.trim() || label);
        if (!catKey) { toast.error('Nome de categoria inválido.'); return; }
        await upsertEventCategory({
          key: catKey, label,
          short_label: novaCatShort.trim() || label,
          color: novaCatCor, sort_order: (catsDb?.cats.length ?? 0) + 1,
        });
      }
      if (!catKey) { toast.error('Escolha a categoria.'); return; }

      const qtd = catsDb?.subs.filter((s) => s.category_key === catKey).length ?? 0;
      await addEventSubcategory(catKey, sub, qtd + 1);

      await recarregarCategorias();
      setDlgNovaCat(false);
      abrirPacote(catKey, sub);
      toast.success('Pronto — agora monte as ações desta subcategoria.');
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível criar (já existe?).');
    } finally {
      setCriandoCat(false);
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
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6 animate-fade-in">
      <BarraFixa>
        <h1 className="mb-3 text-2xl font-bold text-foreground md:text-3xl lg:hidden">Editar ações de vendas</h1>

        <div className="flex flex-wrap gap-2">
          {/* A aba "Categorias" saiu: criar e excluir categoria/subcategoria
              agora acontece dentro de "Ações padrão", que é onde o admin já
              está quando precisa delas. */}
          {abaBtn('sugeridos', CalendarPlus, 'Eventos sugeridos')}
          {abaBtn('pacotes', Layers, 'Ações padrão')}
        </div>
      </BarraFixa>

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
          <section className="glass-strong rounded-2xl p-4">
            <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 className="text-base font-semibold text-foreground">Novo evento sugerido</h2>
              <p className="text-xs text-muted-foreground">
                Aparece no calendário de todos os usuários, desligado — cada um decide se fará a campanha.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* min-w-0 deixa os dois campos de texto encolherem para tudo caber numa linha */}
              <input className={`${inputCls} w-[150px] min-w-0 flex-1`} placeholder="Nome (ex.: Natal)" value={novoNome} onChange={(e) => setNovoNome(e.target.value)} maxLength={120} />
              <input className={`${inputCls} w-[132px] shrink-0`} type="date" value={novaData} onChange={(e) => setNovaData(e.target.value)} />
              <select className={`${inputCls} w-[132px] shrink-0`} value={novoPotencial} onChange={(e) => setNovoPotencial(e.target.value)} title="Potencial de vendas">
                <option value="Alto">Potencial: Alto</option>
                <option value="Médio">Potencial: Médio</option>
                <option value="Baixo">Potencial: Baixo</option>
              </select>
              <select className={`${inputCls} w-[140px] shrink-0`} value={novaCat} onChange={(e) => { setNovaCat(e.target.value); setNovaSub(''); }}>
                <option value="">Categoria...</option>
                {catKeys.map((k) => <option key={k} value={k}>{categorias[k].label}</option>)}
              </select>
              <select className={`${inputCls} w-[140px] shrink-0`} value={novaSub} onChange={(e) => setNovaSub(e.target.value)} disabled={!novaCat}>
                <option value="">Subcategoria...</option>
                {(categorias[novaCat]?.subcategories ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <input className={`${inputCls} w-[150px] min-w-0 flex-1`} placeholder="Orientação (opcional)" title="Orientação para a campanha de vendas" value={novaOrientacao} onChange={(e) => setNovaOrientacao(e.target.value)} maxLength={500} />
              <label
                className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm font-medium text-foreground"
                title="Publicar imediatamente para todos os usuários"
              >
                <Switch checked={publicarJa} onCheckedChange={setPublicarJa} className="data-[state=checked]:bg-success" />
                Publicar
              </label>
              <Button onClick={handleCriarSugestao} disabled={salvandoSugestao} className="shrink-0">
                <Plus className="h-4 w-4" /> {salvandoSugestao ? 'Criando...' : 'Criar'}
              </Button>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-3">
            <CampoBusca
              value={buscaSugeridos} onChange={setBuscaSugeridos}
              placeholder="Buscar por evento, categoria ou subcategoria..."
              className="w-full sm:max-w-sm"
            />
            {buscaSugeridos.trim() !== '' && (
              <span className="text-xs text-muted-foreground">
                {sugeridosVisiveis.length} de {sugeridos.length} {sugeridos.length === 1 ? 'evento' : 'eventos'}
              </span>
            )}
          </div>

          <section className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {(['name', 'event_date', 'event_category', 'sales_potential', 'visible'] as const).map((campo, i) => (
                    <ThOrd
                      key={campo} campo={campo}
                      label={['Evento', 'Data', 'Categoria', 'Potencial', 'Visível p/ usuários'][i]}
                      ordem={ordem} onOrdenar={ordenarPor} dicas={DICA_ORDEM}
                    />
                  ))}
                  {/* font-semibold explícito: o <th> puro herda o bold do navegador */}
                  <th className="w-32 px-4 py-2.5 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody>
                {sugeridosVisiveis.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    {buscaSugeridos.trim() ? 'Nenhum evento encontrado para essa busca.' : 'Nenhum evento sugerido ainda.'}
                  </td></tr>
                ) : sugeridosVisiveis.map((s) => (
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

            <Button variant="outline" onClick={abrirDlgNovaCat} className="shrink-0">
              <Plus className="h-4 w-4" /> Nova categoria / subcategoria
            </Button>

            {/* Excluir o que está selecionado: a lista de categorias saiu daqui,
                então a exclusão passa a acontecer no que está em foco. */}
            {subSel && (
              <button
                onClick={() => setDeleteSubTarget({ cat: catSel, sub: subSel })}
                title={`Excluir a subcategoria "${subSel}"`}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            {catSel && (
              <button
                onClick={() => setDeleteCatTarget(catSel)}
                title={`Excluir a categoria "${categorias[catSel]?.label ?? catSel}" e todas as suas subcategorias`}
                className="shrink-0 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                Excluir categoria
              </button>
            )}

            <p className="w-full text-xs text-muted-foreground">
              Este pacote é montado automaticamente quando alguém cria um evento desta categoria/subcategoria.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <CampoBusca
              value={buscaTpl} onChange={setBuscaTpl}
              placeholder="Buscar por etapa ou ação..."
              className="w-full sm:max-w-sm"
            />
            {buscaTpl.trim() !== '' && (
              <span className="text-xs text-muted-foreground">
                {templatesVisiveis.length} de {templates.length} {templates.length === 1 ? 'ação' : 'ações'}
              </span>
            )}
            <Button onClick={() => abrirDlgTpl(null)} className="ml-auto shrink-0">
              <Plus className="h-4 w-4" /> Nova etapa
            </Button>
          </div>

          {templatesVisiveis.length === 0 && (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              {buscaTpl.trim()
                ? 'Nenhuma ação encontrada para essa busca.'
                : 'Este pacote está vazio — crie a primeira etapa com o botão "Nova etapa". É esta sequência que o usuário recebe pré-montada ao criar um evento desta categoria/subcategoria.'}
            </p>
          )}

          {/* Blocos por etapa — o mesmo formato que o usuário vê no evento */}
          {Object.entries(blocosTpl).map(([bloco, itens]) => (
            <div key={bloco} className="glass overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2.5">
                <input
                  defaultValue={bloco} maxLength={80} list="etapas-catalogo"
                  onBlur={(e) => renomearBlocoTpl(bloco, e.target.value)}
                  title="Renomear etapa"
                  className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
                />
                <div className="flex shrink-0 items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() => moverBlocoTpl(bloco, -1)}
                      disabled={ordemBlocosTpl.indexOf(bloco) <= 0}
                      title="Mover etapa para cima"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => moverBlocoTpl(bloco, 1)}
                      disabled={ordemBlocosTpl.indexOf(bloco) === ordemBlocosTpl.length - 1}
                      title="Mover etapa para baixo"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    onClick={() => abrirDlgTpl(bloco)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
                  >
                    <Plus className="h-3.5 w-3.5" /> Adicionar ação
                  </button>
                  <button
                    onClick={() => setDeleteTplBlockTarget(bloco)}
                    title="Excluir etapa inteira"
                    className="p-1 text-destructive/60 transition-colors hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2 font-semibold">O que fazer</th>
                      <th className="w-28 px-4 py-2 text-center font-semibold">Dias p/ entrega</th>
                      <th className="w-44 px-4 py-2 font-semibold">Usuário pode editar?</th>
                      <th className="w-14 px-4 py-2 text-right"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((t) => (
                      <tr key={t.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                        <td className="px-4 py-1.5">
                          <input defaultValue={t.what_to_do} maxLength={200}
                            onBlur={(e) => { if (e.target.value.trim() && e.target.value !== t.what_to_do) patchTemplate(t.id, { what_to_do: e.target.value.trim() }); }}
                            className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                        </td>
                        <td className="px-4 py-1.5 text-center">
                          <input type="number" defaultValue={t.days_to_delivery ?? ''}
                            onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== t.days_to_delivery) patchTemplate(t.id, { days_to_delivery: v }); }}
                            className="w-16 rounded-md border border-transparent bg-transparent px-1 py-1 text-center text-sm text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                        </td>
                        <td className="px-4 py-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-2">
                            <Switch checked={t.editable} onCheckedChange={(v) => patchTemplate(t.id, { editable: v })} className="data-[state=checked]:bg-success scale-90" />
                            <span className={`inline-flex items-center gap-1 text-xs font-medium ${t.editable ? 'text-success' : 'text-muted-foreground'}`}>
                              {t.editable ? <><LockOpen className="h-3.5 w-3.5" /> Editável</> : <><Lock className="h-3.5 w-3.5" /> Travada</>}
                            </span>
                          </label>
                        </td>
                        <td className="px-4 py-1.5 text-right">
                          <button onClick={() => setDeleteTplTarget(t)} title="Excluir ação padrão"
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

          {/* sugestões ao renomear a etapa no cabeçalho do bloco */}
          <datalist id="etapas-catalogo">
            {etapasOpcoes.map((p) => <option key={p} value={p} />)}
          </datalist>

          <p className="text-xs text-muted-foreground">
            Mudanças no pacote valem para os <strong>próximos</strong> eventos criados — eventos existentes não são alterados.
          </p>
        </div>
      )}

      {/* ══ CATEGORIAS ══ */}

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
        open={!!deleteTplBlockTarget}
        onOpenChange={(o) => !o && setDeleteTplBlockTarget(null)}
        title="Excluir etapa inteira do pacote?"
        description={`Todas as ações da etapa "${deleteTplBlockTarget}" saem do pacote. Eventos já criados não são afetados.`}
        onConfirm={excluirBlocoTpl}
        confirmLabel="Excluir"
      />

      {/* Adicionar ação ao pacote (etapa fixa) ou criar etapa nova (escolhe no diálogo) */}
      <Dialog open={tplDlgOpen} onOpenChange={(o) => { if (!o) setTplDlgOpen(false); }}>
        <DialogContent className="glass-strong sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{tplDlgEtapaFixa ? `Adicionar ação em “${tplDlgEtapaFixa}”` : 'Nova etapa'}</DialogTitle>
          </DialogHeader>
          {!tplDlgEtapaFixa && (
            <>
              <p className="text-sm text-muted-foreground">
                Escolha uma etapa já usada (ou digite uma nova) e a primeira ação dela.
              </p>
              <ComboboxBusca
                value={tplDlgEtapa} onChange={setTplDlgEtapa} options={etapasNovaOpcoes} maxLength={80}
                placeholder="Escolher etapa..." searchPlaceholder="Buscar ou digitar a etapa..."
                emptyLabel="Digite o nome da etapa para criar."
              />
            </>
          )}
          {tplDlgEtapaFixa && (
            <p className="text-sm text-muted-foreground">
              Escolha uma ação já usada nessa etapa ou digite uma nova.
            </p>
          )}
          <ComboboxBusca
            value={tplDlgAcao} onChange={setTplDlgAcao} options={acoesTplOpcoes} maxLength={200}
            placeholder="Escolher ou descrever a ação..." searchPlaceholder="Buscar ou digitar a ação..."
            emptyLabel="Digite a ação para criar."
          />
          <div className="w-36">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Dias p/ entrega</label>
            <Input type="number" value={tplDlgDias} onChange={(e) => setTplDlgDias(e.target.value)} placeholder="30" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setTplDlgOpen(false)}>Cancelar</Button>
            <Button disabled={!tplDlgEtapa.trim() || !tplDlgAcao.trim()} onClick={handleAddTemplate}>
              <Plus className="h-4 w-4" /> Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!deleteCatTarget}
        onOpenChange={(o) => !o && setDeleteCatTarget(null)}
        title="Excluir categoria?"
        description="As subcategorias dela também somem. Eventos existentes mantêm a etiqueta antiga, mas ela some dos formulários. Os pacotes de ações desta categoria deixam de ser aplicados."
        onConfirm={handleDeleteCategoria}
        confirmLabel="Excluir"
      />

      <ConfirmDialog
        open={!!deleteSubTarget}
        onOpenChange={(o) => !o && setDeleteSubTarget(null)}
        title="Excluir subcategoria?"
        description={
          `"${deleteSubTarget?.sub ?? ''}" sai dos formulários e o pacote de ações dela deixa de ser aplicado. ` +
          'Eventos já criados mantêm a etiqueta antiga.'
        }
        confirmLabel="Excluir"
        onConfirm={async () => {
          const alvo = deleteSubTarget;
          setDeleteSubTarget(null);
          if (!alvo) return;
          const linha = catsDb?.subs.find((s) => s.category_key === alvo.cat && s.name === alvo.sub);
          if (!linha) return;
          try {
            await deleteEventSubcategory(linha.id);
            setPacoteSub('');
            await recarregarCategorias();
            toast.success('Subcategoria excluída.');
          } catch (e) {
            toast.error((e as Error).message || 'Não foi possível excluir.');
          }
        }}
      />

      {/* Criar categoria e/ou subcategoria sem sair da aba. A subcategoria é
          obrigatória: é ela que identifica o pacote de ações — categoria
          sozinha não tem o que gerenciar. */}
      <Dialog open={dlgNovaCat} onOpenChange={setDlgNovaCat}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nova categoria / subcategoria</DialogTitle></DialogHeader>

          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Categoria</label>
              <div className="mb-2 flex gap-2">
                {([
                  ['existente', 'Usar existente'],
                  ['nova', 'Criar nova'],
                ] as const).map(([v, rotulo]) => (
                  <button
                    key={v}
                    type="button"
                    disabled={v === 'existente' && catKeys.length === 0}
                    onClick={() => setModoCat(v)}
                    className={`rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-40 ${
                      modoCat === v ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>

              {modoCat === 'existente' ? (
                <select className={inputCls} value={catEscolhida} onChange={(e) => setCatEscolhida(e.target.value)}>
                  {catKeys.map((k) => <option key={k} value={k}>{categorias[k].label}</option>)}
                </select>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={novaCatLabel} onChange={(e) => setNovaCatLabel(e.target.value)}
                    placeholder="Nome completo (ex.: Ações de Parcerias)" maxLength={60} className="flex-1"
                  />
                  <Input
                    value={novaCatShort} onChange={(e) => setNovaCatShort(e.target.value)}
                    placeholder="Nome curto" maxLength={20} className="sm:w-40"
                  />
                  <input
                    type="color" value={novaCatCor} onChange={(e) => setNovaCatCor(e.target.value)}
                    title="Cor da categoria"
                    className="h-10 w-full cursor-pointer rounded-lg border border-border bg-background p-1 sm:w-14"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Subcategoria *</label>
              <Input
                value={subNovaNome} onChange={(e) => setSubNovaNome(e.target.value)}
                placeholder="Ex.: Principais" maxLength={60}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); criarCategoriaESub(); } }}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                É a subcategoria que carrega o pacote de ações. Ao criar, você já cai nela para montar as etapas.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setDlgNovaCat(false)}>Cancelar</Button>
            <Button onClick={criarCategoriaESub} disabled={criandoCat}>
              {criandoCat ? 'Criando…' : 'Criar e montar ações'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
  const [novaEtapa, setNovaEtapa] = useState('');
  const [deleteBlockTarget, setDeleteBlockTarget] = useState<string | null>(null);
  // Bloco (etapa) para o qual o diálogo de nova ação está aberto. O label é
  // guardado à parte para o título não piscar vazio durante o fade de saída.
  const [acaoBloco, setAcaoBloco] = useState<string | null>(null);
  const [acaoBlocoLabel, setAcaoBlocoLabel] = useState('');
  const [novaAcao, setNovaAcao] = useState('');
  const [novaAcaoDias, setNovaAcaoDias] = useState('30');

  const { data: catalogo } = useQuery({ queryKey: ['action-catalog'], queryFn: getActionCatalog });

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

  // Dropdown de nova etapa: esconde as que este evento já tem.
  const etapasOpcoes = useMemo(() => {
    const jaTem = new Set(acoes.map((a) => a.category_key));
    return montarEtapas(catalogo?.etapas).filter((e) => !jaTem.has(e));
  }, [catalogo, acoes]);

  // Dropdown de nova ação: o que já se escreveu nessa etapa, tirando o que
  // este bloco já tem para não duplicar.
  const acoesOpcoes = useMemo(() => {
    if (!acaoBloco) return [];
    const jaNoBloco = new Set(acoes.filter((a) => a.category_key === acaoBloco).map((a) => a.what_to_do.trim()));
    return (catalogo?.acoesPorEtapa[acaoBloco] ?? []).filter((a) => !jaNoBloco.has(a));
  }, [catalogo, acaoBloco, acoes]);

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

  const addAcaoNoBloco = async (bloco: string, texto = '', dias: number | null = 30) => {
    try {
      await addSuggestedEventAction({
        suggested_event_id: s.id, category_key: bloco, what_to_do: texto,
        days_to_delivery: dias, sort_order: acoes.length + 1, editable: true,
      });
      recarregar();
      qc.invalidateQueries({ queryKey: ['action-catalog'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao adicionar.');
    }
  };

  // Confirma o diálogo de nova ação do bloco.
  const criarAcao = async () => {
    if (!acaoBloco || !novaAcao.trim()) return;
    const bloco = acaoBloco, texto = novaAcao.trim();
    const dias = novaAcaoDias.trim() === '' ? null : Number(novaAcaoDias);
    setAcaoBloco(null); setNovaAcao(''); setNovaAcaoDias('30');
    await addAcaoNoBloco(bloco, texto, dias);
    toast.success(`Ação adicionada em "${bloco}".`);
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

  const moverBloco = async (bloco: string, dir: -1 | 1) => {
    const calc = moverBlocoCalc(acoes, bloco, dir);
    if (!calc) return;
    // Otimista: reordena na tela na hora; se falhar, recarrega do banco.
    qc.setQueryData<DbSuggestedEventAction[]>(['sugg-actions', s.id], (old) =>
      old ? [...old.map((a) => ({ ...a, sort_order: calc.nova.get(a.id) ?? a.sort_order }))].sort((a, b) => a.sort_order - b.sort_order) : old);
    try {
      await updateSuggestedActionOrder(calc.updates);
      recarregar();
    } catch (e) {
      recarregar();
      toast.error((e as Error).message || 'Erro ao mover a etapa.');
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
                <div className="flex items-center gap-0.5">
                  <button
                    onClick={() => moverBloco(bloco, -1)}
                    disabled={Object.keys(blocos).indexOf(bloco) <= 0}
                    title="Mover etapa para cima"
                    className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => moverBloco(bloco, 1)}
                    disabled={Object.keys(blocos).indexOf(bloco) === Object.keys(blocos).length - 1}
                    title="Mover etapa para baixo"
                    className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
                <button
                  onClick={() => { setAcaoBloco(bloco); setAcaoBlocoLabel(bloco); setNovaAcao(''); setNovaAcaoDias('30'); }}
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

      {/* sugestões ao renomear a etapa no cabeçalho do bloco */}
      <datalist id="etapas-catalogo">
        {montarEtapas(catalogo?.etapas).map((p) => <option key={p} value={p} />)}
      </datalist>

      <Dialog open={!!acaoBloco} onOpenChange={(o) => { if (!o) { setAcaoBloco(null); setNovaAcao(''); } }}>
        <DialogContent className="glass-strong sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Adicionar ação em “{acaoBlocoLabel}”</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Escolha uma ação já usada nessa etapa ou digite uma nova.
          </p>
          <ComboboxBusca
            value={novaAcao} onChange={setNovaAcao} options={acoesOpcoes} maxLength={200}
            placeholder="Escolher ou descrever a ação..." searchPlaceholder="Buscar ou digitar a ação..."
            emptyLabel="Digite a ação para criar."
          />
          <div className="w-36">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Dias p/ entrega</label>
            <Input type="number" value={novaAcaoDias} onChange={(e) => setNovaAcaoDias(e.target.value)} placeholder="30" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAcaoBloco(null)}>Cancelar</Button>
            <Button disabled={!novaAcao.trim()} onClick={criarAcao}>
              <Plus className="h-4 w-4" /> Adicionar ação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={novaEtapaOpen} onOpenChange={(o) => { setNovaEtapaOpen(o); if (!o) setNovaEtapa(''); }}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nova etapa</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Escolha uma etapa já usada em outros pacotes ou digite o nome de uma nova.
          </p>
          <ComboboxBusca
            value={novaEtapa} onChange={setNovaEtapa} options={etapasOpcoes} maxLength={80}
            placeholder="Escolher etapa..." searchPlaceholder="Buscar ou digitar a etapa..."
            emptyLabel="Digite o nome da etapa para criar."
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNovaEtapaOpen(false)}>Cancelar</Button>
            <Button
              disabled={!novaEtapa.trim()}
              onClick={() => { const n = novaEtapa.trim(); setNovaEtapaOpen(false); setNovaEtapa(''); criarEtapa(n); }}
            >
              <Plus className="h-4 w-4" /> Adicionar etapa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
