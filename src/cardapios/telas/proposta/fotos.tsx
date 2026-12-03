import { useMemo, type ReactNode } from 'react';
import { momentosDaProposta } from '@/cardapios/nucleo/proposta/momentos';
import { paginarCardapio } from '@/cardapios/nucleo/proposta/paginacao';
import type { LeiauteDoModelo, TipoPagina } from '@/cardapios/modelos/tipos';
import { useEditor } from '../cardapio/editor';
import { CampoDeFoto, CampoLigado } from './campos';
import { adicionaisNoEditor, type SecaoProps } from './secoes';

/** Um espaço de foto da proposta, com onde ele aparece. */
interface EspacoDeFotoDaProposta {
  chave: string;
  elemento: JSX.Element;
  enviada: boolean;
}

/** Nome da página (no editor) de cada tipo, para agrupar as fotos. */
const NOMES: Record<TipoPagina, string> = {
  capa: 'Capa',
  historia: 'História',
  saudacao: 'Saudação',
  evento: 'O evento',
  cardapio: 'Cardápio',
  investimento: 'Investimento',
  adicionais: 'Adicionais',
  sobreNos: 'Sobre nós',
  contracapa: 'Contracapa',
};

/** As fotos de uma página da proposta, para a seção dela no editor. */
export interface FotosDaPagina {
  /** A página (o logo fica com os contatos do buffet, na contracapa). */
  tipo: TipoPagina;
  enviadas: number;
  total: number;
  campos: ReactNode;
}

/**
 * As fotos da proposta, por página (design de 28/09/2026: as fotos ficam junto dos textos da página): as fotos do
 * modelo, as dos momentos do cardápio, as dos adicionais e o logo (com os contatos).
 */
