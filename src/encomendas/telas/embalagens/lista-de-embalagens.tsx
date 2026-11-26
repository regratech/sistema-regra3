import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useProdutos } from '@/encomendas/dados/consultas-da-producao';
import { useEmbalagens, useFornecedores } from '@/encomendas/dados/consultas-dos-produtos';
import { chamarRepositorio, chavesDasEncomendas, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import type { Embalagem } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { CARTAO, LINK } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { mensagemDoErro } from './embalagens-regras';
import { FormularioEmbalagem, JanelaDaEmbalagem } from './formulario-embalagem';
import { ImagemDaEmbalagem } from './imagem-da-embalagem';
import { useSalvarEmbalagem } from './usar-salvar-embalagem';

/**
 * `/encomendas/embalagens`: lista, cadastro e edição. "Excluir" (dentro da janela de editar) apaga de vez; a embalagem
 * que algum produto usa é recusada no servidor. Quem só lê (papel `leitura`) vê a lista, sem nada que grava.
 */
export function ListaDeEmbalagens() {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const lista = useEmbalagens();
  const produtos = useProdutos();
  const fornecedores = useFornecedores();
  const nomeDoFornecedor = (id?: string) => fornecedores.data?.find((f) => f.id === id)?.nome;
  const salvar = useSalvarEmbalagem();
  // `null` = fechado; `'nova'` = cadastro; senão, a embalagem sendo editada.
  const [aberto, setAberto] = useState<Embalagem | 'nova' | null>(null);
  // Ao abrir ou fechar a janela, o aviso de erro do salvamento anterior não fica para trás.
  const { reset } = salvar;
  useEffect(() => reset(), [aberto, reset]);
  const consultas = useQueryClient();
  const [excluindo, setExcluindo] = useState<Embalagem | null>(null);
  const excluir = useMutation({
    mutationFn: (e: Embalagem) => chamarRepositorio('embalagens', 'excluir', e.id),
    onSuccess: async (_, e) => {
      setExcluindo(null);
      // excluída de dentro da janela (13/11/2026): a janela fecha junto
      setAberto((a) => (a && a !== 'nova' && a.id === e.id ? null : a));
      await consultas.invalidateQueries({ queryKey: chavesDasEncomendas.embalagens });
    },
  });
  const fechar = () => (setAberto(null), setExcluindo(null));
  const pedirParaExcluir = (e: Embalagem) => (excluir.reset(), setExcluindo(e));
  // a confirmação dentro da janela de editar (13/11/2026)
  const confirmacao = excluindo && (
    <div role="alertdialog" aria-label="Excluir embalagem" className="grid gap-3 rounded-md border border-destructive/40 p-3">
      <p className="text-sm">
        <b className="font-semibold">{emFrase(excluindo.nome)}</b>: Esta ação não pode ser desfeita.
      </p>
      {excluir.isError && <Alerta className="mb-0">{excluir.error instanceof Error ? excluir.error.message : 'Não foi possível excluir.'}</Alerta>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" disabled={excluir.isPending} onClick={() => setExcluindo(null)}>
          Cancelar
        </Button>
        <Button type="button" variant="destructive" size="sm" disabled={excluir.isPending} onClick={() => excluir.mutate(excluindo)}>
          Excluir
        </Button>
      </div>
    </div>
  );
  const editando = aberto && aberto !== 'nova' ? aberto : null;

  return (
    <>
      {podeGravar && (
        <div className="mb-4">
          <Button onClick={() => setAberto('nova')}>+ Cadastrar nova embalagem</Button>
        </div>
      )}
      {lista.isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {(lista.data ?? []).map((e) => (
            <li key={e.id} className={`${CARTAO} flex items-start gap-4 p-5`}>
              <ImagemDaEmbalagem embalagem={e} alt={e.nome} className="h-16 w-16" classeDoIcone="h-6 w-6" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{emFrase(e.nome)}</p>
                {nomeDoFornecedor(e.fornecedorId) && <p className="text-muted-foreground">Fornecedor: {nomeDoFornecedor(e.fornecedorId)}</p>}
                {e.tamanho && <p className="text-muted-foreground">{e.tamanho}</p>}
                <p className="mt-1 font-semibold tabular-nums">{formatarReais(e.custo)}</p>
                {e.descricao && <p className="mt-1 text-muted-foreground">{e.descricao}</p>}
                {/* o link do fornecedor (12/11/2026): só http(s), numa aba nova, sem passar quem abriu */}
                {e.linkDoFornecedor && (
                  <a href={e.linkDoFornecedor} target="_blank" rel="noopener noreferrer" className={`${LINK} mt-1 inline-flex items-center gap-1`}>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    Abrir o site do fornecedor
                  </a>
                )}
              </div>
              {podeGravar && (
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => (setExcluindo(null), setAberto(e))} aria-label={`Editar ${e.nome}`}>
                    Editar
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {podeGravar && (
        <JanelaDaEmbalagem aberta={aberto !== null} titulo={aberto === 'nova' ? 'Nova embalagem' : 'Editar embalagem'} aoFechar={fechar}>
          {aberto && (
            <FormularioEmbalagem
              inicial={editando ?? undefined}
              produtos={produtos.data}
              aoCancelar={fechar}
              erroAoSalvar={salvar.isError ? mensagemDoErro(salvar.error) : undefined}
              aoExcluir={editando ? () => pedirParaExcluir(editando) : undefined}
              confirmacao={editando && excluindo?.id === editando.id ? confirmacao : undefined}
              aoSalvar={(embalagem, usarEm, fornecedor) => salvar.mutate({ embalagem, usarEm, fornecedor }, { onSuccess: fechar })}
            />
          )}
        </JanelaDaEmbalagem>
      )}
    </>
  );
}
