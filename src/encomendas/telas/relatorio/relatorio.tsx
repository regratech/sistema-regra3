import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import type { Pedido } from '@/encomendas/dominio/pedidos';
import { mesDe, relatorio } from '@/encomendas/dominio/relatorio';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { CARTAO, SOBRETITULO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { TABELA } from '../producao/regras-da-producao';
import { quantidadeVendida } from './quantidade-vendida';

function Numero({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className={SOBRETITULO}>{rotulo}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums sm:text-[22px]">{children}</p>
    </div>
  );
}

interface LinhaDeVendas {
  chave: string;
  nome: ReactNode;
  quantidade: ReactNode;
  valor: number;
  /** Sem nenhum pedido: a linha fica apagada. */
  vazia?: boolean;
}

/**
 * Uma tabela do relatório: o nome, a quantidade e o valor. No celular o nome e a quantidade quebram a linha (só o valor
 * fica inteiro), para a tela nunca rolar para o lado.
 */
function TabelaDeVendas({ titulo, colunas, linhas }: { titulo: string; colunas: [nome: string, quantidade: string]; linhas: LinhaDeVendas[] }) {
  return (
    <section className={cn(CARTAO, 'min-w-0 p-4 sm:p-5')}>
      <h2 className="mb-3 text-lg font-semibold">{titulo}</h2>
      <table aria-label={titulo} className={TABELA.tabela}>
        <thead>
          <tr>
            <th className={cn(TABELA.cabeca, 'w-[45%] pr-3 sm:w-auto')}>{colunas[0]}</th>
            <th className={cn(TABELA.cabeca, 'pr-3 text-right')}>{colunas[1]}</th>
            <th className={cn(TABELA.cabeca, 'text-right')}>Valor</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave} className={cn(l.vazia && 'text-muted-foreground')}>
              <td className={cn(TABELA.celula, 'pr-3 [overflow-wrap:anywhere]')}>{l.nome}</td>
              <td className={cn(TABELA.celula, TABELA.numero, 'whitespace-normal pr-3 sm:whitespace-nowrap')}>{l.quantidade}</td>
              <td className={cn(TABELA.celula, TABELA.numero)}>{formatarReais(l.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** As vendas de um período (padrão: o mês de hoje), por produto, por situação e por forma de pagamento. Só leitura: igual para os dois papéis. */
export function Relatorio() {
  const id = useId();
  const lista = useQuery({ queryKey: chavesDasEncomendas.pedidos, queryFn: () => chamarRepositorio<Pedido[]>('pedidos', 'listar') });
  const [periodo, setPeriodo] = useState(() => mesDe(new Date()));

  if (lista.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />;
  if (lista.isError) return <Alerta>Não foi possível carregar os pedidos.</Alerta>;

  const invertido = periodo.de && periodo.ate && periodo.de > periodo.ate;
  const r = relatorio(lista.data ?? [], periodo.de, periodo.ate);

  return (
    <>
      <div className={cn(CARTAO, 'mb-5 grid grid-cols-2 gap-3 p-4 print:hidden sm:flex sm:gap-6')}>
        {(['de', 'ate'] as const).map((campo) => (
          <div key={campo} className="grid min-w-0 gap-1.5">
            <Label htmlFor={`${id}-${campo}`}>{campo === 'de' ? 'De' : 'Até'}</Label>
            <Input
              id={`${id}-${campo}`}
              type="date"
              className="min-w-0 px-2 tabular-nums sm:w-44 sm:px-3"
              value={periodo[campo]}
              onChange={(e) => setPeriodo((atual) => ({ ...atual, [campo]: e.target.value }))}
            />
          </div>
        ))}
      </div>

      {invertido ? (
        <Alerta>A data inicial precisa vir antes da final.</Alerta>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          <section aria-label="Números do período" className={cn(CARTAO, 'grid grid-cols-2 gap-x-4 gap-y-5 p-4 sm:grid-cols-4 sm:gap-x-6 sm:p-5')}>
            <Numero rotulo="Pedidos">{r.pedidos}</Numero>
            <Numero rotulo="Total vendido">{formatarReais(r.totalVendido)}</Numero>
            <Numero rotulo="Pagamento confirmado">{formatarReais(r.totalConfirmado)}</Numero>
            <Numero rotulo="Ticket médio">{formatarReais(r.ticketMedio)}</Numero>
          </section>

          {!r.pedidos ? (
            <p className={cn(CARTAO, 'p-5 text-muted-foreground')}>Nenhum pedido no período.</p>
          ) : (
            <>
              <TabelaDeVendas
                titulo="Por produto"
                colunas={['Produto', 'Quantidade']}
                linhas={r.porProduto.map((v) => ({
                  chave: v.produtoId,
                  nome: <span className="font-semibold">{emFrase(v.nome)}</span>,
                  quantidade: quantidadeVendida(v),
                  valor: v.valor,
                }))}
              />
              <TabelaDeVendas
                titulo="Por situação do pagamento"
                colunas={['Situação', 'Pedidos']}
                linhas={r.porSituacao.map((s) => ({ chave: s.situacao, nome: emFrase(s.situacao), quantidade: s.pedidos, valor: s.valor, vazia: !s.pedidos }))}
              />
              <TabelaDeVendas
                titulo="Por forma de pagamento"
                colunas={['Forma', 'Pedidos']}
                linhas={r.porForma.map((f) => ({ chave: f.forma, nome: emFrase(f.nome), quantidade: f.pedidos, valor: f.valor, vazia: !f.pedidos }))}
              />
            </>
          )}
        </div>
      )}
    </>
  );
}
