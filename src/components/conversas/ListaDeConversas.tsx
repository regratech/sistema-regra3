// A coluna das conversas, no desenho do Chatwoot: um cabeçalho enxuto (o
// WhatsApp do buffet e o status do número), a busca, as abas com o número de
// cada uma e a lista.
//
// Cada linha é um link para /comercial/conversas/:id: no computador a
// conversa abre ao lado, no celular ela toma a tela (quem troca é a rota, e o
// voltar do aparelho volta para a lista). A linha mostra a foto do contato
// (ou as iniciais), o nome que o WhatsApp mandou (ou o telefone), a hora
// curta, o ícone de quem mandou a última (cliente, equipe ou robô), a prévia,
// o selo "Cliente" quando o contato já é um cliente do buffet e o círculo de
// não lida, com o número de mensagens quando o banco conta (99+ acima de
// 99). A conversa aberta ganha a barra na cor da marca à esquerda.
//
// As abas são os filtros de sempre (opcoesDoFiltro): "Todas", "Não lidas" e,
// só com o robô ligado, as do estado. O número de cada aba sai do que já está
// carregado (contagemDasAbas): nenhuma consulta a mais para contar.
//
// O buffet que já trocou de número ganha o filtro de número: a lista mostra
// as conversas do número atual e as dos anteriores ficam guardadas ali. Com
// um número só o filtro nem aparece.
//
// Só apresenta: a página busca, filtra no banco e passa as linhas prontas.
import { useRef, type ComponentType } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowDownLeft, BarChart3, Bot, Contact, FileText, Headset, Image, Loader2, MapPin, MessageCircle, MessagesSquare,
  Mic, Settings2, Sticker, Video,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica from '@/components/InfoDica';
import AvatarDoContato from '@/components/conversas/AvatarDoContato';
import { SeloCliente } from '@/components/conversas/PecasDoContato';
import StatusDoNumero from '@/components/conversas/StatusDoNumero';
import { useRolagemGuardada } from '@/hooks/use-rolagem-guardada';
import {
  ROTULO_CURTO_DO_FILTRO, abasDaLista, contagemDasAbas, horaCurta, naoLida, nomeDaConversa, numeroDoCirculo,
  opcoesDoFiltro, quemMandouAUltima, tipoDaPrevia,
  type ConversaComLeitura, type FiltroConversas, type FiltroDeNumero, type NumeroWhatsApp, type TipoMensagem,
} from '@/lib/conversas';

const ICONE_DA_PREVIA: Partial<Record<TipoMensagem, ComponentType<{ className?: string }>>> = {
  audio: Mic,
  imagem: Image,
  documento: FileText,
  video: Video,
  figurinha: Sticker,
  localizacao: MapPin,
  contato: Contact,
  enquete: BarChart3,
};

/** O ícone de quem mandou a última mensagem; sem certeza, nenhum. */
function QuemMandou({ c, roboLigado }: { c: ConversaComLeitura; roboLigado: boolean }) {
  const quem = quemMandouAUltima(c, roboLigado);
  if (quem === 'cliente') {
    return <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground" role="img" aria-label="Do cliente" />;
  }
  if (quem === 'equipe') {
    return <Headset className="h-3.5 w-3.5 shrink-0 text-muted-foreground" role="img" aria-label="Da equipe" />;
  }
  if (quem === 'robo') return <Bot className="h-3.5 w-3.5 shrink-0 text-primary" role="img" aria-label="Do robô" />;
  return null;
}

