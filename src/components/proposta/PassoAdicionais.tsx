// Passo Adicionais da proposta (16/10/2026): o banco de adicionais do buffet
// (estações, carrinhos, ilhas) e os que entram nesta proposta.
//
// Trazido do gerador de cardápios, 16/10/2026: src/features/proposta-cliente/
// passo-adicionais.tsx. Marcar um adicional guarda a CÓPIA dele na proposta
// (visual.adicionais_escolhidos) e soma o valor por convidado ao total
// (decisão da dona no gerador: "entram no total"); o valor sai da conta do
// adicional para os convidados deste orçamento. "Ver" abre a conta. O banco se
// edita aqui mesmo e vale para todas as propostas do buffet; excluir do banco
// não mexe nas propostas que já o usam, porque elas guardam a cópia. No
// gerador o banco era um arquivo só; aqui é uma linha por adicional em
// prec_adicional, por buffet, e o orçamento da Regra 3 (sem buffet) não tem banco.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Calculator, Coins, Loader2, Pencil, Plus, Sparkles, Trash2, Users, UtensilsCrossed } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import InfoDica from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import AdicionalForm, { nomeDoGrupo } from '@/components/proposta/AdicionalForm';
import {
  ADICIONAIS_DAS_PLANILHAS, contaDoAdicional, formatarDinheiro, formatarNumero, GRUPOS_DE_ADICIONAIS,
  normalizarAdicional, temConta, valorPorConvidado, type ServicoAdicional,
} from '@/proposta/nucleo';
import { excluirAdicional, listarAdicionais, salvarAdicional, type PropostaVisual } from '@/lib/proposta-store';
import { buscarPadraoDoOrcamento, percentuaisDoFinanceiro } from '@/lib/precificacao-store';
import { PERCENTUAIS_PADRAO, padraoEfetivo } from '@/lib/precificacao';
import { cn } from '@/lib/utils';

export interface PassoAdicionaisProps {
  /** O buffet do orçamento; nulo no orçamento da Regra 3 (sem banco de adicionais). */
  empresaId: string | null;
  convidados: number;
  visual: PropostaVisual;
  onMudar: (visual: PropostaVisual) => void;
  podeEditar: boolean;
  /** O preço por convidado do cardápio (sem os adicionais), para o total da barra de baixo. */
  porConvidadoDoCardapio?: number;
}

const plural = (n: number, um: string, varios: string) => `${formatarNumero(n, 0)} ${n === 1 ? um : varios}`;

/** Lê um adicional guardado; o que não for um adicional fica de fora em vez de quebrar a tela. */
function lerAdicional(bruto: unknown): ServicoAdicional | null {
  try {
    return normalizarAdicional(bruto);
  } catch {
    return null;
  }
}

/** A cópia que a proposta guarda: um objeto solto, sem ligação com o do banco. */
const copiaDe = (a: ServicoAdicional): Record<string, unknown> => JSON.parse(JSON.stringify(a));

