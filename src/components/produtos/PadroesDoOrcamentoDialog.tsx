// "Padrões do orçamento" (16/10/2026, pedido da dona: "faz a janela padrões
// do orçamento"). Os números com que o orçamento NOVO do buffet nasce: verbas
// por convidado, outros custos e as referências da planilha. Margem e impostos
// aparecem só para consulta: vêm dos Parâmetros do Financeiro. Os orçamentos
// já salvos não mudam.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, RotateCcw } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Campo, Grade } from '@/components/crm/Campos';
import { TituloComDica } from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import CampoNumero from '@/components/produtos/CampoNumero';
import { brl } from '@/lib/financeiro';
import {
  CAMPOS_DO_PADRAO, PADRAO_DA_PLANILHA, PERCENTUAIS_PADRAO, camposErradosDoPadrao, padraoEfetivo,
  type PadraoDoOrcamento,
} from '@/lib/precificacao';
import {
  buscarPadraoDoOrcamento, despesaFixaDoFinanceiro, percentuaisDoFinanceiro, salvarPadraoDoOrcamento,
} from '@/lib/precificacao-store';

const pct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const igualAPlanilha = (p: PadraoDoOrcamento) => CAMPOS_DO_PADRAO.every((k) => p[k] === PADRAO_DA_PLANILHA[k]);
const Titulo = ({ children }: { children: string }) => (
  <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>
);

