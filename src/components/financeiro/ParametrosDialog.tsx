// Parâmetros do painel financeiro — o bloco de constantes do método.
//
// São cinco números que mudam tudo o que o painel calcula, e por isso não ficam
// espalhados pela tela: margem de contribuição, dias e horas produtivos,
// alíquota de imposto e o ticket médio de referência.
//
// Todos vêm com o padrão do treinamento (50% / 22 dias / 8 horas / 6%), então o
// painel já mostra número certo antes de alguém abrir este diálogo.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Loader2, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { TituloComDica } from '@/components/InfoDica';
import { Campo, Grade, inputCls } from '@/components/crm/Campos';
import CampoDinheiro from '@/components/CampoDinheiro';
import TrazerTicketReal from '@/components/financeiro/TrazerTicketReal';
import { CONFIG_PADRAO, brl, paraTextoDinheiro, type ConfigFinanceiro } from '@/lib/financeiro';
import { salvarConfig } from '@/lib/financeiro-store';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  empresaId: string | null;
  config: ConfigFinanceiro | undefined;
  /** Ticket médio calculado do faturamento real — a referência do campo vazio. */
  ticketReal: number | null;
  podeEditar: boolean;
}

export default function ParametrosDialog({
  open, onOpenChange, empresaId, config, ticketReal, podeEditar,
}: Props) {
  const qc = useQueryClient();
  const [mc, setMc] = useState(50);
  const [dias, setDias] = useState(22);
  const [horas, setHoras] = useState(8);
  const [aliquota, setAliquota] = useState(6);
  const [ticket, setTicket] = useState(0);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMc(Number(config?.margem_contribuicao_pct ?? CONFIG_PADRAO.margem_contribuicao_pct));
    setDias(Number(config?.dias_produtivos ?? CONFIG_PADRAO.dias_produtivos));
    setHoras(Number(config?.horas_produtivas ?? CONFIG_PADRAO.horas_produtivas));
    setAliquota(Number(config?.aliquota_imposto_pct ?? CONFIG_PADRAO.aliquota_imposto_pct));
    setTicket(Number(config?.valor_medio_evento ?? 0));
  }, [open, config]);

  /*
    Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
    abertura e o Salvar só libera preenchido. As faixas são as mesmas que o
    `gravar` recusa (ele segue conferindo, como rede de segurança): o campo
    apagado vale zero e fica vermelho onde zero não serve.
  */
  const faltaMc = !(mc > 0 && mc <= 100);
  const faltaDias = !(dias >= 1 && dias <= 31);
  const faltaHoras = !(horas >= 1 && horas <= 24);
  const faltaAliquota = !(aliquota >= 0 && aliquota < 100);
  const faltaCampo = faltaMc || faltaDias || faltaHoras || faltaAliquota;

  const gravar = async () => {
    if (!empresaId) { toast.error('Escolha o buffet no seletor'); return; }
    if (!(mc > 0 && mc <= 100)) { toast.error('A margem de contribuição precisa ficar entre 1% e 100%'); return; }
    if (!(dias >= 1 && dias <= 31)) { toast.error('Dias produtivos: entre 1 e 31'); return; }
    if (!(horas >= 1 && horas <= 24)) { toast.error('Horas produtivas: entre 1 e 24'); return; }
    if (!(aliquota >= 0 && aliquota < 100)) { toast.error('A alíquota precisa ficar entre 0% e 99%'); return; }

    setSalvando(true);
    try {
      await salvarConfig(empresaId, {
        margem_contribuicao_pct: mc,
        dias_produtivos: Math.round(dias),
        horas_produtivas: Math.round(horas),
        aliquota_imposto_pct: aliquota,
        // Zero = "usa o real": guardar 0 faria o painel dividir por zero mais à frente.
        valor_medio_evento: ticket > 0 ? ticket : null,
      });
      qc.invalidateQueries({ queryKey: ['fin', 'config'] });
      toast.success('Parâmetros atualizados');
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar');
    } finally {
      setSalvando(false);
    }
  };

  const restaurar = () => {
    setMc(CONFIG_PADRAO.margem_contribuicao_pct);
    setDias(CONFIG_PADRAO.dias_produtivos);
    setHoras(CONFIG_PADRAO.horas_produtivas);
    setAliquota(CONFIG_PADRAO.aliquota_imposto_pct);
  };

  const numero = (v: number, set: (n: number) => void, min: number, max: number, passo = 1) => (
    <input
      type="number" min={min} max={max} step={passo}
      value={Number.isFinite(v) ? v : ''}
      disabled={!podeEditar}
      onChange={(e) => set(Number(e.target.value))}
      className={cn(inputCls, 'text-right')}
    />
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <TituloComDica dica="São as constantes que o método usa para transformar custo fixo em meta de venda. Elas já vêm com os padrões do treinamento; ajuste conforme a realidade do seu buffet.">
            Parâmetros do painel
          </TituloComDica>
        </DialogHeader>

        <Grade>
          {/* `justify-between` em TODOS: o rótulo que quebra em duas linhas
              ("Margem de contribuição (%)") deixava o campo dele mais baixo
              que o do vizinho. Com o controle ancorado na base, os inputs de
              cada linha ficam sempre alinhados entre si. */}
          <Campo
            label="Margem de contribuição (%) *"
            className="justify-between"
            falta={faltaMc}
            dica="Do que entra de uma venda, quanto sobra depois de pagar os custos variáveis daquele evento (alimentos, staff, descartáveis, locação). É esta sobra que paga a despesa fixa e vira lucro. O método parte de 50%."
          >
            {numero(mc, setMc, 1, 100, 0.5)}
          </Campo>

          <Campo
            label="Alíquota de imposto (%) *"
            className="justify-between"
            falta={faltaAliquota}
            dica="O percentual que sai do faturamento bruto em impostos. No Simples Nacional costuma começar em 6%."
          >
            {numero(aliquota, setAliquota, 0, 99, 0.1)}
          </Campo>

          <Campo
            label="Dias produtivos por mês *"
            className="justify-between"
            falta={faltaDias}
            dica="Quantos dias por mês a estrutura realmente é usada para produzir. O método trabalha com 22."
          >
            {numero(dias, setDias, 1, 31)}
          </Campo>

          <Campo
            label="Horas produtivas por dia *"
            className="justify-between"
            falta={faltaHoras}
            dica="Quantas horas de trabalho efetivo cabem num dia produtivo. O método trabalha com 8."
          >
            {numero(horas, setHoras, 1, 24)}
          </Campo>

          <Campo
            label="Ticket médio de referência"
            className="col-span-2"
            dica="Valor médio de um evento seu. Deixe zerado para o painel usar o valor médio real do período faturado. Informe um número aqui só quando quiser planejar com outro patamar. O botão ao lado preenche o campo com o real da empresa, para partir dele."
          >
            <div className="flex flex-wrap items-center gap-2">
              {/* Campo vazio = "seguindo o real" — e o real aparece DENTRO do
                  campo, como placeholder: é o número em uso, sem virar valor
                  digitado (digitado congela; vazio acompanha o período). */}
              <CampoDinheiro
                valor={ticket}
                onChange={setTicket}
                disabled={!podeEditar}
                placeholder={ticketReal != null && ticketReal > 0 ? paraTextoDinheiro(ticketReal) : undefined}
                className="min-w-[140px] flex-1"
              />
              {/* Ninguém sabe o próprio ticket de cabeça — a seta traz o REAL
                  calculado do faturamento para o campo, e dali a pessoa ajusta
                  se quiser. */}
              {podeEditar && (
                <TrazerTicketReal valor={ticketReal} valorAtual={ticket} onTrazer={setTicket} vazioUsaOReal />
              )}
            </div>
          </Campo>
        </Grade>

        <p className="text-[12px] text-muted-foreground">
          {ticket > 0
            ? <>Usando o valor informado. O real do período é {brl(ticketReal)}.</>
            : <>Usando o valor real do período: <strong className="text-foreground">{brl(ticketReal)}</strong>.</>}
        </p>

        {/* Uma linha só, escritos e com fundos diferentes: "Padrão do método"
            no canto ESQUERDO (contorno) e o Salvar em âmbar na direita — os
            dois cantos dizem o peso de cada um. Sem botão de fechar: o X do
            topo do diálogo já faz isso. */}
        {podeEditar && (
          <DialogFooter className="flex-row items-center justify-between gap-2">
            <Button
              variant="outline"
              onClick={restaurar}
              disabled={salvando}
              title="Volta aos números do método"
              className="px-2.5 text-[13px] sm:px-4 sm:text-sm"
            >
              <RotateCcw className="h-4 w-4" />
              Padrão do método
            </Button>
            <Button
              onClick={gravar}
              disabled={salvando || faltaCampo}
              title={!salvando && faltaCampo ? 'Preencha os campos com borda vermelha' : undefined}
              className="px-3 text-[13px] sm:px-4 sm:text-sm"
            >
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Salvar
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
