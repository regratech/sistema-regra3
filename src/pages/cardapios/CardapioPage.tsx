// Embrulho da rota /cardapios/:id: traz a tela do cardápio (passos Modelo, Serviços e Formato; os outros chegam depois),
// as fontes dos modelos (num arquivo do Regra+: os copiados do gerador não as importam) e o nome do cardápio para o título.
import '@/cardapios/modelos/assets/fontes/fontes.css';
import { useParams } from 'react-router-dom';
import { useLojaCardapio } from '@/cardapios/telas/cardapio/loja';
import { RotaDoCardapio } from '@/cardapios/telas/cardapio/pagina-cardapio';
import { useNomeNoTitulo } from '@/lib/nome-no-titulo';

export default function CardapioPage() {
  const { id = '' } = useParams();
  // A loja pode ainda guardar o cardápio de antes: só vale o nome do que está aberto.
  const nome = useLojaCardapio((estado) => (estado.cardapio?.id === id ? estado.cardapio.nome : undefined));
  useNomeNoTitulo(nome);
  return <RotaDoCardapio />;
}