export function useFotosPorPagina({ modelo, dados, onde, paginaDaPrevia }: SecaoProps): FotosDaPagina[] {
  const { cardapio, indice, resultado, executar } = useEditor();
  const momentos = useMemo(() => momentosDaProposta(cardapio, indice), [cardapio, indice]);
  // Leiaute em que cada momento começa (ele diz se as fotos têm legenda) e quantas fotos o momento mostra: as do
  // leiaute em que começa e, no modelo que mostra fotos na continuação, as das páginas em que ele continua.
  const leiautes = useMemo(() => {
    const porMomento = new Map<string, { leiaute: LeiauteDoModelo; fotos: number }>();
    // Modelo em que o cardápio corre num fluxo (o Modelo 01, carta): sem leiautes, sem fotos de momentos.
    if (modelo.manifesto.cardapio.length === 0) return porMomento;
    for (const pagina of paginarCardapio(dados.momentos, modelo.manifesto.cardapio)) {
      const leiaute = modelo.manifesto.cardapio.find((l) => l.id === pagina.leiaute);
      if (!leiaute) continue;
      for (const vaga of pagina.vagas) {
        const doMomento = porMomento.get(vaga.momento.id);
        if (!vaga.continuacao) porMomento.set(vaga.momento.id, { leiaute, fotos: leiaute.fotos });
        else if (doMomento && modelo.manifesto.fotosNaContinuacao) doMomento.fotos += leiaute.fotos;
      }
    }
    return porMomento;
  }, [dados.momentos, modelo]);

  // Fotos do próprio modelo: o quadro mostra a do modelo enquanto a pessoa não envia a dela
  const padroes = useMemo(() => modelo.fotosDoModelo?.(dados) ?? {}, [modelo, dados]);

  const grupos: { titulo: string; onde: string; fotos: EspacoDeFotoDaProposta[] }[] = [];
  const grupo = (titulo: string, tipo: TipoPagina | null) => {
    const existente = grupos.find((g) => g.titulo === titulo);
    if (existente) return existente;
    const novo = { titulo, onde: tipo ? onde(tipo) : '', fotos: [] };
    grupos.push(novo);
    return novo;
  };

  grupo('Logo', null).fotos.push({
    chave: 'logo',
    enviada: dados.buffet.logo !== null,
    elemento: (
      <CampoDeFoto
        campo="foto.logo"
        rotulo="Logo"
        oQue="logo"
        arquivo={dados.buffet.logo}
        aoMudar={(arquivo) => executar({ tipo: 'definirFotoProposta', espaco: 'logo', arquivo })}
      />
    ),
  });
  for (const espaco of modelo.manifesto.fotos) {
    grupo(NOMES[espaco.pagina], espaco.pagina).fotos.push({
      chave: `foto.${espaco.id}`,
      enviada: Boolean(dados.fotos[espaco.id]),
      elemento: (
        <CampoDeFoto
          campo={`foto.${espaco.id}`}
          rotulo={espaco.rotulo}
          arquivo={dados.fotos[espaco.id] ?? null}
          padrao={padroes[`foto.${espaco.id}`]}
          aoMudar={(arquivo) => executar({ tipo: 'definirFotoProposta', espaco: espaco.id, arquivo })}
        />
      ),
    });
  }
  // Com a prévia numa página de cardápio, só os espaços de foto dos títulos dessa página (pedido de 02/10/2026)
  const titulosDaPrevia = paginaDaPrevia?.pagina.tipo === 'cardapio' ? paginaDaPrevia.pagina.titulos : undefined;
  const espacosDe = (momento: { id: string }): number[] => {
    if (titulosDaPrevia) {
      return titulosDaPrevia
        .filter((titulo) => titulo.momentoId === momento.id && titulo.fotos)
        .flatMap((titulo) => Array.from({ length: titulo.fotos?.quantas ?? 0 }, (_, n) => (titulo.fotos?.desde ?? 0) + n));
    }
    return Array.from({ length: leiautes.get(momento.id)?.fotos ?? 0 }, (_, n) => n);
  };
  for (const momento of momentos) {
    const leiaute = leiautes.get(momento.id)?.leiaute;
    const fotos = leiautes.get(momento.id)?.fotos ?? 0;
    for (const posicao of espacosDe(momento)) {
      grupo('Cardápio', 'cardapio').fotos.push({
        chave: `momento.${momento.id}.foto.${posicao}`,
        enviada: Boolean(momento.fotos[posicao]),
        elemento: (
          <div className="flex flex-col gap-2">
            <CampoDeFoto
              campo={`momento.${momento.id}.foto.${posicao}`}
              rotulo={fotos > 1 ? `${momento.titulo}: foto ${posicao + 1}` : momento.titulo}
              arquivo={momento.fotos[posicao] || null}
              padrao={padroes[`momento.${momento.id}.foto.${posicao}`]}
              aoMudar={(arquivo) => executar({ tipo: 'definirFotoMomento', momentoId: momento.id, posicao, arquivo })}
            />
            {leiaute?.legendas && (
              <CampoLigado
                campo={`momento.${momento.id}.legenda.${posicao}`}
                rotulo={`Legenda da foto ${posicao + 1} de ${momento.titulo}`}
                valor={momento.legendas[posicao] ?? ''}
                comando={(legenda) => ({ tipo: 'definirLegendaFoto', momentoId: momento.id, posicao, legenda })}
              />
            )}
          </div>
        ),
      });
    }
  }
  // A foto de cada adicional, quando o modelo a mostra (a carta do Word não)
  if (modelo.manifesto.adicionaisQueCabem !== 0 && !(modelo.manifesto.naoMostra?.includes('adicional.foto') ?? false)) {
    for (const adicional of adicionaisNoEditor(cardapio, resultado)) {
      const { id, titulo } = adicional;
      grupo('Adicionais', 'adicionais').fotos.push({
        chave: `adicional.${id}.foto`,
        enviada: Boolean(cardapio.proposta.adicionais[id]?.foto),
        elemento: (
          <CampoDeFoto
            campo={`adicional.${id}.foto`}
            rotulo={titulo}
            arquivo={cardapio.proposta.adicionais[id]?.foto ?? null}
            padrao={padroes[`adicional.${id}.foto`]}
            aoMudar={(arquivo) => executar({ tipo: 'definirAdicionalProposta', secaoId: id, campo: 'foto', valor: arquivo })}
          />
        ),
      });
    }
  }

  const tipos = Object.keys(NOMES) as TipoPagina[];
  const daPagina = (tipo: TipoPagina) => grupos.filter((g) => (g.titulo === 'Logo' ? tipo === 'contracapa' : g.titulo === NOMES[tipo])).flatMap((g) => g.fotos);
  return tipos.flatMap((tipo) => {
    const fotos = daPagina(tipo);
    if (fotos.length === 0) return [];
    const enviadas = fotos.filter((foto) => foto.enviada).length;
    return [
      {
        tipo,
        enviadas,
        total: fotos.length,
        campos: (
          <fieldset aria-label={`Fotos: ${NOMES[tipo]}`} className="min-w-0 border-t border-border/70 pt-4">
            <legend className="sr-only">Fotos</legend>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <span className="sobretitulo">Fotos</span>
              <span className="text-xs text-fraca">
                {enviadas} de {fotos.length} enviadas
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
              {fotos.map((foto) => (
                <div key={foto.chave} className="min-w-0">
                  {foto.elemento}
                </div>
              ))}
            </div>
          </fieldset>
        ),
      },
    ];
  });
}
