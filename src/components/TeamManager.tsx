import { useState, useMemo } from 'react';
import ThOrd, { alternarOrdem, compararPor, type Ordem } from '@/components/ThOrd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import {
  getMyMembers, addMember, deleteMember, deleteMemberWithLogin,
  createMemberLogin, resetMemberPassword, revokeMemberAccess,
  editMember, sendRecoveryEmail, setMemberRole, DbMember, MemberRole,
  getCargos, setMemberCargo, criarCargo,
} from '@/lib/supabase-store';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { UserPlus, Trash2, ShieldCheck, Eye, EyeOff, Pencil, Mail, Briefcase, Plus, ChevronRight } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import ConfirmDialog from '@/components/ConfirmDialog';
import Selecao from '@/components/Selecao';
import CargosDialog from '@/components/CargosDialog';
import InputDialog from '@/components/InputDialog';

type CampoOrdem = 'name' | 'email' | 'acesso' | 'cargo' | 'papel' | 'created_at';

// O que o PRÓXIMO clique faz, para o tooltip da coluna.
const DICAS: Record<CampoOrdem, [string, string]> = {
  name:       ['A → Z', 'Z → A'],
  email:      ['A → Z', 'Z → A'],
  acesso:     ['Com acesso primeiro', 'Sem acesso primeiro'],
  cargo:      ['A → Z', 'Z → A'],
  papel:      ['Leitura primeiro', 'Admin primeiro'],
  created_at: ['Mais antigo primeiro', 'Mais recente primeiro'],
};

// PERMISSÃO (o que a pessoa pode mexer aqui dentro) em ordem de poder
// crescente, para a coluna ordenar por hierarquia e não pelo alfabeto. Nada a
// ver com o CARGO, que é o que ela faz no buffet (ver CargosDialog).
const PAPEIS_ORDEM: MemberRole[] = ['leitura', 'editor', 'admin_equipe'];
const papelDe = (m: DbMember): MemberRole =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((m.permissions as any)?.role as MemberRole) || 'leitura';

const ROTULO_PAPEL: Record<MemberRole, string> = {
  leitura: 'Somente leitura',
  editor: 'Editor',
  admin_equipe: 'Admin da equipe',
};
const OPCOES_PAPEL = PAPEIS_ORDEM.map((p) => ({ value: p, label: ROTULO_PAPEL[p] }));

