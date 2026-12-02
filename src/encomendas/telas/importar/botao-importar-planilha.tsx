import { FileSpreadsheet } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { TipoDeImportacao } from '@/encomendas/dominio/importacao';

/** A janela da importação (e as regras dela) só carrega ao abrir: a tela principal não cresce. */
const JanelaDeImportacao = lazy(() => import('./importar-planilha').then((m) => ({ default: m.JanelaDeImportacao })));

/** O botão "Importar planilha" de uma página e a janela dele. `tipos`: o que esta página importa (o primeiro abre). */
export function BotaoImportarPlanilha({ tipos }: { tipos: TipoDeImportacao[] }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setAberta(true)}>
        <FileSpreadsheet aria-hidden />
        Importar planilha
      </Button>
      {aberta && (
        <Suspense fallback={null}>
          <JanelaDeImportacao tipos={tipos} aoFechar={() => setAberta(false)} />
        </Suspense>
      )}
    </>
  );
}
