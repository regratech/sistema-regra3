// A conversa aberta, no desenho do Chatwoot: cabeçalho do contato, os
// balões e o rodapé.
//
// O cabeçalho tem a foto do contato (ou as iniciais), o nome, o telefone e os
// selos; tocar nele abre o painel do contato, e o botão do canto abre e fecha
// o painel ao lado (a página guarda a escolha). Na conversa de um número que o
// buffet já trocou, uma faixa fina embaixo avisa "Conversa do número
// anterior".
//
// As mensagens vêm de 50 em 50, da mais nova para a mais antiga; a tela inverte
// e o "Carregar mensagens anteriores" busca a página de cima sem pular a
// rolagem. A mensagem nova chega pelo Realtime (use-conversas-ao-vivo): quem
// está no fim da conversa desce junto; quem subiu para ler o começo fica onde
// está.
//
// Abrir a conversa, e cada mensagem nova com ela aberta e a aba na frente,
// marca como lida para a pessoa logada (a leitura é de cada um: o colega que
// não abriu continua vendo o ponto).
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, History, Loader2, MessagesSquare, PanelRight, Smartphone, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import AvatarDoContato from '@/components/conversas/AvatarDoContato';
import Bolha from '@/components/conversas/Bolha';
import { SeloCliente, SeloDoEstado } from '@/components/conversas/PecasDoContato';
import { useConversa, useMensagensDaConversa } from '@/hooks/use-conversa-aberta';
import { useRolagemGuardada } from '@/hooks/use-rolagem-guardada';
import { cn } from '@/lib/utils';
import {
  chavesConversas, chaveDoDia, doNumeroAnterior, marcarLida, marcarLidaNoCache, mensagemDoErro, nomeDaConversa,
  nomesDaEquipe, rotuloDoDia, telefoneNaTela, type Mensagem,
} from '@/lib/conversas';

/** Até esta distância do fim a pessoa "está no fim" e desce junto com a mensagem nova. */
const PERTO_DO_FIM_PX = 120;

/** Quem escreveu, para juntar os balões seguidos do mesmo autor. */
const autorDe = (m: Mensagem) => (m.autor === 'equipe_painel' ? `painel:${m.autor_usuario_id ?? ''}` : m.autor);

