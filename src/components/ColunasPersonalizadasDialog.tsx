// Gerência (admin) das colunas personalizadas das tabelas de ações.
//
// O admin cria a coluna escolhendo nome, tipo (texto, número, data, sim/não,
// dropdown com opções), o módulo onde vale e EM QUAIS ETAPAS aparece —
// "Pré-produção" sim, "Comercial" não. A coluna vale para todos os buffets; o
// valor de cada linha é de cada ação.
//
// A lista de etapas SEGUE O MÓDULO escolhido: marcar "Operação" não deve
// oferecer etapa de calendário, senão a coluna é criada para uma etapa que
// nunca vai aparecer.
//
// MODO EVENTO (prop `evento`): aberto de dentro de "Editar ações de vendas"
// (uma campanha do catálogo) ou de "Editar ações de eventos" (um tipo de
// operação). A coluna nasce DAQUELE evento e só aparece nas tabelas dele. No
// lugar do "Módulo" e da lista de etapas do sistema inteiro entra um seletor:
// todos os blocos do evento, ou escolher quais.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { GripVertical, Layers, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import ConfirmDialog from '@/components/ConfirmDialog';
import EtapasPicker, { type GrupoDeEtapas } from '@/components/EtapasPicker';
import Selecao from '@/components/Selecao';
import { cn } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { useEventCategories } from '@/hooks/use-event-categories';
import { getSuggestedEventsAdmin } from '@/lib/supabase-store';
import { getTipos } from '@/lib/operacoes-store';
import {
  ESCOPOS_COLUNA, TIPOS_COLUNA, atualizarColuna, colunaDeUmEvento, colunasDoEvento, colunaValeNoEvento, criarColuna,
  excluirColuna, grupoDaColuna, listarColunas, listarEtapas, nomesDosEventos, oQueSomeAoExcluir,
  ORDEM_DOS_DONOS, salvarOrdemDasColunas, type DonoDaColuna, type GrupoDaColuna,
  type ColunaPersonalizada, type ContextoDoEvento, type EscopoColuna, type EventoDaColuna, type TipoColuna,
} from '@/lib/colunas-store';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  /** Escopo pré-selecionado ao criar (a tela de campanhas sugere 'campanha'…). */
  escopoPadrao?: EscopoColuna;
  /** Modo evento: a coluna é deste evento e só aparece nele. */
  evento?: EventoDaColuna;
  /** Abre direto no formulário de coluna nova, já com este bloco marcado. */
  blocoInicial?: string | null;
  /** Abre direto na edição desta coluna. */
  colunaInicial?: ColunaPersonalizada | null;
  /**
   * Aberta pelo botão "Colunas" de um evento ou de uma operação: a lista mostra
   * só as colunas que podem aparecer nas tabelas DELE (as do sistema, as que
   * valem para todos e as do pacote, evento sugerido, tipo ou buffet dele).
   * A ordem continua a do catálogo inteiro. Não confundir com `evento`, que é o
   * modo de criar a coluna presa a um evento.
   */
  noEvento?: { escopo: 'campanha' | 'operacao'; contexto: ContextoDoEvento; nome: string };
}

/** Onde a coluna do evento aparece. */
type Alcance = 'todos' | 'escolher';

const ALCANCES: { value: Alcance; label: string }[] = [
  { value: 'todos', label: 'Todos os blocos deste evento' },
  { value: 'escolher', label: 'Escolher os blocos' },
];

type Rascunho = {
  id?: string;
  label: string;
  tipo: TipoColuna;
  opcoes: string[];
  escopo: EscopoColuna;
  etapas: string[];
  /** Só vale no modo evento. */
  alcance: Alcance;
};

const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

const rotuloEscopo = (e: EscopoColuna) =>
  ESCOPOS_COLUNA.find((x) => x.value === e)?.label ?? e;

/** O módulo gravado de uma coluna criada dentro de um evento (pacote é de campanha). */
const escopoDoEvento = (ev: EventoDaColuna): EscopoColuna => (ev.modulo === 'operacao' ? 'operacao' : 'campanha');

/** Padrão ESTÁVEL para as consultas desligadas: um `[]` novo a cada render
 *  mudava as dependências do efeito de poda e o fazia rodar em todo render. */
const VAZIO: string[] = [];

