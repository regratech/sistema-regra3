// A setinha que sai da tela de um cartão (Alimentos, Acervo, Fichas, Biblioteca...) e volta para a Início do cadastro
// (02/12/2026, pedido do dono: os cartões já são a navegação, então nada de faixa de abas). Fica na barra que gruda no
// topo, antes da busca: continua à mão com a lista rolada.
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

const ROTULO = 'Voltar para o cadastro de itens'; // TEXTO NOVO

export function VoltarAoCadastro() {
  return (
    <Link
      to="/itens"
      aria-label={ROTULO}
      title={ROTULO}
      // h-10: a altura única dos controles da barra.
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
    >
      <ArrowLeft className="h-[18px] w-[18px]" aria-hidden />
    </Link>
  );
}
