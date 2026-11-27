import { create } from 'zustand';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import { aplicarComando } from '@/cardapios/nucleo/comandos/aplicar';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import type { Cardapio } from '@/cardapios/nucleo/modelo';

const LIMITE_DO_HISTORICO = 100;

export interface Mensagem {
  tipo: 'erro' | 'aviso';
  texto: string;
}

export interface OpcoesDoComando {
  /** Campo em edição: alterações seguidas com o mesmo grupo viram um passo só do desfazer, e o erro volta para o campo. */
  grupo?: string;
  /** Não entra no desfazer (ex.: mudar de etapa). */
  semHistorico?: boolean;
}

export interface EstadoDoCardapio {
  cardapio: Cardapio | null;
  passado: Cardapio[];
  futuro: Cardapio[];
  grupoAtual: string | null;
  mensagem: Mensagem | null;
  carregar: (cardapio: Cardapio) => void;
  /** Aplica um comando (seção 7) e devolve o erro (ou null). Sem `grupo`, o erro aparece na mensagem da tela. */
  executar: (comando: Comando, indice: IndiceCatalogo, opcoes?: OpcoesDoComando) => string | null;
  encerrarGrupo: () => void;
  desfazer: () => void;
  refazer: () => void;
  limparMensagem: () => void;
}

/** Estado da tela do cardápio aberto, com desfazer e refazer (a etapa aberta não muda ao desfazer). */
export const useLojaCardapio = create<EstadoDoCardapio>()((set, get) => ({
  cardapio: null,
  passado: [],
  futuro: [],
  grupoAtual: null,
  mensagem: null,

  carregar: (cardapio) => set({ cardapio, passado: [], futuro: [], grupoAtual: null, mensagem: null }),

  executar: (comando, indice, opcoes = {}) => {
    const { cardapio, passado, futuro, grupoAtual } = get();
    if (!cardapio) return 'O cardápio ainda não foi carregado';
    const resultado = aplicarComando(cardapio, comando, {
      indice,
      agora: new Date().toISOString(),
      novoId: () => crypto.randomUUID(),
    });
    if (!resultado.ok) {
      if (opcoes.grupo === undefined) set({ mensagem: { tipo: 'erro', texto: resultado.erro } });
      return resultado.erro;
    }
    const mensagem: Mensagem | null = resultado.avisos.length > 0 ? { tipo: 'aviso', texto: resultado.avisos.join(' · ') } : null;
    if (opcoes.semHistorico) {
      set({ cardapio: resultado.cardapio, mensagem });
      return null;
    }
    const mesmoGrupo = opcoes.grupo !== undefined && opcoes.grupo === grupoAtual;
    set({
      cardapio: resultado.cardapio,
      passado: mesmoGrupo ? passado : [...passado, cardapio].slice(-LIMITE_DO_HISTORICO),
      futuro: mesmoGrupo ? futuro : [],
      grupoAtual: opcoes.grupo ?? null,
      mensagem,
    });
    return null;
  },

  encerrarGrupo: () => set({ grupoAtual: null }),

  desfazer: () => {
    const { cardapio, passado, futuro } = get();
    const anterior = passado.at(-1);
    if (!cardapio || !anterior) return;
    set({
      cardapio: { ...anterior, etapa: cardapio.etapa },
      passado: passado.slice(0, -1),
      futuro: [cardapio, ...futuro],
      grupoAtual: null,
      mensagem: null,
    });
  },

  refazer: () => {
    const { cardapio, passado, futuro } = get();
    const proximo = futuro[0];
    if (!cardapio || !proximo) return;
    set({
      cardapio: { ...proximo, etapa: cardapio.etapa },
      passado: [...passado, cardapio],
      futuro: futuro.slice(1),
      grupoAtual: null,
      mensagem: null,
    });
  },

  limparMensagem: () => set({ mensagem: null }),
}));
