import { useQuery } from '@tanstack/react-query';
import { Car, ChevronLeft, ChevronRight, Loader2, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useSetTelaLarga } from '@/contexts/HeaderActionsContext';
import { chamarRepositorio, chavesDasEncomendas, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { perguntaVeiculo } from '@/encomendas/dominio/atribuicao';
import { ehRetirada, MENSAGEM_AGUARDANDO_CONFIRMACAO, podeMudarEntrega, SITUACOES_DA_ENTREGA, type Pedido, type SituacaoDaEntrega } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { AtribuirEntrega } from '../pedido/atribuir-entrega';
import { useEntregadores, useVeiculos } from '../pedido/dados';
import { EscolherVeiculo } from '../pedido/escolher-veiculo';
import { Alerta } from '../pedidos/alerta';
import { motivoDaFalha } from '../pedidos/regras';
import { CartaoDaEntrega } from './cartao-da-entrega';
import { JanelaDeVeiculos } from './janela-de-veiculos';
import { useMudarEntrega } from './usar-mudar-entrega';

/** Os entregadores se cadastram em Configurações do Encomendas, até a parte 7 trazer essa tela para o Regra+. */
const ENDERECO_DOS_ENTREGADORES = 'https://menu.festasalva.com.br/adm/configuracoes';

/** Sombras nas bordas do quadro quando há mais colunas para o lado (só quando ele precisa rolar). */
function useSombrasDaRolagem() {
  const ref = useRef<HTMLDivElement>(null);
  const [sombras, setSombras] = useState({ esquerda: false, direita: false });
  const medir = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const esquerda = el.scrollLeft > 1;
    const direita = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setSombras((s) => (s.esquerda === esquerda && s.direita === direita ? s : { esquerda, direita }));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [medir]);
  return { ref, sombras, medir };
}

const SETA_DA_COLUNA =
  'grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border/80 bg-card text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';

/**
 * `/encomendas/entregas`: um quadro com uma coluna por situação da entrega; o pedido anda pelas setas ou arrastando.
 * Colunas fluidas que dividem o espaço; no celular, uma coluna por vez (pílulas com a contagem e setas); quando ainda
 * precisa rolar, a barra fina fica só dentro do quadro. O botão Veículos abre o cadastro dos veículos (os entregadores
 * ficam em Configurações). O papel de leitura vê o quadro, sem arrastar, sem setas e sem trocar quem leva nem o veículo.
 */
