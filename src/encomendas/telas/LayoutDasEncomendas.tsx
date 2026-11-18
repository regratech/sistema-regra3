// A casca de toda a aba Encomendas: liga o vigia da versão uma vez e, antes de
// abrir qualquer tela, confere a entrada (sem vínculo, bloqueado, falha).
import { Outlet } from 'react-router-dom';
import { useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { useVigiaDasEncomendas } from '@/encomendas/dados/vigia';
import { CarregandoAEntrada, ErroDaEntrada } from './estado-da-entrada';

export default function LayoutDasEncomendas() {
  useVigiaDasEncomendas();
  const { data, error, isLoading, refetch } = useEntradaNasEncomendas();

  if (isLoading) return <CarregandoAEntrada />;
  if (error || !data) return <ErroDaEntrada erro={error} aoTentarDeNovo={() => refetch()} />;
  return <Outlet />;
}