// Gestão de membros de um dono (owner). Reutilizado em Configurações
// (owner = usuário logado) e no painel Admin (owner = buffet expandido).
// `filter` (opcional) filtra os membros por nome/email — usado pela busca do admin.
export default function TeamManager({
  ownerId, onChanged, filter = '',
}: { ownerId: string; onChanged?: () => void; filter?: string }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [ordem, setOrdem] = useState<Ordem<CampoOrdem>>({ campo: 'created_at', asc: false });
  const [deleteTarget, setDeleteTarget] = useState<DbMember | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<DbMember | null>(null);

  const [pwTarget, setPwTarget] = useState<{ member: DbMember; mode: 'create' | 'reset' } | null>(null);
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);

  const [editTarget, setEditTarget] = useState<DbMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  // Cargo e papel agora se editam AQUI: a linha da tabela é só leitura.
  const [editCargo, setEditCargo] = useState('');
  const [editPapel, setEditPapel] = useState<MemberRole>('leitura');
  const [editBusy, setEditBusy] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState<string | null>(null);
  const [cargosAberto, setCargosAberto] = useState(false);


  const { data: members = [], isLoading } = useQuery({
    queryKey: ['members', ownerId],
    enabled: !!ownerId,
    queryFn: () => getMyMembers(ownerId),
  });

  // Cargos do buffet: a lista que alimenta o seletor de cada linha. Semeia os
  // padrões na primeira vez (ver getCargos).
  const { data: cargos = [] } = useQuery({
    queryKey: ['cargos', ownerId],
    enabled: !!ownerId,
    queryFn: () => getCargos(ownerId),
  });
  const nomeDoCargo = (id: string | null | undefined) =>
    cargos.find((c) => c.id === id)?.nome ?? '';



  // Filtra por nome/email e ordena pela coluna escolhida no cabeçalho.
  const visibleMembers = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const base = members.filter(
      (m) => !q || m.name.toLowerCase().includes(q) || (m.email ?? '').toLowerCase().includes(q)
    );

    const valor: Record<CampoOrdem, (m: DbMember) => string | number | null> = {
      name:       (m) => m.name,
      email:      (m) => m.email,
      // Com acesso primeiro na ordem crescente: é o estado "resolvido".
      acesso:     (m) => (m.member_user_id ? 0 : 1),
      cargo:      (m) => nomeDoCargo(m.cargo_id) || null,
      papel:      (m) => PAPEIS_ORDEM.indexOf(papelDe(m)),
      created_at: (m) => m.created_at,
    };
    return [...base].sort(compararPor(valor[ordem.campo], ordem.asc));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, filter, ordem, cargos]);

  const ordProps = {
    ordem,
    dicas: DICAS,
    onOrdenar: (campo: CampoOrdem) => setOrdem((o) => alternarOrdem(o, campo)),
  };

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['members', ownerId] });
    onChanged?.();
  };

  const handleAdd = async () => {
    if (!name.trim()) { toast.error('Informe o nome do membro'); return; }
    setSaving(true);
    try {
      await addMember({ owner_id: ownerId, name: name.trim(), email: email.trim() || null });
      toast.success('Membro adicionado');
      setName(''); setEmail('');
      refresh();
    } catch {
      toast.error('Erro ao adicionar membro');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.member_user_id) await deleteMemberWithLogin(deleteTarget.id);
      else await deleteMember(deleteTarget.id);
      toast.success('Membro removido');
      setDeleteTarget(null);
      refresh();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao remover membro');
    }
  };

  // Atualiza um membro no cache (feedback imediato antes da resposta do servidor).
  const patchMember = (id: string, patch: Partial<DbMember>) => {
    qc.setQueryData<DbMember[]>(['members', ownerId], (old) =>
      old ? old.map((m) => (m.id === id ? { ...m, ...patch } : m)) : old
    );
  };

  // "+ Novo cargo" na própria lista: cria e já classifica o membro. Guardo de
  // QUEM é a linha, para aplicar o cargo assim que ele nascer.
  const [novoCargoPara, setNovoCargoPara] = useState<DbMember | null>(null);

  const criarECargar = async (nome: string) => {
    if (!novoCargoPara) return;
    try {
      const cargo = await criarCargo(ownerId, nome.trim());
      await setMemberCargo(novoCargoPara.id, cargo.id);
      qc.invalidateQueries({ queryKey: ['cargos', ownerId] });
      refresh();
      toast.success(`Cargo "${cargo.nome}" criado e aplicado a ${novoCargoPara.name}.`);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao criar o cargo');
    } finally {
      setNovoCargoPara(null);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    const target = revokeTarget;
    setRevokeTarget(null);
    patchMember(target.id, { member_user_id: null }); // vira "sem acesso" na hora
    try {
      await revokeMemberAccess(target.id);
      toast.success('Acesso removido');
      onChanged?.();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao remover acesso');
      qc.invalidateQueries({ queryKey: ['members', ownerId] }); // reconcilia se falhar
    }
  };

  const openEdit = (member: DbMember) => {
    setEditTarget(member);
    setEditName(member.name);
    setEditEmail(member.email ?? '');
    setEditCargo(member.cargo_id ?? '');
    setEditPapel(papelDe(member));
  };

  const handleEditSave = async () => {
    if (!editTarget) return;
    if (!editName.trim()) { toast.error('Informe o nome'); return; }
    setEditBusy(true);
    try {
      await editMember(editTarget.id, { name: editName.trim(), email: editEmail.trim() || null });
      // Cargo e papel gravam junto — a edição inteira mora neste diálogo.
      if ((editTarget.cargo_id ?? '') !== editCargo) {
        await setMemberCargo(editTarget.id, editCargo || null);
      }
      if (editTarget.member_user_id && papelDe(editTarget) !== editPapel) {
        await setMemberRole(editTarget.id, editPapel);
      }
      toast.success('Dados atualizados');
      setEditTarget(null);
      refresh();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao editar');
    } finally {
      setEditBusy(false);
    }
  };

  const handleSendRecovery = async (member: DbMember) => {
    if (!member.email) { toast.error('Membro sem e-mail'); return; }
    setRecoveryBusy(member.id);
    try {
      await sendRecoveryEmail(member.email);
      toast.success(`E-mail de recuperação enviado para ${member.email}`);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao enviar e-mail');
    } finally {
      setRecoveryBusy(null);
    }
  };

  const openPw = (member: DbMember) => {
    setPwTarget({ member, mode: member.member_user_id ? 'reset' : 'create' });
    setPw(''); setShowPw(false);
  };

  const handlePwConfirm = async () => {
    if (!pwTarget) return;
    if (pw.length < 6) { toast.error('A senha deve ter ao menos 6 caracteres'); return; }
    if (pwTarget.mode === 'create' && !pwTarget.member.email) {
      toast.error('Cadastre um e-mail para o membro antes de criar o acesso'); return;
    }
    setPwBusy(true);
    try {
      if (pwTarget.mode === 'create') {
        await createMemberLogin(pwTarget.member.id, pw);
        // Novo acesso nasce como "Editor" (pode editar o calendário do buffet).
        await setMemberRole(pwTarget.member.id, 'editor');
        toast.success('Acesso criado. O membro já pode entrar com o e-mail e a senha.');
      } else {
        await resetMemberPassword(pwTarget.member.id, pw);
        toast.success('Senha atualizada');
      }
      setPwTarget(null); setPw('');
      refresh();
    } catch (e) {
      toast.error((e as Error).message || 'Falha na operação');
    } finally {
      setPwBusy(false);
    }
  };

  const fmt = (iso?: string) => { try { return iso ? format(parseISO(iso), 'dd/MM/yyyy') : '—'; } catch { return '—'; } };

  return (
    <div>
      {/* Formulário de adição */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do membro"
            maxLength={100} onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }} />
        </div>
        <div className="flex-1">
          <label className="mb-1 block text-xs font-medium text-muted-foreground">E-mail</label>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.com"
            maxLength={200} onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }} />
        </div>
        <Button onClick={handleAdd} disabled={saving || !name.trim()} className="shrink-0" title="Adicionar membro">
          <UserPlus className="h-4 w-4" />
          <span className="hidden sm:inline">{saving ? 'Adicionando...' : 'Adicionar'}</span>
        </Button>

      </div>

      {/* Tabela de membros */}
      <div className="mt-4 overflow-x-auto rounded-lg border border-border">
        {/* min-w garante que a tabela role para o lado no mobile em vez de espremer as colunas */}
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <ThOrd campo="name"       label="Nome"      cls="!px-3 !py-2" {...ordProps} />
              <ThOrd campo="email"      label="E-mail"    cls="!px-3 !py-2" {...ordProps} />
              <ThOrd campo="acesso"     label="Acesso"    cls="!px-3 !py-2" {...ordProps} />
              <ThOrd campo="cargo"      label="Cargo"     cls="!px-3 !py-2" {...ordProps} />
              <ThOrd campo="papel"      label="Permissão" cls="!px-3 !py-2" {...ordProps} />
              <ThOrd campo="created_at" label="Criado em" cls="!px-3 !py-2" {...ordProps} />
              <th className="px-3 py-2 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">Carregando...</td></tr>
            ) : visibleMembers.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                {filter.trim() ? 'Nenhum membro encontrado.' : 'Nenhum membro cadastrado ainda.'}
              </td></tr>
            ) : (
              visibleMembers.map((m) => {
                const hasLogin = !!m.member_user_id;
                return (
                  <tr key={m.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-foreground">{m.name}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      <span className="block max-w-[200px] truncate lg:max-w-[260px]" title={m.email || undefined}>{m.email || '—'}</span>
                    </td>
                    {/*
                      A LINHA É SÓ LEITURA (02/09/2026): acesso, cargo e papel
                      viraram texto — a tabela era uma fileira de controles
                      soltos (pílula clicável, dois dropdowns por linha), e
                      tudo isso agora se edita num lugar só, o lápis. A linha
                      informa; o Editar mexe.
                    */}
                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-5 ${
                          hasLogin
                            ? 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-400'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {hasLogin && <ShieldCheck className="h-3 w-3 shrink-0" />}
                        {hasLogin ? 'com acesso' : 'sem acesso'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                      {nomeDoCargo(m.cargo_id) || '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                      {hasLogin ? ROTULO_PAPEL[papelDe(m)] : '—'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{fmt(m.created_at)}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" onClick={() => openEdit(m)} title="Editar dados"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                          <Pencil className="h-4 w-4" />
                        </button>
                        {/* Cada ação tem a SUA coluna: quem não tem login ganha
                            um espaço vazio no lugar do envelope, senão o lápis e
                            a lixeira escorregam e nenhuma linha alinha com a
                            outra. */}
                        {hasLogin ? (
                          <button type="button" onClick={() => handleSendRecovery(m)} disabled={recoveryBusy === m.id}
                            title="Enviar e-mail de recuperação de senha"
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50">
                            <Mail className="h-4 w-4" />
                          </button>
                        ) : (
                          <span className="inline-block h-7 w-7" aria-hidden />
                        )}
                        <button type="button" onClick={() => setDeleteTarget(m)} title="Remover membro"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Diálogo de edição do membro */}
      <Dialog open={!!editTarget} onOpenChange={(o) => { if (!o) setEditTarget(null); }}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <TituloComDica dica="Tudo do membro num lugar só: nome, e-mail, cargo, papel e o acesso ao sistema.">Editar membro</TituloComDica>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={100} autoFocus />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                E-mail
                {/* Quem já tem login: a explicação vira "i" ao lado do rótulo. */}
                {editTarget?.member_user_id && (
                  <InfoDica rotulo="Sobre o e-mail do membro">
                    Este membro tem acesso — o e-mail também é o login dele, e será atualizado.
                  </InfoDica>
                )}
              </label>
              <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} maxLength={200}
                placeholder="email@exemplo.com" onKeyDown={(e) => { if (e.key === 'Enter') handleEditSave(); }} />
            </div>

            {/*
              A FICHA EM LINHAS, rótulo à esquerda e controle à direita — o
              desenho de ficha de item que o cliente pediu: cada propriedade é
              uma linha com divisória, o interruptor diz o estado do acesso, e
              a ação destrutiva mora sozinha no rodapé, em vermelho.
            */}
            <div className="divide-y divide-border/60 rounded-lg border border-border">
              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                  Acesso ao sistema
                  <InfoDica compacto rotulo="Sobre o acesso">
                    Ligado, o membro entra com o e-mail e a senha dele. Ligar abre a
                    criação da senha; desligar pede confirmação e remove o login (o
                    cadastro do membro fica).
                  </InfoDica>
                </span>
                <Switch
                  checked={!!editTarget?.member_user_id}
                  onCheckedChange={(ligar) => {
                    const m = editTarget;
                    if (!m) return;
                    setEditTarget(null);
                    if (ligar) openPw(m); else setRevokeTarget(m);
                  }}
                  className="shrink-0 data-[state=checked]:bg-success"
                />
              </div>

              {editTarget?.member_user_id && (
                <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="text-[13px] font-medium text-foreground">Senha</span>
                  <Button
                    variant="outline" size="sm"
                    onClick={() => { const m = editTarget; setEditTarget(null); if (m) openPw(m); }}
                  >
                    Trocar <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                  Cargo
                  <InfoDica compacto rotulo="Sobre o cargo">
                    O que a pessoa faz no buffet — organograma, não permissão.
                  </InfoDica>
                </span>
                <Selecao
                  value={editCargo}
                  onChange={setEditCargo}
                  vazio="Sem cargo"
                  className="w-auto min-w-[150px] px-2 py-1.5 text-xs font-medium"
                  options={cargos.map((c) => ({ value: c.id, label: c.nome }))}
                  acoes={[
                    { rotulo: 'Novo cargo', icone: Plus, onSelecionar: () => { if (editTarget) setNovoCargoPara(editTarget); } },
                    { rotulo: 'Gerenciar cargos…', icone: Briefcase, onSelecionar: () => setCargosAberto(true) },
                  ]}
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                  Permissão
                  <InfoDica compacto rotulo="Sobre a permissão">
                    O que este membro pode fazer no sistema do buffet. Só vale para quem tem acesso.
                  </InfoDica>
                </span>
                {editTarget?.member_user_id ? (
                  <Selecao
                    value={editPapel}
                    onChange={(v) => setEditPapel(v as MemberRole)}
                    className="w-auto min-w-[150px] px-2 py-1.5 text-xs font-medium"
                    options={OPCOES_PAPEL}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">sem acesso</span>
                )}
              </div>
            </div>

            {/* A saída sem volta, sozinha e em vermelho, como na ficha de
                referência: longe do Salvar e impossível de confundir. */}
            <Button
              variant="outline"
              className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => { const m = editTarget; setEditTarget(null); if (m) setDeleteTarget(m); }}
            >
              Remover da equipe
            </Button>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>Cancelar</Button>
            <Button onClick={handleEditSave} disabled={editBusy}>{editBusy ? 'Salvando...' : 'Salvar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de senha */}
      <Dialog open={!!pwTarget} onOpenChange={(o) => { if (!o) { setPwTarget(null); setPw(''); } }}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{pwTarget?.mode === 'create' ? 'Criar acesso do membro' : 'Trocar senha do membro'}</DialogTitle>
            <DialogDescription>
              {pwTarget?.member.name}{pwTarget?.member.email ? ` · ${pwTarget.member.email}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              {pwTarget?.mode === 'create' ? 'Senha inicial' : 'Nova senha'}
              {pwTarget?.mode === 'create' && (
                <InfoDica rotulo="Sobre a senha inicial">
                  O membro entra com o e-mail acima e esta senha e passa a acessar o
                  calendário do buffet. Começa como <strong>Editor</strong> — você ajusta a permissão no Editar.
                </InfoDica>
              )}
            </label>
            <div className="relative">
              <Input type={showPw ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)}
                placeholder="Mínimo de 6 caracteres" className="pr-10"
                onKeyDown={(e) => { if (e.key === 'Enter') handlePwConfirm(); }} autoFocus />
              <button type="button" onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                aria-label={showPw ? 'Esconder senha' : 'Mostrar senha'}>
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setPwTarget(null); setPw(''); }}>Cancelar</Button>
            <Button onClick={handlePwConfirm} disabled={pwBusy}>
              {pwBusy ? 'Salvando...' : pwTarget?.mode === 'create' ? 'Criar acesso' : 'Trocar senha'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!revokeTarget}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Remover o acesso do membro?"
        description={`O login e o calendário de "${revokeTarget?.name}" serão apagados, mas o membro continua na lista (fica "sem acesso"). Você pode criar o acesso de novo depois.`}
        onConfirm={handleRevoke}
        confirmLabel="Remover acesso"
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Remover membro?"
        description={
          deleteTarget?.member_user_id
            ? `"${deleteTarget?.name}" será excluído, incluindo o login e o calendário dele. Essa ação não pode ser desfeita.`
            : `"${deleteTarget?.name}" deixará de aparecer na equipe e na lista de responsáveis. Essa ação não pode ser desfeita.`
        }
        onConfirm={handleDelete}
        confirmLabel="Remover"
      />

      <InputDialog
        open={!!novoCargoPara}
        onOpenChange={(o) => { if (!o) setNovoCargoPara(null); }}
        title="Novo cargo"
        placeholder='Ex.: "Atendimento", "Logística"'
        onConfirm={criarECargar}
      />

      <CargosDialog aberto={cargosAberto} onFechar={() => setCargosAberto(false)} ownerId={ownerId} />
    </div>
  );
}
