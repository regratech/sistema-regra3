import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { registrarGuarda } from '@/cardapios/lib/guarda-de-saida';
import { caminhos } from '@/cardapios/telas/caminhos';

/**
 * MUDANÇA NO REGRA+ (parte 3, Task 4): o Voltar do navegador. Sem `useBlocker`, o jeito de segurar o Voltar é uma entrada a
 * mais no histórico (a "sentinela", o mesmo endereço por cima da entrada do cardápio, a "gêmea"): o Voltar tira a sentinela,
 * fica no mesmo endereço, e o `popstate` abre o aviso.
 *  - As marcas ficam no `history.state` (o React Router ignora as chaves a mais; `usr`, `key` e `idx` são copiados). Quem
 *    manda é o histórico, não a memória da tela: montar de novo em cima de uma sentinela (StrictMode, recarregar) não
 *    empurra outra, e a sentinela de antes de ir à impressão e voltar continua valendo.
 *  - A sentinela só nasce depois de um toque da pessoa com a tela aberta (clique, dedo ou tecla) e com algo a perder, uma
 *    vez: no próprio toque, ou logo depois, quando a mudança que ele fez vale. Nunca ao montar nem dentro do `popstate`: o Chrome pula no Voltar as entradas empilhadas sem toque, e o clique que abriu o cardápio foi na
 *    tela de antes. Depois de um Voltar com aviso, o próximo toque ("Continuar aqui") arma de novo. Quem sai sem ter tocado
 *    em nada cai na rede da MolduraDoEditor (o cardápio novo e intocado é descartado ao desmontar).
 *  - Com a sentinela como entrada atual, um `pushState` para OUTRO caminho (Link, `navigate` de Concluir ou Baixar PDF) a
 *    TROCA em vez de empilhar: o histórico fica como sem a guarda. No mesmo caminho (os passos da proposta, `?passo=`)
 *    empilha normal, com a marca de passo: o Voltar entre os passos não pergunta (o `useBlocker` do gerador também só
 *    segurava mudança de caminho), e em cima de um passo não nasce sentinela.
 *  - "Sair mesmo assim" no Voltar descarta e volta (a sentinela e a gêmea de uma vez) até sair do caminho do cardápio.
 *  - Na gêmea com a guarda já inativa, segue voltando: um toque no Voltar volta uma página.
 *  - Quem sai por fora do roteador (`pedirParaSair`: troca de buffet, Sair da conta) tira a sentinela antes de seguir.
 * Limites conhecidos:
 *  - cardápio aberto direto numa aba nova (sem página antes): 500 ms depois vai para a lista, e a gêmea fica atrás dela;
 *  - o Avançar, depois de sair pelo Voltar, precisa de um toque a mais (a sentinela ficou à frente da gêmea);
 *  - voltar várias páginas de uma vez (o menu do botão Voltar, ao segurar) não é segurado;
 *  - cardápio existente aberto direto numa aba nova e editado tem um Voltar sem efeito;
 *  - sair de um passo da proposta por link ou troca de buffet deixa uma entrada repetida do passo 1.
 */
const SENTINELA = 'r3SentinelaDoCardapio';
const GEMEA = 'r3GemeaDaSentinela';
/** Entrada empilhada por cima de outra do mesmo caminho (um passo): o Voltar dela não sai do cardápio. */
const PASSO = 'r3PassoDoCardapio';

type Destino = { tipo: 'endereco'; para: string } | { tipo: 'voltar' } | { tipo: 'pedido'; responder: (sair: boolean) => void };

function estadoDoHistorico(): Record<string, unknown> {
  const estado: unknown = window.history.state;
  return estado && typeof estado === 'object' ? (estado as Record<string, unknown>) : {};
}

/** As marcas da entrada atual (trocar a entrada no mesmo caminho as mantém). */
function marcasDaEntrada(): Record<string, unknown> {
  return Object.fromEntries(Object.entries(estadoDoHistorico()).filter(([chave]) => [SENTINELA, GEMEA, PASSO].includes(chave)));
}

const naSentinela = () => estadoDoHistorico()[SENTINELA] === true;
const naGemea = () => estadoDoHistorico()[GEMEA] === true;
const emUmPasso = () => estadoDoHistorico()[PASSO] === true;

/** As funções de verdade do histórico (a tela troca as do `window.history` enquanto está montada). */
interface Historico {
  empurrar: History['pushState'];
  trocar: History['replaceState'];
}

