// Slot de filtros do CRM.
//
// Cada sub-tela (Clientes, Fornecedores, Funil…) manda para cá a sua barra de
// busca/filtro e o botão de ação, e quem desenha é o cabeçalho fixo do módulo.
// Assim os filtros ficam sempre à mão ao rolar a lista, e some a linha de
// toolbar que cada tela gastava dentro do conteúdo.
//
// Mesmo desenho do HeaderActionsContext, que já faz isso com os botões do topo.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface FiltrosDaTela {
  /** Busca e filtros da sub-tela. */
  filtros: ReactNode;
  /**
   * Campo de busca. Slot próprio porque ele fica numa LINHA SÓ DELE, embaixo:
   * dividindo a linha com o seletor de buffet e os filtros, sobravam uns 120px
   * para digitar — e é nele que se digita o tempo todo.
   */
  busca?: ReactNode;
  /**
   * Botão principal da sub-tela ("+"). Fica separado dos filtros porque ele
   * é desenhado DEPOIS do seletor de buffet, na ponta direita da linha.
   */
  acao?: ReactNode;
  /**
   * `true` quando os filtros cabem ao lado do seletor de buffet — caso do
   * funil, que só mostra uma contagem. Sem isso eles ocupam a linha inteira
   * no celular (é o que a busca de Clientes/Fornecedores precisa).
   */
  compacto?: boolean;
  /**
   * O aviso "Editando o CRM de..." do admin fica só com o ícone (o texto vai
   * no title). É o que deixa a Lista da Agenda caber numa linha só: o nome do
   * buffet já aparece no seletor ao lado.
   */
  avisoCurto?: boolean;
}

interface CrmFiltrosContextType extends FiltrosDaTela {
  definir: (v: FiltrosDaTela) => void;
}

const CrmFiltrosContext = createContext<CrmFiltrosContextType>({
  filtros: null,
  busca: null,
  acao: null,
  compacto: false,
  avisoCurto: false,
  definir: () => {},
});

export function CrmFiltrosProvider({ children }: { children: ReactNode }) {
  const [estado, definir] = useState<FiltrosDaTela>({ filtros: null });
  return (
    <CrmFiltrosContext.Provider value={{ ...estado, definir }}>
      {children}
    </CrmFiltrosContext.Provider>
  );
}

/** Lido pelo cabeçalho do CRM. */
export function useCrmFiltros(): FiltrosDaTela {
  const { filtros, busca, acao, compacto, avisoCurto } = useContext(CrmFiltrosContext);
  return { filtros, busca, acao, compacto, avisoCurto };
}

/**
 * Usado pelas sub-telas. `deps` precisa conter tudo que muda os controles
 * (valores dos campos, permissão de edição), senão o cabeçalho congela.
 */
export function useSetCrmFiltros(valor: FiltrosDaTela, deps: unknown[]) {
  const { definir } = useContext(CrmFiltrosContext);
  useEffect(() => {
    definir(valor);
    return () => definir({ filtros: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
