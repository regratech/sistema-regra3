// Chamados de suporte na visão do admin (aba de /admin).
//
// A listagem vem da RPC `suporte_tickets_admin`, que resolve o join com
// `profiles` num lugar só — a RLS de profiles não casa linha a linha com o
// admin, e abrir exceção lá para uma tela seria pior.
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useTicketsAdmin } from '@/hooks/use-assistente';
import { responderTicket, type StatusTicket, type TicketAdmin } from '@/lib/assistente';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { LifeBuoy } from 'lucide-react';
import Selecao from '@/components/Selecao';

const STATUS_LABEL: Record<StatusTicket, string> = {
  aberto: 'Aberto',
  em_andamento: 'Em andamento',
  resolvido: 'Resolvido',
};

const badge = (s: StatusTicket) =>
  s === 'aberto' ? 'bg-primary/15 text-primary'
    : s === 'em_andamento' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
      : 'bg-muted text-muted-foreground';

export default function ChamadosAdmin() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: tickets = [], isLoading } = useTicketsAdmin();

  const [alvo, setAlvo] = useState<TicketAdmin | null>(null);
  const [resposta, setResposta] = useState('');
  const [status, setStatus] = useState<StatusTicket>('resolvido');
  const [salvando, setSalvando] = useState(false);
  const [filtro, setFiltro] = useState<StatusTicket | 'todos'>('aberto');

  const visiveis = useMemo(
    () => (filtro === 'todos' ? tickets : tickets.filter((t) => t.status === filtro)),
    [tickets, filtro],
  );

  const abrir = (t: TicketAdmin) => {
    setAlvo(t);
    setResposta(t.resposta ?? '');
    setStatus(t.status);
  };

  const salvar = async () => {
    if (!alvo || !user) return;
    if (!resposta.trim()) { toast.error('Escreva a resposta'); return; }
    setSalvando(true);
    try {
      await responderTicket({ id: alvo.id, resposta: resposta.trim(), status, adminId: user.id });
      toast.success('Resposta enviada. O usuário vê no painel do assistente.');
      setAlvo(null);
      qc.invalidateQueries({ queryKey: ['tickets-admin'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao responder');
    } finally {
      setSalvando(false);
    }
  };

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Enviar só libera preenchido.
  const faltaResposta = !resposta.trim();

  const fmt = (iso: string) => { try { return format(parseISO(iso), 'dd/MM/yyyy HH:mm'); } catch { return ''; } };
  const abertos = tickets.filter((t) => t.status === 'aberto').length;

  if (isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['aberto', 'em_andamento', 'resolvido', 'todos'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFiltro(f)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              filtro === f ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
            }`}
          >
            {f === 'todos' ? 'Todos' : STATUS_LABEL[f]}
            {f === 'aberto' && abertos > 0 ? ` (${abertos})` : ''}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2.5">Assunto</th>
              <th className="px-4 py-2.5">Quem abriu</th>
              <th className="px-4 py-2.5 whitespace-nowrap">Aberto em</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  Nenhum chamado{filtro === 'todos' ? '' : ` com status "${STATUS_LABEL[filtro as StatusTicket]}"`}.
                </td>
              </tr>
            ) : (
              visiveis.map((t) => (
                <tr key={t.id} className="border-b border-border/60 transition-colors hover:bg-primary/[0.03]">
                  <td className="px-4 py-3 font-medium text-foreground">{t.assunto}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {t.autor_nome || t.autor_email || ''}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{fmt(t.created_at)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${badge(t.status)}`}>
                      {STATUS_LABEL[t.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="ghost" onClick={() => abrir(t)}>
                      {t.resposta ? 'Ver / editar' : 'Responder'}
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">{visiveis.length} chamado(s).</p>

      <Dialog open={!!alvo} onOpenChange={(o) => { if (!o) setAlvo(null); }}>
        <DialogContent className="glass-strong sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LifeBuoy className="h-5 w-5 text-primary" /> {alvo?.assunto}
            </DialogTitle>
            <DialogDescription>
              {alvo?.autor_nome || alvo?.autor_email} · {alvo ? fmt(alvo.created_at) : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Mensagem do usuário</p>
              <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm text-foreground">
                {alvo?.mensagem}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Resposta *</label>
              <Textarea value={resposta} onChange={(e) => setResposta(e.target.value)} rows={5} maxLength={4000}
                aria-invalid={faltaResposta || undefined}
                className={cn(faltaResposta && 'border-destructive')}
                placeholder="Escreva a resposta que o usuário vai ver no assistente." />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Status</label>
              <Selecao
                value={status}
                onChange={(v) => setStatus(v as StatusTicket)}
                className="text-sm font-medium"
                options={[
                  { value: 'aberto', label: 'Aberto' },
                  { value: 'em_andamento', label: 'Em andamento' },
                  { value: 'resolvido', label: 'Resolvido' },
                ]}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setAlvo(null)}>Cancelar</Button>
            <Button
              onClick={salvar}
              disabled={salvando || faltaResposta}
              title={!salvando && faltaResposta ? 'Preencha os campos com borda vermelha' : undefined}
            >
              {salvando ? 'Enviando...' : 'Enviar resposta'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
