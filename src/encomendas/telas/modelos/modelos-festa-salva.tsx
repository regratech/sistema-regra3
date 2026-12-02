import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { copiarProdutos, copiarReceitas, excluirProdutos, relerAsEncomendas, useNossosModelos } from '@/encomendas/dados/nossos-modelos';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { NOME_DOS_MODELOS } from '@/encomendas/dominio/nome-dos-modelos';
import { Alerta } from '../pedidos/alerta';
import { AbasDasSecoes } from '../produtos/abas-das-secoes';
import { AbrirModelo } from './abrir-modelo';
import { EventoParaCopiar } from './evento-para-copiar';
import { ListaParaCopiar } from './lista-para-copiar';
import {
  ABAS_DOS_MODELOS,
  AVISO_DE_ENCOMENDAS_EM_ABERTO,
  daReceita,
  doProduto,
  NENHUM_EVENTO,
  produtosDoEvento,
  type AbaDosModelos,
  type ItemDosModelos,
  type ItemParaAbrir,
} from './modelos-regras';

type Mudanca = { acao: 'copiar-produtos' | 'excluir-produtos' | 'copiar-receitas'; ids: string[] };

/**
 * `/encomendas/modelos` (desenho de 09/11/2026): o catálogo do Regra 3 que a loja copia quando quiser, em três abas:
 * Produtos (cada um vem com a receita), Receitas (só a receita) e Eventos (um cartão por evento, com "Adicionar todos à
 * minha loja" e "Escolher itens"). O que a loja já tem aparece como "Já está na sua loja" e não duplica; o produto copiado
 * pode sair ("Excluir", com o aviso de sempre). O nome abre o item (`AbrirModelo`). `?aba=receitas` (ou `eventos`) abre
 * direto na aba. A gestão dos modelos é da Administração geral. Quem só lê (papel `leitura`) vê tudo, sem nada que grava.
 */
export function ModelosFestaSalva() {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const consultas = useQueryClient();
  const lista = useNossosModelos();
  const [busca] = useSearchParams();
  const [aba, setAba] = useState<AbaDosModelos>(() => ABAS_DOS_MODELOS.find((a) => a.id === busca.get('aba'))?.id ?? 'produtos');
  const [comEncomenda, setComEncomenda] = useState(false);
  // o produto ou a receita aberto ao clicar (11/11/2026)
  const [aberto, setAberto] = useState<ItemParaAbrir | null>(null);

  const mudar = useMutation({
    // devolve os que ficaram por ter encomenda em aberto (só ao excluir)
    mutationFn: async ({ acao, ids }: Mudanca): Promise<string[]> => {
      if (acao === 'excluir-produtos') return (await excluirProdutos(ids)).mantidos;
      if (acao === 'copiar-produtos') await copiarProdutos(ids);
      else await copiarReceitas(ids);
      return [];
    },
    onSuccess: async (mantidos) => {
      setComEncomenda(mantidos.length > 0);
      // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo
      await relerAsEncomendas(consultas);
    },
  });

  const dados = lista.data;
  const comuns = { podeGravar, ocupado: mudar.isPending };
  const dosProdutos = {
    ...comuns,
    aoCopiar: (ids: string[]) => mudar.mutateAsync({ acao: 'copiar-produtos', ids }),
    aoExcluir: (ids: string[]) => mudar.mutateAsync({ acao: 'excluir-produtos', ids }),
    aoAbrir: (i: ItemDosModelos) => setAberto({ item: 'produto', id: i.id, noBuffet: i.noBuffet }),
  };

  return (
    <>
      <div className="mb-6">
        <AbasDasSecoes rotulo={NOME_DOS_MODELOS} deitadas ativa={aba} aoEscolher={(id) => setAba(id as AbaDosModelos)} partes={ABAS_DOS_MODELOS} />
      </div>
      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
        {lista.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
        ) : !dados ? (
          // a releitura que falha não tira da tela a lista já lida, nem o que está marcado nela
          <Alerta>{lista.error instanceof Error ? lista.error.message : 'Não foi possível carregar.'}</Alerta>
        ) : aba === 'produtos' ? (
          <ListaParaCopiar key="produtos" rotulo="Produtos" rotuloDaBusca="Buscar produto" itens={dados.produtos.map(doProduto)} {...dosProdutos} />
        ) : aba === 'receitas' ? (
          <ListaParaCopiar
            key="receitas"
            rotulo="Receitas"
            rotuloDaBusca="Buscar receita"
            itens={dados.receitas.map(daReceita)}
            {...comuns}
            aoCopiar={(ids) => mudar.mutateAsync({ acao: 'copiar-receitas', ids })}
            aoAbrir={(i) => setAberto({ item: 'receita', id: i.id, noBuffet: i.noBuffet })}
          />
        ) : dados.eventos.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">{NENHUM_EVENTO}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {dados.eventos.map((e) => (
              <EventoParaCopiar key={e.id} evento={e} produtos={produtosDoEvento(e, dados.produtos)} {...dosProdutos} />
            ))}
          </div>
        )}
        {comEncomenda && (
          <p role="status" className="mt-4 text-sm text-muted-foreground">
            {AVISO_DE_ENCOMENDAS_EM_ABERTO}
          </p>
        )}
        {mudar.isError && <Alerta className="mb-0 mt-4">{mudar.error instanceof Error ? mudar.error.message : String(mudar.error)}</Alerta>}
      </div>
      {aberto && dados && <AbrirModelo aberto={aberto} aoFechar={() => setAberto(null)} />}
    </>
  );
}