/** Marca a entrada atual como a gêmea e empurra a sentinela por cima, no mesmo endereço. */
function criarSentinela(de: Historico) {
  const { [GEMEA]: _gemea, ...base } = estadoDoHistorico();
  de.trocar.call(window.history, { ...base, [GEMEA]: true }, '', window.location.href);
  de.empurrar.call(window.history, { ...base, [SENTINELA]: true }, '', window.location.href);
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
  const { pathname } = useLocation();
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
  /** Falta empurrar a sentinela: só deixa de faltar quando ela é empurrada (um toque sem nada a perder não gasta a vez). */
  const armar = useRef(false);
  /** A pessoa já tocou na tela desde que ela abriu (ou desde o último Voltar). */
  const tocou = useRef(false);
  const tentarArmar = useRef(() => {});
  /** Uma volta pedida por esta tela: o `popstate` dela é desta tela, não da pessoa. */
  const esperaDaVolta = useRef<(() => void) | null>(null);

  /** Sai da sentinela (volta para a gêmea) antes de quem sai por fora do roteador seguir. */
  const sairDaSentinela = () =>
    new Promise<void>((pronto) => {
      if (!naSentinela()) return pronto();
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

  /** O prazo de `voltarDeVez`: some quando a tela sai. */
  const reserva = useRef<ReturnType<typeof setTimeout>>();
  /** "Sair mesmo assim" no Voltar: volta até sair do caminho do cardápio (sem página antes, vai para a lista). */
  const voltarDeVez = () => {
    const aqui = window.location.pathname;
    const voltar = (passos: number) => {
      reserva.current = setTimeout(() => {
        esperaDaVolta.current = null;
        navegar(caminhos.inicio, { replace: true });
      }, 500);
      esperaDaVolta.current = () => {
        clearTimeout(reserva.current);
        if (window.location.pathname === aqui) voltar(-1);
      };
      window.history.go(passos);
    };
    voltar(naSentinela() ? -2 : -1);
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

    const mesmoCaminho = (url?: string | URL | null) =>
      url == null || new URL(String(url), window.location.href).pathname === window.location.pathname;
    const comMarcas = (dados: unknown, marcas: Record<string, unknown>) => ({ ...(dados && typeof dados === 'object' ? dados : {}), ...marcas });
    const empurrar: History['pushState'] = (dados, nada, url) => {
      if (mesmoCaminho(url)) deVerdade.empurrar.call(h, comMarcas(dados, { [PASSO]: true }), nada, url);
      else if (naSentinela()) deVerdade.trocar.call(h, dados, nada, url);
      else deVerdade.empurrar.call(h, dados, nada, url);
    };
    const trocar: History['replaceState'] = (dados, nada, url) =>
      deVerdade.trocar.call(h, mesmoCaminho(url) ? comMarcas(dados, marcasDaEntrada()) : dados, nada, url);
    h.pushState = empurrar;
    h.replaceState = trocar;

    // O primeiro toque da pessoa arma a sentinela (ver no topo). Só conta o que o navegador conta como toque: o dedo e a
    // caneta valem ao soltar, e o Esc não vale.
    armar.current = !naSentinela();
    tocou.current = false;
    tentarArmar.current = () => {
      // Num passo, o Voltar não sai do cardápio: espera
      if (!armar.current || !tocou.current || emUmPasso() || naSentinela() || !atual.current.ativo()) return;
      armar.current = false;
      criarSentinela(deVerdade);
    };
    const aoTocar = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key === 'Escape') return;
      const semMouse = ['touch', 'pen'].includes((e as PointerEvent).pointerType);
      if ((e.type === 'pointerdown' && semMouse) || (e.type === 'pointerup' && !semMouse)) return;
      tocou.current = true;
      tentarArmar.current();
    };
    const TOQUES = ['pointerdown', 'pointerup', 'keydown'];
    TOQUES.forEach((tipo) => document.addEventListener(tipo, aoTocar, true));

    const caminho = window.location.pathname;
    const aoVoltar = () => {
      const espera = esperaDaVolta.current;
      if (espera) {
        esperaDaVolta.current = null;
        espera();
        return;
      }
      if (!naGemea() || window.location.pathname !== caminho) return; // outra entrada (um passo, outra tela): segue
      if (!atual.current.ativo()) {
        window.history.back(); // a sentinela ficou sem guarda: um toque no Voltar volta uma página
        return;
      }
      // A sentinela volta no próximo toque (o "Continuar aqui" ou o "Sair mesmo assim"), não aqui dentro do `popstate`
      armar.current = true;
      tocou.current = false;
      if (!destinoAtual.current) parar({ tipo: 'voltar' });
    };
    window.addEventListener('popstate', aoVoltar);

    const perguntarAPessoa = () =>
      new Promise<boolean>((responder) => {
        if (destinoAtual.current) return responder(false);
        // Nada a perder, mas a sentinela ficou: só a tira, para quem sai trocar a entrada certa do histórico
        if (!atual.current.ativo()) return void sairDaSentinela().then(() => responder(true));
        parar({ tipo: 'pedido', responder });
      });
    const desfazerGuarda = registrarGuarda({ ativo: () => atual.current.ativo() || naSentinela(), perguntar: perguntarAPessoa });

    return () => {
      desfazerGuarda();
      window.removeEventListener('popstate', aoVoltar);
      TOQUES.forEach((tipo) => document.removeEventListener(tipo, aoTocar, true));
      clearTimeout(reserva.current); // já saiu: a reserva não leva para a lista
      tentarArmar.current = () => {};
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
  }, [pathname]); // mudar de caminho arma de novo; a busca (`?passo=`) não

  // O toque vem antes da mudança que ele faz: a cada pintura, confere se a guarda passou a valer
  useEffect(() => tentarArmar.current());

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
