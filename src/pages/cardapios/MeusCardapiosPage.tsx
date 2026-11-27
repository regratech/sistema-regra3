// Embrulho da rota /cardapios: só traz a tela. As fontes dos modelos entram aqui, num arquivo do Regra+ (os arquivos
// copiados do gerador não as importam: no gerador quem faz isso é o main.tsx).
import '@/cardapios/modelos/assets/fontes/fontes.css';
import { MeusCardapios } from '@/cardapios/telas/inicio/meus-cardapios';

export default function MeusCardapiosPage() {
  return <MeusCardapios />;
}
