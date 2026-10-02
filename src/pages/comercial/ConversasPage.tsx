// Comercial > Conversas: o espelho do WhatsApp do buffet (marco 1 da central).
//
// Fica FORA da casca do CRM de propósito: lá o admin escolhe "Todos os
// buffets" e edita qualquer buffet, e conversa de cliente não tem esse
// caminho. Aqui cada pessoa vê só o próprio buffet, e só se o nível dela nas
// conversas deixar (o dono define em Minha equipe).
//
// No desktop são duas colunas: a lista à esquerda e a conversa à direita. No
// celular a lista toma a tela e tocar numa conversa abre ela em tela cheia;
// quem manda é a URL (/comercial/conversas/:conversaId), então o voltar do
// aparelho volta para a lista e o link de uma conversa abre ela direto.
//
// O buffet troca de número quando quiser (01/10/2026). A lista mostra as
// conversas do número atual; quem já trocou ganha o filtro de número com os
// anteriores. A função que lista os números pode ainda não existir no banco:
// o erro dela vale como "um número só", e a lista segue no número atual.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessagesSquare, Smartphone } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAcesso } from '@/hooks/use-acesso';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useConversasAoVivo } from '@/hooks/use-conversas-ao-vivo';
import { useFotosDasConversas } from '@/hooks/use-fotos-das-conversas';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import ListaDeConversas from '@/components/conversas/ListaDeConversas';
import ConversaAberta from '@/components/conversas/ConversaAberta';
import DialogoDoNumero from '@/components/conversas/DialogoDoNumero';
import { cn } from '@/lib/utils';
import {
  buscarNumero, centralIndisponivel, chavesConversas, filtroDeNumero, meuAcessoConversas, mensagemDoErro,
  naoLida, numerosDoBuffet, paginaDeConversas, proximaPaginaDeConversas, reconectando, telefoneDaLista,
  type CursorDeConversas, type FiltroConversas,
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
  useSetHeaderActions(
    administra ? (
      <Button onClick={() => setDialogo(true)}>
        <Smartphone className="h-4 w-4" />
        WhatsApp do buffet
      </Button>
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
  const conversas = useMemo(() => {
    const vistas = new Set<string>();
    return (listaQ.data?.pages ?? []).flat().filter((c) => {
      if (vistas.has(c.id)) return false;
      vistas.add(c.id);
      return true;
    });
  }, [listaQ.data]);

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

  // ── Estados da página inteira ─────────────────────────────────────────────
  if (acessoQ.isLoading || (podeVer && numeroQ.isLoading)) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  // A página inteira vira aviso só quando não há dado nenhum. A nova busca que
  // falha em segundo plano (a rede voltando depois de desbloquear o celular)
  // mantém o que já estava na tela, e a lista avisa pequeno.
  const erro = (acessoQ.data === undefined ? acessoQ.error : null)
    ?? (podeVer && numeroQ.data === undefined ? numeroQ.error : null);
  const erroDeFundo = listaQ.error ?? numeroQ.error ?? acessoQ.error;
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
      </>
    );
  }

  // ── A central ─────────────────────────────────────────────────────────────
  return (
    // Da posição da central até o fim da janela (useAteOFimDaJanela); a classe
    // é a conta de antes da medida (a barra fixa do topo tem 56px no celular e
    // 44px no desktop). A lista e a conversa rolam por dentro, a página não.
    <div
      ref={altura.ref}
      style={altura.estilo}
      className="h-[calc(100dvh-3.5rem)] max-w-7xl md:px-8 md:py-4 lg:h-[calc(100dvh-2.75rem)]"
    >
      <div className="flex h-full min-h-0 overflow-hidden bg-background md:rounded-xl md:border md:border-border">
        <ListaDeConversas
          className={cn('w-full lg:w-[360px] lg:shrink-0 lg:border-r lg:border-border', conversaId && 'hidden lg:flex')}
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
        />
        <section className={cn('min-w-0 flex-1 flex-col', conversaId ? 'flex' : 'hidden lg:flex')}>
          {conversaId && empresa ? (
            <ConversaAberta
              key={conversaId}
              empresa={empresa}
              conversaId={conversaId}
              podeVerCliente={pode('crm')}
              telefoneAtual={telefoneAtual}
              onFotoFalhou={fotoFalhou}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 bg-muted/30 px-6 text-center">
              <MessagesSquare className="h-10 w-10 text-muted-foreground/40" />
              <p className="text-[13.5px] text-muted-foreground">Escolha uma conversa para ler</p>
            </div>
          )}
        </section>
      </div>
      {dialogoDoNumero}
    </div>
  );
}
