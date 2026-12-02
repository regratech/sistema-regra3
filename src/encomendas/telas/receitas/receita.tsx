import { Check, Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { usePrecos, useReceitas } from '@/encomendas/dados/consultas-da-producao';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { calcularReceita, type PreparoCalculado, type TabelaDePrecos } from '@/encomendas/dominio/custos';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { ehReceitaNova } from '@/encomendas/dominio/fichas';
import type { Receita as DadosDaReceita } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { TabelaDeIngredientes } from '../estoque/tabela-de-ingredientes';
import { Alerta } from '../pedidos/alerta';
import { Voltar } from '../pedido/voltar';
import { ExcluirReceita } from './excluir-receita';
import { FichaDaReceitaNova } from './ficha-da-receita-nova';
import { PassoAPasso } from './passo-a-passo';
import { Carregando, Numero, SeletorDeEscala, VerPreparoPronto } from './pecas-da-receita';
import { CAMINHO_DAS_RECEITAS, META_DO_PREPARO, numeroDaReceita, PREPARO_PEQUENO } from './receitas-regras';

const SOBRETITULO = 'text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';
const CARTAO = 'rounded-xl border bg-card shadow-sm';

/**
 * `/encomendas/receitas/:id`: a receita com a conta pela tabela de preços, a escala e o passo a passo. Quem só lê
 * (papel `leitura`, ou o papel ainda não chegou) vê tudo, sem nada que grava.
 */
export function Receita() {
  const { id = '' } = useParams();
  const receitas = useReceitas();
  const precos = usePrecos();
  if (receitas.isLoading || precos.isLoading) return <Carregando />;
  if (receitas.isError || precos.isError) return <Alerta className="mt-8">Não foi possível carregar a receita.</Alerta>;
  const receita = receitas.data?.find((r) => r.id === id);
  // a lista ainda está sendo relida (ex.: a receita acabou de ser criada): espera antes de dizer que não existe
  if ((!receita && receitas.isFetching) || (!precos.data && precos.isFetching)) return <Carregando />;
  if (!receita || !precos.data) return <Alerta className="mt-8">Receita não encontrada.</Alerta>;
  // receita nova (insumos e preparos prontos): a ficha técnica dela; as da planilha seguem como sempre
  if (ehReceitaNova(receita)) return <FichaDaReceitaNova receita={receita} />;
  return <Ficha receita={receita} precos={precos.data} />;
}

function Ficha({ receita, precos }: { receita: DadosDaReceita; precos: TabelaDePrecos }) {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const [escala, setEscala] = useState(1);
  const preparos = calcularReceita(receita, precos);
  const principal = preparos[0];
  const nomes = receita.blocos.map((b) => b.nome);

  return (
    <div className="mt-4 grid max-w-4xl gap-6">
      <Voltar destino={CAMINHO_DAS_RECEITAS} />
      <header className="-mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className={SOBRETITULO}>{emFrase(receita.categoria)}</p>
          {/* o título da tela vem do cabeçalho do Regra+: aqui o nome da receita não é <h1> */}
          <h2 className="mt-1.5 text-[26px] font-semibold leading-tight sm:text-[32px]">{emFrase(receita.titulo)}</h2>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <VerPreparoPronto receitaId={receita.id} />
          {podeGravar && <ExcluirReceita receita={receita} />}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        </div>
      </header>

      <section aria-label="Números da receita" className={cn(CARTAO, 'overflow-hidden')}>
        {principal && (
          <div className="grid grid-cols-2 sm:grid-cols-3">
            <Numero rotulo="Custo total" destaque className="col-span-2 border-b border-border/70 sm:order-2 sm:col-span-1 sm:border-x sm:border-b-0">
              {formatarReais(principal.total * escala)}
            </Numero>
            <Numero rotulo="Rendimento" className="sm:order-1">
              {numeroDaReceita(principal.peso * escala)} <span className="text-[0.7em] font-medium text-muted-foreground">g</span>
            </Numero>
            <Numero rotulo="Custo por kg" className="border-l border-border/70 sm:order-3 sm:border-l-0">
              {formatarReais(principal.custoPorKg)}
            </Numero>
          </div>
        )}
        <div className={cn('grid gap-2 bg-muted/50 px-5 py-3.5 print:hidden', principal && 'border-t border-border/70')}>
          <SeletorDeEscala escala={escala} aoMudar={setEscala} />
          {podeGravar && escala !== 1 && <p className="text-[13px] font-medium text-foreground">Para editar, volte à escala 1×.</p>}
        </div>
      </section>

      {receita.blocos.map((b, i) => (
        <Preparo key={`${b.nome}-${i}`} receita={receita} indice={i} preparo={preparos[i]} nomes={nomes} escala={escala} podeGravar={podeGravar} />
      ))}
    </div>
  );
}

interface PreparoProps {
  receita: DadosDaReceita;
  indice: number;
  preparo: PreparoCalculado;
  nomes: string[];
  escala: number;
  podeGravar: boolean;
}

function Preparo({ receita, indice, preparo, nomes, escala, podeGravar }: PreparoProps) {
  const bloco = receita.blocos[indice];
  const [salvo, setSalvo] = useState(false);
  const relogio = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(relogio.current), []);
  /** Mostra "Salvo" por 2 s (cada nova gravação recomeça a contagem). */
  function marcarSalvo() {
    setSalvo(true);
    clearTimeout(relogio.current);
    relogio.current = setTimeout(() => setSalvo(false), 2000);
  }
  const meta = META_DO_PREPARO.filter((k) => bloco.meta[k]?.trim());

  return (
    <section aria-label={bloco.nome} className={cn(CARTAO, 'grid gap-6 p-5 sm:p-7', bloco.ingredientes.length <= PREPARO_PEQUENO && 'print:break-inside-avoid')}>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 className="text-[19px] font-semibold leading-snug sm:text-xl">{emFrase(bloco.nome)}</h2>
          {salvo && (
            <span role="status" className="flex items-center gap-1 text-[12px] font-medium text-success print:hidden">
              <Check className="h-3.5 w-3.5" aria-hidden />
              Salvo
            </span>
          )}
        </div>
        {meta.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {meta.map((k) => (
              <li key={k} className="rounded-full border border-border/80 bg-muted/60 px-3 py-1 text-[12px] leading-snug">
                <span className="font-semibold">{k}</span> <span className="text-muted-foreground">{bloco.meta[k]}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <TabelaDeIngredientes preparo={preparo} nomesDosPreparos={nomes} escala={escala} aoSalvar={marcarSalvo} somenteLeitura={!podeGravar} />
      <div className="border-t border-border/70 pt-6">
        <PassoAPasso receita={receita} indice={indice} editavel={escala === 1 && podeGravar} />
      </div>
      {bloco.observacoes.length > 0 && (
        <div className="grid gap-2 rounded-md bg-muted/50 px-4 py-3.5">
          <h3 className={SOBRETITULO}>Observações</h3>
          <ul className="grid list-disc gap-1 pl-4 text-[13.5px] text-muted-foreground marker:text-muted-foreground">
            {bloco.observacoes.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
