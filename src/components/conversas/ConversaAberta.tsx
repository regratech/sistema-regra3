// A conversa aberta: cabeçalho do contato, as bolhas e o rodapé.
//
// O cabeçalho tem a foto do contato (ou as iniciais), o nome, o telefone e,
// na conversa de um número que o buffet já trocou, o aviso "Conversa do
// número anterior".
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
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, type MouseEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, History, Loader2, MessagesSquare, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import AvatarDoContato from '@/components/conversas/AvatarDoContato';
import Bolha from '@/components/conversas/Bolha';
import {
  buscarConversa, chavesConversas, chaveDoDia, doNumeroAnterior, listarMensagens, marcarLida,
  marcarLidaNoCache, mensagemDoErro, nomeDaConversa, nomesDaEquipe, proximaPaginaDeMensagens, rotuloDoDia,
  telefoneNaTela, type CursorDeMensagens, type Mensagem,
} from '@/lib/conversas';

/** Até esta distância do fim a pessoa "está no fim" e desce junto com a mensagem nova. */
const PERTO_DO_FIM_PX = 120;

export default function ConversaAberta({
  empresa, conversaId, podeVerCliente, telefoneAtual = null, onFotoFalhou,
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

  const conversaQ = useQuery({
    queryKey: chavesConversas.conversa(empresa, conversaId),
    queryFn: () => buscarConversa(conversaId),
  });

  const mensagensQ = useInfiniteQuery({
    queryKey: chavesConversas.mensagens(empresa, conversaId),
    queryFn: ({ pageParam }) => listarMensagens(conversaId, { antesDe: pageParam }),
    initialPageParam: null as CursorDeMensagens | null,
    getNextPageParam: (ultima) => proximaPaginaDeMensagens(ultima) ?? null,
  });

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

  const aoRolar = () => {
    const el = caixa.current;
    if (!el) return;
    pertoDoFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < PERTO_DO_FIM_PX;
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-3 py-2.5">
        {/* No celular a conversa toma a tela: a seta volta para a lista. */}
        <Link
          to="/comercial/conversas"
          replace
          onClick={voltar}
          aria-label="Voltar para a lista"
          title="Voltar para a lista"
          className="-ml-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        {conversa ? (
          <AvatarDoContato
            conversa={conversa}
            tamanho="cabecalho"
            onFotoFalhou={onFotoFalhou ? () => onFotoFalhou(conversa.id) : undefined}
          />
        ) : (
          <span className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-muted" />
        )}
        <div className="min-w-0 flex-1">
          {conversa ? (
            <>
              <p className="truncate text-[14px] font-semibold text-foreground">{nome}</p>
              {subtitulo && <p className="truncate text-[12px] text-muted-foreground">{subtitulo}</p>}
              {anterior && (
                <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[11.5px] font-medium text-warning">
                  <History className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    Conversa do número anterior · {telefoneNaTela(conversa.telefone_do_buffet)}
                  </span>
                  <InfoDica compacto rotulo="Sobre o número anterior">
                    O buffet trocou de número depois desta conversa. Ela fica guardada aqui para consulta. Se este
                    contato escrever para o número atual, a conversa nova aparece na lista do número atual.
                  </InfoDica>
                </p>
              )}
            </>
          ) : conversaQ.isError ? (
            <p className="truncate text-[13px] text-muted-foreground">Contato indisponível agora</p>
          ) : (
            <div className="space-y-1.5">
              <div className="h-3.5 w-32 animate-pulse rounded bg-muted" />
              <div className="h-3 w-24 animate-pulse rounded bg-muted" />
            </div>
          )}
        </div>
        {conversa?.cliente_id && podeVerCliente && (
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link to={`/cadastros/clientes/${conversa.cliente_id}`}>Ver cliente</Link>
          </Button>
        )}
      </header>

      <div
        ref={caixa}
        onScroll={aoRolar}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/30 px-3 py-3"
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
          <div className="space-y-1.5">
            {/* A busca de novo falhou (rede caindo, celular desbloqueando): as
                mensagens que já estavam na tela ficam, com um aviso pequeno. */}
            {erro && (
              <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[12.5px] text-foreground">
                {mensagemDoErro(erro, 'Não foi possível atualizar a conversa.')} Mostrando o que já estava carregado.
              </p>
            )}
            {mensagensQ.hasNextPage && (
              <div className="flex justify-center pb-1">
                <Button variant="ghost" size="sm" onClick={carregarAnteriores} disabled={mensagensQ.isFetchingNextPage}>
                  {mensagensQ.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin" />}
                  Carregar mensagens anteriores
                </Button>
              </div>
            )}
            {mensagens.map((m, i) => {
              const dia = chaveDoDia(m.enviada_em);
              const novoDia = i === 0 || chaveDoDia(mensagens[i - 1].enviada_em) !== dia;
              return (
                <Fragment key={m.id}>
                  {novoDia && (
                    <div className="flex justify-center py-2">
                      <span className="rounded-full bg-background px-3 py-0.5 text-[11.5px] font-medium text-muted-foreground shadow-sm">
                        {rotuloDoDia(m.enviada_em)}
                      </span>
                    </div>
                  )}
                  <Bolha
                    mensagem={m}
                    citada={m.responde_a ? porWaId.get(m.responde_a) ?? null : null}
                    nomeDe={(id) => nomes?.[id]}
                  />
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
