import { CaixaDeEntrada } from '@/encomendas/telas/caixa/caixa-de-entrada';

/** `/encomendas/caixa-de-entrada`: os avisos do Festa salva e o que aconteceu na loja (o título da tela vem do cabeçalho do Regra+). */
export default function CaixaDeEntradaPage() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <CaixaDeEntrada />
    </div>
  );
}
