import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { useAcesso, useStatusDaSessao, useVigiaDoAcesso } from "@/hooks/use-acesso";
import { useAcoesAoVivo } from "@/hooks/use-acoes-ao-vivo";
import { useEsquecerAsEncomendasAoSair } from "@/encomendas/dados/dono-do-cache";
import type { FuncionalidadeKey } from "@/lib/permissoes";
import { enderecoNovoDoCrm } from "@/lib/rotas-comercial";
import { cn } from "@/lib/utils";
import { lazy, Suspense } from "react";
import Sidebar from "./components/Sidebar";
import { ROTA_DE_IMPRESSAO } from "./lib/rota-de-impressao";
import TopBar from "./components/TopBar";
import AvisoDeVencimento from "./components/AvisoDeVencimento";
import { HeaderActionsProvider } from "./contexts/HeaderActionsContext";

// Cada tela vira um chunk separado (carregado sob demanda) -> load inicial menor.
const EventosPage = lazy(() => import("./pages/EventosPage"));
const EventoFormPage = lazy(() => import("./pages/EventoFormPage"));
const EventoDetalhePage = lazy(() => import("./pages/EventoDetalhePage"));
const ProximasAcoesPage = lazy(() => import("./pages/ProximasAcoesPage"));
const LayoutDosCardapios = lazy(() => import("./cardapios/telas/LayoutDosCardapios"));
const MeusCardapiosPage = lazy(() => import("./pages/cardapios/MeusCardapiosPage"));
const CardapioPage = lazy(() => import("./pages/cardapios/CardapioPage"));
const BancoDeItensPage = lazy(() => import("./pages/cardapios/BancoDeItensPage"));
const MeuBuffetPage = lazy(() => import("./pages/cardapios/MeuBuffetPage"));
const PropostaDoClientePage = lazy(() => import("./pages/cardapios/PropostaPage"));
const ImpressaoDoCardapioPage = lazy(() => import("./pages/cardapios/ImpressaoDoCardapioPage"));
const ResumoDaPropostaPage = lazy(() => import("./pages/cardapios/ResumoDaPropostaPage"));
const LayoutDasEncomendas = lazy(() => import("./encomendas/telas/LayoutDasEncomendas"));
const EncomendasPage = lazy(() => import("./pages/encomendas/EncomendasPage"));
const PedidosPage = lazy(() => import("./pages/encomendas/PedidosPage"));
const PedidoPage = lazy(() => import("./pages/encomendas/PedidoPage"));
const ComandaPage = lazy(() => import("./pages/encomendas/ComandaPage"));
const EntregasPage = lazy(() => import("./pages/encomendas/EntregasPage"));
const AvaliacoesPage = lazy(() => import("./pages/encomendas/AvaliacoesPage"));
const ProducaoPage = lazy(() => import("./pages/encomendas/ProducaoPage"));
const ComprasPage = lazy(() => import("./pages/encomendas/ComprasPage"));
const CozinhaPage = lazy(() => import("./pages/encomendas/CozinhaPage"));
const ModelosFestaSalvaPage = lazy(() => import("./pages/encomendas/ModelosPage"));
const CaixaDeEntradaPage = lazy(() => import("./pages/encomendas/CaixaDeEntradaPage"));
const ProdutosDaLojaPage = lazy(() => import("./pages/encomendas/ProdutosPage"));
const ProdutoDaLojaPage = lazy(() => import("./pages/encomendas/ProdutoPage"));
const EmbalagensDaLojaPage = lazy(() => import("./pages/encomendas/EmbalagensPage"));
const ReceitasDaLojaPage = lazy(() => import("./pages/encomendas/ReceitasPage"));
const ReceitaDaLojaPage = lazy(() => import("./pages/encomendas/ReceitaPage"));
const FormularioDaReceitaPage = lazy(() => import("./pages/encomendas/FormularioDaReceitaPage"));
const InsumosDaLojaPage = lazy(() => import("./pages/encomendas/InsumosPage"));
const PreparosDaLojaPage = lazy(() => import("./pages/encomendas/PreparosPage"));
const RelatorioDaLojaPage = lazy(() => import("./pages/encomendas/RelatorioPage"));
const ConfiguracoesDaLojaPage = lazy(() => import("./pages/encomendas/ConfiguracoesDaLojaPage"));
const AcessosDaEquipePage = lazy(() => import("./pages/encomendas/AcessosDaEquipePage"));
const NossasSolucoesPage = lazy(() => import("./pages/NossasSolucoesPage"));
const MeusDadosPage = lazy(() => import("./pages/MeusDadosPage"));
const ConfiguracoesPage = lazy(() => import("./pages/ConfiguracoesPage"));
const AdminPage = lazy(() => import("./pages/AdminPage"));
const GerenciarEventosPage = lazy(() => import("./pages/GerenciarEventosPage"));
const OperacoesPage = lazy(() => import("./pages/OperacoesPage"));
const OperacaoDetalhePage = lazy(() => import("./pages/OperacaoDetalhePage"));
const ProximasAcoesOperacoesPage = lazy(() => import("./pages/ProximasAcoesOperacoesPage"));
const EditarAcoesEventosPage = lazy(() => import("./pages/EditarAcoesEventosPage"));
const PainelFinanceiroPage = lazy(() => import("./pages/financeiro/PainelPage"));
const CustosFixosPage = lazy(() => import("./pages/financeiro/CustosFixosPage"));
const FaturamentoPage = lazy(() => import("./pages/financeiro/FaturamentoPage"));
const CrmLayout = lazy(() => import("./pages/crm/CrmLayout"));
const FunilPage = lazy(() => import("./pages/crm/FunilPage"));
const AgendaPage = lazy(() => import("./pages/crm/AgendaPage"));
const ConversasPage = lazy(() => import("./pages/comercial/ConversasPage"));
const ClientesPage = lazy(() => import("./pages/crm/ClientesPage"));
const ClienteDetalhePage = lazy(() => import("./pages/crm/ClienteDetalhePage"));
const FornecedoresPage = lazy(() => import("./pages/crm/FornecedoresPage"));
const EquipePage = lazy(() => import("./pages/crm/EquipePage"));
const ProdutosPage = lazy(() => import("./pages/produtos/ProdutosPage"));
const InicioDosItensPage = lazy(() => import("./pages/itens/InicioDosItensPage"));
const ItensCompradosPage = lazy(() => import("./pages/itens/ItensCompradosPage"));
const FichasPage = lazy(() => import("./pages/itens/FichasPage"));
const FichaPage = lazy(() => import("./pages/itens/FichaPage"));
const AcervoPage = lazy(() => import("./pages/itens/AcervoPage"));
const BibliotecaPage = lazy(() => import("./pages/itens/BibliotecaPage"));
const ReceitasPage = lazy(() => import("./pages/produtos/ReceitasPage"));
const PrecificacaoPage = lazy(() => import("./pages/produtos/PrecificacaoPage"));
const OrcamentoPage = lazy(() => import("./pages/produtos/OrcamentoPage"));
const PropostaPage = lazy(() => import("./pages/produtos/PropostaPage"));
const PropostaImpressaoPage = lazy(() => import("./pages/produtos/PropostaImpressaoPage"));
const ComEscopoDoAdmin = lazy(() => import("./hooks/use-precificacao-escopo").then((m) => ({ default: m.ComEscopoDoAdmin })));
const RedefinirSenhaPage = lazy(() => import("./pages/RedefinirSenhaPage"));
const SemAcessoPage = lazy(() => import("./pages/SemAcessoPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

// `naColuna`: dentro do app o spinner gira no meio da coluna do conteúdo, que
// fica encostada na esquerda, e não no meio da janela. Nas telas de login e de
// senha não há coluna: o formulário é centralizado e o spinner também.
function PageSpinner({ naColuna }: { naColuna: boolean }) {
  return (
    <div className={cn('flex min-h-[60vh] items-center justify-center', naColuna && 'max-w-7xl')}>
      <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

// Cache global: dados não são rebuscados a cada navegação (navegação instantânea).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,            // 1 min sem refetch
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function FullSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

// `feature` = funcionalidade exigida pelo grupo de acesso do buffet. Sem ela, o
// usuário é mandado para a primeira tela que pode abrir (ou para /sem-acesso).
function ProtectedRoute({
  children,
  feature,
}: {
  children: React.ReactNode;
  feature?: FuncionalidadeKey;
}) {
  const { user, loading } = useAuth();
  const acesso = useAcesso();
  if (loading || (!!user && !!feature && acesso.loading)) return <FullSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  // Conta convidada que ainda não escolheu a senha: a sessão do link é válida,
  // mas o sistema fica fechado até a senha existir.
  if (precisaDefinirSenha(user)) return <Navigate to="/redefinir-senha" replace />;
  if (feature && !acesso.pode(feature)) return <Navigate to={acesso.rotaInicial} replace />;
  return <>{children}</>;
}

// Com sessão, o login manda para a tela inicial. A exceção é a conta comum sem
// nenhuma tela cujo prazo venceu: mandá-la para /sem-acesso a prendia fora do
// login, e ela nunca lia o recado com a data. Ela fica aqui enquanto a vigia
// (useVigiaDoAcesso) encerra a sessão, e o recado aparece nesta mesma tela.
function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const acesso = useAcesso();
  const status = useStatusDaSessao(acesso);
  if (loading) return <FullSpinner />;
  if (!user) return <>{children}</>;
  // Conta sem senha vai sempre para a tela de senha, vencida ou não. Sem isto a
  // vencida ficava no login com a sessão aberta: a vigia não encerra a sessão
  // dessa conta (ver AppRoutes) e ela não tem senha para entrar.
  if (precisaDefinirSenha(user)) return <Navigate to="/redefinir-senha" replace />;
  if (acesso.loading) return <FullSpinner />;
  if (acesso.semTela) {
    if (status.isPending) return <FullSpinner />;
    // Bloqueada (07/10/2026) também: a vigia encerra e o recado aparece aqui.
    if (status.data?.motivo === 'vencido' || status.data?.motivo === 'bloqueado') return <>{children}</>;
  }
  return <Navigate to={acesso.rotaInicial} replace />;
}

// Raiz do site: cada grupo tem uma tela inicial diferente — quem não vê
// campanhas não pode cair em /eventos.
function Inicio() {
  const { user, loading } = useAuth();
  const acesso = useAcesso();
  if (loading || (!!user && acesso.loading)) return <FullSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (precisaDefinirSenha(user)) return <Navigate to="/redefinir-senha" replace />;
  return <Navigate to={acesso.rotaInicial} replace />;
}

// Telas de autenticação: mesmo com sessão ativa, o app não aparece em volta.
// O link do convite e o da recuperação criam uma sessão de verdade (é o que
// permite trocar a senha), e sem isto a pessoa veria o menu do sistema atrás do
// formulário — parecendo que já entrou antes de definir a senha.
const ROTAS_DE_AUTH = ['/login', '/redefinir-senha'];

// Marca gravada no convite (Edge Function `criar-usuario`) e apagada quando a
// pessoa salva a senha. Enquanto estiver lá, a conta não abre nenhuma tela do
// sistema — mesmo com a sessão que o link do e-mail cria.
function EnderecoAntigoDoCrm() {
  const { pathname, search } = useLocation();
  return <Navigate to={`${enderecoNovoDoCrm(pathname)}${search}`} replace />;
}

function precisaDefinirSenha(user: { user_metadata?: Record<string, unknown> } | null): boolean {
  return user?.user_metadata?.precisa_definir_senha === true;
}

// Exportado para os testes montarem as rotas com o roteador e o cache deles.
export function AppRoutes() {
  const { user } = useAuth();
  const location = useLocation();
  const telaDeAuth = ROTAS_DE_AUTH.some((p) => location.pathname.startsWith(p));
  const comApp = !!user && !telaDeAuth && !ROTA_DE_IMPRESSAO.test(location.pathname);

  // Prazo vencido com a página aberta encerra a sessão (decisão do dono de
  // 16/09/2026). Ficam de fora a tela de senha e a conta que ainda não criou a
  // senha: é a sessão do link que permite salvar a senha. Salvar já encerra a
  // sessão por conta própria. Só a rota não bastava: numa passagem por outra
  // rota (voltar no navegador, endereço digitado) a vigia agia antes de o
  // ProtectedRoute devolver a conta para cá. O convidado perdia a tela de criar
  // a senha. Depois de criar a senha, o login barra quem venceu.
  useVigiaDoAcesso(!location.pathname.startsWith('/redefinir-senha') && !precisaDefinirSenha(user));

  // Um ouvinte de ações para o app inteiro: mudou numa aba, aparece na outra
  // (e no navegador do colega) sem ninguém recarregar a página.
  useAcoesAoVivo(!!user);

  // Quem sai não deixa os dados da loja das Encomendas na memória da aba.
  useEsquecerAsEncomendasAoSair();

  return (
    <HeaderActionsProvider>
      {comApp && <Sidebar />}
      {comApp && <TopBar />}
      {/* `pt-14` em todos os tamanhos: no desktop reserva o TopBar, no celular
          a barra da marca/menu — as duas são fixas e têm a mesma altura. */}
      <main className={comApp ? "min-h-screen pt-14 lg:pl-[48px] lg:pt-11 print:pl-0 print:pt-0" : ""}>
        {comApp && <AvisoDeVencimento />}
        <Suspense fallback={<PageSpinner naColuna={comApp} />}>
        <Routes>
          <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
          <Route path="/redefinir-senha" element={<RedefinirSenhaPage />} />
          <Route path="/criar-conta" element={<Navigate to="/login" replace />} />
          <Route path="/" element={<Inicio />} />
          <Route path="/sem-acesso" element={<ProtectedRoute><SemAcessoPage /></ProtectedRoute>} />
          <Route path="/eventos" element={<ProtectedRoute feature="eventos"><EventosPage /></ProtectedRoute>} />
          <Route path="/eventos/novo" element={<ProtectedRoute feature="eventos"><EventoFormPage /></ProtectedRoute>} />
          <Route path="/eventos/:id" element={<ProtectedRoute feature="eventos"><EventoDetalhePage /></ProtectedRoute>} />
          <Route path="/eventos/:id/editar" element={<ProtectedRoute feature="eventos"><EventoFormPage /></ProtectedRoute>} />
          <Route path="/proximas-acoes" element={<ProtectedRoute feature="proximas_acoes"><ProximasAcoesPage /></ProtectedRoute>} />
          {/* Módulo Operações (grupo "Gerenciar Eventos" no menu). Criar e
              editar são POPUPS dentro da lista/detalhe — não há rota de form. */}
          <Route path="/operacoes" element={<ProtectedRoute feature="operacoes"><OperacoesPage /></ProtectedRoute>} />
          <Route path="/operacoes/:id" element={<ProtectedRoute feature="operacoes"><OperacaoDetalhePage /></ProtectedRoute>} />
          <Route path="/operacoes-acoes" element={<ProtectedRoute feature="operacoes_acoes"><ProximasAcoesOperacoesPage /></ProtectedRoute>} />
          <Route path="/editar-acoes-eventos" element={<ProtectedRoute><EditarAcoesEventosPage /></ProtectedRoute>} />
          {/* Módulo Financeiro. Cada tela é uma rota própria (aparecem no
              submenu da barra lateral); a raiz cai no painel, que é a leitura
              que o dono abre primeiro. */}
          <Route path="/financeiro" element={<Navigate to="/financeiro/painel" replace />} />
          <Route path="/financeiro/painel" element={<ProtectedRoute feature="financeiro"><PainelFinanceiroPage /></ProtectedRoute>} />
          <Route path="/financeiro/custos" element={<ProtectedRoute feature="financeiro"><CustosFixosPage /></ProtectedRoute>} />
          <Route path="/financeiro/faturamento" element={<ProtectedRoute feature="financeiro"><FaturamentoPage /></ProtectedRoute>} />
          {/* Conversas (o WhatsApp do buffet) fica no menu Comercial mas FORA
              da casca do CRM: a casca dá ao admin "Todos os buffets" e edição
              em qualquer buffet, e conversa de cliente não tem esse caminho.
              Cada um vê só o próprio buffet, pela RLS. Declarada antes da
              casca só para quem lê: o roteador escolhe a rota mais específica
              de qualquer jeito. O id na rota abre a conversa direto (e no
              celular é ele que troca a lista pela conversa). */}
          <Route path="/comercial/conversas" element={<ProtectedRoute feature="conversas"><ConversasPage /></ProtectedRoute>} />
          <Route path="/comercial/conversas/:conversaId" element={<ProtectedRoute feature="conversas"><ConversasPage /></ProtectedRoute>} />
          {/* O antigo "CRM" virou dois grupos do menu: Comercial (o processo
              de venda) e Cadastros (quem aparece no sistema inteiro). Os dois
              usam a mesma casca, com o seletor de buffet do admin e os filtros;
              a rota sem caminho mantém uma casca só ao passar de um para o
              outro. A funcionalidade dos grupos de acesso segue sendo `crm`. */}
          <Route element={<ProtectedRoute feature="crm"><CrmLayout /></ProtectedRoute>}>
            <Route path="/comercial" element={<Navigate to="/comercial/funil" replace />} />
            <Route path="/comercial/funil" element={<FunilPage />} />
            <Route path="/comercial/agenda" element={<AgendaPage />} />
            <Route path="/cadastros" element={<Navigate to="/cadastros/clientes" replace />} />
            <Route path="/cadastros/clientes" element={<ClientesPage />} />
            <Route path="/cadastros/clientes/:id" element={<ClienteDetalhePage />} />
            <Route path="/cadastros/fornecedores" element={<FornecedoresPage modo="fornecedor" />} />
            <Route path="/cadastros/parceiros" element={<FornecedoresPage modo="parceiro" />} />
            <Route path="/cadastros/equipe" element={<EquipePage />} />
          </Route>
          {/* Produtos e preços. Fora da casca do CRM: a funcionalidade é a
              `produtos`, e a tela não tem o seletor de buffet (o admin cuida
              da base da Regra 3, que é de todos). A raiz cai nos produtos; as
              receitas são a outra tela do grupo. */}
          <Route path="/produtos" element={<Navigate to="/produtos/lista" replace />} />
          <Route path="/produtos/lista" element={<ProtectedRoute feature="produtos"><ProdutosPage /></ProtectedRoute>} />
          <Route path="/produtos/receitas" element={<ProtectedRoute feature="produtos"><ReceitasPage /></ProtectedRoute>} />
          <Route path="/produtos/precificacao" element={<ProtectedRoute feature="produtos"><ComEscopoDoAdmin><PrecificacaoPage /></ComEscopoDoAdmin></ProtectedRoute>} />
          <Route path="/produtos/precificacao/:id" element={<ProtectedRoute feature="produtos"><ComEscopoDoAdmin><OrcamentoPage /></ComEscopoDoAdmin></ProtectedRoute>} />
          <Route path="/produtos/precificacao/:id/proposta" element={<ProtectedRoute feature="produtos"><ComEscopoDoAdmin><PropostaPage /></ComEscopoDoAdmin></ProtectedRoute>} />
          <Route path="/produtos/precificacao/:id/proposta/imprimir" element={<ProtectedRoute feature="produtos"><PropostaImpressaoPage /></ProtectedRoute>} />
          {/* Cadastro novo dos itens comprados (24/11/2026): mesma permissão de
              Produtos e, por enquanto, fora do menu (só pelo endereço). */}
          <Route path="/itens" element={<ProtectedRoute feature="produtos"><InicioDosItensPage /></ProtectedRoute>} />
          <Route path="/itens/alimentos" element={<ProtectedRoute feature="produtos"><ItensCompradosPage key="alimento" tipo="alimento" /></ProtectedRoute>} />
          <Route path="/itens/bebidas" element={<ProtectedRoute feature="produtos"><ItensCompradosPage key="bebida" tipo="bebida" /></ProtectedRoute>} />
          <Route path="/itens/suprimentos" element={<ProtectedRoute feature="produtos"><ItensCompradosPage key="suprimento" tipo="suprimento" /></ProtectedRoute>} />
          {/* Fichas técnicas e preparos (26/11/2026): a mesma permissão e também fora do menu. */}
          <Route path="/itens/fichas" element={<ProtectedRoute feature="produtos"><FichasPage key="prato" tipo="prato" /></ProtectedRoute>} />
          <Route path="/itens/preparos" element={<ProtectedRoute feature="produtos"><FichasPage key="preparo" tipo="preparo" /></ProtectedRoute>} />
          <Route path="/itens/fichas/:id" element={<ProtectedRoute feature="produtos"><FichaPage /></ProtectedRoute>} />
          {/* Acervo de materiais (27/11/2026): a mesma permissão e também fora do menu. */}
          <Route path="/itens/acervo" element={<ProtectedRoute feature="produtos"><AcervoPage key="acervo" /></ProtectedRoute>} />
          {/* Biblioteca da Regra 3 para o buffet copiar (30/11/2026): a mesma permissão e também fora do menu. */}
          <Route path="/itens/biblioteca" element={<ProtectedRoute feature="produtos"><BibliotecaPage /></ProtectedRoute>} />
          {/* Cardápios (parte 2): fora do menu até a parte 4. O layout monta o servidor dos cardápios uma vez só. As telas
              entram nas próximas tarefas; as que faltam abrem o aviso. */}
          {/* As duas impressões ficam fora da moldura (ROTA_DE_IMPRESSAO tira o menu e o topo) e montam o servidor dos
              cardápios elas mesmas. Padrões literais: `caminhos.*` aplica encodeURIComponent no id. */}
          <Route path="/cardapios/:id/imprimir" element={<ProtectedRoute feature="produtos"><ImpressaoDoCardapioPage /></ProtectedRoute>} />
          <Route path="/cardapios/propostas/:id/resumo" element={<ProtectedRoute feature="produtos"><ResumoDaPropostaPage /></ProtectedRoute>} />
          <Route element={<ProtectedRoute feature="produtos"><LayoutDosCardapios /></ProtectedRoute>}>
            <Route path="/cardapios" element={<MeusCardapiosPage />} />
            <Route path="/cardapios/:id" element={<CardapioPage />} />
            <Route path="/cardapios/banco-de-itens" element={<BancoDeItensPage />} />
            <Route path="/cardapios/meu-buffet" element={<MeuBuffetPage />} />
            <Route path="/cardapios/propostas/:id" element={<PropostaDoClientePage />} />
          </Route>
          {/* Favorito e link antigo do CRM seguem para o endereço novo. */}
          <Route path="/crm/*" element={<EnderecoAntigoDoCrm />} />
          <Route path="/meu-progresso" element={<Inicio />} />
          {/* A aba Encomendas: o layout monta o vigia da versão uma vez e mostra o
              estado sem vínculo/bloqueado em qualquer rota. A comanda é de impressão
              (ROTA_DE_IMPRESSAO): abre sem o menu e a barra do app. */}
          <Route element={<ProtectedRoute feature="encomendas"><LayoutDasEncomendas /></ProtectedRoute>}>
            <Route path="/encomendas" element={<EncomendasPage />} />
            <Route path="/encomendas/pedidos" element={<PedidosPage />} />
            <Route path="/encomendas/pedidos/:id" element={<PedidoPage />} />
            <Route path="/encomendas/pedidos/:id/comanda" element={<ComandaPage />} />
            <Route path="/encomendas/entregas" element={<EntregasPage />} />
            <Route path="/encomendas/avaliacoes" element={<AvaliacoesPage />} />
            <Route path="/encomendas/producao" element={<ProducaoPage />} />
            <Route path="/encomendas/compras" element={<ComprasPage />} />
            <Route path="/encomendas/cozinha" element={<CozinhaPage />} />
            <Route path="/encomendas/modelos" element={<ModelosFestaSalvaPage />} />
            <Route path="/encomendas/caixa-de-entrada" element={<CaixaDeEntradaPage />} />
            <Route path="/encomendas/produtos" element={<ProdutosDaLojaPage />} />
            <Route path="/encomendas/produtos/:id" element={<ProdutoDaLojaPage />} />
            <Route path="/encomendas/embalagens" element={<EmbalagensDaLojaPage />} />
            <Route path="/encomendas/receitas" element={<ReceitasDaLojaPage />} />
            <Route path="/encomendas/receitas/nova" element={<FormularioDaReceitaPage />} />
            <Route path="/encomendas/receitas/:id" element={<ReceitaDaLojaPage />} />
            <Route path="/encomendas/receitas/:id/editar" element={<FormularioDaReceitaPage />} />
            <Route path="/encomendas/insumos" element={<InsumosDaLojaPage />} />
            <Route path="/encomendas/preparos" element={<PreparosDaLojaPage />} />
            <Route path="/encomendas/relatorio" element={<RelatorioDaLojaPage />} />
            <Route path="/encomendas/configuracoes" element={<ConfiguracoesDaLojaPage />} />
            <Route path="/encomendas/configuracoes/acessos" element={<AcessosDaEquipePage />} />
            <Route path="/encomendas/movimentacoes" element={<Navigate to="/encomendas/insumos" replace />} />
          </Route>
          <Route path="/nossas-solucoes" element={<ProtectedRoute feature="solucoes"><NossasSolucoesPage /></ProtectedRoute>} />
          <Route path="/meus-dados" element={<ProtectedRoute feature="meus_dados"><MeusDadosPage /></ProtectedRoute>} />
          <Route path="/configuracoes" element={<ProtectedRoute feature="equipe"><ConfiguracoesPage /></ProtectedRoute>} />
          {/* As três telas de Configurações viraram submenu, como as do CRM.
              `/admin` cai na primeira delas para que a rota atual sempre case
              com um item do menu — sem isso, entrar por `/admin` deixaria o
              menu sem nada aceso. */}
          <Route path="/admin" element={<Navigate to="/admin/usuarios" replace />} />
          {/* A aba Plataformas saiu (decisão do dono de 16/09/2026). Link
              salvo para qualquer tela antiga dela cai em Clientes, onde ficou
              o que sobrou das plataformas. */}
          <Route path="/admin/guru/*" element={<Navigate to="/admin/clientes" replace />} />
          <Route path="/admin/:aba" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
          <Route path="/admin/:aba/:secao" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
          <Route path="/gerenciar-eventos" element={<ProtectedRoute><GerenciarEventosPage /></ProtectedRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </main>
      {/* Fora do <main>: o botão é fixo na viewport e não deve entrar no fluxo
          da página nem no Suspense das rotas. */}
      {/* Assistente de suporte desligado por enquanto. Para voltar: renderizar
          <AssistenteWidget /> aqui (dentro de um Suspense, para quem tem a
          funcionalidade) e tirar o `oculta` de `assistente` em
          src/lib/permissoes.ts. O código do widget continua no repositório. */}
    </HeaderActionsProvider>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
