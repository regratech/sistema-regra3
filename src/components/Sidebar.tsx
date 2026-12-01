import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useBuffetName } from '@/hooks/use-buffet-name';
import { useMeuPerfil } from '@/hooks/use-meu-perfil';
import { useAcesso } from '@/hooks/use-acesso';
import type { FuncionalidadeKey } from '@/lib/permissoes';
import { cn } from '@/lib/utils';
import { useNomeDoTitulo } from '@/lib/nome-no-titulo';
import { getPageTitle } from '@/lib/page-title';
import logoRegra3 from '@/assets/logo-regra3.png';
import logoRSelo from '@/assets/logo-r-selo.png';
import { DocumentosComEngrenagem } from '@/components/icones';
import AtalhoAgenda from '@/components/AtalhoAgenda';
import { pedirParaSair } from '@/cardapios/lib/guarda-de-saida';
import { CalendarDays, ListChecks, Lightbulb, LogOut, Menu, X, Settings, Contact, Megaphone, ChevronDown, ClipboardList, PartyPopper, KanbanSquare, Users, Users2, Truck, Handshake, Wallet, Gauge, Receipt, TrendingUp, ShieldCheck, Mail, Briefcase, CalendarClock, MessagesSquare, ShoppingBasket, Package, CookingPot, Calculator, ShoppingBag, List, Star, ShoppingCart, Soup, Box } from 'lucide-react';

type Icone = typeof CalendarDays;

// Item de menu. `feature` é a funcionalidade que o grupo de acesso do buffet
// precisa ter liberada (ver src/lib/permissoes.ts); `soAdmin` é para as telas
// da Regra 3, que nenhum grupo libera. O admin do sistema enxerga tudo.
type Item = { label: string; href: string; icon: Icone; feature?: FuncionalidadeKey; soAdmin?: boolean; exato?: boolean };
type Grupo = { label: string; icon: Icone; filhos: Item[] };
type Entrada = Item | Grupo;

const ehGrupo = (e: Entrada): e is Grupo => 'filhos' in e;

