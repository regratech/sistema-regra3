import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, Check, Info, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { invalidarEstoque } from '@/encomendas/dados/consultas-da-producao';
import { useMovimentacoes } from '@/encomendas/dados/consultas-do-estoque';
import { chamarRepositorio, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { numeroBR } from '@/encomendas/dominio/dinheiro';
import {
  custoLiquido,
  dadosComPrecoDeCompra,
  dadosComUnidade,
  grupoPrincipal,
  gruposDeInsumos,
  insumoAtivo,
  mesmaGrandeza,
  precoPorUnidade,
  rendimentoPercentual,
  situacaoDoEstoque,
  situacaoDoPreco,
  temFC,
  UNIDADES,
  validarInsumo,
  type DadosDoInsumo,
  type Insumo,
  type SituacaoDoPreco,
  type Unidade,
} from '@/encomendas/dominio/insumos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { BotoesDeLancamento, ListaDeMovimentacoes, PainelDeMovimentacao, SeloDoEstoque, SeloNaoUso } from '../estoque/estoque-comum';
import { mensagemDoErro, quantidadeComUnidade, type LancamentoManual } from '../estoque/estoque-regras';
import { AvisoDoEstoque } from './formulario-insumo';
import { dataBR, lerPreco, reais, ROTULO_DO_PRECO, rotuloDaCategoria, textoDoPreco } from './insumos-regras';

const SOBRETITULO = 'text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';

/** Uma casa da ficha: o rótulo pequeno em cima e o valor; as contas do sistema vêm sombreadas. */
function Casa({ rotulo, titulo, calculada, children }: { rotulo: string; titulo?: string; calculada?: boolean; children: ReactNode }) {
  return (
    <div data-calculada={calculada || undefined} className={cn('min-w-0 px-3 py-2.5', calculada ? 'bg-muted/70' : 'bg-card')}>
      <dt title={titulo} className={SOBRETITULO}>
        {rotulo}
      </dt>
      <dd className="mt-1 min-h-8 break-words text-[13.5px] leading-8 tabular-nums">{children}</dd>
    </div>
  );
}

const TOM_DO_PRECO: Record<SituacaoDoPreco, string> = {
  sem: 'bg-muted text-muted-foreground',
  base: 'bg-accent text-accent-foreground',
  ajustado: 'bg-success/10 text-success',
};

/** O selo da situação do preço (Sem Preço, Preço de Referência, Preço Ajustado). */
export function SeloDoPreco({ situacao }: { situacao: SituacaoDoPreco }) {
  return <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM_DO_PRECO[situacao])}>{ROTULO_DO_PRECO[situacao]}</span>;
}

/**
 * O insumo só tem Entrada e Perda (pedido da dona de 16/10/2026: o Ajuste saiu da janela). O ajuste continua no
 * estoque e no servidor, para o histórico antigo continuar legível.
 */
const LANCAMENTOS_DO_INSUMO = ['compra', 'perda'] as const satisfies readonly LancamentoManual[];

type Campo = 'nome' | 'categoria' | 'unidade' | 'preco' | 'confirmar' | 'naoUso';
type Gravacao = { campo: Campo; estado: 'salvando' | 'salvo' } | { campo: Campo; estado: 'erro'; mensagem: string } | null;
type Exclusao = { etapa: 'conferindo' } | { etapa: 'pode' } | { etapa: 'preso'; usos: string[] } | { etapa: 'erro'; mensagem: string } | null;

interface PropsDaJanela {
  insumo: Insumo;
  /** O cadastro inteiro (nome repetido, categorias que existem). */
  insumos: readonly Insumo[];
  aoFechar(): void;
  /** Depois de excluir de vez: a página fecha a janela e avisa. */
  aoExcluir(): void;
}

