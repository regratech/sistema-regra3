import { Receita } from '@/encomendas/telas/receitas/receita';

/** `/encomendas/receitas/:id`: a receita da loja (o título da tela vem do cabeçalho do Regra+). */
export default function ReceitaPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <Receita />
    </div>
  );
}
