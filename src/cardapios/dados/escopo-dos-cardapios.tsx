// Cardápios (parte 1, Task 5): de quem são os cardápios que a tela mostra. Parecido com `usePrecificacaoEscopo`, com
// uma diferença que importa: aqui o dono pode ser a Regra 3 (nulo) também para o admin, então o escopo não exige um
// buffet escolhido.
//  - buffet: o dono é a empresa dele;
//  - admin no "meu" (ou "todos"): Regra 3, dono nulo;
//  - admin que escolheu um buffet: o dono é aquele buffet ("ver como buffet").
import { useMemo, type ReactNode } from 'react';
import { PonteDoEscopo, useEscopo } from '@/contexts/CrmEscopoContext';
import BuffetPicker from '@/components/crm/BuffetPicker';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { pedirParaSair } from '@/cardapios/lib/guarda-de-saida';

export interface CardapiosEscopo {
  /** Dono dos dados: nulo = Regra 3; uuid = aquele buffet. */
  dono: string | null;
  isAdmin: boolean;
  podeEditar: boolean;
  pronto: boolean;
  carregando: boolean;
  erro: unknown;
  /** O admin está vendo como um buffet. */
  simulando: boolean;
  /** O seletor de buffet para o cabeçalho (só o admin). */
  seletor: ReactNode;
  /** MUDANÇA NO REGRA+: o mesmo seletor para a faixa de ações do celular (LayoutDosCardapios), com o nome do buffet à mostra. */
  seletorNoCelular: ReactNode;
}

export function useCardapiosEscopo(): CardapiosEscopo {
  const bruto = useProdutosEscopo();
  // Fixa pelo que tem dentro: o useProdutosEscopo devolve um objeto novo a cada render e o seletor não pode nascer
  // novo a cada render (laço nas ações do cabeçalho; ver usePrecificacaoEscopo).
  const { isAdmin, empresaId, podeEditar, pronto, carregando, erro } = bruto;
  const crm = useEscopo();
  return useMemo<CardapiosEscopo>(() => {
    if (!isAdmin) return { dono: empresaId, isAdmin, podeEditar, pronto, carregando, erro, simulando: false, seletor: null, seletorNoCelular: null };
    // 'meu' e 'todos' são a Regra 3; só um buffet específico muda o dono.
    const dono = crm.ehMeu || crm.verTodos ? null : crm.empresaAlvo;
    // MUDANÇA NO REGRA+ (parte 3, Task 4): a troca de buffet só segue depois de `pedirParaSair()` (o cardápio novo aberto
    // pergunta, como o link interno). Com "Continuar aqui", a escolha nem chega ao CrmEscopoContext: o seletor fica no dono
    // de antes, sem nada a desfazer. Só o seletor dos Cardápios passa por aqui; o do CRM e o da Precificação seguem iguais.
    const comGuarda = {
      ...crm,
      setValor: (v: string) => {
        if (v === crm.valor) return crm.setValor(v);
        void pedirParaSair().then((sair) => sair && crm.setValor(v));
      },
    };
    return {
      dono,
      isAdmin,
      podeEditar: true,
      pronto: pronto && crm.escopoPronto,
      carregando: carregando || !crm.escopoPronto,
      erro,
      simulando: dono !== null,
      seletor: <PonteDoEscopo valor={comGuarda}>{/* TEXTO NOVO: a opção do admin que mostra os cardápios da Regra 3 se chama "Regra 3" */}<BuffetPicker compacto rotuloMeu="Regra 3" /></PonteDoEscopo>,
      seletorNoCelular: <PonteDoEscopo valor={comGuarda}><BuffetPicker compacto nomeSempre rotuloMeu="Regra 3" /></PonteDoEscopo>,
    };
  }, [isAdmin, empresaId, podeEditar, pronto, carregando, erro, crm]);
}
