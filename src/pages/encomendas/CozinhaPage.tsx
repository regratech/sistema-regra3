import { Cozinha } from '@/encomendas/telas/cozinha/cozinha';

/** `/encomendas/cozinha`: as comandas e a equipe da cozinha (o título da tela vem do cabeçalho do Regra+). */
export default function CozinhaPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <Cozinha />
    </div>
  );
}
