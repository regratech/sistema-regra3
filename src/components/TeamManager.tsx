import { useEffect, useState, useMemo } from 'react';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getMyMembers, addMember, deleteMember, deleteMemberWithLogin,
  convidarMembro, bloquearMembro, liberarMembro,
  editMember, sendRecoveryEmail, setMemberRole, DbMember, MemberRole,
  getCargos, setMemberCargo, criarCargo,
} from '@/lib/supabase-store';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { UserPlus, ShieldCheck, ShieldX, SquarePen, Mail, Briefcase, Plus } from 'lucide-react';
import { CHAVE_EMAIL_ENVIOS } from '@/lib/email-auditoria';
import { Switch } from '@/components/ui/switch';
import ConfirmDialog from '@/components/ConfirmDialog';
import Selecao from '@/components/Selecao';
import CargosDialog from '@/components/CargosDialog';
import InputDialog from '@/components/InputDialog';
import { conferirEmailDoMembro } from '@/lib/membro-email';
import { invalidarPessoas } from '@/lib/cadastro-sync';
import NivelDeConversas from '@/components/conversas/NivelDeConversas';
import AgendaDoMembro from '@/components/crm/AgendaDoMembro';
import { cn } from '@/lib/utils';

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

/*
  O ACESSO DO MEMBRO (pedido do dono, 07/10/2026) tem três estados:
  - sem login: o membro ainda não entra; o escudo manda o convite por e-mail
    para ele criar a própria senha (ninguém cria senha para outra pessoa);
  - com acesso: tem login e não está bloqueado;
  - bloqueado: tem login, mas não entra. A conta e o calendário ficam, e
    liberar devolve o mesmo login com a mesma senha.
*/
type EstadoDoAcesso = 'com_acesso' | 'bloqueado' | 'sem_acesso';
const estadoDoAcesso = (m: DbMember): EstadoDoAcesso =>
  !m.member_user_id ? 'sem_acesso' : m.acesso_bloqueado_em ? 'bloqueado' : 'com_acesso';
// Ordem da coluna: com acesso, bloqueado, sem acesso.
const ORDEM_DO_ACESSO: Record<EstadoDoAcesso, number> = { com_acesso: 0, bloqueado: 1, sem_acesso: 2 };
const SELO_DO_ACESSO: Record<EstadoDoAcesso, { texto: string; cls: string }> = {
  com_acesso: { texto: 'Com acesso', cls: 'bg-success/10 text-success' },
  bloqueado: { texto: 'Bloqueado', cls: 'bg-destructive/10 text-destructive' },
  sem_acesso: { texto: 'Sem acesso', cls: 'bg-muted text-muted-foreground' },
};
const BUFFET_BLOQUEADO_TITULO = 'O buffet está bloqueado. Ative o buffet antes.';

/** O que o escudo (e o interruptor da ficha) vai fazer, com a confirmação. */
type PedidoDeAcesso = { membro: DbMember; acao: 'convidar' | 'bloquear' | 'liberar' };

/** A mensagem que o banco manda (e-mail repetido ou vazio) chega legível. */
function mensagemDoErro(e: unknown, padrao: string): string {
  const erro = e as { code?: string; message?: string };
  if (erro?.code === '23505') return 'Já existe outro membro da equipe com esse e-mail';
  return erro?.message || padrao;
}

