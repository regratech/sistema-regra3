// Operações — eventos fechados em execução.
// Mesmo desenho da lista de campanhas (Calendário): grade de cards compactos
// com borda colorida à esquerda. Lá a cor é da categoria do evento; aqui é do
// TIPO da operação (Social, Corporativo…), definida pelo admin.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useMembership } from '@/hooks/use-membership';
import { useOperacoesEscopo } from '@/hooks/use-operacoes-escopo';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import {
  getOperacoes, getTodasAcoes, getTipos, deleteOperacao, empresaDoDono, negociosFechados,
  degustacoesDasOperacoes, ehOperacaoDeDegustacao, horaDaDegustacao, clientesDaDegustacaoFalados,
  COR_TIPO_PADRAO, type Operacao,
} from '@/lib/operacoes-store';
import type { Degustacao } from '@/lib/agenda';
import BarraFixa from '@/components/BarraFixa';
import AdminUserPicker from '@/components/AdminUserPicker';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import DoFunilDialog from '@/components/operacoes/DoFunilDialog';
import ReceitaFormDialog, { type ReceitaInicial } from '@/components/financeiro/ReceitaFormDialog';
import { useAcesso } from '@/hooks/use-acesso';
import TipoPicker from '@/components/operacoes/TipoPicker';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import {
  ClipboardList, Layers, Plus, Search, Users, MapPin, UserCircle2, ExternalLink, Pencil, Trash2,
} from 'lucide-react';
import CampoBusca from '@/components/CampoBusca';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import { combinaAlgum } from '@/lib/texto';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import CodigoBadge from '@/components/CodigoBadge';
import { textoDoCodigo } from '@/lib/codigos';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/*
  A ORDEM DOS CARTÕES (06/10/2026, "operacoes.lista"). Pedido do dono: "essas
  regras devem ter em todos os lugares que têm ações, em operações também".
  De partida, o evento mais próximo primeiro, como sempre foi (o banco já
  entregava pela data). O admin escolhe a ordem de todos; quem escolhe a dele
  fica com ela até voltar ao padrão. A ordem é viva: a operação criada ou
  editada cai no lugar certo sozinha.
*/
type CampoDaLista =
  | 'data' | 'nome' | 'tipo' | 'cliente' | 'convidados' | 'valor' | 'local' | 'andamento' | 'responsavel';
const ORDEM_DO_SISTEMA: Ordem<CampoDaLista> = { campo: 'data', asc: true };
/** O que o cartão mostra, na ordem em que aparece nele. */
const CAMPOS_DA_LISTA: Array<{ id: CampoDaLista; label: string }> = [
  { id: 'data', label: 'Data' },
  { id: 'nome', label: 'Nome' },
  { id: 'tipo', label: 'Tipo' },
  { id: 'cliente', label: 'Cliente' },
  { id: 'convidados', label: 'Convidados' },
  { id: 'valor', label: 'Valor' },
  { id: 'local', label: 'Local' },
  { id: 'andamento', label: 'Andamento' },
  { id: 'responsavel', label: 'Responsável' },
];
const CAMPOS_VALIDOS = CAMPOS_DA_LISTA.map((c) => c.id);

