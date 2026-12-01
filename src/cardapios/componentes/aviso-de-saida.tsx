import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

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
  // segurados aqui (na fase de captura, antes do roteador) e o recarregar/fechar do navegador usa `beforeunload`. O Voltar
  // do navegador e a navegação feita pelo código da tela não passam por aqui (com BrowserRouter não há como bloqueá-los).
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [destino, setDestino] = useState<string | null>(null);
  const [perguntar, setPerguntar] = useState(false);
  const parado = destino !== null;
  // Os valores de agora, para os ouvintes (registrados uma vez) não ficarem com os de um render velho
  const atual = useRef({ ativo, ignorar, pathname });
  atual.current = { ativo, ignorar, pathname };
  const bloqueio = {
    proceed: () => {
      const para = destino;
      setDestino(null);
      if (para) navegar(para);
    },
    reset: () => setDestino(null),
  };

  useEffect(() => {
    const aoDescarregar = (e: BeforeUnloadEvent) => {
      if (!atual.current.ativo()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    const aoClicar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const para = new URL(link.href, window.location.href);
      if (para.origin !== window.location.origin) return;
      const { ativo: ativo_, ignorar: ignorar_, pathname: aqui } = atual.current;
      if (para.pathname === aqui || (ignorar_?.(para.pathname) ?? false) || !ativo_()) return;
      e.preventDefault();
      e.stopPropagation();
      setDestino(para.pathname + para.search + para.hash);
    };
    window.addEventListener('beforeunload', aoDescarregar);
    document.addEventListener('click', aoClicar, true);
    return () => {
      window.removeEventListener('beforeunload', aoDescarregar);
      document.removeEventListener('click', aoClicar, true);
    };
  }, []);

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