// Gestão de membros de um dono (owner). Reutilizado em Configurações
// (owner = usuário logado) e no painel Admin (owner = buffet expandido).
// `filter` (opcional) filtra os membros por nome/email — usado pela busca do admin.
// `buffetBloqueado`: o buffet está bloqueado ou em exclusão (só o admin vê
// esta equipe nesse estado). Convidar e liberar ficam desligados; bloquear
// continua.
export default function TeamManager({
  ownerId, onChanged, filter = '', buffetBloqueado = false,
}: { ownerId: string; onChanged?: () => void; filter?: string; buffetBloqueado?: boolean }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    'equipe.membros', ORDEM_DA_EQUIPE, { validas: CAMPOS_DA_EQUIPE },
  );
  const [deleteTarget, setDeleteTarget] = useState<DbMember | null>(null);
  const [pedidoDeAcesso, setPedidoDeAcesso] = useState<PedidoDeAcesso | null>(null);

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
      // Com acesso primeiro na ordem crescente: é o estado "resolvido". O
      // bloqueado vem no meio: tem login, mas não entra.
      acesso:     (m) => ORDEM_DO_ACESSO[estadoDoAcesso(m)],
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
        className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive hover:bg-destructive/20">
        Falta o e-mail
      </button>
    ));

  const acessoDaLinha = (estado: EstadoDoAcesso) => (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${SELO_DO_ACESSO[estado].cls}`}>
      {SELO_DO_ACESSO[estado].texto}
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

  /*
    O escudo da linha e o interruptor da ficha pedem a mesma coisa: convidar
    (sem login), bloquear (com acesso) ou liberar (bloqueado). Sempre com
    confirmação antes.
  */
  const pedirAcesso = (m: DbMember) => {
    const estado = estadoDoAcesso(m);
    if (estado === 'com_acesso') { setPedidoDeAcesso({ membro: m, acao: 'bloquear' }); return; }
    if (buffetBloqueado) { toast.error(BUFFET_BLOQUEADO_TITULO); return; }
    if (estado === 'bloqueado') { setPedidoDeAcesso({ membro: m, acao: 'liberar' }); return; }
    // O convite vai para o e-mail do membro: sem ele, não há para onde mandar.
    if (!m.email?.trim()) { toast.error('Cadastre um e-mail para o membro antes de convidar.'); return; }
    setPedidoDeAcesso({ membro: m, acao: 'convidar' });
  };

  const handleAcesso = async () => {
    if (!pedidoDeAcesso) return;
    const { membro: alvo, acao } = pedidoDeAcesso;
    setPedidoDeAcesso(null);
    if (acao === 'convidar') {
      try {
        // O servidor grava o login e o papel inicial (editor, se não houver
        // outro): a tela não chama mais o setMemberRole aqui.
        await convidarMembro(alvo.id);
        toast.success(`Convite enviado para ${alvo.email}.`);
      } catch (e) {
        // Conta que já existe com o e-mail, endereço que não recebe ou na
        // lista de bloqueio: a mensagem do servidor diz o que fazer.
        toast.error((e as Error).message || 'Erro ao enviar o convite');
      } finally {
        // O convite fica na auditoria (Configurações, E-mails, Enviados), tenha
        // saído ou não.
        qc.invalidateQueries({ queryKey: CHAVE_EMAIL_ENVIOS });
        refresh();
      }
      return;
    }
    // Bloquear e liberar mudam a linha NA HORA; o erro recarrega o que está
    // no banco.
    const bloquear = acao === 'bloquear';
    patchMember(alvo.id, { acesso_bloqueado_em: bloquear ? new Date().toISOString() : null });
    try {
      const r = bloquear ? await bloquearMembro(alvo.id) : await liberarMembro(alvo.id);
      // O sistema já mudou, mas o login no Auth não: o aviso diz para repetir.
      if (r?.aviso) toast.warning(r.aviso);
      else toast.success(bloquear ? 'Acesso bloqueado' : 'Acesso liberado');
    } catch (e) {
      toast.error((e as Error).message || (bloquear ? 'Erro ao bloquear o acesso' : 'Erro ao liberar o acesso'));
    } finally {
      refresh();
    }
  };

  const TEXTO_DO_ACESSO: Record<PedidoDeAcesso['acao'], (m: DbMember) => {
    titulo: string; descricao: string; botao: string; destrutiva: boolean;
  }> = {
    convidar: (m) => ({
      titulo: 'Enviar convite?',
      descricao: `${m.name} recebe um e-mail em ${m.email} para criar a própria senha e entrar no buffet.`,
      botao: 'Enviar convite', destrutiva: false,
    }),
    bloquear: (m) => ({
      titulo: 'Bloquear o acesso?',
      descricao: `${m.name} deixa de entrar no sistema. A conta e o histórico ficam e você pode liberar de novo quando quiser.`,
      botao: 'Bloquear', destrutiva: true,
    }),
    liberar: (m) => ({
      titulo: 'Liberar o acesso?',
      descricao: `${m.name} volta a entrar com o mesmo e-mail e a mesma senha.`,
      botao: 'Liberar', destrutiva: false,
    }),
  };
  const textoDoAcesso = pedidoDeAcesso ? TEXTO_DO_ACESSO[pedidoDeAcesso.acao](pedidoDeAcesso.membro) : null;

  const openEdit = (member: DbMember) => {
    setEditTarget(member);
    setEditName(member.name);
    setEditEmail(member.email ?? '');
    setEditCargo(member.cargo_id ?? '');
    setEditPapel(papelDe(member));
  };

  /*
    A ficha fica ABERTA por baixo das confirmações — fechar só no X, clicando
    fora, no Cancelar ou quando o membro deixa de existir. Por isso ela precisa
    enxergar o membro ATUALIZADO quando essas interações terminam (convite
    aceito no servidor, acesso bloqueado ou liberado): `editTarget` é a foto de
    quando abriu; o fresco vem do cache de membros.
  */
  const membroDaFicha = editTarget
    ? (members.find((x) => x.id === editTarget.id) ?? editTarget)
    : null;
  const fichaTemLogin = !!membroDaFicha?.member_user_id;
  const fichaEstado: EstadoDoAcesso = membroDaFicha ? estadoDoAcesso(membroDaFicha) : 'sem_acesso';

  useEffect(() => {
    // O acesso mudou com a ficha aberta (convite gravou o login com o papel
    // inicial): o papel exibido acompanha o real, senão a ficha mostraria o
    // palpite velho.
    if (membroDaFicha) setEditPapel(papelDe(membroDaFicha));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaTemLogin]);

  // Pedido da dona, 16/10/2026: na ficha, nome e e-mail vazios ganham a borda
  // vermelha desde a abertura e o Salvar só libera com os dois preenchidos. O
  // e-mail escrito errado continua respondendo no Salvar, que diz o porquê.
  const faltaNaFicha = { nome: !editName.trim(), email: !editEmail.trim() };
  const fichaIncompleta = faltaNaFicha.nome || faltaNaFicha.email;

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

  // "Enviar link para redefinir a senha": ninguém troca a senha de outra
  // pessoa (07/10/2026). O link vai para o e-mail do membro e ele escolhe a
  // nova.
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
      qc.invalidateQueries({ queryKey: CHAVE_EMAIL_ENVIOS });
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
                const estado = estadoDoAcesso(m);
                // Com o buffet bloqueado, convidar e liberar ficam desligados
                // (o servidor recusaria); bloquear continua.
                const escudoTravado = buffetBloqueado && estado !== 'com_acesso';
                const tituloDoEscudo = escudoTravado
                  ? BUFFET_BLOQUEADO_TITULO
                  : estado === 'com_acesso' ? 'Bloquear o acesso'
                    : estado === 'bloqueado' ? 'Liberar o acesso' : 'Enviar convite';
                return (
                  <tr key={m.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                    <td className="px-3 py-2">
                      <span className="block max-w-[170px] truncate font-medium text-foreground sm:max-w-[320px]">{m.name}</span>
                      {/* Sem a coluna do e-mail (e, no celular, sem a do acesso),
                          os dois descem para cá. */}
                      <span className="mt-0.5 block max-w-[170px] sm:max-w-[260px] md:hidden">{emailDaLinha(m)}</span>
                      <span className="mt-1 block sm:hidden">{acessoDaLinha(estado)}</span>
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
                    <td className="hidden px-3 py-2 sm:table-cell">{acessoDaLinha(estado)}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        {/* Cada ação tem a SUA coluna: quem não tem acesso (sem
                            login ou bloqueado) ganha um espaço vazio no lugar do
                            envelope, senão os ícones escorregam e nenhuma linha
                            alinha com a outra. */}
                        {estado === 'com_acesso' ? (
                          <button type="button" onClick={() => handleSendRecovery(m)} disabled={recoveryBusy === m.id}
                            title="Enviar link para redefinir a senha"
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50">
                            <Mail className="h-4 w-4" />
                          </button>
                        ) : (
                          <span className="inline-block h-7 w-7" aria-hidden />
                        )}
                        {/* O ESCUDO dá e tira o acesso, sempre com confirmação:
                            cinza manda o convite por e-mail, verde bloqueia e o
                            vermelho (bloqueado) libera de novo. A LIXEIRA
                            continua só na ficha ("Remover usuário"): apagar
                            gente não merece atalho de um clique na lista. */}
                        <button
                          type="button"
                          onClick={() => pedirAcesso(m)}
                          disabled={escudoTravado}
                          title={tituloDoEscudo}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${
                            estado === 'com_acesso' ? 'hover:bg-destructive/10' : 'hover:bg-primary/10'
                          }`}
                        >
                          {estado === 'bloqueado' ? (
                            <ShieldX className="h-4 w-4 text-destructive" />
                          ) : (
                            <ShieldCheck className={`h-4 w-4 ${estado === 'com_acesso' ? 'text-success' : 'text-muted-foreground/40'}`} />
                          )}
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
            <TituloComDica dica="Tudo do membro num lugar só: nome, e-mail, cargo, papel, o acesso ao sistema e a agenda.">Editar membro</TituloComDica>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome *</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={100} autoFocus
                className={cn(faltaNaFicha.nome && '!border-destructive')} />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                E-mail *
                {/* Quem já tem login: a explicação vira "i" ao lado do rótulo. */}
                {fichaTemLogin && (
                  <InfoDica rotulo="Sobre o e-mail do membro">
                    Este membro tem acesso: o e-mail também é o login dele e será atualizado.
                  </InfoDica>
                )}
              </label>
              <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} maxLength={200}
                className={cn(faltaNaFicha.email && '!border-destructive')}
                placeholder="email@exemplo.com"
                onKeyDown={(e) => { if (e.key === 'Enter' && !fichaIncompleta) handleEditSave(); }} />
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
                    Ligado, o membro entra com o e-mail e a senha dele. Sem login, ligar manda um
                    convite por e-mail para ele criar a senha. Desligar bloqueia o acesso sem apagar nada.
                  </InfoDica>
                </span>
                {/* A ficha NÃO fecha: a confirmação abre por cima e, terminado,
                    a pessoa continua aqui. Com o buffet bloqueado, ligar
                    (convidar ou liberar) fica desligado; desligar continua. */}
                <Switch
                  checked={fichaEstado === 'com_acesso'}
                  disabled={buffetBloqueado && fichaEstado !== 'com_acesso'}
                  title={buffetBloqueado && fichaEstado !== 'com_acesso' ? BUFFET_BLOQUEADO_TITULO : undefined}
                  aria-label="Acesso ao sistema"
                  onCheckedChange={() => { if (membroDaFicha) pedirAcesso(membroDaFicha); }}
                  className="shrink-0 data-[state=checked]:bg-success"
                />
              </div>

              {fichaEstado === 'com_acesso' && membroDaFicha && (
                <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="text-[13px] font-medium text-foreground">Senha</span>
                  <Button
                    variant="outline" size="sm"
                    disabled={recoveryBusy === membroDaFicha.id}
                    onClick={() => void handleSendRecovery(membroDaFicha)}
                  >
                    Enviar link para redefinir a senha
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

              {/* Pedido da dona, 19/10/2026: ligar a agenda do membro para o
                  agente sugerir horário, e os horários livres dele. Grava na
                  hora, como o acesso e as conversas. */}
              {membroDaFicha && <AgendaDoMembro memberId={membroDaFicha.id} />}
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
            <Button className="flex-1" onClick={handleEditSave} disabled={editBusy || fichaIncompleta}
              title={fichaIncompleta && !editBusy ? 'Preencha os campos com borda vermelha' : undefined}>
              {editBusy ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dar e tirar o acesso: convite, bloquear e liberar, sempre com
          confirmação. Ninguém digita senha para outra pessoa. */}
      <ConfirmDialog
        open={!!pedidoDeAcesso}
        onOpenChange={(open) => !open && setPedidoDeAcesso(null)}
        title={textoDoAcesso?.titulo ?? ''}
        description={textoDoAcesso?.descricao ?? ''}
        onConfirm={handleAcesso}
        confirmLabel={textoDoAcesso?.botao}
        destrutiva={textoDoAcesso?.destrutiva}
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
