import { ChevronRight, Repeat, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { BotaoIcone } from '@/cardapios/componentes/botao-icone';
import type { ResultadoItem } from '@/cardapios/nucleo/calculo/item';
import type { ItemCardapio, SecaoCardapio } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { cn } from '@/lib/utils';
import { CampoNomeDoItem, CampoPreco, CampoQuantidade, CampoTotal, CampoUnidade, useCamposDoItem } from '../cardapio/campos-do-item';
import { useEditor } from '../cardapio/editor';
import { BuscaDeItens } from '../estrutura/busca';
import { CalculoDaQuantidade } from './calculo-da-quantidade';

const COLUNAS = 7;

/** Na proposta de um cliente os valores são só para ver: o que se muda é o item, por "Trocar". */
function Valores({ travados, children }: { travados: boolean; children: ReactNode }) {
  return travados ? (
    <fieldset disabled className="so-para-ver contents">
      {children}
    </fieldset>
  ) : (
    <>{children}</>
  );
}

function LinhaDaPlanilha(props: {
  secao: SecaoCardapio;
  item: ItemCardapio;
  resultado: ResultadoItem | undefined;
  aberta: boolean;
  aoAlternar: () => void;
  /** Planilha da proposta de um cliente: troca o item em vez de excluir, e os valores não se editam. */
  naProposta: boolean;
}) {
  const { item, resultado, naProposta } = props;
  const campos = useCamposDoItem(item.id);
  const [trocando, setTrocando] = useState(false);
  const nome = resultado?.nome ?? item.ajustes.nome ?? 'item';
  const acao = naProposta ? (
    <BotaoIcone rotulo={`Trocar ${nome}`} expandido={trocando} onClick={() => setTrocando((aberto) => !aberto)}>
      <Repeat />
    </BotaoIcone>
  ) : (
    <BotaoIcone rotulo={resultado ? `Excluir ${resultado.nome}` : 'Excluir item'} onClick={campos.excluir}>
      <Trash2 />
    </BotaoIcone>
  );
  const troca = trocando && (
    <tr className="border-b border-border/70 bg-muted/50">
      <td />
      <td colSpan={COLUNAS - 1} className="px-3 pb-3">
        <BuscaDeItens secao={props.secao} modo={{ tipo: 'trocar', itemId: item.id, nome }} aoFechar={() => setTrocando(false)} />
      </td>
    </tr>
  );

  if (!resultado) {
    return (
      <>
        <tr className="border-b border-border/70 transition-colors hover:bg-muted/40">
          <td />
          <td colSpan={COLUNAS - 2} className="p-2 text-[13px] text-warning">
            Item que não está mais na base ({item.produtoId ?? item.ideiaId})
          </td>
          <td className="p-1">{acao}</td>
        </tr>
        {troca}
      </>
    );
  }

  return (
    <>
      <tr className="border-b border-border/70 transition-colors hover:bg-muted/40">
        <td className="p-1">
          <BotaoIcone rotulo={`Como a quantidade de ${resultado.nome} é calculada`} expandido={props.aberta} onClick={props.aoAlternar}>
            <ChevronRight className={cn('transition-transform', props.aberta && 'rotate-90')} />
          </BotaoIcone>
        </td>
        <td className="min-w-[240px] px-1 py-0.5">
          <Valores travados={naProposta}>
            <CampoNomeDoItem item={item} resultado={resultado} />
          </Valores>
        </td>
        <td className="no-meio w-[150px] px-1">
          <Valores travados={naProposta}>
            <CampoQuantidade item={item} resultado={resultado} />
          </Valores>
        </td>
        <td className="no-meio w-[120px] px-1">
          <Valores travados={naProposta}>
            <CampoUnidade item={item} resultado={resultado} />
          </Valores>
        </td>
        <td className="no-meio w-[150px] px-1">
          <Valores travados={naProposta}>
            <CampoPreco item={item} resultado={resultado} />
          </Valores>
        </td>
        <td className="no-meio w-[160px] px-1">
          <Valores travados={naProposta}>
            <CampoTotal item={item} resultado={resultado} />
          </Valores>
        </td>
        <td className="p-1">{acao}</td>
      </tr>
      {troca}
      {props.aberta && (
        <tr className="border-b border-border/70 bg-muted/50">
          <td />
          <td colSpan={COLUNAS - 1} className="px-3 py-2.5">
            <Valores travados={naProposta}>
              <CalculoDaQuantidade item={item} resultado={resultado} />
            </Valores>
          </td>
        </tr>
      )}
    </>
  );
}

/**
 * A planilha dos itens: partes como linhas de grupo e os itens com compra e custo. No passo 4, tudo editável. Na
 * proposta de um cliente (`naProposta`; pedido de 30/09/2026) é a mesma planilha, só para ver, e cada item tem "Trocar"
 * no lugar de excluir: a troca vale só naquela proposta.
 */
export function TabelaDeItens({ naProposta = false }: { naProposta?: boolean }) {
  const { cardapio, resultado } = useEditor();
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(new Set());
  const partes = cardapio.secoes.map((secao, posicao) => ({ secao, calculo: resultado.secoes[posicao] })).filter(({ secao }) => secao.itens.length > 0);

  const alternar = (itemId: string) =>
    setAbertas((atuais) => {
      const novas = new Set(atuais);
      if (!novas.delete(itemId)) novas.add(itemId);
      return novas;
    });

  if (partes.length === 0) {
    return (
      <p className="cartao p-4 text-muted-foreground">
        {naProposta ? 'O cardápio pronto ainda não tem itens.' : 'Nenhum item ainda. Escolha os itens no passo 4 (Itens).'}
      </p>
    );
  }

  return (
    <div className="relative overflow-x-auto cartao">
      <table className="w-full min-w-[820px] border-collapse text-sm">
        <thead>
          <tr className="sobretitulo border-b border-border/70 text-left">
            <th className="w-10 p-2">
              <span className="sr-only">Cálculo</span>
            </th>
            <th className="p-2 pl-3 font-medium">Produto</th>
            <th className="p-2 text-center font-medium">Quantidade</th>
            <th className="p-2 text-center font-medium">Unidade</th>
            <th className="p-2 text-center font-medium">Valor unitário</th>
            <th className="p-2 text-center font-medium">Valor total</th>
            <th className="w-10 p-2">
              <span className="sr-only">{naProposta ? 'Trocar' : 'Excluir'}</span>
            </th>
          </tr>
        </thead>
        {partes.map(({ secao, calculo }) => {
          const resultados = new Map(calculo.itens.map((item) => [item.id, item]));
          return (
            <tbody key={secao.id}>
              <tr className="bg-muted/60">
                <th colSpan={COLUNAS} scope="rowgroup" className="p-2 pl-3 text-left font-titulo font-semibold">
                  {secao.titulo}
                  {secao.adicional && <span className="ml-2 text-xs font-normal text-primary-forte">adicional (fora do preço principal)</span>}
                </th>
              </tr>
              {secao.itens.map((item) => (
                <LinhaDaPlanilha
                  key={item.id}
                  secao={secao}
                  item={item}
                  resultado={resultados.get(item.id)}
                  aberta={abertas.has(item.id)}
                  aoAlternar={() => alternar(item.id)}
                  naProposta={naProposta}
                />
              ))}
              <tr className="border-b border-border/70 font-semibold">
                <td />
                <td colSpan={COLUNAS - 3} className="p-2 pl-3">
                  Total de {secao.titulo.toLocaleLowerCase('pt-BR')}
                </td>
                <td className="numeros p-2 text-center">{formatarDinheiro(calculo.custo)}</td>
                <td />
              </tr>
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
