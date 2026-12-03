// A rota /cardapios/propostas/:id/resumo: o resumo do evento em PDF para o cliente (fora da moldura do app, ver ROTA_DE_IMPRESSAO).
// Como a impressão do cardápio, monta o servidor dos cardápios aqui (que lê o buffet escolhido pelo admin) e importa as fontes.
import '@/cardapios/modelos/assets/fontes/fontes.css';
import { ServidorDosCardapios } from '@/cardapios/dados/servidor-do-escopo';
import { RotaDoResumoImpresso } from '@/cardapios/telas/proposta-cliente/resumo-impresso';

export default function ResumoDaPropostaPage() {
  return (
    <ServidorDosCardapios>
      {/* MUDANÇA NO REGRA+: o tema dos Cardápios vale para os botões da barra (a impressão fica fora do LayoutDosCardapios) */}
      <div className="tema-cardapios">
        <RotaDoResumoImpresso />
      </div>
    </ServidorDosCardapios>
  );
}