/**
 * A janela própria de um insumo (no meio da tela, com o corpo rolando por dentro e o rodapé sempre à vista): a ficha
 * inteira, como a tabela da dona (Descrição, Categoria, Código, Unidade, Preço De Compra, Fator De Correção, Rendimento
 * e Custo Líquido; a Descrição, a Categoria, a Unidade e o Preço são campos, gravados ao sair do campo, e as três contas
 * vêm sombreadas), de onde veio o Preço De Referência, o Estoque (saldo, Entrada e Perda com a prévia do saldo novo, o
 * aviso de quando estiver acabando e o histórico) e, no rodapé, Excluir (ou Desativar, quando o insumo tem ligações) e
 * Reativar. Quem só lê (papel `leitura`) vê tudo, com os campos travados e sem nada que grava.
 */
export function JanelaDoInsumo({ insumo: i, insumos, aoFechar, aoExcluir }: PropsDaJanela) {
  const consultas = useQueryClient();
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const id = useId();
  const situacao = situacaoDoPreco(i);
  const porUnidade = precoPorUnidade(i);
  // sem Fator de Correção no cadastro, as contas usam o fator 1 (como as fichas): a ficha mostra esse fator, sem marca
  const fc = temFC(i) ? i.fc : 1;
  const precoGuardado = situacao === 'sem' ? '' : textoDoPreco(porUnidade);
  const [preco, setPreco] = useState(precoGuardado);
  const [nome, setNome] = useState(i.nome);
  const [gravacao, setGravacao] = useState<Gravacao>(null);
  const [aviso, setAviso] = useState('');
  const [lancamento, setLancamento] = useState<{ tipo: LancamentoManual; vez: number } | null>(null);
  const [exclusao, setExclusao] = useState<Exclusao>(null);
  // mudou por fora (a troca da unidade, outra tela): os campos acompanham
  useEffect(() => setPreco(precoGuardado), [precoGuardado]);
  useEffect(() => setNome(i.nome), [i.nome]);

  const salvar = useMutation({
    mutationFn: ({ dados }: { dados: DadosDoInsumo; campo: Campo }) => chamarRepositorio<Insumo>('insumos', 'salvar', dados),
    onMutate: ({ campo }) => setGravacao({ campo, estado: 'salvando' }),
    onSuccess: async (_salvo, { campo }) => {
      await invalidarEstoque(consultas);
      setGravacao({ campo, estado: 'salvo' });
      if (campo === 'confirmar') setAviso('Preço confirmado.');
    },
    onError: (erro, { campo }) => setGravacao({ campo, estado: 'erro', mensagem: mensagemDoErro(erro, 'Não foi possível salvar.') }),
  });
  const gravar = (campo: Campo, dados: DadosDoInsumo) => {
    if (!podeGravar || salvar.isPending) return;
    setAviso('');
    salvar.mutate({ campo, dados });
  };
  const ativo = useMutation({
    mutationFn: (valor: boolean) => chamarRepositorio<Insumo>('insumos', 'definirAtivo', i.id, valor),
    onSuccess: async (_salvo, valor) => {
      await invalidarEstoque(consultas);
      setExclusao(null);
      setAviso(valor ? 'Insumo reativado.' : 'Insumo desativado.');
    },
    onError: (erro) => setExclusao({ etapa: 'erro', mensagem: mensagemDoErro(erro, 'Não foi possível salvar.') }),
  });
  const excluir = useMutation({
    mutationFn: () => chamarRepositorio<void>('insumos', 'excluir', i.id),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      aoExcluir();
    },
    onError: (erro) => setExclusao({ etapa: 'erro', mensagem: mensagemDoErro(erro, 'Não foi possível excluir o insumo.') }),
  });

  function gravarNome() {
    const texto = nome.replace(/\s+/g, ' ').trim();
    if (!texto) return setNome(i.nome); // apagar o campo não apaga o nome
    if (texto === i.nome) return;
    const recusas = validarInsumo({ ...i, nome: texto }, insumos);
    if (recusas.length) return setGravacao({ campo: 'nome', estado: 'erro', mensagem: emFrase(recusas[0]) });
    gravar('nome', { ...i, nome: texto });
  }
  function gravarPreco() {
    if (preco.trim() === precoGuardado) return;
    if (preco.trim() === '') return setPreco(precoGuardado); // apagar o campo não apaga o preço
    const numero = lerPreco(preco);
    if (numero === null || numero < 0) return setGravacao({ campo: 'preco', estado: 'erro', mensagem: 'Informe um preço válido, como 6,98.' });
    gravar('preco', dadosComPrecoDeCompra(i, numero));
  }
  /** Enter grava (sai do campo); Esc desfaz o que foi digitado. */
  const teclas = (desfazer: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
    if (e.key === 'Escape') {
      e.preventDefault();
      desfazer();
      setGravacao(null);
    }
  };
  async function conferirExclusao() {
    setAviso('');
    setExclusao({ etapa: 'conferindo' });
    try {
      const usos = await chamarRepositorio<string[]>('insumos', 'usos', i.id);
      setExclusao(usos.length ? { etapa: 'preso', usos } : { etapa: 'pode' });
    } catch (erro) {
      setExclusao({ etapa: 'erro', mensagem: mensagemDoErro(erro, 'Não foi possível conferir as ligações do insumo.') });
    }
  }

  // com movimentações no estoque, a unidade só troca dentro da mesma medida (g e kg, ml e L)
  const unidades = UNIDADES.filter((u) => i.ultimaMovimentacaoEm === undefined || mesmaGrandeza(u, i.unidade));
  const categorias = gruposDeInsumos(insumos).filter((g) => g.chave);
  const historico = useMovimentacoes({ alvo: 'insumo', alvoId: i.id });
  const desativado = !insumoAtivo(i);
  const estado = (campo: Campo) => (gravacao?.campo === campo ? gravacao : null);
  const erroDe = (campo: Campo) => {
    const g = estado(campo);
    return g?.estado === 'erro' ? g.mensagem : '';
  };
  const ocupado = salvar.isPending || ativo.isPending || excluir.isPending;

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      {/* sm:p-0 e as margens do cabeçalho zeradas: o DialogContent do Regra+ tem sm:p-6; aqui o cabeçalho, o corpo (que rola
          por dentro) e o rodapé são faixas de borda a borda */}
      <DialogContent
        aria-describedby={`${id}-sobre`}
        className="flex max-h-[calc(100dvh-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-h-[calc(100dvh-3rem)] sm:p-0"
      >
        <DialogHeader className="sticky top-0 z-10 mx-0 mt-0 space-y-0 border-b border-border/70 bg-card px-5 pb-3.5 pr-12 pt-4 sm:top-0 sm:mx-0 sm:mt-0 sm:px-6 sm:pt-4">
          <p id={`${id}-sobre`} className={cn(SOBRETITULO, 'truncate')}>
            {/* o grupo e a categoria; quando os dois têm o mesmo nome (Hortifruti), uma vez só */}
            {[...new Set([grupoPrincipal(i.categoria), rotuloDaCategoria(i.categoria)])].join(' · ')}
          </p>
          <DialogTitle className="mt-0.5 whitespace-normal break-words text-[19px] leading-snug">{emFrase(i.nome)}</DialogTitle>
          <DialogDescription className="sr-only">Ficha e estoque do insumo.</DialogDescription>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <SeloDoPreco situacao={situacao} />
            {i.naoUso ? <SeloNaoUso /> : <SeloDoEstoque situacao={situacaoDoEstoque(i)} />}
            {desativado && <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Inativo</span>}
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-5 py-4 [scrollbar-width:thin] sm:px-6">
          {aviso && (
            <p role="status" className="rounded-md border border-success/20 bg-success/10 px-3 py-2 text-[13px] font-medium text-success">
              {aviso}
            </p>
          )}

          <section aria-label="Ficha" className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <CampoDaFicha rotulo="Descrição" id={`${id}-nome`} erro={erroDe('nome')} salvo={estado('nome')?.estado === 'salvo'}>
                <Input
                  id={`${id}-nome`}
                  autoComplete="off"
                  aria-invalid={erroDe('nome') ? true : undefined}
                  className="h-10"
                  readOnly={!podeGravar}
                  value={nome}
                  onChange={(e) => {
                    setNome(e.target.value);
                    if (gravacao?.campo === 'nome') setGravacao(null);
                  }}
                  onBlur={gravarNome}
                  onKeyDown={teclas(() => setNome(i.nome))}
                />
              </CampoDaFicha>
              <CampoDaFicha rotulo="Categoria" id={`${id}-categoria`} erro={erroDe('categoria')} salvo={estado('categoria')?.estado === 'salvo'}>
                <FiltroDropdown
                  id={`${id}-categoria`}
                  manterEscolha
                  className="w-full"
                  rotuloTodos="Sem categoria"
                  disabled={!podeGravar || salvar.isPending}
                  valores={i.categoria ? [i.categoria] : []}
                  onChange={(v) => {
                    const nova = v[0] ?? '';
                    if (nova !== i.categoria) gravar('categoria', { ...i, categoria: nova });
                  }}
                  opcoes={[
                    ...(i.categoria && !categorias.some((g) => g.nome === i.categoria) ? [{ value: i.categoria, label: rotuloDaCategoria(i.categoria) }] : []),
                    ...categorias.map((g) => ({ value: g.nome, label: rotuloDaCategoria(g.nome) })),
                  ]}
                />
              </CampoDaFicha>
            </div>

            <dl aria-label="Ficha do insumo" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-3">
              <Casa rotulo="Código">{i.codigo ?? <span className="text-muted-foreground">Sem código</span>}</Casa>
              <Casa rotulo="Unidade">
                <FiltroDropdown
                  ariaLabel={`Unidade: ${i.nome}`}
                  manterEscolha
                  semOpcaoTodos
                  className="h-8 w-full text-[13px]"
                  rotuloTodos="Escolha"
                  disabled={!podeGravar || salvar.isPending}
                  valores={[i.unidade]}
                  onChange={(v) => {
                    if (v[0] && v[0] !== i.unidade) gravar('unidade', dadosComUnidade(i, v[0] as Unidade));
                  }}
                  opcoes={unidades.map((u) => ({ value: u, label: u }))}
                />
                {estado('unidade')?.estado === 'salvo' && <Salvo />}
                {erroDe('unidade') && <ErroDoCampo>{erroDe('unidade')}</ErroDoCampo>}
              </Casa>
              <Casa rotulo="Preço de compra" titulo="Preço de compra por unidade (R$)">
                <div className="relative">
                  {/* o Preço de Referência é só um ponto discreto dentro do campo (o nome inteiro fica para o leitor de tela e no mouse) */}
                  {situacao === 'base' && (
                    <span data-preco-de-referencia title="Preço de referência" className="pointer-events-none absolute left-2 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-primary">
                      <span className="sr-only">Preço de referência</span>
                    </span>
                  )}
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={`Preço de compra por unidade: ${i.nome}`}
                    aria-invalid={erroDe('preco') ? true : undefined}
                    placeholder="Sem preço"
                    title={situacao === 'base' ? 'Preço de referência' : undefined}
                    className={cn('h-8 px-2 text-right text-[13px] tabular-nums', situacao === 'base' && 'pl-5')}
                    readOnly={!podeGravar}
                    value={preco}
                    onChange={(e) => {
                      setPreco(e.target.value);
                      if (gravacao?.campo === 'preco') setGravacao(null);
                    }}
                    onBlur={gravarPreco}
                    onKeyDown={teclas(() => setPreco(precoGuardado))}
                  />
                </div>
                {estado('preco')?.estado === 'salvo' && <Salvo />}
                {erroDe('preco') && <ErroDoCampo>{erroDe('preco')}</ErroDoCampo>}
              </Casa>
              <Casa rotulo="Fator de correção" calculada>
                {numeroBR(fc, 2, 2)}
              </Casa>
              <Casa rotulo="Rendimento" titulo="Rendimento (%)" calculada>
                {`${rendimentoPercentual(fc)}%`}
              </Casa>
              <Casa rotulo="Custo líquido" calculada>
                {situacao === 'sem' ? <span className="text-muted-foreground">Sem preço</span> : <span className="font-semibold">{reais(custoLiquido(porUnidade, fc))}</span>}
              </Casa>
            </dl>
            {/* "Não uso" (pedido da dona de 03/11/2026): o item não entra sozinho na lista de compras; grava ao marcar */}
            {podeGravar && (
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`${id}-nao-uso`}
                  checked={i.naoUso === true}
                  disabled={salvar.isPending}
                  onCheckedChange={(marcado) => {
                    const { naoUso: _antes, ...resto } = i;
                    gravar('naoUso', marcado === true ? { ...resto, naoUso: true } : resto);
                  }}
                />
                <Label htmlFor={`${id}-nao-uso`} className="cursor-pointer">
                  Não uso
                </Label>
                {estado('naoUso')?.estado === 'salvo' && <Salvo />}
              </div>
            )}
            {erroDe('naoUso') && <ErroDoCampo>{erroDe('naoUso')}</ErroDoCampo>}
            {(i.subcategoria || i.tipoDeEmbalagem) && (
              <p className="break-words text-[13px] text-muted-foreground">
                {[i.subcategoria ? `Subcategoria: ${rotuloDaCategoria(i.subcategoria)}` : '', i.tipoDeEmbalagem ? `Tipo de embalagem: ${i.tipoDeEmbalagem}` : ''].filter(Boolean).join(' · ')}
              </p>
            )}
            {estado('confirmar')?.estado === 'erro' && <ErroDoCampo>{erroDe('confirmar')}</ErroDoCampo>}

            {i.precoDeBase && situacao === 'base' && (
              <div data-referencia className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border border-primary/20 bg-accent/60 px-3.5 py-3 text-[13px]">
                <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
                <p className="min-w-0 flex-1 break-words leading-snug text-foreground">
                  <span className="font-semibold">Preço de referência.</span> Fonte: {i.precoDeBase.fonte || 'Não informada'}.{' '}
                  {i.precoDeBase.data ? `Atualizado em ${dataBR(i.precoDeBase.data)}.` : 'Data não informada.'}
                </p>
                {podeGravar && (
                  <Button type="button" variant="outline" size="sm" onClick={() => gravar('confirmar', { ...i, precoDefinido: true })} disabled={salvar.isPending}>
                    Confirmar este preço
                  </Button>
                )}
              </div>
            )}
            {situacao === 'ajustado' && i.precoDefinido !== true && <p className="text-[13px] text-muted-foreground">Preço das receitas da planilha.</p>}
          </section>

          <section aria-label="Estoque" className="grid gap-4 border-t border-border/60 pt-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold leading-snug">Estoque</h3>
                <dl className="mt-1">
                  <dt className="sr-only">Saldo</dt>
                  <dd data-saldo className="text-[22px] font-semibold leading-tight tabular-nums">
                    {quantidadeComUnidade(i.saldo, i.unidade)}
                  </dd>
                </dl>
              </div>
              {i.naoUso ? <SeloNaoUso /> : <SeloDoEstoque situacao={situacaoDoEstoque(i)} />}
            </div>
            {podeGravar && (
              <>
                <BotoesDeLancamento
                  tipos={LANCAMENTOS_DO_INSUMO}
                  aberto={lancamento?.tipo ?? null}
                  controla={`${id}-lancamento`}
                  aoEscolher={(tipo) => {
                    setAviso('');
                    setLancamento(tipo ? { tipo, vez: (lancamento?.vez ?? 0) + 1 } : null);
                  }}
                />
                {lancamento && (
                  <PainelDeMovimentacao
                    key={lancamento.vez}
                    id={`${id}-lancamento`}
                    alvo="insumo"
                    item={i}
                    tipo={lancamento.tipo}
                    aoFechar={() => setLancamento(null)}
                    aoLancar={() => {
                      setLancamento(null);
                      setAviso('Movimentação lançada.');
                    }}
                  />
                )}
                <AvisoDoEstoque key={`${i.id}-${i.unidade}`} insumo={i} />
              </>
            )}
            <section aria-label="Histórico" className="grid gap-1">
              <h4 className={SOBRETITULO}>Histórico</h4>
              {historico.isLoading && <p className="py-2 text-[13px] text-muted-foreground">Carregando…</p>}
              {historico.isError && <p className="text-[13px] text-destructive">Não foi possível carregar o histórico.</p>}
              {historico.data &&
                (historico.data.length ? (
                  <div className="max-h-72 overflow-y-auto pr-1 [scrollbar-width:thin]">
                    <ListaDeMovimentacoes movimentacoes={historico.data} />
                  </div>
                ) : (
                  <p className="py-2 text-[13px] text-muted-foreground">Nenhuma movimentação.</p>
                ))}
            </section>
          </section>

          {podeGravar && exclusao && exclusao.etapa !== 'conferindo' && (
            <section aria-label="Excluir insumo" className="grid gap-3 rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3.5">
              {exclusao.etapa === 'pode' && (
                <>
                  <p className="text-[14px] font-semibold">Excluir este insumo de vez?</p>
                  <p className="text-[13px] text-muted-foreground">Ele não tem receita, histórico nem lista de compras. Esta ação não pode ser desfeita.</p>
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" variant="ghost" onClick={() => setExclusao(null)}>
                      Cancelar
                    </Button>
                    <Button type="button" variant="destructive" disabled={ocupado} onClick={() => excluir.mutate()}>
                      {excluir.isPending ? 'Excluindo…' : 'Excluir de vez'}
                    </Button>
                  </div>
                </>
              )}
              {exclusao.etapa === 'preso' && (
                <>
                  <p className="text-[14px] font-semibold">Este insumo não pode ser excluído.</p>
                  <ul aria-label="Ligações do insumo" className="grid list-disc gap-0.5 pl-5 text-[13px] text-muted-foreground">
                    {exclusao.usos.map((u) => (
                      <li key={u}>{emFrase(u)}</li>
                    ))}
                  </ul>
                  <p className="text-[13px] text-muted-foreground">Você pode desativá-lo: ele some das listas de escolha, guarda o histórico e pode ser reativado.</p>
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" variant="ghost" onClick={() => setExclusao(null)}>
                      Cancelar
                    </Button>
                    {!desativado && (
                      <Button type="button" disabled={ocupado} onClick={() => ativo.mutate(false)}>
                        <Archive aria-hidden />
                        {ativo.isPending ? 'Desativando…' : 'Desativar'}
                      </Button>
                    )}
                  </div>
                </>
              )}
              {exclusao.etapa === 'erro' && (
                <p role="alert" className="text-[13px] text-destructive">
                  {exclusao.mensagem}
                </p>
              )}
            </section>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-card px-5 py-3 sm:px-6">
          <div className="flex flex-wrap gap-1.5">
            {podeGravar && (
              <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={ocupado} onClick={conferirExclusao}>
                <Trash2 aria-hidden />
                {exclusao?.etapa === 'conferindo' ? 'Conferindo…' : 'Excluir'}
              </Button>
            )}
            {podeGravar && desativado && (
              <Button type="button" variant="ghost" size="sm" disabled={ocupado} onClick={() => ativo.mutate(true)}>
                <RotateCcw aria-hidden />
                {ativo.isPending ? 'Reativando…' : 'Reativar'}
              </Button>
            )}
          </div>
          <Button type="button" variant="outline" onClick={aoFechar}>
            Fechar
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

/** Um campo da ficha com o rótulo em cima, o "Salvo" discreto e o erro logo abaixo. */
function CampoDaFicha({ rotulo, id, erro, salvo, children }: { rotulo: string; id: string; erro: string; salvo: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
        {rotulo}
        {salvo && <Salvo />}
      </label>
      {children}
      {erro && <ErroDoCampo>{erro}</ErroDoCampo>}
    </div>
  );
}

function Salvo() {
  return (
    <span role="status" className="inline-flex items-center gap-1 text-[11.5px] font-medium text-success">
      <Check className="h-3.5 w-3.5" aria-hidden />
      Salvo
    </span>
  );
}

function ErroDoCampo({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-1 break-words text-[11.5px] leading-tight text-destructive">
      {children}
    </p>
  );
}
