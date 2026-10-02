import { useState, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useEventCategories, useEventCategoriesDb } from '@/hooks/use-event-categories';
import { invalidarAcoesDeCampanha } from '@/lib/acoes-sync';
import {
  upsertEventCategory, deleteEventCategory,
  addEventSubcategory, deleteEventSubcategory, renameEventSubcategory,
  getTemplates, addTemplate, updateTemplate, deleteTemplate, propagarTravaDaAcao,
  getSuggestedEventsAdmin, addSuggestedEvent, updateSuggestedEvent, deleteSuggestedEvent,
  publishSuggestedEvent, hideSuggestedEventEverywhere, deleteSuggestedEventEverywhere,
  getSuggestedEventActions, addSuggestedEventAction, updateSuggestedEventAction, deleteSuggestedEventAction,
  importCategoryPackToSuggestion, duplicateSuggestedEvent, renameSuggestedBlock, deleteSuggestedBlock,
  getActionCatalog, renameTemplateBlock, deleteTemplateBlock,
  updateTemplateOrder, updateSuggestedActionOrder,
  DbActionTemplate, DbSuggestedEvent, DbSuggestedEventAction,
} from '@/lib/supabase-store';
import ComboboxBusca from '@/components/ComboboxBusca';
import BarraFixa from '@/components/BarraFixa';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DEFAULT_PROGRAMACOES, type EventCategoryDef } from '@/lib/types';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import Selecao from '@/components/Selecao';
import InputSugestoes from '@/components/InputSugestoes';
import InputDialog from '@/components/InputDialog';
import ColunasPersonalizadasDialog from '@/components/ColunasPersonalizadasDialog';
import {
  colunasDaEtapa, colunaDeUmEvento, colunaObrigatoria, comValor, listarColunas, renomearEtapaNasColunasDoEvento,
  type ColunaPersonalizada, type EventoDaColuna,
} from '@/lib/colunas-store';
import CampoData from '@/components/CampoData';
import CampoPadrao from '@/components/CampoPadrao';
import TextoQueCresce from '@/components/TextoQueCresce';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import { toast } from 'sonner';
import { CalendarPlus, CalendarDays, Layers, Lightbulb, Plus, Tag, TrendingUp, Trash2, Lock, LockOpen, Pencil, Copy, ArrowLeft, Download, ChevronRight, ChevronUp, ChevronDown, ArrowUp, ArrowDown, ArrowUpDown, Search, X, Columns3, Eye, EyeOff } from 'lucide-react';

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

// Largura mínima da tabela de um bloco do pacote, por tamanho de tela. As
// colunas têm largura fixa (celular | sm+): Entrega 52 | 80, Editar 48 | 88,
// Ocultar 52 | 88, excluir 32 | 48, e cada coluna personalizada 128 | 208. O
// "O que fazer" fica com o resto, e o mínimo garante a ele 150 | 260 px. Sem
// coluna personalizada vale o mínimo de antes (340 | 680).
function larguraMinimaDaTabela(colunasPersonalizadas: number): CSSProperties {
  const n = colunasPersonalizadas;
  const celular = n > 0 ? 150 + 184 + n * 128 : 340;
  const telaGrande = n > 0 ? 260 + 304 + n * 208 : 680;
  return { '--min-tabela': `${celular}px`, '--min-tabela-sm': `${telaGrande}px` } as CSSProperties;
}

