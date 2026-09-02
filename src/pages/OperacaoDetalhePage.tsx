// Detalhe da operação: ficha do evento + checklist em BLOCOS e AÇÕES.
//
// Mesmo formato do cronograma de campanhas (Calendário): cada bloco é um card
// com sua tabela — o que fazer, responsável, dias p/ entrega, data, status —
// e tudo se edita na própria linha. O conteúdo padrão de cada bloco vem do
// tipo de evento, montado pelo admin em "Editar ações de eventos".
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useLocation, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getOperacao, getAcoesDaOperacao, getTipos, addAcao, updateAcao, deleteAcao,
  ocultarBloco, aplicarPadraoDoTipo, dataDaAcao, empresaDoDono, getEquipeDoBuffet,
  meuUsuarioId, OPCOES_STATUS_ACAO, type OperacaoAcao, type StatusAcao,
} from '@/lib/operacoes-store';
import { colunasDaEtapa, listarColunas, type ColunaPersonalizada } from '@/lib/colunas-store';
import { useOrdemColunas } from '@/hooks/use-ordem-colunas';
import CampoExtra from '@/components/CampoExtra';
import ColunasPersonalizadasDialog from '@/components/ColunasPersonalizadasDialog';
import ThArrastavel from '@/components/ThArrastavel';
import BarraFixa from '@/components/BarraFixa';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import FinanceiroDaOperacao from '@/components/financeiro/FinanceiroDaOperacao';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import Selecao from '@/components/Selecao';
import {
  ArrowLeft, Pencil, Plus, Trash2, Users, MapPin, UserCircle2, StickyNote, Layers, Lock, Eye, EyeOff,
  Columns3,
} from 'lucide-react';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const statusClass = (s: string) =>
  s === 'Concluído' ? 'status-concluido' : s === 'Iniciado' ? 'status-iniciado' : 'status-pendente';

const rowClass = (s: string) =>
  s === 'Concluído' ? 'row-concluido' : s === 'Iniciado' ? '' : 'row-pendente';

/** Fora do componente para ter identidade estável entre renders. */
const SEM_ACOES: OperacaoAcao[] = [];

