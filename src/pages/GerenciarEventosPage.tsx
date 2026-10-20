import { useState, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useEventCategories, useEventCategoriesDb } from '@/hooks/use-event-categories';
import { invalidarAcoesDeCampanha, invalidarAcoesDeOperacao } from '@/lib/acoes-sync';
import { proximaDirecao, type OrdenacaoDoBloco } from '@/lib/acoes-ordem';
import { propagarOrdemPacote, propagarOrdemSugestao } from '@/lib/ordem-propria';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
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
  ordenarAcoesDoModelo, reordenarNoBloco, aplicarOrdem, criarFilaDaOrdem, type FilaDaOrdem,
  encaixarAcaoNova, moverPeloPrazo, posicaoDaAcaoNova, escolheuOutraOrdem, ACAO_NOVA_DESCARTADA,
  DbActionTemplate, DbSuggestedEvent, DbSuggestedEventAction,
} from '@/lib/supabase-store';
import ThArrastavel, { type ArrastarColuna } from '@/components/ThArrastavel';
import { BotaoOrdemPadrao } from '@/components/ThOrd';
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
import BotaoDuplicarAcao from '@/components/BotaoDuplicarAcao';
import { podeDuplicar, textoDaCopia } from '@/lib/duplicar-acao';
import {
  colunasDaEtapa, colunaDeUmEvento, colunaObrigatoria, comValor, listarColunas, renomearEtapaNasColunasDoEvento,
  type CamposExtras, type ColunaPersonalizada, type EventoDaColuna,
} from '@/lib/colunas-store';
import CampoData from '@/components/CampoData';
import CampoPadrao from '@/components/CampoPadrao';
import TextoQueCresce from '@/components/TextoQueCresce';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { CalendarPlus, CalendarDays, Layers, Lightbulb, Plus, Tag, TrendingUp, Trash2, Lock, LockOpen, Pencil, Copy, ArrowLeft, Download, ChevronRight, ChevronUp, ChevronDown, ArrowUp, ArrowDown, ArrowUpDown, Search, X, Columns3, Eye, EyeOff } from 'lucide-react';

type Aba = 'sugeridos' | 'pacotes';

