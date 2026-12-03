import { AcessosDaEquipe } from '@/encomendas/telas/acessos/acessos-da-equipe';

/** `/encomendas/configuracoes/acessos`: as contas da Cozinha e os entregadores (o título da tela vem do cabeçalho do Regra+). */
export default function AcessosDaEquipePage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <AcessosDaEquipe />
    </div>
  );
}
