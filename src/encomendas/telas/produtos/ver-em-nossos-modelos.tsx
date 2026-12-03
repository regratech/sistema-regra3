import { LibraryBig } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { NOME_DOS_MODELOS } from '@/encomendas/dominio/nome-dos-modelos';
import { CAMINHO_DOS_MODELOS } from './produtos-regras';

/**
 * "Ver em Modelos festa salva" nas abas "Produtos Festa salva" e "Receitas Festa salva": o caminho para ver e copiar
 * outros itens, com a aba certa já escolhida. Aparece também para quem só lê (papel `leitura`).
 */
export function VerEmNossosModelos({ aba }: { aba: 'produtos' | 'receitas' }) {
  return (
    <div className="mb-4 flex justify-end">
      <Button asChild variant="outline" size="sm">
        <Link to={`${CAMINHO_DOS_MODELOS}?aba=${aba}`}>
          <LibraryBig aria-hidden />
          Ver em {NOME_DOS_MODELOS}
        </Link>
      </Button>
    </div>
  );
}