export default function ColunasPersonalizadasDialog({
  aberto, onFechar, escopoPadrao = 'ambos', evento, blocoInicial = null, colunaInicial = null, noEvento,
}: Props) {
  const qc = useQueryClient();
  const modoEvento = !!evento;

  const { data: todasAsColunas = [] } = useQuery({
    queryKey: ['acao-colunas', 'todas'],
    enabled: aberto,
    queryFn: () => listarColunas(true),
  });
  // No modo evento a lista é só a DESTE evento; aberta de dentro de um evento,
  // só as que valem nele; fora disso, o catálogo inteiro.
  const filtroDoEvento = noEvento
    ? `${noEvento.escopo}|${noEvento.contexto.sugestaoId ?? ''}|${noEvento.contexto.categoria ?? ''}|${noEvento.contexto.subcategoria ?? ''}|${noEvento.contexto.tipoKey ?? ''}|${noEvento.contexto.eventoId ?? ''}`
    : '';
  const colunas = useMemo(
    () => (evento ? colunasDoEvento(todasAsColunas, evento)
      : noEvento ? todasAsColunas.filter((c) => colunaValeNoEvento(c, noEvento.escopo, noEvento.contexto))
      : todasAsColunas),
    // `filtroDoEvento` resume o noEvento: o objeto chega novo a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todasAsColunas, evento, filtroDoEvento],
  );

  // ── A lista agrupada por dono (fora do modo evento) ──
  // Cada grupo diz DE QUEM são as colunas: o pacote, o evento sugerido, o tipo
  // de operação ou o buffet, pelo nome. Antes era uma fila só, e as colunas de
  // mesmo nome de dois pacotes (degustação individual e coletiva) ficavam lado
  // a lado com o mesmo "Só num pacote".
  const categorias = useEventCategories();
  const listaAgrupada = aberto && !modoEvento;
  const { data: sugestoes = [] } = useQuery({
    queryKey: ['suggested-events'], enabled: listaAgrupada, staleTime: 5 * 60_000,
    queryFn: getSuggestedEventsAdmin,
  });
  const { data: tipos = [] } = useQuery({
    queryKey: ['operacao-tipos'], enabled: listaAgrupada, staleTime: 5 * 60_000,
    queryFn: () => getTipos(false),
  });
  const idsDeEventos = useMemo(
    () => [...new Set(colunas.map((c) => c.evento_id).filter((x): x is string => !!x))].sort(),
    [colunas],
  );
  const { data: eventosDasColunas = {} } = useQuery({
    queryKey: ['colunas-nomes-dos-eventos', idsDeEventos], enabled: listaAgrupada && idsDeEventos.length > 0,
    queryFn: () => nomesDosEventos(idsDeEventos),
  });

  const tituloDoGrupo = (g: GrupoDaColuna, exemplo: ColunaPersonalizada): string => {
    switch (g.dono) {
      case 'todas': return 'Em todas as tabelas';
      case 'pacote': {
        const cat = exemplo.pacote_categoria ?? '';
        return `Pacote · ${categorias[cat]?.label ?? cat} › ${exemplo.pacote_subcategoria ?? ''}`;
      }
      case 'sugestao':
        return `Evento sugerido · ${sugestoes.find((s) => s.id === g.ref)?.name ?? 'evento que não existe mais'}`;
      case 'operacao':
        return `Tipo de operação · ${tipos.find((t) => t.key === g.ref)?.label ?? g.ref ?? ''}`;
      case 'buffet': {
        const ev = g.ref ? eventosDasColunas[g.ref] : undefined;
        if (!ev) return 'Só para um buffet · evento que não existe mais';
        return `Só para um buffet · ${ev.nome}${ev.data ? ` (${format(parseISO(ev.data), 'dd/MM/yyyy')})` : ''}`;
      }
    }
  };

  const ondeOGrupoAparece: Record<DonoDaColuna, string> = {
    todas: 'Valem para todos os buffets, nas etapas marcadas em cada coluna. As do sistema aparecem em todas.',
    pacote: 'Aparecem nos eventos e nas operações que seguem este pacote, para todos os buffets.',
    sugestao: 'Aparecem neste evento no calendário de todos os buffets que o têm.',
    operacao: 'Aparecem em toda operação deste tipo, para todos os buffets.',
    buffet: 'Aparecem só neste evento, no calendário de um buffet. Nenhum outro recebe.',
  };

  const secoes = useMemo(() => {
    const mapa = new Map<string, { grupo: GrupoDaColuna; colunas: ColunaPersonalizada[] }>();
    for (const c of colunas) {
      const g = grupoDaColuna(c);
      (mapa.get(g.chave) ?? mapa.set(g.chave, { grupo: g, colunas: [] }).get(g.chave)!).colunas.push(c);
    }
    return [...mapa.values()]
      .map((s) => ({ ...s, titulo: tituloDoGrupo(s.grupo, s.colunas[0]) }))
      .sort((a, b) => ORDEM_DOS_DONOS.indexOf(a.grupo.dono) - ORDEM_DOS_DONOS.indexOf(b.grupo.dono)
        || a.titulo.localeCompare(b.titulo, 'pt-BR'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colunas, categorias, sugestoes, tipos, eventosDasColunas]);
  const chaveDoGrupo = useMemo(
    () => new Map(colunas.map((c) => [c.id, grupoDaColuna(c).chave])),
    [colunas],
  );

  // Catálogos de etapa, um por módulo. No modo evento não servem: os blocos
  // oferecidos são os do próprio evento.
  const { data: etapasCampanha = VAZIO, isLoading: carregandoA } = useQuery({
    queryKey: ['etapas', 'campanha'], enabled: aberto && !modoEvento, staleTime: 5 * 60_000,
    queryFn: () => listarEtapas('campanha'),
  });
  const { data: etapasOperacao = VAZIO, isLoading: carregandoB } = useQuery({
    queryKey: ['etapas', 'operacao'], enabled: aberto && !modoEvento, staleTime: 5 * 60_000,
    queryFn: () => listarEtapas('operacao'),
  });

  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [novaOpcao, setNovaOpcao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [excluir, setExcluir] = useState<ColunaPersonalizada | null>(null);
  const [arrastada, setArrastada] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  /**
   * Aberto DIRETO no formulário (pelo botão do bloco ou pela etiqueta): salvar
   * fecha o diálogo, porque foi para isso que ele abriu. Estado, e não conta
   * feita das props: se o admin passa pela lista ("Ver colunas do evento"), o
   * formulário seguinte volta para a lista, como qualquer um aberto por ela.
   */
  const [abertoDireto, setAbertoDireto] = useState(false);

  const recarregar = () => qc.invalidateQueries({ queryKey: ['acao-colunas'] });

  /**
   * Arrastar e soltar para montar a ordem das colunas — a mesma mecânica dos
   * blocos de etapa: a lista reordena na hora (otimista) e a gravação vai por
   * trás; se falhar, recarrega do banco para a ordem não ficar mentindo.
   *
   * É a ordem daqui que decide a sequência das colunas na tabela de ações.
   * Só fora do modo evento: a ordem é do catálogo inteiro, e renumerar só as
   * colunas de um evento as embaralharia com as outras.
   */
  const soltar = async (destinoId: string) => {
    const origemId = arrastada;
    setArrastada(null);
    setSobre(null);
    if (!origemId || origemId === destinoId) return;
    if (chaveDoGrupo.get(origemId) !== chaveDoGrupo.get(destinoId)) return;

    // Sobre o catálogo INTEIRO, e não sobre a lista da tela: aberta dentro de um
    // evento ela esconde as colunas dos outros, que também têm número, e
    // renumerar só as visíveis embaralharia as escondidas.
    const de = todasAsColunas.findIndex((c) => c.id === origemId);
    const para = todasAsColunas.findIndex((c) => c.id === destinoId);
    if (de < 0 || para < 0) return;

    const nova = [...todasAsColunas];
    const [movida] = nova.splice(de, 1);
    nova.splice(para, 0, movida);

    const ordens = nova.map((c, i) => ({ id: c.id, ordem: (i + 1) * 10 }));
    // Reordena o cache antes da resposta: o cartão acompanha o dedo.
    qc.setQueryData<ColunaPersonalizada[]>(['acao-colunas', 'todas'],
      nova.map((c, i) => ({ ...c, sort_order: (i + 1) * 10 })));

    try {
      await salvarOrdemDasColunas(ordens);
    } catch {
      toast.error('Não foi possível salvar a ordem das colunas.');
    } finally {
      recarregar();
    }
  };

  /** Props de arrastar aplicadas à linha inteira. */
  const propsDaLinha = (id: string) => ({
    draggable: true,
    onDragStart: () => setArrastada(id),
    onDragEnd: () => { setArrastada(null); setSobre(null); },
    // Só dentro do grupo: soltar a coluna de um pacote no meio das de outro
    // trocaria a ordem de duas colunas que nunca aparecem na mesma tabela.
    onDragOver: (e: React.DragEvent) => {
      if (arrastada && chaveDoGrupo.get(arrastada) === chaveDoGrupo.get(id)) { e.preventDefault(); setSobre(id); }
    },
    onDragLeave: () => setSobre((s) => (s === id ? null : s)),
    onDrop: () => soltar(id),
  });

  // Etapas oferecidas. Modo evento: os blocos dele. Fora: as do módulo
  // escolhido — em "Ambos", as duas listas separadas por cabeçalho.
  const grupos: GrupoDeEtapas[] = useMemo(() => {
    if (!rascunho) return [];
    // Modo evento: os blocos de hoje MAIS os já marcados que sumiram (bloco
    // renomeado). Eles seguem valendo nas cópias antigas, e aqui aparecem para o
    // admin enxergar e, se quiser, desmarcar.
    if (evento) {
      const sumidos = rascunho.etapas.filter((e) => !evento.blocos.some((b) => normalizar(b) === normalizar(e)));
      return [{ titulo: `Blocos de ${evento.nome}`, etapas: [...evento.blocos, ...sumidos] }];
    }
    if (rascunho.escopo === 'campanha') return [{ titulo: 'Calendário', etapas: etapasCampanha }];
    if (rascunho.escopo === 'operacao') return [{ titulo: 'Operação', etapas: etapasOperacao }];
    return [
      { titulo: 'Calendário', etapas: etapasCampanha },
      { titulo: 'Operação', etapas: etapasOperacao },
    ];
  }, [rascunho, evento, etapasCampanha, etapasOperacao]);

  // Trocou o módulo → as etapas que não existem mais lá saem da seleção. Sem
  // isso a coluna nasceria apontando para etapa que nunca vai renderizar.
  useEffect(() => {
    // No modo evento não há módulo para trocar, e podar tiraria da coluna blocos
    // que só existem nas cópias já publicadas (bloco renomeado) ou que a busca
    // da tela escondeu: o salvar gravaria a coluna sem eles.
    if (evento) return;
    // Lista ainda carregando: vazia, ela faria toda etapa parecer inexistente.
    if (carregandoA || carregandoB) return;
    if (!rascunho || rascunho.etapas.length === 0) return;
    const validas = new Set(grupos.flatMap((g) => g.etapas).map(normalizar));
    const mantidas = rascunho.etapas.filter((e) => validas.has(normalizar(e)));
    if (mantidas.length !== rascunho.etapas.length) {
      const fora = rascunho.etapas.length - mantidas.length;
      setRascunho({ ...rascunho, etapas: mantidas });
      toast.info(`${fora} etapa(s) saíram da seleção: não existem em "${rotuloEscopo(rascunho.escopo)}".`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rascunho?.escopo, etapasCampanha, etapasOperacao, carregandoA, carregandoB]);

  const abrirNova = (bloco: string | null = null) =>
    setRascunho({
      label: '', tipo: 'texto', opcoes: [],
      escopo: evento ? escopoDoEvento(evento) : escopoPadrao,
      // Aberto pelo botão de um bloco: começa marcando só ele. O seletor ao
      // lado troca para "todos os blocos" num clique.
      etapas: bloco ? [bloco] : [],
      alcance: evento && !bloco ? 'todos' : 'escolher',
    });

  const abrirEdicao = (c: ColunaPersonalizada) =>
    setRascunho({
      id: c.id, label: c.label, tipo: c.tipo, opcoes: [...c.opcoes], escopo: c.escopo,
      etapas: [...c.etapas], alcance: c.todas_etapas ? 'todos' : 'escolher',
    });

  // Aberto pelo botão de um bloco (formulário novo) ou pela etiqueta de uma
  // coluna (edição): pula a lista e vai direto ao ponto.
  useEffect(() => {
    if (!aberto) return;
    const direto = !!colunaInicial || (!!evento && blocoInicial !== null);
    setAbertoDireto(direto);
    setNovaOpcao('');
    if (colunaInicial) abrirEdicao(colunaInicial);
    else if (direto) abrirNova(blocoInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, colunaInicial?.id, blocoInicial]);


  const fechar = () => { setRascunho(null); setAbertoDireto(false); setNovaOpcao(''); onFechar(); };

  /*
    Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a abertura
    e o Salvar só libera preenchido. Tipo, módulo e alcance nascem escolhidos;
    o que pode faltar é o nome, os blocos (fora de "Todos os blocos") e as
    opções do dropdown. As checagens do salvar ficam como rede de segurança.
  */
  const falta = rascunho ? {
    nome: !rascunho.label.trim(),
    tipo: !rascunho.tipo,
    etapas: !(modoEvento && rascunho.alcance === 'todos') && rascunho.etapas.length === 0,
    opcoes: rascunho.tipo === 'dropdown' && rascunho.opcoes.length < 2,
  } : null;
  const incompleto = !!falta && Object.values(falta).some(Boolean);

  const salvar = async () => {
    if (!rascunho) return;
    if (!rascunho.label.trim()) { toast.error('Dê um nome à coluna'); return; }
    const emTodos = modoEvento && rascunho.alcance === 'todos';
    if (!emTodos && rascunho.etapas.length === 0) {
      toast.error(modoEvento ? 'Escolha ao menos um bloco' : 'Escolha ao menos uma etapa onde a coluna aparece');
      return;
    }
    if (rascunho.tipo === 'dropdown' && rascunho.opcoes.length < 2) {
      toast.error('Um dropdown precisa de pelo menos 2 opções'); return;
    }
    setSalvando(true);
    try {
      const payload = {
        label: rascunho.label.trim(),
        tipo: rascunho.tipo,
        opcoes: rascunho.tipo === 'dropdown' ? rascunho.opcoes : [],
        escopo: evento ? escopoDoEvento(evento) : rascunho.escopo,
        etapas: emTodos ? [] : rascunho.etapas,
        // O dono da coluna só se grava no modo evento. Fora dele a coluna
        // continua global, exatamente como era.
        ...(evento ? {
          todas_etapas: emTodos,
          suggested_event_id: evento.modulo === 'campanha' ? evento.sugestaoId : null,
          operacao_tipo_key: evento.modulo === 'operacao' ? evento.tipoKey : null,
          pacote_categoria: evento.modulo === 'pacote' ? evento.categoria : null,
          pacote_subcategoria: evento.modulo === 'pacote' ? evento.subcategoria : null,
          evento_id: evento.modulo === 'buffet' ? evento.eventoId : null,
        } : {}),
      };
      if (rascunho.id) await atualizarColuna(rascunho.id, payload);
      else await criarColuna(payload);
      toast.success(rascunho.id
        ? 'Coluna atualizada'
        : emTodos ? 'Coluna criada em todos os blocos deste evento'
        : modoEvento ? 'Coluna criada nos blocos escolhidos'
        : 'Coluna criada nas etapas escolhidas');
      recarregar();
      if (abertoDireto) fechar();
      else setRascunho(null);
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  };

  const addOpcao = (bruto: string) => {
    const v = bruto.trim();
    if (!v || !rascunho) return;
    if (rascunho.opcoes.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    setRascunho({ ...rascunho, opcoes: [...rascunho.opcoes, v] });
  };

  // O rótulo é flex para o "i" da dica ficar colado no texto (padrão do sistema).
  const rotulo = 'mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-foreground';
  const selectCls = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30';

  // Onde a coluna do evento aparece, dito do jeito que o admin entende.
  const ondeAparece = evento?.modulo === 'operacao'
    ? 'em toda operação deste tipo, para todos os buffets'
    : evento?.modulo === 'pacote'
      ? 'em todo evento desta categoria e subcategoria, para todos os buffets'
      // O contrário de todos os outros, e por isso dito com todas as letras:
      // esta é a coluna de UM cliente. Nenhum outro buffet a recebe.
      : evento?.modulo === 'buffet'
        ? 'só no calendário deste buffet, e em mais nenhum'
        : 'em todo buffet que tem esta campanha';
  // "deste evento" não serve para o pacote: a frase ficava "só nas tabelas deste
  // evento: em todo evento desta categoria", que se contradiz.
  const dono = evento?.modulo === 'pacote' ? 'pacote' : evento?.modulo === 'operacao' ? 'tipo de evento' : 'evento';

  // No modo evento a lista é uma seção só, sem título: a janela já é do evento.
  const secoesDaLista: Array<{ grupo: GrupoDaColuna | null; titulo: string | null; colunas: ColunaPersonalizada[] }> =
    modoEvento ? [{ grupo: null, titulo: null, colunas }] : secoes;

  /** Onde a coluna aparece, pelo nome dos blocos (antes: "2 etapas · A, B…"). */
  const blocosDaColuna = (c: ColunaPersonalizada): string => {
    if (c.sistema || c.todas_etapas) return 'Todos os blocos';
    if (c.etapas.length === 0) return 'Nenhum bloco escolhido';
    return `${c.etapas.length === 1 ? 'Bloco' : 'Blocos'}: ${c.etapas.join(', ')}`;
  };

  const linhaDaColuna = (c: ColunaPersonalizada) => {
    const doEvento = colunaDeUmEvento(c);
    return (
      <li
        key={c.id}
        {...(modoEvento ? {} : propsDaLinha(c.id))}
        className={[
          'flex items-center gap-2 px-3 py-2.5 transition-colors',
          c.active ? '' : 'opacity-55',
          sobre === c.id && arrastada !== c.id ? 'ring-2 ring-inset ring-primary' : '',
          arrastada === c.id ? 'opacity-40' : '',
        ].join(' ')}
      >
        {!modoEvento && (
          <span className="shrink-0 cursor-grab active:cursor-grabbing" title="Arraste para reordenar dentro do grupo">
            <GripVertical className="h-4 w-4 text-muted-foreground/50" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-foreground">{c.label}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
              {c.sistema ? 'Coluna do sistema' : TIPOS_COLUNA.find((t) => t.value === c.tipo)?.label}
            </span>
            {/* O módulo só diz algo nas que valem para todos: as do pacote,
                do evento ou do tipo já têm o dono no título do grupo. */}
            {!modoEvento && !c.sistema && !doEvento && (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                {rotuloEscopo(c.escopo)}
              </span>
            )}
            <span className="text-[11.5px] text-muted-foreground">{blocosDaColuna(c)}</span>
          </div>
        </div>
        {/* Coluna nativa: só reordena. Desligar "O que fazer" ou
            trocar seu tipo deixaria a tabela sem sentido. */}
        {!c.sistema && (
          <>
            <Switch
              checked={c.active}
              title={c.active ? 'Ativa: desligar esconde sem apagar os valores' : 'Desativada'}
              onCheckedChange={async (v) => { await atualizarColuna(c.id, { active: v }); recarregar(); }}
              className="scale-75"
            />
            {/* Coluna de um evento se edita no evento: aqui, fora
                dele, o formulário ofereceria etapas e módulos que
                não fazem sentido para ela. */}
            {(modoEvento || !doEvento) && (
              <button onClick={() => abrirEdicao(c)} className="p-1 text-muted-foreground hover:text-foreground" title="Editar">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            <button onClick={() => setExcluir(c)} className="p-1 text-destructive/60 hover:text-destructive" title="Excluir">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </li>
    );
  };

  const tituloLista = evento ? `Colunas de ${evento.nome}`
    : noEvento ? `Colunas de ${noEvento.nome}` : 'Colunas personalizadas';
  const tituloForm = rascunho?.id
    ? 'Editar coluna'
    : evento ? `Nova coluna em ${evento.nome}` : 'Nova coluna';

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) fechar(); }}>
      <DialogContent className="max-w-xl overflow-y-auto">
        <DialogHeader>
          <TituloComDica
            dica={
              rascunho
                ? (evento
                  ? `A coluna aparece só nas tabelas deste ${dono}: ${ondeAparece}.`
                  : 'A coluna aparece para todos os usuários, só nas etapas escolhidas.')
                : evento
                  ? `Colunas que existem só neste ${dono}, ${ondeAparece}. A ordem entre as colunas se ajusta no botão "Colunas" do calendário.`
                  : (
                    <>
                      {noEvento
                        ? `Só as colunas que podem aparecer em ${noEvento.nome}: as do sistema, as que valem para todos e as do pacote, do evento ou do tipo dele. As dos outros pacotes e eventos ficam fora.`
                        : 'Colunas extras nas tabelas de ações, visíveis para todos os usuários.'}
                      {colunas.length > 1 && (
                        <>
                          {' '}Arraste pela alça <GripVertical className="inline h-3 w-3 align-[-2px]" /> para
                          mudar a ordem em que as colunas aparecem na tabela.
                        </>
                      )}
                    </>
                  )
            }
          >
            {rascunho ? tituloForm : tituloLista}
          </TituloComDica>
        </DialogHeader>

        {!rascunho ? (
          <>
            {colunas.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
                <Layers className="mx-auto mb-2 h-6 w-6 text-muted-foreground/50" />
                <p className="text-[13px] text-muted-foreground">
                  {evento ? `Nenhuma coluna neste ${dono} ainda.` : 'Nenhuma coluna criada ainda.'}
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border">
                {secoesDaLista.map((s) => (
                  <section key={s.grupo?.chave ?? 'evento'} className="border-b border-border last:border-0">
                    {s.grupo && s.titulo && (
                      <div className="flex items-center gap-1.5 border-b border-border bg-muted/50 px-3 py-1.5">
                        <h4 className="min-w-0 truncate text-[12px] font-semibold text-foreground" title={s.titulo}>{s.titulo}</h4>
                        <span className="shrink-0 text-[11px] text-muted-foreground">· {s.colunas.length}</span>
                        <InfoDica rotulo={`Onde aparecem as colunas de ${s.titulo}`}>{ondeOGrupoAparece[s.grupo.dono]}</InfoDica>
                      </div>
                    )}
                    <ul className="divide-y divide-border">
                      {s.colunas.map((c) => linhaDaColuna(c))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
            <DialogFooter>
              <Button variant="ghost" onClick={fechar}>Fechar</Button>
              <Button onClick={() => abrirNova(null)} title="Nova coluna"><Plus className="h-4 w-4" /> Novo</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="space-y-5">
              {/* 1. Identidade */}
              <div>
                <label className={rotulo}>
                  Nome da coluna *
                  <InfoDica rotulo="Sobre o nome da coluna">
                    É o título que aparece no topo da coluna.
                  </InfoDica>
                </label>
                <Input
                  value={rascunho.label}
                  onChange={(e) => setRascunho({ ...rascunho, label: e.target.value })}
                  placeholder="Ex.: Aprovação da arte"
                  maxLength={40}
                  className={cn(falta?.nome && '!border-destructive')}
                />
              </div>

              {/* 2. Formato e alcance */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={rotulo}>Tipo do campo *</label>
                  <Selecao
                    value={rascunho.tipo}
                    onChange={(v) => setRascunho({ ...rascunho, tipo: v as TipoColuna })}
                    className={cn(selectCls, falta?.tipo && '!border-destructive')}
                    options={TIPOS_COLUNA.map((t) => ({ value: t.value, label: t.label }))}
                  />
                </div>
                {evento ? (
                  <div>
                    <label className={rotulo}>
                      Aplicar em *
                      <InfoDica rotulo="Sobre onde a coluna aparece">
                        &ldquo;Todos os blocos&rdquo; inclui os que forem criados depois neste {dono}.
                      </InfoDica>
                    </label>
                    <Selecao
                      value={rascunho.alcance}
                      onChange={(v) => setRascunho({ ...rascunho, alcance: v as Alcance })}
                      className={selectCls}
                      options={ALCANCES}
                    />
                  </div>
                ) : (
                  <div>
                    <label className={rotulo}>
                      Módulo *
                      <InfoDica rotulo="Sobre o módulo">Filtra as etapas oferecidas abaixo.</InfoDica>
                    </label>
                    <Selecao
                      value={rascunho.escopo}
                      onChange={(v) => setRascunho({ ...rascunho, escopo: v as EscopoColuna })}
                      className={selectCls}
                      options={ESCOPOS_COLUNA.map((e) => ({ value: e.value, label: e.label }))}
                    />
                  </div>
                )}
              </div>

              {rascunho.tipo === 'dropdown' && (
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <label className={rotulo}>Opções do dropdown * (mínimo 2)</label>
                  <div className="flex gap-2">
                    <Input
                      value={novaOpcao}
                      onChange={(e) => setNovaOpcao(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOpcao(novaOpcao); setNovaOpcao(''); } }}
                      placeholder="Digite a opção e Enter"
                      maxLength={60}
                      className={cn(falta?.opcoes && '!border-destructive')}
                    />
                    <Button type="button" variant="outline" onClick={() => { addOpcao(novaOpcao); setNovaOpcao(''); }}>
                      Adicionar
                    </Button>
                  </div>
                  {rascunho.opcoes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {rascunho.opcoes.map((o) => (
                        <span key={o} className="inline-flex items-center gap-1 rounded-md bg-background px-2 py-1 text-[12px] font-medium text-foreground ring-1 ring-border">
                          {o}
                          <button
                            onClick={() => setRascunho({ ...rascunho, opcoes: rascunho.opcoes.filter((x) => x !== o) })}
                            className="opacity-60 hover:opacity-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 3. Onde aparece. No modo evento, só quando é para escolher. */}
              {(!evento || rascunho.alcance === 'escolher') && (
                <div>
                  <label className={rotulo}>
                    {evento ? 'Quais blocos? *' : 'Em quais etapas aparece? *'}
                    <InfoDica rotulo="Sobre as opções oferecidas">
                      {evento
                        ? <>Só os blocos de <strong className="text-foreground">{evento.nome}</strong> são oferecidos.</>
                        : <>Só as etapas de <strong className="text-foreground">{rotuloEscopo(rascunho.escopo)}</strong> são
                            oferecidas. A busca ajuda quando a lista é longa.</>}
                    </InfoDica>
                  </label>
                  {/* O EtapasPicker não recebe classe: a borda vermelha chega
                      ao botão dele por aqui. */}
                  <div className={cn(falta?.etapas && '[&_[role=combobox]]:!border-destructive')}>
                    <EtapasPicker
                      grupos={grupos}
                      valor={rascunho.etapas}
                      carregando={!evento && (carregandoA || carregandoB)}
                      onChange={(etapas) => setRascunho({ ...rascunho, etapas })}
                    />
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              {/* Excluir também daqui: é a janela que abre pelo chip da coluna
                  e pelo cabeçalho, e o admin não devia ter de voltar à lista
                  para achar a lixeira. */}
              {rascunho.id && (() => {
                const atual = todasAsColunas.find((c) => c.id === rascunho.id);
                return atual && !atual.sistema ? (
                  <Button variant="ghost" className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setExcluir(atual)}>
                    <Trash2 className="mr-1.5 h-4 w-4" />Excluir coluna
                  </Button>
                ) : null;
              })()}
              <Button variant="ghost" onClick={() => { setRascunho(null); setAbertoDireto(false); setNovaOpcao(''); }}>
                {abertoDireto ? `Ver colunas do ${dono}` : 'Voltar'}
              </Button>
              <Button
                onClick={salvar}
                disabled={salvando || incompleto}
                title={incompleto && !salvando ? 'Preencha os campos com borda vermelha' : undefined}
              >
                {salvando ? 'Salvando…' : rascunho.id ? 'Salvar alterações' : 'Criar coluna'}
              </Button>
            </DialogFooter>
          </>
        )}

        <ConfirmDialog
          open={!!excluir}
          onOpenChange={(v) => { if (!v) setExcluir(null); }}
          title="Excluir esta coluna?"
          description={excluir ? oQueSomeAoExcluir(excluir) : undefined}
          destrutiva
          confirmLabel="Excluir"
          onConfirm={async () => {
            if (!excluir) return;
            try {
              await excluirColuna(excluir.id);
            } catch (e) {
              toast.error((e as Error).message || 'Erro ao excluir a coluna');
              return;
            }
            // Excluída de dentro da edição: a coluna não existe mais para editar.
            const daEdicao = rascunho?.id === excluir.id;
            setExcluir(null);
            recarregar();
            toast.success('Coluna excluída');
            if (daEdicao) {
              if (abertoDireto) fechar();
              else { setRascunho(null); setNovaOpcao(''); }
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
