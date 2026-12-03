import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { UNSAFE_NavigationContext } from 'react-router-dom'; // MUDANÇA NO REGRA+
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { api } from '@/cardapios/dados/api';
import { chaves } from '@/cardapios/lib/consultas';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { useLojaCardapio } from './loja';

export type EstadoDoSalvamento = 'salvo' | 'salvando' | 'erro';

/**
 * Os cardápios criados nesta janela e ainda não concluídos: ao sair deles, não ficam guardados em lugar nenhum (pedido
 * da dona de 01/10/2026: "se eu não salvei o cardápio não é para sair e ele ficar salvo"). Fica na memória da janela (e
 * não no endereço), para valer ao trocar de passo e entre a tela curta e os 7 passos. Concluir tira o cardápio daqui.
 */
const novos = new Set<string>();

/** Marca o cardápio que acabou de ser criado ("Criar novo cardápio", "Usar para um cliente"). */
export const marcarComoNovo = (id: string): void => void novos.add(id);

export interface Salvamento {
  estado: EstadoDoSalvamento;
  erro: string | null;
  /** Envia agora o que falta salvar, sem esperar a pausa; devolve se deu certo (sem nada por salvar, já deu). */
  salvar: () => Promise<boolean>;
  /** Há algo por salvar agora? (lê a tela na hora, sem esperar a próxima pintura) */
  temMudancas: () => boolean;
  /** O cardápio foi criado agora e ainda não foi concluído: ao sair, é descartado. */
  porDescartar: () => boolean;
  /**
   * Tira o cardápio novo e não concluído do servidor (da lista e da Lixeira). MUDANÇA NO REGRA+: com `aindaIntocado`, só tira o
   * que nunca foi gravado depois de criado e em que ninguém mexeu (conferido na hora).
   */
  descartar: (aindaIntocado?: () => boolean) => Promise<void>;
}

/**
 * Salvamento automático (seções 7 e 11; de volta por decisão da dona, 29/09/2026): cada mudança do cardápio vai para
 * a API depois de uma pausa, um envio por vez e sempre com a versão mais nova. O primeiro valor recebido é o que veio
 * do servidor e não é reenviado. Ao sair da tela, o que faltava é enviado. Cada envio leva a versão do servidor em que
 * a tela está: uma versão mais nova (outra aba) vira erro, sem gravar. `salvar` envia na hora (Concluir, Baixar PDF,
 * a saída da tela).
 */
