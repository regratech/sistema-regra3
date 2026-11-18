import { rotuloDoVeiculo, type Veiculo } from '@/encomendas/dominio/veiculos';

/** Nome e placa do veículo do pedido; "Veículo excluído" se o id não existe mais; nada se o pedido não tem veículo. */
export function nomeDoVeiculo(veiculoId: string | undefined, veiculos: Veiculo[] | undefined): string | null {
  if (!veiculoId || !veiculos) return null;
  const v = veiculos.find((x) => x.id === veiculoId);
  return v ? rotuloDoVeiculo(v) : 'Veículo excluído';
}