// As três telas do ciclo de campanha vivem juntas em "Ações de Vendas": o
// calendário do ano, o que fazer agora, e o catálogo que alimenta os dois.
const NAV: Entrada[] = [
  {
    label: 'Ações de vendas',
    icon: Megaphone,
    filhos: [
      { label: 'Calendário', href: '/eventos', icon: CalendarDays, feature: 'eventos' },
      { label: 'Próximas ações', href: '/proximas-acoes', icon: ListChecks, feature: 'proximas_acoes' },
      { label: 'Editar ações de vendas', href: '/gerenciar-eventos', icon: DocumentosComEngrenagem, soAdmin: true },
    ],
  },
  // O ciclo do evento FECHADO: cadastrar a operação, executar o checklist, e
  // (para o admin) padronizar as ações de cada tipo.
  {
    label: 'Gerenciar eventos',
    icon: PartyPopper,
    filhos: [
      { label: 'Operações', href: '/operacoes', icon: ClipboardList, feature: 'operacoes' },
      { label: 'Próximas ações', href: '/operacoes-acoes', icon: ListChecks, feature: 'operacoes_acoes' },
      { label: 'Editar ações de eventos', href: '/editar-acoes-eventos', icon: DocumentosComEngrenagem, soAdmin: true },
    ],
  },
  // O antigo "CRM" virou dois grupos (27/09/2026). Comercial é o processo de
  // venda: começa com o Funil e recebe Agenda, Conversas, Cardápios e
  // orçamentos e Números conforme ficam prontos. Cadastros é quem aparece no
  // sistema inteiro (venda, operação e financeiro usam). Os dois seguem pela
  // funcionalidade `crm` dos grupos de acesso, que também libera os dados no
  // banco. A exceção é Conversas (30/09/2026): o WhatsApp do buffet tem a
  // funcionalidade própria `conversas`, porque é conversa de cliente e nem todo
  // buffet com o funil vai ligar. Produtos e preços é um grupo próprio (mais
  // abaixo): quem mexe nele é a cozinha e as compras, não só o vendedor.
  {
    label: 'Comercial',
    icon: Briefcase,
    filhos: [
      { label: 'Funil',        href: '/comercial/funil',        icon: KanbanSquare, feature: 'crm' },
      { label: 'Agenda',       href: '/comercial/agenda',       icon: CalendarClock, feature: 'crm' },
      { label: 'Conversas',    href: '/comercial/conversas',    icon: MessagesSquare, feature: 'conversas' },
    ],
  },
  {
    label: 'Cadastros',
    icon: Contact,
    filhos: [
      { label: 'Clientes',     href: '/cadastros/clientes',     icon: Users,        feature: 'crm' },
      { label: 'Fornecedores', href: '/cadastros/fornecedores', icon: Truck,        feature: 'crm' },
      { label: 'Parceiros',    href: '/cadastros/parceiros',    icon: Handshake,    feature: 'crm' },
      // A equipe DE EVENTO (garçom, bartender): quase nunca tem login, então
      // não é a mesma lista de 'Minha equipe', que é quem acessa o sistema.
      { label: 'Equipe',       href: '/cadastros/equipe',       icon: Users2,       feature: 'crm' },
    ],
  },
  // O que o buffet COMPRA, o que ele PRODUZ e quanto custa (13/10/2026).
  // Produtos são as mercadorias (arroz, feijão, filé), com o preço por região;
  // Receitas são os itens prontos do cardápio, feitos deles. A Precificação
  // entra aqui quando ficar pronta. Funcionalidade própria (`produtos`): a
  // cozinha e as compras usam sem precisar do funil nem do financeiro.
  {
    label: 'Produtos e preços',
    icon: ShoppingBasket,
    filhos: [
      { label: 'Produtos', href: '/produtos/lista', icon: Package, feature: 'produtos' },
      { label: 'Receitas', href: '/produtos/receitas', icon: CookingPot, feature: 'produtos' },
      { label: 'Precificação', href: '/produtos/precificacao', icon: Calculator, feature: 'produtos' },
    ],
  },
  // A loja online do buffet, dentro do Regra+. "Início" é só a própria /encomendas
  // (`exato`): sem isso ficaria marcado em todas as telas da aba.
  {
    label: 'Encomendas',
    icon: ShoppingBag,
    filhos: [
      { label: 'Início',     href: '/encomendas',            icon: ShoppingBag, feature: 'encomendas', exato: true },
      { label: 'Pedidos',    href: '/encomendas/pedidos',    icon: List,        feature: 'encomendas' },
      { label: 'Entregas',   href: '/encomendas/entregas',   icon: Truck,       feature: 'encomendas' },
      { label: 'Avaliações', href: '/encomendas/avaliacoes', icon: Star,        feature: 'encomendas' },
      { label: 'Ordem de produção', href: '/encomendas/producao', icon: ListChecks,   feature: 'encomendas' },
      { label: 'Lista de compras',  href: '/encomendas/compras',  icon: ShoppingCart, feature: 'encomendas' },
      { label: 'Cozinha',           href: '/encomendas/cozinha',  icon: Soup,         feature: 'encomendas' },
      { label: 'Produtos',          href: '/encomendas/produtos',    icon: Package, feature: 'encomendas' },
      { label: 'Embalagens',        href: '/encomendas/embalagens',  icon: Box,     feature: 'encomendas' },
    ],
  },
  // O ciclo do DINHEIRO. A ordem é a da pergunta do dono: primeiro o painel
  // ("como estou?"), depois as duas telas que o alimentam.
  {
    label: 'Financeiro',
    icon: Wallet,
    filhos: [
      { label: 'Painel',       href: '/financeiro/painel',      icon: Gauge,      feature: 'financeiro' },
      { label: 'Custos fixos', href: '/financeiro/custos',      icon: Receipt,    feature: 'financeiro' },
      { label: 'Faturamento',  href: '/financeiro/faturamento', icon: TrendingUp, feature: 'financeiro' },
    ],
  },
  { label: 'Soluções Regra 3', href: '/nossas-solucoes', icon: Lightbulb, feature: 'solucoes' },
];