export function useSalvamento(cardapio: Cardapio | null, espera = 800): Salvamento {
  const cliente = useQueryClient();
  const [estado, setEstado] = useState<EstadoDoSalvamento>('salvo');
  const [erro, setErro] = useState<string | null>(null);
  /** O último que o servidor confirmou (ou o carregado). */
  const salvo = useRef<Cardapio | null>(null);
  /** Hora da versão do servidor em que a tela está (a carregada ou a da última gravação). */
  const versao = useRef<string | null>(null);
  const envio = useRef<Promise<boolean> | null>(null);
  const naTela = useRef(true);
  const id = cardapio?.id;

  // O primeiro cardápio recebido é o que veio do servidor
  if (cardapio && salvo.current === null) {
    salvo.current = cardapio;
    versao.current = cardapio.atualizadoEm;
  }

  /** O que está na tela agora (a loja muda antes da próxima pintura). */
  const naLoja = useCallback((): Cardapio | null => {
    const daLoja = useLojaCardapio.getState().cardapio;
    return daLoja && daLoja.id === id ? daLoja : null;
  }, [id]);

  const temMudancas = useCallback((): boolean => {
    const alvo = naLoja();
    return envio.current !== null || (alvo !== null && salvo.current !== null && alvo !== salvo.current);
  }, [naLoja]);

  const salvar = useCallback((): Promise<boolean> => {
    // Ao terminar, o envio em andamento confere se há versão mais nova
    if (envio.current) return envio.current.then((deuCerto) => (deuCerto ? salvar() : false));
    const alvo = naLoja();
    if (!alvo || alvo === salvo.current) {
      if (naTela.current) {
        setEstado('salvo');
        setErro(null);
      }
      return Promise.resolve(true);
    }
    if (naTela.current) setEstado('salvando');
    const pedido = api.salvarCardapio(alvo, versao.current ?? undefined).then(
      (gravado) => {
        envio.current = null;
        salvo.current = alvo;
        versao.current = gravado.atualizadoEm;
        if (alvo.status === 'pronto') novos.delete(alvo.id);
        void cliente.invalidateQueries({ queryKey: chaves.cardapios });
        const agora = naLoja();
        if (agora !== null && agora !== alvo) return salvar();
        if (naTela.current) {
          setEstado('salvo');
          setErro(null);
        }
        return true;
      },
      (motivo: Error) => {
        envio.current = null;
        if (naTela.current) {
          setEstado('erro');
          setErro(motivo.message);
        }
        return false;
      },
    );
    envio.current = pedido;
    return pedido;
  }, [cliente, naLoja]);

  useEffect(() => {
    if (!cardapio || cardapio === salvo.current) return;
    setEstado('salvando');
    const relogio = setTimeout(() => void salvar(), espera);
    return () => clearTimeout(relogio);
  }, [cardapio, espera, salvar]);

  // Ao sair da tela com mudança ainda não enviada, envia sem esperar (abrir o cardápio de novo espera este envio).
  useEffect(() => {
    naTela.current = true;
    return () => {
      naTela.current = false;
      void salvar();
    };
  }, [salvar]);

  // Avisa o navegador se a janela for fechada antes de salvar.
  useEffect(() => {
    if (estado === 'salvo') return;
    const avisar = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = '';
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [estado]);

  const porDescartar = useCallback((): boolean => {
    const alvo = naLoja();
    return id !== undefined && novos.has(id) && (alvo ?? salvo.current)?.status !== 'pronto';
  }, [id, naLoja]);

  // MUDANÇA NO REGRA+ (parte 3, revisão final): o gerador é de uma pessoa só e apagava de vez sem conferir. Aqui:
  //  - tudo roda como um envio do cardápio (`emSeguida`): espera a gravação em andamento, e quem o abre espera o descarte;
  //  - só apaga de vez a versão que esta janela conhece. Se outra janela gravou depois, o cardápio para na Lixeira. Conferido no
  //    que já está na Lixeira, onde ninguém grava mais: não há intervalo entre conferir e apagar.
  const descartar = useCallback(
    async (aindaIntocado?: () => boolean): Promise<void> => {
      if (id === undefined) return;
      if (!aindaIntocado) novos.delete(id);
      const tirou = await api.emSeguida(id, async () => {
        if (aindaIntocado) {
          const guardado = await api.cardapioGuardado(id);
          if (guardado.atualizadoEm !== guardado.criadoEm || !aindaIntocado()) return false;
        }
        // O app guarda o que sai da lista na Lixeira; o cardápio em que ninguém mexeu sai de lá também
        await api.arquivarCardapio(id);
        const { itens } = await api.lixeira();
        const doCardapio = itens.find((item) => item.resumo.id === id);
        const conhecido = doCardapio !== undefined && doCardapio.resumo.atualizadoEm === versao.current;
        if (conhecido && (!aindaIntocado || aindaIntocado())) await api.apagarDeVez(doCardapio.chave);
        novos.delete(id);
        return true;
      });
      if (!tirou) return;
      await Promise.all([cliente.invalidateQueries({ queryKey: chaves.cardapios }), cliente.invalidateQueries({ queryKey: chaves.lixeira })]);
    },
    [cliente, id],
  );

  return useMemo(() => ({ estado, erro, salvar, temMudancas, porDescartar, descartar }), [estado, erro, salvar, temMudancas, porDescartar, descartar]);
}

/** Os cardápios em que a pessoa mexeu nesta janela: nunca são apagados sem o aviso (vale entre a tela curta e os 6 passos). */
const mexidos = new Set<string>();

/**
 * MUDANÇA NO REGRA+ (parte 3, Task 4): a rede de segurança do aviso de saída. O `useBlocker` do gerador segurava toda saída;
 * aqui o Voltar do Chrome pode pular a sentinela de quem não tocou na tela (ver aviso-de-saida.tsx), e o cardápio novo
 * ficaria guardado. Ao desmontar o editor, o cardápio novo E intocado é descartado em silêncio. Na dúvida, fica:
 *  - qualquer mudança do cardápio, ou qualquer coisa digitada ou escolhida num campo, conta como mexer;
 *  - ir para outra tela do mesmo cardápio (tela curta, 6 passos, impressão, resumo) não é sair. O mesmo teste cobre a
 *    montagem dupla do StrictMode, que não muda de endereço;
 *  - se o guardado no servidor já teve alguma gravação depois de criado (`atualizadoEm` diferente de `criadoEm`), fica. Não
 *    basta ser igual ao que foi aberto aqui: ele pode ter sido renomeado pela lista, ou mudado em outra janela, antes de
 *    abrir. "Criar novo" e "Usar para um cliente" gravam a mesma hora nos dois campos, e toda gravação muda o `atualizadoEm`;
 *  - o descartado pelo aviso e o concluído já não são "por descartar".
 * O primeiro pedido sai dentro do próprio desmonte, para o dono de agora (a troca de dono espera os pedidos em andamento), e
 * abrir o cardápio de novo espera o descarte terminar (ver `descartar`).
 */
export function useDescartarIntocado(cardapio: Cardapio, salvamento: Salvamento): void {
  // O endereço para onde o roteador já foi quando a tela desmonta (o `useLocation` desta tela ainda é o de antes). O
  // histórico do roteador (BrowserRouter e MemoryRouter) tem `location`; sem ele, não dá para saber e nada é descartado.
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const atual = useRef(salvamento);
  atual.current = salvamento;
  const aberto = useRef(cardapio);

  useEffect(() => {
    const inicial = aberto.current;
    const { id } = inicial;
    const mexeu = () => void mexidos.add(id);
    document.addEventListener('input', mexeu, true);
    document.addEventListener('change', mexeu, true);
    return () => {
      document.removeEventListener('input', mexeu, true);
      document.removeEventListener('change', mexeu, true);
      if (useLojaCardapio.getState().cardapio !== inicial) mexeu();
      const intocado = () => !mexidos.has(id) && atual.current.porDescartar();
      const destino = (navigator as { location?: { pathname: string } }).location?.pathname.replace(/[/]$/, '');
      const doCardapio = [caminhos.cardapio(id), caminhos.proposta(id), caminhos.impressao(id), caminhos.resumo(id)];
      if (destino === undefined || doCardapio.includes(destino) || !intocado()) return;
      void atual.current.descartar(intocado).catch(() => undefined); // sem conexão ou sem sessão, o cardápio fica na lista
    };
  }, [navigator]);
}

/** Fora do editor (testes de uma tela só), salvar não faz nada e dá certo. */
const SEM_SALVAMENTO: Salvamento = {
  estado: 'salvo',
  erro: null,
  salvar: () => Promise.resolve(true),
  temMudancas: () => false,
  porDescartar: () => false,
  descartar: () => Promise.resolve(),
};

export const SalvamentoContexto = createContext<Salvamento>(SEM_SALVAMENTO);

/** O salvamento do cardápio aberto, para os botões que salvam na hora (Concluir, Baixar PDF). */
export const useSalvar = (): Salvamento => useContext(SalvamentoContexto);
