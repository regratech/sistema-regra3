import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Megaphone, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { CHAVE_DA_CAIXA, marcarTodas, useCaixaDeEntrada, useMarcasDeLido } from '@/encomendas/dados/caixa-de-entrada';
import { Alerta } from '../pedidos/alerta';
import { AbasDasSecoes } from '../produtos/abas-das-secoes';
import { ehLojaRegra3 } from '../produtos/produtos-regras';
import { AVISOS_NA_ADMINISTRACAO_GERAL, ENDERECO_DOS_AVISOS, naoLidasDe, NENHUMA_NOVIDADE, type AbaDaCaixa } from './caixa-regras';
import { ListaDaLoja } from './lista-da-loja';
import { ListaDeAvisos } from './lista-de-avisos';

/**
 * `/encomendas/caixa-de-entrada` (pedido da dona de 09/11/2026), em duas abas: "Festa salva" (os avisos da plataforma) e
 * "Minha loja" (encomenda nova, encomenda cancelada pelo cliente, produto que esgotou). Abrir um item marca como lido;
 * "Marcar todas como lidas" marca as duas abas. A marca é da loja (os administradores dividem a mesma caixa): quem só lê
 * (papel `leitura`) vê tudo e não marca nada. Escrever avisos e ver as novidades é da Administração geral.
 */
export function CaixaDeEntrada() {
  const entrada = useEntradaNasEncomendas().data;
  const podeGravar = entrada?.papel === 'adm';
  const consultas = useQueryClient();
  const consulta = useCaixaDeEntrada(entrada !== undefined);
  const marcas = useMarcasDeLido();
  const [escolhida, setEscolhida] = useState<AbaDaCaixa | null>(null);
  const todas = useMutation({
    mutationFn: marcarTodas,
    // as desta aba ficam marcadas na tela até a gravação de todas terminar e a caixa ser relida; falhou: continuam na fila
    onSettled: async (_resposta, erro) => {
      await consultas.invalidateQueries({ queryKey: CHAVE_DA_CAIXA });
      if (!erro) marcas.esquecerPendentes();
    },
  });

  // as marcas abertas aqui vão numa gravação só: ao sair da caixa e quando a aba fecha ou vai para o fundo (o pedido
  // termina mesmo com a página fechada)
  useEffect(() => {
    const aoSair = () => marcas.gravarPendentes({ aoSair: true });
    const aoEsconder = () => {
      if (document.visibilityState === 'hidden') aoSair();
    };
    window.addEventListener('pagehide', aoSair);
    document.addEventListener('visibilitychange', aoEsconder);
    return () => {
      window.removeEventListener('pagehide', aoSair);
      document.removeEventListener('visibilitychange', aoEsconder);
      marcas.gravarPendentes();
    };
  }, [marcas]);

  // abre na primeira aba com novidade (sem novidade, em "Festa salva"), escolhida uma vez ao chegar a caixa: ler um item
  // depois não troca a aba
  const dados = consulta.data;
  const comNovidade: AbaDaCaixa = dados && naoLidasDe(dados.festaSalva) === 0 && naoLidasDe(dados.meuBuffet) > 0 ? 'meu-buffet' : 'festa-salva';
  useEffect(() => {
    if (dados && !escolhida) setEscolhida(comNovidade);
  }, [dados, escolhida, comNovidade]);

  // a releitura que falha (a cada minuto) não tira da tela o que já foi lido
  if (!dados)
    return consulta.isError ? (
      <Alerta>Não foi possível carregar a caixa de entrada.</Alerta>
    ) : (
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
    );

  const { festaSalva, meuBuffet, naoLidas } = dados;
  const aba = escolhida ?? comNovidade;
  const comNumero = (titulo: string, lista: { lida: boolean }[]) => (naoLidasDe(lista) > 0 ? `${titulo} (${naoLidasDe(lista)})` : titulo);
  const aoAbrir = (x: { id: string; lida: boolean }) => {
    if (!x.lida) marcas.marcarNaTela(x.id);
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <AbasDasSecoes
          rotulo="Caixa de entrada"
          deitadas
          ativa={aba}
          aoEscolher={(id) => setEscolhida(id as AbaDaCaixa)}
          partes={[
            { id: 'festa-salva', titulo: comNumero('Festa salva', festaSalva), icone: Megaphone },
            { id: 'meu-buffet', titulo: comNumero('Minha loja', meuBuffet), icone: Store },
          ]}
        />
        {podeGravar && (
          <Button type="button" variant="outline" disabled={naoLidas === 0 || todas.isPending} onClick={() => todas.mutate()}>
            Marcar todas como lidas
          </Button>
        )}
      </div>
      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
        {aba === 'meu-buffet' ? (
          meuBuffet.length ? <ListaDaLoja itens={meuBuffet} aoAbrir={aoAbrir} /> : <Vazia />
        ) : entrada?.plataforma && ehLojaRegra3(entrada.loja.id) ? (
          <AvisosNaAdministracaoGeral />
        ) : festaSalva.length ? (
          <ListaDeAvisos avisos={festaSalva} aoAbrir={aoAbrir} />
        ) : (
          <Vazia />
        )}
      </div>
    </>
  );
}

const Vazia = () => <p className="py-8 text-center text-muted-foreground">{NENHUMA_NOVIDADE}</p>;

/** Quem é da plataforma, na loja Regra 3: os avisos são escritos na Administração geral (a dica de hoje, com o link). */
function AvisosNaAdministracaoGeral() {
  return (
    <p className="py-8 text-center text-muted-foreground">
      {AVISOS_NA_ADMINISTRACAO_GERAL}{' '}
      <a href={ENDERECO_DOS_AVISOS} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-4">
        Ir para Avisos
      </a>
    </p>
  );
}
