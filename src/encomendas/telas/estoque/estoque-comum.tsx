import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useId, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMeuPerfil } from '@/hooks/use-meu-perfil';
import { invalidarEstoque } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { lerNumero } from '@/encomendas/dominio/dinheiro';
import { ajusteParaSaldo, motivoDaPerda, MOTIVOS_DA_PERDA, OUTRO_MOTIVO, previaDoSaldo, type AlvoDoEstoque, type Movimentacao, type NovaMovimentacao } from '@/encomendas/dominio/estoque';
import { converter, mesmaGrandeza, UNIDADES, type SituacaoDoEstoque, type Unidade } from '@/encomendas/dominio/insumos';
import { emFrase, rotuloDoValor } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { CampoDeFiltro } from '../pedidos/campo-de-filtro';
import {
  dataEHora,
  ESTILO_DO_LANCAMENTO,
  LANCAMENTOS_MANUAIS,
  mensagemDoErro,
  quantidadeComSinal,
  quantidadeComUnidade,
  ROTULO_DA_ACAO,
  ROTULO_DO_TIPO,
  rotuloDaOrigem,
  type ItemDoEstoque,
  type LancamentoManual,
} from './estoque-regras';

// As peças comuns do estoque (Insumos, Preparos e o histórico): as de adm/estoque-comum.tsx da origem que a Parte 3 não
// trouxe. A janela, o rodapé, a lista de erros e o aviso de sucesso estão em ../producao/janela.tsx.

/** Um rótulo pequeno em letras maiúsculas (o `sobretitulo` da origem). */
const SOBRETITULO = 'text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';

const TOM_DO_SELO: Record<SituacaoDoEstoque, string> = {
  Normal: 'bg-success/10 text-success',
  Baixo: 'bg-accent text-accent-foreground',
  Zerado: 'bg-destructive/10 text-destructive',
};

/** O selo da situação do estoque: Normal, Baixo ou Zerado. */
export function SeloDoEstoque({ situacao }: { situacao: SituacaoDoEstoque }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM_DO_SELO[situacao])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {situacao}
    </span>
  );
}

/** O selo do insumo marcado como "Não uso" (pedido da dona de 03/11/2026): fica no lugar do selo do estoque. */
export function SeloNaoUso() {
  return <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Não uso</span>;
}

/** Um valor com o seu rótulo pequeno em cima (as "colunas" de cada item, que no celular ficam empilhadas). */
export function Dado({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className={SOBRETITULO}>{rotulo}</dt>
      <dd className="break-words text-sm tabular-nums">{children}</dd>
    </div>
  );
}

/** Um campo de formulário com o nome em cima (o `Campo` da origem sobre o Label e o Input do Regra+). */
function Campo({ rotulo, ...entrada }: { rotulo: string } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} {...entrada} />
    </div>
  );
}

/**
 * Os três botões dos lançamentos (Entrada, Perda e Ajuste), lado a lado e bem diferentes entre si: ícone, nome e o que
 * fazem com o saldo. O aberto fica marcado (`aria-expanded`); clicar de novo fecha.
 */
