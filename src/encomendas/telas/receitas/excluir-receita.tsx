import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { invalidarEstoque, useProdutos } from '@/encomendas/dados/consultas-da-producao';
import { useCadastro } from '@/encomendas/dados/consultas-do-estoque';
import { invalidarCustos } from '@/encomendas/dados/consultas-dos-produtos';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { mensagemDaReceitaEmUso, usosDaReceita } from '@/encomendas/dominio/fichas';
import type { Receita } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { CAMINHO_DAS_RECEITAS } from './receitas-regras';

/**
 * "Excluir receita" (pedido da dona de 21/10/2026): pergunta antes e apaga de vez. A receita em uso (produto, preparo
 * pronto ou tarefa da cozinha) não sai: a janela mostra onde ela está ligada, sem o botão de excluir. A tela já confere
 * os produtos e os preparos; o servidor confere tudo de novo e a recusa dele aparece do mesmo jeito. Ao excluir, volta à
 * lista (`/encomendas/receitas`) com o aviso "Receita excluída.".
 */
export function ExcluirReceita({ receita }: { receita: Pick<Receita, 'id' | 'titulo'> }) {
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const [aberta, setAberta] = useState(false);
  const produtos = useProdutos();
  const { cadastro } = useCadastro();
  const conferido = produtos.data && cadastro ? usosDaReceita(receita.id, { produtos: produtos.data, preparos: cadastro.preparos }) : undefined;

  const excluir = useMutation({
    mutationFn: () => chamarRepositorio<void>('receitas', 'excluir', receita.id),
    onSuccess: async () => {
      invalidarCustos(consultas);
      void invalidarEstoque(consultas);
      // volta à lista só com ela já relida (na internet a resposta demora)
      await consultas.refetchQueries({ queryKey: chavesDasEncomendas.receitas });
      navegar(CAMINHO_DAS_RECEITAS, { replace: true, state: { excluida: true } });
    },
  });
  // a regra recusada pelo servidor (400, 401, 403, 404 ou 409) traz o texto dela; falha de rede e 5xx ficam com a frase de sempre
  const recusaDoServidor = excluir.error instanceof ErroDasEncomendas && [400, 401, 403, 404, 409].includes(excluir.error.status) ? excluir.error.message : '';
  const recusa = recusaDoServidor || (conferido?.length ? mensagemDaReceitaEmUso(conferido) : '');

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setAberta(true)}>
        <Trash2 aria-hidden />
        Excluir receita
      </Button>
      <Dialog
        open={aberta}
        onOpenChange={(abrir) => {
          if (excluir.isPending) return;
          setAberta(abrir);
          if (!abrir) excluir.reset();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader className="pr-6">
            <DialogTitle>Excluir a receita {emFrase(receita.titulo)}?</DialogTitle>
            <DialogDescription>{recusa ? emFrase(recusa) : 'Esta ação não pode ser desfeita.'}</DialogDescription>
          </DialogHeader>
          {excluir.isError && !recusa && <p className="text-[13px] text-destructive">Não foi possível excluir.</p>}
          <DialogFooter>
            <Button variant="outline" disabled={excluir.isPending} onClick={() => setAberta(false)}>
              Cancelar
            </Button>
            {!recusa && (
              <Button variant="destructive" disabled={(!conferido && !produtos.isError) || excluir.isPending} onClick={() => excluir.mutate()}>
                {excluir.isPending ? 'Excluindo…' : 'Excluir'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
