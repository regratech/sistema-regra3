import { Globe } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { CorpoDaSecao, SecaoDeConfiguracao } from './secao';

/**
 * "Sua vitrine" (pedido da dona de 04/11/2026): o endereço da loja, para abrir e copiar. Quem diz o endereço é o servidor,
 * na entrada; sem ele, nada aparece. Não grava nada: vale também para a leitura (`livre`).
 */
export function SuaVitrine() {
  const endereco = useEntradaNasEncomendas().data?.loja?.endereco;
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const espera = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(espera);
  }, [copiado]);
  if (!endereco) return null;
  const semProtocolo = endereco.replace(/^https?:\/\//, '');
  const completo = semProtocolo === endereco ? `https://${endereco}` : endereco;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(completo);
      setCopiado(true);
    } catch {
      // sem área de transferência: o endereço continua à vista para copiar à mão
    }
  }

  return (
    <SecaoDeConfiguracao titulo="Sua vitrine" icone={Globe} livre>
      {() => (
        <CorpoDaSecao>
          <div className="flex flex-wrap items-center gap-3">
            <a href={completo} target="_blank" rel="noreferrer" className="min-w-0 flex-1 break-all text-sm text-foreground underline-offset-4 hover:underline">
              {semProtocolo}
            </a>
            <div className="flex shrink-0 gap-2">
              <Button asChild variant="outline" size="sm">
                <a href={completo} target="_blank" rel="noreferrer" aria-label="Abrir a vitrine em outra aba">
                  Abrir
                </a>
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void copiar()}>
                {copiado ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
          </div>
        </CorpoDaSecao>
      )}
    </SecaoDeConfiguracao>
  );
}
