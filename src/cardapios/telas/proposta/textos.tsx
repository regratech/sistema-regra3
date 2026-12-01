import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/lib/utils';
import type { TipoPagina } from '@/cardapios/modelos/tipos';
import { useEditor } from '../cardapio/editor';
import { useFotosPorPagina } from './fotos';
import { ligarSecoes } from './proposta';
import { SecaoCardapio } from './secao-cardapio';
import {
  SecaoAdicionais,
  SecaoCapa,
  SecaoUltimaPagina,
  ExtrasDasSecoesContexto,
  SecaoEscolhida,
  SecaoEvento,
  SecaoHistoria,
  SecaoInvestimento,
  SecaoSaudacao,
  SecaoSobreNos,
  temSecaoDeAdicionais,
  type SecaoProps,
} from './secoes';

/** Páginas com textos que mudam de cliente para cliente (decisão da dona, 28/09/2026); as outras são fixas do buffet. */
const DO_CLIENTE: readonly TipoPagina[] = ['evento', 'cardapio', 'investimento', 'adicionais'];

/**
 * Aba "Textos e fotos" (pedidos de 28/09/2026, sem sanfona): a lista das páginas em cima e, embaixo, só os campos da
 * página escolhida, sempre abertos: os textos e as fotos dela. Escolher uma página aqui mostra a página na prévia;
 * andar pela prévia (ou clicar num texto dela) escolhe a página aqui. As outras páginas ficam montadas e escondidas.
 *
 * No cardápio pronto aparece tudo (é onde o buffet escreve os textos fixos, uma vez). Na proposta de um cliente
 * aparece só o que muda de cliente para cliente: os textos de O evento, Cardápio, Investimento e Adicionais, e as
 * fotos de cada página. O nome, o logo e os contatos do buffet são do passo 1.
 */
export function Textos({ aoEscolher, ...props }: SecaoProps & { /** A página escolhida na lista: a prévia vai para ela. */ aoEscolher: (tipo: TipoPagina) => void }) {
  const { cardapio, resultado } = useEditor();
  const { manifesto } = props.modelo;
  const doCliente = cardapio.uso === 'cliente';
  const fotosPorPagina = useFotosPorPagina(props);
  const extras = useMemo(() => {
    // O logo (a foto da última página) é do buffet: fica no passo 1, com o nome e os contatos
    const fotos = new Map(fotosPorPagina.filter((pagina) => pagina.tipo !== 'contracapa').map((pagina) => [pagina.tipo as string, pagina.campos]));
    const fixas = new Set<string>(doCliente ? (['capa', 'historia', 'saudacao', 'sobreNos', 'contracapa'] satisfies TipoPagina[]) : []);
    return { fotos, fixas };
  }, [fotosPorPagina, doCliente]);
  const [escolhida, setEscolhida] = useState<TipoPagina>('capa');
  useEffect(() => ligarSecoes((tipo) => flushSync(() => setEscolhida(tipo))), []);

  // Os contatos do buffet não se editam aqui (pedido de 29/09/2026): são do passo 1. A última página só entra na lista
  // quando o modelo tem textos próprios nela.
  const temTextosNoFim = (manifesto.textos ?? []).some((texto) => texto.pagina === 'contracapa');
  const todas: { tipo: TipoPagina; titulo: string; tem: boolean; Tela: ComponentType<SecaoProps> }[] = [
    { tipo: 'capa', titulo: 'Capa', tem: true, Tela: SecaoCapa },
    { tipo: 'historia', titulo: 'História', tem: manifesto.opcionais.includes('historia'), Tela: SecaoHistoria },
    { tipo: 'saudacao', titulo: 'Saudação', tem: manifesto.opcionais.includes('saudacao'), Tela: SecaoSaudacao },
    { tipo: 'evento', titulo: 'O evento', tem: true, Tela: SecaoEvento },
    { tipo: 'cardapio', titulo: 'Cardápio', tem: true, Tela: SecaoCardapio },
    { tipo: 'investimento', titulo: 'Investimento', tem: true, Tela: SecaoInvestimento },
    { tipo: 'adicionais', titulo: 'Adicionais', tem: temSecaoDeAdicionais(props.modelo, resultado.adicionais.length + resultado.adicionaisEscolhidos.length), Tela: SecaoAdicionais },
    { tipo: 'sobreNos', titulo: 'Sobre nós', tem: true, Tela: SecaoSobreNos },
    { tipo: 'contracapa', titulo: 'Última página', tem: temTextosNoFim, Tela: SecaoUltimaPagina },
  ];
  /** Página desativada neste cardápio: continua na lista (é por ela que se ativa de novo), riscada. */
  const desativada = (tipo: TipoPagina) => (manifesto.opcionais as string[]).includes(tipo) && cardapio.proposta.paginasDesligadas.includes(tipo);
  // Na proposta de um cliente, a página de textos fixos só aparece se tiver fotos para trocar
  const secoes = todas.filter((secao) => secao.tem && (!doCliente || DO_CLIENTE.includes(secao.tipo) || extras.fotos.has(secao.tipo)));
  const atual = secoes.some((secao) => secao.tipo === escolhida) ? escolhida : (secoes[0]?.tipo ?? 'capa');

  return (
    <ExtrasDasSecoesContexto.Provider value={extras}>
    <SecaoEscolhida.Provider value={atual}>
      <nav aria-label="Páginas dos textos" className="flex flex-wrap gap-1.5">
        {secoes.map((secao) => {
          const ligada = secao.tipo === atual;
          return (
            <button
              key={secao.tipo}
              type="button"
              aria-current={ligada ? 'true' : undefined}
              title={desativada(secao.tipo) ? 'Página desativada: não aparece neste cardápio' : undefined}
              onClick={() => {
                setEscolhida(secao.tipo);
                aoEscolher(secao.tipo);
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligada ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'bg-card hover:border-input hover:bg-muted',
                desativada(secao.tipo) && 'line-through opacity-70',
              )}
            >
              {secao.titulo}
            </button>
          );
        })}
      </nav>
      {secoes.map(({ tipo, Tela }) => (
        <Tela key={tipo} {...props} />
      ))}
    </SecaoEscolhida.Provider>
    </ExtrasDasSecoesContexto.Provider>
  );
}
