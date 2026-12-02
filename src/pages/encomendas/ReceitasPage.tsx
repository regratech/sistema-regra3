import { ListaDeReceitas } from '@/encomendas/telas/receitas/lista-de-receitas';

/** `/encomendas/receitas`: as receitas da loja (o título da tela vem do cabeçalho do Regra+). */
export default function ReceitasPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <ListaDeReceitas />
    </div>
  );
}
