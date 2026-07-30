import { useState, useMemo, Fragment } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { getAllOwners, getAllMembers, editUser, sendRecoveryEmail, DbMember, OwnerProfile } from '@/lib/supabase-store';
import TeamManager from '@/components/TeamManager';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Settings, Search, ChevronRight, Users, Pencil, Mail } from 'lucide-react';

type SortKey = 'recent' | 'name' | 'members';

export default function AdminPage() {
  const { isAdmin, loading } = useIsAdmin();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [open, setOpen] = useState<Set<string>>(new Set());

  const [editTarget, setEditTarget] = useState<OwnerProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState<string | null>(null);

  const openEdit = (o: OwnerProfile) => {
    setEditTarget(o);
    setEditName(o.name ?? '');
    setEditEmail(o.email ?? '');
  };

  const handleEditSave = async () => {
    if (!editTarget) return;
    if (!editEmail.trim()) { toast.error('Informe o e-mail'); return; }
    setEditBusy(true);
    try {
      await editUser(editTarget.user_id, { name: editName.trim(), email: editEmail.trim() });
      toast.success('Usuário atualizado');
      setEditTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-owners'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao editar');
    } finally {
      setEditBusy(false);
    }
  };

  const handleSendRecovery = async (o: OwnerProfile) => {
    if (!o.email) { toast.error('Usuário sem e-mail'); return; }
    setRecoveryBusy(o.user_id);
    try {
      await sendRecoveryEmail(o.email);
      toast.success(`E-mail de recuperação enviado para ${o.email}`);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao enviar e-mail');
    } finally {
      setRecoveryBusy(null);
    }
  };

  const { data: owners = [] } = useQuery({ queryKey: ['admin-owners'], enabled: isAdmin, queryFn: getAllOwners });
  const { data: allMembers = [] } = useQuery({ queryKey: ['admin-all-members'], enabled: isAdmin, queryFn: getAllMembers });

  const membersByOwner = useMemo(() => {
    const map: Record<string, DbMember[]> = {};
    allMembers.forEach((m) => { (map[m.owner_id] ??= []).push(m); });
    return map;
  }, [allMembers]);

  const q = search.trim().toLowerCase();

  // Usuários matcham por nome/email próprios OU por um membro (nome/email).
  const matchOwner = (id: string) => {
    const o = owners.find((x) => x.user_id === id);
    if (!o) return false;
    if (!q) return true;
    if ((o.name ?? '').toLowerCase().includes(q) || (o.email ?? '').toLowerCase().includes(q)) return true;
    return (membersByOwner[id] ?? []).some((m) => m.name.toLowerCase().includes(q) || (m.email ?? '').toLowerCase().includes(q));
  };

  // Quando a busca casa só por membro, abre o usuário automaticamente.
  const autoOpen = useMemo(() => {
    if (!q) return new Set<string>();
    const s = new Set<string>();
    owners.forEach((o) => {
      const ownMatch = (o.name ?? '').toLowerCase().includes(q) || (o.email ?? '').toLowerCase().includes(q);
      const memMatch = (membersByOwner[o.user_id] ?? []).some((m) => m.name.toLowerCase().includes(q) || (m.email ?? '').toLowerCase().includes(q));
      if (memMatch && !ownMatch) s.add(o.user_id);
    });
    return s;
  }, [q, owners, membersByOwner]);

  const visible = useMemo(() => {
    const list = owners.filter((o) => matchOwner(o.user_id));
    return [...list].sort((a, b) => {
      if (sort === 'name') return (a.name ?? '').localeCompare(b.name ?? '');
      if (sort === 'members') return (membersByOwner[b.user_id]?.length ?? 0) - (membersByOwner[a.user_id]?.length ?? 0);
      return (b.created_at ?? '').localeCompare(a.created_at ?? '');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owners, membersByOwner, q, sort]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/eventos" replace />;

  const isOpen = (id: string) => open.has(id) || autoOpen.has(id);
  const toggle = (id: string) => setOpen((prev) => {
    const n = new Set(prev);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  const fmt = (iso?: string) => { try { return iso ? format(parseISO(iso), 'dd/MM/yyyy') : '—'; } catch { return '—'; } };
  const label = (name: string | null, email: string | null) => name || email || '—';

  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <h1 className="mb-4 flex items-center gap-2 text-2xl font-bold text-foreground md:text-3xl lg:hidden">
        <Settings className="h-6 w-6 text-primary" /> Configurações
      </h1>

      {/* Busca + ordenação */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou e-mail (usuário ou membro)..." className="pl-9" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Ordenar:</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}
            className="glass-input rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30">
            <option value="recent">Mais recentes</option>
            <option value="name">Nome (A–Z)</option>
            <option value="members">Mais membros</option>
          </select>
        </div>
      </div>

      {/* Tabela de usuários */}
      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2.5 w-8"></th>
              <th className="px-2 py-2.5">Usuário</th>
              <th className="px-4 py-2.5">E-mail</th>
              <th className="px-4 py-2.5 text-center">Membros</th>
              <th className="px-4 py-2.5 whitespace-nowrap">Criado em</th>
              <th className="px-4 py-2.5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">Nenhum usuário encontrado.</td></tr>
            ) : (
              visible.map((o) => {
                const count = membersByOwner[o.user_id]?.length ?? 0;
                const opened = isOpen(o.user_id);
                return (
                  <Fragment key={o.user_id}>
                    <tr onClick={() => toggle(o.user_id)}
                      className={`cursor-pointer border-b border-border/60 transition-colors hover:bg-primary/[0.03] ${opened ? 'bg-primary/[0.04]' : ''}`}>
                      <td className="px-4 py-3">
                        <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${opened ? 'rotate-90' : ''}`} />
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex items-center gap-2.5">
                          {o.avatar_url ? (
                            <img src={o.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                          ) : (
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                              {label(o.name, o.email).charAt(0).toUpperCase()}
                            </div>
                          )}
                          <span className="font-medium text-foreground">{o.name || '—'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{o.email || '—'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                          <Users className="h-3 w-3" /> {count}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{fmt(o.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => openEdit(o)} title="Editar usuário"
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => handleSendRecovery(o)} disabled={recoveryBusy === o.user_id}
                            title="Enviar e-mail de recuperação de senha"
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50">
                            <Mail className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {opened && (
                      <tr className="bg-muted/20">
                        <td colSpan={6} className="px-4 py-4">
                          <TeamManager
                            ownerId={o.user_id}
                            filter={q}
                            onChanged={() => qc.invalidateQueries({ queryKey: ['admin-all-members'] })}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        {visible.length} usuário(s){q ? ' encontrado(s)' : ''}.
      </p>

      {/* Diálogo de edição do usuário */}
      <Dialog open={!!editTarget} onOpenChange={(o) => { if (!o) setEditTarget(null); }}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar usuário</DialogTitle>
            <DialogDescription>Atualize o nome e o e-mail do usuário (buffet).</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={100} autoFocus />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">E-mail (login)</label>
              <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} maxLength={200}
                placeholder="email@exemplo.com" onKeyDown={(e) => { if (e.key === 'Enter') handleEditSave(); }} />
              <p className="mt-1.5 text-xs text-muted-foreground">O e-mail é o login do usuário e será atualizado na conta.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>Cancelar</Button>
            <Button onClick={handleEditSave} disabled={editBusy}>{editBusy ? 'Salvando...' : 'Salvar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
