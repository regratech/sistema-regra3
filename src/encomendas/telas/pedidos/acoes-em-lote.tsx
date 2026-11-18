import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { numeroDoPedido, type Pedido } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { Alerta } from './alerta';
import { ACOES_EM_LOTE, motivoDaFalha, type AcaoEmLote } from './regras';

/** O resultado de um pedido do lote. */
interface ResultadoDaAcao {
  id: string;
  numero: number;
  cliente: string;
  feito: boolean;
  motivo?: string;
}

const contagem = (n: number, [um, varios]: [string, string]) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

/**
 * Uma ação em lote (cancelar, reabrir, mover para a lixeira, restaurar ou apagar de vez), em dois tempos na mesma
 * janela: a revisão (cada pedido selecionado com o que vai acontecer ou por que fica de fora, pelas regras do pedido
 * sozinho; no cancelar, o motivo opcional) e, depois de confirmar, o resultado de cada um como o sistema devolveu.
 * Cada pedido é gravado pelo mesmo caminho do pedido sozinho: um que falhe não impede os outros.
 */
export function JanelaDaAcaoEmLote({ acao, pedidos: selecionados, aoFechar, aoAplicar }: { acao: AcaoEmLote; pedidos: Pedido[]; aoFechar(): void; aoAplicar(): void }) {
  const consultas = useQueryClient();
  const idMotivo = useId();
  const dados = ACOES_EM_LOTE[acao];
  // os pedidos desta janela são os da hora em que ela abriu (a lista por trás se atualiza sozinha)
  const [doLote] = useState(selecionados);
  const [motivo, setMotivo] = useState('');
  const aplicar = useMutation({
    mutationFn: async (): Promise<ResultadoDaAcao[]> => {
      const resultados: ResultadoDaAcao[] = [];
      for (const p of doLote) {
        const base = { id: p.id, numero: p.numero, cliente: p.dados.nomeCompleto };
        const fora = dados.foraPorque(p);
        if (fora) {
          resultados.push({ ...base, feito: false, motivo: fora });
          continue;
        }
        try {
          await dados.executar(p, motivo);
          resultados.push({ ...base, feito: true });
        } catch (erro) {
          resultados.push({ ...base, feito: false, motivo: motivoDaFalha(erro) });
        }
      }
      return resultados;
    },
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
      aoAplicar();
    },
  });
  const resultados = aplicar.data;
  const linhas: ResultadoDaAcao[] =
    resultados ?? doLote.map((p) => ({ id: p.id, numero: p.numero, cliente: p.dados.nomeCompleto, feito: !dados.foraPorque(p), motivo: dados.foraPorque(p) ?? undefined }));
  const vao = linhas.filter((r) => r.feito).length;
  const ficam = linhas.length - vao;

  function textoDaLinha(r: ResultadoDaAcao): string {
    if (r.feito) return resultados ? dados.feito : emFrase(dados.vai[0].replace(/^pedido /, ''));
    return `${resultados ? 'Não alterado' : 'Não será alterado'}: ${emFrase(r.motivo ?? '')}`;
  }

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && !aplicar.isPending && aoFechar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>{resultados ? 'Resultado' : dados.nome}</DialogTitle>
          <DialogDescription>
            {resultados
              ? `${contagem(vao, ['pedido alterado', 'pedidos alterados'])} · ${contagem(ficam, ['não alterado', 'não alterados'])}`
              : `${contagem(doLote.length, ['pedido selecionado', 'pedidos selecionados'])}. ${dados.explicacao}`}
          </DialogDescription>
        </DialogHeader>

        {!resultados && (
          <p role="status" className="text-sm font-medium">
            {contagem(vao, dados.vai)} · {contagem(ficam, ['não será alterado', 'não serão alterados'])}
          </p>
        )}

        {!resultados && acao === 'cancelar' && (
          <div className="space-y-1.5">
            <Label htmlFor={idMotivo}>Motivo (opcional)</Label>
            <Input id={idMotivo} value={motivo} maxLength={200} disabled={aplicar.isPending} onChange={(e) => setMotivo(e.target.value)} />
          </div>
        )}

        <ul aria-label={resultados ? 'Resultado por pedido' : 'Pedidos selecionados'} className="grid max-h-[40vh] gap-2 overflow-y-auto text-sm">
          {linhas.map((r) => (
            <li key={r.id} className={cn('rounded-md border border-border/70 px-3 py-2', !r.feito && 'bg-muted/60')}>
              <p className="flex items-baseline gap-2">
                <span className="font-semibold tabular-nums">{numeroDoPedido(r.numero)}</span>
                <span className="min-w-0 truncate">{r.cliente}</span>
              </p>
              <p className={cn('mt-0.5 text-[13px]', r.feito ? (resultados ? 'font-medium text-success' : 'text-foreground') : 'text-muted-foreground')}>{textoDaLinha(r)}</p>
            </li>
          ))}
        </ul>

        {aplicar.isError && <Alerta className="mb-0">{motivoDaFalha(aplicar.error)}</Alerta>}
        <DialogFooter>
          {resultados ? (
            <Button onClick={aoFechar}>Concluir</Button>
          ) : (
            <>
              <Button variant="outline" disabled={aplicar.isPending} onClick={aoFechar}>
                Voltar
              </Button>
              <Button variant={dados.destrutiva ? 'destructive' : 'default'} disabled={vao === 0 || aplicar.isPending} onClick={() => aplicar.mutate()}>
                {aplicar.isPending ? 'Salvando…' : dados.confirmar}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
