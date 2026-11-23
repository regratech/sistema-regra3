import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { chamarRepositorio, chavesDasEncomendas, MENSAGEM_ENVIO_FALHOU } from '@/encomendas/dados/repositorio';
import { comDisponibilidade, type Produto } from '@/encomendas/dominio/produtos';
import { mensagemDaRegra } from '../producao/regras-da-producao';

/** A mensagem de quando o produto não foi gravado: a da regra (limite de foto, preço…) ou a geral. */
export function mensagemDoErroAoSalvarProduto(erro: unknown): string {
  // a foto ou o vídeo que não subiu (rede fora, armazenamento): a mensagem do envio, não a geral (nada foi gravado)
  if (erro instanceof ErroDasEncomendas && erro.message === MENSAGEM_ENVIO_FALHOU) return MENSAGEM_ENVIO_FALHOU;
  return mensagemDaRegra(erro, 'Não foi possível salvar.');
}

/**
 * Grava só a mudança no produto: relê o produto guardado (não o calculado, para o custo da planilha não ser sobrescrito),
 * aplica o campo editado e invalida os produtos. Devolve o produto como ficou guardado (as fotos e o vídeo novos já com
 * o id definitivo). `salvo` fica ligado por 4 s depois de gravar.
 */
export function useSalvarProduto(id: string) {
  const consultas = useQueryClient();
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (!salvo) return;
    const t = setTimeout(() => setSalvo(false), 4000);
    return () => clearTimeout(t);
  }, [salvo]);

  const salvar = useMutation({
    mutationFn: async (mudanca: Partial<Produto>): Promise<Produto | undefined> => {
      const guardado = (await chamarRepositorio<Produto[]>('produtos', 'listar')).find((x) => x.id === id);
      if (!guardado) return undefined;
      const novo = { ...guardado, ...mudanca };
      await chamarRepositorio('produtos', 'salvar', mudanca.disponibilidade ? comDisponibilidade(novo, mudanca.disponibilidade) : novo);
      return (await chamarRepositorio<Produto[]>('produtos', 'listar')).find((x) => x.id === id);
    },
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.produtos });
    },
  });

  return { salvar, salvo };
}
