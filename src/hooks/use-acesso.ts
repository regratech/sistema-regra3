// Funcionalidades liberadas para o usuário logado (grupo de acesso do buffet).
//
// O admin do sistema enxerga tudo. O usuário comum enxerga o que o grupo dele
// libera; membros de equipe herdam o grupo do dono (a RPC já resolve isso).
//
// Prazo vencido = sem acesso ao sistema (decisão do dono de 16/09/2026). O login
// já barrava quem entra depois do prazo; a sessão que já estava aberta é vigiada
// aqui (useVigiaDoAcesso): o acesso é relido ao voltar para a aba, ao navegar e
// no instante do vencimento, e a conta comum que ficou sem acesso POR VENCIMENTO
// tem a sessão encerrada, com o recado da data na tela de login.
import { useEffect, useRef } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import {
  comEmbutidas, diasDeCalendarioAte, getMeuAcesso, getStatusDeAcesso, recadoDeAcessoEncerrado,
  TODAS_AS_FUNCIONALIDADES, rotaInicial, type FuncionalidadeKey,
} from '@/lib/permissoes';

export interface AcessoAtual {
  /** Admin do sistema: passa por cima do grupo. */
  isAdmin: boolean;
  /** Nome do grupo que abre mais, para rótulo ("Organização 2026"). */
  grupo: string | null;
  /** Todos os grupos vigentes. Com oferta = grupo, costumam ser vários. */
  grupos: Array<{ id: string; nome: string; slug: string; expira_em: string | null }>;
  /** O vencimento mais próximo, ou null se nada expira. */
  expiraEm: string | null;
  /** Dias até o vencimento mais próximo. null = nada a vencer. */
  diasParaVencer: number | null;
  funcionalidades: Set<FuncionalidadeKey>;
  /** Se a funcionalidade está liberada. Enquanto carrega, responde false. */
  pode: (key: FuncionalidadeKey) => boolean;
  /** Primeira tela que o usuário pode abrir (login e raiz do site). */
  rotaInicial: string;
  semNenhumAcesso: boolean;
  /**
   * Conta comum, já lida, sem nenhuma tela para abrir (a rota inicial é
   * /sem-acesso). É o estado de quem venceu e também o de quem nunca teve
   * acesso: só o status do banco diz qual dos dois (useStatusDaSessao).
   */
  semTela: boolean;
  /** Instante da última leitura que deu certo (0 = nenhuma ainda). */
  lidoEm: number;
  /** Instante da última leitura que falhou (0 = nenhuma). */
  falhouEm: number;
  loading: boolean;
}

export const chaveDoAcesso = (userId: string | undefined) => ['acesso', userId] as const;

export function useAcesso(): AcessoAtual {
  const { user } = useAuth();

  const { data, isLoading, isError, dataUpdatedAt, errorUpdatedAt } = useQuery({
    queryKey: chaveDoAcesso(user?.id),
    enabled: !!user,
    staleTime: 5 * 60_000, // grupo muda raramente
    // Sem ninguém olhando (a sessão acabou), a leitura sai do cache na hora:
    // quem entrar de novo na mesma aba não herda o acesso da sessão anterior.
    // Com a sessão aberta, a vigia no App mantém a leitura sempre observada.
    gcTime: 0,
    // Voltar para a aba relê SEMPRE, mesmo dentro do staleTime: é assim que a
    // aba esquecida aberta percebe que o prazo passou. O admin não vence.
    refetchOnWindowFocus: (q) => (q.state.data?.admin ? false : 'always'),
    // Mais tentativas que o padrão: a primeira chamada pode sair antes de a
    // sessão estar restaurada, e insistir é melhor que barrar quem tem acesso.
    retry: 3,
    retryDelay: (tentativa) => Math.min(300 * 2 ** tentativa, 2_000),
    queryFn: getMeuAcesso,
  });

  const isAdmin = !!data?.admin;
  // `comEmbutidas`: Calendário traz as Próximas Ações junto, e Operações traz
  // as ações das operações — no grupo é uma marcação só.
  const funcionalidades = comEmbutidas(new Set<FuncionalidadeKey>(
    isAdmin ? TODAS_AS_FUNCIONALIDADES : (data?.funcionalidades ?? [])
  ));

  const expiraEm = data?.expira_em ?? null;
  // Em dias de calendário de Brasília: no último dia de acesso é 0, "vence hoje".
  const diasParaVencer = expiraEm ? diasDeCalendarioAte(expiraEm) : null;
  const inicial = rotaInicial(funcionalidades);

  return {
    isAdmin,
    grupo: data?.grupo ?? null,
    grupos: data?.grupos ?? [],
    expiraEm,
    diasParaVencer,
    funcionalidades,
    pode: (key) => funcionalidades.has(key),
    rotaInicial: inicial,
    semNenhumAcesso: !!data && funcionalidades.size === 0,
    semTela: !!data && !isAdmin && inicial === '/sem-acesso',
    lidoEm: dataUpdatedAt,
    falhouEm: errorUpdatedAt,
    // Sem resposta ainda (carregando ou tentando de novo) o app segura a
    // navegação em vez de concluir que a pessoa não tem acesso a nada.
    loading: isLoading || (!data && !isError),
  };
}

/**
 * Por que a conta comum está sem nenhuma tela: `vencido`, `sem_acesso` ou `ok`
 * (vínculo a um grupo sem tela). Só pergunta ao banco nesse caso, e pergunta de
 * novo a cada nova leitura do acesso (a chave leva `lidoEm`). Enquanto a nova
 * resposta não chega, fica a anterior, para a tela não piscar a cada volta à aba.
 *
 * `ativo = false` desliga a pergunta (a vigia faz isso na tela de senha).
 */
