import { FormularioDaReceita } from '@/encomendas/telas/receitas/formulario-receita';

/** `/encomendas/receitas/nova` e `/encomendas/receitas/:id/editar` (o título da tela vem do cabeçalho do Regra+). */
export default function FormularioDaReceitaPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <FormularioDaReceita />
    </div>
  );
}
