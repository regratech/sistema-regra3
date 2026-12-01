import { useState, useMemo, useEffect, Fragment } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { useIsAdmin } from '@/hooks/use-is-admin';
import {
  getAllOwners, getAllMembers, editUser, criarUsuario, sendRecoveryEmail, mudarSituacaoDoBuffet,
  DbMember, OwnerProfile, type ErroDaFuncao,
} from '@/lib/supabase-store';
import {
  CHAVE_BUFFETS_SITUACAO, MOTIVO_PROTEGIDO_ADMIN, ROTULO_SITUACAO, invalidarSituacaoDoBuffet,
  listarSituacaoDosBuffets, type BuffetSituacao, type SituacaoBuffet,
} from '@/lib/buffet-situacao';
import ExcluirBuffetDialog from '@/components/admin/ExcluirBuffetDialog';
import BuffetsEmExclusao from '@/components/admin/BuffetsEmExclusao';
import { validarEndereco } from '@/lib/email-envio';
import RecadoDoEndereco from '@/components/RecadoDoEndereco';
import TeamManager from '@/components/TeamManager';
import { invalidarPessoas } from '@/lib/cadastro-sync';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Tabs, TabsContent } from '@/components/ui/tabs';
// ChamadosAdmin fica de fora por enquanto (decisão de 02/09/2026): o
// componente continua pronto; para voltar, é só devolver o TabsContent e a
// entrada no menu lateral. O WhatsAppAdmin saiu em 30/09/2026 com o agente
// antigo: o WhatsApp de cada buffet mora em Comercial, Conversas.
import GruposAba from '@/components/admin/GruposAba';
import ClientesOfertas from '@/components/admin/ClientesOfertas';
import EmailsAba from '@/components/admin/EmailsAba';
import LojasDasEncomendas from '@/components/admin/LojasDasEncomendas';
import AbasDoMenu from '@/components/admin/AbasDoMenu';
import { CHAVE_EMAIL_ENVIOS } from '@/lib/email-auditoria';
import GrupoPicker from '@/components/admin/GrupoPicker';
import GrupoAcessoDialog from '@/components/admin/GrupoAcessoDialog';
import GruposDoUsuarioDialog from '@/components/admin/GruposDoUsuarioDialog';
import ConfirmDialog from '@/components/ConfirmDialog';
import {
  adicionarGrupo, listarGrupos, getVinculosDosUsuarios, ONDE_MUDA_O_ACESSO_DE_COMPRA,
  removerTodosOsGrupos, rotuloFuncionalidade, unirFuncionalidades, vinculoDeCompra,
  vinculoVigente, type Vinculo,
} from '@/lib/permissoes';
import { toast } from 'sonner';
import { ChevronRight, Users, Pencil, Mail, UserPlus, X, Lock, LockOpen, Trash2 } from 'lucide-react';
import CampoBusca from '@/components/CampoBusca';
import ThOrd, { compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import { cn } from '@/lib/utils';

/**
 * As colunas que ordenam a lista de usuários (06/10/2026: o cabeçalho ordena,
 * no lugar do antigo "Ordenar:"). A ordem de sempre continua a de partida: os
 * mais recentes primeiro.
 *
 * Tela só do admin: o clique dele grava o PADRÃO da tabela e não existe "a
 * minha" para apagar, por isso aqui não há o "Voltar à ordem padrão".
 */
type ColunaUsuarios = 'nome' | 'email' | 'acesso' | 'membros' | 'criado';
const COLUNAS_USUARIOS: Array<{ id: ColunaUsuarios; label: string }> = [
  { id: 'nome', label: 'Usuário' },
  { id: 'email', label: 'E-mail' },
  { id: 'acesso', label: 'Grupo de acesso' },
  { id: 'membros', label: 'Membros' },
  { id: 'criado', label: 'Criado em' },
];
const ORDEM_USUARIOS: Ordem<ColunaUsuarios> = { campo: 'criado', asc: false };
const DICAS_USUARIOS: Record<ColunaUsuarios, [string, string]> = {
  nome: ['A → Z', 'Z → A'],
  email: ['A → Z', 'Z → A'],
  acesso: ['A → Z', 'Z → A'],
  membros: ['Menos membros primeiro', 'Mais membros primeiro'],
  criado: ['Mais antigo primeiro', 'Mais recente primeiro'],
};

/**
 * As telas de Configurações, na mesma ordem do menu lateral. A aba "guru"
 * (Plataformas) saiu por decisão do dono de 16/09/2026: o acesso de quem compra
 * vem só do grupo e do vencimento da oferta, definidos em Grupos de acesso.
 */
const ABAS = ['usuarios', 'grupos', 'clientes', 'emails', 'encomendas', 'menu'];

const TELA_SM = '(min-width: 640px)';
const TELA_LG = '(min-width: 1024px)';
const contarColunas = () =>
  typeof window === 'undefined' || !window.matchMedia ? 7
    : window.matchMedia(TELA_LG).matches ? 7
      : window.matchMedia(TELA_SM).matches ? 5 : 3;

/**
 * Quantas colunas a lista de usuários mostra agora: 3 no celular, 5 do `sm`, 7
 * do `lg`. A linha aberta (a equipe) ocupa a largura toda com `colSpan`, e ele
 * PRECISA ser esse número. Com `table-fixed` no celular, um `colSpan={7}` sobre
 * 3 colunas visíveis criava 4 colunas vazias que dividiam a largura com as de
 * verdade, e a lista encolhia para um terço da tela ao abrir alguém.
 */
function useColunasDaLista() {
  const [n, setN] = useState(contarColunas);
  useEffect(() => {
    if (!window.matchMedia) return;
    const sm = window.matchMedia(TELA_SM);
    const lg = window.matchMedia(TELA_LG);
    const atualizar = () => setN(contarColunas());
    sm.addEventListener('change', atualizar);
    lg.addEventListener('change', atualizar);
    return () => {
      sm.removeEventListener('change', atualizar);
      lg.removeEventListener('change', atualizar);
    };
  }, []);
  return n;
}

export default function AdminPage() {
  const { isAdmin, loading } = useIsAdmin();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const { ordem, ordenar } = useOrdemTabela<ColunaUsuarios>(
    'admin.usuarios', ORDEM_USUARIOS, { validas: COLUNAS_USUARIOS.map((c) => c.id) },
  );
  const colunas = useColunasDaLista();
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
  // O endereço é conferido na hora (validarEndereco), mas o recado só aparece
  // depois que a pessoa sai do campo ou tenta criar: com ele aceso a cada letra,
  // "maria@g" já era erro antes de terminar de digitar.
  const [novoEmailTocado, setNovoEmailTocado] = useState(false);
  // O que só o servidor sabe: domínio que não existe ou não recebe e endereço na
  // lista de bloqueio. Some quando o e-mail muda.
  const [novoErroServidor, setNovoErroServidor] = useState<{ mensagem: string; sugestao: string | null } | null>(null);
  const novoEndereco = validarEndereco(novoEmail);
  /*
    Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a abertura
    e o botão só libera preenchido. O e-mail ESCRITO errado não trava o botão:
    clicar é o que mostra o motivo e a sugestão embaixo do campo.
  */
  const novoFaltaEmail = !novoEmail.trim();
  const novoFaltaGrupo = !novoGrupo;
  const novoIncompleto = novoFaltaEmail || novoFaltaGrupo;
  const novoEmailInvalido = (novoEmailTocado && !!novoEmail.trim() && !novoEndereco.ok) || !!novoErroServidor;
  // Qual tela mostrar vem da ROTA, não de um estado interno: cada uma tem
  // endereço próprio (/admin/usuarios, /admin/grupos, /admin/clientes), aparece
  // no menu lateral e pode ser recarregada ou compartilhada por link.
  const { aba: abaDaRota } = useParams();
  const aba = ABAS.includes(abaDaRota ?? '') ? abaDaRota! : 'usuarios';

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
      // O nome do dono é o nome do buffet e aparece no Comercial, nas ações e
      // no histórico: a lista do admin (['admin-owners']) vem junto.
      invalidarPessoas(qc);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao editar');
      // A editar-usuario grava o login antes do perfil: se o segundo passo
      // falhar, o primeiro já valeu e as telas precisam saber.
      invalidarPessoas(qc);
    } finally {
      setEditBusy(false);
    }
  };

  const abrirNovo = () => {
    setNovoName('');
    setNovoEmail('');
    setNovoGrupo('');
    setNovoEmailTocado(false);
    setNovoErroServidor(null);
    setNovoOpen(true);
  };

  const mudarNovoEmail = (v: string) => {
    setNovoEmail(v);
    setNovoErroServidor(null);
  };

  const handleCriarUsuario = async () => {
    if (!novoEmail.trim()) { toast.error('Informe o e-mail'); return; }
    // Endereço que com certeza volta (ou vai para a pessoa errada) nem sai
    // daqui: o recado com o motivo e a sugestão aparece embaixo do campo.
    if (!novoEndereco.ok) { setNovoEmailTocado(true); return; }
    if (!novoGrupo) { toast.error('Escolha o grupo de acesso'); return; }
    setNovoBusy(true);
    try {
      const r = await criarUsuario({ name: novoName.trim(), email: novoEndereco.email, groupId: novoGrupo });
      toast.success(`Convite enviado para ${novoEndereco.email} (grupo ${r.grupo}).`);
      setNovoOpen(false);
      // Buffet novo: entra nos seletores de buffet e de usuário (['admin-owners']).
      invalidarPessoas(qc);
      qc.invalidateQueries({ queryKey: ['user-access-groups'] });
    } catch (e) {
      // Com `codigo`, é a criar-usuario recusando o endereço (DNS, lista de
      // bloqueio ou a mesma validação da tela numa versão mais nova): o motivo
      // fica colado no campo, com a sugestão, e a janela continua aberta.
      const erro = e as ErroDaFuncao;
      if (erro.codigo) setNovoErroServidor({ mensagem: erro.message, sugestao: erro.sugestao ?? null });
      else toast.error(erro.message || 'Erro ao criar o usuário');
    } finally {
      setNovoBusy(false);
      // O convite fica registrado na auditoria (Configurações, E-mails,
      // Enviados), tenha saído ou não: a lista de lá não pode mostrar a foto
      // de antes do clique.
      qc.invalidateQueries({ queryKey: CHAVE_EMAIL_ENVIOS });
    }
  };

  const handleSendRecovery = async (o: OwnerProfile) => {
    if (!o.email) { toast.error('Usuário sem e-mail'); return; }
    setRecoveryBusy(o.user_id);
    try {
      await sendRecoveryEmail(o.email, 'reenvio_envelope');
      // Com o gancho do Auth, recuperação para conta sem acesso a nenhuma tela
      // (a linha "Sem acesso" desta lista) ou para endereço na lista de bloqueio
      // responde "deu certo" sem mandar nada, para a tela de entrada não revelar
      // a conta. Aqui quem lê é o admin: dizer "enviado" seria mentira nesses
      // casos, então o toast aponta onde conferir.
      toast.success(`Pedido de recuperação feito para ${o.email}.`, {
        description: 'Conta sem acesso a nenhuma tela ou endereço bloqueado não recebe o link. Confira em Configurações, E-mails, Enviados.',
      });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao enviar e-mail');
    } finally {
      setRecoveryBusy(null);
      qc.invalidateQueries({ queryKey: CHAVE_EMAIL_ENVIOS });
    }
  };

  const { data: owners = [] } = useQuery({ queryKey: ['admin-owners'], enabled: isAdmin, queryFn: getAllOwners });
  const { data: allMembers = [] } = useQuery({ queryKey: ['admin-all-members'], enabled: isAdmin, queryFn: getAllMembers });
  const { data: grupos = [] } = useQuery({ queryKey: ['access-groups'], enabled: isAdmin, queryFn: listarGrupos });
  const { data: vinculos = {} } = useQuery({
    queryKey: ['user-access-groups'], enabled: isAdmin, queryFn: getVinculosDosUsuarios,
  });

  // Um buffet pode ter vários grupos, então a linha da tabela deixa de ter um
  // seletor: ela mostra o que ele tem e abre o diálogo para mexer.
  const [acessosDe, setAcessosDe] = useState<OwnerProfile | null>(null);
  const [revogando, setRevogando] = useState<OwnerProfile | null>(null);

  // A pessoa tem acesso de compra valendo hoje. Ele continua depois do "tirar
  // todo o acesso": só muda pelo grupo e pela validade da oferta.
  const temCompraVigente = (userId: string) =>
    (vinculos[userId] ?? []).some((v) => vinculoDeCompra(v) && vinculoVigente(v));
  const revogandoTemCompra = revogando ? temCompraVigente(revogando.user_id) : false;

  // Revogar de verdade é APAGAR os vínculos e só os MANUAIS (decisão do dono
  // de 07/10/2026): o acesso que veio de compra não se tira à mão. Antes isto
  // atribuía o grupo "Nenhum" e com a união isso deixou de tirar qualquer
  // coisa: somar zero funcionalidades não subtrai nada e o admin veria
  // "atualizado" com o cliente continuando com tudo.
  const handleRevogarTudo = async () => {
    if (!revogando) return;
    const ficaACompra = revogandoTemCompra;
    try {
      await removerTodosOsGrupos(revogando.user_id);
      toast.success(ficaACompra ? 'Acesso manual removido' : 'Acesso removido', {
        description: ficaACompra ? 'O acesso de compra continua, pelo grupo da oferta.' : undefined,
      });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao remover o acesso');
    } finally {
      // Também no erro: "nada mudou" quer dizer que a lista daqui estava velha.
      qc.invalidateQueries({ queryKey: ['user-access-groups'] });
      setRevogando(null);
    }
  };

  /*
    A SITUAÇÃO DE CADA BUFFET (pedido do dono, 07/10/2026): ativo, bloqueado
    ou em exclusão. Quem grava é a situacao-buffet no servidor; aqui a lista só
    lê. Buffet sem entrada no mapa (a lista ainda carregando ou uma conta
    nova) conta como ativo e sem proteção: o servidor recusa o que não pode.
  */
  const { data: situacoes = [] } = useQuery({
    queryKey: CHAVE_BUFFETS_SITUACAO, enabled: isAdmin, queryFn: listarSituacaoDosBuffets,
  });
  const situacaoPorDono = useMemo(() => {
    const map: Record<string, BuffetSituacao> = {};
    situacoes.forEach((s) => { map[s.owner_id] = s; });
    return map;
  }, [situacoes]);
  const situacaoDe = (id: string): SituacaoBuffet => situacaoPorDono[id]?.situacao ?? 'ativo';
  const protegido = (id: string) => situacaoPorDono[id]?.protegido ?? false;

  // Bloquear, ativar e desfazer a exclusão passam pela mesma confirmação;
  // excluir tem a sua (ExcluirBuffetDialog), com a frase digitada.
  type PedidoDeSituacao = { ownerId: string; nome: string; acao: 'bloquear' | 'ativar' | 'desfazer_exclusao' };
  const [pedido, setPedido] = useState<PedidoDeSituacao | null>(null);
  const [excluindo, setExcluindo] = useState<{ ownerId: string; nome: string } | null>(null);
  const [mudando, setMudando] = useState<string | null>(null);

  const TEXTO_DO_PEDIDO: Record<PedidoDeSituacao['acao'], (nome: string) => {
    titulo: string; descricao: string; botao: string; destrutiva: boolean; sucesso: string;
  }> = {
    bloquear: (nome) => ({
      titulo: 'Bloquear o buffet?',
      descricao: `${nome} e toda a equipe deixam de entrar no sistema na hora. Nada é apagado e você pode ativar de novo quando quiser.`,
      botao: 'Bloquear', destrutiva: true, sucesso: 'Buffet bloqueado',
    }),
    ativar: (nome) => ({
      titulo: 'Ativar o buffet?',
      descricao: `${nome} e a equipe voltam a entrar como antes. Quem foi bloqueado um a um continua bloqueado.`,
      botao: 'Ativar', destrutiva: false, sucesso: 'Buffet ativado',
    }),
    desfazer_exclusao: (nome) => ({
      titulo: 'Desfazer a exclusão?',
      descricao: `${nome} volta a ficar ativo, com a equipe, como estava antes.`,
      botao: 'Desfazer', destrutiva: false, sucesso: 'Exclusão desfeita',
    }),
  };
  const textoDoPedido = pedido ? TEXTO_DO_PEDIDO[pedido.acao](pedido.nome) : null;

  const handleMudarSituacao = async () => {
    if (!pedido) return;
    const { ownerId, acao } = pedido;
    const sucesso = TEXTO_DO_PEDIDO[acao](pedido.nome).sucesso;
    setMudando(ownerId);
    try {
      const r = await mudarSituacaoDoBuffet(ownerId, acao);
      // O banco mudou, mas o Auth falhou em alguma conta: o aviso diz o que
      // fazer (repetir a ação, que é idempotente).
      if (r.aviso) toast.warning(r.aviso);
      else toast.success(sucesso);
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível concluir agora. Tente de novo.');
    } finally {
      setMudando(null);
      // Também no erro: a lista da tela podia estar velha.
      invalidarSituacaoDoBuffet(qc, ownerId);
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
    // O grupo de acesso ordena pelo nome dos grupos que valem hoje. Quem não
    // enxerga nada (a linha "Sem acesso") fica sem valor e vai para o fim nas
    // duas direções, como todo vazio do compararPor.
    const rotuloDoAcesso = (id: string): string | null => {
      const meus = vinculos[id] ?? [];
      if (unirFuncionalidades(meus, grupos).size === 0) return null;
      return meus.filter(vinculoVigente)
        .map((v) => grupos.find((g) => g.id === v.group_id)?.name ?? '')
        .filter(Boolean).join(', ') || null;
    };
    const valor: Record<ColunaUsuarios, (o: OwnerProfile) => string | number | null> = {
      nome: (o) => o.name,
      email: (o) => o.email,
      acesso: (o) => rotuloDoAcesso(o.user_id),
      membros: (o) => membersByOwner[o.user_id]?.length ?? 0,
      criado: (o) => o.created_at,
    };
    // A lista principal é só de buffets ativos e bloqueados: o que está em
    // exclusão mora na área própria, abaixo da tabela.
    return owners
      .filter((o) => situacaoDe(o.user_id) !== 'em_exclusao' && matchOwner(o.user_id))
      .sort(compararPor(valor[ordem.campo], ordem.asc));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owners, membersByOwner, q, ordem, vinculos, grupos, situacaoPorDono]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/eventos" replace />;

  const isOpen = (id: string) => open.has(id) || autoOpen.has(id);
  const toggle = (id: string) => setOpen((prev) => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const ordProps = { ordem, dicas: DICAS_USUARIOS, onOrdenar: ordenar };
  const fmt = (iso?: string) => { try { return iso ? format(parseISO(iso), 'dd/MM/yyyy') : ''; } catch { return ''; } };
  const label = (name: string | null, email: string | null) => name || email || 'Sem nome';

  return (
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6 animate-fade-in">
      {/* Tabs sem TabsList: a troca de tela é o menu lateral. A faixa de abas
          saiu daqui porque era navegação escondida: quem estava em Usuários
          não via que existia a tela de Clientes. O componente fica só pelo
          TabsContent, que é quem esconde o que não é da rota atual. */}
      <Tabs value={aba}>
        {/* Cabeçalho fixo — os filtros continuam à mão ao rolar a lista.
            `top-14` encosta embaixo do TopBar (desktop) e da barra da marca
            (celular), ambas fixas com a mesma altura. Só existe na tela de
            usuários: sem a faixa de abas dentro dele, nas outras duas ele
            viraria uma tira vazia com borda. */}
        {aba === 'usuarios' && (
          <div className="sticky top-14 z-20 -mx-4 border-b border-border bg-background/95 px-4 pt-3 backdrop-blur md:-mx-8 md:px-8 md:pt-5">
            {/* Uma linha só, também no celular: sem o seletor "Ordenar:", o
                que sobra ao lado da busca são dois ícones, e uma segunda linha
                só para eles comeria altura antes da lista. */}
            <div className="mb-3 flex items-center gap-2">
              <CampoBusca
                value={search}
                onChange={setSearch}
                placeholder="Buscar por nome ou e-mail…"
                className="min-w-0 flex-1"
              />
              <div className="flex shrink-0 items-center gap-2">
                {/* Quem ordena é o cabeçalho da tabela. Abaixo do `lg` parte
                    das colunas some (no celular sobra só o nome), e este menu
                    faz o papel do cabeçalho que não está à vista, com as
                    mesmas colunas e a mesma ordem gravada. */}
                <span className="lg:hidden">
                  <OrdenarPorMenu
                    colunas={COLUNAS_USUARIOS}
                    ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                    onOrdenar={(c) => ordenar(c as ColunaUsuarios)}
                  />
                </span>
                <Button onClick={abrirNovo} title="Novo usuário" className="shrink-0">
                  <UserPlus className="h-4 w-4" />
                  <span className="hidden sm:inline">Novo</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        <TabsContent value="clientes" className="pt-4">
          <ClientesOfertas />
        </TabsContent>

        <TabsContent value="encomendas" className="pt-4">
          <LojasDasEncomendas />
        </TabsContent>

        <TabsContent value="menu" className="pt-4">
          <AbasDoMenu />
        </TabsContent>

        <TabsContent value="emails" className="pt-4">
          <EmailsAba />
        </TabsContent>

        <TabsContent value="grupos" className="pt-4">
          <GruposAba />
        </TabsContent>

        <TabsContent value="usuarios" className="pt-4">
          {/* overflow-x-auto: em tela estreita a tabela rola sozinha em vez de
              empurrar a página inteira para o lado. */}
          <div className="overflow-x-auto rounded-xl border border-border">
            {/* `table-fixed` no celular: as colunas passam a caber na largura da
                tela e o texto trunca, em vez de a tabela crescer até 628px e
                vazar pela direita (que era o que deixava a tela torta). Do `sm`
                para cima volta a largura natural. */}
            <table className="w-full table-fixed text-sm sm:table-auto">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {/* Em tela estreita o e-mail e o grupo de acesso entram
                      embaixo do nome e as colunas de apoio saem: o essencial é
                      quem é e o que enxerga. */}
                  <th className="w-7 px-1 py-2.5 sm:w-8 sm:px-4"></th>
                  <ThOrd campo="nome" label="Usuário" cls="px-2" {...ordProps} />
                  <ThOrd campo="email" label="E-mail" cls="hidden lg:table-cell" {...ordProps} />
                  <ThOrd campo="acesso" label="Grupo de acesso" cls="hidden sm:table-cell" {...ordProps} />
                  <ThOrd campo="membros" label="Membros" cls="hidden text-center sm:table-cell" {...ordProps} />
                  <ThOrd campo="criado" label="Criado em" cls="hidden whitespace-nowrap lg:table-cell" {...ordProps} />
                  {/* Quatro ícones no celular (editar, link, bloquear ou
                      ativar e excluir): 4 de 28px com os vãos. */}
                  <th className="w-[128px] px-1 py-2.5 text-right sm:w-auto sm:px-4">Ações</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr><td colSpan={colunas} className="px-4 py-10 text-center text-muted-foreground">Nenhum usuário encontrado.</td></tr>
                ) : (
                  visible.map((o) => {
                    const count = membersByOwner[o.user_id]?.length ?? 0;
                    const opened = isOpen(o.user_id);
                    const meus: Vinculo[] = vinculos[o.user_id] ?? [];
                    const vigentes = meus.filter(vinculoVigente);
                    const nFn = unirFuncionalidades(meus, grupos).size;
                    const proximo = vigentes
                      .map((v) => v.data_fim).filter(Boolean).sort()[0] as string | undefined;
                    // O "tirar todo o acesso" só alcança o que foi dado à mão.
                    // Quem só tem acesso de compra vê o botão desligado, com o
                    // porquê no title.
                    const compraVigente = vigentes.some(vinculoDeCompra);
                    const soCompra = vigentes.length > 0 && vigentes.every(vinculoDeCompra);
                    const nome = label(o.name, o.email);
                    const situacao = situacaoDe(o.user_id);
                    const bloqueado = situacao === 'bloqueado';
                    // O buffet do admin (e a própria conta de quem está aqui,
                    // que é admin) não se bloqueia nem se exclui: os três
                    // botões ficam desligados, com o porquê no title.
                    const travado = protegido(o.user_id);
                    const ocupado = mudando === o.user_id;
                    const nomeDoPedido = o.name?.trim() || o.email || '';
                    const tituloDoTirar = soCompra
                      ? `${nome} só tem acesso de compra. ${ONDE_MUDA_O_ACESSO_DE_COMPRA}`
                      : compraVigente
                        ? `Tirar os acessos manuais de ${nome}`
                        : `Tirar todo o acesso de ${nome}`;
                    // O bloco do grupo de acesso é desenhado uma vez e mora em
                    // DOIS lugares: na coluna própria do `sm` para cima e embaixo
                    // do nome no celular. Com a coluna no celular sobravam uns
                    // 80px para ele, e o nome do grupo virava "Or...".
                    const acesso = (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setAcessosDe(o)}
                          title={`Gerenciar os acessos de ${label(o.name, o.email)}`}
                          className="glass-input flex w-full min-w-0 flex-col items-start gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:border-primary/40 sm:w-[190px]"
                        >
                          {/* Vale o EFEITO, não o nome do grupo: quem está só no
                              "Nenhum" tem um vínculo, mas não enxerga nada.
                              Mostrar o chip laranja ali dizia o contrário do
                              que acontece. */}
                          {nFn === 0 ? (
                            <span className="text-[12.5px] font-medium text-muted-foreground">Sem acesso</span>
                          ) : (
                            <span className="flex w-full flex-wrap gap-1">
                              {vigentes.slice(0, 2).map((v) => (
                                <span key={v.group_id}
                                  className="truncate rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                                  {grupos.find((g) => g.id === v.group_id)?.name ?? 'Grupo removido'}
                                </span>
                              ))}
                              {vigentes.length > 2 && (
                                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                                  +{vigentes.length - 2}
                                </span>
                              )}
                            </span>
                          )}
                          {/* A soma é o que interessa: dois grupos podem abrir
                              menos que um, e o número não mente. */}
                          <span className="text-[10.5px] text-muted-foreground">
                            {nFn === 0
                              ? (vigentes.length ? 'Nenhuma funcionalidade' : 'Nenhum grupo')
                              : `${nFn} funcionalidade${nFn === 1 ? '' : 's'}`}
                            {proximo && ` · até ${fmt(proximo)}`}
                          </span>
                        </button>
                        <button
                          type="button"
                          title={tituloDoTirar}
                          aria-label={tituloDoTirar}
                          disabled={soCompra}
                          onClick={() => setRevogando(o)}
                          className={`shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground ${
                            vigentes.length === 0 ? 'invisible' : ''
                          }`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    );
                    return (
                      <Fragment key={o.user_id}>
                        <tr onClick={() => toggle(o.user_id)}
                          className={`cursor-pointer border-b border-border/60 transition-colors hover:bg-primary/[0.03] ${opened ? 'bg-primary/[0.04]' : ''}`}>
                          <td className="px-1 py-3 sm:px-4">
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
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <span className="block truncate font-medium text-foreground">{o.name || ''}</span>
                                  <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                                    bloqueado ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success'
                                  }`}>
                                    {ROTULO_SITUACAO[situacao]}
                                  </span>
                                </span>
                                {/* O e-mail vem para cá quando a coluna dele sai */}
                                <span className="block truncate text-xs text-muted-foreground lg:hidden">{o.email || ''}</span>
                              </div>
                            </div>
                            {/* No celular o grupo de acesso mora aqui, com a largura toda. */}
                            <div className="mt-2 sm:hidden">{acesso}</div>
                          </td>
                          <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">{o.email || ''}</td>
                          <td className="hidden px-4 py-3 sm:table-cell">{acesso}</td>
                          <td className="hidden px-4 py-3 text-center sm:table-cell">
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                              <Users className="h-3 w-3" /> {count}
                            </span>
                          </td>
                          <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground lg:table-cell">{fmt(o.created_at)}</td>
                          <td className="px-1 py-3 sm:px-4">
                            <div className="flex items-center justify-end gap-0.5 sm:gap-1" onClick={(e) => e.stopPropagation()}>
                              <button type="button" onClick={() => openEdit(o)} title="Editar usuário"
                                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button type="button" onClick={() => handleSendRecovery(o)}
                                disabled={recoveryBusy === o.user_id || bloqueado}
                                title={bloqueado ? 'Buffet bloqueado: o link não sai.' : 'Enviar e-mail de recuperação de senha'}
                                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground">
                                <Mail className="h-4 w-4" />
                              </button>
                              {bloqueado ? (
                                <button type="button" disabled={travado || ocupado}
                                  onClick={() => setPedido({ ownerId: o.user_id, nome, acao: 'ativar' })}
                                  title={travado ? MOTIVO_PROTEGIDO_ADMIN : 'Ativar o buffet'}
                                  className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-success/10 hover:text-success disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground">
                                  <LockOpen className="h-4 w-4" />
                                </button>
                              ) : (
                                <button type="button" disabled={travado || ocupado}
                                  onClick={() => setPedido({ ownerId: o.user_id, nome, acao: 'bloquear' })}
                                  title={travado ? MOTIVO_PROTEGIDO_ADMIN : 'Bloquear o buffet'}
                                  className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground">
                                  <Lock className="h-4 w-4" />
                                </button>
                              )}
                              <button type="button" disabled={travado || ocupado}
                                onClick={() => setExcluindo({ ownerId: o.user_id, nome: nomeDoPedido })}
                                title={travado ? MOTIVO_PROTEGIDO_ADMIN : 'Excluir o buffet'}
                                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {opened && (
                          <tr className="bg-muted/20">
                            <td colSpan={colunas} className="px-4 py-4">
                              <TeamManager
                                ownerId={o.user_id}
                                filter={q}
                                buffetBloqueado={situacao !== 'ativo'}
                                onChanged={() => {
                                  qc.invalidateQueries({ queryKey: ['admin-all-members'] });
                                  // Convidar, bloquear e liberar mudam as contas da
                                  // equipe que a lista de situações mostra.
                                  qc.invalidateQueries({ queryKey: CHAVE_BUFFETS_SITUACAO });
                                }}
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

          <BuffetsEmExclusao
            buffets={situacoes}
            busca={search}
            onDesfazer={(b) => setPedido({
              ownerId: b.owner_id, nome: label(b.nome, b.email), acao: 'desfazer_exclusao',
            })}
          />
        </TabsContent>
      </Tabs>

      {/* Criar grupo sem sair da lista: ao salvar, o grupo novo já é
          ACRESCENTADO ao buffet de onde o diálogo foi aberto — acrescentado, e
          não posto no lugar, porque agora os grupos somam. */}
      <GrupoAcessoDialog
        open={grupoDialog}
        onOpenChange={(o) => { setGrupoDialog(o); if (!o) setGrupoNovoPara(null); }}
        grupo={null}
        onSalvo={async (g) => {
          if (g && grupoNovoPara) {
            try {
              await adicionarGrupo(grupoNovoPara, g.id);
              qc.invalidateQueries({ queryKey: ['user-access-groups'] });
              toast.success(`Grupo "${g.name}" criado e acrescentado`);
            } catch (e) {
              toast.error((e as Error).message || 'Grupo criado, mas não foi possível acrescentá-lo');
            }
          } else if (g) setNovoGrupo(g.id);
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
              <label className="mb-1 block text-xs font-medium text-muted-foreground">E-mail (login) *</label>
              <Input type="email" value={novoEmail} onChange={(e) => mudarNovoEmail(e.target.value)}
                onBlur={() => setNovoEmailTocado(true)}
                aria-invalid={novoEmailInvalido}
                className={cn((novoFaltaEmail || novoEmailInvalido) && '!border-destructive')}
                placeholder="email@exemplo.com" maxLength={200} />
              {novoErroServidor ? (
                <RecadoDoEndereco className="mt-1.5" tipo="erro" mensagem={novoErroServidor.mensagem}
                  sugestao={novoErroServidor.sugestao} onUsarSugestao={mudarNovoEmail} />
              ) : novoEmailTocado && novoEmail.trim() && !novoEndereco.ok ? (
                <RecadoDoEndereco className="mt-1.5" tipo="erro" mensagem={novoEndereco.mensagem}
                  sugestao={novoEndereco.sugestao} onUsarSugestao={mudarNovoEmail} />
              ) : novoEndereco.ok && novoEndereco.aviso ? (
                <RecadoDoEndereco className="mt-1.5" tipo="aviso" mensagem={novoEndereco.aviso}
                  sugestao={novoEndereco.sugestao} onUsarSugestao={mudarNovoEmail} />
              ) : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Grupo de acesso *
              </label>
              <GrupoPicker
                grupos={grupos}
                value={novoGrupo}
                onChange={setNovoGrupo}
                onCriarNovo={() => { setGrupoNovoPara(null); setGrupoDialog(true); }}
                className={cn('px-3 py-2 text-sm', novoFaltaGrupo && '!border-destructive')}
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
            <Button
              onClick={handleCriarUsuario}
              disabled={novoBusy || novoIncompleto}
              title={novoIncompleto && !novoBusy ? 'Preencha os campos com borda vermelha' : undefined}
            >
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
                E-mail (login) *
                <InfoDica rotulo="Sobre: e-mail (login)">O e-mail é o login do usuário e será atualizado na conta.</InfoDica>
              </label>
              {/* Mesmo pedido de 16/10/2026: sem e-mail, borda vermelha e Salvar travado. */}
              <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} maxLength={200}
                className={cn(!editEmail.trim() && '!border-destructive')}
                placeholder="email@exemplo.com" onKeyDown={(e) => { if (e.key === 'Enter' && editEmail.trim()) handleEditSave(); }} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>Cancelar</Button>
            <Button onClick={handleEditSave} disabled={editBusy || !editEmail.trim()}
              title={!editEmail.trim() && !editBusy ? 'Preencha os campos com borda vermelha' : undefined}>
              {editBusy ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {acessosDe && (
        <GruposDoUsuarioDialog
          open
          onOpenChange={(o) => !o && setAcessosDe(null)}
          userId={acessosDe.user_id}
          nome={label(acessosDe.name, acessosDe.email)}
          grupos={grupos}
          vinculos={vinculos[acessosDe.user_id] ?? []}
          onCriarNovoGrupo={() => { setGrupoNovoPara(acessosDe.user_id); setGrupoDialog(true); }}
        />
      )}

      <ConfirmDialog
        open={!!revogando}
        onOpenChange={(o) => !o && setRevogando(null)}
        title={revogandoTemCompra ? 'Tirar os acessos manuais?' : 'Tirar todo o acesso?'}
        description={
          !revogando
            ? ''
            : revogandoTemCompra
              ? `${label(revogando.name, revogando.email)} perde os acessos dados à mão. O acesso de compra continua, pelo grupo da oferta.`
              : `${label(revogando.name, revogando.email)} deixa de ter acesso a qualquer tela. Ao entrar, verá o recado de acesso encerrado e não abre o sistema. A conta e os dados continuam; o histórico guarda o que ela tinha.`
        }
        confirmLabel={revogandoTemCompra ? 'Tirar os manuais' : 'Tirar o acesso'}
        destrutiva
        onConfirm={handleRevogarTudo}
      />

      {/* Bloquear, ativar e desfazer a exclusão de um buffet. */}
      <ConfirmDialog
        open={!!pedido}
        onOpenChange={(o) => !o && setPedido(null)}
        title={textoDoPedido?.titulo ?? ''}
        description={textoDoPedido?.descricao ?? ''}
        confirmLabel={textoDoPedido?.botao}
        destrutiva={textoDoPedido?.destrutiva}
        onConfirm={handleMudarSituacao}
      />

      <ExcluirBuffetDialog
        ownerId={excluindo?.ownerId ?? null}
        nome={excluindo?.nome ?? ''}
        onFechar={() => setExcluindo(null)}
        onExcluido={() => setExcluindo(null)}
      />
    </div>
  );
}