export default function OperacaoDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  /*
    VOLTAR para de onde a pessoa veio.

    A operação é aberta de quatro telas diferentes — faturamento, cliente,
    próximas ações e a própria lista —, e a seta mandava todo mundo para
    /operacoes. Quem estava conferindo uma parcela ia parar numa lista de
    eventos e tinha que refazer o caminho inteiro, filtro e busca inclusive.

    Quem chama pode dizer o destino em `state.voltar` e ganha o nome escrito
    no botão. Sem isso, a seta anda uma casa no histórico do navegador — que é
    o mesmo lugar, só sem o rótulo. E quando não há histórico (link colado,
    aba nova), aí sim a lista de operações é o destino honesto.
  */
  const volta = (location.state as { voltar?: { href: string; rotulo: string } } | null)?.voltar;
  const temHistorico = location.key !== 'default';
  const voltar = () => {
    if (volta) navigate(volta.href);
    else if (temHistorico) navigate(-1);
    else navigate('/operacoes');
  };
  const qc = useQueryClient();
  const { user } = useAuth();
  const membership = useMembership();
  const { isMember, canEdit, isEditor, name: meuNome, ownerId } = membership;
  const donoId = ownerId ?? user?.id ?? '';

  const { isAdmin } = useIsAdmin();
  const podeEditarTudo = !isMember || membership.isTeamAdmin;
  // Editor mexe só nas ações em que é o responsável (o RLS garante; a UI espelha).
  // Compara VÍNCULO, não nome: com string, dois homônimos na equipe dariam
  // acesso um ao trabalho do outro, e renomear um membro tirava o acesso dele.
  const { data: meuUsuario = null } = useQuery({
    queryKey: ['meu-usuario-crm'], queryFn: meuUsuarioId,
  });
  const podeMexer = (a: OperacaoAcao) =>
    podeEditarTudo || (isEditor && !!meuUsuario && a.responsavel_usuario_id === meuUsuario);

  // O que é PADRÃO (veio do tipo) o buffet não altera: só o admin muda o método.
  // O buffet acrescenta o que é dele e esconde o que não se aplica.
  const ehPadrao = (a: OperacaoAcao) => !a.is_user_created;
  // Ocultar: o admin pode marcar a ação do método como obrigatória. O que o
  // próprio buffet criou é sempre dele, então sempre pode ser ocultado.
  const podeOcultar = (a: OperacaoAcao) => isAdmin || a.is_user_created || a.hideable !== false;
  const podeEditarTexto = (a: OperacaoAcao) =>
    podeMexer(a) && (isAdmin || a.is_user_created || a.editable === true);
  // Excluir de vez: só o que o próprio buffet criou (o admin apaga qualquer).
  const podeExcluir = (a: OperacaoAcao) => podeEditarTudo && (isAdmin || a.is_user_created);
  // Bloco padrão = tem alguma ação do método. Não se renomeia nem se apaga:
  // esconde-se (o admin, esse sim, mexe no padrão em "Editar ações de eventos").
  const blocoEhPadrao = (bloco: string) =>
    !isAdmin && acoes.some((a) => a.bloco === bloco && ehPadrao(a));

  const { data: operacao, isLoading } = useQuery({
    queryKey: ['operacao', id], enabled: !!id, queryFn: () => getOperacao(id!),
  });
  // `SEM_ACOES` e não `[]`: o valor padrão do `useQuery` é avaliado a cada
  // render, e um array novo alimentava o efeito logo abaixo — que grava estado,
  // que renderiza de novo, que cria outro array. Enquanto a consulta não
  // respondia, a tela girava até o React cortar com "Maximum update depth".
  const { data: acoesServidor = SEM_ACOES } = useQuery({
    queryKey: ['operacao-acoes', id], enabled: !!id, queryFn: () => getAcoesDaOperacao(id!),
  });
  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], queryFn: () => getTipos(false) });
  // A equipe é a do buffet DONO da operação — o admin abrindo a operação de um
  // cliente precisa ver os membros daquele buffet, não os dele.
  const donoDaOperacao = operacao?.user_id ?? donoId;
  const { data: empresaDaOperacao = null } = useQuery({
    queryKey: ['empresa-do-dono', donoDaOperacao],
    enabled: !!donoDaOperacao,
    queryFn: () => empresaDoDono(donoDaOperacao),
  });
  const { data: equipe = [] } = useQuery({
    queryKey: ['equipe-do-buffet', empresaDaOperacao],
    enabled: !!empresaDaOperacao,
    queryFn: () => getEquipeDoBuffet(empresaDaOperacao!),
  });

  // Cópia local: a linha responde na hora e a gravação vai por trás.
  const [acoes, setAcoes] = useState<OperacaoAcao[]>([]);
  useEffect(() => { setAcoes(acoesServidor); }, [acoesServidor]);

  const [editarOperacao, setEditarOperacao] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [novoBlocoAberto, setNovoBlocoAberto] = useState(false);
  // Colunas personalizadas (definidas pelo admin, por etapa).
  const [colunasAbertas, setColunasAbertas] = useState(false);
  const { data: colunasCustom = [] } = useQuery({
    queryKey: ['acao-colunas'], staleTime: 5 * 60_000, queryFn: () => listarColunas(),
  });
  // A ordem das colunas vale para todos os buffets: só admin arrasta.
  const arrastarColuna = useOrdemColunas(colunasCustom, isAdmin);
  const [renomearBloco, setRenomearBloco] = useState<string | null>(null);
  const [excluirAcao, setExcluirAcao] = useState<OperacaoAcao | null>(null);
  const [excluirBloco, setExcluirBloco] = useState<string | null>(null);

  // Texto e notas gravam com folga; select e data gravam na hora.
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['operacao-acoes', id] });
    qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
  };

  const blocos = useMemo(() => {
    const mapa = new Map<string, OperacaoAcao[]>();
    acoes.forEach((a) => (mapa.get(a.bloco) ?? mapa.set(a.bloco, []).get(a.bloco)!).push(a));
    return [...mapa.entries()];
  }, [acoes]);

  /** Atualiza a linha na tela e agenda (ou faz) a gravação. */
  const mudar = (a: OperacaoAcao, campo: keyof OperacaoAcao, valor: unknown, comFolga = false) => {
    setAcoes((prev) => prev.map((x) => (x.id === a.id ? { ...x, [campo]: valor } as OperacaoAcao : x)));

    const gravar = async () => {
      try {
        const patch: Partial<OperacaoAcao> = { [campo]: valor } as Partial<OperacaoAcao>;
        // Mudou "dias p/ entrega" → a data de entrega acompanha.
        if (campo === 'days_to_delivery' && operacao) {
          patch.delivery_date = valor === null ? null : dataDaAcao(operacao.event_date, Number(valor));
          setAcoes((prev) => prev.map((x) => (x.id === a.id ? { ...x, delivery_date: patch.delivery_date! } : x)));
        }
        await updateAcao(a.id, patch);
        // Grava também no CACHE desta tela. Sem isto, a alteração só existia no
        // estado local: ao sair e voltar dentro do minuto de cache, a lista era
        // reposta do último fetch e a ação voltava a aparecer oculta.
        // `setQueryData` em vez de `invalidate` de propósito — invalidar
        // dispararia um refetch que atropelaria o texto ainda sendo digitado.
        qc.setQueryData<OperacaoAcao[]>(['operacao-acoes', id], (antigas) =>
          antigas?.map((x) => (x.id === a.id ? { ...x, ...patch } : x)));
        qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
      } catch (e) {
        toast.error((e as Error).message || 'Sem permissão para alterar esta ação');
        recarregar();
      }
    };

    const chave = `${a.id}:${String(campo)}`;
    if (timers.current[chave]) clearTimeout(timers.current[chave]);
    if (comFolga) timers.current[chave] = setTimeout(gravar, 600);
    else gravar();
  };

  const adicionarAcao = async (bloco: string) => {
    if (!operacao) return;
    try {
      const doBloco = acoes.filter((x) => x.bloco === bloco);
      const maxOrder = Math.max(0, ...doBloco.map((x) => x.sort_order));
      // Herda o prazo da última ação do bloco: quase sempre é o que se quer,
      // e o campo continua editável na linha.
      const dias = doBloco.length ? doBloco[doBloco.length - 1].days_to_delivery : null;
      await addAcao({
        operacao_id: operacao.id,
        user_id: operacao.user_id,
        bloco,
        what_to_do: '',
        days_to_delivery: dias,
        delivery_date: dias !== null ? dataDaAcao(operacao.event_date, dias) : null,
        status: 'Pendente',
        responsavel_usuario_id: null,
        notes: '',
        sort_order: maxOrder + 10,
        is_user_created: true,
      });
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao adicionar');
    }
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

  const alternarBloco = async (bloco: string, ocultar: boolean) => {
    if (!id) return;
    setAcoes((prev) => prev.map((a) => (a.bloco === bloco ? { ...a, hidden: ocultar } : a)));
    try {
      await ocultarBloco(id, bloco, ocultar);
      // Mesmo motivo do `mudar`: o cache da tela precisa saber do que mudou.
      qc.setQueryData<OperacaoAcao[]>(['operacao-acoes', id], (antigas) =>
        antigas?.map((x) => (x.bloco === bloco ? { ...x, hidden: ocultar } : x)));
      qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao alterar o bloco');
      recarregar();
    }
  };

  const confirmarExcluirBloco = async () => {
    if (!excluirBloco) return;
    try {
      await Promise.all(acoes.filter((a) => a.bloco === excluirBloco).map((a) => deleteAcao(a.id)));
      toast.success('Bloco excluído');
      setExcluirBloco(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir o bloco');
    }
  };

  const salvarNovoBloco = async (nome: string) => {
    if (!operacao) return;
    if (acoes.some((a) => a.bloco.toLowerCase() === nome.toLowerCase())) {
      toast.error('Já existe um bloco com esse nome');
      return;
    }
    await adicionarAcao(nome);
  };

  const aplicarRenomearBloco = async (novo: string) => {
    if (!renomearBloco) return;
    try {
      await Promise.all(
        acoes.filter((a) => a.bloco === renomearBloco).map((a) => updateAcao(a.id, { bloco: novo }))
      );
      setRenomearBloco(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao renomear');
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
  const atrasada = (a: OperacaoAcao) => a.status !== 'Concluído' && !!a.delivery_date && a.delivery_date < hoje;
  const classeDaData = (a: OperacaoAcao) => (atrasada(a) ? 'text-destructive font-semibold' : 'text-foreground');
  const podeAdicionar = podeEditarTudo || canEdit;

  // Helpers das colunas personalizadas (os HOOKS delas ficam lá em cima, antes
  // dos returns condicionais — Rules of Hooks).
  const colunasDoBloco = (bloco: string) => colunasDaEtapa(colunasCustom, 'operacao', bloco);
  const campoExtra = (a: OperacaoAcao, colunaId: string, v: unknown) =>
    mudar(a, 'campos_extras', { ...(a.campos_extras ?? {}), [colunaId]: v });

  /** Conteúdo de UMA célula, escolhido pela coluna — a linha é montada
   *  percorrendo o catálogo, e é isso que deixa o admin reordenar arrastando. */
  const celulaDaColuna = (a: OperacaoAcao, c: ColunaPersonalizada) => {
    switch (c.chave) {
      case 'what_to_do': return campoTexto(a);
      case 'responsavel':
        return (
          <ResponsavelPicker
            value={a.responsavel_usuario_id ?? ''}
            pessoas={equipe}
            onChange={(id) => mudar(a, 'responsavel_usuario_id', id || null)}
            canEdit={podeEditarTudo}
          />
        );
      case 'dias':   return campoDias(a);
      case 'data':   return campoData(a);
      case 'status': return campoStatus(a);
      default:
        return (
          <CampoExtra
            coluna={c}
            valor={(a.campos_extras ?? {})[c.id]}
            disabled={!podeMexer(a)}
            onChange={(v) => campoExtra(a, c.id, v)}
          />
        );
    }
  };

  const larguraDaColuna = (c: ColunaPersonalizada) =>
    c.chave === 'what_to_do' ? 'min-w-[220px]'
      : c.chave === 'responsavel' || c.chave === 'status' ? 'w-32'
        : c.chave === 'data' ? 'w-36'
          : c.chave === 'dias' ? 'w-28' : 'w-36';

  // ── Peças reaproveitadas nas duas versões (tabela e cartão) ──
  const campoTexto = (a: OperacaoAcao) =>
    podeEditarTexto(a) ? (
      <input
        type="text"
        value={a.what_to_do}
        onChange={(e) => mudar(a, 'what_to_do', e.target.value, true)}
        placeholder="Insira sua ação…"
        className="w-full rounded bg-transparent px-1 text-sm font-medium text-foreground placeholder:text-muted-foreground/40 focus:bg-primary/5 focus:outline-none"
      />
    ) : (
      <span className="flex items-center gap-1.5 px-1 text-sm font-medium text-foreground"
        title="Ação padrão do método — não editável">
        <Lock className="h-3 w-3 shrink-0 text-muted-foreground/60" /> {a.what_to_do || '—'}
      </span>
    );

  const campoDias = (a: OperacaoAcao) => (
    <input
      type="number"
      value={a.days_to_delivery ?? ''}
      readOnly={!podeMexer(a)}
      onChange={(e) => mudar(a, 'days_to_delivery', e.target.value ? parseInt(e.target.value) : null, true)}
      className="w-14 rounded-md border border-transparent bg-transparent px-1 py-1 text-center text-sm font-medium text-foreground transition-colors hover:border-border read-only:cursor-default focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
    />
  );

  const campoData = (a: OperacaoAcao) => (
    <input
      type="date"
      value={a.delivery_date ?? ''}
      readOnly={!podeMexer(a)}
      title={atrasada(a) ? 'Entrega atrasada' : undefined}
      onChange={(e) => mudar(a, 'delivery_date', e.target.value || null)}
      className={`rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium transition-colors hover:border-border read-only:cursor-default focus:border-primary/50 focus:bg-primary/5 focus:outline-none ${classeDaData(a)}`}
    />
  );

  const campoStatus = (a: OperacaoAcao) => (
    <Selecao
      variante="pilula"
      value={a.status}
      disabled={!podeMexer(a)}
      onChange={(v) => mudar(a, 'status', v as StatusAcao)}
      options={OPCOES_STATUS_ACAO}
      className={`rounded-md border-0 px-2.5 py-1 text-xs font-bold ${statusClass(a.status)}`}
    />
  );

  const acoesDaLinha = (a: OperacaoAcao) => (
    <div className="flex items-center gap-1">
      {/* Visível: é assim que o buffet tira do caminho uma ação do método que
          não se aplica a este evento — sem apagar o padrão. O admin pode
          travar caso a caso (`hideable`): aí nem o dono tira do checklist. */}
      <Switch
        checked={!a.hidden}
        disabled={!podeMexer(a) || !podeOcultar(a)}
        onCheckedChange={() => mudar(a, 'hidden', !a.hidden)}
        title={
          !podeOcultar(a)
            ? 'Ação obrigatória do método — não dá para ocultar'
            : a.hidden ? 'Ação oculta — não aparece em Próximas Ações' : 'Ação visível'
        }
        className="scale-75 data-[state=checked]:bg-success"
      />
      <Popover>
        <PopoverTrigger asChild>
          <button
            className={`p-1 transition-colors ${a.notes ? 'text-primary' : 'text-muted-foreground/40 hover:text-muted-foreground'}`}
            title="Notas"
          >
            <StickyNote className="h-4 w-4" fill={a.notes ? 'hsl(var(--primary))' : 'none'} />
          </button>
        </PopoverTrigger>
        <PopoverContent className="pointer-events-auto w-72" align="end">
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">Notas</label>
          <textarea
            value={a.notes ?? ''}
            readOnly={!podeMexer(a)}
            onChange={(e) => mudar(a, 'notes', e.target.value, true)}
            className="w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            rows={4}
            placeholder="Adicionar notas..."
          />
        </PopoverContent>
      </Popover>
      {podeExcluir(a) && (
        <button
          onClick={() => setExcluirAcao(a)}
          className="p-1 text-destructive/60 transition-colors hover:text-destructive"
          title="Excluir ação"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  const cabecalhoDoBloco = (bloco: string, lista: OperacaoAcao[]) => {
    const padrao = blocoEhPadrao(bloco);
    const todoOculto = lista.length > 0 && lista.every((a) => a.hidden);
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2.5 sm:px-5">
        <h3 className={`flex min-w-0 items-center gap-2 text-sm font-bold ${todoOculto ? 'text-muted-foreground' : 'text-foreground'}`}>
          <Layers className="h-4 w-4 shrink-0 text-muted-foreground/60" />
          <span className="truncate">{bloco}</span>
          {padrao && (
            <span title="Bloco do método — o conteúdo padrão é definido pela Regra 3">
              <Lock className="h-3 w-3 shrink-0 text-muted-foreground/60" />
            </span>
          )}
          {todoOculto && <span className="shrink-0 text-[11px] font-medium">(oculto)</span>}
        </h3>
        {podeAdicionar && (
          <div className="flex shrink-0 items-center gap-2">
            {/* Acrescentar ação vale para qualquer bloco, inclusive os do método. */}
            <button
              onClick={() => adicionarAcao(bloco)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
            >
              <Plus className="h-3.5 w-3.5" /> Adicionar ação
            </button>
            {podeEditarTudo && (
              <>
                <button
                  onClick={() => alternarBloco(bloco, !todoOculto)}
                  title={todoOculto ? 'Mostrar o bloco' : 'Ocultar o bloco inteiro'}
                  className="p-1 text-muted-foreground/60 transition-colors hover:text-foreground"
                >
                  {todoOculto ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
                {/* Renomear e excluir só valem para bloco criado pelo buffet:
                    o do método se esconde, não se apaga. */}
                {!padrao && (
                  <>
                    <button onClick={() => setRenomearBloco(bloco)} title="Renomear bloco"
                      className="p-1 text-muted-foreground/60 transition-colors hover:text-primary">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => setExcluirBloco(bloco)} title="Excluir bloco"
                      className="p-1 text-destructive/60 transition-colors hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6">
      <BarraFixa>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={voltar}
            title={volta ? `Voltar para ${volta.rotulo}` : 'Voltar'}
            className="flex shrink-0 items-center gap-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="h-5 w-5" />
            {/* O nome do destino só aparece quando ele é SABIDO — e some no
                celular, onde a largura pertence ao nome do evento. */}
            {volta && (
              <span className="hidden text-[13px] font-medium sm:inline">{volta.rotulo}</span>
            )}
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold text-foreground">{operacao.name}</h1>
            <p className="text-[12.5px] text-muted-foreground">
              {format(parseISO(operacao.event_date), 'dd/MM/yyyy')} · {tipoLabel}
            </p>
          </div>
          {podeEditarTudo && (
            // Só o lápis: ao lado do nome do evento, o rótulo era palavra
            // gasta — o ícone sozinho já diz o que faz (e o title explica).
            <Button variant="outline" size="icon" onClick={() => setEditarOperacao(true)} title="Editar operação">
              <Pencil className="h-4 w-4" />
            </Button>
          )}
        </div>
      </BarraFixa>

      {/* Ficha do evento */}
      <section className="glass-strong mb-5 animate-fade-in rounded-2xl p-5 shadow-sm">
        <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {operacao.cliente_nome && (
            <p className="flex items-center gap-1.5 text-foreground">
              <UserCircle2 className="h-4 w-4 text-muted-foreground" />
              <Link
                to={`/crm/clientes/${operacao.cliente_id}`}
                className="truncate hover:text-primary hover:underline"
                title="Abrir a ficha do cliente"
              >
                {operacao.cliente_nome}
              </Link>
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

      {/* Como está o dinheiro deste evento. Some para quem não tem Financeiro. */}
      <FinanceiroDaOperacao operacaoId={operacao.id} eventDate={operacao.event_date} />

      {/* Barra do checklist */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-foreground">Checklist da operação</h2>
        {podeAdicionar && (
          <div className="flex flex-wrap items-center gap-1.5">
            {/* No celular os botões ficam só com o ícone — o title diz o resto. */}
            <Button variant="outline" onClick={aplicarPadrao} disabled={aplicando} title="Aplicar ações padrão">
              <Layers className="h-4 w-4" />
              <span className="hidden sm:inline">{aplicando ? 'Aplicando…' : 'Aplicar ações padrão'}</span>
            </Button>
            {isAdmin && (
              <Button variant="outline" onClick={() => setColunasAbertas(true)} title="Colunas personalizadas">
                <Columns3 className="h-4 w-4" />
                <span className="hidden sm:inline">Colunas</span>
              </Button>
            )}
            <Button onClick={() => setNovoBlocoAberto(true)} title="Novo bloco">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Novo</span>
            </Button>
          </div>
        )}
      </div>

      {blocos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Este tipo de evento ainda não tem ações padrão.
          {podeAdicionar ? ' Crie um bloco por aqui, ou peça ao admin para montar o padrão do tipo.' : ''}
        </div>
      ) : (
        <>
          {/* Desktop: uma tabela por bloco */}
          <div className="hidden md:block">
            {blocos.map(([bloco, lista]) => (
              <div key={bloco} className="glass mb-4 overflow-hidden rounded-2xl">
                {cabecalhoDoBloco(bloco, lista)}
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {colunasDoBloco(bloco).map((c) => (
                        <ThArrastavel
                          key={c.id}
                          id={c.id}
                          arrastar={arrastarColuna}
                          className={`px-4 py-2.5 ${c.chave === 'dias' ? 'text-center' : 'text-left'} ${larguraDaColuna(c)}`}
                        >
                          {c.label}
                        </ThArrastavel>
                      ))}
                      <th className="w-20 px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((a) => (
                      <tr key={a.id} className={`border-b border-border/60 last:border-0 ${rowClass(a.status)}`}>
                        {colunasDoBloco(bloco).map((c) => (
                          <td key={c.id} className={`px-4 py-2 ${c.chave === 'dias' ? 'text-center' : ''}`}>
                            {celulaDaColuna(a, c)}
                          </td>
                        ))}
                        <td className="px-4 py-2">{acoesDaLinha(a)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* Celular: cartões empilhados */}
          <div className="space-y-4 md:hidden">
            {blocos.map(([bloco, lista]) => (
              <div key={bloco} className="glass overflow-hidden rounded-2xl">
                {cabecalhoDoBloco(bloco, lista)}
                <div className="divide-y divide-border/60">
                  {lista.map((a) => (
                    <div key={a.id} className={`p-4 ${rowClass(a.status)}`}>
                      {/* Rótulo e controles na mesma linha; o campo vem inteiro
                          embaixo — mesma anatomia do cartão das campanhas. */}
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">O que fazer</span>
                        {acoesDaLinha(a)}
                      </div>
                      {campoTexto(a)}

                      {/* Mesma ordem do desktop: reordenar no cabeçalho vale
                          aqui também. "O que fazer" já apareceu acima. */}
                      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
                        {colunasDoBloco(bloco)
                          .filter((c) => c.chave !== 'what_to_do')
                          .map((c) => (
                            <div key={c.id} className="min-w-0">
                              <span className="block truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{c.label}</span>
                              <div className="mt-1">{celulaDaColuna(a, c)}</div>
                            </div>
                          ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <ColunasPersonalizadasDialog
        aberto={colunasAbertas}
        onFechar={() => setColunasAbertas(false)}
        escopoPadrao="operacao"
      />

      <OperacaoFormDialog
        open={editarOperacao}
        onOpenChange={setEditarOperacao}
        operacao={operacao}
      />

      <InputDialog
        open={novoBlocoAberto}
        onOpenChange={setNovoBlocoAberto}
        title="Novo bloco"
        placeholder='Ex.: "Comercial", "Pré-produção", "Dia do evento"'
        onConfirm={salvarNovoBloco}
      />
      <InputDialog
        open={!!renomearBloco}
        onOpenChange={(o) => { if (!o) setRenomearBloco(null); }}
        title="Renomear bloco"
        defaultValue={renomearBloco ?? ''}
        onConfirm={aplicarRenomearBloco}
      />

      <ConfirmDialog
        open={!!excluirAcao}
        onOpenChange={(o) => { if (!o) setExcluirAcao(null); }}
        title="Excluir ação"
        description={`"${excluirAcao?.what_to_do || 'Ação sem descrição'}" será removida do checklist.`}
        confirmLabel="Excluir"
        onConfirm={confirmarExcluirAcao}
      />
      <ConfirmDialog
        open={!!excluirBloco}
        onOpenChange={(o) => { if (!o) setExcluirBloco(null); }}
        title="Excluir bloco"
        description={`O bloco "${excluirBloco ?? ''}" e todas as ações dele saem desta operação.`}
        confirmLabel="Excluir"
        onConfirm={confirmarExcluirBloco}
      />
    </div>
  );
}
