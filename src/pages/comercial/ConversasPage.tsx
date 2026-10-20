// Comercial > Conversas: o espelho do WhatsApp do buffet (marco 1 da central).
//
// Fica FORA da casca do CRM de propósito: lá o admin escolhe "Todos os
// buffets" e edita qualquer buffet, e conversa de cliente não tem esse
// caminho. Aqui cada pessoa vê só o próprio buffet, e só se o nível dela nas
// conversas deixar (o dono define em Minha equipe).
//
// A caixa de entrada no desenho do Chatwoot (14/10/2026): ocupa a área toda
// abaixo da barra de cima, sem cartão nem margens, só as linhas finas entre as
// colunas, e cada coluna rola por dentro (a página não rola). São três colunas:
// a lista (300 a 320px), a conversa no meio e o painel do contato à direita
// (340px). O painel fica ao lado a partir de 1280px (abre e fecha pelo botão
// do cabeçalho da conversa, e a escolha fica lembrada); entre 768 e 1280 ele
// abre por cima da conversa; no celular é uma tela própria, com voltar.
// No celular a lista toma a tela e tocar numa conversa abre ela em tela cheia;
// quem manda é a URL (/comercial/conversas/:conversaId), então o voltar do
// aparelho volta para a lista e o link de uma conversa abre ela direto.
//
// Tudo continua só leitura: responder, assumir e devolver ao robô são a
// próxima etapa da central.
//
// O buffet troca de número quando quiser (01/10/2026). A lista mostra as
// conversas do número atual; quem já trocou ganha o filtro de número com os
// anteriores. A função que lista os números pode ainda não existir no banco:
// o erro dela vale como "um número só", e a lista segue no número atual.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Bot, MessagesSquare, Smartphone } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAcesso } from '@/hooks/use-acesso';
import { useSetHeaderActions, useSetTelaLarga } from '@/contexts/HeaderActionsContext';
import { useConversasAoVivo } from '@/hooks/use-conversas-ao-vivo';
import { useFotosDasConversas } from '@/hooks/use-fotos-das-conversas';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useMedia } from '@/hooks/use-media';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import ListaDeConversas from '@/components/conversas/ListaDeConversas';
import ConversaAberta from '@/components/conversas/ConversaAberta';
import PainelDoContato from '@/components/conversas/PainelDoContato';
import DialogoDoNumero from '@/components/conversas/DialogoDoNumero';
import RoboDoBuffet from '@/components/conversas/RoboDoBuffet';
import { cn } from '@/lib/utils';
import {
  abasDaLista, buscarNumero, centralIndisponivel, chavesConversas, contagemDasAbas, filtroDeNumero,
  meuAcessoConversas, mensagemDoErro, naoLida, numerosDoBuffet, paginaDeConversas, proximaPaginaDeConversas,
  reconectando, telefoneDaLista,
  type ConversaComLeitura, type CursorDeConversas, type FiltroConversas, type ListaCarregada,
} from '@/lib/conversas';

/** Espera depois da última tecla antes de buscar: cada letra não vira uma consulta. */
const ESPERA_DA_BUSCA_MS = 300;
/**
 * O número é lido de novo a cada minuto. O tempo real só avisa INSERT e
 * UPDATE: "Apagar conexão" (o DELETE em cascata) em outra tela não chega por
 * ele, e o aviso de DELETE sem filtro traria ids de todos os buffets.
 */
const RELER_O_NUMERO_MS = 60_000;
/** Em "Não lidas", quantas páginas a lista busca sozinha atrás de uma não lida. */
const PAGINAS_ATRAS_DE_NAO_LIDA = 5;
/** A partir desta largura o painel do contato fica ao lado da conversa. */
const PAINEL_AO_LADO = '(min-width: 1280px)';
/** Uma janela ou um "i" aberto: o Esc é deles, não do painel por cima. */
const ALGO_POR_CIMA = '[data-radix-popper-content-wrapper], [role="dialog"][data-state="open"], [role="alertdialog"]';

/** Sem repetir: a mensagem nova empurra a borda e a mesma conversa pode cair em duas páginas. */
function semRepetir(paginas: ConversaComLeitura[][]): ConversaComLeitura[] {
  const vistas = new Set<string>();
  return paginas.flat().filter((c) => {
    if (vistas.has(c.id)) return false;
    vistas.add(c.id);
    return true;
  });
}

function useAtrasado<T>(valor: T, ms: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return atrasado;
}