export default function PadroesDoOrcamentoDialog({
  aberto, onFechar, empresaId,
}: {
  aberto: boolean;
  onFechar: () => void;
  empresaId: string;
}) {
  const qc = useQueryClient();
  const padraoQ = useQuery({ queryKey: ['prec', 'padrao-orcamento', empresaId], enabled: aberto, queryFn: () => buscarPadraoDoOrcamento(empresaId) });
  const finQ = useQuery({ queryKey: ['prec', 'financeiro', empresaId], enabled: aberto, queryFn: () => percentuaisDoFinanceiro(empresaId) });
  const despesaQ = useQuery({ queryKey: ['prec', 'despesa-fixa', empresaId], enabled: aberto, queryFn: () => despesaFixaDoFinanceiro(empresaId) });

  const [p, setP] = useState<PadraoDoOrcamento | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmarPlanilha, setConfirmarPlanilha] = useState(false);
  useEffect(() => { if (!aberto) setP(null); }, [aberto]);
  useEffect(() => {
    if (aberto && padraoQ.isSuccess && p === null) setP(padraoEfetivo(padraoQ.data));
  }, [aberto, padraoQ.isSuccess, padraoQ.data, p]);

  const set = (k: keyof PadraoDoOrcamento, v: number | null) => setP((a) => (a ? { ...a, [k]: v ?? 0 } : a));
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido (aqui, dentro dos limites).
  const errados = new Set(p ? camposErradosDoPadrao(p) : []);
  const campo = (k: keyof PadraoDoOrcamento, label: string, sufixo: 'R$' | '%', dica?: string) => (
    <Campo label={label} dica={dica} falta={errados.has(k)}>
      <CampoNumero valor={p?.[k] ?? 0} onMudar={(v) => set(k, v)} sufixo={sufixo} aria-label={label.replace(' *', '')} />
    </Campo>
  );

  const margem = finQ.data?.margem && finQ.data.margem > 0 && finQ.data.margem < 100 ? finQ.data.margem : null;
  const imposto = finQ.data?.imposto && finQ.data.imposto > 0 && finQ.data.imposto < 100 ? finQ.data.imposto : null;
  const despesa = despesaQ.data;

  async function salvar() {
    if (!p || errados.size) { toast.error('Corrija os campos com borda vermelha.'); return; }
    setSalvando(true);
    try {
      await salvarPadraoDoOrcamento(empresaId, p);
      await qc.invalidateQueries({ queryKey: ['prec', 'padrao-orcamento', empresaId] });
      // O orçamento novo fica guardado na memória da tela: some para nascer com o padrão novo.
      qc.removeQueries({ queryKey: ['prec', 'orcamento', 'novo'] });
      toast.success('Padrões salvos. Os próximos orçamentos já nascem com eles.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-3 sm:max-w-2xl [&_.glass-input]:!rounded [&_input.glass-input]:h-8 [&_input.glass-input]:py-1 [&_input.glass-input]:text-[13px] [&_label>span]:text-[12px]">
        <DialogHeader>
          <TituloComDica dica="Os números com que o orçamento novo do buffet nasce. Dá para mudar em cada orçamento. Os orçamentos já salvos não mudam.">
            Padrões do orçamento
          </TituloComDica>
        </DialogHeader>

        {!p ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-[13px]">
            <div>
              <Titulo>Por convidado</Titulo>
              <Grade cols={3}>
                {campo('verba_bebida', 'Bebida', 'R$')}
                {campo('verba_gelo', 'Gelo', 'R$')}
                {campo('verba_descartaveis', 'Descartáveis', 'R$')}
              </Grade>
            </div>
            <div>
              <Titulo>Outros custos</Titulo>
              <Grade cols={3}>
                {campo('alimentacao_equipe', 'Refeição da equipe', 'R$', 'Por pessoa da equipe e por diária. Entra no CMV.')}
                {campo('degustacao', 'Degustação', 'R$', 'O custo da degustação, quando ela entra no preço.')}
                {campo('producao_pct', 'Produção a mais', '%', 'Quanto se produz além dos convidados, para não faltar comida. Em buffet o usual é 10% (1,1 por convidado).')}
              </Grade>
            </div>
            <div>
              <Titulo>Preço</Titulo>
              <Grade cols={4}>
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] font-medium text-muted-foreground">Margem</span>
                  <span className="flex h-8 items-center rounded border border-dashed border-border px-2.5 tabular-nums text-muted-foreground"
                    title="Vem dos Parâmetros do Financeiro">
                    {pct(margem ?? PERCENTUAIS_PADRAO.margem_pct)}
                  </span>
                </div>
                {campo('comissao_pct', 'Comissão', '%')}
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] font-medium text-muted-foreground">Impostos</span>
                  <span className="flex h-8 items-center rounded border border-dashed border-border px-2.5 tabular-nums text-muted-foreground"
                    title="Vem dos Parâmetros do Financeiro">
                    {pct(imposto ?? PERCENTUAIS_PADRAO.imposto_pct)}
                  </span>
                </div>
                {campo('outros_pct', 'Outros', '%', 'Outra taxa que entra no preço, como a da maquininha.')}
              </Grade>
              <p className="mt-1.5 text-[12px] text-muted-foreground">
                {margem != null || imposto != null
                  ? 'Margem e impostos vêm do Financeiro, em Parâmetros. Para mudar, mude lá.'
                  : 'Margem e impostos ficam nos valores sugeridos até o Financeiro ter os Parâmetros cadastrados.'}
              </p>
            </div>
            <div>
              <Titulo>Referências</Titulo>
              <Grade cols={4}>
                {campo('cmv_alvo_pct', 'CMV alvo *', '%', 'Quanto do valor sem imposto a comida e as verbas devem ser. É a base das louças e da verba extra.')}
                {campo('loucas_pct', 'Louças e frete', '%', 'Para cada CMV alvo, quanto vai para louças, locação e frete. O sugerido é 9 para cada 18.')}
                {campo('extra_pct', 'Verba extra', '%', 'Para cada CMV alvo, a reserva para imprevistos. O sugerido é 2 para cada 18.')}
                {campo('equipe_alvo_pct', 'Equipe alvo', '%', 'Só para comparar: quanto do valor sem imposto a equipe deve ser.')}
                {campo('despesas_fixas_pct', 'Despesas fixas', '%', despesa
                  ? `O Financeiro já calcula ${pct(despesa.pct)} (${brl(despesa.despesaAnual)} de custo fixo por ano ÷ ${brl(despesa.faturamentoLiquido)} de faturamento nos últimos 12 meses). O orçamento novo usa a conta do Financeiro; este número só vale se ela faltar.`
                  : 'Parte da margem que paga o custo fixo. Vale enquanto o Financeiro não tiver custo fixo e faturamento dos últimos 12 meses para fazer a conta.')}
                {campo('investimento_pct', 'Investimento', '%', 'Parte da margem guardada para investir. O que sobra é o lucro.')}
              </Grade>
            </div>
            {!igualAPlanilha(p) && (
              <button type="button" onClick={() => setConfirmarPlanilha(true)} title="Os números sugeridos"
                className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground hover:underline">
                <RotateCcw className="h-3.5 w-3.5" /> Voltar ao padrão
              </button>
            )}
          </div>
        )}

        <ConfirmDialog
          open={confirmarPlanilha}
          onOpenChange={setConfirmarPlanilha}
          title="Tem certeza que quer voltar ao padrão?"
          description="Os números desta janela voltam aos sugeridos. Só muda de verdade quando você salvar."
          confirmLabel="Voltar ao padrão"
          onConfirm={() => { setP({ ...PADRAO_DA_PLANILHA }); setConfirmarPlanilha(false); }}
        />

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={!p || salvando || errados.size > 0}
            title={p && !salvando && errados.size > 0 ? 'Preencha os campos com borda vermelha' : undefined}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
