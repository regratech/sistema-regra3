import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import {
  SITUACOES_DA_ENTREGA,
  SITUACOES_DO_PAGAMENTO,
  ehRetirada,
  mudarSituacao,
  numeroDoPedido,
  type CampoDeSituacao,
  type Pedido,
  type ResultadoDaMudanca,
  type SituacaoDaEntrega,
  type SituacaoDoPagamento,
} from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { Alerta } from './alerta';
import { CampoDeFiltro } from './campo-de-filtro';
import { etapaParaVarios, motivoDaFalha } from './regras';
import { textoDaSituacaoDaEntrega } from './selos-texto';

const NOME_DO_CAMPO: Record<CampoDeSituacao, string> = { situacaoDoPagamento: 'Situação do pagamento', situacaoDaEntrega: 'Situação da entrega' };

const contagem = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

/**
 * A mudança em lote, em três tempos na mesma janela: escolher a nova situação, revisar (cada pedido selecionado com o
 * que vai mudar ou por que fica de fora, pelas mesmas regras da troca de um pedido só) e, depois de confirmar, o
 * resultado de cada um como o servidor devolveu. Os que a regra não deixa mudar ficam de fora; os outros mudam.
 */
export function JanelaDoLote({ campo, pedidos: selecionados, aoFechar, aoAplicar }: { campo: CampoDeSituacao; pedidos: Pedido[]; aoFechar(): void; aoAplicar(): void }) {
  const consultas = useQueryClient();
  const opcoes: readonly string[] = campo === 'situacaoDoPagamento' ? SITUACOES_DO_PAGAMENTO : SITUACOES_DA_ENTREGA;
  const [valor, setValor] = useState('');
  // Os pedidos desta janela são os da hora em que ela abriu (a lista por trás se atualiza sozinha e esvazia a seleção ao aplicar).
  const [doLote] = useState(selecionados);
  const aplicar = useMutation({
    mutationFn: () =>
      chamarRepositorio<ResultadoDaMudanca[]>('pedidos', 'mudarEmLote', { ids: doLote.map((p) => p.id), campo, valor: valor as SituacaoDoPagamento | SituacaoDaEntrega }),
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
      aoAplicar();
    },
  });
  const resultados = aplicar.data;
  const previa: ResultadoDaMudanca[] = valor ? doLote.map((p) => mudarSituacao(p, campo, valor as SituacaoDoPagamento | SituacaoDaEntrega).resultado) : [];
  const linhas = resultados ?? previa;
  const mudam = linhas.filter((r) => r.alterado).length;
  const ficam = linhas.length - mudam;
  const nomeDoCampo = NOME_DO_CAMPO[campo].toLocaleLowerCase('pt-BR');

  // as situações no meio da frase vão em minúscula (os valores guardados não mudam)
  const minuscula = (s?: string) => (s ?? '').toLocaleLowerCase('pt-BR');
  function textoDaLinha(r: ResultadoDaMudanca): string {
    if (!r.alterado) return `${resultados ? 'Não alterado' : 'Não será alterado'}: ${emFrase(r.motivo ?? '')}`;
    // na retirada, "Em transporte" aparece como "Pronto para retirada"
    const retirada = campo === 'situacaoDaEntrega' && doLote.some((p) => p.id === r.id && ehRetirada(p));
    const nome = (s: string | undefined) => minuscula(s && retirada ? textoDaSituacaoDaEntrega(s as SituacaoDaEntrega, true) : s);
    const mudanca = `De ${nome(r.de)} para ${nome(r.para)}`;
    const tambem = r.entregaTambem ? `. A entrega passa para ${minuscula(r.entregaTambem)}` : '';
    return `${resultados ? 'Alterado: ' : ''}${mudanca}${tambem}`;
  }

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && !aplicar.isPending && aoFechar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>{resultados ? 'Resultado da mudança' : `Mudar ${nomeDoCampo}`}</DialogTitle>
          <DialogDescription>
            {resultados
              ? `${contagem(mudam, 'pedido alterado', 'pedidos alterados')} · ${contagem(ficam, 'não alterado', 'não alterados')}`
              : `${contagem(doLote.length, 'pedido selecionado', 'pedidos selecionados')}. Só a ${nomeDoCampo} muda.`}
          </DialogDescription>
        </DialogHeader>

        {!resultados && (
          <CampoDeFiltro
            rotulo={`Nova ${nomeDoCampo}`}
            rotuloTodos="Escolha uma opção"
            manterEscolha
            disabled={aplicar.isPending}
            valores={valor ? [valor] : []}
            onChange={(v) => setValor(v[0] ?? '')}
            opcoes={opcoes.map((o) => ({ value: o, label: campo === 'situacaoDaEntrega' ? etapaParaVarios(o as SituacaoDaEntrega, doLote) : emFrase(o) }))}
          />
        )}

        {!resultados && valor && (
          <p role="status" className="text-sm font-medium">
            {contagem(mudam, 'pedido será alterado', 'pedidos serão alterados')} · {contagem(ficam, 'não será alterado', 'não serão alterados')}
          </p>
        )}
        {!resultados && campo === 'situacaoDaEntrega' && valor === 'Em transporte' && linhas.some((r) => r.alterado && doLote.some((p) => p.id === r.id && !ehRetirada(p))) && (
          <p className="text-[13px] text-muted-foreground">O veículo de cada pedido pode ser escolhido depois, em Entregas.{/* padrão-dos-textos: manter (nome de tela) */}</p>
        )}

        <ul aria-label={resultados ? 'Resultado por pedido' : 'Pedidos selecionados'} className="grid max-h-[40vh] gap-2 overflow-y-auto text-sm">
          {(valor || resultados ? linhas : doLote.map((p): ResultadoDaMudanca => ({ id: p.id, numero: p.numero, cliente: p.dados.nomeCompleto, alterado: true }))).map((r) => (
            <li key={r.id} className={cn('rounded-md border border-border/70 px-3 py-2', (valor || resultados) && !r.alterado && 'bg-muted/60')}>
              <p className="flex items-baseline gap-2">
                <span className="font-semibold tabular-nums">{r.numero === undefined ? '' : numeroDoPedido(r.numero)}</span>
                <span className="min-w-0 truncate">{r.cliente}</span>
              </p>
              {(valor || resultados) && <p className={cn('mt-0.5 text-[13px]', r.alterado ? (resultados ? 'font-medium text-success' : 'text-foreground') : 'text-muted-foreground')}>{textoDaLinha(r)}</p>}
            </li>
          ))}
        </ul>

        {aplicar.isError && <Alerta className="mb-0">{textoDaFalha(aplicar.error)}</Alerta>}
        <DialogFooter>
          {resultados ? (
            <Button onClick={aoFechar}>Concluir</Button>
          ) : (
            <>
              <Button variant="outline" disabled={aplicar.isPending} onClick={aoFechar}>
                Cancelar
              </Button>
              <Button disabled={!valor || mudam === 0 || aplicar.isPending} onClick={() => aplicar.mutate()}>
                {aplicar.isPending ? 'Salvando…' : 'Confirmar mudança'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A recusa do servidor traz o texto dela; o resto mantém a frase de sempre (e diz que nada mudou). */
const FALHA_PADRAO = 'Não foi possível salvar.';
const textoDaFalha = (erro: unknown): string => {
  const motivo = motivoDaFalha(erro, FALHA_PADRAO);
  return motivo === FALHA_PADRAO ? `${FALHA_PADRAO} Nenhum pedido foi alterado.` : motivo;
};
