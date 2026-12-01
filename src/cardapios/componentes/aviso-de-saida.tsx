import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { registrarGuarda } from '@/cardapios/lib/guarda-de-saida';
import { caminhos } from '@/cardapios/telas/caminhos';

/**
 * MUDANÇA NO REGRA+ (parte 3, Task 4): o Voltar/Avançar do navegador. Sem `useBlocker`, a única forma de segurar o Voltar é
 * uma entrada a mais no histórico (a "sentinela", o mesmo endereço por cima do cardápio): o Voltar tira a sentinela, fica
 * no mesmo endereço e avisa pelo `popstate`; aí a sentinela volta e o aviso abre. Para nunca deixar o Voltar "preso":
 *  - a sentinela e a entrada de baixo (a "gêmea") levam uma marca no `history.state` (o React Router só lê `usr`, `key` e
 *    `idx`, que são copiados iguais: a sentinela tem o mesmo `idx` da gêmea). Quem manda é o histórico, não a memória da
 *    tela: montar de novo em cima de uma sentinela (React StrictMode, recarregar, a outra moldura da proposta) não empurra
 *    outra;
 *  - só se empurra a sentinela com a guarda ativa (ao montar e a cada mudança de endereço dentro da tela);
 *  - enquanto a sentinela é a entrada atual, qualquer `pushState` (um Link, o "Sair mesmo assim" de um link, um `navigate`
 *    das telas como Concluir ou Baixar PDF) TROCA a sentinela em vez de empilhar: sair normalmente deixa o histórico como
 *    sem a guarda, e o próximo Voltar não cai no mesmo cardápio. No mesmo caminho (só a busca muda) a troca mantém a marca;
 *  - "Sair mesmo assim" no Voltar descarta (`aoSairMesmoAssim`) e faz `history.go(-2)`, saindo da sentinela e da gêmea de
 *    uma vez. Sem página antes (o cardápio aberto direto numa aba nova), o `go` não sai do lugar: vai para a lista;
 *  - chegou na gêmea com a guarda já inativa (ex.: as mudanças pendentes já foram salvas): segue voltando sozinho, e um
 *    toque no Voltar volta uma página, como sem a guarda;
 *  - quem sai por fora do roteador (troca de buffet, Sair da conta: `pedirParaSair`) tira a sentinela antes de seguir.
 */
const SENTINELA = 'r3SentinelaDoCardapio';
const GEMEA = 'r3GemeaDaSentinela';

type Destino = { tipo: 'endereco'; para: string } | { tipo: 'voltar' } | { tipo: 'pedido'; responder: (sair: boolean) => void };

let contador = 0;
const novaMarca = () => `${Date.now().toString(36)}-${++contador}`;

function estadoDoHistorico(): Record<string, unknown> {
  const estado: unknown = window.history.state;
  return estado && typeof estado === 'object' ? (estado as Record<string, unknown>) : {};
}

/** O estado do histórico sem as marcas (a cópia que a sentinela e a gêmea recebem). */
function semMarcas(estado: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(estado).filter(([chave]) => chave !== SENTINELA && chave !== GEMEA));
}

const naSentinela = (marca: string | null) => marca !== null && estadoDoHistorico()[SENTINELA] === marca;
const naGemea = (marca: string | null) => marca !== null && estadoDoHistorico()[GEMEA] === marca;

/** As funções de verdade do histórico (a tela troca as do `window.history` enquanto está montada). */
interface Historico {
  empurrar: History['pushState'];
  trocar: History['replaceState'];
}

/** Marca a entrada atual como a gêmea e empurra a sentinela por cima, no mesmo endereço. */
function criarSentinela(marca: string, de: Historico) {
  const base = semMarcas(estadoDoHistorico());
  de.trocar.call(window.history, { ...base, [GEMEA]: marca }, '', window.location.href);
  de.empurrar.call(window.history, { ...base, [SENTINELA]: marca }, '', window.location.href);
}

/**
 * Proteção ao ir para outro endereço do app (links, logo, Voltar do navegador) quando `ativo` (conferido na hora de
 * sair). Primeiro tenta resolver sozinho (`antesDeSair`: salvar o que falta); dando certo, sai sem perguntar. Só
 * pergunta quando ficou alguma alteração por salvar.
 */
