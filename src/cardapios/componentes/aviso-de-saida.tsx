import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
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
  const bloqueio = useBlocker(
    ({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && !(ignorar?.(nextLocation.pathname) ?? false) && ativo(),
  );
  const [perguntar, setPerguntar] = useState(false);
  const parado = bloqueio.state === 'blocked';

  useEffect(() => {
    if (!parado) {
      setPerguntar(false);
      return;
    }
    let valendo = true;
    void antesDeSair().then(
      (resolvido) => {
        if (!valendo) return;
        if (resolvido) bloqueio.proceed?.();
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
  const ficar = () => bloqueio.reset?.();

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
              if (aoSairMesmoAssim) void aoSairMesmoAssim().finally(() => bloqueio.proceed?.());
              else bloqueio.proceed?.();
            }}
          >
            Sair mesmo assim
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
