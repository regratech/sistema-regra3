// Embrulho da rota /cardapios/propostas/:id: traz a tela da proposta do cliente (passos Cliente, Cardápio, Adicionais,
// Resumo e Visual e PDF), as fontes dos modelos (num arquivo do Regra+: os copiados do gerador não as importam) e o nome
// da proposta para o título.
import '@/cardapios/modelos/assets/fontes/fontes.css';
import { useParams } from 'react-router-dom';
import { useLojaCardapio } from '@/cardapios/telas/cardapio/loja';
import { RotaDaProposta } from '@/cardapios/telas/proposta-cliente/pagina-proposta';
import { useNomeNoTitulo } from '@/lib/nome-no-titulo';

export default function PropostaPage() {
  const { id = '' } = useParams();
  // A loja pode ainda guardar o cardápio de antes: só vale o nome do que está aberto.
  const nome = useLojaCardapio((estado) => (estado.cardapio?.id === id ? estado.cardapio.nome : undefined));
  useNomeNoTitulo(nome);
  return <RotaDaProposta />;
}