export function QuadroDeEntregas() {
  // o quadro de cinco colunas pede a largura toda, como o do funil
  useSetTelaLarga(true);
  const papel = usePapelNasEncomendas();
  // sem o papel (ainda chegando) ou de leitura: nada que grava
  const podeMexer = papel === 'adm';
  const lista = useQuery({ queryKey: chavesDasEncomendas.pedidos, queryFn: () => chamarRepositorio<Pedido[]>('pedidos', 'listar') });
  const mover = useMudarEntrega();
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<SituacaoDaEntrega | null>(null);
  const veiculos = useVeiculos();
  const entregadores = useEntregadores();
  // Pedido com a janela "Quem leva a entrega?" aberta.
  const [atribuindo, setAtribuindo] = useState<Pedido | null>(null);
  // Pedido que vai para "Em transporte" esperando a escolha do veículo.
  const [indoParaTransporte, setIndoParaTransporte] = useState<Pedido | null>(null);
  // Recusa curta de um movimento (pagamento ainda não confirmado).
  const [aviso, setAviso] = useState('');
  // No celular: a coluna que aparece.
  const [visivel, setVisivel] = useState(0);
  const { ref: quadro, sombras, medir } = useSombrasDaRolagem();
  // As pílulas rolam só para o lado, dentro do próprio contêiner, e só quando a coluna visível muda (nunca a página).
  const pilulas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = pilulas.current;
    const pilula = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !pilula) return;
    const centro = pilula.offsetLeft - el.offsetLeft - (el.clientWidth - pilula.offsetWidth) / 2;
    el.scrollTo?.({ left: Math.max(0, centro), behavior: 'smooth' });
  }, [visivel]);
  // O cadastro de veículos abre pelo botão (ou pelo endereço ?veiculos=1, que as outras telas usam em seus links).
  const [busca, setBusca] = useSearchParams();
  const veiculosAberto = busca.get('veiculos') === '1';
  const mudarVeiculos = (aberto: boolean) =>
    setBusca(
      (b) => {
        const nova = new URLSearchParams(b);
        if (aberto) nova.set('veiculos', '1');
        else nova.delete('veiculos');
        return nova;
      },
      { replace: true },
    );

  function moverPara(id: string, situacao: SituacaoDaEntrega) {
    if (!podeMexer) return;
    const p = lista.data?.find((x) => x.id === id);
    if (!p || p.situacaoDaEntrega === situacao) return;
    // O preparo só começa com o pagamento confirmado: antes disso o pedido fica em "A preparar".
    if (!podeMudarEntrega(p, situacao)) return setAviso(emFrase(MENSAGEM_AGUARDANDO_CONFIRMACAO));
    setAviso('');
    // Para "Em transporte" pergunta o veículo, a não ser que o pedido já tenha um que existe no cadastro.
    // Com a atribuição de hoje (entregador particular ou serviço de entrega) o veículo já vem dela: não pergunta.
    // Na retirada (Pronto para retirada) não há veículo: não pergunta.
    const temVeiculo = !!p.veiculoId && !!veiculos.data?.some((v) => v.id === p.veiculoId);
    if (situacao === 'Em transporte' && !ehRetirada(p) && !temVeiculo && perguntaVeiculo(p.atribuicao)) return setIndoParaTransporte(p);
    mover.mutate({ id, situacao });
  }

  const ativos = (lista.data ?? []).filter((p) => !p.excluidoEm && !p.cancelamento);
  const colunas = SITUACOES_DA_ENTREGA.map((situacao) => ({ situacao, pedidos: ativos.filter((p) => p.situacaoDaEntrega === situacao) }));

  return (
    <>
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        {podeMexer && (
          <Button asChild variant="outline">
            <a href={ENDERECO_DOS_ENTREGADORES} target="_blank" rel="noopener noreferrer">
              <Users aria-hidden />
              Entregadores
            </a>
          </Button>
        )}
        <Button variant="outline" onClick={() => mudarVeiculos(true)}>
          <Car aria-hidden />
          Veículos
        </Button>
      </div>
      {aviso && <Alerta className="border-warning/40 bg-warning/10 text-foreground">{aviso}</Alerta>}
      {mover.isError && <Alerta>{motivoDaFalha(mover.error)}</Alerta>}
      {lista.isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      ) : lista.isError ? (
        <Alerta>Não foi possível carregar os pedidos.</Alerta>
      ) : (
        <>
          {/* celular: escolhe a coluna */}
          <div className="mb-3 flex items-center gap-2 md:hidden">
            <button type="button" className={SETA_DA_COLUNA} aria-label="Coluna anterior" disabled={visivel === 0} onClick={() => setVisivel((v) => Math.max(0, v - 1))}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <div ref={pilulas} role="group" aria-label="Colunas" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {colunas.map((c, indice) => {
                const escolhida = indice === visivel;
                return (
                  <button
                    key={c.situacao}
                    type="button"
                    aria-pressed={escolhida}
                    onClick={() => setVisivel(indice)}
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      escolhida ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {emFrase(c.situacao)}
                    <span className={cn('rounded-full px-1.5 text-[11px] tabular-nums', escolhida ? 'bg-primary-foreground/20' : 'bg-muted')}>{c.pedidos.length}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className={SETA_DA_COLUNA}
              aria-label="Próxima coluna"
              disabled={visivel === colunas.length - 1}
              onClick={() => setVisivel((v) => Math.min(colunas.length - 1, v + 1))}
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>

          <div className="relative">
            {sombras.esquerda && <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-foreground/10 to-transparent" />}
            {sombras.direita && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-foreground/10 to-transparent" />}
            {/* o quadro rola para o lado só aqui dentro (barra fina), nunca a página */}
            <div
              data-quadro
              ref={quadro}
              onScroll={medir}
              className="overflow-x-auto pb-3 [scrollbar-width:thin] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar]:h-1.5"
            >
              <div className="grid gap-3 md:grid-cols-[repeat(5,minmax(200px,1fr))]">
                {colunas.map(({ situacao, pedidos: daColuna }, indice) => (
                  <section
                    key={situacao}
                    aria-labelledby={`coluna-${indice}`}
                    onDragOver={(e) => {
                      if (!arrastando) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      setAlvo(situacao);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAlvo((a) => (a === situacao ? null : a));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData('text/plain') || arrastando;
                      setAlvo(null);
                      setArrastando(null);
                      if (id && !mover.isPending) moverPara(id, situacao);
                    }}
                    className={cn(
                      'min-h-48 min-w-0 flex-col gap-3 rounded-xl border border-border/70 bg-muted/50 p-2.5 transition-colors md:flex',
                      indice === visivel ? 'flex' : 'hidden',
                      alvo === situacao && 'border-primary bg-accent/60',
                    )}
                  >
                    <header className="flex items-center justify-between gap-2 px-1">
                      <h2 id={`coluna-${indice}`} className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {emFrase(situacao)}
                      </h2>
                      <span className="rounded-full bg-background px-2 text-[12px] font-semibold tabular-nums text-muted-foreground">{daColuna.length}</span>
                    </header>
                    <ul className="grid gap-2">
                      {daColuna.map((p) => (
                        <CartaoDaEntrega
                          key={p.id}
                          pedido={p}
                          indice={indice}
                          ocupado={mover.isPending}
                          podeMexer={podeMexer}
                          veiculos={veiculos.data}
                          entregadores={entregadores.data}
                          aoAtribuir={() => setAtribuindo(p)}
                          aoMover={(s) => moverPara(p.id, s)}
                          aoTrocarVeiculo={(veiculoId) => mover.mutate({ id: p.id, veiculoId })}
                          aoArrastar={setArrastando}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
      <EscolherVeiculo
        aberta={!!indoParaTransporte}
        atual={indoParaTransporte?.veiculoId}
        aoCancelar={() => setIndoParaTransporte(null)}
        aoEscolher={(veiculoId) => {
          if (indoParaTransporte) mover.mutate({ id: indoParaTransporte.id, situacao: 'Em transporte', veiculoId });
          setIndoParaTransporte(null);
        }}
      />
      <AtribuirEntrega pedido={atribuindo} aoFechar={() => setAtribuindo(null)} />
      <JanelaDeVeiculos aberta={veiculosAberto} aoMudar={mudarVeiculos} />
    </>
  );
}