export function AvisoDeSaida({
  ativo,
  antesDeSair,
  texto,
  titulo = 'Sair sem salvar?',
  aoSairMesmoAssim,
  ignorar,
}: {
  ativo: () => boolean;
  antesDeSair: () => Promise<boolean>;
  texto: string;
  titulo?: string;
  /** O que fazer quando a pessoa escolhe "Sair mesmo assim" (ex.: descartar o cardápio novo), antes de sair. */
  aoSairMesmoAssim?: () => Promise<void>;
  /** Endereços para onde se vai sem a proteção (ex.: a impressão deste mesmo cardápio). */
  ignorar?: (destino: string) => boolean;
}) {
  // MUDANÇA NO REGRA+: o gerador usava `useBlocker`, que só existe em roteador de dados (createBrowserRouter). O Regra+ usa
  // BrowserRouter (como em encomendas/telas/produtos/rascunho-do-produto.tsx): os cliques nos links internos são
  // segurados aqui (na fase de captura, antes do roteador). Recarregar/fechar a aba segue com o `beforeunload` do
  // salvamento (salvamento.ts), como no gerador, sem outro aviso aqui. O Voltar do navegador usa a sentinela (acima); a
  // troca de buffet e o Sair da conta perguntam pela guarda registrada (`registrarGuarda`). A navegação feita pelo código
  // da tela não é segurada (com BrowserRouter não há como bloqueá-la), mas não deixa a sentinela para trás.
  const navegar = useNavigate();
  const local = useLocation();
  const { pathname } = local;
  const [destino, setDestino] = useState<Destino | null>(null);
  const [perguntar, setPerguntar] = useState(false);
  const parado = destino !== null;
  // Os valores de agora, para os ouvintes (registrados uma vez) não ficarem com os de um render velho
  const atual = useRef({ ativo, ignorar, pathname });
  atual.current = { ativo, ignorar, pathname };
  // O destino de agora também num ref: os ouvintes do navegador e a guarda o leem antes do próximo render
  const destinoAtual = useRef<Destino | null>(null);
  const parar = (para: Destino | null) => {
    destinoAtual.current = para;
    setDestino(para);
  };
  const marca = useRef<string | null>(null);
  const historico = useRef<Historico | null>(null);
  /** Uma volta pedida por esta tela: o `popstate` dela é desta tela, não da pessoa. */
  const esperaDaVolta = useRef<(() => void) | null>(null);

  /** Sai da sentinela (volta para a gêmea) antes de quem sai por fora do roteador seguir. */
  const sairDaSentinela = () =>
    new Promise<void>((pronto) => {
      if (!naSentinela(marca.current)) return pronto();
      const limite = setTimeout(() => {
        esperaDaVolta.current = null;
        pronto();
      }, 1000);
      esperaDaVolta.current = () => {
        clearTimeout(limite);
        pronto();
      };
      window.history.back();
    });

  /** "Sair mesmo assim" no Voltar: sai da sentinela e da gêmea de uma vez (sem página antes, vai para a lista). */
  const voltarDeVez = () => {
    const passos = naSentinela(marca.current) ? -2 : -1;
    const reserva = setTimeout(() => {
      esperaDaVolta.current = null;
      navegar(caminhos.inicio, { replace: true });
    }, 500);
    esperaDaVolta.current = () => clearTimeout(reserva);
    window.history.go(passos);
  };

  const bloqueio = {
    proceed: () => {
      const para = destinoAtual.current;
      parar(null);
      if (!para) return;
      if (para.tipo === 'endereco') navegar(para.para);
      else if (para.tipo === 'voltar') voltarDeVez();
      else void sairDaSentinela().then(() => para.responder(true));
    },
    reset: () => {
      const para = destinoAtual.current;
      parar(null);
      if (para?.tipo === 'pedido') para.responder(false);
    },
  };

  useEffect(() => {
    const aoClicar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const para = new URL(link.href, window.location.href);
      if (para.origin !== window.location.origin) return;
      const { ativo: ativo_, ignorar: ignorar_, pathname: aqui } = atual.current;
      if (para.pathname === aqui || (ignorar_?.(para.pathname) ?? false) || !ativo_()) return;
      // Só `preventDefault`: o Link do React Router não navega com o clique já "prevenido", e o `onClick` do próprio Link
      // (ex.: fechar a gaveta do menu no celular) continua rodando: a gaveta não fica aberta atrás do aviso.
      e.preventDefault();
      if (!destinoAtual.current) parar({ tipo: 'endereco', para: para.pathname + para.search + para.hash });
    };
    document.addEventListener('click', aoClicar, true);
    return () => {
      document.removeEventListener('click', aoClicar, true);
    };
  }, []);

  // MUDANÇA NO REGRA+ (parte 3, Task 4): a sentinela do Voltar e a guarda da troca de buffet e do Sair (ver no topo).
  useEffect(() => {
    const h = window.history;
    const proprias = {
      empurrar: Object.prototype.hasOwnProperty.call(h, 'pushState'),
      trocar: Object.prototype.hasOwnProperty.call(h, 'replaceState'),
    };
    const deVerdade: Historico = { empurrar: h.pushState, trocar: h.replaceState };
    historico.current = deVerdade;
    const naEntrada = estadoDoHistorico()[SENTINELA];
    const m = typeof naEntrada === 'string' ? naEntrada : novaMarca();
    marca.current = m;

    // Enquanto a sentinela é a entrada atual, empilhar troca a sentinela (no mesmo caminho, mantendo a marca)
    const mesmoCaminho = (url?: string | URL | null) =>
      url == null || new URL(String(url), window.location.href).pathname === window.location.pathname;
    const trocarASentinela = (dados: unknown, nada: string, url?: string | URL | null) => {
      const comMarca = mesmoCaminho(url) && dados && typeof dados === 'object' ? { ...(dados as object), [SENTINELA]: m } : dados;
      deVerdade.trocar.call(h, comMarca, nada, url);
    };
    const empurrar: History['pushState'] = (dados, nada, url) =>
      naSentinela(m) ? trocarASentinela(dados, nada, url) : deVerdade.empurrar.call(h, dados, nada, url);
    const trocar: History['replaceState'] = (dados, nada, url) =>
      naSentinela(m) ? trocarASentinela(dados, nada, url) : deVerdade.trocar.call(h, dados, nada, url);
    h.pushState = empurrar;
    h.replaceState = trocar;

    const aoVoltar = () => {
      const espera = esperaDaVolta.current;
      if (espera) {
        esperaDaVolta.current = null;
        espera();
        return;
      }
      if (!naGemea(m)) return; // outra entrada (ex.: voltou várias de uma vez pelo menu do Voltar): segue
      if (!atual.current.ativo()) {
        window.history.back(); // a sentinela ficou sem guarda: um toque no Voltar volta uma página
        return;
      }
      criarSentinela(m, deVerdade);
      if (!destinoAtual.current) parar({ tipo: 'voltar' });
    };
    window.addEventListener('popstate', aoVoltar);

    if (atual.current.ativo() && !naSentinela(m)) criarSentinela(m, deVerdade);

    const perguntarAPessoa = () =>
      new Promise<boolean>((responder) => {
        if (destinoAtual.current) return responder(false);
        parar({ tipo: 'pedido', responder });
      });
    const desfazerGuarda = registrarGuarda({ ativo: () => atual.current.ativo(), perguntar: perguntarAPessoa });

    return () => {
      desfazerGuarda();
      window.removeEventListener('popstate', aoVoltar);
      if (h.pushState === empurrar) {
        if (proprias.empurrar) h.pushState = deVerdade.empurrar;
        else delete (h as Partial<History>).pushState;
      }
      if (h.replaceState === trocar) {
        if (proprias.trocar) h.replaceState = deVerdade.trocar;
        else delete (h as Partial<History>).replaceState;
      }
      const pendente = destinoAtual.current;
      if (pendente?.tipo === 'pedido') pendente.responder(false);
    };
  }, []);

  // Uma mudança de endereço dentro da tela pode ter trocado a sentinela: com a guarda ativa, ela volta
  useEffect(() => {
    const de = historico.current;
    if (de && marca.current && atual.current.ativo() && !naSentinela(marca.current)) criarSentinela(marca.current, de);
  }, [local.key]);

  useEffect(() => {
    if (!parado) {
      setPerguntar(false);
      return;
    }
    let valendo = true;
    void antesDeSair().then(
      (resolvido) => {
        if (!valendo) return;
        if (resolvido) bloqueio.proceed();
        else setPerguntar(true);
      },
      () => valendo && setPerguntar(true),
    );
    return () => {
      valendo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parado]);

  // Fechar pelo Esc ou pelo "Fechar" é o mesmo que "Continuar aqui".
  const ficar = () => bloqueio.reset();

  return (
    <Dialog open={parado && perguntar} onOpenChange={(aberto) => !aberto && ficar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{texto}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={ficar}>
            Continuar aqui
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (aoSairMesmoAssim) void aoSairMesmoAssim().finally(() => bloqueio.proceed());
              else bloqueio.proceed();
            }}
          >
            Sair mesmo assim
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
