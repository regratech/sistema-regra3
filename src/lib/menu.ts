// A lista de telas do menu lateral e o padrão (ligada ou desligada) de cada uma.
// O admin da Regra 3 liga e desliga as abas em /admin/menu; a tabela
// `menu_aba` guarda só o que ele mexeu, e quem não tem linha segue o padrão
// daqui. Desligar uma aba só tira do menu: o acesso (grupo de acesso) e a
// rota continuam como estavam.
import type { FuncionalidadeKey } from '@/lib/permissoes';
import {
  CalendarDays, ListChecks, Lightbulb, Settings, Contact, Megaphone, PartyPopper, ClipboardList, KanbanSquare, Users, Users2, Truck, Handshake, Wallet, Gauge, Receipt, TrendingUp, ShieldCheck, Mail, Briefcase, CalendarClock, MessagesSquare, ShoppingBasket, Package, CookingPot, Calculator, ShoppingBag, List, Star, ShoppingCart, Soup, Box, BookOpen, Wheat,
  PackagePlus, ToggleRight, LibraryBig, UtensilsCrossed, BarChart3,
} from 'lucide-react';
import { DocumentosComEngrenagem } from '@/components/icones';
import { NOME_DOS_MODELOS } from '@/encomendas/dominio/nome-dos-modelos';

export type Icone = typeof CalendarDays;

// Item de menu. `feature` é a funcionalidade que o grupo de acesso do buffet
// precisa ter liberada (ver src/lib/permissoes.ts); `soAdmin` é para as telas
// da Regra 3, que nenhum grupo libera. O admin do sistema enxerga tudo.
// `ligadaDePadrao: false` é a aba que nasce desligada; `desligavel: false` é a
// que o admin não pode tirar (as de Configurações).
export type ItemDoMenu = { label: string; href: string; icon: Icone; feature?: FuncionalidadeKey; soAdmin?: boolean; exato?: boolean; ligadaDePadrao?: boolean; desligavel?: boolean };
export type GrupoDoMenu = { label: string; icon: Icone; filhos: ItemDoMenu[] };
export type EntradaDoMenu = ItemDoMenu | GrupoDoMenu;

export const ehGrupo = (e: EntradaDoMenu): e is GrupoDoMenu => 'filhos' in e;

// As três telas do ciclo de campanha vivem juntas em "Ações de Vendas": o
// calendário do ano, o que fazer agora, e o catálogo que alimenta os dois.
export const MENU: EntradaDoMenu[] = [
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
      // TEXTO NOVO: os Cardápios (parte 3). Nasce DESLIGADA: o admin liga em /admin/menu. A Precificação continua aqui até a troca
      // (parte 4). Sem `exato`: fica acesa em todo /cardapios/... (o Sidebar compara por prefixo).
      { label: 'Cardápios', href: '/cardapios', icon: UtensilsCrossed, feature: 'produtos', ligadaDePadrao: false },
    ],
  },
  // TEXTO NOVO: o cadastro dos itens do buffet (alimentos, bebidas, suprimentos,
  // acervo, preparos e fichas) é UMA aba solta. As partes são os cartões da
  // Início (/itens), e a setinha de cada tela volta para eles. Sem `exato`: fica
  // acesa em qualquer /itens/..., ficha aberta e Biblioteca incluídas. Nasce
  // desligada: o admin liga em /admin/menu.
  { label: 'Cadastro de itens', href: '/itens', icon: PackagePlus, feature: 'produtos', ligadaDePadrao: false },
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
      { label: NOME_DOS_MODELOS,    href: '/encomendas/modelos',  icon: LibraryBig,   feature: 'encomendas' },
      { label: 'Produtos',          href: '/encomendas/produtos',    icon: Package, feature: 'encomendas' },
      { label: 'Embalagens',        href: '/encomendas/embalagens',  icon: Box,     feature: 'encomendas' },
      { label: 'Receitas',          href: '/encomendas/receitas',    icon: BookOpen,    feature: 'encomendas' },
      { label: 'Insumos',           href: '/encomendas/insumos',     icon: Wheat,       feature: 'encomendas' },
      { label: 'Preparos prontos',  href: '/encomendas/preparos',    icon: CookingPot,  feature: 'encomendas' },
      { label: 'Relatório',         href: '/encomendas/relatorio',   icon: BarChart3,   feature: 'encomendas' },
      // TEXTO NOVO: na origem é só "Configurações", que aqui já é o nome da tela do próprio Regra+.
      { label: 'Configurações da loja', href: '/encomendas/configuracoes', icon: Settings, feature: 'encomendas' },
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

// TEXTO NOVO: as telas do admin em Configurações. Nenhuma é desligável: sem
// elas o admin não teria como religar as outras abas.
const daConfiguracao = (label: string, href: string, icon: Icone): ItemDoMenu =>
  ({ label, href, icon, soAdmin: true, desligavel: false });

export const ITENS_DE_CONFIGURACOES_DO_ADMIN: ItemDoMenu[] = [
  daConfiguracao('Usuários', '/admin/usuarios', Users),
  daConfiguracao('Grupos de acesso', '/admin/grupos', ShieldCheck),
  daConfiguracao('Clientes', '/admin/clientes', Contact),
  daConfiguracao('E-mails', '/admin/emails', Mail),
  daConfiguracao('Encomendas', '/admin/encomendas', ShoppingBag),
  daConfiguracao('Abas do menu', '/admin/menu', ToggleRight),
];

// TEXTO NOVO: uma linha de `menu_aba`: o que o admin escolheu para a aba.
// A tabela é chaveada pelo `href`: renomear uma rota deixa a linha antiga órfã
// (a aba volta ao padrão do código). Por isso os hrefs têm de ser únicos.
export interface EstadoDaAba { href: string; ligada: boolean; atualizado_em: string }

// TEXTO NOVO: a aba aparece no menu? Não desligável: sempre. Com linha na
// tabela: vale a linha. Sem linha: o padrão do código (ligada, se não disser).
export function abaLigada(item: ItemDoMenu, estados: ReadonlyMap<string, EstadoDaAba>): boolean {
  if (item.desligavel === false) return true;
  const linha = estados.get(item.href);
  if (linha) return linha.ligada;
  return item.ligadaDePadrao ?? true;
}
