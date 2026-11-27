import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCategorias } from '@/encomendas/dados/consultas-dos-produtos';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { CATEGORIAS_DE_FABRICA } from '@/encomendas/dominio/categorias';
import type { Embalagem } from '@/encomendas/dominio/produtos';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { ESTILO } from '../producao/ordem-regras';
import { CamposDoCadastro } from './cadastro-do-produto';
import { cadastroEmBranco, lerCadastro, type RascunhoDoCadastro } from './cadastro-regras';
import { mensagemDoErroAoSalvarProduto } from './usar-salvar-produto';

/**
 * "Novo Produto": o cadastro à mão de um produto (o mesmo formulário da janela do produto). Salvar cria o produto e fecha.
 * O produto nasce sem a conta da planilha: vende pelo Preço Informado; no Preço Calculado, mostra só o custo da receita.
 */
export function JanelaDoProdutoNovo({ embalagens, aoFechar }: { embalagens: Embalagem[]; aoFechar(): void }) {
  const consultas = useQueryClient();
  // começa na primeira categoria da lista do buffet (04/11/2026; a página Produtos já a carregou)
  const categorias = useCategorias();
  const [rascunho, setRascunho] = useState<RascunhoDoCadastro>(() => cadastroEmBranco((categorias.data ?? CATEGORIAS_DE_FABRICA)[0]));
  const [embalagemId, setEmbalagemId] = useState('');
  const [tentou, setTentou] = useState(false);
  const [lendo, setLendo] = useState(0);
  const lido = lerCadastro(rascunho, true);
  const valido = Object.keys(lido.erros).length === 0;

  const criar = useMutation({
    mutationFn: () =>
      chamarRepositorio<unknown>('produtos', 'criar', {
        ...lido.dados,
        categoria: rascunho.categoria,
        disponibilidade: rascunho.disponibilidade,
        modoDePreco: rascunho.porPeso ? 'informado' : rascunho.modoDePreco,
        embalagemId,
      }),
    onSuccess: async () => {
      await consultas.invalidateQueries({ queryKey: chavesDasEncomendas.produtos });
      aoFechar();
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    if (!valido || criar.isPending || lendo > 0) return;
    criar.mutate();
  }

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn(ESTILO.janela, 'max-w-3xl')}>
        <form onSubmit={enviar} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className={ESTILO.conteudo}>
            {/* as margens do cabeçalho na medida do espaço desta janela (p-5): com as de sempre (-mx-6) ele passava 4px
                para fora e a janela ganhava uma rolagem para o lado (como na janela do pedido) */}
            <DialogHeader className="pr-10 text-left sm:-top-5 sm:-mx-5 sm:-mt-5 sm:px-5 sm:pr-12">
              <DialogTitle className="text-2xl leading-tight">Novo produto</DialogTitle>
            </DialogHeader>
            <div className={ESTILO.bloco}>
              <CamposDoCadastro
                rascunho={rascunho}
                aoMudar={(mudanca) => setRascunho((r) => ({ ...r, ...mudanca }))}
                erros={lido.erros}
                mostrarErros={tentou}
                criadoNoAdm
                embalagem={{ embalagens, valor: embalagemId, aoMudar: setEmbalagemId }}
                aoLer={(l) => setLendo((n) => Math.max(0, n + (l ? 1 : -1)))}
              />
            </div>
            {tentou && !valido && <Alerta className="mb-0">Confira os campos marcados.</Alerta>}
            {criar.isError && <Alerta className="mb-0">{mensagemDoErroAoSalvarProduto(criar.error)}</Alerta>}
          </div>
          {/* no celular a janela não tem espaço por dentro (p-0): sem as margens negativas de sempre o rodapé não passa da
              borda e o Salvar não fica cortado */}
          <DialogFooter className={cn(ESTILO.rodape, 'mx-0 mb-0')}>
            <span />
            <span className="flex gap-2">
              <Button type="button" variant="outline" onClick={aoFechar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={criar.isPending || lendo > 0}>
                {criar.isPending ? 'Salvando…' : 'Salvar'}
              </Button>
            </span>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
