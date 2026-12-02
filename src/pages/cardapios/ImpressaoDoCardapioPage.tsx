// A rota /cardapios/:id/imprimir: o cardápio em PDF, só as páginas (fora da moldura do app, ver ROTA_DE_IMPRESSAO). Não passa pelo
// LayoutDosCardapios, então monta o servidor dos cardápios aqui; ele já lê o buffet escolhido pelo admin no seletor (ComEscopoDoAdmin),
// e a impressão sai do dono certo. As fontes dos modelos entram por este arquivo, não pelos copiados.
import '@/cardapios/modelos/assets/fontes/fontes.css';
import { ServidorDosCardapios } from '@/cardapios/dados/servidor-do-escopo';
import { RotaDeImpressao } from '@/cardapios/telas/proposta/impressao';

export default function ImpressaoDoCardapioPage() {
  return (
    <ServidorDosCardapios>
      {/* MUDANÇA NO REGRA+: o tema dos Cardápios vale para os botões da barra (a impressão fica fora do LayoutDosCardapios) */}
      <div className="tema-cardapios">
        <RotaDeImpressao />
      </div>
    </ServidorDosCardapios>
  );
}