// O item "Configurações" depende do papel:
// - admin: painel de administração (/admin) — o admin não tem equipe própria;
// - usuário comum: a própria equipe (/configuracoes), se o grupo liberar.

const SIDEBAR = 'bg-[hsl(var(--sidebar-background))] border-[hsl(var(--sidebar-border))]';

// Bloco da conta no rodapé: só vira link para "Meus Dados" quando o grupo de
// acesso libera essa tela; caso contrário fica sendo apenas a identificação.
function ContaBlock({
  ativo, className, onClick, children,
}: {
  ativo: boolean;
  className: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  if (!ativo) return <div className={className}>{children}</div>;
  return (
    <Link to="/meus-dados" title="Meus dados" className={className} onClick={onClick}>
      {children}
    </Link>
  );
}

export default function Sidebar() {
  const { signOut } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { isMember } = useMembership();
  const { pode } = useAcesso();
  const buffetName = useBuffetName();
  const roleLabel = isAdmin ? 'Administrador' : (buffetName || 'Buffet');
  const podeMeusDados = pode('meus_dados');
  const location = useLocation();
  const tituloTela = getPageTitle(location.pathname, useNomeDoTitulo());
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);

  // Nome e foto de calendario.profiles e não do metadata da sessão: quem foi
  // editado por outra pessoa via o nome antigo até o token renovar (29/09/2026).
  const meuPerfil = useMeuPerfil();
  // Carregando sem reserva no login: fica em branco, em vez de piscar
  // "Usuário" antes do nome.
  const displayName = meuPerfil.nome || (meuPerfil.carregando ? '' : 'Usuário');
  const initial = displayName.charAt(0).toUpperCase();
  const avatarUrl = meuPerfil.avatarUrl;

  const handleLogout = async () => {
    // Um cardápio novo aberto pergunta antes, como o link (Cardápios, parte 3, Task 4). Fora dele não há guarda e segue na hora.
    if (!(await pedirParaSair())) return;
    await signOut();
    navigate('/login', { replace: true });
  };

  const isActive = (href: string, exato = false) =>
    location.pathname === href || (!exato && location.pathname.startsWith(href + '/'));
  const filhoAtivo = (f: Item) => isActive(f.href, f.exato);

  const podeVerItem = (i: Item) => (i.soAdmin ? isAdmin : !i.feature || pode(i.feature));

  // Membros não têm aba de Configurações (a gestão de equipe é do dono/admin).
  // Grupo sem nenhum filho visível some junto com os filhos.
  const navItems: Entrada[] = [
    ...NAV.map((e) => (ehGrupo(e) ? { ...e, filhos: e.filhos.filter(podeVerItem) } : e))
      .filter((e) => (ehGrupo(e) ? e.filhos.length > 0 : podeVerItem(e))),
    // O grupo "Plataformas" (produtos, clientes, vendas, eventos e pendências
    // das plataformas de venda) saiu do menu por decisão do dono de 16/09/2026:
    // o acesso de quem compra passa a depender só do grupo e do vencimento da
    // oferta, que ficam em Configurações, Grupos de acesso. O endereço antigo
    // /admin/guru/* leva para Configurações, Clientes (ver App.tsx).
    ...(isMember || (!isAdmin && !pode('equipe'))
      ? []
      : [isAdmin
          // As telas do admin eram abas dentro de /admin. Viraram submenu pelo
          // mesmo motivo das do CRM: aba é navegação escondida, e quem estava
          // em Usuários não via que existia a tela de Clientes.
          ? {
              label: 'Configurações',
              icon: Settings,
              filhos: [
                { label: 'Usuários', href: '/admin/usuarios', icon: Users, soAdmin: true },
                { label: 'Grupos de acesso', href: '/admin/grupos', icon: ShieldCheck, soAdmin: true },
                { label: 'Clientes', href: '/admin/clientes', icon: Contact, soAdmin: true },
                { label: 'E-mails', href: '/admin/emails', icon: Mail, soAdmin: true },
                { label: 'Encomendas', href: '/admin/encomendas', icon: ShoppingBag, soAdmin: true },
              ],
            }
          : { label: 'Configurações', href: '/configuracoes', icon: Settings }]),
  ];

  // Um grupo nasce aberto quando a tela atual é de um filho dele; o clique
  // manda por cima disso (e vale até a próxima navegação para fora).
  const [gruposManuais, setGruposManuais] = React.useState<Record<string, boolean>>({});
  const grupoAberto = (g: Grupo) => gruposManuais[g.label] ?? g.filhos.some(filhoAtivo);
  // Ao ABRIR um grupo, a lista rola até ele: o último grupo do menu
  // (Configurações) abria abaixo da borda e parecia que nada tinha acontecido.
  const alternarGrupo = (g: Grupo, bloco?: HTMLElement | null) => {
    const abrindo = !grupoAberto(g);
    setGruposManuais((m) => ({ ...m, [g.label]: abrindo }));
    if (abrindo && bloco) {
      requestAnimationFrame(() => bloco.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
    }
  };

  // A lista do menu rola sozinha entre a marca e a conta, que ficam paradas.
  // Sem isto, com vários grupos abertos os itens passavam por baixo da conta e
  // não havia como chegar neles (pedido do dono em 16/09/2026).
  const listaQueRola = 'min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain scroll-menu';

  // Estilo comum dos itens do rail: ícone centralizado quando colapsado, texto
  // aparecendo quando o rail expande no hover.
  const railItem = (ativo: boolean) =>
    cn(
      // rounded-[5px]: o mesmo canto do menu do celular. O `rounded-md` do
      // sistema (≈9px) arredondava demais um item de menu alto e estreito.
      'flex h-9 w-full items-center justify-center rounded-[5px] px-0 transition-all group-hover:justify-start group-hover:px-3',
      ativo
        ? 'bg-primary/15 text-primary'
        : 'text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-accent-foreground))]'
    );
  const railLabel =
    'ml-0 w-0 overflow-hidden whitespace-nowrap text-[13.5px] font-medium opacity-0 transition-all duration-150 group-hover:ml-3 group-hover:w-auto group-hover:opacity-100';

  // ── RAIL (desktop): colapsado centralizado, expande no hover ──
  const railNav = (
    <nav className="flex flex-col gap-0.5 px-1.5">
      {navItems.map((entrada) => {
        if (!ehGrupo(entrada)) {
          const Icon = entrada.icon;
          return (
            <Link key={entrada.href} to={entrada.href} title={entrada.label} className={railItem(isActive(entrada.href))}>
              <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
              <span className={railLabel}>{entrada.label}</span>
            </Link>
          );
        }

        const Icon = entrada.icon;
        const aberto = grupoAberto(entrada);
        // Colapsado o grupo se comporta como um item só: o ícone acende quando
        // qualquer filho está aberto, já que os nomes não cabem.
        const algumFilhoAtivo = entrada.filhos.some(filhoAtivo);
        return (
          <div key={entrada.label}>
            <button
              type="button"
              onClick={(e) => alternarGrupo(entrada, e.currentTarget.parentElement)}
              title={entrada.label}
              className={railItem(algumFilhoAtivo)}
            >
              <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
              <span className={railLabel}>{entrada.label}</span>
              <ChevronDown
                className={cn(
                  'ml-auto hidden h-4 w-4 shrink-0 transition-transform group-hover:block',
                  aberto && 'rotate-180'
                )}
              />
            </button>

            {/* Só faz sentido com o rail aberto: colapsado sobrariam ícones
                soltos sem o nome da tela. */}
            {aberto && (
              <div className="hidden flex-col gap-0.5 group-hover:flex">
                {entrada.filhos.map((f) => {
                  const FilhoIcon = f.icon;
                  const ativo = filhoAtivo(f);
                  return (
                    <Link
                      key={f.href}
                      to={f.href}
                      className={cn(
                        'flex h-8 items-center gap-2.5 rounded-[5px] pl-8 pr-3 text-[13px] font-medium transition-colors',
                        ativo
                          ? 'bg-primary/15 text-primary'
                          : 'text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-accent-foreground))]'
                      )}
                    >
                      <FilhoIcon className="h-4 w-4 shrink-0" strokeWidth={2} />
                      <span className="truncate">{f.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  // ── DRAWER (mobile): tudo visível ──
  const drawerItem = (ativo: boolean, extra = '') =>
    cn(
      'flex h-9 items-center gap-2.5 rounded-[5px] px-2.5 text-[13px] font-medium',
      ativo
        ? 'bg-primary/15 text-primary'
        : 'text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-accent-foreground))]',
      extra
    );

  const drawerNav = (
    <nav className="flex flex-col gap-0.5 px-2">
      {navItems.map((entrada) => {
        if (!ehGrupo(entrada)) {
          const Icon = entrada.icon;
          return (
            <Link key={entrada.href} to={entrada.href} onClick={() => setOpen(false)} className={drawerItem(isActive(entrada.href))}>
              <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
              {entrada.label}
            </Link>
          );
        }

        const Icon = entrada.icon;
        const aberto = grupoAberto(entrada);
        return (
          <div key={entrada.label}>
            <button
              type="button"
              onClick={(e) => alternarGrupo(entrada, e.currentTarget.parentElement)}
              className={drawerItem(entrada.filhos.some(filhoAtivo), 'w-full')}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
              {entrada.label}
              <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 transition-transform', aberto && 'rotate-180')} />
            </button>
            {aberto && entrada.filhos.map((f) => {
              const FilhoIcon = f.icon;
              return (
                <Link
                  key={f.href}
                  to={f.href}
                  onClick={() => setOpen(false)}
                  className={drawerItem(filhoAtivo(f), 'pl-7')}
                >
                  <FilhoIcon className="h-4 w-4 shrink-0" strokeWidth={2} />
                  <span className="truncate">{f.label}</span>
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  const avatar = avatarUrl ? (
    <img src={avatarUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover ring-2 ring-primary/50" />
  ) : (
    <div
      className={cn(
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold',
        isAdmin ? 'bg-primary/20 text-primary ring-2 ring-primary/50' : 'bg-[hsl(var(--sidebar-accent))] text-[hsl(var(--sidebar-accent-foreground))]'
      )}
    >
      {initial}
    </div>
  );

  return (
    <>
      {/* Barra superior (mobile) — fixa, para a marca e o menu continuarem à
          mão ao rolar qualquer tela. Mesma altura do TopBar do desktop (h-14),
          e é por isso que o <main> reserva `pt-14` em todos os tamanhos. */}
      <div className={cn('fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-3 border-b px-4 lg:hidden print:hidden', SIDEBAR)}>
        {/* Marca à esquerda e título da tela encostado no menu, à direita: no
            mobile o cabeçalho é o único lugar onde o título aparece (as telas
            não repetem um <h1> no corpo). */}
        <img src={logoRegra3} alt="Regra 3" className="logo-dark h-8 w-auto shrink-0" />
        {tituloTela && (
          <h1 className="ml-auto min-w-0 truncate text-xl font-bold text-[hsl(var(--sidebar-foreground))]">
            {tituloTela}
          </h1>
        )}
        {/* O atalho da Agenda, como no cabeçalho do computador. */}
        <AtalhoAgenda className="h-9 w-9 text-[hsl(var(--sidebar-foreground))] hover:text-white aria-[current=page]:text-white" />
        <button type="button" onClick={() => setOpen(true)} aria-label="Abrir menu" className="rounded-md p-2 text-[hsl(var(--sidebar-foreground))] hover:text-white">
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Rail (desktop) — 46px colapsado, expande no hover; logo/ícones centralizados */}
      <aside className={cn('group fixed inset-y-0 left-0 z-40 hidden w-[48px] flex-col overflow-hidden border-r transition-[width] duration-200 ease-out hover:w-[248px] hover:shadow-2xl lg:flex print:hidden', SIDEBAR)}>
        {/* Marca centralizada: selo "3" (colapsado) / logo (expandido) */}
        <div className="relative flex h-[60px] shrink-0 items-center justify-center pt-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary transition-opacity duration-150 group-hover:opacity-0">
            <img src={logoRSelo} alt="Regra 3" className="h-5 w-5 object-contain" />
          </div>
          <img
            src={logoRegra3}
            alt="Regra 3 · Soluções para buffet"
            className="logo-dark absolute left-1/2 h-9 w-auto max-w-[168px] -translate-x-1/2 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          />
        </div>

        <div className={cn(listaQueRola, 'pb-2 pt-1')}>{railNav}</div>

        {/* Conta do usuário no rodapé do menu (clique no nome → Meus Dados) */}
        <div className="shrink-0 border-t border-[hsl(var(--sidebar-border))] p-2">
          <div className="flex h-9 items-center justify-center px-0 group-hover:justify-start group-hover:px-1">
            <ContaBlock ativo={podeMeusDados} className="flex min-w-0 items-center group-hover:flex-1">
              {avatar}
              <div className="ml-0 w-0 min-w-0 overflow-hidden opacity-0 transition-all duration-150 group-hover:ml-2.5 group-hover:w-auto group-hover:opacity-100">
                <p className="truncate text-[12.5px] font-semibold text-[hsl(var(--sidebar-accent-foreground))]">{displayName}</p>
                <p className={cn('truncate text-[10.5px]', isAdmin ? 'text-primary' : 'text-[hsl(var(--sidebar-foreground))]')}>{roleLabel}</p>
              </div>
            </ContaBlock>
            <button type="button" onClick={handleLogout} title="Sair" className="ml-0 hidden shrink-0 rounded-md p-1.5 text-[hsl(var(--sidebar-foreground))] hover:bg-destructive/20 hover:text-destructive group-hover:ml-1 group-hover:inline-flex">
              <LogOut className="h-[17px] w-[17px]" />
            </button>
          </div>
        </div>
      </aside>

      {/* Drawer (mobile) */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className={cn('absolute inset-y-0 left-0 flex w-[268px] flex-col border-r animate-in slide-in-from-left duration-200', SIDEBAR)}>
            {/* Logo CENTRALIZADA na faixa: o X sai do fluxo (absolute) para
                não empurrar a marca para a esquerda. */}
            <div className="relative flex h-14 shrink-0 items-center justify-center px-3">
              <img src={logoRegra3} alt="Regra 3" className="logo-dark h-8 w-auto" />
              <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="absolute right-2 rounded-md p-1.5 text-[hsl(var(--sidebar-foreground))] hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className={cn(listaQueRola, 'pb-2 pt-1')}>{drawerNav}</div>
            <div className="shrink-0 border-t border-[hsl(var(--sidebar-border))] p-2">
              <div className="flex items-center gap-2.5 px-1.5 py-1">
                <ContaBlock ativo={podeMeusDados} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-2.5">
                  {avatar}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-[hsl(var(--sidebar-accent-foreground))]">{displayName}</p>
                    <p className={cn('truncate text-[11px]', isAdmin ? 'text-primary' : 'text-[hsl(var(--sidebar-foreground))]')}>{roleLabel}</p>
                  </div>
                </ContaBlock>
                <button type="button" onClick={handleLogout} title="Sair" className="shrink-0 rounded-md p-1.5 text-[hsl(var(--sidebar-foreground))] hover:bg-destructive/20 hover:text-destructive">
                  <LogOut className="h-[18px] w-[18px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