export function useStatusDaSessao(acesso: AcessoAtual, ativo = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['status-acesso', user?.id, acesso.lidoEm],
    enabled: ativo && !!user && acesso.semTela,
    queryFn: getStatusDeAcesso,
    staleTime: Infinity,
    gcTime: 0,
    retry: 1,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

/** Navegar logo depois de uma leitura não relê de novo (raiz → tela inicial). */
const LEITURA_RECENTE_MS = 3_000;
/** O banco compara com `now()`: relê um pouco depois do instante gravado. */
const FOLGA_DO_VENCIMENTO_MS = 1_000;
/**
 * O relógio do aparelho diz que já venceu, mas o banco, perguntado depois do
 * instante, ainda não: tenta de novo com calma, em vez de reler sem parar até
 * os relógios concordarem.
 */
const ESPERA_SE_O_RELOGIO_ADIANTAR_MS = 30_000;
/**
 * Teto do timer. O setTimeout do navegador estoura acima de ~24,8 dias e
 * dispara na hora, o que viraria uma releitura atrás da outra. Com o teto, o
 * timer dispara antes, relê e agenda de novo a partir da resposta.
 */
const ESPERA_MAXIMA_MS = 6 * 60 * 60_000;

/**
 * Quanto esperar para reler o acesso no instante do vencimento.
 *
 * `perguntadoEm` é a última vez que o banco foi perguntado (deu certo ou não).
 * Se o instante já passou mas a pergunta foi feita antes dele, a resposta é de
 * antes do vencimento: relê já. Se foi feita depois, é diferença de relógio.
 */
export function esperaAteReler(expiraEm: string, agora: number = Date.now(), perguntadoEm = 0): number {
  const fim = new Date(expiraEm).getTime();
  if (Number.isNaN(fim)) return ESPERA_MAXIMA_MS;
  const falta = fim - agora;
  if (falta > 0) return Math.min(falta + FOLGA_DO_VENCIMENTO_MS, ESPERA_MAXIMA_MS);
  return perguntadoEm < fim ? FOLGA_DO_VENCIMENTO_MS : ESPERA_SE_O_RELOGIO_ADIANTAR_MS;
}

/**
 * Vigia da sessão aberta (uma só, no App). Prazo vencido = sem acesso ao
 * sistema, mesmo com a página aberta (decisão do dono de 16/09/2026).
 *
 * Relê o acesso ao voltar para a aba (na própria query), ao navegar e no
 * instante do vencimento. Quando a conta comum fica sem nenhuma tela, pergunta
 * ao banco o motivo: `vencido` encerra a sessão e leva ao login com a data;
 * `bloqueado` encerra e leva ao login com o recado do bloqueio; qualquer outro
 * motivo segue como antes (a tela /sem-acesso). Falha ao
 * perguntar não derruba ninguém: fica como está até a próxima leitura.
 *
 * O admin nunca passa por aqui: não relê ao navegar, não tem prazo e nunca
 * chega a `semTela`.
 */
export function useVigiaDoAcesso(ativo: boolean): void {
  const { user, encerrarSessao } = useAuth();
  const acesso = useAcesso();
  const status = useStatusDaSessao(acesso, ativo);
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const userId = user?.id;
  const { isAdmin, expiraEm, lidoEm, falhouEm } = acesso;

  // Ao navegar entre rotas. Sem leitura ainda, com uma em andamento ou com uma
  // de instantes atrás, não faz nada: a leitura em curso já responde.
  useEffect(() => {
    if (!userId || isAdmin) return;
    const estado = qc.getQueryState(chaveDoAcesso(userId));
    if (!estado?.dataUpdatedAt || estado.fetchStatus !== 'idle') return;
    if (Date.now() - estado.dataUpdatedAt < LEITURA_RECENTE_MS) return;
    void qc.refetchQueries({ queryKey: chaveDoAcesso(userId), type: 'active' }, { cancelRefetch: false });
  }, [pathname, userId, isAdmin, qc]);

  // No instante do vencimento mais próximo. Cada leitura nova (ou falha) agenda
  // de novo; o timer morre ao desmontar e a cada troca.
  useEffect(() => {
    if (!userId || isAdmin || !expiraEm) return;
    const timer = setTimeout(() => {
      void qc.refetchQueries({ queryKey: chaveDoAcesso(userId), type: 'active' }, { cancelRefetch: false });
    }, esperaAteReler(expiraEm, Date.now(), Math.max(lidoEm, falhouEm)));
    return () => clearTimeout(timer);
  }, [userId, isAdmin, expiraEm, lidoEm, falhouEm, qc]);

  // Encerrar a sessão vencida. Cada resposta do banco é tratada uma vez só:
  // se o encerramento falhar, a sessão fica e a próxima leitura tenta de novo,
  // sem laço. A resposta anterior mostrada enquanto a nova chega não conta.
  const tratada = useRef('');
  const { data: situacao, isPlaceholderData, dataUpdatedAt: respondidoEm } = status;
  useEffect(() => {
    if (!ativo || !userId || !situacao || isPlaceholderData) return;
    // Bloqueio (07/10/2026) encerra igual ao vencimento: o buffet bloqueado ou
    // o membro bloqueado sai do sistema e lê o recado no login.
    if (situacao.motivo !== 'vencido' && situacao.motivo !== 'bloqueado') return;
    const marca = `${userId}:${respondidoEm}`;
    if (tratada.current === marca) return;
    tratada.current = marca;
    const recado = recadoDeAcessoEncerrado(situacao);
    if (!recado) return;
    void encerrarSessao(recado).finally(() => navigate('/login', { replace: true }));
  }, [ativo, userId, situacao, isPlaceholderData, respondidoEm, encerrarSessao, navigate]);
}