/**
 * Uma tentativa a mais, como o resto do app, menos quando a central não existe
 * no banco: aí insistir só atrasa o aviso.
 */
const naoInsistir = (falhas: number, erro: unknown) => !centralIndisponivel(erro) && falhas < 1;

/**
 * A altura da central: da posição dela até o fim da janela. A barra do topo é
 * fixa, mas acima da central pode estar o aviso de vencimento do acesso, com
 * altura que muda (quebra em duas linhas no celular): com a conta fixa a
 * página rolava por fora além da rolagem de dentro. Medir acerta os dois casos.
 */
function useAteOFimDaJanela() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [topo, setTopo] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!el) return;
    const medir = () => {
      const t = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY));
      setTopo((antes) => (antes === t ? antes : t));
    };
    medir();
    // O aviso fica antes da central, no mesmo main: ele aparecendo, sumindo ou
    // quebrando a linha muda o tamanho do main.
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(medir);
    if (observador && el.parentElement) observador.observe(el.parentElement);
    window.addEventListener('resize', medir);
    return () => {
      observador?.disconnect();
      window.removeEventListener('resize', medir);
    };
  }, [el]);
  return { ref: setEl, estilo: topo === null ? undefined : { height: `calc(100dvh - ${topo}px)` } };
}

/** Estado de página inteira (carregando, sem acesso, sem número), na coluna do conteúdo. */
function Aviso({
  titulo, dica, rotuloDica, acao,
}: {
  titulo: string;
  dica?: string;
  rotuloDica?: string;
  acao?: ReactNode;
}) {
  return (
    <div className="max-w-7xl px-4 py-6 md:px-8">
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-14 text-center">
        <MessagesSquare className="mb-3 h-9 w-9 text-muted-foreground/50" />
        <p className="flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
          {titulo}
          {dica && <InfoDica rotulo={rotuloDica ?? 'Mais informações'}>{dica}</InfoDica>}
        </p>
        {acao && <div className="mt-4">{acao}</div>}
      </div>
    </div>
  );
}

