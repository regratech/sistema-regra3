// Próximas Ações das OPERAÇÕES — a fila do que fazer, entre todas as operações.
// Mesma lógica da tela de campanhas: ordena pelo prazo, marca atrasadas e
// permite mudar status/responsável sem abrir cada operação.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useMembership } from '@/hooks/use-membership';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getOperacoes, getTodasAcoes, updateAcao, type OperacaoAcao, type StatusAcao,
} from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import ResponsavelPicker, { ResponsavelFilter, SEM_RESPONSAVEL } from '@/components/ResponsavelPicker';
import { Input } from '@/components/ui/input';
import { ListChecks, Search } from 'lucide-react';

const STATUS: StatusAcao[] = ['Pendente', 'Iniciado', 'Concluído'];
const FILTROS = ['Todas', 'Atrasado', 'Pendente', 'Iniciado', 'Concluído'] as const;

const statusCls = (s: string) =>
  s === 'Concluído' ? 'status-concluido' : s === 'Iniciado' ? 'status-iniciado' : 'status-pendente';

export default function ProximasAcoesOperacoesPage() {
  const { user } = useAuth();
  const membership = useMembership();
  const { isMember, isEditor, name: meuNome, ownerId } = membership;
  const donoId = ownerId ?? user?.id ?? '';
  const podeEditarTudo = !isMember || membership.isTeamAdmin;
  const qc = useQueryClient();

  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]>('Todas');
  const [respFiltro, setRespFiltro] = useState('');
  const [busca, setBusca] = useState('');

  const { data: acoes = [], isLoading } = useQuery({
    queryKey: ['operacao-acoes-todas'], enabled: !!user, queryFn: getTodasAcoes,
  });
  const { data: operacoes = [] } = useQuery({ queryKey: ['operacoes'], enabled: !!user, queryFn: getOperacoes });
  const { data: membros = [] } = useQuery({
    queryKey: ['membros', donoId], enabled: !!donoId, queryFn: () => getMyMembers(donoId),
  });
  const nomesEquipe = useMemo(() => membros.map((m) => m.name), [membros]);

  const opPorId = useMemo(() => Object.fromEntries(operacoes.map((o) => [o.id, o])), [operacoes]);
  const hoje = format(new Date(), 'yyyy-MM-dd');
  const atrasada = (a: OperacaoAcao) => a.status !== 'Concluído' && !!a.delivery_date && a.delivery_date < hoje;

  const q = busca.trim().toLowerCase();
  const visiveis = useMemo(() => {
    return acoes
      .filter((a) => {
        if (filtro === 'Atrasado') { if (!atrasada(a)) return false; }
        else if (filtro !== 'Todas' && a.status !== filtro) return false;
        if (respFiltro === SEM_RESPONSAVEL) { if (a.responsible) return false; }
        else if (respFiltro && a.responsible !== respFiltro) return false;
        if (q) {
          const op = opPorId[a.operacao_id];
          const alvo = [a.what_to_do, a.bloco, a.responsible, op?.name, op?.cliente_nome];
          if (!alvo.some((v) => (v ?? '').toLowerCase().includes(q))) return false;
        }
        return true;
      })
      // Sem prazo vai para o fim; o resto na ordem do calendário.
      .sort((a, b) => (a.delivery_date ?? '9999').localeCompare(b.delivery_date ?? '9999'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acoes, filtro, respFiltro, q, opPorId, hoje]);

  const podeEditarAcao = (a: OperacaoAcao) =>
    podeEditarTudo || (isEditor && (a.responsible ?? '') === (meuNome ?? ''));

  const mudar = async (a: OperacaoAcao, patch: Partial<OperacaoAcao>) => {
    try {
      await updateAcao(a.id, patch);
      qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
      qc.invalidateQueries({ queryKey: ['operacao-acoes', a.operacao_id] });
    } catch (e) {
      toast.error((e as Error).message || 'Sem permissão para alterar esta ação');
    }
  };

  const contagem = useMemo(() => ({
    Todas: acoes.length,
    Atrasado: acoes.filter(atrasada).length,
    Pendente: acoes.filter((a) => a.status === 'Pendente' && !atrasada(a)).length,
    Iniciado: acoes.filter((a) => a.status === 'Iniciado' && !atrasada(a)).length,
    Concluído: acoes.filter((a) => a.status === 'Concluído').length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [acoes, hoje]);

  return (
    <div className="max-w-6xl px-4 pb-4 md:px-8 md:pb-6">
      <BarraFixa>
        <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold text-foreground md:text-3xl lg:hidden">
          <ListChecks className="h-6 w-6 text-primary" /> Próximas Ações
        </h1>
        <div className="flex flex-col gap-2">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {FILTROS.map((f) => (
              <button key={f} type="button" onClick={() => setFiltro(f)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                  filtro === f
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}>
                {f} <span className="opacity-70">({contagem[f]})</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por ação, operação, cliente..." className="pl-9" />
            </div>
            <ResponsavelFilter value={respFiltro} options={nomesEquipe} onChange={setRespFiltro} />
          </div>
        </div>
      </BarraFixa>

      {isLoading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : visiveis.length === 0 ? (
        <div className="animate-fade-in rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">
          <p className="mb-1 font-medium text-foreground">Nenhuma ação aqui.</p>
          <p className="text-sm">As ações das operações cadastradas aparecem nesta fila, ordenadas pelo prazo.</p>
        </div>
      ) : (
        <div className="animate-fade-in overflow-hidden rounded-xl border border-border">
          {visiveis.map((a, i) => {
            const op = opPorId[a.operacao_id];
            const podeMexer = podeEditarAcao(a);
            const late = atrasada(a);
            return (
              <div key={a.id}
                className={`flex flex-wrap items-center gap-2 px-3 py-2.5 ${i > 0 ? 'border-t border-border/60' : ''} ${a.status === 'Concluído' ? 'opacity-70' : ''}`}>
                <span className={`w-14 shrink-0 text-[12.5px] font-semibold ${late ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {a.delivery_date ? format(parseISO(a.delivery_date), 'dd/MM') : '—'}
                </span>

                <div className="min-w-0 flex-1">
                  <p className={`text-[13.5px] text-foreground ${a.status === 'Concluído' ? 'line-through' : ''}`}>
                    {a.what_to_do}
                  </p>
                  <p className="truncate text-[12px] text-muted-foreground">
                    <span className="font-medium">{a.bloco}</span>
                    {op && (
                      <>
                        {' · '}
                        <Link to={`/operacoes/${op.id}`} className="hover:text-primary hover:underline">
                          {op.name}
                        </Link>
                        {op.cliente_nome ? ` · ${op.cliente_nome}` : ''}
                      </>
                    )}
                  </p>
                </div>

                <ResponsavelPicker
                  value={a.responsible ?? ''}
                  options={nomesEquipe}
                  onChange={(nome) => mudar(a, { responsible: nome })}
                  canEdit={podeEditarTudo}
                />

                <select
                  value={a.status}
                  disabled={!podeMexer}
                  onChange={(e) => mudar(a, { status: e.target.value as StatusAcao })}
                  className={`shrink-0 rounded-full px-2 py-1 text-[11.5px] font-semibold focus:outline-none disabled:cursor-not-allowed ${statusCls(a.status)}`}
                >
                  {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
