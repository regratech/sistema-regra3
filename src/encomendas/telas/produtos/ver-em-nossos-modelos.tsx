import { LibraryBig } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NOME_DOS_MODELOS } from '@/encomendas/dominio/nome-dos-modelos';
import { ENDERECO_DOS_NOSSOS_MODELOS } from './produtos-regras';

/**
 * "Ver em Nossos modelos" na aba "Produtos Festa salva": o caminho para copiar outros itens. Nossos modelos ainda é a
 * tela do sistema de sempre (a aba dos produtos já vem escolhida), aberta em outra aba.
 */
export function VerEmNossosModelos({ aba }: { aba: 'produtos' | 'receitas' }) {
  return (
    <div className="mb-4 flex justify-end">
      <Button asChild variant="outline" size="sm">
        <a href={`${ENDERECO_DOS_NOSSOS_MODELOS}?aba=${aba}`} target="_blank" rel="noopener noreferrer">
          <LibraryBig aria-hidden />
          Ver em {NOME_DOS_MODELOS}
        </a>
      </Button>
    </div>
  );
}