// O que o PRÓXIMO clique faz, para o tooltip da coluna.
const DICA_ORDEM: Record<CampoOrdem, [string, string]> = {
  name: ['A → Z', 'Z → A'],
  event_date: ['mais antiga primeiro', 'mais recente primeiro'],
  event_category: ['A → Z', 'Z → A'],
  sales_potential: ['alto primeiro', 'baixo primeiro'],
  visible: ['visíveis primeiro', 'ocultos primeiro'],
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
    <th className={`px-2 py-2.5 sm:px-4 ${cls}`}>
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
  // Sem `enabled: isAdmin`: esta é a consulta que a tela mostra primeiro, e
  // esperar o papel do usuário voltar do servidor punha um round-trip inteiro
  // de tela em branco antes dela sair. Quem não é admin nem chega aqui — a
  // própria tela redireciona — e o RLS de `suggested_events` já decide o que
  // cada um enxerga.
  const { data: sugeridos = [] } = useQuery({ queryKey: ['suggested-events'], queryFn: getSuggestedEventsAdmin });
  const [novoNome, setNovoNome] = useState('');
  const [novaData, setNovaData] = useState('');
  const [novoPotencial, setNovoPotencial] = useState('Alto');
  const [novaCat, setNovaCat] = useState('');
  const [novaSub, setNovaSub] = useState('');
  const [novaOrientacao, setNovaOrientacao] = useState('');
  const [publicarJa, setPublicarJa] = useState(false);
  const [salvandoSugestao, setSalvandoSugestao] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteSuggTarget, setDeleteSuggTarget] = useState<DbSuggestedEvent | null>(null);
  const [ordem, setOrdem] = useState<{ campo: CampoOrdem; asc: boolean }>({ campo: 'event_date', asc: true });
  const [buscaSugeridos, setBuscaSugeridos] = useState('');

  // Clicar na mesma coluna inverte; em outra, começa pela ordem crescente.
  const ordenarPor = (campo: CampoOrdem) =>
    setOrdem((o) => (o.campo === campo ? { campo, asc: !o.asc } : { campo, asc: true }));

  // FILTROS da lista (não confundir com os campos de criação lá em cima):
  // aqui "" significa TODOS, que é a opção que abre cada um deles.
  const [filtroPotencial, setFiltroPotencial] = useState('');
  const [filtroCatSug, setFiltroCatSug] = useState('');
  const [periodoSug, setPeriodoSug] = useState<Periodo>(PERIODO_VAZIO);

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
    const filtrados = sugeridos.filter((s) => {
      if (filtroPotencial && s.sales_potential !== filtroPotencial) return false;
      if (filtroCatSug && s.event_category !== filtroCatSug) return false;
      if (periodoSug.de) {
        const d = s.event_date?.slice(0, 10);
        if (!d || d < periodoSug.de || d > (periodoSug.ate || periodoSug.de)) return false;
      }
      if (termo === '') return true;
      return normalizar(
        [s.name, s.event_category ? categorias[s.event_category]?.shortLabel ?? s.event_category : '', s.event_subcategory ?? ''].join(' '),
      ).includes(termo);
    });
    return [...filtrados].sort((a, b) => (ordem.asc ? cmp(a, b) : -cmp(a, b)));
  }, [sugeridos, ordem, categorias, buscaSugeridos, filtroPotencial, filtroCatSug, periodoSug]);
  // Evento sugerido aberto no editor (dados + ações próprias).
  const [editando, setEditando] = useState<DbSuggestedEvent | null>(null);

  const recarregarSugeridos = () => qc.invalidateQueries({ queryKey: ['suggested-events'] });
  // Publicar/ocultar/excluir muda o calendário dos usuários: derruba o cache das
  // telas de calendário para não exibir uma lista desatualizada.
  const invalidarCalendarios = () => {
    // A LISTA de eventos é só daqui (publicar/ocultar cria e some com eventos);
    // o resto — fila de ações, andamento, semáforo — é a mesma família que todo
    // handler de ação derruba, e mora em `acoes-sync.ts`.
    qc.invalidateQueries({ queryKey: ['eventos'] });
    invalidarAcoesDeCampanha(qc);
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
        toast.success(n > 0 ? `Publicado para ${n} usuário(s).` : 'Visível: todos já tinham este evento.');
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
      toast.success(`"${copia.name}" criado (oculto). Ajuste e publique quando quiser.`);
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
      toast.success(`"${alvo.name}" excluído: removido do calendário de ${n} usuário(s).`);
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

  // So busca quando a aba de pacotes esta ABERTA (ou quando um dialogo dela
  // precisa do dado): a tela abre em "Eventos sugeridos", e carregar o pacote
  // junto punha 1 requisicao no caminho critico de quem nem ia olhar.
  const { data: templates = [] } = useQuery({
    queryKey: ['templates', catSel, subSel],
    enabled: aba === 'pacotes' && !!catSel && !!subSel,
    queryFn: () => getTemplates(catSel, subSel),
  });
  const recarregarTemplates = () => {
    qc.invalidateQueries({ queryKey: ['templates', catSel, subSel] });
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
  // Idem: o catalogo alimenta os dropdowns da aba de pacotes.
  const { data: catalogo } = useQuery({
    queryKey: ['action-catalog'], enabled: aba === 'pacotes', queryFn: getActionCatalog,
  });
  const etapasOpcoes = useMemo(() => montarEtapas(catalogo?.etapas), [catalogo]);

  const [deleteTplTarget, setDeleteTplTarget] = useState<DbActionTemplate | null>(null);
  const [deleteTplBlockTarget, setDeleteTplBlockTarget] = useState<string | null>(null);
  const [buscaTpl, setBuscaTpl] = useState('');
  // Colunas personalizadas do PACOTE aberto (mesmo esquema do editor de
  // campanha): o diálogo abre direto no formulário ou na edição da etiqueta.
  const [colunaDlgTpl, setColunaDlgTpl] = useState<{ bloco: string | null; coluna: ColunaPersonalizada | null } | null>(null);
  const { data: colunasTpl = [] } = useQuery({
    queryKey: ['acao-colunas'], staleTime: 5 * 60_000, queryFn: () => listarColunas(),
  });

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

  // "Nova etapa": o catálogo INTEIRO. Antes escondia as etapas que este pacote
  // já tinha, e o resultado era uma lista de duas ou três opções sem explicação
  // — quem procurava uma etapa que existe achava que ela havia sumido. As que já
  // estão no pacote vão para o fim, com o aviso de que já existem aqui.
  const etapasNovaOpcoes = useMemo(() => {
    const jaTem = new Set(templates.map((t) => t.category_key));
    const todas = montarEtapas(catalogo?.etapas);
    return [...todas.filter((e) => !jaTem.has(e)), ...todas.filter((e) => jaTem.has(e))];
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
        sort_order: templates.length + 1, editable: true, hideable: true,
      });
      // Limpa a busca: senão a ação recém-criada nasce filtrada para fora e dá
      // a impressão de que o botão não fez nada.
      setBuscaTpl('');
      toast.success(`Ação adicionada em "${etapa}". Vale para os próximos eventos desta categoria.`);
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
      // As colunas deste pacote marcadas no bloco passam a valer no nome novo.
      await renomearEtapaNasColunasDoEvento({ categoria: catSel, subcategoria: subSel }, antigo, n);
      qc.invalidateQueries({ queryKey: ['acao-colunas'] });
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
  // As colunas do pacote aberto que já valem em cada bloco (etiquetas).
  const colunasNoBlocoTpl = (bloco: string) =>
    colunasDaEtapa(colunasTpl, 'campanha', bloco, { categoria: catSel, subcategoria: subSel })
      .filter((c) => !c.sistema && colunaDeUmEvento(c));
  // As colunas que ganham VALOR PADRÃO na tabela de cada bloco: todas as
  // personalizadas que o evento desta categoria vai mostrar ali (as do pacote
  // e as globais marcadas no bloco), na ordem do catálogo. As nativas ficam de
  // fora: prazo e texto já têm coluna própria, e responsável é gente da equipe
  // de cada buffet. A coluna que só se preenche DEPOIS da ação acontecer
  // (obrigatoria = false, o "Resultado / próximo passo") também: não existe
  // resultado padrão, e a coluna vazia só roubava largura da tabela.
  const colunasPadraoPorBloco = useMemo(() => {
    const m: Record<string, ColunaPersonalizada[]> = {};
    Object.keys(blocosTpl).forEach((bloco) => {
      m[bloco] = colunasDaEtapa(colunasTpl, 'campanha', bloco, { categoria: catSel, subcategoria: subSel })
        .filter((c) => !c.sistema && colunaObrigatoria(c));
    });
    return m;
  }, [blocosTpl, colunasTpl, catSel, subSel]);

  // Grava o valor padrão de uma coluna numa ação do pacote. Otimista: a tela
  // mostra na hora; se o banco recusar, volta ao que está gravado.
  //
  // O banco recebe o objeto INTEIRO, então duas trocas seguidas na mesma linha
  // (Função e logo depois Quando) podiam se atropelar: a segunda partia de um
  // valor velho, ou a recarga da primeira chegava depois e desfazia a segunda
  // na tela. Por isso: (1) o valor novo sai do CACHE, que já tem a troca
  // anterior; (2) a recarga em voo é cancelada antes de pintar; (3) as
  // gravações de uma mesma linha vão em fila; (4) só a última recarrega.
  const filaPadraoTpl = useRef<Record<string, Promise<void>>>({});
  const salvarPadraoTpl = async (t: DbActionTemplate, coluna: ColunaPersonalizada, valor: unknown) => {
    const chave = ['templates', catSel, subSel];
    await qc.cancelQueries({ queryKey: chave });
    const atual = qc.getQueryData<DbActionTemplate[]>(chave)?.find((x) => x.id === t.id)?.campos_extras
      ?? t.campos_extras;
    const novo = comValor(atual, coluna.id, valor);
    qc.setQueryData<DbActionTemplate[]>(chave, (old) =>
      old?.map((x) => (x.id === t.id ? { ...x, campos_extras: novo } : x)));

    const gravacao = (filaPadraoTpl.current[t.id] ?? Promise.resolve()).then(async () => {
      try {
        await updateTemplate(t.id, { campos_extras: novo });
      } catch (e) {
        toast.error((e as Error).message || 'Erro ao salvar.');
      }
    });
    filaPadraoTpl.current[t.id] = gravacao;
    await gravacao;
    if (filaPadraoTpl.current[t.id] === gravacao) {
      delete filaPadraoTpl.current[t.id];
      recarregarTemplates();
    }
  };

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

  /**
   * Virar o cadeado ("Editar" / "Ocultar") mexe no modelo E nas ações que já
   * estão nos calendários.
   *
   * Antes valia só para evento NOVO: o admin travava a ação e, nos 3.697
   * checklists que já existiam, ela continuava solta. A trava que não alcança
   * o que já existe não é trava — é intenção.
   */
  const alternarTrava = async (t: DbActionTemplate, patch: { editable?: boolean; hideable?: boolean }) => {
    const editable = patch.editable ?? t.editable;
    const hideable = patch.hideable ?? t.hideable;
    try {
      await updateTemplate(t.id, { editable, hideable });
      recarregarTemplates();
      const n = await propagarTravaDaAcao(catSel, subSel, t.category_key, t.what_to_do, editable, hideable);
      if (n > 0) {
        invalidarCalendarios();
        // O aviso nomeia a AÇÃO e conta EVENTOS, não "ações": a primeira versão
        // dizia "vale para 104 ações já criadas" e dava a impressão de que o
        // clique tinha travado 104 ações diferentes. É a mesma ação, uma em
        // cada evento que já existe.
        const oQue = patch.editable !== undefined
          ? (editable ? 'liberada para edição' : 'travada')
          : (hideable ? 'liberada para ocultar' : 'marcada como obrigatória');
        toast.success(
          `"${t.what_to_do}" ficou ${oQue} também nos ${n} ${n === 1 ? 'evento' : 'eventos'} que já existem.`,
        );
      }
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar.');
      recarregarTemplates();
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
  const [novaCatCor, setNovaCatCor] = useState('#C8912E');
  const [deleteCatTarget, setDeleteCatTarget] = useState<string | null>(null);

  // Mesma consulta que alimenta `categorias` (mesma chave de cache): uma
  // requisicao, dois consumidores. Aqui vem o dado CRU, com o id da linha, que
  // criar/renomear/apagar categoria precisa.
  const { data: catsDb } = useEventCategoriesDb();
  // Devolve a promessa: quem cria uma subcategoria e já vai abrir o pacote dela
  // precisa esperar a lista chegar, senão cai na subcategoria errada.
  const recarregarCategorias = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['event-categories'] }),
      // As colunas de pacote seguem a subcategoria pela chave estrangeira:
      // renomear muda o nome delas no banco sem passar por aqui, e a etiqueta
      // sumia até recarregar a página.
      qc.invalidateQueries({ queryKey: ['acao-colunas'] }),
    ]);
  // O banco barra excluir pacote que tem coluna personalizada (migração
  // colunas_pacote_bloqueia_exclusao). A mensagem crua do Postgres não diz
  // nada ao admin.
  const erroAoExcluir = (e: unknown, alvo: 'categoria' | 'subcategoria', padrao: string) => {
    const msg = (e as Error)?.message ?? '';
    if (!msg.includes('acao_colunas_pacote_fkey')) return msg || padrao;
    return (alvo === 'categoria' ? 'Algum pacote desta categoria' : 'O pacote desta subcategoria') +
      ' tem colunas personalizadas. Exclua essas colunas antes (no bloco do pacote, botão de colunas e depois "Ver colunas do pacote") ou renomeie em vez de excluir.';
  };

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
  /**
   * Rascunho da categoria que está sendo editada — guardado COM a chave.
   *
   * Assim, trocar de categoria no seletor não carrega o texto digitado para a
   * outra: o rascunho só vale enquanto a chave bate com a escolhida. É o mesmo
   * jeito dos modelos de e-mail, e dispensa um efeito de sincronia.
   */
  const [rascunhoCat, setRascunhoCat] = useState<{ key: string; label: string; cor: string } | null>(null);
  const [salvandoCat, setSalvandoCat] = useState(false);

  /**
   * `modo`: 'nova' cria uma categoria (com a primeira subcategoria dentro dela);
   * 'existente' só acrescenta uma subcategoria à categoria escolhida. É o mesmo
   * diálogo — o que muda é por onde ele começa.
   */
  const abrirDlgNovaCat = (modo?: 'nova' | 'existente') => {
    setModoCat(catKeys.length ? (modo ?? 'existente') : 'nova');
    setCatEscolhida(catSel || catKeys[0] || '');
    setNovaCatLabel(''); setNovaCatCor('#C8912E');
    setRascunhoCat(null);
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
        // Sem "nome curto": a chave e o rótulo curto saem do próprio nome.
        catKey = slugify(label);
        if (!catKey) { toast.error('Nome de categoria inválido.'); return; }
        await upsertEventCategory({
          key: catKey, label, short_label: label,
          color: novaCatCor, sort_order: (catsDb?.cats.length ?? 0) + 1,
        });
      }
      if (!catKey) { toast.error('Escolha a categoria.'); return; }

      // O admin pode ter mexido no nome/cor da categoria e clicado direto em
      // "Criar" — o botão grande do rodapé — sem passar pelo "Salvar" pequeno
      // ao lado do campo. Antes, essa edição ia para o lixo em silêncio.
      if (modoCat === 'existente' && podeSalvarCat) await salvarCategoria();

      const qtd = catsDb?.subs.filter((s) => s.category_key === catKey).length ?? 0;
      await addEventSubcategory(catKey, sub, qtd + 1);

      await recarregarCategorias();
      setDlgNovaCat(false);
      abrirPacote(catKey, sub);
      toast.success('Pronto. Agora monte as ações desta subcategoria.');
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível criar (já existe?).');
    } finally {
      setCriandoCat(false);
    }
  };

  // ── Editar a categoria escolhida (nome e cor) ─────────────────────────────
  // A CHAVE não muda nunca: é ela que liga eventos, ações e modelos à
  // categoria. Renomear troca só o que aparece na tela — mexer na chave
  // desligaria tudo que já foi criado com ela.
  const catAtual = catEscolhida ? categorias[catEscolhida] : undefined;
  const edicaoCat = rascunhoCat?.key === catEscolhida
    ? rascunhoCat
    : { key: catEscolhida, label: catAtual?.label ?? '', cor: catAtual?.color ?? '#C8912E' };
  // Cor comparada sem caixa: o seletor de cor do navegador devolve sempre em
  // minúsculas, e o banco guarda como foi escrito. Sem isso, abrir o seletor e
  // escolher a MESMA cor já acendia o botão de salvar.
  const catMudou = !!catAtual
    && (edicaoCat.label.trim() !== catAtual.label
      || edicaoCat.cor.toLowerCase() !== catAtual.color.toLowerCase());
  const podeSalvarCat = catMudou && !!edicaoCat.label.trim();

  const salvarCategoria = async () => {
    const label = edicaoCat.label.trim();
    if (!catAtual || !label) return;
    const linha = catsDb?.cats.find((c) => c.key === catEscolhida);
    setSalvandoCat(true);
    try {
      await upsertEventCategory({
        key: catEscolhida,
        label,
        // O "nome curto" não tem campo próprio na tela: quando o nome muda ele
        // acompanha (mesma regra de quando a categoria é criada); quando só a
        // cor muda, o que já está gravado continua valendo.
        short_label: label !== catAtual.label ? label : (linha?.short_label || label),
        color: edicaoCat.cor,
        sort_order: linha?.sort_order ?? (catsDb?.cats.length ?? 0) + 1,
      });
      await recarregarCategorias();
      setRascunhoCat(null);
      toast.success('Categoria atualizada.');
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível salvar a categoria.');
    } finally {
      setSalvandoCat(false);
    }
  };

  // ── Renomear a subcategoria escolhida ─────────────────────────────────────
  // Diálogo, e não edição no lugar como a etapa: o nome da subcategoria é
  // chave-texto em três tabelas (pacote de ações, eventos sugeridos e os
  // eventos já criados de TODOS os buffets). Um blur com o texto pela metade
  // não pode disparar isso — a confirmação é a diferença.
  const [renomearSub, setRenomearSub] = useState<string | null>(null);

  const aplicarRenomearSub = async (novoNome: string) => {
    const alvo = renomearSub;
    setRenomearSub(null);
    const novo = novoNome.trim();
    if (!alvo || !novo || novo === alvo) return;
    try {
      const r = await renameEventSubcategory(catSel, alvo, novo);
      // ANTES de recarregar: `subSel` só aceita um nome que ainda exista na
      // lista, então sem isto a barra pula para a primeira subcategoria e o
      // admin acha que perdeu o pacote.
      setPacoteSub(novo);
      await recarregarCategorias();
      await Promise.all([
        // Por PREFIXO: invalidar ['templates', cat, nomeNovo] não limparia a
        // entrada que ficou guardada com o nome antigo.
        qc.invalidateQueries({ queryKey: ['templates'] }),
        qc.invalidateQueries({ queryKey: ['suggested-events'] }),
        // ['evento'] por prefixo, e não só as listas: a tela de detalhe guarda
        // o evento inteiro em cache com a subcategoria dentro. Sem derrubar
        // isso, voltar nela dentro do minuto de cache mostra o nome morto — e
        // o primeiro clique no seletor de categoria manda `propagate_category`
        // gravar esse nome de volta no evento de TODOS os buffets.
        qc.invalidateQueries({ queryKey: ['evento'] }),
      ]);
      invalidarCalendarios();
      toast.success(
        `Subcategoria renomeada: ${r.templates} ${r.templates === 1 ? 'ação-modelo' : 'ações-modelo'}, ` +
        `${r.sugeridos} ${r.sugeridos === 1 ? 'evento sugerido' : 'eventos sugeridos'} e ` +
        `${r.eventos} ${r.eventos === 1 ? 'evento' : 'eventos'} atualizados.`,
      );
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível renomear a subcategoria.');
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
      toast.error(erroAoExcluir(e, 'categoria', 'Erro ao excluir.'));
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/eventos" replace />;

  // Controle segmentado: as duas abas dividem uma mesma caixa, com a ativa
  // preenchida. Solto na barra, o par de botões ficava torto e não parecia um
  // seletor — parecia dois botões que por acaso estavam ali.
  const abaBtn = (key: Aba, Icon: typeof Layers, label: string) => (
    <button
      onClick={() => setAba(key)}
      title={label}
      className={`inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-1.5 text-[13.5px] font-semibold transition-colors ${
        aba === key ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" /> {label}
    </button>
  );

  const inputCls = 'glass-input rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6 animate-fade-in">
      <BarraFixa>
        <div className="flex justify-center">
          <div className="inline-flex w-full max-w-md items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
          {/* A aba "Categorias" saiu: criar e excluir categoria/subcategoria
              agora acontece dentro de "Ações padrão", que é onde o admin já
              está quando precisa delas. */}
          {abaBtn('sugeridos', CalendarPlus, 'Eventos sugeridos')}
          {abaBtn('pacotes', Layers, 'Ações padrão')}
          </div>
        </div>

        {/* NOVO EVENTO SUGERIDO — sem cartão e sem título: virou a linha de
            controles da aba, no mesmo desenho dos filtros das outras telas.
            Ícones à esquerda, "+" na ponta direita. Cada seletor mostra só o
            ícone no celular e acende a borda quando tem valor. */}
        {aba === 'sugeridos' && !editando && (
          <div className="mt-2 space-y-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <CampoData
                valor={novaData}
                onChange={setNovaData}
                title="Data do evento"
                placeholder="Data"
                // Largura fixa no desktop: sem isso o campo encolhia quando
                // estava vazio e a linha inteira dançava a cada escolha.
                className="shrink-0 sm:w-[168px]"
              />
              <Selecao
                // w-auto vence o w-full da base: no compacto o botão é do tamanho do ícone.
                className="w-auto shrink-0 sm:w-[150px]"
                compacto
                icone={TrendingUp}
                value={novoPotencial}
                onChange={setNovoPotencial}
                title="Potencial de vendas"
                options={[
                  { value: 'Alto', label: 'Alto' },
                  { value: 'Médio', label: 'Médio' },
                  { value: 'Baixo', label: 'Baixo' },
                ]}
              />
              <Selecao
                // w-auto vence o w-full da base: no compacto o botão é do tamanho do ícone.
                className="w-auto shrink-0 sm:w-[280px]"
                compacto
                icone={Layers}
                value={novaCat}
                onChange={(v) => { setNovaCat(v); setNovaSub(''); }}
                vazio="Categoria…"
                title="Categoria do evento"
                options={catKeys.map((k) => ({ value: k, label: categorias[k].label, cor: categorias[k].color }))}
              />
              <Selecao
                // w-auto vence o w-full da base: no compacto o botão é do tamanho do ícone.
                className="w-auto shrink-0 sm:w-[190px]"
                compacto
                icone={Tag}
                value={novaSub}
                onChange={setNovaSub}
                disabled={!novaCat}
                vazio="Subcategoria…"
                title={novaCat ? 'Subcategoria' : 'Escolha a categoria primeiro'}
                options={(categorias[novaCat]?.subcategories ?? []).map((s) => ({ value: s, label: s }))}
              />
              <label
                className="ml-1 flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-[13px] font-medium text-foreground"
                // "Visível" e não "Publicar": é a mesma chave da coluna
                // "Visível" da tabela logo abaixo, e o evento nasce no estado
                // que esta chave diz.
                title="Nasce visível para todos os usuários"
              >
                <Switch checked={publicarJa} onCheckedChange={setPublicarJa} className="data-[state=checked]:bg-success" />
                <span className="hidden sm:inline">Visível</span>
              </label>

              {/* O "+" na ponta direita, como nas outras abas. */}
              <Button
                onClick={handleCriarSugestao}
                disabled={salvandoSugestao}
                className="ml-auto shrink-0 px-2.5 sm:px-4"
                title="Criar evento sugerido"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">{salvandoSugestao ? 'Criando…' : 'Criar'}</span>
              </Button>
            </div>

            {/* Os dois campos de digitar ficam embaixo, largos — é neles que se
                escreve, e espremê-los na linha dos ícones era o que tornava o
                nome impossível de digitar no celular. */}
            <div className="grid gap-1.5 sm:grid-cols-3">
              <div className="relative min-w-0">
                <Tag className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  className={`${inputCls} w-full pl-8`}
                  placeholder="Nome do evento (ex.: Natal)"
                  title="Nome do evento sugerido"
                  value={novoNome}
                  onChange={(e) => setNovoNome(e.target.value)}
                  maxLength={120}
                />
              </div>
              {/* A orientação é um TEXTO, não um rótulo: no desktop ela fica com
                  o dobro da largura do nome. */}
              <div className="relative min-w-0 sm:col-span-2">
                <Lightbulb className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  className={`${inputCls} w-full pl-8`}
                  placeholder="Orientação para a campanha (opcional): o texto que o buffet vai ler"
                  title="Orientação para a campanha de vendas"
                  value={novaOrientacao}
                  onChange={(e) => setNovaOrientacao(e.target.value)}
                  maxLength={500}
                />
              </div>
            </div>

          </div>
        )}

        {/* Os filtros do pacote sobem para a faixa fixa: escolher categoria,
            buscar uma etapa e criar a próxima são coisas que se faz no meio da
            lista, e antes era preciso voltar ao topo para alcançá-las. */}
        {aba === 'pacotes' && (
          <div className="mt-2 space-y-1.5">
        {/* Uma linha por seletor no celular, com os controles daquele seletor
            GRUDADOS NELE: o "i", o "+" e as exclusões pertencem ao pacote que
            está selecionado, e soltos numa terceira linha pareciam botões de
            outra coisa. */}
        {/* CADA SELETOR COM OS SEUS DOIS BOTÕES: "+" cria e a lixeira apaga —
            o de cima mexe na CATEGORIA, o de baixo na SUBCATEGORIA. Antes havia
            um "+" só e duas lixeiras no fim da linha, e não dava para saber
            qual apagava o quê. Mesmo par de ícones nos dois: o que diz de quem
            é cada um é estar do lado do seletor. */}
        {/* No celular, uma linha para cada (não cabem os dois lado a lado com
            nome à mostra); no desktop os dois voltam para a mesma linha. */}
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          {/* Cada seletor com o nome à mostra — no ícone sozinho, saber de que
              pacote se está falando virava adivinhação. */}
          <div className="flex min-w-0 items-center gap-1">
            <Selecao
              // Categoria é o nome mais comprido dos dois ("Ações Datas
              // Comemorativas"): no desktop ela leva mais largura.
              className="min-w-0 flex-1 sm:w-[320px] sm:flex-none"
              icone={Layers}
              value={catSel}
              onChange={(v) => { setPacoteCat(v); setPacoteSub(''); }}
              title="Categoria"
              options={catKeys.map((k) => ({ value: k, label: categorias[k].label, cor: categorias[k].color }))}
            />
            <button
              onClick={() => abrirDlgNovaCat('nova')}
              title="Nova categoria"
              className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
            >
              <Plus className="h-4 w-4" />
            </button>
            {catSel && (
              <button
                onClick={() => setDeleteCatTarget(catSel)}
                title={`Excluir a categoria "${categorias[catSel]?.label ?? catSel}" e todas as suas subcategorias`}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex min-w-0 items-center gap-1">
            <Selecao
              className="min-w-0 flex-1 sm:w-[220px] sm:flex-none"
              icone={Tag}
              value={subSel}
              onChange={setPacoteSub}
              title="Subcategoria"
              options={subsDaCat.map((s) => ({ value: s, label: s }))}
            />
            <button
              onClick={() => abrirDlgNovaCat('existente')}
              title="Nova subcategoria nesta categoria"
              className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
            >
              <Plus className="h-4 w-4" />
            </button>
            {/* O trio do seletor: "+" cria, o lápis renomeia, a lixeira apaga.
                O nome da categoria se edita no diálogo do "+"; o da
                subcategoria fica aqui, ao lado dela. */}
            {subSel && (
              <button
                onClick={() => setRenomearSub(subSel)}
                title={`Renomear a subcategoria "${subSel}"`}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {subSel && (
              <button
                onClick={() => setDeleteSubTarget({ cat: catSel, sub: subSel })}
                title={`Excluir a subcategoria "${subSel}"`}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

          </div>
        )}
      </BarraFixa>

      {/* ══ EVENTOS SUGERIDOS — EDITOR ══ */}
      {aba === 'sugeridos' && editando && (
        <SuggestionEditor
          key={editando.id}
          s={editando}
          categorias={categorias}
          onAlternarVisivel={handleToggleVisivel}
          onBack={() => { setEditando(null); recarregarSugeridos(); }}
        />
      )}

      {/* ══ EVENTOS SUGERIDOS — LISTA ══ */}
      {aba === 'sugeridos' && !editando && (
        <div className="space-y-3">
          {/* A busca fica em cima da TABELA, fora do sub-cabeçalho fixo: ela é
              da lista, e presa lá em cima só roubava altura da tela. */}
          {/* FILTROS da lista — todos com a opção "Todos", que é o padrão. */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <CampoBusca
              value={buscaSugeridos} onChange={setBuscaSugeridos}
              placeholder="Buscar por evento, categoria ou subcategoria..."
              className="min-w-0 flex-1 sm:max-w-sm"
            />
            <FiltroPeriodo valor={periodoSug} onChange={setPeriodoSug} className="shrink-0" />
            <Selecao
              className="w-auto shrink-0 sm:w-[150px]"
              compacto
              icone={TrendingUp}
              value={filtroPotencial}
              onChange={setFiltroPotencial}
              vazio="Todos os potenciais"
              title="Filtrar por potencial"
              options={[
                { value: 'Alto', label: 'Alto' },
                { value: 'Médio', label: 'Médio' },
                { value: 'Baixo', label: 'Baixo' },
              ]}
            />
            <Selecao
              className="w-auto shrink-0 sm:w-[170px]"
              compacto
              icone={Layers}
              value={filtroCatSug}
              onChange={setFiltroCatSug}
              vazio="Todas as categorias"
              title="Filtrar por categoria"
              options={catKeys.map((k) => ({ value: k, label: categorias[k].label, cor: categorias[k].color }))}
            />
            {(buscaSugeridos.trim() !== '' || filtroPotencial || filtroCatSug || periodoSug.de) && (
              <span className="shrink-0 text-xs text-muted-foreground">
                {sugeridosVisiveis.length} de {sugeridos.length} {sugeridos.length === 1 ? 'evento' : 'eventos'}
              </span>
            )}
          </div>

          <section className="overflow-x-auto rounded-2xl border border-border">
            {/* No celular ficam Evento, Data, Visível e Ações; categoria e
                potencial só do `sm` para cima. A largura mínima de 720px também
                passa a valer só a partir dali — no celular era ela que fazia a
                tabela vazar pela direita e a tela parecer torta. */}
            <table className="w-full text-sm sm:min-w-[720px]">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {([
                    { campo: 'name', label: 'Evento', cls: '' },
                    { campo: 'event_date', label: 'Data', cls: '' },
                    { campo: 'event_category', label: 'Categoria', cls: 'hidden sm:table-cell' },
                    { campo: 'sales_potential', label: 'Potencial', cls: 'hidden sm:table-cell' },
                    { campo: 'visible', label: 'Visível', cls: '' },
                  ] as const).map(({ campo, label, cls }) => (
                    <ThOrd
                      key={campo} campo={campo} label={label} cls={cls}
                      ordem={ordem} onOrdenar={ordenarPor} dicas={DICA_ORDEM}
                    />
                  ))}
                  {/* font-semibold explícito: o <th> puro herda o bold do navegador */}
                  <th className="px-1 py-2.5 text-right font-semibold sm:w-32 sm:px-4">Ações</th>
                </tr>
              </thead>
              <tbody>
                {sugeridosVisiveis.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    {buscaSugeridos.trim() ? 'Nenhum evento encontrado para essa busca.' : 'Nenhum evento sugerido ainda.'}
                  </td></tr>
                ) : sugeridosVisiveis.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                    <td className="px-2 py-2.5 font-medium text-foreground sm:px-4">{s.name}</td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-muted-foreground sm:px-4">{format(parseISO(s.event_date), 'dd/MM/yyyy')}</td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">
                      {s.event_category ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: categorias[s.event_category]?.color }} />
                          {categorias[s.event_category]?.shortLabel ?? s.event_category}{s.event_subcategory ? ` · ${s.event_subcategory}` : ''}
                        </span>
                      ) : ''}
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{s.sales_potential}</td>
                    <td className="px-2 py-2.5 sm:px-4">
                      {/* Só o interruptor: o olho e a palavra "Visível/Oculto"
                          repetiam em cada linha o que a chave já diz, e a
                          coluna já se chama "Visível". O estado por extenso
                          fica no title. */}
                      <label
                        className="inline-flex cursor-pointer items-center"
                        title={s.visible ? 'Visível para os usuários' : 'Oculto dos usuários'}
                      >
                        <Switch checked={s.visible} disabled={busyId === s.id} onCheckedChange={() => handleToggleVisivel(s)} className="data-[state=checked]:bg-success" />
                      </label>
                    </td>
                    <td className="px-1 py-2.5 text-right sm:px-4">
                      <div className="flex items-center justify-end gap-0 sm:gap-1">
                        <button onClick={() => setEditando(s)} title="Editar evento e ações padrão"
                          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary sm:p-1.5">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => handleDuplicarSugestao(s)} disabled={busyId === s.id} title="Duplicar com as ações"
                          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50 sm:p-1.5">
                          <Copy className="h-4 w-4" />
                        </button>
                        <button onClick={() => setDeleteSuggTarget(s)} title="Excluir do catálogo"
                          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive sm:p-1.5">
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
        <div className="space-y-3">
          {/* Busca e "nova etapa" ficam em cima da lista, fora do sub-cabeçalho
              fixo: são da lista, não do pacote escolhido. */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
            <CampoBusca
              value={buscaTpl} onChange={setBuscaTpl}
              placeholder="Buscar por etapa ou ação..."
              className="min-w-0 flex-1 sm:max-w-sm"
            />
            {buscaTpl.trim() !== '' && (
              <span className="text-xs text-muted-foreground">
                {templatesVisiveis.length} de {templates.length} {templates.length === 1 ? 'ação' : 'ações'}
              </span>
            )}
            <Button onClick={() => abrirDlgTpl(null)} className="shrink-0 px-2.5 sm:ml-auto sm:px-4" title="Nova etapa">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Novo</span>
            </Button>
          </div>
          {templatesVisiveis.length === 0 && (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              {buscaTpl.trim()
                ? 'Nenhuma ação encontrada para essa busca.'
                : 'Este pacote está vazio. Crie a primeira etapa com o botão "Nova etapa". É esta sequência que o usuário recebe pré-montada ao criar um evento desta categoria/subcategoria.'}
            </p>
          )}

          {/* Blocos por etapa — o mesmo formato que o usuário vê no evento */}
          {Object.entries(blocosTpl).map(([bloco, itens]) => (
            <div key={bloco} className="glass overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2.5">
                <InputSugestoes
                  valor={bloco} maxLength={80} sugestoes={etapasOpcoes}
                  onConfirmar={(v) => renomearBlocoTpl(bloco, v)}
                  title="Renomear etapa"
                  className="rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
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
                    className="inline-flex items-center gap-1 rounded p-1 sm:p-0 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
                  >
                    <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Adicionar ação</span>
                  </button>
                  {/* Coluna personalizada DESTE pacote (categoria + subcategoria). */}
                  <button
                    onClick={() => setColunaDlgTpl({ bloco, coluna: null })}
                    title="Nova coluna personalizada neste pacote"
                    className="inline-flex items-center gap-1 rounded p-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80 sm:p-0"
                  >
                    <Columns3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Nova coluna</span>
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

              {colunasNoBlocoTpl(bloco).length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/20 px-4 py-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">Colunas:</span>
                  {colunasNoBlocoTpl(bloco).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setColunaDlgTpl({ bloco, coluna: c })}
                      title={c.todas_etapas ? 'Vale em todos os blocos deste pacote. Clique para editar.' : 'Clique para editar'}
                      className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11.5px] font-medium text-primary transition-colors hover:bg-primary/15"
                    >
                      <Columns3 className="h-3 w-3" />{c.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="overflow-x-auto">
                {/* Largura FIXA em todas as colunas menos "O que fazer", que
                    fica com o resto e quebra o texto em linhas. Assim a tabela
                    cabe na tela; o mínimo só aparece em tela estreita, para o
                    texto não ficar espremido (aí a rolagem lateral volta). */}
                <table className="w-full min-w-[var(--min-tabela)] table-fixed text-[13px] sm:min-w-[var(--min-tabela-sm)] sm:text-sm"
                  style={larguraMinimaDaTabela((colunasPadraoPorBloco[bloco] ?? []).length)}>
                  <thead>
                    <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="px-2 py-2 font-semibold sm:px-4">O que fazer</th>
                      {/* Colunas personalizadas: aqui se escolhe o valor com que
                          a ação já nasce no evento. */}
                      {(colunasPadraoPorBloco[bloco] ?? []).map((c) => (
                        <th key={c.id} className="w-32 truncate px-1 py-2 font-semibold sm:w-52 sm:px-2"
                          title="Valor com que a ação já nasce nos próximos eventos. O buffet pode trocar dentro do evento.">
                          {c.label}
                        </th>
                      ))}
                      <th className="w-[52px] px-1 py-2 text-center text-[10px] font-semibold sm:w-20 sm:px-2 sm:text-[11px]" title="Quantos dias antes do evento esta ação deve estar pronta. Número negativo: dias depois do evento.">Entrega</th>
                      {/* Duas permissões do usuário sobre a ação do método:
                          mexer no texto e tirar do checklist. */}
                      <th className="w-[48px] px-1 py-2 text-center text-[10px] font-semibold sm:w-[88px] sm:px-2 sm:text-[11px]">Editar</th>
                      <th className="w-[52px] px-1 py-2 text-center text-[10px] font-semibold sm:w-[88px] sm:px-2 sm:text-[11px]">Ocultar</th>
                      <th className="w-8 px-0 py-2 text-right sm:w-12 sm:px-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((t) => (
                      <tr key={t.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                        <td className="px-2 py-1 sm:px-4 sm:py-1.5">
                          <TextoQueCresce valor={t.what_to_do} maxLength={200}
                            onSalvar={(v) => patchTemplate(t.id, { what_to_do: v })}
                            className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium leading-snug text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                        </td>
                        {(colunasPadraoPorBloco[bloco] ?? []).map((c) => (
                          <td key={c.id} className="px-1 py-1 sm:px-2 sm:py-1.5">
                            <CampoPadrao coluna={c} valor={t.campos_extras?.[c.id]}
                              onSalvar={(v) => salvarPadraoTpl(t, c, v)} />
                          </td>
                        ))}
                        <td className="px-1 py-1 text-center sm:px-2 sm:py-1.5">
                          <input type="number" defaultValue={t.days_to_delivery ?? ''}
                            onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== t.days_to_delivery) patchTemplate(t.id, { days_to_delivery: v }); }}
                            className="w-11 rounded-md border border-transparent bg-transparent px-0.5 py-1 text-center text-[13px] text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none sm:w-16 sm:px-1 sm:text-sm" />
                        </td>
                        <td className="px-1 py-1 text-center sm:px-2 sm:py-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-1.5" title={t.editable ? 'O buffet pode editar o texto desta ação' : 'Texto travado pelo método'}>
                            <Switch checked={t.editable} onCheckedChange={(v) => alternarTrava(t, { editable: v })} className="scale-75 data-[state=checked]:bg-success sm:scale-90" />
                            {t.editable
                              ? <LockOpen className="hidden h-3.5 w-3.5 text-success sm:block" />
                              : <Lock className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />}
                          </label>
                        </td>
                        {/* "Ocultar" é SUBORDINADO a "Editar": o que está
                            travado não pode ser tirado do checklist, então o
                            interruptor aparece desligado e sem clique. Antes os
                            dois eram soltos, e travar o texto deixando o ocultar
                            ligado (o estado normal) permitia ao buffet sumir com
                            a ação obrigatória — o mesmo efeito de excluir. */}
                        <td className="px-1 py-1 text-center sm:px-2 sm:py-1.5">
                          <label className={`inline-flex items-center gap-1.5 ${t.editable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
                            title={!t.editable ? 'Ação travada: o buffet não pode ocultar' : t.hideable ? 'O buffet pode ocultar esta ação' : 'Ação obrigatória: o buffet não pode ocultar'}>
                            <Switch checked={t.editable && t.hideable} disabled={!t.editable}
                              onCheckedChange={(v) => alternarTrava(t, { hideable: v })} className="scale-75 data-[state=checked]:bg-success sm:scale-90" />
                            {t.editable && t.hideable
                              ? <LockOpen className="hidden h-3.5 w-3.5 text-success sm:block" />
                              : <Lock className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />}
                          </label>
                        </td>
                        <td className="px-0 py-1 text-right sm:px-2 sm:py-1.5">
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

        </div>
      )}

      {/* ══ CATEGORIAS ══ */}

      <ConfirmDialog
        open={!!deleteSuggTarget}
        onOpenChange={(o) => !o && setDeleteSuggTarget(null)}
        title={`Excluir "${deleteSuggTarget?.name}" para todos os usuários?`}
        description={
          'Atenção: o evento vai desaparecer do calendário de todos os usuários, inclusive de quem já ligou a campanha, atribuiu responsáveis ou concluiu ações. Todo esse trabalho será perdido e não há como desfazer.\n\n' +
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

      {/* Colunas do PACOTE aberto: valem em todo evento desta categoria e
          subcategoria. Os blocos vêm de `ordemBlocosTpl`, que ignora a busca: com a
          lista filtrada o diálogo acharia que os blocos escondidos não existem. */}
      {catSel && subSel && (
        <ColunasPersonalizadasDialog
          aberto={!!colunaDlgTpl}
          onFechar={() => setColunaDlgTpl(null)}
          evento={{
            modulo: 'pacote', categoria: catSel, subcategoria: subSel,
            nome: `${categorias[catSel]?.label ?? catSel} · ${subSel}`, blocos: ordemBlocosTpl,
          }}
          blocoInicial={colunaDlgTpl?.bloco ?? null}
          colunaInicial={colunaDlgTpl?.coluna ?? null}
        />
      )}

      {/* Adicionar ação ao pacote (etapa fixa) ou criar etapa nova (escolhe no diálogo) */}
      <Dialog open={tplDlgOpen} onOpenChange={(o) => { if (!o) setTplDlgOpen(false); }}>
        <DialogContent className="glass-strong sm:max-w-lg">
          <DialogHeader>
            <TituloComDica
              dica={tplDlgEtapaFixa
                ? 'Escolha uma ação já usada nessa etapa ou digite uma nova.'
                : 'Escolha uma etapa já usada (ou digite uma nova) e a primeira ação dela.'}
            >
              {tplDlgEtapaFixa ? `Adicionar ação em “${tplDlgEtapaFixa}”` : 'Nova etapa'}
            </TituloComDica>
          </DialogHeader>
          {!tplDlgEtapaFixa && (
            <ComboboxBusca
              value={tplDlgEtapa} onChange={setTplDlgEtapa} options={etapasNovaOpcoes} maxLength={80}
              placeholder="Escolher etapa..." searchPlaceholder="Buscar ou digitar a etapa..."
              emptyLabel="Digite o nome da etapa para criar."
            />
          )}
          <ComboboxBusca
            value={tplDlgAcao} onChange={setTplDlgAcao} options={acoesTplOpcoes} maxLength={200}
            placeholder="Escolher ou descrever a ação..." searchPlaceholder="Buscar ou digitar a ação..."
            emptyLabel="Digite a ação para criar."
          />
          <div className="w-36">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Entrega (dias antes)</label>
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
            toast.error(erroAoExcluir(e, 'subcategoria', 'Não foi possível excluir.'));
          }
        }}
      />

      <InputDialog
        open={!!renomearSub}
        onOpenChange={(o) => { if (!o) setRenomearSub(null); }}
        title="Renomear subcategoria"
        defaultValue={renomearSub ?? ''}
        placeholder="Ex.: Principais"
        onConfirm={aplicarRenomearSub}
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
                <div className="space-y-2">
                  <Selecao
                    value={catEscolhida}
                    onChange={setCatEscolhida}
                    options={catKeys.map((k) => ({ value: k, label: categorias[k].label, cor: categorias[k].color }))}
                  />
                  {/* Nome e cor da categoria escolhida, editáveis aqui mesmo —
                      é onde o admin já está olhando para ela. Salvar é um botão
                      à parte porque isto vale sozinho: não depende de criar a
                      subcategoria logo abaixo. */}
                  {catAtual && (
                    <div className="flex items-center gap-2">
                      <Input
                        value={edicaoCat.label}
                        onChange={(e) => setRascunhoCat({ key: catEscolhida, label: e.target.value, cor: edicaoCat.cor })}
                        placeholder="Nome da categoria" maxLength={60} className="min-w-0 flex-1"
                      />
                      <label
                        title="Cor da categoria"
                        className="relative h-8 w-8 shrink-0 cursor-pointer rounded-full border border-border shadow-sm transition-transform hover:scale-105"
                        style={{ backgroundColor: edicaoCat.cor }}
                      >
                        <input
                          type="color" value={edicaoCat.cor}
                          onChange={(e) => setRascunhoCat({ key: catEscolhida, label: edicaoCat.label, cor: e.target.value })}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </label>
                      <Button
                        type="button" variant="outline" size="sm" className="shrink-0"
                        disabled={!podeSalvarCat || salvandoCat} onClick={salvarCategoria}
                      >
                        {salvandoCat ? 'Salvando…' : 'Salvar'}
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                // Só nome e cor. O "nome curto" saiu: era mais um campo para
                // preencher e, vazio, já virava o nome completo — que é o que
                // ele passa a ser sempre. A cor virou uma bolinha, do tamanho
                // em que ela aparece nas listas.
                <div className="flex items-center gap-2">
                  <Input
                    value={novaCatLabel} onChange={(e) => setNovaCatLabel(e.target.value)}
                    placeholder="Nome da categoria (ex.: Ações de parcerias)" maxLength={60} className="min-w-0 flex-1"
                  />
                  <label
                    title="Cor da categoria"
                    className="relative h-8 w-8 shrink-0 cursor-pointer rounded-full border border-border shadow-sm transition-transform hover:scale-105"
                    style={{ backgroundColor: novaCatCor }}
                  >
                    <input
                      type="color" value={novaCatCor} onChange={(e) => setNovaCatCor(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                Subcategoria *
                <InfoDica rotulo="Sobre: subcategoria">
                  É a subcategoria que carrega o pacote de ações. Ao criar, você já cai nela para montar as etapas.
                </InfoDica>
              </label>
              <Input
                value={subNovaNome} onChange={(e) => setSubNovaNome(e.target.value)}
                placeholder="Ex.: Principais" maxLength={60}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); criarCategoriaESub(); } }}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setDlgNovaCat(false)}>Cancelar</Button>
            <Button onClick={criarCategoriaESub} disabled={criandoCat}>
              {criandoCat ? 'Criando…' : 'Criar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// O nome curto do banco muitas vezes é igual ao inteiro ("Ações Datas
// Comemorativas"). Tira o "Ações", "Ações de" ou "Ações Datas" do começo, que se
// repete em toda categoria; se não sobrar nada, fica o original.
const encurtarCategoria = (nome: string) =>
  nome.replace(/^Ações\s+(?:de\s+|Datas\s+)?/i, '').trim() || nome;

// ═════════════════════════════════════════════════════════════════════════
// Editor de um evento sugerido: dados + ações padrão PRÓPRIAS do evento.
// ═════════════════════════════════════════════════════════════════════════
function SuggestionEditor({
  s, categorias, onAlternarVisivel, onBack,
}: {
  s: DbSuggestedEvent;
  categorias: Record<string, EventCategoryDef>;
  /** Publica ou tira o evento dos calendários — a mesma ação da lista. */
  onAlternarVisivel: (s: DbSuggestedEvent) => Promise<void>;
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

  /**
   * Visível para os usuários — a mesma chave da lista, aqui dentro.
   *
   * Estado próprio porque isto NÃO espera o "Salvar dados": ligar já publica o
   * evento nos calendários e desligar já tira. Guardar junto com o resto do
   * formulário faria a pessoa achar que só marcou uma caixinha.
   */
  const [visivel, setVisivel] = useState(s.visible);
  const [mudandoVisivel, setMudandoVisivel] = useState(false);

  const alternarVisivel = async () => {
    setMudandoVisivel(true);
    const antes = visivel;
    setVisivel(!antes);
    try {
      // O handler decide o destino a partir do valor ATUAL, então ele recebe o
      // estado de antes do clique.
      await onAlternarVisivel({ ...s, visible: antes });
    } catch {
      setVisivel(antes);
    } finally {
      setMudandoVisivel(false);
    }
  };

  const [novaEtapaOpen, setNovaEtapaOpen] = useState(false);
  const [novaEtapa, setNovaEtapa] = useState('');
  const [deleteBlockTarget, setDeleteBlockTarget] = useState<string | null>(null);
  // Bloco (etapa) para o qual o diálogo de nova ação está aberto. O label é
  // guardado à parte para o título não piscar vazio durante o fade de saída.
  const [acaoBloco, setAcaoBloco] = useState<string | null>(null);
  const [acaoBlocoLabel, setAcaoBlocoLabel] = useState('');
  const [novaAcao, setNovaAcao] = useState('');
  const [novaAcaoDias, setNovaAcaoDias] = useState('30');

  // Colunas personalizadas DESTE evento. O diálogo abre direto no formulário
  // (já marcando o bloco onde o botão foi clicado) ou na edição de uma coluna
  // (clique na etiqueta dela).
  const [colunaDlg, setColunaDlg] = useState<{ bloco: string | null; coluna: ColunaPersonalizada | null } | null>(null);
  const { data: colunasCatalogo = [] } = useQuery({
    queryKey: ['acao-colunas'], staleTime: 5 * 60_000, queryFn: () => listarColunas(),
  });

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

  // O evento dono das colunas criadas aqui, e as dele que já valem em cada bloco
  // (as globais não entram: elas se gerenciam no botão "Colunas" do calendário).
  const eventoDaColuna: EventoDaColuna = { modulo: 'campanha', sugestaoId: s.id, nome: s.name, blocos: Object.keys(blocos) };
  const colunasNoBloco = (bloco: string) =>
    colunasDaEtapa(colunasCatalogo, 'campanha', bloco, { sugestaoId: s.id })
      .filter((c) => !c.sistema && colunaDeUmEvento(c));

  // Catálogo inteiro de etapas — sugestões ao RENOMEAR um bloco.
  const etapasTodas = useMemo(() => montarEtapas(catalogo?.etapas), [catalogo]);

  // Dropdown de nova etapa: esconde as que este evento já tem.
  const etapasOpcoes = useMemo(() => {
    const jaTem = new Set(acoes.map((a) => a.category_key));
    return etapasTodas.filter((e) => !jaTem.has(e));
  }, [etapasTodas, acoes]);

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
      // As colunas desta campanha marcadas no bloco passam a valer no nome novo
      // (o antigo fica, para as campanhas já publicadas com ele).
      await renomearEtapaNasColunasDoEvento({ sugestaoId: s.id }, antigo, n);
      qc.invalidateQueries({ queryKey: ['acao-colunas'] });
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
      if (n === 0) toast.error('Nada para importar. Escolha categoria e subcategoria com pacote.');
      else toast.success(`${n} ações copiadas do pacote da categoria. Personalize à vontade.`);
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
          {/* `basis-full` até o `md`: só com `min-w-0 flex-1`, a coluna encolhia
              para caber ao lado da chave e do potencial. No celular a data
              vazava por baixo deles; de 640 a 767px a subcategoria caía de
              linha. Assim ela ocupa a linha e os dois descem para a de baixo. */}
          <div className="min-w-0 basis-full md:flex-1">
            <input
              type="date" value={data} onChange={(e) => setData(e.target.value)}
              className="cursor-pointer rounded bg-transparent px-1 py-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground focus:bg-primary/5 focus:outline-none"
            />
            <input
              value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do evento" maxLength={120}
              className="block w-full rounded bg-transparent px-1 py-0.5 text-lg font-bold text-foreground focus:bg-primary/5 focus:outline-none sm:text-xl"
            />
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Selecao
                variante="pilula"
                value={cat}
                onChange={(v) => { setCat(v); setSub(''); }}
                vazio="Sem categoria"
                curtoNoCelular
                options={Object.keys(categorias).map((k) => ({
                  value: k, label: categorias[k].label, cor: categorias[k].color,
                  // No celular, sem o "Ações ..." do começo ("Comemorativas"): o
                  // nome inteiro não cabia e empurrava a subcategoria para baixo.
                  rotuloCurto: encurtarCategoria(categorias[k].shortLabel),
                }))}
                className="rounded-full border-0 px-2.5 py-1 text-xs font-bold"
                style={{ backgroundColor: categorias[cat]?.color ? categorias[cat].color + '30' : 'hsl(var(--muted))', color: 'hsl(var(--foreground))' }}
              />
              {cat && (
                <Selecao
                  variante="pilula"
                  value={sub}
                  onChange={setSub}
                  vazio="Subcategoria…"
                  options={(categorias[cat]?.subcategories ?? []).map((x) => ({ value: x, label: x }))}
                  className="rounded-full border-0 px-2.5 py-1 text-xs font-bold"
                  style={{ backgroundColor: (categorias[cat]?.color ?? '#888') + '20', color: 'hsl(var(--foreground))' }}
                />
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* Visível vale na hora, sem passar pelo "Salvar dados": ligar
                publica o evento nos calendários e desligar tira de lá. Fica ao
                lado do potencial porque é a outra decisão do cabeçalho — e
                para não ter de voltar à lista só para publicar. */}
            <label
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-bold transition-colors sm:gap-2 sm:px-3 ${
                visivel ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
              } ${mudandoVisivel ? 'opacity-60' : 'cursor-pointer'}`}
              title={visivel
                ? 'Visível: aparece no calendário dos usuários. Desligue para tirar de lá.'
                : 'Oculto: não aparece para ninguém. Ligue para publicar nos calendários.'}
            >
              <Switch
                checked={visivel}
                disabled={mudandoVisivel}
                onCheckedChange={alternarVisivel}
                className="scale-90 data-[state=checked]:bg-success"
              />
              {/* No celular sobra o olho (ele diz o estado); o texto volta do
                  `sm` para cima e continua valendo para leitor de tela. */}
              {visivel ? <Eye className="h-4 w-4 sm:hidden" /> : <EyeOff className="h-4 w-4 sm:hidden" />}
              <span className="sr-only sm:not-sr-only">{visivel ? 'Visível' : 'Oculto'}</span>
            </label>
            <Selecao
              variante="pilula"
              value={potencial}
              onChange={setPotencial}
              options={[
                { value: 'Alto', label: 'Potencial: alto' },
                { value: 'Médio', label: 'Potencial: médio' },
                { value: 'Baixo', label: 'Potencial: baixo' },
              ]}
              className={`rounded-full border-0 px-3 py-1 text-sm font-bold ${potencial === 'Alto' ? 'potencial-alto' : potencial === 'Médio' ? 'potencial-medio' : 'potencial-baixo'}`}
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Orientação para a campanha de vendas</label>
          <textarea
            value={orientacao} onChange={(e) => setOrientacao(e.target.value)} rows={2} maxLength={500}
            placeholder="Adicionar orientação..."
            className="glass-input w-full resize-none rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Button onClick={salvarDados} disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar dados'}</Button>
          <InfoDica rotulo="Sobre salvar os dados">
            Alterações valem para novas publicações e usuários novos. Calendários que já receberam o evento não mudam.
          </InfoDica>
        </div>
      </section>

      {/* Ações padrão DESTE evento — blocos por etapa, como na página do evento */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-lg font-semibold text-foreground">
            Ações padrão deste evento
            {/* Só faz sentido explicar a sequência quando existe uma. */}
            {acoes.length > 0 && (
              <InfoDica rotulo="Sobre a sequência de ações">
                A sequência vale para as <strong>próximas</strong> publicações deste evento e para usuários novos.
              </InfoDica>
            )}
          </h2>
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
              ainda não tem pacote. Crie as etapas aqui ou monte o pacote na aba "Ações padrão".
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
              <InputSugestoes
                valor={bloco} maxLength={80} sugestoes={etapasTodas}
                onConfirmar={(v) => renomearBloco(bloco, v)}
                title="Renomear etapa"
                className="rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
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
                  className="inline-flex items-center gap-1 rounded p-1 sm:p-0 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
                >
                  <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Adicionar ação</span>
                </button>
                {/* Coluna personalizada DESTE evento. A tela inteira já é só do admin. */}
                <button
                  onClick={() => setColunaDlg({ bloco, coluna: null })}
                  title="Nova coluna personalizada neste evento"
                  className="inline-flex items-center gap-1 rounded p-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80 sm:p-0"
                >
                  <Columns3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Nova coluna</span>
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

            {/* As colunas deste evento que já valem neste bloco. Sem isto o admin cria a
                coluna e nada muda na tela: a tabela daqui é o modelo, não tem valores. */}
            {colunasNoBloco(bloco).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/20 px-4 py-2">
                <span className="text-[11px] font-semibold text-muted-foreground">Colunas:</span>
                {colunasNoBloco(bloco).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setColunaDlg({ bloco, coluna: c })}
                    title={c.todas_etapas ? 'Vale em todos os blocos deste evento. Clique para editar.' : 'Clique para editar'}
                    className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11.5px] font-medium text-primary transition-colors hover:bg-primary/15"
                  >
                    <Columns3 className="h-3 w-3" />{c.label}
                  </button>
                ))}
              </div>
            )}
            {/* Ações do bloco */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[340px] text-[13px] sm:min-w-[680px] sm:text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2">O que fazer</th>
                    <th className="w-24 px-4 py-2 text-center" title="Quantos dias antes do evento esta ação deve estar pronta">Entrega</th>
                    {/* "Editar", e não "Usuário pode editar?": o rótulo comprido
                        quebrava em duas linhas e engordava o cabeçalho. Quem
                        responde a pergunta é a própria linha, que já diz
                        "Editável" ou "Travada" ao lado do interruptor. */}
                    <th className="w-32 px-4 py-2">Editar</th>
                    <th className="w-8 px-0 py-2 text-right sm:w-14 sm:px-4"></th>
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
                          className="w-11 rounded-md border border-transparent bg-transparent px-0.5 py-1 text-center text-[13px] text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none sm:w-16 sm:px-1 sm:text-sm" />
                      </td>
                      <td className="px-4 py-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-2">
                          <Switch checked={a.editable} onCheckedChange={(v) => patchAcao(a.id, { editable: v })} className="data-[state=checked]:bg-success scale-90" />
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${a.editable ? 'text-success' : 'text-muted-foreground'}`}>
                            {a.editable ? <><LockOpen className="h-3.5 w-3.5" /> Editável</> : <><Lock className="h-3.5 w-3.5" /> Travada</>}
                          </span>
                        </label>
                      </td>
                      <td className="px-0 py-1 text-right sm:px-4 sm:py-1.5">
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
      </section>

      <ColunasPersonalizadasDialog
        aberto={!!colunaDlg}
        onFechar={() => setColunaDlg(null)}
        evento={eventoDaColuna}
        blocoInicial={colunaDlg?.bloco ?? null}
        colunaInicial={colunaDlg?.coluna ?? null}
      />

      <Dialog open={!!acaoBloco} onOpenChange={(o) => { if (!o) { setAcaoBloco(null); setNovaAcao(''); } }}>
        <DialogContent className="glass-strong sm:max-w-lg">
          <DialogHeader>
            <TituloComDica dica="Escolha uma ação já usada nessa etapa ou digite uma nova.">
              Adicionar ação em “{acaoBlocoLabel}”
            </TituloComDica>
          </DialogHeader>
          <ComboboxBusca
            value={novaAcao} onChange={setNovaAcao} options={acoesOpcoes} maxLength={200}
            placeholder="Escolher ou descrever a ação..." searchPlaceholder="Buscar ou digitar a ação..."
            emptyLabel="Digite a ação para criar."
          />
          <div className="w-36">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Entrega (dias antes)</label>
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
            <TituloComDica dica="Escolha uma etapa já usada em outros pacotes ou digite o nome de uma nova.">
              Nova etapa
            </TituloComDica>
          </DialogHeader>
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
