// Editar ações de eventos (SÓ ADMIN) — o padrão de cada tipo de operação.
//
// Mesma estrutura da aba "Ações padrão" de Editar ações de vendas: escolhe-se o
// TIPO no topo, e abaixo vêm as ETAPAS (blocos) com suas ações — o que fazer,
// dias p/ entrega e se o usuário pode editar aquele texto. É este pacote que
// toda operação nova daquele tipo recebe pronto.
//
// Texto e prazo valem para operações NOVAS; as já criadas não são tocadas. A
// TRAVA é a exceção: virar o cadeado alcança também as operações já abertas —
// trava que não vale para o que já existe não protege o método.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-is-admin';
import {
  getTipos, updateTipo, deleteTipo,
  getTemplates, getTemplateCountsPorTipo, addTemplate, updateTemplate, deleteTemplate,
  propagarTravaDaOperacao, ehTipoDeDegustacao,
  renameBloco, deleteBloco, moverBloco, CORES_SUGERIDAS, COR_TIPO_PADRAO,
  type OperacaoTemplate,
} from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import TipoPicker from '@/components/operacoes/TipoPicker';
import InfoDica from '@/components/InfoDica';
import ColunasPersonalizadasDialog from '@/components/ColunasPersonalizadasDialog';
import {
  colunasDaEtapa, colunaDeUmEvento, listarColunas, renomearEtapaNasColunasDoEvento,
  type ColunaPersonalizada, type EventoDaColuna,
} from '@/lib/colunas-store';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Plus, Trash2, Lock, LockOpen, Eye, EyeOff, ChevronUp, ChevronDown, Search, X, Palette, Columns3,
} from 'lucide-react';

// Busca tolerante: ignora acento e caixa.
const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

