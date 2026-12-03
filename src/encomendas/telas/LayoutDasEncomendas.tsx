// A casca de toda a aba Encomendas: liga o vigia da versão uma vez e, antes de
// abrir qualquer tela, confere a entrada (sem vínculo, bloqueado, falha) e tira do
// cache o que foi lido para outra conta ou outra loja.
import { Outlet } from 'react-router-dom';
import { useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { useCacheDestaLoja } from '@/encomendas/dados/dono-do-cache';
import { useVigiaDasEncomendas } from '@/encomendas/dados/vigia';
import { CarregandoAEntrada, ErroDaEntrada } from './estado-da-entrada';

export default function LayoutDasEncomendas() {
  useVigiaDasEncomendas();
  const { data, error, isLoading, refetch } = useEntradaNasEncomendas();
  const doDono = useCacheDestaLoja();

  if (isLoading) return <CarregandoAEntrada />;
  if (!data) return <ErroDaEntrada erro={error} aoTentarDeNovo={() => refetch()} />;
  if (!doDono) return <CarregandoAEntrada />;
  return <Outlet />;
}
