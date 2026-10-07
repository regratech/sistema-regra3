import { useEffect, useState, useMemo } from 'react';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { UserPlus, ShieldCheck, Eye, EyeOff, SquarePen, Mail, Briefcase, Plus, ChevronRight } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import ConfirmDialog from '@/components/ConfirmDialog';
import Selecao from '@/components/Selecao';
import CargosDialog from '@/components/CargosDialog';
import InputDialog from '@/components/InputDialog';
import { conferirEmailDoMembro } from '@/lib/membro-email';
import { invalidarPessoas } from '@/lib/cadastro-sync';
import NivelDeConversas from '@/components/conversas/NivelDeConversas';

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

/*
  A ordem da tabela fica guardada (06/10/2026, "equipe.membros"): o admin
  escolhe a de todas as equipes, e o dono que clica fica com a dele até
  voltar à padrão. De partida, os mais recentes primeiro, como sempre foi.

  "Data de cadastro" não tem coluna própria: ela entra só no menu "Ordenar".
  Sem ele, a ordem de partida sumia de vez no primeiro clique do admin, que
  não tem "voltar" (o padrão é dele). O menu também dá ao celular as colunas
  que não cabem lá.
*/
const ORDEM_DA_EQUIPE: Ordem<CampoOrdem> = { campo: 'created_at', asc: false };
const COLUNAS_DA_EQUIPE: Array<{ id: CampoOrdem; label: string }> = [
  { id: 'name', label: 'Nome' },
  { id: 'email', label: 'E-mail' },
  { id: 'cargo', label: 'Cargo' },
  { id: 'papel', label: 'Papel' },
  { id: 'acesso', label: 'Acesso' },
  { id: 'created_at', label: 'Data de cadastro' },
];
const CAMPOS_DA_EQUIPE = COLUNAS_DA_EQUIPE.map((c) => c.id);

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