function CampoBusca({ value, onChange, placeholder, className = '' }: {
  value: string; onChange: (v: string) => void; placeholder: string; className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="glass-input w-full rounded-lg py-2 pl-9 pr-8 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      {value && (
        <button onClick={() => onChange('')} title="Limpar busca"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Fora do componente para ter identidade ESTÁVEL entre renders. O valor padrão
 * do `useQuery` é avaliado a cada render: com `[]` ali, enquanto a consulta
 * estava desligada (tipos ainda carregando) cada render criava uma lista nova,
 * o efeito que copia para o estado local disparava, gravava, renderizava de
 * novo, e o React acusava "Maximum update depth exceeded". Mesma correção do
 * `SEM_ACOES` em OperacaoDetalhePage.
 */
const SEM_TEMPLATES: OperacaoTemplate[] = [];

export default function EditarAcoesEventosPage() {
  const { isAdmin, loading } = useIsAdmin();
  const qc = useQueryClient();

  const [tipoSel, setTipoSel] = useState('');
  const [busca, setBusca] = useState('');
  const [excluirTipoAberto, setExcluirTipoAberto] = useState(false);
  const [novaEtapaAberta, setNovaEtapaAberta] = useState(false);
  const [excluirEtapa, setExcluirEtapa] = useState<string | null>(null);
  const [excluirTpl, setExcluirTpl] = useState<OperacaoTemplate | null>(null);
  // Colunas personalizadas DESTE tipo de evento (ver o editor de campanhas).
  const [colunaDlg, setColunaDlg] = useState<{ bloco: string | null; coluna: ColunaPersonalizada | null } | null>(null);
  const { data: colunasCatalogo = [] } = useQuery({
    queryKey: ['acao-colunas'], enabled: isAdmin, staleTime: 5 * 60_000, queryFn: () => listarColunas(),
  });

  const { data: todosOsTipos = [] } = useQuery({ queryKey: ['operacao-tipos'], enabled: isAdmin, queryFn: () => getTipos(false) });
  // Os tipos de degustação não se editam aqui: o checklist deles é o pacote
  // das Ações padrão do Calendário (Relacionamento), copiado pelo banco quando
  // a operação nasce. Um padrão montado aqui nunca seria usado, e o banco não
  // deixa excluir nem desativar esses tipos.
  const tipos = useMemo(() => todosOsTipos.filter((x) => !ehTipoDeDegustacao(x.key)), [todosOsTipos]);
  const temDegustacao = todosOsTipos.length > tipos.length;
  const { data: counts = {} } = useQuery({ queryKey: ['operacao-tpl-counts'], enabled: isAdmin, queryFn: getTemplateCountsPorTipo });
  const tipoAtivo = tipoSel || tipos[0]?.key || '';
  const { data: templatesServidor = SEM_TEMPLATES } = useQuery({
    queryKey: ['operacao-templates', tipoAtivo],
    enabled: isAdmin && !!tipoAtivo,
    queryFn: () => getTemplates(tipoAtivo),
  });

  // Cópia local para a edição na linha responder na hora.
  const [templates, setTemplates] = useState<OperacaoTemplate[]>([]);
  useEffect(() => { setTemplates(templatesServidor); }, [templatesServidor]);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const q = normalizar(busca.trim());
  const visiveis = useMemo(
    () => (q ? templates.filter((t) => normalizar(`${t.bloco} ${t.what_to_do}`).includes(q)) : templates),
    [templates, q],
  );

  // Ordem das etapas: a do menor sort_order de cada bloco.
  const blocos = useMemo(() => {
    const mapa = new Map<string, OperacaoTemplate[]>();
    [...visiveis].sort((a, b) => a.sort_order - b.sort_order)
      .forEach((t) => (mapa.get(t.bloco) ?? mapa.set(t.bloco, []).get(t.bloco)!).push(t));
    return [...mapa.entries()];
  }, [visiveis]);
  const ordemBlocos = useMemo(() => {
    const nomes: string[] = [];
    [...templates].sort((a, b) => a.sort_order - b.sort_order)
      .forEach((t) => { if (!nomes.includes(t.bloco)) nomes.push(t.bloco); });
    return nomes;
  }, [templates]);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['operacao-templates', tipoAtivo] });
    qc.invalidateQueries({ queryKey: ['operacao-tpl-counts'] });
  };
  const recarregarTipos = () => qc.invalidateQueries({ queryKey: ['operacao-tipos'] });

  const rodar = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message || 'Erro');
    }
  };

  /** Edita a linha na tela e grava com folga (texto e número). */
  const mudar = (t: OperacaoTemplate, campo: 'what_to_do' | 'days_to_delivery', valor: string | number | null) => {
    setTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, [campo]: valor } as OperacaoTemplate : x)));
    const chave = `${t.id}:${campo}`;
    if (timers.current[chave]) clearTimeout(timers.current[chave]);
    timers.current[chave] = setTimeout(async () => {
      try {
        await updateTemplate(t.id, { [campo]: valor } as Partial<OperacaoTemplate>);
        qc.invalidateQueries({ queryKey: ['operacao-tpl-counts'] });
      } catch (e) {
        toast.error((e as Error).message || 'Erro ao salvar');
        recarregar();
      }
    }, 600);
  };

  /**
   * O cadeado vale também para as operações que JÁ existem.
   *
   * Antes só a operação nova nascia travada; nas abertas, a ação seguia solta
   * com o valor antigo. Trava que não alcança o que já existe é intenção, não
   * trava.
   */
  const alternarTrava = (t: OperacaoTemplate, patch: { editable?: boolean; hideable?: boolean }) => {
    const editable = patch.editable ?? t.editable;
    const hideable = patch.hideable ?? t.hideable;
    setTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, editable, hideable } : x)));
    rodar(async () => {
      await updateTemplate(t.id, { editable, hideable });
      recarregar();
      const n = await propagarTravaDaOperacao(tipoAtivo, t.bloco, t.what_to_do, editable, hideable);
      if (n > 0) {
        qc.invalidateQueries({ queryKey: ['operacao-acoes'] });
        qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
        // Nomeia a AÇÃO e conta OPERAÇÕES: é a mesma ação, uma em cada
        // operação aberta — não são N ações diferentes sendo travadas.
        const oQue = patch.editable !== undefined
          ? (editable ? 'liberada para edição' : 'travada')
          : (hideable ? 'liberada para ocultar' : 'marcada como obrigatória');
        toast.success(
          `"${t.what_to_do}" ficou ${oQue} também nas ${n} ${n === 1 ? 'operação' : 'operações'} que já existem.`,
        );
      }
    });
  };

  const alternarEditavel = (t: OperacaoTemplate, valor: boolean) => alternarTrava(t, { editable: valor });

  // "Pode ocultar?": com isto desligado, o buffet não tira esta ação do
  // checklist — é ação que o método considera obrigatória.
  const alternarOcultavel = (t: OperacaoTemplate, valor: boolean) => alternarTrava(t, { hideable: valor });

  const adicionarAcao = async (bloco: string) => {
    const doBloco = templates.filter((x) => x.bloco === bloco);
    const maxOrder = Math.max(0, ...templates.map((x) => x.sort_order));
    const dias = doBloco.length ? doBloco[doBloco.length - 1].days_to_delivery : null;
    await rodar(async () => {
      await addTemplate({ tipo_key: tipoAtivo, bloco, what_to_do: '', days_to_delivery: dias, sort_order: maxOrder + 1 });
      recarregar();
    });
  };

  const criarEtapa = async (nome: string) => {
    if (templates.some((t) => normalizar(t.bloco) === normalizar(nome))) {
      toast.error('Já existe uma etapa com esse nome neste tipo');
      return;
    }
    await adicionarAcao(nome);
  };

  const mover = (bloco: string, dir: -1 | 1) =>
    rodar(async () => { await moverBloco(templates, bloco, dir, 'operacao_templates'); recarregar(); });

  if (loading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/operacoes" replace />;

  const tipoObj = tipos.find((x) => x.key === tipoAtivo) ?? null;
  // O "evento" das operações é o TIPO: a coluna criada aqui vale para toda
  // operação desse tipo, nos blocos escolhidos.
  const eventoDaColuna: EventoDaColuna = {
    // `ordemBlocos`, e não `blocos`: este último passa pela BUSCA da tela, e o
    // diálogo acharia que os blocos escondidos por ela não existem mais.
    modulo: 'operacao', tipoKey: tipoAtivo, nome: tipoObj?.label ?? tipoAtivo, blocos: ordemBlocos,
  };
  const colunasNoBloco = (bloco: string) =>
    colunasDaEtapa(colunasCatalogo, 'operacao', bloco, { tipoKey: tipoAtivo })
      .filter((c) => !c.sistema && colunaDeUmEvento(c));

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa>
        {/* Tipo de evento em foco + o que se pode fazer com ele */}
        <div className="flex flex-wrap items-center gap-2">
          {/* O "i" fica colado no seletor do tipo: é ele que diz de qual pacote
              a tela está falando. */}
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            <div className="w-full sm:w-64">
              <TipoPicker tipos={tipos} value={tipoAtivo} onChange={setTipoSel} podeCriar />
            </div>
            <InfoDica rotulo="Sobre este pacote de ações">
              <p>Este pacote é montado automaticamente quando alguém cria uma operação deste tipo.</p>
              <p className="mt-2">
                Mudanças no pacote valem para as <strong>próximas</strong> operações criadas. Operações existentes não são alteradas.
              </p>
            </InfoDica>
          </div>

          {tipoObj && (
            <>
              {/* Cor do tipo: pinta o card na lista de Operações e as etiquetas */}
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    title={`Cor do tipo "${tipoObj.label}"`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                  >
                    <span className="h-3.5 w-3.5 rounded-full ring-1 ring-border" style={{ backgroundColor: tipoObj.color || COR_TIPO_PADRAO }} />
                    <Palette className="h-3.5 w-3.5" /> Cor
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="pointer-events-auto w-56">
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">Cor de “{tipoObj.label}”</p>
                  <div className="mb-3 grid grid-cols-5 gap-2">
                    {CORES_SUGERIDAS.map((c) => (
                      <button
                        key={c} type="button" title={c}
                        onClick={() => rodar(async () => { await updateTipo(tipoObj.key, { color: c }); recarregarTipos(); })}
                        className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110 ${
                          (tipoObj.color || '').toLowerCase() === c.toLowerCase() ? 'ring-2 ring-foreground' : 'ring-1 ring-border'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Outra:
                    <input
                      type="color" value={tipoObj.color || COR_TIPO_PADRAO}
                      onChange={(e) => rodar(async () => { await updateTipo(tipoObj.key, { color: e.target.value }); recarregarTipos(); })}
                      className="h-7 w-12 cursor-pointer rounded border border-border bg-transparent"
                    />
                  </label>
                </PopoverContent>
              </Popover>

              <button
                onClick={() => rodar(async () => { await updateTipo(tipoObj.key, { active: !tipoObj.active }); recarregarTipos(); },
                  tipoObj.active ? 'Tipo desativado (some do dropdown do usuário)' : 'Tipo reativado')}
                title={tipoObj.active ? 'Esconder do dropdown do usuário' : 'Voltar a mostrar para o usuário'}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
              >
                {tipoObj.active ? <><EyeOff className="h-3.5 w-3.5" /> Desativar</> : <><Eye className="h-3.5 w-3.5" /> Ativar</>}
              </button>

              {/* Um botão só: antes havia a lixeira E o texto "Excluir tipo",
                  a mesma ação duas vezes, gastando duas caixas da barra. */}
              <button
                onClick={() => setExcluirTipoAberto(true)}
                title={`Excluir o tipo "${tipoObj.label}" e todo o padrão dele`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Excluir tipo</span>
              </button>

              {!tipoObj.active && (
                <span className="rounded-full bg-muted px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                  Desativado · não aparece para o usuário
                </span>
              )}
            </>
          )}
        </div>
      </BarraFixa>

      {/* Os tipos de degustação saíram do seletor acima: esta linha diz onde
          o checklist deles mora, para o admin não procurar em vão. */}
      {temDegustacao && (
        <p className="mb-4 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted-foreground">
          O checklist das degustações se edita em Ações padrão do Calendário (Relacionamento), na tela
          <Link to="/gerenciar-eventos" className="font-semibold text-primary hover:underline">
            Editar ações de vendas
          </Link>
        </p>
      )}

      {tipoObj && (
        <div className="animate-fade-in space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* `flex-1` no lugar de `w-full`: a busca divide a linha com o
                botão em vez de empurrá-lo para uma faixa só dele. */}
            <CampoBusca
              value={busca} onChange={setBusca}
              placeholder="Buscar etapa ou ação…"
              className="min-w-0 flex-1 sm:max-w-sm"
            />
            {busca.trim() !== '' && (
              <span className="hidden text-xs text-muted-foreground lg:inline">
                {visiveis.length} de {templates.length} {templates.length === 1 ? 'ação' : 'ações'}
              </span>
            )}
            <Button onClick={() => setNovaEtapaAberta(true)} title="Nova etapa" className="shrink-0 px-2.5 sm:ml-auto sm:px-4">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Novo</span>
            </Button>
          </div>

          {blocos.length === 0 && (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              {busca.trim()
                ? 'Nenhuma ação encontrada para essa busca.'
                : 'Este pacote está vazio. Crie a primeira etapa com o botão "Nova etapa". É esta sequência que o usuário recebe pré-montada ao criar uma operação deste tipo.'}
            </p>
          )}

          {/* Blocos por etapa — o mesmo formato que o usuário vê na operação */}
          {blocos.map(([bloco, itens]) => (
            <div key={bloco} className="glass overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2.5">
                <input
                  defaultValue={bloco} maxLength={80}
                  onBlur={(e) => {
                    const novo = e.target.value.trim();
                    if (novo && novo !== bloco) rodar(async () => {
                      await renameBloco(tipoAtivo, bloco, novo);
                      // As colunas deste tipo marcadas no bloco passam a valer no nome novo.
                      await renomearEtapaNasColunasDoEvento({ tipoKey: tipoAtivo }, bloco, novo);
                      qc.invalidateQueries({ queryKey: ['acao-colunas'] });
                      recarregar();
                    });
                  }}
                  title="Renomear etapa"
                  className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
                />
                <div className="flex shrink-0 items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() => mover(bloco, -1)}
                      disabled={ordemBlocos.indexOf(bloco) <= 0}
                      title="Mover etapa para cima"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => mover(bloco, 1)}
                      disabled={ordemBlocos.indexOf(bloco) === ordemBlocos.length - 1}
                      title="Mover etapa para baixo"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    onClick={() => adicionarAcao(bloco)}
                    className="inline-flex items-center gap-1 rounded p-1 sm:p-0 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
                  >
                    <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Adicionar ação</span>
                  </button>
                  <button
                    onClick={() => setColunaDlg({ bloco, coluna: null })}
                    title="Nova coluna personalizada neste tipo de evento"
                    className="inline-flex items-center gap-1 rounded p-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80 sm:p-0"
                  >
                    <Columns3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Nova coluna</span>
                  </button>
                  <button
                    onClick={() => setExcluirEtapa(bloco)}
                    title="Excluir etapa inteira"
                    className="p-1 text-destructive/60 transition-colors hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {colunasNoBloco(bloco).length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/20 px-4 py-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">Colunas:</span>
                  {colunasNoBloco(bloco).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setColunaDlg({ bloco, coluna: c })}
                      title={c.todas_etapas ? 'Vale em todos os blocos deste tipo. Clique para editar.' : 'Clique para editar'}
                      className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11.5px] font-medium text-primary transition-colors hover:bg-primary/15"
                    >
                      <Columns3 className="h-3 w-3" />{c.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full min-w-[340px] text-[13px] sm:min-w-[680px] sm:text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="px-2 py-2 font-semibold sm:px-4">O que fazer</th>
                      <th className="w-[52px] px-1 py-2 text-center text-[10px] font-semibold sm:w-24 sm:px-4 sm:text-[11px]" title="Quantos dias antes do evento esta ação deve estar pronta">Entrega</th>
                      {/* Duas permissões do usuário sobre a ação do método:
                          mexer no texto e tirar do checklist. */}
                      <th className="w-[48px] px-1 py-2 text-center text-[10px] font-semibold sm:w-24 sm:px-4 sm:text-[11px]">Editar</th>
                      <th className="w-[52px] px-1 py-2 text-center text-[10px] font-semibold sm:w-24 sm:px-4 sm:text-[11px]">Ocultar</th>
                      <th className="w-8 px-0 py-2 text-right sm:w-14 sm:px-4" />
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((t) => (
                      <tr key={t.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                        <td className="px-2 py-1 sm:px-4 sm:py-1.5">
                          <input
                            value={t.what_to_do} maxLength={200}
                            onChange={(e) => mudar(t, 'what_to_do', e.target.value)}
                            placeholder="Insira a ação padrão…"
                            className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground placeholder:text-muted-foreground/40 transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
                          />
                        </td>
                        <td className="px-1 py-1 text-center sm:px-4 sm:py-1.5">
                          <input
                            type="number" min={0} value={t.days_to_delivery ?? ''}
                            onChange={(e) => mudar(t, 'days_to_delivery', e.target.value === '' ? null : Number(e.target.value))}
                            className="w-11 rounded-md border border-transparent bg-transparent px-0.5 py-1 text-center text-[13px] text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none sm:w-16 sm:px-1 sm:text-sm"
                          />
                        </td>
                        <td className="px-1 py-1 text-center sm:px-4 sm:py-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-1.5" title={t.editable ? 'O buffet pode editar o texto desta ação' : 'Texto travado pelo método'}>
                            <Switch checked={t.editable} onCheckedChange={(v) => alternarEditavel(t, v)} className="scale-75 data-[state=checked]:bg-success sm:scale-90" />
                            {t.editable
                              ? <LockOpen className="hidden h-3.5 w-3.5 text-success sm:block" />
                              : <Lock className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />}
                          </label>
                        </td>
                        {/* "Ocultar" é SUBORDINADO a "Editar": ação travada não
                            sai do checklist, então o interruptor fica desligado
                            e sem clique. */}
                        <td className="px-1 py-1 text-center sm:px-4 sm:py-1.5">
                          <label className={`inline-flex items-center gap-1.5 ${t.editable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
                            title={!t.editable ? 'Ação travada: o buffet não pode ocultar' : t.hideable ? 'O buffet pode ocultar esta ação' : 'Ação obrigatória: o buffet não pode ocultar'}>
                            <Switch checked={t.editable && t.hideable} disabled={!t.editable}
                              onCheckedChange={(v) => alternarOcultavel(t, v)} className="scale-75 data-[state=checked]:bg-success sm:scale-90" />
                            {t.editable && t.hideable
                              ? <LockOpen className="hidden h-3.5 w-3.5 text-success sm:block" />
                              : <Lock className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />}
                          </label>
                        </td>
                        <td className="px-0 py-1 text-right sm:px-4 sm:py-1.5">
                          <button onClick={() => setExcluirTpl(t)} title="Excluir ação padrão"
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

      <InputDialog
        open={novaEtapaAberta} onOpenChange={setNovaEtapaAberta}
        title="Nova etapa"
        placeholder='Ex.: "Comercial", "Pré-produção", "Dia do evento"'
        onConfirm={criarEtapa}
      />
      {tipoAtivo && (
        <ColunasPersonalizadasDialog
          aberto={!!colunaDlg}
          onFechar={() => setColunaDlg(null)}
          evento={eventoDaColuna}
          blocoInicial={colunaDlg?.bloco ?? null}
          colunaInicial={colunaDlg?.coluna ?? null}
        />
      )}
      <ConfirmDialog
        open={excluirTipoAberto} onOpenChange={setExcluirTipoAberto}
        title="Excluir tipo de evento"
        description={`"${tipoObj?.label ?? ''}" e todo o padrão dele serão excluídos. Se houver operações desse tipo, a exclusão é bloqueada. Nesse caso, desative.`}
        confirmLabel="Excluir"
        onConfirm={() => rodar(async () => { await deleteTipo(tipoObj!.key); setTipoSel(''); recarregarTipos(); }, 'Tipo excluído')}
      />
      <ConfirmDialog
        open={!!excluirEtapa} onOpenChange={(o) => { if (!o) setExcluirEtapa(null); }}
        title="Excluir etapa"
        description={`A etapa "${excluirEtapa ?? ''}" e todas as ações padrão dela saem deste tipo.`}
        confirmLabel="Excluir"
        onConfirm={() => rodar(async () => { await deleteBloco(tipoAtivo, excluirEtapa!); setExcluirEtapa(null); recarregar(); }, 'Etapa excluída')}
      />
      <ConfirmDialog
        open={!!excluirTpl} onOpenChange={(o) => { if (!o) setExcluirTpl(null); }}
        title="Excluir ação padrão"
        description={`"${excluirTpl?.what_to_do || 'Ação sem descrição'}" sai do padrão deste tipo.`}
        confirmLabel="Excluir"
        onConfirm={() => rodar(async () => { await deleteTemplate(excluirTpl!.id); setExcluirTpl(null); recarregar(); })}
      />
    </div>
  );
}
