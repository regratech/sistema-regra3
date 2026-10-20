// O endereço antigo da proposta (/produtos/precificacao/:id/proposta). Desde
// 16/10/2026 a proposta mora em abas dentro do orçamento (pedido da dona:
// "coloca as abas de montar proposta já aqui no orçamento"), então este
// endereço só leva para lá, já na aba Visual e PDF. A impressão
// (.../proposta/imprimir) continua com a página dela.
import { Navigate, useParams } from 'react-router-dom';

export default function PropostaPage() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/produtos/precificacao/${id ?? 'novo'}?aba=visual`} replace />;
}
