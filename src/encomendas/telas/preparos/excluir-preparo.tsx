import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { invalidarEstoque, useReceitas } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { preparoAtivo, type PreparoComCusto } from '@/encomendas/dominio/estoque';
import { emFrase } from '@/encomendas/dominio/titulo';
import { mensagemDoErro } from '../estoque/estoque-regras';
import { Alerta } from '../pedidos/alerta';
import { Janela } from '../producao/janela';

/**
 * Excluir, com confirmação. O preparo nunca usado é excluído de vez. O que tem histórico ou é usado por uma receita não
 * pode ser excluído: a janela explica por que e oferece desativar (o histórico e o saldo ficam guardados).
 * Só o ADM chega aqui (a tela não oferece "Excluir" à leitura).
 */
export function JanelaDeExcluirPreparo({ preparo, aoFechar, aoConcluir }: { preparo: PreparoComCusto; aoFechar(): void; aoConcluir(mensagem: string): void }) {
  const consultas = useQueryClient();
  const titulos = (useReceitas().data ?? []).map((r) => r.titulo);
  const emUso = preparo.usos.length > 0;
  const ativo = preparoAtivo(preparo);
  const agir = useMutation({
    mutationFn: async () => {
      if (emUso) await chamarRepositorio('preparos', 'definirAtivo', preparo.id, false);
      else await chamarRepositorio('preparos', 'excluir', preparo.id);
    },
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      aoConcluir(emUso ? 'Preparo desativado.' : 'Preparo excluído.');
    },
  });
  return (
    <Janela titulo={`Excluir: ${emFrase(preparo.nome)}`} aoFechar={aoFechar}>
      <div className="grid gap-4 px-6 pt-4">
        {emUso ? (
          <div role="status" className="rounded-lg border border-border bg-accent px-3 py-2 text-sm text-accent-foreground">
            <p className="font-semibold">Este preparo não pode ser excluído.</p>
            <ul className="mt-1 grid gap-0.5">
              {preparo.usos.map((u) => (
                <li key={u}>{emFrase(u, titulos)}</li>
              ))}
            </ul>
            <p className="mt-2">
              {ativo
                ? 'Você pode desativar: ele sai das receitas novas e da cozinha, e o histórico fica guardado.'
                : 'Ele já está desativado: o histórico fica guardado.'}
            </p>
          </div>
        ) : (
          <p className="text-sm">O preparo será excluído de vez. Ele nunca foi usado, então nenhum histórico se perde.</p>
        )}
        {agir.isError && <Alerta className="mb-0">{mensagemDoErro(agir.error, 'Não foi possível excluir o preparo.')}</Alerta>}
        <div className="sticky bottom-0 z-10 -mx-6 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={aoFechar}>
            Voltar
          </Button>
          {(!emUso || ativo) && (
            <Button type="button" variant={emUso ? 'default' : 'destructive'} disabled={agir.isPending} onClick={() => agir.mutate()}>
              {emUso ? 'Desativar' : 'Excluir'}
            </Button>
          )}
        </div>
      </div>
    </Janela>
  );
}
