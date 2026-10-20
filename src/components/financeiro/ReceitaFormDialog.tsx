// Faturamento em POPUP: o documento em cima, as PARCELAS embaixo.
//
// O total não é um campo — é a soma das parcelas. Foi a decisão central da
// tela: buffet vende parcelado, e um "valor total" digitado à parte vira
// mentira no primeiro reparcelamento. Quem quer lançar à vista usa o gerador
// ("R$ 12.000 em 1x") e segue.
//
// Quando o faturamento veio de uma OPERAÇÃO, o valor fechado lá aparece como
// referência e nada do que se faz aqui volta para ela: dar 10% de desconto no
// faturamento não pode reescrever o que foi vendido.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowUpRight, Check, CircleDollarSign, Loader2, Plus, Split, Trash2, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { TituloComDica } from '@/components/InfoDica';
import { Campo, Grade, AreaTexto, Texto, inputCls } from '@/components/crm/Campos';
import ClientePicker from '@/components/crm/ClientePicker';
import CampoData from '@/components/CampoData';
import CampoDinheiro from '@/components/CampoDinheiro';
import Selecao from '@/components/Selecao';
import {
  FORMAS_PAGAMENTO, brl, dividirEmParcelas, hojeIso, recebidoDaParcela, somarMeses, statusDaParcela,
  vencimentosAteOEvento,
  type FormaPagamento, type Receita,
} from '@/lib/financeiro';
import { salvarReceita, type ParcelaInput } from '@/lib/financeiro-store';

/** Faturamento novo já preenchido a partir de uma operação. */
export interface ReceitaInicial {
  descricao: string;
  cliente_id: string | null;
  cliente_nome: string;
  operacao_id: string | null;
  valor_operacao: number | null;
  data_evento: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Faturamento em edição; null = criar um novo. */
  receita: Receita | null;
  inicial?: ReceitaInicial | null;
  empresaId: string | null;
  podeEditar: boolean;
}

const linhaVazia = (num: number, vencimento: string): ParcelaInput => ({
  num, descricao: null, valor: 0, vencimento, recebido_em: null, forma: null,
});

