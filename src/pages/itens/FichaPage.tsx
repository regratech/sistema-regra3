// `/itens/fichas/:id` (26/11/2026): uma ficha técnica ou um preparo aberto. Fora do menu, como as listas.
//
// O título do cabeçalho é "Ficha técnica" (page-title); o nome vem no corpo como título de segundo nível.
// O escopo é o do módulo Produtos: o admin abre a biblioteca, o buffet abre as próprias fichas e as da
// biblioteca (estas com "da Regra 3" e nunca editáveis por ele). Ficha de outro buffet não abre.
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { useCadastroDasFichas } from '@/itens/dados/fichas-consultas';
import { calcularFicha } from '@/itens/dominio/fichas';
import { FichaTecnicaAberta } from '@/itens/telas/ficha-tecnica';

const VOLTAR = 'flex w-fit items-center gap-1.5 rounded-md px-2 py-1 -ml-2 text-[13px] font-medium text-primary transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export default function FichaPage() {
  const { id = '' } = useParams();
  const escopo = useProdutosEscopo();
  const { cadastro, carregando, erro } = useCadastroDasFichas(escopo);

  const achada = cadastro?.fichas.get(id);
  // A da biblioteca (sem empresa) ou a do próprio dono do escopo; a de outro buffet fica como não encontrada.
  const ficha = achada && (achada.empresa_id == null || achada.empresa_id === escopo.empresaId) ? achada : null;
  const calculo = useMemo(() => (cadastro && ficha ? calcularFicha(ficha.id, cadastro) : null), [cadastro, ficha]);

  if (erro) {
    return (
      <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6">
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
          {/* TEXTO NOVO */}
          Não foi possível abrir a ficha: {(erro as Error).message}
        </p>
      </div>
    );
  }

  if (carregando || !cadastro) {
    return (
      <div className="flex min-h-[40vh] max-w-7xl items-center justify-center px-4 md:px-8">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!ficha || !calculo) {
    return (
      <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
        <div className="rounded-lg border border-dashed border-border px-6 py-14 text-center text-[13px] text-muted-foreground">
          <p>Ficha não encontrada.{/* TEXTO NOVO */}</p>
          <Link to="/itens/fichas" className="mt-2 inline-block font-medium text-primary hover:underline">
            Voltar para as fichas{/* TEXTO NOVO */}
          </Link>
        </div>
      </div>
    );
  }

  // Ficha da biblioteca vista pelo buffet: etiqueta e nunca editável (o admin cuida da biblioteca).
  const daRegra3 = ficha.empresa_id == null && !escopo.isAdmin;
  const lista = ficha.tipo === 'preparo' ? { para: '/itens/preparos', rotulo: 'Preparos' } : { para: '/itens/fichas', rotulo: 'Fichas técnicas' };

  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <Link to={lista.para} className={`${VOLTAR} mb-3`}>
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {lista.rotulo}
      </Link>
      {/* A key troca a tela inteira quando o link de um preparo abre outra ficha. */}
      <FichaTecnicaAberta
        key={ficha.id}
        ficha={ficha}
        calculo={calculo}
        daRegra3={daRegra3}
        podeEditar={escopo.podeEditar && !daRegra3}
        // O formulário da ficha (editar e duplicar) entra na Task 7 do passo 2.
        onEditar={() => {}}
        onDuplicar={() => {}}
      />
    </div>
  );
}