export function BotoesDeLancamento({
  aberto,
  controla,
  aoEscolher,
  tipos = LANCAMENTOS_MANUAIS,
}: {
  aberto: LancamentoManual | null;
  controla?: string;
  aoEscolher(tipo: LancamentoManual | null): void;
  /** Os lançamentos oferecidos (o preparo pronto não tem Entrada: ele entra por "Produzir"). */
  tipos?: readonly LancamentoManual[];
}) {
  return (
    <div role="group" aria-label="Lançar no estoque" className={cn('grid gap-2', tipos.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
      {tipos.map((tipo) => {
        const { Icone, efeito, tom, botao } = ESTILO_DO_LANCAMENTO[tipo];
        return (
          <button
            key={tipo}
            type="button"
            aria-expanded={aberto === tipo}
            aria-controls={aberto === tipo ? controla : undefined}
            onClick={() => aoEscolher(aberto === tipo ? null : tipo)}
            className={cn(
              'group flex min-w-0 flex-col items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:gap-2.5 sm:px-3 sm:text-left',
              botao,
            )}
          >
            <span aria-hidden className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full border', tom)}>
              <Icone className="h-[1.1rem] w-[1.1rem]" />
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold leading-tight">{ROTULO_DA_ACAO[tipo]}</span>
              <span className="block text-[11.5px] leading-tight text-muted-foreground">{efeito}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface PropsDaMovimentacao {
  alvo: AlvoDoEstoque;
  item: ItemDoEstoque;
  tipo: LancamentoManual;
  /** id do painel (o botão do lançamento aponta para ele). */
  id?: string;
  aoFechar(): void;
  aoLancar(movimentacao: Movimentacao): void;
}

/**
 * Lançar uma Entrada, uma Perda ou um Ajuste: a única forma de mudar o saldo à mão (revisto em 16/10/2026).
 *  - Entrada: recebimento ou compra; soma ao saldo.
 *  - Perda: descarte, vencimento, deterioração ou outro motivo (o motivo é obrigatório); tira do saldo, nunca mais que
 *    o saldo (a regra recusa e diz quanto há).
 *  - Ajuste: a pessoa digita a quantidade FINAL contada; a tela mostra Saldo Atual → Novo Saldo e a diferença, e quem
 *    lança a diferença é o servidor (`saldoContado`), pelo saldo de agora. O motivo é obrigatório.
 * O responsável é quem entrou (o nome do perfil do Regra+); sem ele, o nome digitado. A chave da operação nasce quando o painel
 * abre: clicar duas vezes, ou tentar de novo depois de uma falha, nunca lança duas vezes.
 */
export function PainelDeMovimentacao({ alvo, item, tipo, id, aoFechar, aoLancar }: PropsDaMovimentacao) {
  const consultas = useQueryClient();
  // quem entrou: o nome do perfil do Regra+ (o `useNomeDoAdm` da origem); sem nome, o digitado é a reserva
  const { nome, carregando: lendoOPerfil } = useMeuPerfil();
  const nomeDaSessao = nome.trim() || undefined;
  const [chaveDaOperacao] = useState(() => globalThis.crypto.randomUUID());
  const [quantidade, setQuantidade] = useState('');
  const [unidade, setUnidade] = useState<Unidade>(item.unidade);
  const [responsavel, setResponsavel] = useState('');
  const [motivoEscolhido, setMotivoEscolhido] = useState('');
  const [motivoTexto, setMotivoTexto] = useState('');
  const [observacao, setObservacao] = useState('');
  const [erroDoCampo, setErroDoCampo] = useState('');
  const lancar = useMutation({
    mutationFn: (nova: NovaMovimentacao) => chamarRepositorio<Movimentacao>('estoque', 'lancar', nova),
    onSuccess: async (movimentacao) => {
      await invalidarEstoque(consultas);
      aoLancar(movimentacao);
    },
  });
  const ehAjuste = tipo === 'ajuste';
  const ehPerda = tipo === 'perda';
  const exigeResponsavel = ehAjuste || ehPerda;
  const { Icone, tom, descricao } = ESTILO_DO_LANCAMENTO[tipo];
  const numero = lerNumero(quantidade);
  const previa = previaDoSaldo(item, tipo, numero, unidade);
  const motivo = ehPerda ? motivoDaPerda(motivoEscolhido, motivoTexto) : motivoTexto.trim();

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (lancar.isPending) return;
    setErroDoCampo('');
    const comum = { alvo, alvoId: item.id, tipo, chaveDaOperacao, responsavel: nomeDaSessao ?? responsavel, observacao, ...(motivo ? { motivo } : {}) };
    if (!ehAjuste) return lancar.mutate({ ...comum, quantidade: numero ?? Number.NaN, unidade });
    if (numero === null || numero < 0) return setErroDoCampo('Informe a quantidade contada.');
    if (!ajusteParaSaldo(item.saldo, converter(numero, unidade, item.unidade))) return setErroDoCampo('O saldo contado é igual ao saldo atual.');
    // o servidor lança a diferença pelo saldo de agora: o que fica é sempre o contado
    lancar.mutate({ ...comum, quantidade: numero, saldoContado: numero, unidade });
  }

  const erro = erroDoCampo || (lancar.isError ? mensagemDoErro(lancar.error, 'Não foi possível lançar a movimentação.') : '');
  const novo = previa && 'novo' in previa ? previa : null;
  return (
    <section id={id} aria-label={`${ROTULO_DA_ACAO[tipo]}: ${item.nome}`} className="rounded-lg border border-border bg-card shadow-sm">
      <div className="flex items-center gap-2.5 border-b border-border/70 px-4 py-2.5">
        <span aria-hidden className={cn('grid h-7 w-7 place-items-center rounded-full border', tom)}>
          <Icone className="h-4 w-4" />
        </span>
        <h4 className="text-[15px] font-semibold leading-snug">{ROTULO_DA_ACAO[tipo]}</h4>
      </div>
      <form onSubmit={enviar} noValidate className="grid gap-3.5 px-4 pb-4 pt-3.5">
        <p className="text-[13px] leading-snug text-muted-foreground">{descricao}</p>
        <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
          <Campo
            rotulo={ehAjuste ? 'Quantidade contada (final)' : ehPerda ? 'Quantidade perdida' : 'Quantidade recebida'}
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
          />
          <CampoDeFiltro
            rotulo="Unidade"
            manterEscolha
            semOpcaoTodos
            rotuloTodos="Escolha"
            valores={[unidade]}
            onChange={(v) => v[0] && setUnidade(v[0] as Unidade)}
            opcoes={UNIDADES.filter((u) => mesmaGrandeza(u, item.unidade)).map((u) => ({ value: u, label: u }))}
          />
        </div>
        {/* o que vai mudar, antes de confirmar */}
        <div aria-label="O que vai mudar" role="group" className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-md bg-muted/60 px-3 py-2.5 tabular-nums">
          <div className="min-w-0">
            <p className={SOBRETITULO}>Saldo atual</p>
            <p className="text-[15px] font-semibold">{quantidadeComUnidade(item.saldo, item.unidade)}</p>
          </div>
          <ArrowRight aria-hidden className="h-4 w-4 text-muted-foreground" />
          <div className="min-w-0 text-right">
            <p className={SOBRETITULO}>Novo saldo</p>
            <p data-novo-saldo className="text-[15px] font-semibold">
              {novo ? quantidadeComUnidade(novo.novo, item.unidade) : <span className="text-muted-foreground">Sem valor</span>}
            </p>
            {novo && <p className={cn('text-[12px] font-medium', novo.diferenca < 0 ? 'text-destructive' : 'text-success')}>{quantidadeComSinal(novo.diferenca, item.unidade)}</p>}
          </div>
          {previa && 'erro' in previa && <p className="col-span-3 text-[12.5px] leading-snug text-destructive">{emFrase(previa.erro)}</p>}
        </div>
        {ehPerda && (
          <div className="grid gap-3 sm:grid-cols-2">
            <CampoDeFiltro
              rotulo="Motivo da perda"
              rotuloTodos="Escolha"
              manterEscolha
              valores={motivoEscolhido ? [motivoEscolhido] : []}
              onChange={(v) => setMotivoEscolhido(v[0] ?? '')}
              opcoes={MOTIVOS_DA_PERDA.map((m) => ({ value: m, label: rotuloDoValor(m) }))}
            />
            <Campo
              rotulo={motivoEscolhido === OUTRO_MOTIVO ? 'Qual motivo' : 'Detalhe do motivo (opcional)'}
              autoComplete="off"
              value={motivoTexto}
              onChange={(e) => setMotivoTexto(e.target.value)}
            />
          </div>
        )}
        {ehAjuste && <Campo rotulo="Motivo do ajuste" autoComplete="off" placeholder="Ex.: contagem do estoque" value={motivoTexto} onChange={(e) => setMotivoTexto(e.target.value)} />}
        {nomeDaSessao ? (
          <p className="text-[13px] text-muted-foreground">
            Responsável: <span className="font-semibold text-foreground">{nomeDaSessao}</span> (quem entrou).
          </p>
        ) : (
          // enquanto o perfil é lido, o campo não pisca na tela
          !lendoOPerfil && <Campo rotulo={exigeResponsavel ? 'Responsável' : 'Responsável (opcional)'} autoComplete="name" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
        )}
        <Campo rotulo="Observação (opcional)" autoComplete="off" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        {erro && <Alerta className="mb-0">{erro}</Alerta>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={aoFechar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={lancar.isPending}>
            {lancar.isPending ? 'Lançando…' : `Confirmar ${ROTULO_DA_ACAO[tipo].toLocaleLowerCase('pt-BR')}`}
          </Button>
        </div>
      </form>
    </section>
  );
}

/**
 * As movimentações, uma por linha (no celular, empilhadas): data, item (quando `nomeDoAlvo` é dado), tipo, quantidade
 * com sinal e unidade, origem, responsável e o saldo depois.
 */
export function ListaDeMovimentacoes({ movimentacoes, nomeDoAlvo }: { movimentacoes: readonly Movimentacao[]; nomeDoAlvo?(m: Movimentacao): string }) {
  return (
    <ul aria-label="Movimentações" className="grid">
      {movimentacoes.map((m) => (
        <li key={m.id} className="grid gap-x-4 gap-y-1 border-t border-border/60 py-3 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            {nomeDoAlvo && <p className="break-words font-semibold">{nomeDoAlvo(m)}</p>}
            <p className={cn('text-sm', !nomeDoAlvo && 'font-semibold')}>{ROTULO_DO_TIPO[m.tipo]}</p>
            <p className="text-[13px] tabular-nums text-muted-foreground">{dataEHora(m.data)}</p>
            <p className="break-words text-[13px] text-muted-foreground">Origem: {rotuloDaOrigem(m.origem)}</p>
            {m.motivo && <p className="break-words text-[13px] text-muted-foreground">Motivo: {rotuloDoValor(m.motivo)}</p>}
            {m.responsavel && <p className="break-words text-[13px] text-muted-foreground">Responsável: {m.responsavel}</p>}
            {m.observacao && <p className="break-words text-[13px] text-muted-foreground">Observação: {m.observacao}</p>}
          </div>
          <div className="sm:text-right">
            <p className={cn('font-semibold tabular-nums', m.quantidade < 0 ? 'text-destructive' : 'text-success')}>{quantidadeComSinal(m.quantidade, m.unidade)}</p>
            <p className="text-[13px] tabular-nums text-muted-foreground">Saldo depois: {quantidadeComUnidade(m.saldoDepois, m.unidadeDoSaldo)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
