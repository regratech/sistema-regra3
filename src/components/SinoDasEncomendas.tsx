// O sino da Caixa de entrada das Encomendas no cabeçalho, ao lado do atalho da Agenda. Só nas telas /encomendas e para
// quem tem a liberação: fora delas nem o código do sino é carregado, nem nada é pedido ao servidor das Encomendas.
// Os dois cabeçalhos (celular e computador) ficam montados ao mesmo tempo; a consulta é a mesma, então o pedido é um só.
import { Component, Suspense, lazy, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAcesso } from '@/hooks/use-acesso';

const SinoDaCaixa = lazy(() => import('@/encomendas/telas/caixa/sino-da-caixa'));

// O cabeçalho fica fora de qualquer outra proteção: sem isto, um sino que não carrega (rede caída, versão nova
// publicada) levaria o app inteiro junto. O cabeçalho só fica sem o sino até a página ser recarregada.
class SemDerrubarOCabecalho extends Component<{ children: ReactNode }, { falhou: boolean }> {
  state = { falhou: false };
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  render() {
    return this.state.falhou ? null : this.props.children;
  }
}

export default function SinoDasEncomendas({ className }: { className?: string }) {
  const { pode } = useAcesso();
  const { pathname } = useLocation();
  const naAba = pathname === '/encomendas' || pathname.startsWith('/encomendas/');
  if (!naAba || !pode('encomendas')) return null;
  return (
    <SemDerrubarOCabecalho>
      <Suspense fallback={null}>
        <SinoDaCaixa className={className} />
      </Suspense>
    </SemDerrubarOCabecalho>
  );
}
