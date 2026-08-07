// Detalhe da operação: ficha do evento + checklist em BLOCOS e AÇÕES.
//
// Mesmo formato do cronograma de campanhas (Calendário): cada bloco é um card
// com sua tabela — o que fazer, responsável, dias p/ entrega, data, status —
// e tudo se edita na própria linha. O conteúdo padrão de cada bloco vem do
// tipo de evento, montado pelo admin em "Editar ações de eventos".
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getOperacao, getAcoesDaOperacao, getTipos, addAcao, updateAcao, deleteAcao,
  ocultarBloco, aplicarPadraoDoTipo, dataDaAcao, type OperacaoAcao, type StatusAcao,
} from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import {
  ArrowLeft, Pencil, Plus, Trash2, Users, MapPin, UserCircle2, StickyNote, Layers, Lock, Eye, EyeOff,
} from 'lucide-react';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const statusClass = (s: string) =>
  s === 'Concluído' ? 'status-concluido' : s === 'Iniciado' ? 'status-iniciado' : 'status-pendente';

const rowClass = (s: string) =>
  s === 'Concluído' ? 'row-concluido' : s === 'Iniciado' ? '' : 'row-pendente';

export default function OperacaoDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const membership = useMembership();
  const { isMember, canEdit, isEditor, name: meuNome, ownerId } = membership;
  const donoId = ownerId ?? user?.id ?? '';

  const { isAdmin } = useIsAdmin();
  const podeEditarTudo = !isMember || membership.isTeamAdmin;
  // Editor mexe só nas ações em que é o responsável (o RLS garante; a UI espelha).
  const podeMexer = (a: OperacaoAcao) =>
    podeEditarTudo || (isEditor && (a.responsible ?? '') === (meuNome ?? ''));

  // O que é PADRÃO (veio do tipo) o buffet não altera: só o admin muda o método.
  // O buffet acrescenta o que é dele e esconde o que não se aplica.
  const ehPadrao = (a: OperacaoAcao) => !a.is_user_created;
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
  const { data: acoesServidor = [] } = useQuery({
    queryKey: ['operacao-acoes', id], enabled: !!id, queryFn: () => getAcoesDaOperacao(id!),
  });
  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], queryFn: () => getTipos(false) });
  // A equipe é a do buffet DONO da operação — o admin abrindo a operação de um
  // cliente precisa ver os membros daquele buffet, não os dele.
  const donoDaOperacao = operacao?.user_id ?? donoId;
  const { data: membros = [] } = useQuery({
    queryKey: ['membros', donoDaOperacao], enabled: !!donoDaOperacao, queryFn: () => getMyMembers(donoDaOperacao),
  });
  const nomesEquipe = useMemo(() => membros.map((m) => m.name), [membros]);

  // Cópia local: a linha responde na hora e a gravação vai por trás.
  const [acoes, setAcoes] = useState<OperacaoAcao[]>([]);
  useEffect(() => { setAcoes(acoesServidor); }, [acoesServidor]);

  const [editarOperacao, setEditarOperacao] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [novoBlocoAberto, setNovoBlocoAberto] = useState(false);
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
        responsible: '',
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
    <select
      value={a.status}
      disabled={!podeMexer(a)}
      onChange={(e) => mudar(a, 'status', e.target.value as StatusAcao)}
      className={`cursor-pointer rounded-full border-0 px-2.5 py-1 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-70 ${statusClass(a.status)}`}
    >
      <option value="Pendente">Pendente</option>
      <option value="Iniciado">Iniciado</option>
      <option value="Concluído">Concluído</option>
    </select>
  );

  const acoesDaLinha = (a: OperacaoAcao) => (
    <div className="flex items-center gap-1">
      {/* Visível: é assim que o buffet tira do caminho uma ação do método que
          não se aplica a este evento — sem apagar o padrão. */}
      <Switch
        checked={!a.hidden}
        disabled={!podeMexer(a)}
        onCheckedChange={() => mudar(a, 'hidden', !a.hidden)}
        title={a.hidden ? 'Ação oculta — não aparece em Próximas Ações' : 'Ação visível'}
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
      <section className="glass-strong mb-5 animate-fade-in rounded-2xl p-5 shadow-sm">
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

      {/* Barra do checklist */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-foreground">Checklist da operação</h2>
        {podeAdicionar && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" onClick={aplicarPadrao} disabled={aplicando}>
              <Layers className="mr-1.5 h-4 w-4" />
              {aplicando ? 'Aplicando…' : 'Aplicar ações padrão'}
            </Button>
            <Button onClick={() => setNovoBlocoAberto(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Novo bloco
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
                      <th className="px-4 py-2.5 text-left" style={{ minWidth: 220 }}>O que fazer</th>
                      <th className="w-32 px-4 py-2.5 text-left">Responsável</th>
                      <th className="w-28 px-4 py-2.5 text-center">Dias p/ entrega</th>
                      <th className="w-36 px-4 py-2.5 text-left">Data de entrega</th>
                      <th className="w-32 px-4 py-2.5 text-left">Status</th>
                      <th className="w-20 px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((a) => (
                      <tr key={a.id} className={`border-b border-border/60 last:border-0 ${rowClass(a.status)}`}>
                        <td className="px-4 py-2">{campoTexto(a)}</td>
                        <td className="px-4 py-2">
                          <ResponsavelPicker
                            value={a.responsible ?? ''}
                            options={nomesEquipe}
                            onChange={(nome) => mudar(a, 'responsible', nome)}
                            canEdit={podeEditarTudo}
                          />
                        </td>
                        <td className="px-4 py-2 text-center">{campoDias(a)}</td>
                        <td className="px-4 py-2">{campoData(a)}</td>
                        <td className="px-4 py-2">{campoStatus(a)}</td>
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
                    <div key={a.id} className={`space-y-2 p-4 ${rowClass(a.status)}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">O que fazer</span>
                          {campoTexto(a)}
                        </div>
                        {acoesDaLinha(a)}
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Responsável</span>
                        <div className="mt-0.5">
                          <ResponsavelPicker
                            value={a.responsible ?? ''}
                            options={nomesEquipe}
                            onChange={(nome) => mudar(a, 'responsible', nome)}
                            canEdit={podeEditarTudo}
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-end gap-3">
                        <div>
                          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Dias p/ entrega</span>
                          {campoDias(a)}
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Data de entrega</span>
                          {campoData(a)}
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Status</span>
                          {campoStatus(a)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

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