// ── Ordenação da lista de eventos sugeridos ──
type CampoOrdem = 'name' | 'event_date' | 'event_category' | 'sales_potential' | 'visible';
const CAMPOS_ORDEM: readonly CampoOrdem[] = ['name', 'event_date', 'event_category', 'sales_potential', 'visible'];
// A ordem que a lista usava antes de ela ficar guardada no banco.
const ORDEM_DA_LISTA: { campo: CampoOrdem; asc: boolean } = { campo: 'event_date', asc: true };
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
// Ocultar 52 | 88, duplicar e excluir 56 | 72, e cada coluna personalizada
// 128 | 208. O "O que fazer" fica com o resto, e o mínimo garante a ele
// 150 | 260 px. Sem coluna personalizada vale o mínimo de antes (340 | 680):
// no celular o "O que fazer" cede ao botão de duplicar os 24 px dele, para a
// tabela continuar cabendo na tela de 375 px sem rolagem lateral.
function larguraMinimaDaTabela(colunasPersonalizadas: number): CSSProperties {
  const n = colunasPersonalizadas;
  const celular = n > 0 ? 150 + 208 + n * 128 : 340;
  const telaGrande = n > 0 ? 260 + 328 + n * 208 : 680;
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

/** Os números novos de um modelo (só os que mudam) e o mapa completo, para a tela mudar na hora. */
type CalcDaOrdem = { updates: Array<{ id: string; sort_order: number }>; nova: Map<string, number> } | null;

/**
 * O que uma gravação de ordem pode levar além dos números.
 *
 * `depoisDe`: a gravação do prazo que levou a ação de lugar. Se ela falhar, a
 * ordem não grava e a tela volta (a ação ficaria no lugar de um prazo que o
 * banco não tem). `inserir`: a ação nova, inserida depois de abrir a vaga
 * dela. Nesse caso a ordem das que já existiam não muda e a propagação da
 * ordem não roda: quem leva a ação nova aos eventos é o banco, no lugar do
 * prazo de cada um (gatilhos de 20261006220000). `semDescer`: a ordem nova
 * veio do prazo. A propagação da ordem também não roda: o banco leva o prazo
 * novo e o lugar dele só onde o buffet não mexeu no prazo, e a sequência do
 * modelo passaria por cima disso.
 */
type ExtraDaOrdem = { depoisDe?: Promise<boolean>; inserir?: () => Promise<void>; semDescer?: boolean };

/**
 * A cópia do "Duplicar" (ver src/lib/duplicar-acao.ts). Entra pelo mesmo
 * caminho da ação nova, mas na vaga logo abaixo da original (`abaixoDe`), e
 * não no lugar do prazo: com o mesmo prazo da original, ficar colada nela não
 * desfaz a ordem de entrega. Leva as travas da original e, no pacote, os
 * valores padrão das colunas personalizadas.
 */
type CopiaDaAcao = { abaixoDe: string; editable: boolean; hideable?: boolean; campos_extras?: CamposExtras };

/**
 * A vaga logo abaixo da original na etapa (`doBloco` na ordem da tela). Se a
 * original saiu no meio do caminho (excluída em outra aba), a cópia vai para
 * o fim da etapa.
 */
function posicaoAbaixoDe(doBloco: ReadonlyArray<{ id: string }>, id: string): number {
  const i = doBloco.findIndex((x) => x.id === id);
  return i < 0 ? doBloco.length : i + 1;
}

// Os cabeçalhos das tabelas de modelo só ORDENAM as linhas: a ordem das
// colunas aqui é fixa (quem arrasta coluna é o admin, na tela do evento).
const SEM_ARRASTAR: ArrastarColuna = {
  arrastada: null, sobre: null, setArrastada: () => {}, setSobre: () => {}, soltar: () => {}, ativo: false,
};

// Nas colunas estreitas, no celular, a seta apagada (a coluna que não está
// mandando na ordem) some: o rótulo já ocupa a coluna inteira e a seta o
// empurrava para cima da vizinha. A seta da coluna ativa continua. O seletor
// pega a classe `opacity-40` que o ThArrastavel põe na seta apagada.
const SETA_SO_ATIVA_NO_CELULAR = 'max-sm:[&_svg.opacity-40]:hidden';

// Um aviso só por rajada: o mesmo id troca o aviso anterior em vez de empilhar
// um por clique nas setas.
const AVISO_DA_ORDEM = 'ordem-do-modelo';

/** A ordem gravou no modelo, mas não desceu (ex.: banco sem a migração). */
const avisarOrdemQueNaoDesceu = (e: unknown, quem: string) =>
  toast.error(
    `A ordem foi salva no modelo, mas não chegou ${quem} que já existem. ${(e as Error)?.message ?? ''}`.trim(),
    { id: AVISO_DA_ORDEM },
  );

/**
 * O modelo mudou e o banco já levou a mudança às ações dos eventos que existem
 * (e, no pacote, às das operações que usam o pacote: as degustações). Quem
 * leva são os gatilhos de 20261006220000: ação nova, texto, prazo, etapa,
 * exclusão e a data do evento sugerido.
 *
 * As telas de ações guardam o que leram por um minuto (staleTime do App):
 * sem isto, o admin que sai daqui e abre um evento via a versão de antes.
 * Só marca como velho, sem buscar agora (ver acoes-sync.ts): nesta aba
 * nenhuma tela de ações está aberta, e quem abrir uma busca de novo. A outra
 * aba ou o outro usuário com a tela aberta recebe pelo aviso ao vivo.
 * `lista`: a data do evento mudou, e a lista de eventos mostra a data.
 */
function avisarAcoesDosEventos(qc: QueryClient, opcoes: { operacoes?: boolean; lista?: boolean } = {}) {
  invalidarAcoesDeCampanha(qc);
  if (opcoes.operacoes) invalidarAcoesDeOperacao(qc);
  if (opcoes.lista) qc.invalidateQueries({ queryKey: ['eventos'] });
}

/** Quem recebe a exclusão de cada modelo, nas frases das confirmações. */
type AlcanceDoModelo = { deOnde: string; onde: string; segue: string };
const ALCANCE_DO_PACOTE: AlcanceDoModelo = {
  deOnde: 'do pacote', onde: 'dos eventos e das operações que seguem este pacote', segue: 'o pacote',
};
const ALCANCE_DA_SUGESTAO: AlcanceDoModelo = {
  deOnde: 'deste evento sugerido', onde: 'dos calendários que já têm este evento', segue: 'o evento sugerido',
};

/**
 * A confirmação de excluir uma ação do modelo diz o que o banco faz com as
 * cópias (modelo_desligar, 20261006220000): some a que ainda está pendente e
 * em que o buffet não mexeu no texto, no prazo, na nota nem no responsável;
 * a iniciada, a concluída e a que ele mexeu nesses quatro campos ficam, sem
 * ligação. O que ele preencheu numa coluna personalizada não entra na
 * conferência do banco, por isso a frase lista os quatro e não diz "sem
 * mudança". O primeiro parágrafo é a consequência, o segundo a ressalva (é a
 * divisão que o ConfirmDialog desenha).
 *
 * A ação sem descrição segue a mesma regra: ela também pode ter descido. O
 * publicar copia todas as linhas do modelo, a vazia da "Nova etapa"
 * inclusive, e o banco liga a cópia pela etapa e pelo texto vazio.
 */
function textoExcluirAcao(texto: string, a: AlcanceDoModelo): string {
  const qual = texto.trim() ? `"${texto}"` : 'A ação sem descrição';
  return `${qual} sai ${a.deOnde} e some ${a.onde} onde ainda está pendente.\n\n`
    + `Onde o buffet já iniciou, concluiu ou mexeu nela (texto, prazo, nota ou responsável), a ação fica e deixa de seguir ${a.segue}.`;
}

/** O mesmo para a etapa inteira: cada ação dela segue a regra acima, e a criada pelo buffet nunca sai. */
function textoExcluirEtapa(etapa: string, a: AlcanceDoModelo): string {
  return `Todas as ações da etapa "${etapa}" saem ${a.deOnde} e somem ${a.onde} onde ainda estão pendentes.\n\n`
    + 'As que o buffet criou, já iniciou ou concluiu ficam onde estão. Também ficam aquelas em que ele mexeu no texto, '
    + 'no prazo, na nota ou no responsável.';
}

/**
 * O texto apagado de uma ação do modelo não grava. Gravado vazio, o banco
 * levava o vazio às cópias onde ainda estava o texto antigo, e a lixeira da
 * linha vazia apagava essas cópias depois. Para tirar a ação, a lixeira, que
 * pergunta antes.
 */
const SEM_DESCRICAO = 'A ação precisa de uma descrição. Para tirar a ação, use a lixeira.';

/**
 * O pacote importado para o evento sugerido não é rascunho: as linhas descem
 * na hora (modelo_sugestao_novas, 20261006220000) e os calendários que já têm
 * o evento passam a seguir estas ações.
 */
const textoDoPacoteImportado = (n: number) =>
  n === 1
    ? '1 ação copiada do pacote da categoria. Vale também para os calendários que já têm este evento.'
    : `${n} ações copiadas do pacote da categoria. Valem também para os calendários que já têm este evento.`;

/**
 * O alvo de uma confirmação continua valendo enquanto a caixa some. O estado
 * do alvo é limpo quando ela fecha, e o texto calculado do nulo aparecia
 * durante o fade de saída na caixa já confirmada ('A ação sem descrição...',
 * 'Todas as ações da etapa ""...').
 */
function useUltimoAlvo<T>(alvo: T | null): T | null {
  const [ultimo, setUltimo] = useState<T | null>(alvo);
  useEffect(() => { if (alvo !== null) setUltimo(alvo); }, [alvo]);
  return alvo ?? ultimo;
}

/**
 * As linhas com uma cópia gravando: o botão "Duplicar" delas fica desligado
 * até a cópia entrar, e o segundo clique de um duplo clique não cria uma
 * segunda cópia. O ref barra na hora, antes do render que desliga o botão.
 */
function useLinhasDuplicando() {
  const emVoo = useRef(new Set<string>());
  const [linhas, setLinhas] = useState<ReadonlySet<string>>(() => new Set());
  const duplicar = async (id: string, gravar: () => Promise<void>) => {
    if (emVoo.current.has(id)) return;
    emVoo.current.add(id);
    setLinhas(new Set(emVoo.current));
    try {
      await gravar();
    } finally {
      emVoo.current.delete(id);
      setLinhas(new Set(emVoo.current));
    }
  };
  return { gravando: (id: string) => linhas.has(id), duplicar };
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
  const suggNaConfirmacao = useUltimoAlvo(deleteSuggTarget);
  // A ordem da lista fica guardada no banco (calendario.ordem_tabelas): o
  // admin grava o padrão, que vale para quem entrar aqui depois dele. Sem nada
  // gravado, a de sempre: data mais antiga primeiro. Clicar na mesma coluna
  // inverte; em outra, começa pela crescente.
  const {
    ordem, ordenar: ordenarPor, personalizada: ordemPersonalizada, voltarAoPadrao: voltarOrdemDaLista,
  } = useOrdemTabela<CampoOrdem>('admin.eventos-sugeridos', ORDEM_DA_LISTA, { validas: CAMPOS_ORDEM });
  const [buscaSugeridos, setBuscaSugeridos] = useState('');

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
  // O texto das confirmações sai destes, que não se limpam ao fechar (useUltimoAlvo).
  const tplNaConfirmacao = useUltimoAlvo(deleteTplTarget);
  const blocoTplNaConfirmacao = useUltimoAlvo(deleteTplBlockTarget);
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

  /**
   * A ação nova (do "Adicionar ação" de uma etapa ou do "Nova etapa") entra no
   * lugar do prazo dela, esteja a etapa toda em ordem de entrega ou não; só a
   * seta do cabeçalho em outra coluna a manda para o fim (posicaoDaAcaoNova).
   * Etapa nova vai para o fim do pacote.
   *
   * Passa pela fila da ordem: a vaga é aberta com números calculados sobre a
   * tela, e um clique de ordem ainda gravando não pode chegar depois e
   * desfazê-la. A propagação da ordem não roda (a ordem das que já existiam é
   * a mesma): a ação nova chega aos eventos e às operações que seguem o pacote
   * pelo banco, no lugar do prazo dela em cada um.
   *
   * `inserirNoPacote` é esse caminho; o "Duplicar" da linha passa por ele com
   * a `copia` (ver duplicarTemplate). Devolve se gravou.
   */
  const inserirNoPacote = async (
    etapa: string, texto: string, dias: number | null, copia?: CopiaDaAcao,
  ): Promise<boolean> => {
    const cat = catSel, sub = subSel;
    // O pacote inteiro como está agora, não só o que a busca deixou à mostra.
    const lista = pacoteAgora();
    const doBloco = [...lista].sort((a, b) => a.sort_order - b.sort_order).filter((t) => t.category_key === etapa);
    const vaga = encaixarAcaoNova(lista, (t) => t.category_key, etapa, copia
      ? posicaoAbaixoDe(doBloco, copia.abaixoDe)
      : posicaoDaAcaoNova(doBloco.map((t) => t.days_to_delivery), dias,
        escolheuOutraOrdem(ordemDoBlocoTpl[chaveDaSetaTpl(etapa)])));
    return gravarOrdemDoPacote(
      vaga.updates.length ? { updates: vaga.updates, nova: vaga.nova } : null,
      copia ? 'Erro ao duplicar.' : 'Erro ao adicionar.',
      undefined,
      {
        inserir: async () => {
          const nova = await addTemplate({
            event_category: cat, event_subcategory: sub,
            category_key: etapa, what_to_do: texto, days_to_delivery: dias,
            sort_order: vaga.sort_order, editable: copia?.editable ?? true, hideable: copia?.hideable ?? true,
            ...(copia?.campos_extras ? { campos_extras: copia.campos_extras } : {}),
          });
          // Direto no cache, sem releitura: ela podia chegar no meio de um
          // clique de ordem que ainda espera a vez e pintar a ordem velha.
          qc.setQueryData<DbActionTemplate[]>(['templates', cat, sub], (old) =>
            aplicarOrdem([...(old ?? []).filter((t) => t.id !== nova.id), nova], new Map()));
        },
      },
    );
  };

  const handleAddTemplate = async () => {
    const etapa = tplDlgEtapa.trim(), texto = tplDlgAcao.trim();
    if (!etapa || !texto) return;
    setTplDlgOpen(false);
    const dias = tplDlgDias.trim() === '' ? null : Number(tplDlgDias);
    if (!(await inserirNoPacote(etapa, texto, dias))) return;
    // Limpa a busca: senão a ação recém-criada nasce filtrada para fora e dá
    // a impressão de que o botão não fez nada.
    setBuscaTpl('');
    toast.success(`Ação adicionada em "${etapa}". Chega também aos eventos e às operações que já seguem este pacote.`);
    // a etapa/ação nova passa a aparecer nos dropdowns
    qc.invalidateQueries({ queryKey: ['action-catalog'] });
    avisarAcoesDosEventos(qc, { operacoes: true });
  };

  /**
   * "Duplicar" de uma ação do pacote: a cópia entra logo abaixo da original,
   * com o prazo, a etapa, as travas e os valores padrão dela, e o texto com
   * "(cópia)" (o motivo está em duplicar-acao.ts). Chega aos eventos e às
   * operações que seguem o pacote pelo banco, como qualquer ação nova.
   *
   * A original sai do cache, e não da linha do último render: o texto e o
   * prazo trocados no campo gravam no blur, que sai antes do clique.
   */
  const duplicandoTpl = useLinhasDuplicando();
  const duplicarTemplate = (t: DbActionTemplate) => duplicandoTpl.duplicar(t.id, async () => {
    const lista = pacoteAgora();
    const original = lista.find((x) => x.id === t.id) ?? t;
    if (!podeDuplicar(original.what_to_do)) return;
    const etapa = original.category_key;
    // Os textos da etapa inteira, também os que a busca esconde.
    const texto = textoDaCopia(original.what_to_do,
      lista.filter((x) => x.category_key === etapa).map((x) => x.what_to_do));
    const gravou = await inserirNoPacote(etapa, texto, original.days_to_delivery, {
      abaixoDe: original.id, editable: original.editable, hideable: original.hideable,
      campos_extras: original.campos_extras ? { ...original.campos_extras } : undefined,
    });
    if (!gravou) return;
    // A cópia tem o texto da original, então quase sempre passa na mesma
    // busca. Só quando não passa a busca sai, pelo motivo do handleAddTemplate.
    const termo = normalizar(buscaTpl.trim());
    if (termo && !normalizar(`${etapa} ${texto}`).includes(termo)) setBuscaTpl('');
    toast.success('Ação duplicada. Chega também aos eventos e às operações que já seguem este pacote.');
    qc.invalidateQueries({ queryKey: ['action-catalog'] });
    avisarAcoesDosEventos(qc, { operacoes: true });
  });

  const renomearBlocoTpl = async (antigo: string, novo: string) => {
    const n = novo.trim();
    if (!n || n === antigo) return;
    try {
      await renameTemplateBlock(catSel, subSel, antigo, n);
      // O banco renomeia a etapa nos eventos onde ela ainda tem o nome antigo.
      avisarAcoesDosEventos(qc, { operacoes: true });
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
      // O banco tira dos eventos as ações da etapa que ainda estavam pendentes.
      avisarAcoesDosEventos(qc, { operacoes: true });
      toast.success('Etapa excluída do pacote.');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir a etapa.');
    }
  };

  // Ação excluída do pacote: o banco tira dos eventos (e das operações que usam
  // o pacote) a cópia que ainda está pendente e em que o buffet não mexeu
  // (texto, prazo, nota e responsável; ver textoExcluirAcao).
  const excluirTemplate = async () => {
    const alvo = deleteTplTarget;
    if (!alvo) return;
    setDeleteTplTarget(null);
    try {
      await deleteTemplate(alvo.id);
      avisarAcoesDosEventos(qc, { operacoes: true });
      toast.success('Ação padrão excluída.');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir a ação.');
    } finally {
      recarregarTemplates();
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

  // ── Ordem do pacote ──
  // Desde 06/10/2026 a ORDEM do pacote desce para os eventos que já existem
  // (e para as operações cujo tipo usa o pacote, as degustações), menos nas
  // etapas que o buffet ordenou do jeito dele. Texto, prazo, etapa, ação nova
  // e exclusão também descem, mas por outro caminho: os gatilhos do banco
  // (20261006220000), sem passar por esta fila. Uma fila para a tela toda (o
  // editor de evento sugerido usa a mesma): grava um clique por vez e propaga
  // uma vez no fim da rajada.
  const [enfileirarOrdem] = useState<FilaDaOrdem>(() => criarFilaDaOrdem());

  const levarOrdemDoPacote = (cat: string, sub: string) => async () => {
    // A tela já mostra a ordem nova; a releitura confere com o banco uma vez
    // só, no fim, para não desfazer na tela um clique que ainda está na fila.
    qc.invalidateQueries({ queryKey: ['templates', cat, sub] });
    try {
      const n = await propagarOrdemPacote(cat, sub);
      invalidarCalendarios();
      invalidarAcoesDeOperacao(qc);
      toast.success(
        n > 0
          ? `Ordem salva e aplicada em ${n} ${n === 1 ? 'evento ou operação' : 'eventos e operações'}.`
          : 'Ordem salva. Nenhum evento existente segue este pacote.',
        { id: AVISO_DA_ORDEM },
      );
    } catch (e) {
      avisarOrdemQueNaoDesceu(e, 'aos eventos e operações');
    }
  };

  // A ordem das ações de um evento sugerido desce para os calendários que já
  // têm o evento. Usada pelo editor (SuggestionEditor), pela mesma fila.
  const levarOrdemDaSugestao = (id: string) => async () => {
    qc.invalidateQueries({ queryKey: ['sugg-actions', id] });
    try {
      const n = await propagarOrdemSugestao(id);
      invalidarCalendarios();
      toast.success(
        n > 0
          ? `Ordem salva e aplicada em ${n} ${n === 1 ? 'evento' : 'eventos'}.`
          : 'Ordem salva. Nenhum calendário recebeu este evento ainda.',
        { id: AVISO_DA_ORDEM },
      );
    } catch (e) {
      avisarOrdemQueNaoDesceu(e, 'aos eventos');
    }
  };

  // O pacote como está no cache AGORA. Os cliques de ordem leem daqui, e não
  // da lista do último render: o prazo trocado no campo grava no blur, que
  // dispara no mousedown do cabeçalho, e o clique não pode ordenar pelo valor
  // de antes (patchTemplate já pôs o valor novo no cache).
  const pacoteAgora = () => qc.getQueryData<DbActionTemplate[]>(['templates', catSel, subSel]) ?? templates;

  /**
   * Mostra a ordem nova na hora e põe a gravação na fila. `calc` nulo: nada a
   * gravar, só propagar. Se a gravação falhar, a fila chama o desfazer: a
   * ordem volta à de antes do clique (sem esperar a releitura, para o clique
   * seguinte não partir de uma ordem que não foi gravada) e `voltarSeta`
   * devolve a seta do cabeçalho. Devolve se gravou (ver ExtraDaOrdem).
   */
  const gravarOrdemDoPacote = (
    calc: CalcDaOrdem,
    erro: string,
    voltarSeta?: () => void,
    extra: ExtraDaOrdem = {},
  ): Promise<boolean> => new Promise((terminou) => {
    const cat = catSel, sub = subSel;
    const chave = ['templates', cat, sub];
    const antes = new Map((qc.getQueryData<DbActionTemplate[]>(chave) ?? []).map((t) => [t.id, t.sort_order]));
    if (calc) {
      void qc.cancelQueries({ queryKey: chave });
      qc.setQueryData<DbActionTemplate[]>(chave, (old) => (old ? aplicarOrdem(old, calc.nova) : old));
    }
    // Se chegou a vez desta gravação. A que a fila descarta (outra do mesmo
    // pacote falhou antes) só passa pelo desfazer.
    let rodou = false;
    void enfileirarOrdem(async () => {
      rodou = true;
      // O aviso do prazo que não gravou é de quem gravava o prazo.
      if (extra.depoisDe && !(await extra.depoisDe)) return false;
      try {
        if (calc) await updateTemplateOrder(calc.updates);
        await extra.inserir?.();
        terminou(true);
        return true;
      } catch (e) {
        // A releitura confere com o banco: com várias linhas, parte da
        // gravação pode ter entrado.
        qc.invalidateQueries({ queryKey: chave });
        toast.error((e as Error).message || erro);
        return false;
      }
    }, `pacote|${cat}|${sub}`, extra.inserir || extra.semDescer ? null : levarOrdemDoPacote(cat, sub), () => {
      qc.setQueryData<DbActionTemplate[]>(chave, (old) => (old ? aplicarOrdem(old, antes) : old));
      voltarSeta?.();
      // O único aviso era o erro da gravação anterior, e o diálogo já fechou.
      if (!rodou && extra.inserir) toast.error(ACAO_NOVA_DESCARTADA);
      terminou(false);
    });
  });

  const moverBlocoTpl = (bloco: string, dir: -1 | 1) => {
    const calc = moverBlocoCalc(pacoteAgora(), bloco, dir);
    if (!calc) return;
    gravarOrdemDoPacote(calc, 'Erro ao mover a etapa.');
  };

  // A seta de cada bloco: a última coluna clicada nele. A chave leva o pacote
  // para a seta não passar de um pacote para outro com o mesmo nome de etapa.
  const [ordemDoBlocoTpl, setOrdemDoBlocoTpl] = useState<Record<string, OrdenacaoDoBloco>>({});
  const chaveDaSetaTpl = (bloco: string) => `${catSel}|${subSel}|${bloco}`;
  const setaTpl = (bloco: string, colunaId: string) => {
    const o = ordemDoBlocoTpl[chaveDaSetaTpl(bloco)];
    return o?.colunaId === colunaId ? o.direcao : null;
  };

  /**
   * Clique no cabeçalho: ordena o bloco INTEIRO por esta coluna (não só o que
   * a busca deixou à mostra) e grava como a ordem do pacote. É uma foto: a
   * ordem não se refaz sozinha quando um prazo muda depois.
   */
  const ordenarBlocoTpl = (bloco: string, colunaId: string, personalizada?: ColunaPersonalizada) => {
    const chave = chaveDaSetaTpl(bloco);
    const setaAntes = ordemDoBlocoTpl[chave];
    const direcao = proximaDirecao(setaAntes ?? null, colunaId);
    setOrdemDoBlocoTpl((m) => ({ ...m, [chave]: { colunaId, direcao } }));
    // Gravação recusada: a seta volta a ser a de antes, senão o próximo clique
    // nesta coluna sairia na direção contrária à que o admin queria.
    const voltarSeta = () => setOrdemDoBlocoTpl((m) => {
      const n = { ...m };
      if (setaAntes) n[chave] = setaAntes; else delete n[chave];
      return n;
    });
    const lista = pacoteAgora();
    const doBloco = [...lista].sort((a, b) => a.sort_order - b.sort_order).filter((t) => t.category_key === bloco);
    const ids = ordenarAcoesDoModelo(doBloco, colunaId, direcao, personalizada).map((t) => t.id);
    gravarOrdemDoPacote(reordenarNoBloco(lista, (t) => t.category_key, bloco, ids), 'Erro ao ordenar a etapa.', voltarSeta);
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
        // propagate_trava_acao trava também a cópia das operações que usam o pacote.
        invalidarAcoesDeOperacao(qc);
        // O aviso nomeia a AÇÃO e conta onde ela está, não "ações": a primeira
        // versão dizia "vale para 104 ações já criadas" e dava a impressão de
        // que o clique tinha travado 104 ações diferentes. É a mesma ação, uma
        // em cada evento ou operação que já existe: o número de
        // propagate_trava_acao soma os eventos e as operações do pacote.
        const oQue = patch.editable !== undefined
          ? (editable ? 'liberada para edição' : 'travada')
          : (hideable ? 'liberada para ocultar' : 'marcada como obrigatória');
        toast.success(
          `"${t.what_to_do}" ficou ${oQue} também em ${n} `
          + `${n === 1 ? 'evento ou operação que já existe' : 'eventos e operações que já existem'}.`,
        );
      }
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar.');
      recarregarTemplates();
    }
  };

  /**
   * Texto e prazo gravam no blur. O cache recebe o valor ANTES da gravação:
   * o blur dispara no mousedown do cabeçalho, e o clique que vem logo depois
   * tem de ordenar pelo prazo novo, não pelo de antes. Sem releitura quando dá
   * certo (o cache já tem o valor): ela podia chegar no meio de uma gravação
   * de ordem e pintar a ordem velha. Quando falha, a releitura devolve o valor
   * do banco. Devolve se gravou.
   *
   * O banco leva o texto e o prazo novos aos eventos (e às operações que usam
   * o pacote) onde o campo ainda tem o valor antigo do modelo: onde o buffet
   * mudou, fica o dele.
   */
  const patchTemplate = async (id: string, patch: Partial<DbActionTemplate>): Promise<boolean> => {
    const chave = ['templates', catSel, subSel];
    void qc.cancelQueries({ queryKey: chave });
    qc.setQueryData<DbActionTemplate[]>(chave, (old) => old?.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    try {
      await updateTemplate(id, patch);
      avisarAcoesDosEventos(qc, { operacoes: true });
      return true;
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar.');
      recarregarTemplates();
      return false;
    }
  };

  /**
   * Prazo trocado no campo (grava ao sair dele, nunca enquanto digita): a ação
   * vai para o lugar do prazo novo no pacote, esteja a etapa toda em ordem de
   * entrega ou não. Fica onde está quando já cabe ali ou quando a seta do
   * cabeçalho está em outra coluna (moverPeloPrazo).
   *
   * Nos eventos que já existem quem leva o prazo é o banco: só onde o buffet
   * não mexeu no prazo, e lá a ação vai para o lugar do prazo novo na etapa
   * DELE (menos na etapa que o buffet ordenou por outra coluna). Por isso a
   * sequência do pacote não é propagada aqui (`semDescer`): ela levaria a
   * ação de lugar também onde o buffet ficou com o prazo dele.
   */
  const mudarPrazoTpl = (id: string, prazo: number | null) => {
    // A etapa ANTES da troca: patchTemplate já põe o prazo novo no cache.
    const lista = pacoteAgora();
    const bloco = lista.find((t) => t.id === id)?.category_key;
    const doBloco = [...lista].sort((a, b) => a.sort_order - b.sort_order).filter((t) => t.category_key === bloco);
    const ids = bloco === undefined
      ? null
      : moverPeloPrazo(doBloco, id, prazo, escolheuOutraOrdem(ordemDoBlocoTpl[chaveDaSetaTpl(bloco)]));
    const gravouPrazo = patchTemplate(id, { days_to_delivery: prazo });
    if (!ids || bloco === undefined) return;
    void gravarOrdemDoPacote(
      reordenarNoBloco(pacoteAgora(), (t) => t.category_key, bloco, ids),
      'Erro ao levar a ação ao lugar do prazo.',
      undefined,
      { depoisDe: gravouPrazo, semDescer: true },
    );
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

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Criar só libera preenchido. As checagens abaixo ficam como
  // rede de segurança.
  const faltaNovaCat = {
    categoria: modoCat === 'nova' ? !novaCatLabel.trim() : !catEscolhida,
    sub: !subNovaNome.trim(),
  };
  const novaCatIncompleta = faltaNovaCat.categoria || faltaNovaCat.sub;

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
          enfileirarOrdem={enfileirarOrdem}
          levarOrdem={levarOrdemDaSugestao(editando.id)}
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
            {/* Só aparece para quem tem a ordem própria guardada. O admin, que
                é quem usa esta tela, grava o padrão e nunca vê o botão. */}
            <BotaoOrdemPadrao visivel={ordemPersonalizada} onClick={voltarOrdemDaLista} />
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
            <InfoDica rotulo="Sobre o pacote" className="shrink-0">
              <p>Clique no cabeçalho de uma coluna para ordenar a etapa por ela. As setas da etapa mudam o lugar da etapa.</p>
              <p className="mt-2">
                A ação nova e o prazo mudado entram no lugar pelo prazo (o que vence antes no topo), mesmo numa etapa
                arrumada de outro jeito. Só a etapa com a seta do cabeçalho em outra coluna, ou na entrega ao contrário,
                fica como está e a ação nova vai para o fim dela. A seta vale até recarregar a página ou sair desta tela.
              </p>
              <p className="mt-2">
                O que muda aqui chega também aos eventos que já seguem este pacote e às operações que o usam:
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li>
                  a ação nova entra em cada evento no lugar do prazo dela (no fim da etapa que o buffet ordenou por
                  outra coluna);
                </li>
                <li>texto, prazo e nome da etapa mudam onde o buffet não mexeu. Onde ele mudou, fica o dele;</li>
                <li>
                  a ação excluída some onde ainda está pendente e o buffet não mexeu no texto, no prazo, na nota nem no
                  responsável. Nas outras ela fica;
                </li>
                <li>
                  a ordem das etapas é sempre a do pacote. A ordem que você dá às ações de uma etapa desce também, menos
                  onde o buffet ordenou a etapa do jeito dele. A ação nova e o prazo mudado vão para o lugar do prazo
                  mesmo ali, menos onde ele ordenou por outra coluna.
                </li>
              </ul>
              <p className="mt-2">
                O evento ou a operação que já passou e não tem mais nada pendente não recebe ação nova nem mudança de
                texto, prazo, etapa ou ordem.
              </p>
              <p className="mt-2">
                O evento que veio de um evento sugerido com ações próprias segue o evento sugerido, não o pacote. Para
                mudar esse evento, mude o evento sugerido.
              </p>
              <p className="mt-2">
                Trocar o valor padrão de uma coluna personalizada não muda o que já está nos eventos: vale para as ações
                que nascerem depois.
              </p>
            </InfoDica>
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
                    {/* Cada cabeçalho ordena ESTE bloco e grava como a ordem do
                        pacote, que desce para os eventos que já existem. A
                        seta é a do último clique neste bloco. */}
                    <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <ThArrastavel id="what_to_do" arrastar={SEM_ARRASTAR} className="px-2 py-2 font-semibold sm:px-4"
                        onOrdenar={() => ordenarBlocoTpl(bloco, 'what_to_do')} ordenacao={setaTpl(bloco, 'what_to_do')}>
                        O que fazer
                      </ThArrastavel>
                      {/* Colunas personalizadas: aqui se escolhe o valor com que
                          a ação já nasce no evento. */}
                      {(colunasPadraoPorBloco[bloco] ?? []).map((c) => (
                        <ThArrastavel key={c.id} id={c.id} arrastar={SEM_ARRASTAR}
                          className="w-32 overflow-hidden px-1 py-2 font-semibold sm:w-52 sm:px-2"
                          onOrdenar={() => ordenarBlocoTpl(bloco, c.id, c)} ordenacao={setaTpl(bloco, c.id)}>
                          {/* O limite deixa lugar para a seta: sem ele, o nome
                              comprido empurrava a seta para fora da coluna. */}
                          <span className="block max-w-[6.25rem] truncate sm:max-w-[11rem]"
                            title="Valor com que a ação já nasce nos próximos eventos. O buffet pode trocar dentro do evento.">
                            {c.label}
                          </span>
                        </ThArrastavel>
                      ))}
                      <ThArrastavel id="dias" arrastar={SEM_ARRASTAR}
                        className={`${SETA_SO_ATIVA_NO_CELULAR} w-[52px] px-1 py-2 text-center text-[10px] font-semibold sm:w-20 sm:px-2 sm:text-[11px]`}
                        onOrdenar={() => ordenarBlocoTpl(bloco, 'dias')} ordenacao={setaTpl(bloco, 'dias')}>
                        <span title="Quantos dias antes do evento esta ação deve estar pronta. Número negativo: dias depois do evento. Ordenar pela entrega põe primeiro o que vence antes.">Entrega</span>
                      </ThArrastavel>
                      {/* Duas permissões do usuário sobre a ação do método:
                          mexer no texto e tirar do checklist. */}
                      <ThArrastavel id="editable" arrastar={SEM_ARRASTAR}
                        className={`${SETA_SO_ATIVA_NO_CELULAR} w-[48px] px-1 py-2 text-center text-[10px] font-semibold sm:w-[88px] sm:px-2 sm:text-[11px]`}
                        onOrdenar={() => ordenarBlocoTpl(bloco, 'editable')} ordenacao={setaTpl(bloco, 'editable')}>
                        Editar
                      </ThArrastavel>
                      <ThArrastavel id="hideable" arrastar={SEM_ARRASTAR}
                        className={`${SETA_SO_ATIVA_NO_CELULAR} w-[52px] px-1 py-2 text-center text-[10px] font-semibold sm:w-[88px] sm:px-2 sm:text-[11px]`}
                        onOrdenar={() => ordenarBlocoTpl(bloco, 'hideable')} ordenacao={setaTpl(bloco, 'hideable')}>
                        Ocultar
                      </ThArrastavel>
                      <th className="w-14 px-0 py-2 text-right sm:w-[72px] sm:px-2"></th>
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
                            onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== t.days_to_delivery) mudarPrazoTpl(t.id, v); }}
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
                          <div className="flex items-center justify-end">
                            {podeDuplicar(t.what_to_do) && (
                              <BotaoDuplicarAcao onClick={() => void duplicarTemplate(t)} disabled={duplicandoTpl.gravando(t.id)} />
                            )}
                            <button onClick={() => setDeleteTplTarget(t)} title="Excluir ação padrão"
                              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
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
        title={`Excluir "${suggNaConfirmacao?.name ?? ''}" para todos os usuários?`}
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
        description={textoExcluirAcao(tplNaConfirmacao?.what_to_do ?? '', ALCANCE_DO_PACOTE)}
        onConfirm={excluirTemplate}
        confirmLabel="Excluir"
        destrutiva
      />
      <ConfirmDialog
        open={!!deleteTplBlockTarget}
        onOpenChange={(o) => !o && setDeleteTplBlockTarget(null)}
        title="Excluir etapa inteira do pacote?"
        description={textoExcluirEtapa(blocoTplNaConfirmacao ?? '', ALCANCE_DO_PACOTE)}
        onConfirm={excluirBlocoTpl}
        confirmLabel="Excluir"
        destrutiva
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
          {/* Pedido da dona, 16/10/2026: etapa e ação vazias ficam com a borda
              vermelha desde a abertura; o Adicionar já só liberava preenchido. */}
          {!tplDlgEtapaFixa && (
            <ComboboxBusca
              value={tplDlgEtapa} onChange={setTplDlgEtapa} options={etapasNovaOpcoes} maxLength={80}
              placeholder="Escolher etapa..." searchPlaceholder="Buscar ou digitar a etapa..."
              emptyLabel="Digite o nome da etapa para criar."
              className={cn(!tplDlgEtapa.trim() && '!border-destructive')}
            />
          )}
          <ComboboxBusca
            value={tplDlgAcao} onChange={setTplDlgAcao} options={acoesTplOpcoes} maxLength={200}
            placeholder="Escolher ou descrever a ação..." searchPlaceholder="Buscar ou digitar a ação..."
            emptyLabel="Digite a ação para criar."
            className={cn(!tplDlgAcao.trim() && '!border-destructive')}
          />
          <div className="w-36">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Entrega (dias antes)</label>
            <Input type="number" value={tplDlgDias} onChange={(e) => setTplDlgDias(e.target.value)} placeholder="30" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setTplDlgOpen(false)}>Cancelar</Button>
            <Button disabled={!tplDlgEtapa.trim() || !tplDlgAcao.trim()} onClick={handleAddTemplate}
              title={!tplDlgEtapa.trim() || !tplDlgAcao.trim() ? 'Preencha os campos com borda vermelha' : undefined}>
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
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Categoria *</label>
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
                    className={cn(faltaNovaCat.categoria && '!border-destructive')}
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
                    placeholder="Nome da categoria (ex.: Ações de parcerias)" maxLength={60}
                    className={cn('min-w-0 flex-1', faltaNovaCat.categoria && '!border-destructive')}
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
                className={cn(faltaNovaCat.sub && '!border-destructive')}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!novaCatIncompleta) criarCategoriaESub(); } }}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setDlgNovaCat(false)}>Cancelar</Button>
            <Button onClick={criarCategoriaESub} disabled={criandoCat || novaCatIncompleta}
              title={novaCatIncompleta && !criandoCat ? 'Preencha os campos com borda vermelha' : undefined}>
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
  s, categorias, onAlternarVisivel, onBack, enfileirarOrdem, levarOrdem,
}: {
  s: DbSuggestedEvent;
  categorias: Record<string, EventCategoryDef>;
  /** Publica ou tira o evento dos calendários — a mesma ação da lista. */
  onAlternarVisivel: (s: DbSuggestedEvent) => Promise<void>;
  onBack: () => void;
  /** A fila de ordem da tela (a mesma do pacote): um clique por vez, uma propagação por rajada. */
  enfileirarOrdem: FilaDaOrdem;
  /** Leva a ordem deste evento sugerido aos calendários que já têm o evento. */
  levarOrdem: () => Promise<void>;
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
  // A ação pede confirmação antes de sair: a exclusão chega aos calendários
  // que já têm o evento (ver excluirAcao).
  const [deleteAcaoTarget, setDeleteAcaoTarget] = useState<DbSuggestedEventAction | null>(null);
  // O texto das confirmações sai destes, que não se limpam ao fechar (useUltimoAlvo).
  const blocoNaConfirmacao = useUltimoAlvo(deleteBlockTarget);
  const acaoNaConfirmacao = useUltimoAlvo(deleteAcaoTarget);
  // A data nova muda os calendários dos buffets: pergunta antes de gravar (ver salvarDados).
  const [confirmarData, setConfirmarData] = useState(false);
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
  //
  // As ações importadas descem pelo banco: os calendários que já têm o evento
  // passam a seguir as ações dele (até aqui seguiam o pacote). Categoria sem
  // pacote não é erro (devolve 0); o erro que chega aqui é de verdade (rede,
  // permissão, o banco recusou) e era engolido, com a tela parada em
  // "Montando a sequência" para sempre.
  //
  // Só com a categoria GRAVADA, a de quando o editor abriu: antes bastava
  // escolher a categoria no seletor, sem "Salvar dados", e o pacote dela ia
  // para todos os calendários do evento sem o admin pedir. Com a categoria
  // escolhida e não gravada, quem traz o pacote é o botão "Importar pacote da
  // categoria", que é um pedido.
  const autoImportou = useRef(false);
  const catGravada = s.event_category ?? '', subGravada = s.event_subcategory ?? '';
  useEffect(() => {
    if (!isFetched || autoImportou.current) return;
    if (acoes.length > 0) { autoImportou.current = true; return; }
    if (!catGravada || !subGravada) return;
    autoImportou.current = true;
    importCategoryPackToSuggestion({ ...s, event_category: catGravada, event_subcategory: subGravada })
      .then((n) => {
        if (n === 0) return;
        recarregar();
        avisarAcoesDosEventos(qc);
        toast.success(textoDoPacoteImportado(n));
      })
      .catch((e) => {
        const motivo = (e as Error)?.message;
        toast.error(motivo
          ? `Não foi possível trazer o pacote da categoria: ${motivo}`
          : 'Não foi possível trazer o pacote da categoria.');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFetched, acoes.length, catGravada, subGravada]);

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

  /**
   * A DATA desce: o banco leva a data nova aos calendários que já têm o evento
   * e ainda estavam na data antiga, e recalcula as entregas por ela
   * (modelo_data_dos_eventos, 20261006220000). Onde o buffet trocou a data do
   * evento, fica a dele. Nome, potencial, categoria e orientação continuam
   * valendo só para as próximas publicações. `dataSalva`: a data que o banco
   * tem agora, para o segundo "Salvar" sem trocar a data não dizer que ela
   * desceu de novo.
   *
   * Com a data nova, pergunta antes: ela muda a data e recalcula as entregas
   * em todos os calendários que têm o evento, e isso não se desfaz com um
   * clique. O buffet que já tem outro evento com este nome na data nova fica
   * de fora (o banco pula e avisa no log), e a confirmação diz isso.
   */
  const dataSalva = useRef(s.event_date);
  const salvarDados = () => {
    if (!nome.trim() || !data) { toast.error('Preencha nome e data.'); return; }
    if (data !== dataSalva.current) { setConfirmarData(true); return; }
    void gravarDados();
  };
  const gravarDados = async () => {
    setSalvando(true);
    try {
      await updateSuggestedEvent(s.id, {
        name: nome.trim(), event_date: data, sales_potential: potencial,
        event_category: cat || null, event_subcategory: sub || null,
        suggestion: orientacao.trim() || null,
      });
      const dataMudou = data !== dataSalva.current;
      dataSalva.current = data;
      if (dataMudou) {
        avisarAcoesDosEventos(qc, { lista: true });
        toast.success(
          'Dados salvos. A data nova chega também aos calendários que já têm o evento, menos onde o buffet trocou a '
          + 'data, onde já tem outro evento com este nome na data nova e onde o evento já passou sem nada pendente.',
        );
      } else {
        toast.success('Dados salvos. Valem para as próximas publicações e para usuários novos.');
      }
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  };

  /**
   * A ação nova entra no lugar dela (mesma regra do pacote, ver
   * handleAddTemplate): pelo prazo em qualquer etapa, no fim da etapa com a
   * seta do cabeçalho em outra coluna, e etapa nova no fim do evento. Pela
   * fila da ordem e sem a propagação da ordem: a ação com texto chega aos
   * calendários que já têm o evento pelo banco, no lugar do prazo de cada um.
   * A sem texto ("Nova etapa") desce quando ganhar um. Devolve se gravou.
   *
   * `copia`: o "Duplicar" da linha (ver duplicarAcao), que entra logo abaixo
   * da original em vez de no lugar do prazo.
   */
  const addAcaoNoBloco = async (
    bloco: string, texto = '', dias: number | null = 30, copia?: CopiaDaAcao,
  ): Promise<boolean> => {
    const lista = acoesAgora();
    const doBloco = [...lista].sort((a, b) => a.sort_order - b.sort_order).filter((a) => a.category_key === bloco);
    const vaga = encaixarAcaoNova(lista, (a) => a.category_key, bloco, copia
      ? posicaoAbaixoDe(doBloco, copia.abaixoDe)
      : posicaoDaAcaoNova(doBloco.map((a) => a.days_to_delivery), dias, escolheuOutraOrdem(ordemDoBloco[bloco])));
    const gravou = await gravarOrdem(
      vaga.updates.length ? { updates: vaga.updates, nova: vaga.nova } : null,
      copia ? 'Erro ao duplicar.' : 'Erro ao adicionar.',
      undefined,
      {
        inserir: async () => {
          const nova = await addSuggestedEventAction({
            suggested_event_id: s.id, category_key: bloco, what_to_do: texto,
            days_to_delivery: dias, sort_order: vaga.sort_order, editable: copia?.editable ?? true,
          });
          // Direto no cache, sem releitura no meio da fila (ver handleAddTemplate).
          qc.setQueryData<DbSuggestedEventAction[]>(['sugg-actions', s.id], (old) =>
            aplicarOrdem([...(old ?? []).filter((a) => a.id !== nova.id), nova], new Map()));
        },
      },
    );
    if (gravou) {
      qc.invalidateQueries({ queryKey: ['action-catalog'] });
      if (texto.trim()) avisarAcoesDosEventos(qc);
    }
    return gravou;
  };

  // Confirma o diálogo de nova ação do bloco.
  const criarAcao = async () => {
    if (!acaoBloco || !novaAcao.trim()) return;
    const bloco = acaoBloco, texto = novaAcao.trim();
    const dias = novaAcaoDias.trim() === '' ? null : Number(novaAcaoDias);
    setAcaoBloco(null); setNovaAcao(''); setNovaAcaoDias('30');
    if (await addAcaoNoBloco(bloco, texto, dias)) {
      toast.success(`Ação adicionada em "${bloco}". Chega também aos calendários que já têm este evento.`);
    }
  };

  /**
   * "Duplicar" de uma ação deste evento sugerido: a cópia entra logo abaixo da
   * original, com o prazo, a etapa e o "Editar" dela, e o texto com "(cópia)"
   * (o motivo está em duplicar-acao.ts). A tabela daqui não tem "Ocultar" nem
   * valores de coluna personalizada, então não há o que copiar deles. Chega
   * aos calendários que já têm o evento pelo banco, como qualquer ação nova
   * com texto. A original sai do cache (ver duplicarTemplate).
   */
  const duplicando = useLinhasDuplicando();
  const duplicarAcao = (a: DbSuggestedEventAction) => duplicando.duplicar(a.id, async () => {
    const lista = acoesAgora();
    const original = lista.find((x) => x.id === a.id) ?? a;
    if (!podeDuplicar(original.what_to_do)) return;
    const bloco = original.category_key;
    const texto = textoDaCopia(original.what_to_do,
      lista.filter((x) => x.category_key === bloco).map((x) => x.what_to_do));
    const gravou = await addAcaoNoBloco(bloco, texto, original.days_to_delivery, {
      abaixoDe: original.id, editable: original.editable,
    });
    if (gravou) toast.success('Ação duplicada. Chega também aos calendários que já têm este evento.');
  });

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
      // O banco renomeia a etapa nos calendários onde ela ainda tem o nome antigo.
      avisarAcoesDosEventos(qc);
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
      // O banco tira dos calendários as ações da etapa que ainda estavam pendentes.
      avisarAcoesDosEventos(qc);
      toast.success('Etapa excluída.');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir a etapa.');
    }
  };

  /**
   * Antes a lixeira apagava sem perguntar: valia só para as próximas
   * publicações. Agora a exclusão chega aos calendários que já têm o evento
   * (sai a cópia pendente em que o buffet não mexeu), então toda ação pede
   * confirmação, a sem descrição também: o publicar copia a linha vazia da
   * "Nova etapa" para os calendários novos, e o banco apaga essas cópias
   * pendentes quando ela sai daqui.
   */
  const pedirExclusaoDaAcao = (a: DbSuggestedEventAction) => setDeleteAcaoTarget(a);
  const excluirAcao = async (a: DbSuggestedEventAction) => {
    try {
      await deleteSuggestedEventAction(a.id);
      avisarAcoesDosEventos(qc);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir a ação.');
    } finally {
      recarregar();
    }
  };

  // As ações como estão no cache AGORA (mesmo motivo de `pacoteAgora`: o
  // prazo que grava no blur já está no cache quando o clique chega).
  const acoesAgora = () => qc.getQueryData<DbSuggestedEventAction[]>(['sugg-actions', s.id]) ?? acoes;

  /**
   * Mostra a ordem nova na hora e põe a gravação na fila; no fim da rajada a
   * ordem desce para os calendários que já têm este evento (menos nas etapas
   * que o buffet ordenou). `calc` nulo: nada a gravar, só propagar. Se a
   * gravação falhar, a ordem e a seta voltam às de antes do clique (o
   * desfazer que a fila chama). Devolve se gravou (ver ExtraDaOrdem).
   */
  const gravarOrdem = (
    calc: CalcDaOrdem,
    erro: string,
    voltarSeta?: () => void,
    extra: ExtraDaOrdem = {},
  ): Promise<boolean> => new Promise((terminou) => {
    const chave = ['sugg-actions', s.id];
    const antes = new Map((qc.getQueryData<DbSuggestedEventAction[]>(chave) ?? []).map((a) => [a.id, a.sort_order]));
    if (calc) {
      void qc.cancelQueries({ queryKey: chave });
      qc.setQueryData<DbSuggestedEventAction[]>(chave, (old) => (old ? aplicarOrdem(old, calc.nova) : old));
    }
    // Se chegou a vez desta gravação (ver gravarOrdemDoPacote).
    let rodou = false;
    void enfileirarOrdem(async () => {
      rodou = true;
      // O aviso do prazo que não gravou é de quem gravava o prazo.
      if (extra.depoisDe && !(await extra.depoisDe)) return false;
      try {
        if (calc) await updateSuggestedActionOrder(calc.updates);
        await extra.inserir?.();
        terminou(true);
        return true;
      } catch (e) {
        recarregar();
        toast.error((e as Error).message || erro);
        return false;
      }
    }, `sugestao|${s.id}`, extra.inserir || extra.semDescer ? null : levarOrdem, () => {
      qc.setQueryData<DbSuggestedEventAction[]>(chave, (old) => (old ? aplicarOrdem(old, antes) : old));
      voltarSeta?.();
      if (!rodou && extra.inserir) toast.error(ACAO_NOVA_DESCARTADA);
      terminou(false);
    });
  });

  const moverBloco = (bloco: string, dir: -1 | 1) => {
    const calc = moverBlocoCalc(acoesAgora(), bloco, dir);
    if (!calc) return;
    gravarOrdem(calc, 'Erro ao mover a etapa.');
  };

  // A seta de cada bloco: a última coluna clicada nele.
  const [ordemDoBloco, setOrdemDoBloco] = useState<Record<string, OrdenacaoDoBloco>>({});
  const seta = (bloco: string, colunaId: string) =>
    (ordemDoBloco[bloco]?.colunaId === colunaId ? ordemDoBloco[bloco].direcao : null);

  /** Clique no cabeçalho: ordena o bloco por esta coluna e grava (uma foto, não ordem viva). */
  const ordenarBloco = (bloco: string, colunaId: string) => {
    const setaAntes = ordemDoBloco[bloco];
    const direcao = proximaDirecao(setaAntes ?? null, colunaId);
    setOrdemDoBloco((m) => ({ ...m, [bloco]: { colunaId, direcao } }));
    const voltarSeta = () => setOrdemDoBloco((m) => {
      const n = { ...m };
      if (setaAntes) n[bloco] = setaAntes; else delete n[bloco];
      return n;
    });
    const lista = acoesAgora();
    const doBloco = [...lista].sort((a, b) => a.sort_order - b.sort_order).filter((a) => a.category_key === bloco);
    const ids = ordenarAcoesDoModelo(doBloco, colunaId, direcao).map((a) => a.id);
    gravarOrdem(reordenarNoBloco(lista, (a) => a.category_key, bloco, ids), 'Erro ao ordenar a etapa.', voltarSeta);
  };

  // Valor no cache antes da gravação, como em patchTemplate: o clique no
  // cabeçalho logo depois do blur ordena pelo valor novo, e a falta de
  // releitura no acerto não pinta a ordem velha no meio de uma gravação.
  // Texto, prazo e etapa descem pelo banco onde o buffet não mexeu; o
  // "Editar" deste evento sugerido não desce (não há gatilho para ele).
  const patchAcao = async (
    id: string,
    patch: Partial<{ category_key: string; what_to_do: string; days_to_delivery: number | null; editable: boolean }>,
  ): Promise<boolean> => {
    const chave = ['sugg-actions', s.id];
    void qc.cancelQueries({ queryKey: chave });
    qc.setQueryData<DbSuggestedEventAction[]>(chave, (old) => old?.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    try {
      await updateSuggestedEventAction(id, patch);
      if ('what_to_do' in patch || 'days_to_delivery' in patch || 'category_key' in patch) avisarAcoesDosEventos(qc);
      return true;
    } catch (e) { toast.error((e as Error).message || 'Erro ao salvar.'); recarregar(); return false; }
  };

  // Prazo trocado no campo: mesma regra de mudarPrazoTpl (a ação vai ao lugar
  // do prazo novo neste evento sugerido, em qualquer etapa sem a seta em outra
  // coluna). Nos calendários quem leva o prazo e o lugar dele é o banco, só
  // onde o buffet não mexeu no prazo; por isso a sequência daqui não desce.
  const mudarPrazo = (id: string, prazo: number | null) => {
    const lista = acoesAgora();
    const bloco = lista.find((a) => a.id === id)?.category_key;
    const doBloco = [...lista].sort((a, b) => a.sort_order - b.sort_order).filter((a) => a.category_key === bloco);
    const ids = bloco === undefined ? null : moverPeloPrazo(doBloco, id, prazo, escolheuOutraOrdem(ordemDoBloco[bloco]));
    const gravouPrazo = patchAcao(id, { days_to_delivery: prazo });
    if (!ids || bloco === undefined) return;
    void gravarOrdem(
      reordenarNoBloco(acoesAgora(), (a) => a.category_key, bloco, ids),
      'Erro ao levar a ação ao lugar do prazo.',
      undefined,
      { depoisDe: gravouPrazo, semDescer: true },
    );
  };

  const importarPacote = async () => {
    setImportando(true);
    try {
      const n = await importCategoryPackToSuggestion({ ...s, event_category: cat || null, event_subcategory: sub || null });
      if (n === 0) toast.error('Nada para importar. Escolha categoria e subcategoria com pacote.');
      else {
        // Os calendários que já têm o evento passam a seguir estas ações.
        avisarAcoesDosEventos(qc);
        toast.success(textoDoPacoteImportado(n));
      }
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
            <p>
              A data nova chega também aos calendários que já têm este evento e as entregas das ações são recalculadas
              por ela. Onde o buffet trocou a data do evento ou já tem outro evento com este nome na data nova, fica a
              dele. O evento que já passou e não tem mais nada pendente também fica com a data dele.
            </p>
            <p className="mt-2">
              Nome, potencial, categoria e orientação valem para as próximas publicações e para usuários novos.
            </p>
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
                <p>Clique no cabeçalho de uma coluna para ordenar a etapa por ela. As setas da etapa mudam o lugar da etapa.</p>
                <p className="mt-2">
                  A ação nova e o prazo mudado entram no lugar pelo prazo (o que vence antes no topo), mesmo numa etapa
                  arrumada de outro jeito. Só a etapa com a seta do cabeçalho em outra coluna, ou na entrega ao
                  contrário, fica como está e a ação nova vai para o fim dela. A seta vale até recarregar a página ou
                  sair desta tela.
                </p>
                <p className="mt-2">O que muda aqui chega também aos calendários que já têm este evento:</p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li>
                    a ação nova entra em cada calendário no lugar do prazo dela (no fim da etapa que o buffet ordenou
                    por outra coluna);
                  </li>
                  <li>texto, prazo e nome da etapa mudam onde o buffet não mexeu. Onde ele mudou, fica o dele;</li>
                  <li>
                    a ação excluída some onde ainda está pendente e o buffet não mexeu no texto, no prazo, na nota nem
                    no responsável. Nas outras ela fica;
                  </li>
                  <li>
                    a ordem das etapas é sempre a deste evento. A ordem que você dá às ações de uma etapa desce também,
                    menos onde o buffet ordenou a etapa do jeito dele. A ação nova e o prazo mudado vão para o lugar do
                    prazo mesmo ali, menos onde ele ordenou por outra coluna.
                  </li>
                </ul>
                <p className="mt-2">
                  O calendário em que o evento já passou e não tem mais nada pendente não recebe ação nova nem mudança
                  de texto, prazo, etapa ou ordem.
                </p>
                <p className="mt-2">O cadeado de "Editar" vale para as próximas publicações.</p>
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

        {/* "Montando" só com a categoria gravada na tela: é a única que a
            importação sozinha usa. A escolhida e não gravada vem pelo botão. */}
        {acoes.length === 0 && (
          catGravada && subGravada && cat === catGravada && sub === subGravada ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              Montando a sequência a partir do pacote da categoria... Se nada aparecer, a categoria
              ainda não tem pacote. Crie as etapas aqui ou monte o pacote na aba "Ações padrão".
            </p>
          ) : (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              Escolha a <strong>categoria e a subcategoria</strong> acima e clique em "Importar pacote da categoria"
              para trazer o pacote pronto, ou crie as etapas manualmente com o botão "Nova etapa".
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
                  {/* Cada cabeçalho ordena ESTE bloco e grava como a ordem do
                      evento sugerido, que desce para os calendários que já têm
                      o evento. */}
                  <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <ThArrastavel id="what_to_do" arrastar={SEM_ARRASTAR} className="px-4 py-2"
                      onOrdenar={() => ordenarBloco(bloco, 'what_to_do')} ordenacao={seta(bloco, 'what_to_do')}>
                      O que fazer
                    </ThArrastavel>
                    <ThArrastavel id="dias" arrastar={SEM_ARRASTAR} className="w-24 px-4 py-2 text-center"
                      onOrdenar={() => ordenarBloco(bloco, 'dias')} ordenacao={seta(bloco, 'dias')}>
                      <span title="Quantos dias antes do evento esta ação deve estar pronta. Ordenar pela entrega põe primeiro o que vence antes.">Entrega</span>
                    </ThArrastavel>
                    {/* "Editar", e não "Usuário pode editar?": o rótulo comprido
                        quebrava em duas linhas e engordava o cabeçalho. Quem
                        responde a pergunta é a própria linha, que já diz
                        "Editável" ou "Travada" ao lado do interruptor. */}
                    <ThArrastavel id="editable" arrastar={SEM_ARRASTAR} className="w-32 px-4 py-2"
                      onOrdenar={() => ordenarBloco(bloco, 'editable')} ordenacao={seta(bloco, 'editable')}>
                      Editar
                    </ThArrastavel>
                    <th className="w-14 px-0 py-2 text-right sm:w-24 sm:px-4"></th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((a) => (
                    <tr key={a.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                      <td className="px-4 py-1.5">
                        <input defaultValue={a.what_to_do} maxLength={200} placeholder="Insira a ação…"
                          onBlur={(e) => {
                            const v = e.target.value.trim();
                            // Texto apagado não grava (ver SEM_DESCRICAO): o campo volta ao gravado.
                            if (!v) {
                              e.target.value = a.what_to_do;
                              if (a.what_to_do.trim()) toast.error(SEM_DESCRICAO);
                              return;
                            }
                            if (v !== a.what_to_do) patchAcao(a.id, { what_to_do: v });
                          }}
                          className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground transition-colors placeholder:text-muted-foreground/40 hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none" />
                      </td>
                      <td className="px-4 py-1.5 text-center">
                        <input type="number" defaultValue={a.days_to_delivery ?? ''}
                          onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== a.days_to_delivery) mudarPrazo(a.id, v); }}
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
                        <div className="flex items-center justify-end">
                          {podeDuplicar(a.what_to_do) && (
                            <BotaoDuplicarAcao onClick={() => void duplicarAcao(a)} disabled={duplicando.gravando(a.id)} />
                          )}
                          <button onClick={() => pedirExclusaoDaAcao(a)} title="Excluir ação"
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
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
          {/* Pedido da dona, 16/10/2026: a ação vazia fica com a borda vermelha
              desde a abertura; o botão já só liberava preenchido. */}
          <ComboboxBusca
            value={novaAcao} onChange={setNovaAcao} options={acoesOpcoes} maxLength={200}
            placeholder="Escolher ou descrever a ação..." searchPlaceholder="Buscar ou digitar a ação..."
            emptyLabel="Digite a ação para criar."
            className={cn(!novaAcao.trim() && '!border-destructive')}
          />
          <div className="w-36">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Entrega (dias antes)</label>
            <Input type="number" value={novaAcaoDias} onChange={(e) => setNovaAcaoDias(e.target.value)} placeholder="30" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAcaoBloco(null)}>Cancelar</Button>
            <Button disabled={!novaAcao.trim()} onClick={criarAcao}
              title={!novaAcao.trim() ? 'Preencha os campos com borda vermelha' : undefined}>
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
            className={cn(!novaEtapa.trim() && '!border-destructive')}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNovaEtapaOpen(false)}>Cancelar</Button>
            <Button
              disabled={!novaEtapa.trim()}
              title={!novaEtapa.trim() ? 'Preencha os campos com borda vermelha' : undefined}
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
        description={textoExcluirEtapa(blocoNaConfirmacao ?? '', ALCANCE_DA_SUGESTAO)}
        onConfirm={excluirBloco}
        confirmLabel="Excluir"
        destrutiva
      />
      <ConfirmDialog
        open={!!deleteAcaoTarget}
        onOpenChange={(o) => !o && setDeleteAcaoTarget(null)}
        title="Excluir ação?"
        description={textoExcluirAcao(acaoNaConfirmacao?.what_to_do ?? '', ALCANCE_DA_SUGESTAO)}
        onConfirm={() => { if (deleteAcaoTarget) void excluirAcao(deleteAcaoTarget); }}
        confirmLabel="Excluir"
        destrutiva
      />
      <ConfirmDialog
        open={confirmarData}
        onOpenChange={setConfirmarData}
        title="Mudar a data do evento?"
        description={
          'A data muda também nos calendários que já têm este evento e as entregas das ações são recalculadas por ela.\n\n'
          + 'Onde o buffet trocou a data do evento ou já tem outro evento com este nome na data nova, fica a dele. '
          + 'O evento que já passou e não tem mais nada pendente também fica com a data dele.'
        }
        onConfirm={() => { void gravarDados(); }}
        confirmLabel="Salvar e mudar a data"
      />
    </div>
  );
}