export default function ConversaAberta({
  empresa, conversaId, podeVerCliente, telefoneAtual = null, onFotoFalhou,
  roboLigado = false, onAbrirPainel, onAlternarPainel, painelVisivel = false, idPainel, aVista = true,
}: {
  empresa: string;
  conversaId: string;
  /** O link "Ver cliente" só aparece para quem abre o cadastro (funcionalidade crm). */
  podeVerCliente: boolean;
  /**
   * Os dígitos do número conectado agora. A conversa de outro número do
   * buffet (o anterior a uma troca) ganha um aviso no cabeçalho.
   */
  telefoneAtual?: string | null;
  /** A foto do contato não carregou (o endereço venceu): a página pede outra. */
  onFotoFalhou?: (conversaId: string) => void;
  /** Com o robô ligado, o cabeçalho diz com quem está a conversa. */
  roboLigado?: boolean;
  /** Tocar no contato só abre o painel (no celular, a tela do contato). */
  onAbrirPainel?: () => void;
  /** O botão do canto abre e fecha o painel do contato. */
  onAlternarPainel?: () => void;
  /** O painel está à vista (aria-expanded do botão) e o id dele (aria-controls). */
  painelVisivel?: boolean;
  idPainel?: string;
  /** Falso enquanto a tela do contato cobre a conversa (celular): a rolagem fica guardada. */
  aVista?: boolean;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  // A seta volta para a lista SEM empilhar outra: quem veio da lista volta
  // pelo histórico (o voltar do aparelho depois não reabre esta conversa);
  // quem abriu o link direto troca esta entrada pela lista.
  const voltar = (e: MouseEvent) => {
    e.preventDefault();
    if ((location.state as { daLista?: boolean } | null)?.daLista) navigate(-1);
    else navigate('/comercial/conversas', { replace: true });
  };

  const conversaQ = useConversa(empresa, conversaId);
  const mensagensQ = useMensagensDaConversa(empresa, conversaId);

  // Da mais antiga para a mais nova, sem repetir. O cursor não repete
  // mensagem, mas a busca de novo pelo tempo real recalcula as páginas uma a
  // uma e a mensagem nova empurra a borda: a mesma pode aparecer em duas.
  const mensagens = useMemo(() => {
    const vistas = new Set<string>();
    const lista: Mensagem[] = [];
    (mensagensQ.data?.pages ?? []).flat().forEach((m) => {
      if (vistas.has(m.id)) return;
      vistas.add(m.id);
      lista.push(m);
    });
    return lista.reverse();
  }, [mensagensQ.data]);

  // A citação aponta pelo id do WhatsApp; só aparece se a citada já carregou.
  const porWaId = useMemo(() => {
    const mapa = new Map<string, Mensagem>();
    mensagens.forEach((m) => { if (!mapa.has(m.wa_id)) mapa.set(m.wa_id, m); });
    return mapa;
  }, [mensagens]);

  // Nome de quem respondeu pelo Regra+: só busca se houver alguma assim.
  const precisaDeNomes = mensagens.some((m) => m.autor === 'equipe_painel' && !!m.autor_usuario_id);
  const { data: nomes } = useQuery({
    queryKey: chavesConversas.nomes(empresa),
    enabled: precisaDeNomes,
    queryFn: nomesDaEquipe,
  });

  // ── Lida ──────────────────────────────────────────────────────────────────
  const ultimaId = mensagens.length ? mensagens[mensagens.length - 1].id : null;
  useEffect(() => {
    if (!ultimaId) return;
    const marcar = () => {
      if (document.visibilityState !== 'visible') return;
      marcarLida(conversaId)
        .then(() => marcarLidaNoCache(qc, empresa, conversaId))
        // Não marcar não pode atrapalhar a leitura: o ponto só fica aceso.
        .catch(() => {});
    };
    marcar();
    document.addEventListener('visibilitychange', marcar);
    return () => document.removeEventListener('visibilitychange', marcar);
  }, [conversaId, ultimaId, empresa, qc]);

  // ── Rolagem ───────────────────────────────────────────────────────────────
  const caixa = useRef<HTMLDivElement>(null);
  const pertoDoFim = useRef(true);
  const antesDeCarregar = useRef<{ altura: number; topo: number; primeiro: string | null } | null>(null);
  const primeiroId = mensagens[0]?.id ?? null;

  // Outra conversa aberta: começa pelo fim.
  useEffect(() => {
    pertoDoFim.current = true;
    antesDeCarregar.current = null;
  }, [conversaId]);

  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const antes = antesDeCarregar.current;
    if (antes && antes.primeiro !== primeiroId) {
      // Entrou a página de cima: a mensagem que estava na tela continua no
      // mesmo lugar, em vez de a rolagem pular para o topo.
      el.scrollTop = el.scrollHeight - antes.altura + antes.topo;
      antesDeCarregar.current = null;
      return;
    }
    if (pertoDoFim.current) el.scrollTop = el.scrollHeight;
  }, [mensagens, primeiroId]);

  // A foto termina de carregar depois do layout e empurra o fim para baixo.
  // `load` não sobe pela árvore; a captura no contêiner pega todas.
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const aoCarregar = () => { if (pertoDoFim.current) el.scrollTop = el.scrollHeight; };
    el.addEventListener('load', aoCarregar, true);
    return () => el.removeEventListener('load', aoCarregar, true);
  }, []);

  // No celular a tela do contato cobre a conversa (display none) e a rolagem
  // se perderia: ela fica guardada e volta quando a conversa reaparece.
  const guardarRolagem = useRolagemGuardada(caixa, aVista, true);

  const aoRolar = () => {
    const el = caixa.current;
    // Escondida, a área não tem altura: não é a pessoa rolando.
    if (!el || el.clientHeight === 0) return;
    pertoDoFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < PERTO_DO_FIM_PX;
    guardarRolagem();
  };

  const carregarAnteriores = () => {
    const el = caixa.current;
    if (el) antesDeCarregar.current = { altura: el.scrollHeight, topo: el.scrollTop, primeiro: primeiroId };
    void mensagensQ.fetchNextPage();
  };

  const conversa = conversaQ.data;
  // Id que não é uuid (link cortado ou digitado) o banco recusa com 22P02: é
  // a mesma conversa que não existe.
  const idInvalido = (conversaQ.error as { code?: string } | null)?.code === '22P02';

  if ((conversaQ.isSuccess && !conversa) || idInvalido) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <MessagesSquare className="h-9 w-9 text-muted-foreground/50" />
        <p className="text-[14px] font-semibold text-foreground">Conversa não encontrada</p>
        <Button asChild variant="outline" size="sm">
          <Link to="/comercial/conversas" replace onClick={voltar}>Voltar para a lista</Link>
        </Button>
      </div>
    );
  }

  const nome = conversa ? nomeDaConversa(conversa) : '';
  // O telefone embaixo do nome só quando o nome não é o próprio telefone.
  const subtitulo = conversa?.nome_contato?.trim()
    ? telefoneNaTela(conversa.telefone)
    : (conversa && !conversa.telefone && conversa.lid ? 'Número oculto pelo WhatsApp' : '');
  const erro = conversaQ.error ?? mensagensQ.error;
  // Conversa de um número que o buffet já trocou: fica guardada para consulta.
  // O que este contato mandar para o número novo cai numa conversa nova.
  const anterior = doNumeroAnterior(conversa, telefoneAtual);

  // O contato (foto, nome, telefone e selos): tocar abre o painel.
  const contato: ReactNode = (
    <>
      {conversa ? (
        <AvatarDoContato
          conversa={conversa}
          tamanho="cabecalho"
          onFotoFalhou={onFotoFalhou ? () => onFotoFalhou(conversa.id) : undefined}
        />
      ) : (
        <span className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-muted" />
      )}
      <span className="min-w-0 flex-1">
        {conversa ? (
          <>
            <span className="block truncate text-[14px] font-bold leading-snug text-foreground" title={nome}>{nome}</span>
            {(subtitulo || conversa.cliente_id || roboLigado) && (
              <span className="flex min-w-0 items-center gap-1.5 overflow-hidden text-[12px] text-muted-foreground">
                {subtitulo && <span className="shrink-0 truncate tabular-nums">{subtitulo}</span>}
                {conversa.cliente_id && <SeloCliente className="hidden sm:inline-flex" />}
                {roboLigado && <SeloDoEstado estado={conversa.estado} className="hidden sm:inline-flex" />}
              </span>
            )}
          </>
        ) : conversaQ.isError ? (
          <span className="block truncate text-[13px] text-muted-foreground">Contato indisponível agora</span>
        ) : (
          <span className="block space-y-1.5">
            <span className="block h-3.5 w-32 animate-pulse rounded bg-muted" />
            <span className="block h-3 w-24 animate-pulse rounded bg-muted" />
          </span>
        )}
      </span>
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1.5 md:px-3">
        {/* No celular a conversa toma a tela: a seta volta para a lista. */}
        <Link
          to="/comercial/conversas"
          replace
          onClick={voltar}
          aria-label="Voltar para a lista"
          title="Voltar para a lista"
          className="inline-flex h-9 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        {onAbrirPainel && conversa ? (
          <button
            type="button"
            onClick={onAbrirPainel}
            title="Dados do contato"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            {contato}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2.5">{contato}</div>
        )}
        {conversa?.cliente_id && podeVerCliente && (
          <Button asChild variant="outline" size="sm" className="h-8 shrink-0 px-2.5 text-[12.5px]">
            <Link to={`/cadastros/clientes/${conversa.cliente_id}`} aria-label="Ver cliente" title="Ver cliente">
              <UserRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ver cliente</span>
            </Link>
          </Button>
        )}
        {onAlternarPainel && (
          <button
            type="button"
            onClick={onAlternarPainel}
            title={painelVisivel ? 'Esconder dados do contato' : 'Mostrar dados do contato'}
            aria-label="Dados do contato"
            aria-expanded={painelVisivel}
            aria-controls={idPainel}
            className={cn(
              'hidden h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:inline-flex',
              painelVisivel ? 'bg-primary/10 text-primary' : 'text-muted-foreground',
            )}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        )}
      </header>

      {/* Conversa de um número que o buffet já trocou: fica guardada para consulta.
          O que este contato mandar para o número novo cai numa conversa nova. */}
      {conversa && anterior && (
        <p className="flex min-w-0 shrink-0 items-center gap-1 border-b border-border bg-warning/5 px-3 py-1 text-[11.5px] font-medium text-warning">
          <History className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate tabular-nums">
            Conversa do número anterior · {telefoneNaTela(conversa.telefone_do_buffet)}
          </span>
          <InfoDica compacto rotulo="Sobre o número anterior">
            O buffet trocou de número depois desta conversa. Ela fica guardada aqui para consulta. Se este
            contato escrever para o número atual, a conversa nova aparece na lista do número atual.
          </InfoDica>
        </p>
      )}

      <div
        ref={caixa}
        onScroll={aoRolar}
        role="log"
        aria-label="Mensagens"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background px-3 py-3 md:px-4"
      >
        {erro && mensagens.length === 0 ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[13px] text-destructive">
            {mensagemDoErro(erro, 'Não foi possível carregar a conversa.')}
          </p>
        ) : mensagensQ.isLoading ? (
          <div className="flex h-full items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : mensagens.length === 0 ? (
          <p className="py-10 text-center text-[13px] text-muted-foreground">Nenhuma mensagem nesta conversa.</p>
        ) : (
          <div>
            {/* A busca de novo falhou (rede caindo, celular desbloqueando): as
                mensagens que já estavam na tela ficam, com um aviso pequeno. */}
            {erro && (
              <p role="status" className="mb-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[12.5px] text-foreground">
                {mensagemDoErro(erro, 'Não foi possível atualizar a conversa.')} Mostrando o que já estava carregado.
              </p>
            )}
            {mensagensQ.hasNextPage && (
              <div className="flex justify-center pb-2">
                <Button variant="ghost" size="sm" onClick={carregarAnteriores} disabled={mensagensQ.isFetchingNextPage}>
                  {mensagensQ.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin" />}
                  Carregar mensagens anteriores
                </Button>
              </div>
            )}
            {mensagens.map((m, i) => {
              const dia = chaveDoDia(m.enviada_em);
              const antes = i > 0 ? mensagens[i - 1] : null;
              const novoDia = !antes || chaveDoDia(antes.enviada_em) !== dia;
              // Mesmo autor em seguida, no mesmo dia: balões juntinhos.
              const junto = !novoDia && !!antes && m.autor !== 'sistema' && antes.autor !== 'sistema'
                && autorDe(antes) === autorDe(m);
              return (
                <Fragment key={m.id}>
                  {novoDia && (
                    <div className="flex items-center gap-3 py-2" role="separator" aria-label={rotuloDoDia(m.enviada_em)}>
                      <span className="h-px flex-1 bg-border" />
                      <span className="text-[11px] font-semibold text-muted-foreground">{rotuloDoDia(m.enviada_em)}</span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  )}
                  <div className={novoDia ? '' : junto ? 'mt-0.5' : 'mt-2'}>
                    <Bolha
                      mensagem={m}
                      citada={m.responde_a ? porWaId.get(m.responde_a) ?? null : null}
                      nomeDe={(id) => nomes?.[id]}
                    />
                  </div>
                </Fragment>
              );
            })}
          </div>
        )}
      </div>

      {/* Responder pelo Regra+ é a próxima etapa: por enquanto a equipe
          responde no aparelho e a resposta aparece aqui como "Pelo celular". */}
      <footer className="flex items-center justify-center gap-1.5 border-t border-border px-3 py-2.5 text-[12.5px] text-muted-foreground">
        <Smartphone className="h-4 w-4 shrink-0" />
        Responda pelo celular por enquanto
        <InfoDica compacto rotulo="Sobre responder pelo Regra+">
          Responder pelo Regra+ chega na próxima etapa. O que a equipe responder pelo celular aparece aqui na hora.
        </InfoDica>
      </footer>
    </div>
  );
}