export default function PassoAdicionais({ empresaId, convidados, visual, onMudar, podeEditar, porConvidadoDoCardapio }: PassoAdicionaisProps) {
  const qc = useQueryClient();
  const chave = ['prec', 'adicionais', empresaId];
  const bancoQ = useQuery({ queryKey: chave, enabled: !!empresaId, queryFn: () => listarAdicionais(empresaId!) });
  // O adicional novo nasce com o imposto do Financeiro e a comissão dos padrões do orçamento.
  const percentuaisQ = useQuery({
    queryKey: ['prec', 'percentuais-do-adicional', empresaId],
    enabled: !!empresaId && podeEditar,
    queryFn: async () => {
      const [fin, padrao] = await Promise.all([percentuaisDoFinanceiro(empresaId), buscarPadraoDoOrcamento(empresaId!)]);
      const imposto = fin.imposto && fin.imposto > 0 && fin.imposto < 100 ? fin.imposto : PERCENTUAIS_PADRAO.imposto_pct;
      return { comissao: padraoEfetivo(padrao).comissao_pct, imposto };
    },
  });
  const [vendo, setVendo] = useState<ServicoAdicional | null>(null);
  const [editando, setEditando] = useState<ServicoAdicional | 'novo' | null>(null);
  const [paraExcluir, setParaExcluir] = useState<ServicoAdicional | null>(null);

  const lista = (bancoQ.data ?? []).map((linha) => lerAdicional({ ...linha.dados, id: linha.id })).filter((a): a is ServicoAdicional => a !== null);
  const escolhidos = visual.adicionais_escolhidos.map(lerAdicional).filter((a): a is ServicoAdicional => a !== null);
  const escolhido = (id: string) => escolhidos.some((a) => a.id === id);
  const doBanco = (id: string) => lista.some((a) => a.id === id);
  // Os escolhidos que saíram do banco (ou vieram de outro buffet): continuam valendo nesta proposta.
  const foraDoBanco = escolhidos.filter((a) => !doBanco(a.id));
  const todos = [...lista, ...foraDoBanco];
  // Os grupos sugeridos primeiro, depois os que o buffet criou (na ordem em que aparecem) e os sem grupo.
  const grupos = [...new Set([...GRUPOS_DE_ADICIONAIS, ...todos.map((a) => a.grupo)])].filter((g) => todos.some((a) => a.grupo === g));
  const extraPorConvidado = escolhidos.reduce((s, a) => s + valorPorConvidado(a, convidados), 0);
  const editavel = podeEditar && !!empresaId;

  /** Põe (ou tira) a cópia na proposta; um que já estava é trocado no mesmo lugar. */
  const marcar = (a: ServicoAdicional, usar: boolean) => {
    const atuais = visual.adicionais_escolhidos;
    const ja = atuais.some((x) => x.id === a.id);
    const proximos = !usar
      ? atuais.filter((x) => x.id !== a.id)
      : ja ? atuais.map((x) => (x.id === a.id ? copiaDe(a) : x)) : [...atuais, copiaDe(a)];
    onMudar({ ...visual, adicionais_escolhidos: proximos });
  };

  const salvarM = useMutation({
    mutationFn: async (a: ServicoAdicional) => {
      const novo = editando === 'novo' || !doBanco(a.id);
      const id = await salvarAdicional(empresaId!, { ...copiaDe(a), nome: a.nome }, novo ? null : a.id);
      return { ...a, id };
    },
    onSuccess: async (a) => {
      await qc.invalidateQueries({ queryKey: chave });
      // Se esta proposta já oferece o adicional, a cópia dela acompanha a edição.
      if (escolhido(a.id)) marcar(a, true);
      setEditando(null);
      setVendo(null);
      toast.success('Adicional salvo no banco.');
    },
    onError: (e) => toast.error('Não foi possível salvar o adicional', { description: (e as Error).message }),
  });

  const excluirM = useMutation({
    mutationFn: (a: ServicoAdicional) => excluirAdicional(a.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: chave });
      setVendo(null);
      toast.success('Adicional excluído do banco.');
    },
    onError: (e) => toast.error('Não foi possível excluir o adicional', { description: (e as Error).message }),
  });

  // Os sugeridos entram um por vez, na ordem: o banco lista pela ordem de criação.
  const semearM = useMutation({
    mutationFn: async () => {
      for (const a of ADICIONAIS_DAS_PLANILHAS) await salvarAdicional(empresaId!, { ...copiaDe(a), nome: a.nome });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: chave });
      toast.success('Os adicionais sugeridos entraram no banco.');
    },
    onError: async (e) => {
      await qc.invalidateQueries({ queryKey: chave });
      toast.error('Não foi possível trazer todos os sugeridos', { description: (e as Error).message });
    },
  });

  const bancoVazio = !!empresaId && bancoQ.isSuccess && lista.length === 0;

  return (
    <section className="space-y-4 pb-2 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {empresaId ? (
          <span className="flex items-center gap-1.5 font-medium">
            Banco de adicionais
            <InfoDica rotulo="Sobre os adicionais">
              Os serviços que o buffet oferece além do cardápio: estações, carrinhos e ilhas. Marque os que entram nesta
              proposta: o valor por convidado sai da conta do adicional para os convidados deste orçamento e entra no total.
              O banco vale para todas as propostas do buffet; excluir um adicional não muda as propostas que já o oferecem.
            </InfoDica>
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            Sem banco de adicionais neste orçamento
            <InfoDica rotulo="Sobre os adicionais">
              Os adicionais são de cada buffet: cada um monta o seu banco de estações, carrinhos e ilhas. Para oferecer
              adicionais, faça o orçamento no buffet.
            </InfoDica>
          </span>
        )}
        {editavel && !bancoVazio && (
          <Button variant="outline" size="sm" className="h-8 text-[12.5px]" onClick={() => setEditando('novo')}>
            <Plus className="h-3.5 w-3.5" /> Novo adicional
          </Button>
        )}
      </div>

      {bancoQ.isLoading && (
        <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      )}
      {bancoQ.error && (
        <p role="alert" className="rounded border border-destructive/40 bg-destructive/5 px-3 py-2 text-destructive">
          Não foi possível abrir o banco de adicionais: {(bancoQ.error as Error).message}
        </p>
      )}

      {bancoVazio && (
        <div className="flex flex-col items-center gap-3 rounded border border-dashed border-border px-4 py-8 text-center">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            O banco de adicionais está vazio
            <InfoDica rotulo="Sobre os sugeridos">
              Os sugeridos são {ADICIONAIS_DAS_PLANILHAS.length} estações, carrinhos e ilhas com a conta pronta. Depois
              de entrarem no banco, cada um pode ser editado ou excluído.
            </InfoDica>
          </span>
          {editavel && (
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" className="h-8 text-[12.5px]" disabled={semearM.isPending} onClick={() => semearM.mutate()}>
                {semearM.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Começar com os sugeridos
              </Button>
              <Button variant="outline" size="sm" className="h-8 text-[12.5px]" disabled={semearM.isPending} onClick={() => setEditando('novo')}>
                <Plus className="h-3.5 w-3.5" /> Novo adicional
              </Button>
            </div>
          )}
        </div>
      )}

      {grupos.map((grupo) => {
        const doGrupo = todos.filter((a) => a.grupo === grupo);
        const marcados = doGrupo.filter((a) => escolhido(a.id)).length;
        const rotulo = nomeDoGrupo(grupo) || 'Outros';
        return (
          <section key={grupo || 'sem-grupo'} aria-label={rotulo}>
            <div className="mb-2 flex items-baseline justify-between gap-3 border-b border-border pb-1">
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-petrol">{rotulo}</h3>
              <p className="text-[12px] text-muted-foreground">
                {plural(doGrupo.length, 'opção', 'opções')}
                {marcados > 0 && <span className="ml-2 font-medium text-primary">{plural(marcados, 'marcado', 'marcados')}</span>}
              </p>
            </div>
            <ul aria-label={`Adicionais: ${rotulo}`} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {doGrupo.map((a) => {
                const marcado = escolhido(a.id);
                return (
                  <li key={a.id}
                    className={cn('flex items-center gap-2.5 rounded border px-2.5 py-2 transition-colors',
                      marcado ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40')}>
                    <Checkbox checked={marcado} disabled={!podeEditar} aria-label={a.nome} onCheckedChange={(v) => marcar(a, v === true)} />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate leading-tight', marcado ? 'font-semibold' : 'font-medium')} title={a.nome}>{a.nome}</span>
                      <span className="block text-[12px] tabular-nums text-muted-foreground">
                        {formatarDinheiro(valorPorConvidado(a, convidados))} por convidado
                        {!doBanco(a.id) && <span className="ml-1 text-warning">· só nesta proposta</span>}
                      </span>
                    </span>
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-[12px]" aria-label={`Ver ${a.nome}`} onClick={() => setVendo(a)}>
                      Ver
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {/* O resumo fixo embaixo enquanto a lista rola: muda na hora ao marcar. */}
      {(todos.length > 0 || escolhidos.length > 0) && (
        <div aria-label="Total dos adicionais" className="sticky bottom-2 z-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 rounded border border-border bg-card/95 px-4 py-2 tabular-nums shadow-sm backdrop-blur">
          <span className="text-muted-foreground">{plural(escolhidos.length, 'adicional marcado', 'adicionais marcados')}</span>
          {porConvidadoDoCardapio !== undefined && (
            <span><span className="text-muted-foreground">Cardápio</span> {formatarDinheiro(porConvidadoDoCardapio)}</span>
          )}
          <span><span className="text-muted-foreground">Adicionais</span> <b>{formatarDinheiro(extraPorConvidado)}</b> <span className="text-muted-foreground">por convidado</span></span>
          {porConvidadoDoCardapio !== undefined && (
            <span><span className="font-semibold text-primary">Total</span> <b>{formatarDinheiro(porConvidadoDoCardapio + extraPorConvidado)}</b> <span className="text-muted-foreground">por convidado</span></span>
          )}
          {convidados > 0 && (
            <span className="flex items-center gap-1 text-muted-foreground">
              {plural(convidados, 'convidado', 'convidados')}: <b className="text-foreground">{formatarDinheiro(extraPorConvidado * convidados)}</b> em adicionais
              <InfoDica compacto rotulo="Sobre o total">Os adicionais marcados entram no total da proposta.</InfoDica>
            </span>
          )}
        </div>
      )}

      {vendo && (
        <DetalhesDoAdicional
          adicional={vendo}
          marcado={escolhido(vendo.id)}
          convidados={convidados}
          doBanco={doBanco(vendo.id)}
          podeMarcar={podeEditar}
          podeEditar={editavel}
          onMarcar={(usar) => marcar(vendo, usar)}
          onEditar={() => setEditando(vendo)}
          onExcluir={() => setParaExcluir(vendo)}
          onFechar={() => setVendo(null)}
        />
      )}

      <AdicionalForm
        aberto={editando !== null}
        adicional={editando === 'novo' ? null : editando}
        grupos={grupos}
        salvando={salvarM.isPending}
        percentuais={percentuaisQ.data ?? null}
        onSalvar={(a) => salvarM.mutate(a)}
        onFechar={() => setEditando(null)}
      />

      <ConfirmDialog
        open={paraExcluir !== null}
        onOpenChange={(v) => !v && setParaExcluir(null)}
        title={`Excluir ${paraExcluir?.nome ?? 'o adicional'}?`}
        description={'Ele sai do banco e da lista de todas as propostas novas.\n\nAs propostas que já o oferecem continuam como estão.'}
        confirmLabel="Excluir"
        destrutiva
        onConfirm={() => { if (paraExcluir) excluirM.mutate(paraExcluir); }}
      />
    </section>
  );
}

/** "Categoria: itens" → a categoria em destaque e os itens; sem os dois-pontos, só o texto. */
function partesDoInclui(linha: string): { titulo: string | null; texto: string } {
  const corte = linha.indexOf(':');
  return corte > 0 && corte <= 40 ? { titulo: linha.slice(0, corte).trim(), texto: linha.slice(corte + 1).trim() } : { titulo: null, texto: linha };
}

const celula = 'py-1 pr-3 align-middle';
const numero = `${celula} text-right tabular-nums`;
const cabecalho = 'border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground';
const bloco = 'rounded border border-border bg-card p-3';
const categoriaCls = 'pb-0.5 pt-2.5 pr-3 text-[11px] font-semibold uppercase tracking-wide text-primary';

function TituloDoBloco({ icone: Icone, children }: { icone: typeof Users; children: string }) {
  return (
    <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-petrol">
      <Icone className="h-4 w-4 text-primary" aria-hidden /> {children}
    </h3>
  );
}

/** Um valor da conta: o rótulo em cima e o número embaixo. */
function ValorDaConta({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="tabular-nums">
      <p className="text-[12px] text-muted-foreground">{rotulo}</p>
      <p className="font-medium">{formatarDinheiro(valor)}</p>
    </div>
  );
}

/**
 * A janela de um adicional (no gerador, "a planilha do adicional"; aqui, a
 * conta do adicional): o valor por convidado com o total para os convidados
 * deste orçamento e a caixa de oferecer; os itens por categoria, a equipe, os
 * outros valores e a conta (custo, margem, comissão, imposto, total). No de
 * valor fechado, o que inclui. Dali se edita ou exclui.
 */
function DetalhesDoAdicional(props: {
  adicional: ServicoAdicional;
  marcado: boolean;
  convidados: number;
  doBanco: boolean;
  podeMarcar: boolean;
  podeEditar: boolean;
  onMarcar: (usar: boolean) => void;
  onEditar: () => void;
  onExcluir: () => void;
  onFechar: () => void;
}) {
  const { adicional, marcado, convidados, doBanco } = props;
  const conta = contaDoAdicional(adicional, convidados);
  const comConta = temConta(adicional);
  const fator = conta.convidados / adicional.pax;
  const categorias = [...new Set(adicional.itens.map((i) => i.categoria))];
  const pct = (n: number) => `${formatarNumero(n, 1)}%`;

  return (
    <Dialog open onOpenChange={(v) => !v && props.onFechar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 p-4 text-[13px] sm:max-w-3xl sm:p-5">
        <DialogHeader className="space-y-1 pr-6 text-left">
          <DialogTitle className="text-[16px]">{adicional.nome}</DialogTitle>
          {adicional.descricao !== '' ? <DialogDescription>{adicional.descricao}</DialogDescription> : <DialogDescription className="sr-only">A conta do adicional</DialogDescription>}
          {!doBanco && <p className="text-[12px] text-warning">Este adicional saiu do banco: vale só nesta proposta.</p>}
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" role="group" aria-label={`Detalhes de ${adicional.nome}`}>
          <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded border px-3 py-2.5', marcado ? 'border-primary bg-primary/5' : 'border-border bg-muted/30')}>
            <p className="flex items-center gap-2.5 tabular-nums">
              <Users className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span>
                <b className="text-[18px] text-petrol">{formatarDinheiro(conta.porConvidado)}</b> <span className="text-muted-foreground">por convidado</span>
                <span className="block text-[12px] text-muted-foreground">
                  {formatarDinheiro(conta.total)} para {plural(conta.convidados, 'convidado', 'convidados')}
                  {convidados === 0 && ' (os da conta)'}
                </span>
              </span>
            </p>
            <label className={cn('flex items-center gap-2 rounded border bg-card px-3 py-1.5 font-medium', marcado ? 'border-primary' : 'border-border', props.podeMarcar ? 'cursor-pointer' : 'opacity-60')}>
              <Checkbox checked={marcado} disabled={!props.podeMarcar} onCheckedChange={(v) => props.onMarcar(v === true)} aria-label={`Oferecer ${adicional.nome}`} />
              Oferecer a este cliente
            </label>
          </div>

          {adicional.inclui.length > 0 && (
            <section className={bloco}>
              <TituloDoBloco icone={UtensilsCrossed}>O que inclui</TituloDoBloco>
              <ul className="space-y-1">
                {adicional.inclui.map(partesDoInclui).map((p, i) => (
                  <li key={i} className="leading-snug">
                    {p.titulo !== null && <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-primary">{p.titulo}</span>}
                    {p.texto}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {comConta ? (
            <>
              {adicional.itens.length > 0 && (
                <section className={bloco}>
                  <TituloDoBloco icone={UtensilsCrossed}>Itens do cardápio</TituloDoBloco>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[480px] border-collapse" aria-label="Itens do adicional">
                      <thead>
                        <tr className={cabecalho}>
                          <th className="py-1.5 pr-3 font-medium">Item</th>
                          <th className="py-1.5 pr-3 text-right font-medium">Por pessoa</th>
                          <th className="py-1.5 pr-3 text-right font-medium">Preço unit.</th>
                          <th className="py-1.5 pr-3 text-right font-medium">Custo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {categorias.map((categoria) => {
                          const doGrupo = adicional.itens.filter((i) => i.categoria === categoria);
                          const subtotal = doGrupo.reduce((s, i) => s + i.custo * fator, 0);
                          return [
                            categoria !== '' && (
                              <tr key={`c-${categoria}`}>
                                <td className={categoriaCls} colSpan={3}>{categoria}</td>
                                <td className={`${categoriaCls} text-right tabular-nums`}>{formatarDinheiro(subtotal)}</td>
                              </tr>
                            ),
                            ...doGrupo.map((item, i) => (
                              <tr key={`${categoria}-${i}`} className="border-b border-border/50 last:border-b-0">
                                <td className={celula}>{item.nome}</td>
                                <td className={numero}>{formatarNumero(item.porPax, 2)} {item.und.toLowerCase()}</td>
                                <td className={numero}>{item.precoUnitario > 0 ? formatarDinheiro(item.precoUnitario) : ''}</td>
                                <td className={numero}>{formatarDinheiro(item.custo * fator)}</td>
                              </tr>
                            )),
                          ];
                        })}
                        <tr className="border-t border-border font-semibold">
                          <td className={celula} colSpan={3}>Alimentos</td>
                          <td className={numero}>{formatarDinheiro(conta.alimentos)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {adicional.equipe.length > 0 && (
                <section className={bloco}>
                  <TituloDoBloco icone={Users}>Equipe</TituloDoBloco>
                  <table className="w-full border-collapse" aria-label="Equipe do adicional">
                    <thead>
                      <tr className={cabecalho}>
                        <th className="py-1.5 pr-3 font-medium">Função</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Qtde</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Diária</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adicional.equipe.map((l, i) => (
                        <tr key={i} className="border-b border-border/50">
                          <td className={celula}>{l.nome}</td>
                          <td className={numero}>{formatarNumero(l.quantidade, 0)}</td>
                          <td className={numero}>{formatarDinheiro(l.valorDiaria)}</td>
                          <td className={numero}>{formatarDinheiro(l.quantidade * l.diarias * l.valorDiaria)}</td>
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td className={celula} colSpan={3}>Equipe</td>
                        <td className={numero}>{formatarDinheiro(conta.equipe)}</td>
                      </tr>
                    </tbody>
                  </table>
                </section>
              )}

              {adicional.outros.length > 0 && (
                <section className={bloco}>
                  <TituloDoBloco icone={Coins}>Outros valores</TituloDoBloco>
                  <table className="w-full border-collapse" aria-label="Outros valores do adicional">
                    <thead>
                      <tr className={cabecalho}>
                        <th className="py-1.5 pr-3 font-medium">Serviço ou item</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Unitário</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Como</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adicional.outros.map((l, i) => (
                        <tr key={i} className="border-b border-border/50">
                          <td className={celula}>{l.nome}</td>
                          <td className={numero}>{formatarDinheiro(l.unitario)}</td>
                          <td className={`${celula} text-right text-muted-foreground`}>{l.porConvidado ? `por convidado × ${conta.convidados}` : 'por evento'}</td>
                          <td className={numero}>{formatarDinheiro(l.quantidade * l.unitario * (l.porConvidado ? conta.convidados : 1))}</td>
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td className={celula} colSpan={3}>Outros valores</td>
                        <td className={numero}>{formatarDinheiro(conta.outros)}</td>
                      </tr>
                    </tbody>
                  </table>
                </section>
              )}

              <section className={bloco} aria-label="Conta do adicional">
                <TituloDoBloco icone={Calculator}>Conta do adicional</TituloDoBloco>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <ValorDaConta rotulo="Custo total" valor={conta.subtotal} />
                  <ValorDaConta rotulo={`Margem ${pct(adicional.margemPct)}`} valor={conta.comMargem} />
                  {(adicional.comissaoPct > 0 || adicional.impostoPct > 0) ? (
                    <ValorDaConta
                      rotulo={[adicional.comissaoPct > 0 ? `Comissão ${pct(adicional.comissaoPct)}` : '', adicional.impostoPct > 0 ? `Imposto ${pct(adicional.impostoPct)}` : ''].filter(Boolean).join(' · ')}
                      valor={conta.total}
                    />
                  ) : <span />}
                  <div className="rounded bg-primary/10 px-3 py-1.5 tabular-nums text-petrol">
                    <p className="text-[12px]">Total</p>
                    <p className="text-[16px] font-semibold">{formatarDinheiro(conta.total)}</p>
                  </div>
                </div>
              </section>
            </>
          ) : (
            <section className={bloco} aria-label="Conta do adicional">
              <TituloDoBloco icone={Calculator}>Conta do adicional</TituloDoBloco>
              <div className="grid grid-cols-2 gap-3">
                <ValorDaConta rotulo="Valor fechado por convidado" valor={conta.porConvidado} />
                <div className="rounded bg-primary/10 px-3 py-1.5 tabular-nums text-petrol">
                  <p className="text-[12px]">Total</p>
                  <p className="text-[16px] font-semibold">{formatarDinheiro(conta.total)}</p>
                </div>
              </div>
              {adicional.inclui.length === 0 && (
                <p className="mt-2 text-[12px] text-muted-foreground">Sem a lista do que inclui. Edite o adicional para escrever uma.</p>
              )}
            </section>
          )}
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          {doBanco && props.podeEditar ? (
            <span className="flex gap-1">
              <Button variant="ghost" size="sm" className="h-8 text-[12.5px]" aria-label={`Editar ${adicional.nome}`} onClick={props.onEditar}>
                <Pencil className="h-3.5 w-3.5" /> Editar
              </Button>
              <Button variant="ghost" size="sm" className="h-8 text-[12.5px] text-muted-foreground hover:text-destructive" aria-label={`Excluir ${adicional.nome}`} onClick={props.onExcluir}>
                <Trash2 className="h-3.5 w-3.5" /> Excluir
              </Button>
            </span>
          ) : <span />}
          <Button variant="outline" size="sm" className="h-8 text-[12.5px]" onClick={props.onFechar}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