export default function ReceitaFormDialog({
  open, onOpenChange, receita, inicial, empresaId, podeEditar,
}: Props) {
  const editando = !!receita;
  const qc = useQueryClient();

  const [descricao, setDescricao] = useState('');
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [clienteNome, setClienteNome] = useState('');
  const [dataEvento, setDataEvento] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [parcelas, setParcelas] = useState<ParcelaInput[]>([]);
  const [salvando, setSalvando] = useState(false);

  // Gerador de parcelas (o "parcelar" da tela).
  const [gerarValor, setGerarValor] = useState(0);
  const [gerarQtd, setGerarQtd] = useState(1);
  const [gerarPrimeira, setGerarPrimeira] = useState('');

  const origem = receita?.origem ?? (inicial?.operacao_id ? 'operacao' : 'manual');
  const operacaoId = receita?.operacao_id ?? inicial?.operacao_id ?? null;
  const valorOperacao = receita?.valor_operacao ?? inicial?.valor_operacao ?? null;

  useEffect(() => {
    if (!open) return;
    const base = receita ?? inicial ?? null;
    setDescricao(base?.descricao ?? '');
    setClienteId(base?.cliente_id ?? null);
    setClienteNome((receita?.cliente_nome ?? inicial?.cliente_nome) || '');
    setDataEvento(base?.data_evento ?? '');
    setObservacoes(receita?.observacoes ?? '');

    const existentes = (receita?.parcelas ?? []).map<ParcelaInput>((p) => ({
      id: p.id,
      num: p.num,
      descricao: p.descricao,
      valor: Number(p.valor),
      vencimento: p.vencimento,
      recebido_em: p.recebido_em,
      forma: p.forma,
      observacoes: p.observacoes,
    }));
    /*
      A COBRANÇA COMEÇA HOJE, não na festa: o método cobra ANTES do evento
      (sinal agora, saldo até o dia). O 1º vencimento nascia na data do evento
      e o gerador parcelava para a frente — quem aceitava o default agendava a
      cobrança para começar na festa e terminar depois dela, o contrário do
      que o sistema inteiro prega. A data do evento continua mandando: é até
      ela que o gerador distribui as parcelas.
    */
    const primeira = hojeIso();
    setParcelas(existentes.length > 0 ? existentes : [linhaVazia(1, primeira)]);

    // O gerador já nasce com o valor da operação e o sinal datado de hoje: no
    // caso mais comum ("entrada + 2x"), só resta escolher o número de parcelas.
    setGerarValor(inicial?.valor_operacao ?? 0);
    setGerarQtd(1);
    setGerarPrimeira(primeira);
  }, [open, receita, inicial]);

  const total = parcelas.reduce((s, p) => s + Number(p.valor || 0), 0);
  const recebido = parcelas.reduce((s, p) => s + recebidoDaParcela(p), 0);
  const hoje = hojeIso();

  const gerarParcelas = () => {
    const qtd = Math.max(1, Math.min(60, Math.floor(gerarQtd) || 1));
    const base = gerarPrimeira || hoje;
    const valores = dividirEmParcelas(gerarValor, qtd);
    // Do sinal até a festa: as datas se espalham entre o 1º vencimento e a
    // data do evento, com a última caindo NO dia. Evento já passado (ou sem
    // data) vira o carnê clássico, mês a mês para a frente.
    const vencimentos = vencimentosAteOEvento(base, dataEvento || null, qtd);
    setParcelas(valores.map((v, i) => ({
      num: i + 1,
      descricao: null,
      valor: v,
      vencimento: vencimentos[i],
      recebido_em: null,
      forma: null,
    })));
  };

  const mexer = (i: number, patch: Partial<ParcelaInput>) =>
    setParcelas((lista) => lista.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  const adicionar = () => {
    const ultima = parcelas[parcelas.length - 1];
    setParcelas((lista) => [
      ...lista,
      linhaVazia(lista.length + 1, ultima ? somarMeses(ultima.vencimento, 1) : (dataEvento || hoje)),
    ]);
  };

  const remover = (i: number) =>
    setParcelas((lista) => lista.filter((_, idx) => idx !== i).map((p, idx) => ({ ...p, num: idx + 1 })));

  /*
    Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
    abertura e o Salvar só libera preenchido. São as mesmas recusas do
    `gravar`, que continuam lá como rede de segurança. O valor é do
    faturamento inteiro (a soma), então enquanto ele é zero o vermelho fica em
    todos os valores de parcela: qualquer um deles resolve.
  */
  const faltaDescricao = !descricao.trim();
  const faltaVencimento = (p: ParcelaInput) => !p.vencimento;
  const faltaValor = total <= 0;
  const faltaCampo = faltaDescricao || parcelas.length === 0 || parcelas.some(faltaVencimento) || faltaValor;

  const gravar = async () => {
    if (!empresaId) { toast.error('Escolha o buffet no seletor antes de lançar o faturamento'); return; }
    if (!descricao.trim()) { toast.error('Diga do que é este faturamento'); return; }
    if (parcelas.length === 0) { toast.error('Um faturamento precisa de pelo menos uma parcela'); return; }
    if (parcelas.some((p) => !p.vencimento)) { toast.error('Toda parcela precisa de uma data de vencimento'); return; }
    if (total <= 0) { toast.error('O valor do faturamento precisa ser maior que zero'); return; }

    setSalvando(true);
    try {
      await salvarReceita(
        empresaId,
        {
          id: receita?.id,
          descricao: descricao.trim(),
          origem,
          cliente_id: clienteId,
          operacao_id: operacaoId,
          valor_operacao: valorOperacao,
          data_evento: dataEvento || null,
          observacoes: observacoes.trim() || null,
        },
        parcelas.map((p, i) => ({ ...p, num: i + 1 })),
      );
      qc.invalidateQueries({ queryKey: ['fin'] });
      toast.success(editando ? 'Faturamento atualizado' : 'Faturamento lançado');
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar');
    } finally {
      setSalvando(false);
    }
  };

  // Só compara depois que há algo faturado: num formulário recém-aberto o
  // total é zero, e mostrar "-R$ 32.500 vs. operação" ali seria alarme falso.
  const diferenca = valorOperacao != null && total > 0 ? total - Number(valorOperacao) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong flex max-h-[92vh] flex-col overflow-hidden sm:max-w-3xl lg:max-w-5xl">
        <DialogHeader>
          <TituloComDica dica="Faturamento é o que a empresa tem a receber por um serviço. Ele é dividido em parcelas: cada uma com sua data e seu valor. A soma das parcelas é o valor faturado; o que está com data de recebimento preenchida é o que já entrou no caixa.">
            {editando ? 'Editar faturamento' : 'Novo faturamento'}
          </TituloComDica>
        </DialogHeader>

        <div className="scroll-fino -mx-1 flex-1 space-y-4 overflow-y-auto px-1">
          {/* Veio de uma operação: a referência fica visível, e explícito que
              mexer aqui não mexe lá. */}
          {operacaoId && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-2">
              <CircleDollarSign className="h-4 w-4 shrink-0 text-primary" />
              <span className="text-[12.5px] text-foreground">
                Veio do evento em Operações
                {valorOperacao != null && <> · fechado por <strong>{brl(Number(valorOperacao))}</strong></>}
              </span>
              {diferenca != null && Math.abs(diferenca) >= 0.01 && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11.5px] font-semibold',
                    diferenca < 0 ? 'bg-warning/15 text-warning' : 'bg-success/15 text-success',
                  )}
                  title="Diferença entre o que está sendo faturado e o valor fechado na operação. A operação não é alterada."
                >
                  {diferenca > 0 ? '+' : ''}{brl(diferenca)} vs. operação
                </span>
              )}
              <Link
                to={`/operacoes/${operacaoId}`}
                className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary hover:underline"
              >
                Ver operação <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          <Grade>
            <Campo label="Descrição *" className="col-span-2" falta={faltaDescricao}>
              <Texto
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Casamento Ana e Rafael, coquetel corporativo XYZ…"
                maxLength={140}
              />
            </Campo>

            <Campo label="Cliente" className="col-span-2 sm:col-span-1">
              <ClientePicker
                empresaId={empresaId}
                value={clienteId}
                nomeAtual={clienteNome}
                onChange={(id, nome) => { setClienteId(id); setClienteNome(nome); }}
              />
            </Campo>

            <Campo
              label="Data do evento"
              className="col-span-2 sm:col-span-1"
              dica="A competência: quando o serviço é (ou foi) prestado. É por ela que o painel conta o faturamento do ano, independentemente de quando o dinheiro entra."
            >
              <CampoData valor={dataEvento} onChange={setDataEvento} compacto={false} title="Data do evento" />
            </Campo>
          </Grade>

          {/* ── Parcelas ── */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                Parcelas
              </h3>
              <div className="flex items-center gap-3 text-[12.5px]">
                <span className="text-muted-foreground">
                  faturado <strong className="text-[13.5px] text-foreground">{brl(total)}</strong>
                </span>
                {recebido > 0 && (
                  <span className="text-muted-foreground">
                    recebido <strong className="text-[13.5px] text-success">{brl(recebido)}</strong>
                  </span>
                )}
              </div>
            </div>

            {/* Gerador: o "parcelar" propriamente dito. */}
            {podeEditar && (
              <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-border px-3 py-2.5">
                <label className="flex min-w-[120px] flex-1 flex-col gap-1">
                  <span className="text-[11.5px] font-medium text-muted-foreground">Valor total</span>
                  <CampoDinheiro valor={gerarValor} onChange={setGerarValor} />
                </label>
                <label className="flex w-[86px] flex-col gap-1">
                  <span className="text-[11.5px] font-medium text-muted-foreground">Parcelas</span>
                  <input
                    type="number" min={1} max={60}
                    value={gerarQtd}
                    onChange={(e) => setGerarQtd(Number(e.target.value))}
                    className={cn(inputCls, 'text-center')}
                  />
                </label>
                <label className="flex min-w-[130px] flex-1 flex-col gap-1">
                  <span className="text-[11.5px] font-medium text-muted-foreground">1º vencimento</span>
                  <CampoData valor={gerarPrimeira} onChange={setGerarPrimeira} compacto={false} title="Primeiro vencimento" />
                </label>
                <Button
                  type="button" variant="outline" onClick={gerarParcelas}
                  title="Substitui as parcelas atuais: distribui do 1º vencimento até a data do evento, com a última parcela no dia da festa"
                >
                  <Split className="h-4 w-4" /> Parcelar
                </Button>
              </div>
            )}

            <div className="space-y-1.5">
              {parcelas.map((p, i) => {
                const status = statusDaParcela({ recebido_em: p.recebido_em, vencimento: p.vencimento }, hoje);
                return (
                  <div
                    key={p.id ?? `nova-${i}`}
                    className={cn(
                      /*
                        A LINHA ÚNICA só a partir do `lg:`, não do `sm:`.

                        São seis controles: número, descrição, valor, vencimento,
                        recebimento e forma (mais a lixeira). Os cinco últimos têm
                        largura fixa e somam uns 580px; num diálogo de 700px sobrava
                        pouco mais de trinta pixels para a descrição, e o campo
                        aparecia mostrando "En" do próprio placeholder. Um campo que
                        não cabe é pior que um campo em outra linha.

                        Entre 640 e 1024px vale o mesmo empilhamento do celular, que
                        já existia e é legível. Acima disso a linha tem folga de
                        verdade.
                      */
                      'grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-lg border px-2 py-2 lg:grid-cols-[28px_minmax(120px,1fr)_120px_148px_148px_auto]',
                      status === 'recebido' ? 'border-success/30 bg-success/[0.04]'
                        : status === 'atrasado' ? 'border-destructive/30 bg-destructive/[0.04]'
                        : 'border-border',
                    )}
                  >
                    <span className="text-center text-[12px] font-bold text-muted-foreground">{i + 1}</span>

                    <input
                      value={p.descricao ?? ''}
                      onChange={(e) => mexer(i, { descricao: e.target.value || null })}
                      placeholder={i === 0 ? 'Entrada / sinal' : `Parcela ${i + 1}`}
                      maxLength={60}
                      disabled={!podeEditar}
                      // `min-w-0`: input é item de grade e nasce com largura
                      // mínima do conteúdo, o que estoura a célula em vez de
                      // deixá-la encolher.
                      className={cn(inputCls, 'min-w-0 py-1.5')}
                    />

                    <div className="col-span-2 lg:col-span-1">
                      <CampoDinheiro
                        valor={p.valor}
                        onChange={(v) => mexer(i, { valor: v })}
                        disabled={!podeEditar}
                        title="Valor da parcela"
                        // A classe vai no invólucro do CampoDinheiro: o vermelho
                        // é do input dentro dele.
                        className={cn(faltaValor && '[&_input.glass-input]:!border-destructive')}
                      />
                    </div>

                    <div className="col-span-2 lg:col-span-1">
                      <CampoData
                        valor={p.vencimento}
                        onChange={(v) => mexer(i, { vencimento: v })}
                        compacto={false}
                        title="Vencimento"
                        placeholder="Vencimento"
                        // O CampoData é um botão: o vermelho vai direto nele.
                        className={cn(faltaVencimento(p) && '!border-destructive')}
                      />
                    </div>

                    {/* Recebido: a data é a baixa. Sem ela, a parcela é previsão. */}
                    <div className="col-span-2 lg:col-span-1">
                      <CampoData
                        valor={p.recebido_em ?? ''}
                        onChange={(v) => mexer(i, { recebido_em: v || null })}
                        compacto={false}
                        title="Recebido em"
                        placeholder="A receber"
                      />
                    </div>

                    <div className="col-span-3 flex items-center gap-2 lg:col-span-1">
                      <Selecao
                        value={p.forma ?? ''}
                        onChange={(v) => mexer(i, { forma: (v || null) as FormaPagamento | null })}
                        options={FORMAS_PAGAMENTO}
                        vazio="Forma…"
                        busca={false}
                        disabled={!podeEditar}
                        className="min-w-[120px] flex-1 lg:w-[118px] lg:flex-none"
                        title="Forma de pagamento"
                      />
                      {podeEditar && (
                        <button
                          type="button"
                          onClick={() => remover(i)}
                          disabled={parcelas.length === 1}
                          title={parcelas.length === 1 ? 'Um faturamento precisa de ao menos uma parcela' : 'Remover parcela'}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {podeEditar && (
              <Button type="button" variant="ghost" size="sm" onClick={adicionar}>
                <Plus className="h-4 w-4" /> Adicionar parcela
              </Button>
            )}
          </div>

          <Campo label="Observações">
            <AreaTexto
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Desconto combinado, nota fiscal, quem negociou…"
            />
          </Campo>
        </div>

        <DialogFooter className="border-t border-border pt-3">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={salvando}>
            <X className="h-4 w-4" /> Cancelar
          </Button>
          <Button
            onClick={gravar}
            disabled={salvando || !podeEditar || faltaCampo}
            title={!salvando && podeEditar && faltaCampo ? 'Preencha os campos com borda vermelha' : undefined}
          >
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            Salvar {total > 0 && `· ${brl(total)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