export default function ConversasPage() {
  const { conversaId } = useParams<{ conversaId?: string }>();
  const { user } = useAuth();
  const { pode } = useAcesso();
  const qc = useQueryClient();
  const altura = useAteOFimDaJanela();

  // ── Quem sou eu na central ────────────────────────────────────────────────
  const acessoQ = useQuery({
    queryKey: chavesConversas.acesso(user?.id),
    enabled: !!user,
    queryFn: meuAcessoConversas,
    retry: naoInsistir,
  });
  const acesso = acessoQ.data;
  const empresa = acesso?.empresa_id ?? null;
  const administra = acesso?.nivel === 'administra';
  const podeVer = !!empresa && !!acesso && acesso.nivel !== 'nao_ve';

  useConversasAoVivo(empresa, podeVer);

  // ── O número ──────────────────────────────────────────────────────────────
  const numeroQ = useQuery({
    queryKey: chavesConversas.numero(empresa),
    enabled: podeVer,
    queryFn: buscarNumero,
    retry: naoInsistir,
    refetchInterval: RELER_O_NUMERO_MS,
  });
  const numero = numeroQ.data ?? null;

  // O número sumiu ou virou outro (alguém apagou a conexão, talvez em outra
  // tela): as conversas e mensagens foram junto, em cascata. A tela busca tudo
  // do buffet de novo em vez de mostrar o que não existe mais.
  const idDoNumero = numero?.id ?? null;
  const numeroAntes = useRef<string | null>(null);
  useEffect(() => {
    if (!numeroQ.isSuccess) return;
    const antes = numeroAntes.current;
    numeroAntes.current = idDoNumero;
    if (antes && antes !== idDoNumero) void qc.invalidateQueries({ queryKey: chavesConversas.doBuffet(empresa) });
  }, [idDoNumero, numeroQ.isSuccess, empresa, qc]);

  // O botão do número mora no cabeçalho do app (desktop). No celular a
  // própria lista e o estado vazio têm o botão.
  const [dialogo, setDialogo] = useState(false);
  // O robô do buffet (perfil e o que ele sabe): também só para quem administra.
  const [robo, setRobo] = useState(false);
  useSetHeaderActions(
    administra ? (
      <div className="flex items-center gap-2">
        <Button variant="outline" onClick={() => setRobo(true)}>
          <Bot className="h-4 w-4" />
          Robô do buffet
        </Button>
        <Button onClick={() => setDialogo(true)}>
          <Smartphone className="h-4 w-4" />
          WhatsApp do buffet
        </Button>
      </div>
    ) : null,
    [administra],
  );

  // ── A lista ───────────────────────────────────────────────────────────────
  const [filtro, setFiltro] = useEstadoPersistente<FiltroConversas>('conversas.filtro', 'todas');
  // A busca não fica guardada: é uma pergunta do momento.
  const [busca, setBusca] = useState('');
  const buscaAtrasada = useAtrasado(busca.trim(), ESPERA_DA_BUSCA_MS);

  // Número que nunca conectou: a tela mostra o convite para conectar, não a lista.
  const jaConectou = !!numero && (numero.status === 'conectado' || !!numero.telefone);

  // ── Os números do buffet (o filtro de número) ─────────────────────────────
  // Sem retry e sem aviso de erro: a função pode ainda não existir no banco, e
  // aí o buffet tem um número só. A lista não espera por ela: o padrão é o
  // número atual, que já veio com o número.
  const numerosQ = useQuery({
    queryKey: chavesConversas.numeros(empresa),
    enabled: podeVer && jaConectou,
    queryFn: numerosDoBuffet,
    retry: false,
  });
  // O que já veio vale mesmo quando a busca de novo falha (a rede voltando
  // depois de desbloquear o celular): no React Query a falha de fundo deixa
  // isError ligado e mantém o dado, e apagar o filtro aí trocava a lista
  // sozinha de número. Sem dado nenhum (a função ainda não existe), um número só.
  const filtroNumero = useMemo(
    () => filtroDeNumero(numerosQ.data ?? null, numero?.telefone),
    [numerosQ.data, numero?.telefone],
  );
  // O anterior escolhido não fica guardado: ao voltar, a tela abre no atual.
  const [numeroEscolhido, setNumeroEscolhido] = useState<string | null>(null);
  const telefoneDoBuffet = telefoneDaLista(filtroNumero, numeroEscolhido, numero?.telefone);
  const telefoneAtual = filtroNumero?.atual ?? numero?.telefone ?? null;

  const listaQ = useInfiniteQuery({
    queryKey: chavesConversas.lista(empresa, filtro, buscaAtrasada, telefoneDoBuffet),
    enabled: podeVer && jaConectou,
    queryFn: ({ pageParam }) => paginaDeConversas({
      telefoneDoBuffet, filtro, busca: buscaAtrasada, antesDe: pageParam,
    }),
    initialPageParam: null as CursorDeConversas | null,
    getNextPageParam: (ultima) => proximaPaginaDeConversas(ultima) ?? null,
  });
  const conversas = useMemo(() => semRepetir(listaQ.data?.pages ?? []), [listaQ.data]);

  // O número de cada aba: a aberta conta as linhas dela; as outras, o que
  // estiver no cache e em dia (nada de consulta a mais para contar).
  const roboLigado = !!numero?.robo_ligado;
  const outrasListas: Partial<Record<FiltroConversas, ListaCarregada>> = {};
  abasDaLista(roboLigado).forEach((aba) => {
    if (aba === filtro) return;
    const estado = qc.getQueryState<InfiniteData<ConversaComLeitura[]>>(
      chavesConversas.lista(empresa, aba, buscaAtrasada, telefoneDoBuffet),
    );
    const paginas = estado?.data?.pages;
    if (!paginas?.length || estado.isInvalidated) return;
    outrasListas[aba] = { conversas: semRepetir(paginas), temMais: !!proximaPaginaDeConversas(paginas[paginas.length - 1]) };
  });
  const contagem = contagemDasAbas(filtro, { conversas, temMais: !!listaQ.hasNextPage }, outrasListas);

  // ── O painel do contato ───────────────────────────────────────────────────
  // Tela larga: ao lado, aberto ou fechado pelo botão (lembrado). Abaixo
  // disso, por cima (tablet) ou como tela própria (celular), e trocar de
  // conversa fecha.
  const largo = useMedia(PAINEL_AO_LADO);
  const [painelAberto, setPainelAberto] = useEstadoPersistente('conversas.painel', true);
  const [contatoNaFrente, setContatoNaFrente] = useState(false);
  const idPainel = useId();
  const painelRef = useRef<HTMLElement>(null);
  // Outra conversa, ou a janela que alargou até o painel caber ao lado: o
  // painel por cima fecha.
  useEffect(() => { setContatoNaFrente(false); }, [conversaId, largo]);
  const painelVisivel = !!conversaId && (largo ? painelAberto : contatoNaFrente);
  const abrirPainel = () => (largo ? setPainelAberto(true) : setContatoNaFrente(true));
  const alternarPainel = () => (largo ? setPainelAberto((v) => !v) : setContatoNaFrente((v) => !v));
  const fecharPainel = () => (largo ? setPainelAberto(false) : setContatoNaFrente(false));

  // Por cima (tablet) ou como tela (celular): o foco vai para o painel ao
  // abrir e volta para onde estava ao fechar; Esc fecha (menos com uma janela
  // ou um "i" aberto, que fecham primeiro).
  const naFrente = painelVisivel && !largo;
  useEffect(() => {
    if (!naFrente) return;
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    painelRef.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector(ALGO_POR_CIMA)) return;
      setContatoNaFrente(false);
    };
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('keydown', esc);
      if (antes?.isConnected) antes.focus({ preventScroll: true });
    };
  }, [naFrente]);

  // As fotos dos contatos: o servidor busca pelo número conectado. Religando
  // não: com o socket fechado a Evolution responde "sem foto" para todas, e
  // elas ficariam com as iniciais por 24 horas.
  const { fotoFalhou } = useFotosDasConversas(
    empresa, numero?.status === 'conectado' && !reconectando(numero), conversas,
  );

  // "Não lidas" filtra na tela (o banco só pré-filtra): a página inteira pode
  // estar lida e as não lidas ficarem mais para trás. A lista busca sozinha
  // mais algumas páginas antes de sobrar só o botão.
  const semNaoLida = filtro === 'nao_lidas' && !conversas.some(naoLida);
  const paginas = listaQ.data?.pages.length ?? 0;
  useEffect(() => {
    if (!semNaoLida || !listaQ.hasNextPage || listaQ.isFetchingNextPage || listaQ.isError) return;
    if (paginas >= PAGINAS_ATRAS_DE_NAO_LIDA) return;
    void listaQ.fetchNextPage();
  }, [semNaoLida, paginas, listaQ.hasNextPage, listaQ.isFetchingNextPage, listaQ.isError, listaQ]);

  const dialogoDoNumero = administra && empresa ? (
    <DialogoDoNumero
      aberto={dialogo}
      onFechar={() => setDialogo(false)}
      empresa={empresa}
      numero={numero}
      ehDono={!!acesso?.eh_dono}
    />
  ) : null;
  const dialogoDoRobo = administra && empresa ? (
    <RoboDoBuffet aberto={robo} onFechar={() => setRobo(false)} empresa={empresa} />
  ) : null;

  // ── Estados da página inteira ─────────────────────────────────────────────
  // A página inteira vira aviso só quando não há dado nenhum. A nova busca que
  // falha em segundo plano (a rede voltando depois de desbloquear o celular)
  // mantém o que já estava na tela, e a lista avisa pequeno.
  const carregandoPagina = acessoQ.isLoading || (podeVer && numeroQ.isLoading);
  const erro = (acessoQ.data === undefined ? acessoQ.error : null)
    ?? (podeVer && numeroQ.data === undefined ? numeroQ.error : null);
  const erroDeFundo = listaQ.error ?? numeroQ.error ?? acessoQ.error;
  // A caixa de entrada usa a largura toda; os avisos ficam na coluna de sempre.
  useSetTelaLarga(!carregandoPagina && !erro && podeVer && jaConectou);

  if (carregandoPagina) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (erro) {
    return centralIndisponivel(erro) ? (
      <Aviso
        titulo="A central de conversas ainda não está disponível"
        rotuloDica="Sobre a central de conversas"
        dica="A parte do servidor ainda não foi ligada neste ambiente. Fale com a Regra 3."
      />
    ) : (
      <Aviso
        titulo={mensagemDoErro(erro)}
        acao={<Button variant="outline" onClick={() => { void acessoQ.refetch(); void numeroQ.refetch(); }}>Tentar de novo</Button>}
      />
    );
  }

  if (!podeVer) {
    return (
      <Aviso
        titulo="Você não vê as conversas do WhatsApp"
        rotuloDica="Como liberar"
        dica="Peça a quem administra a equipe para liberar o seu nível em Configurações, Minha equipe."
      />
    );
  }

  if (!jaConectou) {
    return (
      <>
        {administra ? (
          <Aviso
            titulo="Conecte o WhatsApp do buffet"
            rotuloDica="Sobre conectar o WhatsApp"
            dica="Com o número conectado, as conversas do buffet aparecem aqui ao vivo, inclusive o que a equipe responde pelo celular."
            acao={(
              <Button onClick={() => setDialogo(true)}>
                <Smartphone className="h-4 w-4" />
                {numero?.status === 'aguardando_qr' ? 'Continuar a conexão' : 'Conectar o WhatsApp'}
              </Button>
            )}
          />
        ) : (
          <Aviso
            titulo="O WhatsApp do buffet ainda não foi conectado"
            rotuloDica="Como conectar"
            dica="Peça a quem administra a equipe para conectar em Conversas."
          />
        )}
        {dialogoDoNumero}
        {dialogoDoRobo}
      </>
    );
  }

  // ── A central ─────────────────────────────────────────────────────────────
  return (
    // Da posição da central até o fim da janela (useAteOFimDaJanela); a classe
    // é a conta de antes da medida (a barra fixa do topo tem 56px no celular e
    // no tablet, 44px a partir de 1024px). Sem margens nem cartão: a lista, a
    // conversa e o painel rolam por dentro, a página não.
    <div
      ref={altura.ref}
      style={altura.estilo}
      className="relative flex h-[calc(100dvh-3.5rem)] min-h-0 overflow-hidden bg-background lg:h-[calc(100dvh-2.75rem)]"
    >
      <ListaDeConversas
        className={cn(
          'w-full min-w-0 md:w-[300px] md:shrink-0 md:border-r md:border-border xl:w-[320px]',
          conversaId && 'hidden md:flex',
        )}
        oculta={!!conversaId}
        conversas={conversas}
        selecionada={conversaId ?? null}
        numero={numero}
        filtroDeNumero={filtroNumero}
        telefoneEscolhido={numeroEscolhido}
        onNumero={setNumeroEscolhido}
        filtro={filtro}
        onFiltro={setFiltro}
        busca={busca}
        onBusca={setBusca}
        carregando={listaQ.isLoading}
        erro={erroDeFundo ? mensagemDoErro(erroDeFundo) : null}
        temMais={!!listaQ.hasNextPage}
        carregandoMais={listaQ.isFetchingNextPage}
        onCarregarMais={() => void listaQ.fetchNextPage()}
        onAbrirNumero={administra ? () => setDialogo(true) : undefined}
        onFotoFalhou={fotoFalhou}
        contagem={contagem}
      />
      {/* A conversa: no celular toma a tela (e some com o contato na frente). */}
      <section
        className={cn('min-h-0 min-w-0 flex-1 flex-col', conversaId && !contatoNaFrente ? 'flex' : 'hidden md:flex')}
      >
        {conversaId && empresa ? (
          <ConversaAberta
            key={conversaId}
            empresa={empresa}
            conversaId={conversaId}
            podeVerCliente={pode('crm')}
            telefoneAtual={telefoneAtual}
            onFotoFalhou={fotoFalhou}
            roboLigado={roboLigado}
            onAbrirPainel={abrirPainel}
            onAlternarPainel={alternarPainel}
            painelVisivel={painelVisivel}
            idPainel={idPainel}
            aVista={!contatoNaFrente}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-muted/30 px-6 text-center">
            <MessagesSquare className="h-9 w-9 text-muted-foreground/40" />
            <p className="text-[13.5px] font-medium text-muted-foreground">Escolha uma conversa para ler</p>
          </div>
        )}
      </section>

      {/* Tablet: o fundo por cima da lista e da conversa; tocar nele fecha o painel. */}
      {naFrente && (
        <div
          aria-hidden="true"
          onClick={() => setContatoNaFrente(false)}
          className="absolute inset-0 z-10 hidden bg-foreground/15 md:block"
        />
      )}

      {/* O contato: ao lado na tela larga; por cima no tablet; tela própria no celular. */}
      {painelVisivel && conversaId && empresa && (
        <aside
          ref={painelRef}
          id={idPainel}
          tabIndex={-1}
          aria-label="Dados do contato"
          className={cn(
            'flex min-h-0 flex-col bg-background outline-none',
            largo
              ? 'w-[340px] shrink-0 border-l border-border'
              : 'w-full md:absolute md:inset-y-0 md:right-0 md:z-20 md:w-[340px] md:border-l md:border-border md:shadow-xl',
          )}
        >
          <PainelDoContato
            key={conversaId}
            empresa={empresa}
            conversaId={conversaId}
            podeVerCliente={pode('crm')}
            telefoneAtual={telefoneAtual}
            roboLigado={roboLigado}
            onFechar={fecharPainel}
            onFotoFalhou={fotoFalhou}
          />
        </aside>
      )}
      {dialogoDoNumero}
      {dialogoDoRobo}
    </div>
  );
}