function Linha({
  c, ativa, trocar, veioDaLista, agora, roboLigado, onFotoFalhou,
}: {
  c: ConversaComLeitura;
  ativa: boolean;
  /** Já há uma conversa aberta (ao lado, no desktop): trocar de conversa não empilha o histórico. */
  trocar: boolean;
  /** A conversa aberta agora veio da lista (a troca guarda a marca de quem ela substitui). */
  veioDaLista: boolean;
  agora?: Date;
  roboLigado: boolean;
  onFotoFalhou?: (conversaId: string) => void;
}) {
  const nome = nomeDaConversa(c);
  const nl = naoLida(c);
  const qtd = c.nao_lidas ?? 0;
  const IconePrevia = (() => {
    const tipo = tipoDaPrevia(c.ultima_mensagem_previa);
    return tipo ? ICONE_DA_PREVIA[tipo] : undefined;
  })();

  return (
    <Link
      to={`/comercial/conversas/${c.id}`}
      // A seta de voltar da conversa (celular) usa esta marca: veio da lista,
      // então voltar é o voltar do navegador, sem empilhar outra lista.
      state={{ daLista: trocar ? veioDaLista : true }}
      replace={trocar}
      aria-current={ativa ? 'page' : undefined}
      data-nao-lida={nl || undefined}
      className={cn(
        'relative flex items-start gap-2.5 border-b border-border/60 px-3 py-2 transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40',
        ativa ? 'bg-primary/10' : 'hover:bg-muted/60',
      )}
    >
      {ativa && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-primary" />}
      <AvatarDoContato
        conversa={c}
        className="mt-0.5"
        onFotoFalhou={onFotoFalhou ? () => onFotoFalhou(c.id) : undefined}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span
            className={cn('min-w-0 flex-1 truncate text-[13.5px] leading-snug text-foreground', nl ? 'font-bold' : 'font-medium')}
            title={nome}
          >
            {nome}
          </span>
          <span className={cn('shrink-0 whitespace-nowrap text-[11px]', nl ? 'font-semibold text-primary' : 'text-muted-foreground')}>
            {horaCurta(c.ultima_mensagem_em, agora)}
          </span>
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5">
          <QuemMandou c={c} roboLigado={roboLigado} />
          {IconePrevia && <IconePrevia className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
          <span className={cn('min-w-0 flex-1 truncate text-[12.5px] leading-snug', nl ? 'font-medium text-foreground' : 'text-muted-foreground')}>
            {c.ultima_mensagem_previa ?? ''}
          </span>
          {c.cliente_id && <SeloCliente />}
          {/* Com a contagem do banco, o número no círculo; sem ela (a função
              ainda não existe ou falhou), só o círculo, como antes. */}
          {nl && (qtd > 0 ? (
            <span
              className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[10.5px] font-bold tabular-nums leading-none text-primary-foreground"
              role="img"
              aria-label={qtd === 1 ? '1 mensagem não lida' : `${numeroDoCirculo(qtd)} mensagens não lidas`}
              title={qtd === 1 ? '1 mensagem não lida' : `${numeroDoCirculo(qtd)} mensagens não lidas`}
            >
              {numeroDoCirculo(qtd)}
            </span>
          ) : (
            <span
              className="h-[10px] w-[10px] shrink-0 rounded-full bg-primary ring-2 ring-primary/20"
              role="img"
              aria-label="Não lida"
              title="Não lida"
            />
          ))}
        </span>
      </span>
    </Link>
  );
}

export default function ListaDeConversas({
  conversas, selecionada, numero, filtroDeNumero = null, telefoneEscolhido = null, onNumero,
  filtro, onFiltro, busca, onBusca,
  carregando = false, erro = null, temMais = false, carregandoMais = false, onCarregarMais,
  onAbrirNumero, onFotoFalhou, oculta = false, agora, contagem, className,
}: {
  conversas: ConversaComLeitura[];
  selecionada?: string | null;
  numero: NumeroWhatsApp | null | undefined;
  /** As opções do filtro de número; null quando o buffet só usou um número. */
  filtroDeNumero?: FiltroDeNumero | null;
  /** O número anterior escolhido no filtro (null: o atual). */
  telefoneEscolhido?: string | null;
  onNumero?: (telefone: string | null) => void;
  filtro: FiltroConversas;
  onFiltro: (filtro: FiltroConversas) => void;
  busca: string;
  onBusca: (busca: string) => void;
  carregando?: boolean;
  erro?: string | null;
  temMais?: boolean;
  carregandoMais?: boolean;
  onCarregarMais?: () => void;
  /** Só para quem administra: abre o diálogo do número. */
  onAbrirNumero?: () => void;
  /** A foto de uma linha não carregou (o endereço venceu): a página pede outra. */
  onFotoFalhou?: (conversaId: string) => void;
  /** No celular, com a conversa aberta, a lista fica escondida (display none). */
  oculta?: boolean;
  /** Relógio da hora curta (os testes fixam). */
  agora?: Date;
  /**
   * O número de cada aba, quando a página sabe de outras listas no cache
   * (contagemDasAbas). Sem ele, a lista conta só o que tem na mão.
   */
  contagem?: Partial<Record<FiltroConversas, string>>;
  className?: string;
}) {
  const location = useLocation();
  const veioDaLista = !!(location.state as { daLista?: boolean } | null)?.daLista;
  // "Não lidas" compara a última mensagem do cliente com a leitura da pessoa:
  // o banco só pré-filtra, a conta final é aqui.
  const visiveis = filtro === 'nao_lidas' ? conversas.filter(naoLida) : conversas;
  // O número anterior escolhido só vale enquanto ele está entre as opções.
  const numeroAnterior = filtroDeNumero && telefoneEscolhido
    && filtroDeNumero.anteriores.some((o) => o.value === telefoneEscolhido)
    ? telefoneEscolhido : null;
  const filtrando = filtro !== 'todas' || !!busca.trim() || !!numeroAnterior;

  // O contêiner escondido com display none perde a rolagem no Chrome e no
  // Safari: quem rolou até a centésima conversa, abriu e voltou caía no topo.
  // A posição fica guardada enquanto a lista está à mostra e volta quando ela
  // reaparece.
  const rolagem = useRef<HTMLDivElement>(null);
  const aoRolar = useRolagemGuardada(rolagem, !oculta);

  const roboLigado = !!numero?.robo_ligado;
  const titulos = new Map(opcoesDoFiltro(roboLigado).map((o) => [o.value, o.label]));
  const abas = abasDaLista(roboLigado);
  const numeros = contagem ?? contagemDasAbas(filtro, { conversas, temMais });

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="shrink-0 border-b border-border">
        <div className="flex items-center gap-2 px-2.5 pt-2">
          {/* O WhatsApp do buffet e como o número está. */}
          <span
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success/15 text-success"
          >
            <MessageCircle className="h-4 w-4" />
          </span>
          <StatusDoNumero numero={numero} onClick={onAbrirNumero} className="min-w-0" />
          {/* Sem a barra de cima (celular e tablet), o botão do número mora aqui. */}
          {onAbrirNumero && (
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto h-8 w-8 shrink-0 lg:hidden"
              title="WhatsApp do buffet"
              aria-label="WhatsApp do buffet"
              onClick={onAbrirNumero}
            >
              <Settings2 className="h-4 w-4" />
            </Button>
          )}
        </div>
        {/* De qual número são as conversas. Só para quem já trocou de número:
            o padrão (o "todos" do dropdown) é o atual. */}
        {filtroDeNumero && (
          <div className="flex items-center gap-1.5 px-2.5 pt-2">
            <FiltroDropdown
              opcoes={filtroDeNumero.anteriores}
              valores={numeroAnterior ? [numeroAnterior] : []}
              onChange={(v) => onNumero?.(v[0] ?? null)}
              rotuloTodos={filtroDeNumero.rotuloAtual}
              title="Escolher o número do buffet"
              className="min-w-0 flex-1"
            />
            <InfoDica compacto rotulo="Sobre os números do buffet">
              Cada número tem as suas conversas, sem misturar. As do número anterior continuam guardadas aqui.
            </InfoDica>
          </div>
        )}
        <div className="px-2.5 pt-2">
          <CampoBusca
            value={busca}
            onChange={onBusca}
            placeholder="Buscar nome ou telefone"
            className="[&_input]:h-9 [&_input]:text-[13px]"
            maxLength={60}
          />
        </div>
        {/* As abas do Chatwoot com os filtros de sempre. Rolam de lado se não couberem. */}
        <div
          role="group"
          aria-label="Filtrar as conversas"
          className={cn(
            'mt-1 flex overflow-x-auto px-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
            // Com o robô são cinco abas e elas não cabem em 300px: a borda
            // esmaece para mostrar que há mais ao lado.
            abas.length > 3 && '[mask-image:linear-gradient(to_right,black_85%,transparent)]',
          )}
        >
          {abas.map((aba) => {
            const ativa = filtro === aba;
            const n = numeros[aba];
            return (
              <button
                key={aba}
                type="button"
                aria-pressed={ativa}
                title={titulos.get(aba) ?? 'Todas as conversas'}
                onClick={() => onFiltro(aba)}
                className={cn(
                  '-mb-px inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-1.5 text-[12.5px] font-semibold transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40',
                  ativa ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {ROTULO_CURTO_DO_FILTRO[aba]}
                {n !== undefined && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[10.5px] font-semibold tabular-nums leading-4',
                      ativa ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div ref={rolagem} onScroll={aoRolar} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {carregando ? (
          <div className="space-y-1 p-3" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-3 py-2">
                <div className="h-10 w-10 animate-pulse rounded-full bg-muted" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-2/5 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : erro && conversas.length === 0 ? (
          <p className="m-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[13px] text-destructive">
            {erro}
          </p>
        ) : visiveis.length === 0 && !temMais ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <MessagesSquare className="mb-3 h-9 w-9 text-muted-foreground/50" />
            <p className="text-[14px] font-semibold text-foreground">
              {filtrando ? 'Nenhuma conversa com esses filtros' : 'Nenhuma conversa ainda'}
            </p>
            <p className="mt-1 max-w-xs text-[12.5px] text-muted-foreground">
              {filtrando
                ? 'Ajuste a busca ou o filtro.'
                : 'As conversas aparecem aqui quando alguém escrever para o número do buffet.'}
            </p>
          </div>
        ) : (
          <>
            {/* A busca de novo falhou, mas o que já estava carregado continua à mostra. */}
            {erro && (
              <p role="status" className="mx-3 mt-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[12.5px] text-foreground">
                {erro} A lista mostra o que já estava carregado.
              </p>
            )}
            {/* "Não lidas" filtra na tela: a página carregada pode estar toda lida. */}
            {visiveis.length === 0 && (
              <p className="px-6 pt-8 text-center text-[13px] text-muted-foreground">
                Nenhuma não lida entre as mais recentes
              </p>
            )}
            <ul>
              {visiveis.map((c) => (
                <li key={c.id}>
                  <Linha
                    c={c}
                    ativa={c.id === selecionada}
                    trocar={!!selecionada}
                    veioDaLista={veioDaLista}
                    agora={agora}
                    roboLigado={roboLigado}
                    onFotoFalhou={onFotoFalhou}
                  />
                </li>
              ))}
            </ul>
            {temMais && (
              <div className="p-3">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={onCarregarMais}
                  disabled={carregandoMais}
                >
                  {carregandoMais && <Loader2 className="h-4 w-4 animate-spin" />}
                  {carregandoMais ? 'Carregando…' : 'Carregar mais'}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
