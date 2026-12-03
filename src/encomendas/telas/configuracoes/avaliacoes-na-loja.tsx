import { Star } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { avaliacoesLigadasDe } from '@/encomendas/dominio/avaliacoes';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { useSalvarConfiguracao } from '../produtos/usar-salvar-configuracao';
import { CorpoDaSecao, SecaoDeConfiguracao } from './secao';
import { useConfiguracaoDoCartao } from './usar-configuracao-da-pagina';

/**
 * Avaliações (pedido da dona de 13/11/2026): a chave que liga e desliga as avaliações na loja, na hora (como a da vitrine
 * aberta). Sem nunca ter sido ligada, desligadas: a vitrine não mostra as estrelas nem a página "Avaliações" e o cliente
 * não avalia. Desligadas, o administrador continua vendo as que já há.
 */
export function SecaoAvaliacoesNaLoja() {
  const atual = useConfiguracaoDoCartao();
  const [ligadas, setLigadas] = useState<boolean>();
  const mostradas = ligadas ?? avaliacoesLigadasDe(atual.data?.avaliacoesLigadas);
  // grava só a chave sobre o que está guardado; se não gravar, o botão volta
  const salvar = useSalvarConfiguracao(() => undefined);
  function alternar() {
    const novas = !mostradas;
    setLigadas(novas);
    salvar.mutate({ avaliacoesLigadas: novas }, { onError: () => setLigadas(!novas) });
  }
  return (
    <SecaoDeConfiguracao titulo="Avaliações" icone={Star}>
      {() => (
        <CorpoDaSecao>
          <Button
            type="button"
            variant="outline"
            aria-pressed={mostradas}
            disabled={salvar.isPending || !atual.data}
            onClick={alternar}
            className={cn('w-fit', mostradas ? 'bg-accent text-accent-foreground' : 'text-muted-foreground')}
          >
            <Star aria-hidden />
            <span className="sr-only">Avaliações </span>
            {mostradas ? 'Ligadas' : 'Desligadas'}
          </Button>
          {salvar.isError && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
        </CorpoDaSecao>
      )}
    </SecaoDeConfiguracao>
  );
}
