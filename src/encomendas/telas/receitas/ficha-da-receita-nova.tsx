import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Printer, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { invalidarCompras, useListaDeCompras } from '@/encomendas/dados/consultas-da-producao';
import { useCadastro } from '@/encomendas/dados/consultas-do-estoque';
import { chamarRepositorio, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { origemDaReceita, pendenteDaParte } from '@/encomendas/dominio/compras';
import { normalizarNome } from '@/encomendas/dominio/custos';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { calcularFicha, faltasDaReceita, type FaltaDaReceita } from '@/encomendas/dominio/fichas';
import type { Receita } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { quantidadeComUnidade } from '../estoque/estoque-regras';
import { Alerta } from '../pedidos/alerta';
import { Voltar } from '../pedido/voltar';
import { ExcluirReceita } from './excluir-receita';
import { PassosEditaveis } from './passo-a-passo';
import { Carregando, Numero, SeletorDeEscala, VerPreparoPronto } from './pecas-da-receita';
import { CAMINHO_DAS_RECEITAS, reaisPorUnidade } from './receitas-regras';
import { useSalvarPassos } from './usar-salvar-passos';
import { mensagemDaRegra } from '../producao/regras-da-producao';

const SOBRETITULO = 'text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';
const CELULA =
  'min-w-0 align-middle before:mb-1 before:block before:text-[10.5px] before:font-semibold before:uppercase before:tracking-[0.08em] before:text-muted-foreground before:content-[attr(data-rotulo)] md:px-2 md:py-2.5 md:before:content-none print:before:content-none';
const NUMERO = 'tabular-nums md:text-right';
const COLUNAS = ['Ingrediente', 'Quantidade', 'Custo por unidade', 'Custo', 'Em estoque', 'Falta'];
const CARTAO = 'rounded-xl border bg-card shadow-sm';

/**
 * A ficha técnica de uma receita nova (criada pela dona): todos os ingredientes e quantidades numa tela só, com o
 * custo de cada um, o total, o custo por unidade do rendimento, o saldo em estoque e o que falta. Quem só lê (papel
 * `leitura`) vê tudo, sem Editar, Excluir, passos que gravam nem o envio das faltas para a lista de compras.
 */
export function FichaDaReceitaNova({ receita }: { receita: Receita }) {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const consultas = useQueryClient();
  const { cadastro, carregando, erro } = useCadastro();
  const lista = useListaDeCompras();
  const salva = (useLocation().state as { salva?: boolean } | null)?.salva === true;
  // ½×, 1×, 2× ou 3× (21/10/2026), como nas receitas da planilha: só a vista, não é salva
  const [escala, setEscala] = useState(1);
  const enviar = useMutation({
    mutationFn: () => chamarRepositorio<void>('compras', 'adicionarFaltasDaReceita', receita.id, escala),
    onSettled: () => invalidarCompras(consultas),
  });
  // o passo a passo, um passo de cada vez (10/11/2026): grava só os passos, o resto da receita fica como está guardado
  const salvarPassos = useSalvarPassos(receita, (r) => r.passos ?? [], (r, passos) => ({ ...r, passos }));

  if (carregando) return <Carregando />;
  if (erro || !cadastro) return <Alerta className="mt-8">Não foi possível carregar a receita.</Alerta>;

  // a receita na escala escolhida: quantidades, custos e rendimento multiplicados; o custo por unidade não muda
  const naEscala: Receita = {
    ...receita,
    componentes: receita.componentes?.map((c) => ({ ...c, quantidade: c.quantidade * escala })),
    ...(receita.rendimento ? { rendimento: { ...receita.rendimento, quantidade: receita.rendimento.quantidade * escala } } : {}),
  };
  const ficha = calcularFicha(naEscala, cadastro);
  const nomes = ficha.componentes.map((c) => c.nome);
  const faltas = faltasDaReceita(receita, cadastro, escala);
  const faltaDe = (tipo: string, id: string): FaltaDaReceita | undefined => faltas.find((f) => f.tipo === tipo && f.id === id);
  // o insumo marcado como "Não uso" (pedido da dona de 03/11/2026) mostra o aviso e não conta como falta para comprar
  const semUso = (c: { tipo: string; id: string | null }) => c.tipo === 'insumo' && cadastro.insumos.some((i) => i.id === c.id && i.naoUso === true);
  const emFalta = faltas.filter((f) => f.falta > 0 && !semUso(f));
  // preparo pronto em falta não se compra: só os insumos vão para a lista
  const paraComprar = emFalta.filter((f) => f.tipo === 'insumo');
  const origem = origemDaReceita(receita.id);
  const naLista = (nome: string) =>
    (lista.data ?? []).some((i) => i.chave === normalizarNome(nome) && i.partes.some((p) => p.origem === origem && pendenteDaParte(p) > 0));

  return (
    <div className="mt-4 grid max-w-4xl gap-6">
      <Voltar destino={CAMINHO_DAS_RECEITAS} />
      <header className="-mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {receita.categoria && <p className={SOBRETITULO}>{emFrase(receita.categoria)}</p>}
          {/* o título da tela vem do cabeçalho do Regra+: aqui o nome da receita não é <h1> */}
          <h2 className="mt-1.5 text-[26px] font-semibold leading-tight sm:text-[32px]">{emFrase(receita.titulo)}</h2>
          {receita.descricao && <p className="mt-2 max-w-[62ch] whitespace-pre-line text-muted-foreground">{receita.descricao}</p>}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <VerPreparoPronto receitaId={receita.id} />
          {podeGravar && (
            <Button asChild variant="outline" size="sm">
              <Link to={`${CAMINHO_DAS_RECEITAS}/${receita.id}/editar`}>
                <Pencil aria-hidden />
                Editar
              </Link>
            </Button>
          )}
          {podeGravar && <ExcluirReceita receita={receita} />}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        </div>
      </header>

      {salva && (
        <p role="status" className="-mb-2 flex items-center gap-1.5 text-[13px] font-medium text-success print:hidden">
          <Check className="h-4 w-4" aria-hidden />
          Receita salva
        </p>
      )}

      <section aria-label="Números da receita" className={cn(CARTAO, 'overflow-hidden')}>
        <div className="grid grid-cols-2 sm:grid-cols-3">
          <Numero rotulo="Custo total" destaque className="col-span-2 border-b border-border/70 sm:order-2 sm:col-span-1 sm:border-x sm:border-b-0">
            {ficha.total === null ? '' : formatarReais(ficha.total)}
          </Numero>
          <Numero rotulo="Rendimento" className="sm:order-1">
            {ficha.rendimento ? quantidadeComUnidade(ficha.rendimento.quantidade, ficha.rendimento.unidade) : ''}
          </Numero>
          <Numero rotulo="Custo por unidade" className="border-l border-border/70 sm:order-3 sm:border-l-0">
            {ficha.custoPorRendimento === null || !ficha.rendimento ? '' : reaisPorUnidade(ficha.custoPorRendimento, ficha.rendimento.unidade)}
          </Numero>
        </div>
        <div className="grid gap-2 border-t border-border/70 bg-muted/50 px-5 py-3.5 print:hidden">
          <SeletorDeEscala
            escala={escala}
            aoMudar={(e) => {
              setEscala(e);
              enviar.reset();
            }}
          />
        </div>
      </section>

      <section aria-label="Ficha técnica" className={cn(CARTAO, 'grid gap-5 p-5 sm:p-7')}>
        <h2 className="text-[19px] font-semibold leading-snug sm:text-xl">Ficha técnica</h2>
        {ficha.erros.length > 0 && (
          <Alerta className="mb-0">
            <ul className="grid gap-1">
              {ficha.erros.map((m) => (
                <li key={m}>{emFrase(m, nomes)}</li>
              ))}
            </ul>
          </Alerta>
        )}
        <div className="md:-mx-7 md:overflow-x-auto md:px-7 print:mx-0 print:overflow-visible print:px-0">
          <table aria-label="Ingredientes" className="block w-full text-[13.5px] md:table md:min-w-[40rem] print:table">
            <thead className="sr-only md:not-sr-only print:not-sr-only">
              <tr className="border-b border-border text-left">
                {COLUNAS.map((c, i) => (
                  <th key={c} scope="col" className={cn(SOBRETITULO, 'whitespace-nowrap px-2 pb-2.5 first:pl-0 last:pr-0', i > 0 && 'text-right')}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="block md:table-row-group print:table-row-group">
              {ficha.componentes.map((c, i) => {
                const falta = faltaDe(c.tipo, c.id);
                return (
                  <tr
                    key={i}
                    className="grid grid-cols-2 gap-x-3 gap-y-2.5 border-b border-border/60 py-3.5 first:pt-0 last:border-b-0 md:table-row md:py-0 md:first:pt-0 print:table-row"
                  >
                    <td className="col-span-2 font-medium md:px-2 md:py-2.5 md:pl-0 md:font-normal">
                      <span className="block leading-snug">{emFrase(c.nome)}</span>
                      {c.tipo === 'preparo' && <span className="block text-[12px] font-normal text-muted-foreground">Preparo pronto</span>}
                      {c.semFC && <span className="block text-[12px] font-normal text-muted-foreground">Sem FC</span>}
                      {semUso(c) && (
                        <span className="block text-[12px] font-normal text-destructive">Este insumo está marcado como "Não uso" e não entra na lista de compras.</span>
                      )}
                    </td>
                    <td data-rotulo="Quantidade" className={cn(CELULA, NUMERO, 'whitespace-nowrap')}>
                      {quantidadeComUnidade(c.quantidade, c.unidade)}
                    </td>
                    <td data-rotulo="Custo por Unidade" className={cn(CELULA, NUMERO, 'whitespace-nowrap text-muted-foreground')}>
                      {c.custoUnitario === null ? '' : reaisPorUnidade(c.custoUnitario, c.unidade)}
                    </td>
                    <td data-rotulo="Custo" className={cn(CELULA, NUMERO, 'whitespace-nowrap font-semibold md:font-normal')}>
                      {c.custo === null ? '' : formatarReais(c.custo)}
                    </td>
                    <td data-rotulo="Em Estoque" className={cn(CELULA, NUMERO, 'whitespace-nowrap text-muted-foreground')}>
                      {falta && falta.saldo !== null ? quantidadeComUnidade(falta.saldo, falta.unidade) : ''}
                    </td>
                    <td data-rotulo="Falta" className={cn(CELULA, NUMERO, 'col-span-2 md:pr-0', falta && falta.falta > 0 && 'font-semibold text-destructive')}>
                      {falta && falta.falta > 0 && (
                        <>
                          <span className="whitespace-nowrap">{quantidadeComUnidade(falta.falta, falta.unidade)}</span>
                          {naLista(c.nome) && (
                            <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                              <ShoppingCart className="h-3 w-3" aria-hidden />
                              Na lista de compras
                            </span>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 rounded-md bg-muted/50 px-4 py-3.5 print:hidden">
          <p role="status" className="text-[14px] font-medium">
            {emFalta.length === 0 ? 'Nenhum item em falta no estoque' : `${emFalta.length} ${emFalta.length === 1 ? 'item em falta no estoque' : 'itens em falta no estoque'}`}
          </p>
          {podeGravar && enviar.isError && <Alerta className="mb-0">{mensagemDaRegra(enviar.error, 'Não foi possível salvar.', nomes)}</Alerta>}
          {podeGravar && enviar.isSuccess && (
            <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium text-success">
              <span className="flex items-center gap-1.5">
                <Check className="h-4 w-4" aria-hidden />
                Itens enviados para a lista de compras
              </span>
              <Link to="/encomendas/compras" className="font-semibold text-primary underline-offset-4 hover:underline">
                Ver lista de compras
              </Link>
            </p>
          )}
          {podeGravar && paraComprar.length > 0 && (
            <div>
              <Button variant="outline" size="sm" className="h-auto min-h-8 whitespace-normal py-1.5 text-left" disabled={enviar.isPending} onClick={() => enviar.mutate()}>
                <ShoppingCart aria-hidden />
                Enviar para a lista de compras
              </Button>
            </div>
          )}
        </div>
      </section>

      {(receita.passos?.length ?? 0) > 0 && (
        <section aria-labelledby="titulo-dos-passos" className={cn(CARTAO, 'grid gap-4 p-5 sm:p-7')}>
          <h2 id="titulo-dos-passos" className="text-[19px] font-semibold leading-snug sm:text-xl">
            Passo a passo
          </h2>
          <PassosEditaveis passos={receita.passos!} editavel={escala === 1 && podeGravar} salvar={salvarPassos} />
        </section>
      )}
    </div>
  );
}