/** A mensagem que o banco manda (e-mail repetido ou vazio) chega legível. */
function mensagemDoErro(e: unknown, padrao: string): string {
  const erro = e as { code?: string; message?: string };
  if (erro?.code === '23505') return 'Já existe outro membro da equipe com esse e-mail';
  return erro?.message || padrao;
}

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
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    'equipe.membros', ORDEM_DA_EQUIPE, { validas: CAMPOS_DA_EQUIPE },
  );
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

  const emailDaLinha = (m: DbMember) => (m.email?.trim()
    ? <span className="block truncate text-[12.5px] text-muted-foreground">{m.email}</span>
    : (
      // Quem entrou antes do e-mail ser obrigatório: abre a ficha, que só
      // salva com o e-mail.
      <button type="button" onClick={() => openEdit(m)}
        className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300">
        Falta o e-mail
      </button>
    ));

  const acessoDaLinha = (hasLogin: boolean) => (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
      hasLogin ? 'bg-green-500/10 text-green-700 dark:text-green-300' : 'bg-muted text-muted-foreground'
    }`}>
      {hasLogin ? 'Com acesso' : 'Sem acesso'}
    </span>
  );

  const ordProps = { ordem, dicas: DICAS, onOrdenar: ordenar };

  // Toda gravação da equipe (salvar, renomear, remover, dar e tirar acesso,
  // cargo e papel) avisa TODAS as telas que mostram a pessoa e não só esta
  // tabela: o Comercial, as operações, as ações e o histórico mostravam o
  // nome antigo por até 10 minutos (29/09/2026). ['members'] vem junto.
  // Também no ERRO: a gravação tem mais de um passo (a Edge Function grava o
  // login, a equipe e as ações; a ficha grava nome, cargo e papel um depois do
  // outro). Quando um passo do meio falha, o que já foi gravado precisa
  // aparecer e a tabela volta ao que está no banco.
  const refresh = () => {
    invalidarPessoas(qc);
    onChanged?.();
  };

  const handleAdd = async () => {
    if (!name.trim()) { toast.error('Informe o nome do membro'); return; }
    const conferido = conferirEmailDoMembro(email, members);
    if (!conferido.ok) { toast.error(conferido.mensagem); return; }
    setSaving(true);
    try {
      await addMember({ owner_id: ownerId, name: name.trim(), email: conferido.email });
      toast.success('Membro adicionado');
      setName(''); setEmail('');
      refresh();
    } catch (e) {
      toast.error(mensagemDoErro(e, 'Erro ao adicionar membro'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    /*
      A LINHA SOME NA HORA. Apagar no servidor demora — quem tem login passa
      por Edge Function — e segurar a linha na tela até a resposta fazia o
      clique parecer ignorado. Tira da tela primeiro (linha e ficha), grava
      por trás; se o servidor recusar, a lista recarrega e a linha volta.
    */
    setDeleteTarget(null);
    setEditTarget((t) => (t && t.id === target.id ? null : t));
    qc.setQueryData<DbMember[]>(['members', ownerId], (old) =>
      old ? old.filter((m) => m.id !== target.id) : old);
    try {
      if (target.member_user_id) await deleteMemberWithLogin(target.id);
      else await deleteMember(target.id);
      toast.success('Membro removido');
      refresh();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao remover membro');
      refresh(); // a linha volta e o que o servidor chegou a apagar aparece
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
      // O cargo pode ter nascido antes de a aplicação no membro falhar.
      qc.invalidateQueries({ queryKey: ['cargos', ownerId] });
      refresh();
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
      // Sem login, a pessoa sai das listas de responsável com acesso.
      refresh();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao remover acesso');
      refresh(); // reconcilia com o que o servidor chegou a gravar
    }
  };

  const openEdit = (member: DbMember) => {
    setEditTarget(member);
    setEditName(member.name);
    setEditEmail(member.email ?? '');
    setEditCargo(member.cargo_id ?? '');
    setEditPapel(papelDe(member));
  };

  /*
    A ficha fica ABERTA por baixo dos diálogos de senha e das confirmações —
    fechar só no X, clicando fora, no Cancelar ou quando o membro deixa de
    existir. Por isso ela precisa enxergar o membro ATUALIZADO quando essas
    interações terminam (acesso criado, acesso removido): `editTarget` é a
    foto de quando abriu; o fresco vem do cache de membros.
  */
  const membroDaFicha = editTarget
    ? (members.find((x) => x.id === editTarget.id) ?? editTarget)
    : null;
  const fichaTemLogin = !!membroDaFicha?.member_user_id;

  useEffect(() => {
    // O acesso mudou com a ficha aberta (senha criada / login removido): o
    // papel exibido acompanha o real, senão a ficha mostraria o palpite velho.
    if (membroDaFicha) setEditPapel(papelDe(membroDaFicha));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaTemLogin]);

  const handleEditSave = async () => {
    if (!editTarget) return;
    if (!editName.trim()) { toast.error('Informe o nome'); return; }
    const conferido = conferirEmailDoMembro(editEmail, members, editTarget.id);
    if (!conferido.ok) { toast.error(conferido.mensagem); return; }
    setEditBusy(true);
    try {
      await editMember(editTarget.id, { name: editName.trim(), email: conferido.email });
      // Cargo e papel gravam junto — a edição inteira mora neste diálogo. O
      // diff compara com o membro FRESCO: com a ficha aberta pode ter nascido
      // um acesso (e o papel "editor" junto) que a foto de abertura não viu.
      const atual = membroDaFicha ?? editTarget;
      if ((atual.cargo_id ?? '') !== editCargo) {
        await setMemberCargo(editTarget.id, editCargo || null);
      }
      if (atual.member_user_id && papelDe(atual) !== editPapel) {
        await setMemberRole(editTarget.id, editPapel);
      }
      toast.success('Dados atualizados');
      setEditTarget(null);
      refresh();
    } catch (e) {
      toast.error(mensagemDoErro(e, 'Erro ao editar'));
      // O nome pode ter sido gravado antes de o cargo ou o papel falhar: as
      // outras telas precisam dele mesmo assim. A ficha continua aberta com o
      // que foi digitado.
      refresh();
    } finally {
      setEditBusy(false);
    }
  };

  const handleSendRecovery = async (member: DbMember) => {
    if (!member.email) { toast.error('Membro sem e-mail'); return; }
    setRecoveryBusy(member.id);
    try {
      await sendRecoveryEmail(member.email, 'reenvio_envelope');
      // O gancho de envio responde "ok" mesmo quando não manda nada (conta sem
      // acesso ou endereço na lista de bloqueio), então a promessa aqui seria
      // falsa. Quem confirma o que saiu é a subaba Enviados.
      toast.success(`Pedido de recuperação feito para ${member.email}`, {
        description: 'Confira o que saiu em Configurações, E-mails, subaba Enviados.',
      });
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
        // Quem já tem papel escolhido fica com ele: criar o acesso do admin da
        // equipe não pode rebaixá-lo a editor.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (!(pwTarget.member.permissions as any)?.role) {
          await setMemberRole(pwTarget.member.id, 'editor');
        }
        toast.success('Acesso criado. O membro já pode entrar com o e-mail e a senha.');
      } else {
        await resetMemberPassword(pwTarget.member.id, pw);
        toast.success('Senha atualizada');
      }
      setPwTarget(null); setPw('');
      refresh();
    } catch (e) {
      toast.error((e as Error).message || 'Falha na operação');
      // O login pode ter nascido antes de o papel falhar.
      refresh();
    } finally {
      setPwBusy(false);
    }
  };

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
        <Button onClick={handleAdd} disabled={saving || !name.trim() || !email.trim()} className="shrink-0"
          title={!name.trim() || !email.trim() ? 'Informe o nome e o e-mail do membro' : 'Adicionar membro'}>
          <UserPlus className="h-4 w-4" />
          <span className="hidden sm:inline">{saving ? 'Adicionando...' : 'Adicionar'}</span>
        </Button>

      </div>

      {/* Tabela de membros com o principal de cada um (pedido do dono,
          28/09/2026): e-mail, cargo, papel e acesso, todos ordenáveis. Mudar
          continua na ficha que o lápis abre. No celular sobra o nome, com o
          e-mail e o acesso embaixo; as outras colunas entram conforme a tela
          cresce. */}
      <div className="mt-4 overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <ThOrd campo="name" label="Nome" cls="!px-3 !py-2" {...ordProps} />
              <ThOrd campo="email" label="E-mail" cls="!px-3 !py-2 hidden md:table-cell" {...ordProps} />
              <ThOrd campo="cargo" label="Cargo" cls="!px-3 !py-2 hidden lg:table-cell" {...ordProps} />
              <ThOrd campo="papel" label="Papel" cls="!px-3 !py-2 hidden sm:table-cell" {...ordProps} />
              <ThOrd campo="acesso" label="Acesso" cls="!px-3 !py-2 hidden sm:table-cell" {...ordProps} />
              <th className="px-3 py-2 text-right">
                {/* `-my-1.5`: os dois ícones são maiores que o rótulo e, sem
                    isso, engordavam a linha do cabeçalho inteira. */}
                <span className="-my-1.5 inline-flex items-center justify-end gap-0.5">
                  <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} />
                  <OrdenarPorMenu
                    colunas={COLUNAS_DA_EQUIPE}
                    ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                    onOrdenar={(c) => ordenar(c as CampoOrdem)}
                  />
                  Ações
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Carregando...</td></tr>
            ) : visibleMembers.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                {filter.trim() ? 'Nenhum membro encontrado.' : 'Nenhum membro cadastrado ainda.'}
              </td></tr>
            ) : (
              visibleMembers.map((m) => {
                const hasLogin = !!m.member_user_id;
                return (
                  <tr key={m.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                    <td className="px-3 py-2">
                      <span className="block max-w-[170px] truncate font-medium text-foreground sm:max-w-[320px]">{m.name}</span>
                      {/* Sem a coluna do e-mail (e, no celular, sem a do acesso),
                          os dois descem para cá. */}
                      <span className="mt-0.5 block max-w-[170px] sm:max-w-[260px] md:hidden">{emailDaLinha(m)}</span>
                      <span className="mt-1 block sm:hidden">{acessoDaLinha(hasLogin)}</span>
                    </td>
                    <td className="hidden px-3 py-2 md:table-cell">
                      <span className="block max-w-[280px]">{emailDaLinha(m)}</span>
                    </td>
                    <td className="hidden px-3 py-2 text-muted-foreground lg:table-cell">
                      {nomeDoCargo(m.cargo_id) || <span className="text-muted-foreground/60">Sem cargo</span>}
                    </td>
                    <td className="hidden px-3 py-2 sm:table-cell">
                      {/* Sem acesso o papel ainda não vale: fica mais claro, com
                          o porquê no título. */}
                      <span
                        className={`whitespace-nowrap ${hasLogin ? 'text-foreground' : 'text-muted-foreground/70'}`}
                        title={hasLogin ? undefined : 'O papel passa a valer quando o membro tiver acesso'}
                      >
                        {ROTULO_PAPEL[papelDe(m)]}
                      </span>
                    </td>
                    <td className="hidden px-3 py-2 sm:table-cell">{acessoDaLinha(hasLogin)}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        {/* Cada ação tem a SUA coluna: quem não tem login ganha
                            um espaço vazio no lugar do envelope, senão os ícones
                            escorregam e nenhuma linha alinha com a outra. */}
                        {hasLogin ? (
                          <button type="button" onClick={() => handleSendRecovery(m)} disabled={recoveryBusy === m.id}
                            title="Enviar e-mail de recuperação de senha"
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50">
                            <Mail className="h-4 w-4" />
                          </button>
                        ) : (
                          <span className="inline-block h-7 w-7" aria-hidden />
                        )}
                        {/* O ESCUDO liga e desliga o acesso: cinza abre a
                            criação da senha, verde pede confirmação e remove o
                            login. A LIXEIRA continua só na ficha ("Remover
                            usuário"): apagar gente não merece atalho de um
                            clique na lista. */}
                        <button
                          type="button"
                          onClick={() => (hasLogin ? setRevokeTarget(m) : openPw(m))}
                          title={hasLogin
                            ? 'Com acesso: clique para remover o acesso'
                            : 'Sem acesso: clique para criar o acesso'}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                            hasLogin ? 'hover:bg-destructive/10' : 'hover:bg-primary/10'
                          }`}
                        >
                          <ShieldCheck className={`h-4 w-4 ${hasLogin ? 'text-green-600 dark:text-green-400' : 'text-muted-foreground/40'}`} />
                        </button>
                        {/* EDITAR por último, no quadradinho com lápis — é a
                            porta da ficha, e no canto ela fica sempre no mesmo
                            lugar em toda linha. */}
                        <button type="button" onClick={() => openEdit(m)} title="Editar usuário"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                          <SquarePen className="h-4 w-4" />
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
                {fichaTemLogin && (
                  <InfoDica rotulo="Sobre o e-mail do membro">
                    Este membro tem acesso: o e-mail também é o login dele e será atualizado.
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
                {/* A ficha NÃO fecha: o diálogo de senha (ou a confirmação)
                    abre por cima e, terminado, a pessoa continua aqui. */}
                <Switch
                  checked={fichaTemLogin}
                  onCheckedChange={(ligar) => {
                    const m = membroDaFicha;
                    if (!m) return;
                    if (ligar) openPw(m); else setRevokeTarget(m);
                  }}
                  className="shrink-0 data-[state=checked]:bg-success"
                />
              </div>

              {fichaTemLogin && (
                <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="text-[13px] font-medium text-foreground">Senha</span>
                  <Button
                    variant="outline" size="sm"
                    onClick={() => { if (membroDaFicha) openPw(membroDaFicha); }}
                  >
                    Trocar <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                  Cargo
                  <InfoDica compacto rotulo="Sobre o cargo">
                    O que a pessoa faz no buffet (organograma, não permissão).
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
                    <span className="block"><strong>Somente leitura</strong>: vê tudo o que o buffet
                    tem liberado, mas não cria, não edita e não exclui nada.</span>
                    <span className="mt-1.5 block"><strong>Editor</strong>: vê tudo e mexe só no que
                    é dele (marca andamento e edita as ações em que é o responsável).</span>
                    <span className="mt-1.5 block"><strong>Admin da equipe</strong>: vê e mexe em
                    tudo do buffet, como o dono (eventos, operações, financeiro e a própria equipe).</span>
                    <span className="mt-1.5 block">Só vale para quem tem acesso ao sistema.</span>
                  </InfoDica>
                </span>
                {fichaTemLogin ? (
                  <Selecao
                    value={editPapel}
                    onChange={(v) => setEditPapel(v as MemberRole)}
                    className="w-auto min-w-[150px] px-2 py-1.5 text-xs font-medium"
                    options={OPCOES_PAPEL}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">Sem acesso</span>
                )}
              </div>

              {/* O nível nas Conversas (WhatsApp do buffet). Só aparece para
                  quem administra as conversas; grava na hora. */}
              {membroDaFicha && <NivelDeConversas memberId={membroDaFicha.id} temLogin={fichaTemLogin} />}
            </div>

            {/* A saída sem volta, sozinha e em vermelho, como na ficha de
                referência: longe do Salvar e impossível de confundir. */}
            <Button
              variant="outline"
              className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => { if (membroDaFicha) setDeleteTarget(membroDaFicha); }}
            >
              Remover usuário
            </Button>
          </div>
          {/* Salvar e Cancelar na MESMA linha, meio a meio — e a ficha só
              fecha por eles, pelo X ou clicando fora. */}
          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setEditTarget(null)}>Cancelar</Button>
            <Button className="flex-1" onClick={handleEditSave} disabled={editBusy}>{editBusy ? 'Salvando...' : 'Salvar'}</Button>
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
                  calendário do buffet. Começa como <strong>Editor</strong>. Você ajusta a permissão no Editar.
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
          {/* Mesma linha, meio a meio — o padrão dos rodapés da ficha. */}
          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => { setPwTarget(null); setPw(''); }}>Cancelar</Button>
            <Button className="flex-1" onClick={handlePwConfirm} disabled={pwBusy}>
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
