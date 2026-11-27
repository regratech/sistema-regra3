import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { calcularCardapio, type ResultadoCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { useLojaCardapio, type OpcoesDoComando } from './loja';

/** Liga um campo a um comando: cada valor válido vira o comando; ao sair, fecha o passo do desfazer. */
export interface LigacaoDeCampo<T> {
  aoMudar: (valor: T) => string | null;
  aoTerminar: () => void;
}

export interface Editor {
  indice: IndiceCatalogo;
  cardapio: Cardapio;
  /** Todos os números da tela (seção 6), recalculados a cada mudança. */
  resultado: ResultadoCardapio;
  /** Aplica um comando; devolve o erro (ou null). */
  executar: (comando: Comando, opcoes?: OpcoesDoComando) => string | null;
  /** `grupo` identifica o campo: as alterações seguidas nele viram um passo só do desfazer. */
  ligar: <T>(grupo: string, montar: (valor: T) => Comando) => LigacaoDeCampo<T>;
}

const ContextoDoEditor = createContext<Editor | null>(null);

export function ProvedorDoEditor({ indice, cardapio, children }: { indice: IndiceCatalogo; cardapio: Cardapio; children: ReactNode }) {
  const executarNaLoja = useLojaCardapio((estado) => estado.executar);
  const encerrarGrupo = useLojaCardapio((estado) => estado.encerrarGrupo);
  const resultado = useMemo(() => calcularCardapio(cardapio, indice), [cardapio, indice]);
  const editor = useMemo<Editor>(() => {
    const executar = (comando: Comando, opcoes?: OpcoesDoComando) => executarNaLoja(comando, indice, opcoes);
    return {
      indice,
      cardapio,
      resultado,
      executar,
      ligar: (grupo, montar) => ({
        aoMudar: (valor) => executar(montar(valor), { grupo }),
        aoTerminar: encerrarGrupo,
      }),
    };
  }, [indice, cardapio, resultado, executarNaLoja, encerrarGrupo]);
  return <ContextoDoEditor.Provider value={editor}>{children}</ContextoDoEditor.Provider>;
}

export function useEditor(): Editor {
  const editor = useContext(ContextoDoEditor);
  if (!editor) throw new Error('useEditor precisa estar dentro de ProvedorDoEditor');
  return editor;
}
