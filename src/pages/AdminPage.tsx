import { useState, useMemo, Fragment } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { getAllOwners, getAllMembers, editUser, criarUsuario, sendRecoveryEmail, DbMember, OwnerProfile } from '@/lib/supabase-store';
import TeamManager from '@/components/TeamManager';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ChamadosAdmin from '@/components/admin/ChamadosAdmin';
import GruposAcesso from '@/components/admin/GruposAcesso';
import WhatsAppAdmin from '@/components/admin/WhatsAppAdmin';
import GrupoPicker from '@/components/admin/GrupoPicker';
import GrupoAcessoDialog from '@/components/admin/GrupoAcessoDialog';
import { listarGrupos, getGruposDosUsuarios, setGrupoDoUsuario, rotuloFuncionalidade } from '@/lib/permissoes';
import { toast } from 'sonner';
import { Search, ChevronRight, Users, Pencil, Mail, UserPlus, X } from 'lucide-react';
import Selecao from '@/components/Selecao';
import CampoBusca from '@/components/CampoBusca';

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

  // Novo usuário: nome, e-mail e grupo (obrigatório). Sem campo de senha — a
  // pessoa recebe o convite e escolhe a dela.
  const [novoOpen, setNovoOpen] = useState(false);
  const [novoName, setNovoName] = useState('');
  const [novoEmail, setNovoEmail] = useState('');
  const [novoGrupo, setNovoGrupo] = useState('');
  const [novoBusy, setNovoBusy] = useState(false);
  const [aba, setAba] = useState('usuarios');

  // "Criar novo grupo" a partir do seletor de uma linha: guarda de quem era a
  // linha para já aplicar o grupo recém-criado nesse buffet.
  const [grupoDialog, setGrupoDialog] = useState(false);
  const [grupoNovoPara, setGrupoNovoPara] = useState<string | null>(null);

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

  const abrirNovo = () => {
    setNovoName('');
    setNovoEmail('');
    setNovoGrupo('');
    setNovoOpen(true);
  };

  const handleCriarUsuario = async () => {
    if (!novoEmail.trim()) { toast.error('Informe o e-mail'); return; }
    if (!novoGrupo) { toast.error('Escolha o grupo de acesso'); return; }
    setNovoBusy(true);
    try {
      const r = await criarUsuario({ name: novoName.trim(), email: novoEmail.trim(), groupId: novoGrupo });
      toast.success(`Convite enviado para ${novoEmail.trim()} — grupo ${r.grupo}.`);
      setNovoOpen(false);
      qc.invalidateQueries({ queryKey: ['admin-owners'] });
      qc.invalidateQueries({ queryKey: ['user-access-groups'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao criar o usuário');
    } finally {
      setNovoBusy(false);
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
  const { data: grupos = [] } = useQuery({ queryKey: ['access-groups'], enabled: isAdmin, queryFn: listarGrupos });
  const { data: vinculos = {} } = useQuery({ queryKey: ['user-access-groups'], enabled: isAdmin, queryFn: getGruposDosUsuarios });

  const grupoPadrao = grupos.find((g) => g.is_default) ?? null;
  // Usado pelo atalho "X" da lista: um clique tira todo o acesso do buffet.
  const grupoNenhum = grupos.find((g) => g.slug === 'nenhum') ?? null;

  // Troca o grupo do buffet na própria linha da tabela: é a operação que o
  // admin mais repete (classificar quem entrou) e não vale abrir um diálogo.
  const handleTrocarGrupo = async (userId: string, groupId: string) => {
    try {
      await setGrupoDoUsuario(userId, groupId || null);
      qc.invalidateQueries({ queryKey: ['user-access-groups'] });
      toast.success('Grupo de acesso atualizado');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao trocar o grupo');
    }
  };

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
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6 animate-fade-in">
      {/* Tabs controlado: a barra de busca precisa morar no cabeçalho fixo,
          fora do TabsContent, e só aparecer na aba de usuários. */}
      <Tabs value={aba} onValueChange={setAba}>
        {/* Cabeçalho fixo — título, abas e filtros continuam à mão ao rolar a
            lista. `top-14` encosta embaixo do TopBar (desktop) e da barra da
            marca (celular), ambas fixas com a mesma altura. */}
        <div className="sticky top-14 z-20 -mx-4 border-b border-border bg-background/95 px-4 pt-3 backdrop-blur md:-mx-8 md:px-8 md:pt-5">
          <TabsList className="mb-3 max-w-full overflow-x-auto">
            <TabsTrigger value="usuarios">Usuários</TabsTrigger>
            <TabsTrigger value="grupos">Grupos de acesso</TabsTrigger>
            <TabsTrigger value="chamados">Chamados</TabsTrigger>
            <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
          </TabsList>

          {aba === 'usuarios' && (
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <CampoBusca
                value={search}
                onChange={setSearch}
                placeholder="Buscar por nome ou e-mail…"
                className="flex-1"
              />
              <div className="flex items-center gap-2">
                <span className="hidden shrink-0 text-sm text-muted-foreground sm:inline">Ordenar:</span>
                <Selecao
                  value={sort}
                  onChange={(v) => setSort(v as SortKey)}
                  className="min-w-0 flex-1 text-sm font-medium sm:w-[190px] sm:flex-none"
                  options={[
                    { value: 'recent', label: 'Mais recentes' },
                    { value: 'name', label: 'Nome (A–Z)' },
                    { value: 'members', label: 'Mais membros' },
                  ]}
                />
                <Button onClick={abrirNovo} title="Novo usuário" className="shrink-0">
                  <UserPlus className="h-4 w-4" />
                  <span className="hidden sm:inline">Novo</span>
                </Button>
              </div>
            </div>
          )}
        </div>

        <TabsContent value="grupos" className="pt-4">
          <GruposAcesso />
        </TabsContent>

        <TabsContent value="chamados" className="pt-4">
          <ChamadosAdmin />
        </TabsContent>

        <TabsContent value="whatsapp" className="pt-4">
          <WhatsAppAdmin />
        </TabsContent>

        <TabsContent value="usuarios" className="pt-4">
          {/* overflow-x-auto: em tela estreita a tabela rola sozinha em vez de
              empurrar a página inteira para o lado. */}
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {/* Em tela estreita o e-mail entra embaixo do nome e as
                      colunas de apoio saem — o essencial é quem é e o grupo. */}
                  <th className="w-8 px-4 py-2.5"></th>
                  <th className="px-2 py-2.5">Usuário</th>
                  <th className="hidden px-4 py-2.5 lg:table-cell">E-mail</th>
                  <th className="px-4 py-2.5">Grupo de acesso</th>
                  <th className="hidden px-4 py-2.5 text-center sm:table-cell">Membros</th>
                  <th className="hidden whitespace-nowrap px-4 py-2.5 lg:table-cell">Criado em</th>
                  <th className="px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">Nenhum usuário encontrado.</td></tr>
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
                              <div className="min-w-0">
                                <span className="block truncate font-medium text-foreground">{o.name || '—'}</span>
                                {/* O e-mail vem para cá quando a coluna dele sai */}
                                <span className="block truncate text-xs text-muted-foreground lg:hidden">{o.email || '—'}</span>
                              </div>
                            </div>
                          </td>
                          <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">{o.email || '—'}</td>
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center gap-1">
                              <GrupoPicker
                                grupos={grupos}
                                value={vinculos[o.user_id] ?? grupoPadrao?.id ?? ''}
                                onChange={(id) => handleTrocarGrupo(o.user_id, id)}
                                onCriarNovo={() => { setGrupoNovoPara(o.user_id); setGrupoDialog(true); }}
                                className="w-[190px]"
                              />
                              {/* Atalho para cortar o acesso sem abrir a lista.
                                  Fica invisível (mas ocupando o lugar) para quem
                                  já está em "Nenhum" — a coluna não dança. */}
                              {grupoNenhum && (
                                <button
                                  type="button"
                                  title={`Tirar o acesso de ${label(o.name, o.email)} (grupo Nenhum)`}
                                  onClick={() => handleTrocarGrupo(o.user_id, grupoNenhum.id)}
                                  className={`rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive ${
                                    (vinculos[o.user_id] ?? grupoPadrao?.id) === grupoNenhum.id ? 'invisible' : ''
                                  }`}
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="hidden px-4 py-3 text-center sm:table-cell">
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                              <Users className="h-3 w-3" /> {count}
                            </span>
                          </td>
                          <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground lg:table-cell">{fmt(o.created_at)}</td>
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
                            <td colSpan={7} className="px-4 py-4">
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
        </TabsContent>
      </Tabs>

      {/* Criar grupo sem sair da lista: ao salvar, o grupo novo já é aplicado
          no buffet cujo seletor abriu o diálogo. */}
      <GrupoAcessoDialog
        open={grupoDialog}
        onOpenChange={(o) => { setGrupoDialog(o); if (!o) setGrupoNovoPara(null); }}
        grupo={null}
        onSalvo={(g) => {
          if (g && grupoNovoPara) handleTrocarGrupo(grupoNovoPara, g.id);
          else if (g) setNovoGrupo(g.id);
          setGrupoNovoPara(null);
        }}
      />

      {/* Novo usuário (buffet). Sem senha: quem escolhe é a própria pessoa,
          pelo link do e-mail de boas-vindas. */}
      <Dialog open={novoOpen} onOpenChange={setNovoOpen}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <TituloComDica
              dica={
                <>
                  A pessoa recebe um e-mail de boas-vindas e cria a própria senha. Você não precisa
                  definir senha nenhuma.
                </>
              }
            >
              Novo usuário
            </TituloComDica>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome do buffet</label>
              <Input value={novoName} onChange={(e) => setNovoName(e.target.value)}
                placeholder="Ex.: Casa de Arte Buffet" maxLength={100} autoFocus />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">E-mail (login)</label>
              <Input type="email" value={novoEmail} onChange={(e) => setNovoEmail(e.target.value)}
                placeholder="email@exemplo.com" maxLength={200} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Grupo de acesso <span className="text-destructive">*</span>
              </label>
              <GrupoPicker
                grupos={grupos}
                value={novoGrupo}
                onChange={setNovoGrupo}
                onCriarNovo={() => { setGrupoNovoPara(null); setGrupoDialog(true); }}
                className="px-3 py-2 text-sm"
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                {novoGrupo
                  ? `Verá: ${grupos.find((g) => g.id === novoGrupo)?.features.map(rotuloFuncionalidade).join(', ') || 'nenhuma funcionalidade'}.`
                  : 'É o grupo que define quais telas esse cliente enxerga.'}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNovoOpen(false)}>Cancelar</Button>
            <Button onClick={handleCriarUsuario} disabled={novoBusy}>
              {novoBusy ? 'Enviando convite…' : 'Criar e enviar convite'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de edição do usuário */}
      <Dialog open={!!editTarget} onOpenChange={(o) => { if (!o) setEditTarget(null); }}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <TituloComDica dica="Atualize o nome e o e-mail do usuário (buffet).">
              Editar usuário
            </TituloComDica>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={100} autoFocus />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                E-mail (login)
                <InfoDica rotulo="Sobre: E-mail (login)">O e-mail é o login do usuário e será atualizado na conta.</InfoDica>
              </label>
              <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} maxLength={200}
                placeholder="email@exemplo.com" onKeyDown={(e) => { if (e.key === 'Enter') handleEditSave(); }} />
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
