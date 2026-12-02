// `/itens/fichas/:id` (26/11/2026): uma ficha técnica ou um preparo aberto. Fora do menu, como as listas.
//
// O título do cabeçalho é "Ficha técnica" (page-title); o nome vem no corpo como título de segundo nível.
// O escopo é o do módulo Produtos: o admin abre a biblioteca e o buffet abre as próprias fichas. Hoje o buffet só
// carrega as fichas dele (`listarFichas` filtra por `empresa_id`), então o caminho "da Regra 3" (ficha da biblioteca
// com a etiqueta e nunca editável pelo buffet) é defesa em profundidade até a biblioteca abrir para os buffets
// (passo 5). Ficha de outro buffet não abre.
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { useCadastroDasFichas } from '@/itens/dados/fichas-consultas';
import { diferencasDaFicha } from '@/itens/dominio/biblioteca';
import { calcularFicha, type ComponenteDaFicha } from '@/itens/dominio/fichas';
import { AbasDoCadastro } from '@/itens/telas/abas-do-cadastro';
import { AtualizacaoDaRegra3 } from '@/itens/telas/atualizacao-da-regra3';
import { useAvisosDaRegra3 } from '@/itens/telas/avisos-da-regra3';
import { FichaTecnicaAberta } from '@/itens/telas/ficha-tecnica';
import { FormularioDaFicha } from '@/itens/telas/formulario-da-ficha';

const SEM_COMPONENTES: readonly ComponenteDaFicha[] = [];

const VOLTAR = 'flex w-fit items-center gap-1.5 rounded-md px-2 py-1 -ml-2 text-[13px] font-medium text-primary transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export default function FichaPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const escopo = useProdutosEscopo();
  const { cadastro, carregando, erro } = useCadastroDasFichas(escopo);
  const avisos = useAvisosDaRegra3(escopo);
  // O formulário aberto: editar esta ficha ou abrir uma cópia dela como nova.
  const [formulario, setFormulario] = useState<'editar' | 'duplicar' | null>(null);

  const achada = cadastro?.fichas.get(id);
  // A do próprio dono do escopo ou a da biblioteca (sem empresa: hoje só o admin a carrega; para o buffet é defesa
  // em profundidade até o passo 5); a de outro buffet fica como não encontrada.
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
      <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6 animate-fade-in">
        <AbasDoCadastro className="mb-4" marcar="/itens/fichas" />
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
  const podeEditar = escopo.podeEditar && !daRegra3;

  // A Regra 3 mudou a ficha de que esta cópia veio (o admin nunca vê; quem só lê vê sem os botões).
  const origem = !daRegra3 && avisos.atualizado('ficha', ficha) ? avisos.origemDaFicha(ficha) : null;
  const aviso = origem ? (
    <AtualizacaoDaRegra3
      tipo="ficha"
      diferencas={diferencasDaFicha(ficha, origem)}
      componentes={avisos.mudancaDaFicha(ficha, origem, cadastro)}
      custoEhDoBuffet={false}
      somenteLeitura={!podeEditar}
      ocupado={avisos.ocupado}
      onTrazer={() => avisos.trazer('ficha', ficha.id, false)}
      onUsarCusto={() => avisos.trazer('ficha', ficha.id, true)}
      onManter={() => avisos.manter('ficha', [ficha.id])}
    />
  ) : null;

  return (
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6 animate-fade-in">
      <AbasDoCadastro className="mb-4" marcar={lista.para === '/itens/preparos' ? '/itens/preparos' : '/itens/fichas'} />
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
        podeEditar={podeEditar}
        onEditar={() => setFormulario('editar')}
        onDuplicar={() => setFormulario('duplicar')}
        aviso={aviso}
      />
      {podeEditar && (
        <FormularioDaFicha
          key={`formulario-${ficha.id}`}
          tipo={ficha.tipo}
          ficha={ficha}
          componentes={cadastro.componentes.get(ficha.id) ?? SEM_COMPONENTES}
          aberto={formulario != null}
          duplicar={formulario === 'duplicar'}
          onFechar={(salvaId) => {
            setFormulario(null);
            // A cópia gravada é outra ficha: abre ela.
            if (salvaId && salvaId !== ficha.id) navigate(`/itens/fichas/${salvaId}`);
          }}
        />
      )}
    </div>
  );
}