export default function OperacoesPage() {
  const { isMember, canEdit } = useMembership();
  // Admin vê todos os buffets, então escolhe um; dono/membro já vêm escopados.
  const { isAdmin, buffetId, owners, adminUserId, setAdminUserId, esperando } = useOperacoesEscopo();
  const podeEditar = !isMember || canEdit;
  const navigate = useNavigate();
  const qc = useQueryClient();

  // O recorte da tela sobrevive a sair e voltar — ver `useEstadoPersistente`.
  const [busca, setBusca] = useEstadoPersistente('ops.busca', '');
  const [tipoFiltro, setTipoFiltro] = useEstadoPersistente('ops.tipo', '');
  const [periodo, setPeriodo] = useEstadoPersistente<Periodo>('ops.periodo', PERIODO_VAZIO);
  const [excluir, setExcluir] = useState<Operacao | null>(null);
  // Popup de criar/editar: null fechado, 'nova' criação, ou a operação em edição.
  const [form, setForm] = useState<'nova' | Operacao | null>(null);
  // Bandeja "Do funil" e a operação nascendo de um negócio escolhido nela.
  const [doFunil, setDoFunil] = useState(false);
  const [inicial, setInicial] =
    useState<React.ComponentProps<typeof OperacaoFormDialog>['inicial']>(null);
  // O evento vai para a Operação e para o Financeiro AO MESMO TEMPO — também
  // quando nasce aqui. Salvou a operação, o faturamento abre em seguida, e o
  // checklist novo fica guardado para abrir quando o faturamento fechar.
  const { pode: podeFuncionalidade } = useAcesso();
  const podeFinanceiro = podeFuncionalidade('financeiro');
  const [novoFaturamento, setNovoFaturamento] = useState<ReceitaInicial | null>(null);
  const [checklistDepois, setChecklistDepois] = useState<string | null>(null);

  const { data: operacoes = [], isLoading } = useQuery({
    queryKey: ['operacoes', buffetId], enabled: !!buffetId, queryFn: () => getOperacoes(buffetId),
  });
  const { data: acoes = [] } = useQuery({
    queryKey: ['operacao-acoes-todas', buffetId], enabled: !!buffetId, queryFn: () => getTodasAcoes(buffetId),
  });
  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], queryFn: () => getTipos(false) });

  // A degustação de cada operação de degustação: a hora e os clientes do
  // cartão moram na agenda, não na operação. A chave fica dentro de
  // ['crm', 'compromissos'] de propósito: a agenda invalida essa raiz a cada
  // cliente que entra ou sai, e o "3 de 8" aqui acompanha. Sem o CRM o RLS
  // devolve vazio e o cartão fica só com o tipo e a data.
  const idsDeDegustacao = useMemo(
    () => operacoes.filter(ehOperacaoDeDegustacao).map((o) => o.id).sort(),
    [operacoes],
  );
  const { data: degustacoes = [] } = useQuery({
    queryKey: ['crm', 'compromissos', 'degustacoes-das-operacoes', idsDeDegustacao],
    enabled: idsDeDegustacao.length > 0,
    queryFn: () => degustacoesDasOperacoes(idsDeDegustacao),
  });
  const degustacaoDe = useMemo(() => {
    const mapa = new Map<string, Degustacao>();
    degustacoes.forEach((d) => { if (d.operacao_id) mapa.set(d.operacao_id, d); });
    return mapa;
  }, [degustacoes]);

  // Buffet → empresa do CRM → negócios fechados: a matéria-prima da bandeja
  // "Do funil". O que ainda não virou operação é decidido aqui, cruzando com o
  // lead_id das operações já carregadas.
  const { data: empresaId = null } = useQuery({
    queryKey: ['empresa-do-dono', buffetId], enabled: !!buffetId, queryFn: () => empresaDoDono(buffetId!),
  });
  const { data: fechados = [] } = useQuery({
    queryKey: ['negocios-fechados', empresaId], enabled: !!empresaId, queryFn: () => negociosFechados(empresaId!),
  });
  const aExecutar = useMemo(() => {
    const comOperacao = new Set(operacoes.map((o) => o.lead_id).filter(Boolean));
    return fechados.filter((n) => !comOperacao.has(n.id));
  }, [fechados, operacoes]);
  // Só o NÚMERO entra nas dependências do cabeçalho — depender da lista seria
  // laço infinito (ver o mesmo cuidado no Faturamento).
  const pendentesDoFunil = aExecutar.length;

  const tipoDe = useMemo(
    () => Object.fromEntries(tipos.map((x) => [x.key, x])) as Record<string, (typeof tipos)[number]>,
    [tipos],
  );
  const corDoTipo = (key: string) => tipoDe[key]?.color ?? COR_TIPO_PADRAO;
  const rotuloDoTipo = (key: string) => tipoDe[key]?.label ?? key;

  // Andamento por operação (concluídas / total).
  // Ação OCULTA fica fora da conta: o buffet escondeu porque ela não vale para
  // este evento, então contar como pendente deixaria o andamento travado em
  // algo que ninguém vai fazer.
  const progresso = useMemo(() => {
    const mapa: Record<string, { total: number; done: number; pct: number }> = {};
    acoes.forEach((a) => {
      if (a.hidden) return;
      const p = (mapa[a.operacao_id] ??= { total: 0, done: 0, pct: 0 });
      p.total++;
      if (a.status === 'Concluído') p.done++;
    });
    Object.values(mapa).forEach((p) => { p.pct = p.total ? Math.round((p.done / p.total) * 100) : 0; });
    return mapa;
  }, [acoes]);

  // Tipos no filtro: os ativos e também os desativados que ainda têm operação
  // (senão sumiria o filtro de um evento que está na tela).
  const tiposVisiveis = useMemo(
    () => tipos.filter((x) => x.active || operacoes.some((o) => o.tipo_key === x.key)),
    [tipos, operacoes],
  );

  // A busca ignora acento e caixa — ver lib/texto.
  const q = busca;
  const visiveis = useMemo(
    () => operacoes.filter((o) =>
      (!tipoFiltro || o.tipo_key === tipoFiltro) &&
      // Datas em ISO (aaaa-mm-dd): comparar como texto já ordena certo e não
      // passa por fuso horário no caminho.
      (!periodo.de || (o.event_date >= periodo.de && o.event_date <= (periodo.ate || periodo.de))) &&
      combinaAlgum([o.name, o.cliente_nome, o.local_evento, o.titulo_negocio, o.responsible, textoDoCodigo(o.codigo)], q)
    ),
    [operacoes, q, tipoFiltro, periodo],
  );

  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoDaLista>(
    'operacoes.lista', ORDEM_DO_SISTEMA, { validas: CAMPOS_VALIDOS },
  );
  // Cada campo é lido como o cartão o mostra: o tipo pelo nome (não pela
  // chave) e o andamento pela porcentagem. O que o cartão esconde da
  // degustação (cliente, convidados, valor) conta como vazio, e vazio vai
  // para o fim nas duas direções. No empate, a data e depois o nome: duas
  // festas do mesmo cliente aparecem na ordem em que acontecem.
  const emOrdem = useMemo(() => {
    const valor = (o: Operacao): string | number | null => {
      const venda = !ehOperacaoDeDegustacao(o);
      switch (ordem.campo) {
        case 'data': return o.event_date;
        case 'nome': return o.name;
        case 'tipo': return tipoDe[o.tipo_key]?.label ?? o.tipo_key;
        case 'cliente': return venda ? o.cliente_nome : null;
        case 'convidados': return venda ? o.convidados : null;
        case 'valor': return venda && o.valor_proposta != null ? Number(o.valor_proposta) : null;
        case 'local': return o.local_evento;
        case 'andamento': {
          const p = progresso[o.id];
          return p && p.total > 0 ? p.pct : null;
        }
        case 'responsavel': return o.responsible;
        default: return null;
      }
    };
    const porCampo = compararPor<Operacao>(valor, ordem.asc);
    const porData = compararPor<Operacao>((o) => o.event_date, true);
    const porNome = compararPor<Operacao>((o) => o.name, true);
    return [...visiveis].sort((a, b) => porCampo(a, b) || porData(a, b) || porNome(a, b));
  }, [visiveis, ordem, tipoDe, progresso]);

  useSetHeaderActions(
    podeEditar ? (
      <>
        <Button variant="outline" onClick={() => setDoFunil(true)} title="Negócios fechados no funil que ainda não viraram operação">
          <Layers className="h-4 w-4" />
          <span className="hidden sm:inline">Do funil</span>
          {pendentesDoFunil > 0 && (
            <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {pendentesDoFunil}
            </span>
          )}
        </Button>
        <Button onClick={() => setForm('nova')} title="Novo evento">
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Novo</span>
        </Button>
      </>
    ) : null,
    [podeEditar, pendentesDoFunil],
  );

  const confirmarExclusao = async () => {
    if (!excluir) return;
    const eraDegustacao = ehOperacaoDeDegustacao(excluir);
    try {
      await deleteOperacao(excluir.id);
      toast.success(eraDegustacao
        ? 'Operação excluída. A degustação continua na agenda, sem checklist'
        : 'Operação excluída (o faturamento dela saiu junto)');
      setExcluir(null);
      qc.invalidateQueries({ queryKey: ['operacoes'] });
      qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
      // A exclusão derruba o faturamento vinculado e devolve o negócio à
      // bandeja "Do funil" — os dois lados precisam recarregar.
      qc.invalidateQueries({ queryKey: ['fin'] });
      qc.invalidateQueries({ queryKey: ['negocios-fechados'] });
      // A degustação fica sem operação (o banco solta o operacao_id): o painel
      // dela na agenda passa a oferecer "abrir de novo".
      if (eraDegustacao) qc.invalidateQueries({ queryKey: ['crm', 'compromissos'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    }
  };

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa>
        {/* Mesma barra do Calendário, na mesma ordem: usuário, os filtros em
            ícone e o "novo" em cima; a busca sozinha na linha de baixo. */}
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <div className="shrink-0">
              <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />
            </div>
          )}
          {/* A busca desce para a linha de baixo no celular (`order-last` +
              largura cheia) — ver o mesmo padrão no Calendário. */}
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar evento…"
            className="order-last w-full sm:order-none sm:w-auto sm:flex-1 sm:basis-0"
          />
          {/* Período: o mesmo calendário de intervalo do Calendário. */}
          <FiltroPeriodo valor={periodo} onChange={setPeriodo} className="sm:w-44" />
          {/* Tipo em ÍCONE: a bolinha assume a cor do tipo escolhido e diz qual
              filtro está ligado sem gastar uma caixa de texto na barra. */}
          <TipoPicker
            tipos={tiposVisiveis}
            value={tipoFiltro}
            onChange={setTipoFiltro}
            permiteTodos
            compacto
            podeCriar={isAdmin}
            className="sm:w-52"
          />
          {/* ORDENAR: os cartões não têm cabeçalho para clicar, então o menu
              faz o papel dele, no computador e no celular. Ao lado, o voltar,
              que só aparece para quem tem a ordem própria. `[&>button]`: os
              dois ganham a altura dos vizinhos (h-10), senão a faixa fica
              torta; é a mesma medida das Próximas ações. */}
          <div className="flex shrink-0 items-center gap-0.5">
            <div className="flex [&>button]:h-10 [&>button]:w-10">
              <OrdenarPorMenu
                colunas={CAMPOS_DA_LISTA}
                ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                onOrdenar={(c) => ordenar(c as CampoDaLista)}
              />
            </div>
            <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="h-10 w-10 rounded-lg" />
          </div>
          {podeEditar && (
            <div className="ml-auto flex shrink-0 items-center gap-2 lg:hidden">
              {/* O MESMO selo do cabeçalho largo: em tela estreita é este botão
                  que aparece, e sem o número a pendência ficava invisível. */}
              <Button variant="outline" onClick={() => setDoFunil(true)} className="px-2.5 sm:px-4" title="Negócios fechados a executar">
                <Layers className="h-4 w-4" />
                <span className="hidden sm:inline">Do funil</span>
                {pendentesDoFunil > 0 && (
                  <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {pendentesDoFunil}
                  </span>
                )}
              </Button>
              <Button onClick={() => setForm('nova')} title="Novo evento" className="px-2.5 sm:px-4">
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Novo</span>
              </Button>
            </div>
          )}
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
          {podeEditar && !q && !tipoFiltro && !periodo.de && (
            <p className="mt-1 text-sm text-muted-foreground">
              {pendentesDoFunil > 0
                ? `Há ${pendentesDoFunil} negócio(s) fechado(s) no funil esperando virar operação. Abra “Do funil”.`
                : 'Fechou um evento? Ele aparece em “Do funil” quando o negócio fecha no CRM. Ou crie direto em “Novo”.'}
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">
          {emOrdem.map((o) => {
            const prog = progresso[o.id];
            const cor = corDoTipo(o.tipo_key);
            // Degustação: sem cliente, convidados, valor nem negócio (ela não
            // tem nada disso). A hora e os clientes vêm da agenda, quando der.
            const degustacao = ehOperacaoDeDegustacao(o);
            const dg = degustacao ? degustacaoDe.get(o.id) : undefined;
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
                      {dg && ` · ${horaDaDegustacao(dg)}`}
                    </p>
                    <h3 className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[15px] font-bold leading-tight text-foreground" title={o.name}>
                      <CodigoBadge codigo={o.codigo} title="Código da operação" />
                      <span className="truncate">{o.name}</span>
                    </h3>
                    {!degustacao && o.titulo_negocio && (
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
                  {/* A individual tem um cliente só, e o nome dele já vem no
                      nome da operação: o "1 de 1" seria ruído. */}
                  {dg && dg.tipo === 'degustacao_coletiva' && (
                    <p className="flex items-center gap-1 truncate">
                      <Users className="h-3 w-3 shrink-0" /> {clientesDaDegustacaoFalados(dg)}
                    </p>
                  )}
                  {!degustacao && o.cliente_nome && (
                    <p className="flex items-center gap-1 truncate">
                      <UserCircle2 className="h-3 w-3 shrink-0" />
                      {/* Leva direto à ficha: telefone, restrições e histórico
                          do cliente a um clique de quem está executando. */}
                      <Link
                        to={`/cadastros/clientes/${o.cliente_id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="truncate hover:text-primary hover:underline"
                      >
                        {o.cliente_nome}
                      </Link>
                    </p>
                  )}
                  {!degustacao && (
                    <p className="flex flex-wrap items-center gap-x-2.5">
                      {o.convidados != null && (
                        <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> {o.convidados}</span>
                      )}
                      {o.valor_proposta != null && (
                        <span className="font-semibold text-foreground">{brl.format(Number(o.valor_proposta))}</span>
                      )}
                    </p>
                  )}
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
                    {/* A degustação não se edita aqui: o formulário é de
                        evento vendido (cliente, valor), e dia, hora e clientes
                        são da agenda, que leva a operação junto. */}
                    {degustacao ? (
                      <InfoDica compacto rotulo="Onde mudar esta degustação">
                        Dia, hora e clientes da degustação se mudam na Agenda comercial. A operação acompanha sozinha.
                      </InfoDica>
                    ) : (
                      <button
                        onClick={() => setForm(o)}
                        className="inline-flex items-center gap-1 rounded-md bg-muted px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/70"
                        title="Editar operação"
                      >
                        <Pencil className="h-3 w-3" /> Editar
                      </button>
                    )}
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
        onOpenChange={(o) => { if (!o) { setForm(null); setInicial(null); } }}
        operacao={form === 'nova' ? null : form}
        buffetId={buffetId}
        // Escolhido na bandeja "Do funil", o cadastro nasce preenchido.
        inicial={inicial}
        // Criou → o faturamento abre em seguida (operação e financeiro
        // recebem o evento juntos) e o checklist novo abre quando ele fechar.
        // Sem o Financeiro liberado, vai direto ao checklist, como antes.
        onSalvo={(op) => {
          if (form !== 'nova') return;
          if (podeFinanceiro && empresaId) {
            setChecklistDepois(op.id);
            setNovoFaturamento({
              descricao: op.name,
              cliente_id: op.cliente_id,
              cliente_nome: op.cliente_nome ?? '',
              operacao_id: op.id,
              valor_operacao: op.valor_proposta != null ? Number(op.valor_proposta) : null,
              data_evento: op.event_date,
            });
          } else {
            navigate(`/operacoes/${op.id}`);
          }
        }}
      />

      {/* A mesma venda, do lado do dinheiro — lançou ou fechou sem lançar, o
          evento continua na bandeja "A faturar" até alguém faturar. */}
      <ReceitaFormDialog
        open={!!novoFaturamento}
        onOpenChange={(v) => {
          if (!v) {
            setNovoFaturamento(null);
            // Faturado ou não, a execução segue: abre o checklist recém-criado.
            if (checklistDepois) { navigate(`/operacoes/${checklistDepois}`); setChecklistDepois(null); }
          }
        }}
        receita={null}
        inicial={novoFaturamento}
        empresaId={empresaId}
        podeEditar={podeEditar}
      />

      {/* A fila do funil: negócios fechados esperando virar operação. */}
      <DoFunilDialog
        open={doFunil}
        onOpenChange={setDoFunil}
        negocios={aExecutar}
        onEscolher={(base) => { setInicial(base); setForm('nova'); }}
      />

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title="Excluir operação"
        description={excluir && ehOperacaoDeDegustacao(excluir)
          // A degustação não tem faturamento nem negócio: o que se perde é o
          // checklist. Os clientes seguem marcados na agenda.
          ? `"${excluir.name}" será excluída com o checklist. Os clientes continuam na agenda, mas a degustação fica sem checklist. Dá para abrir a operação de novo pelo painel da degustação na Agenda comercial. Deseja continuar?`
          : `"${excluir?.name ?? ''}" será excluída com o checklist e o faturamento vinculado (parcelas e recebimentos). O negócio volta para a bandeja "Do funil". Deseja continuar?`}
        confirmLabel="Excluir"
        onConfirm={confirmarExclusao}
      />
    </div>
  );
}
