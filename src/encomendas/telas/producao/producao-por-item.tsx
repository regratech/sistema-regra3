import { useQueryClient } from '@tanstack/react-query';
import { ShoppingBasket } from 'lucide-react';
import { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { invalidarCompras } from '@/encomendas/dados/consultas-da-producao';
import { chaveDoIngrediente, origemDoProduto, situacaoPorItem, type FaltasDaProducao, type ItemDaLista } from '@/encomendas/dominio/compras';
import { pesosDoPedidoNaComanda } from '@/encomendas/dominio/comandas';
import { numeroBR } from '@/encomendas/dominio/dinheiro';
import { numeroDoPedido, rotuloDaQuantidade } from '@/encomendas/dominio/pedidos';
import type { ItemDaProducao } from '@/encomendas/dominio/producao';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { SOBRETITULO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { AvisoDeProducao, SeloDoIngrediente } from './ordem-comum';
import { ESTILO, gravarMudanca, rotuloDasQuantidades, type Mudanca } from './ordem-regras';
import { quantidadeDoIngrediente, TABELA } from './regras-da-producao';

/**
 * A Ordem de Produção "Por Item" (pedido da dona de 16/10/2026): um bloco por PRODUTO com as unidades somadas dos
 * pedidos confirmados, quais pedidos pedem e os ingredientes do total. "Falta" põe na Lista de Compras com a origem do
 * produto, só com o que os pedidos ainda não mandaram (`situacaoPorItem`); o que já foi pelos pedidos aparece marcado e
 * se desfaz em "Por Pedido". Quem só lê (papel `leitura`) vê tudo, sem as caixas de falta.
 */
export function ProducaoPorItem({ itens, faltas, compras, podeMexer }: { itens: ItemDaProducao[]; faltas: FaltasDaProducao; compras: readonly ItemDaLista[]; podeMexer: boolean }) {
  const consultas = useQueryClient();
  // A caixa clicada já aparece no estado novo e só ela espera a gravação e a lista relida; as outras continuam livres
  // (antes, todas apagavam e a clicada voltava atrás até a resposta: a "piscada" que a dona viu em 16/10/2026).
  const [esperando, setEsperando] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [erro, setErro] = useState(false);
  const mudar = async (chave: string, marcada: boolean, m: Mudanca) => {
    setErro(false);
    setEsperando((atual) => new Map(atual).set(chave, marcada));
    try {
      await gravarMudanca(m);
    } catch {
      setErro(true);
    }
    await invalidarCompras(consultas);
    setEsperando((atual) => {
      const nova = new Map(atual);
      nova.delete(chave);
      return nova;
    });
  };
  return (
    <>
      {erro && <Alerta>Não foi possível salvar.</Alerta>}
      <ul aria-label="Produtos em produção" className="grid gap-3">
        {itens.map((item) => (
          <BlocoDoItem key={item.produtoId} item={item} faltas={faltas} compras={compras} esperando={esperando} podeMexer={podeMexer} aoMudar={mudar} />
        ))}
      </ul>
    </>
  );
}

/** "Pedidos: #0001 (1), #0002 (2)": cada pedido com as unidades (ou as pessoas, nos pedidos antigos). */
function rotuloDosPedidos(item: ItemDaProducao): string {
  const lista = item.pedidos.map((p) => `${numeroDoPedido(p.numero)} (${p.unidades > 0 ? numeroBR(p.unidades, 0) : emFrase(rotuloDaQuantidade({ modo: 'pessoas', quantidade: p.pessoas }))})`);
  return `${lista.length === 1 ? 'Pedido' : 'Pedidos'}: ${lista.join(', ')}`;
}

/** O bloco de UM produto na visão "Por Item": o total, os pedidos e os ingredientes do total, com a Falta. */
function BlocoDoItem({
  item,
  faltas,
  compras,
  esperando,
  podeMexer,
  aoMudar,
}: {
  item: ItemDaProducao;
  faltas: FaltasDaProducao;
  compras: readonly ItemDaLista[];
  /** As caixas que estão gravando (chave → como ficam), mostradas já no estado novo. */
  esperando: ReadonlyMap<string, boolean>;
  podeMexer: boolean;
  aoMudar(chave: string, marcada: boolean, m: Mudanca): void;
}) {
  const origem = origemDoProduto(item.produtoId);
  const linhas = item.ingredientes.linhas;
  return (
    <li aria-label={item.nome} className={cn(ESTILO.bloco, 'break-inside-avoid')}>
      <h3 className={cn(ESTILO.tituloDoBloco, 'mb-1 flex-wrap')}>
        <span className={ESTILO.icone}>
          <ShoppingBasket aria-hidden />
        </span>
        <span className="min-w-0 break-words tabular-nums">
          {emFrase(item.nome)} · {rotuloDasQuantidades(item)}
          {item.unidades > 0 && pesosDoPedidoNaComanda(item)}
        </span>
      </h3>
      <p className="mb-3 break-words text-[13px] tabular-nums text-muted-foreground">{rotuloDosPedidos(item)}</p>
      {item.ingredientes.semReceita.length > 0 && <AvisoDeProducao>Sem receita: fica fora da lista de compras.</AvisoDeProducao>}
      {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
      {item.pessoas > 0 && <p className="mb-1 text-[13px] text-muted-foreground">Pedido antigo por pessoa: fica fora da lista de compras.</p>}

      <p className={cn(SOBRETITULO, 'mb-1')}>Ingredientes e materiais</p>
      {linhas.length > 0 ? (
        <table aria-label={`Ingredientes e materiais: ${item.nome}`} className={TABELA.tabela}>
          <thead className="sr-only">
            <tr>
              {podeMexer && <th>Falta</th>}
              <th>Ingrediente</th>
              <th>Quantidade</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const s = situacaoPorItem(chaveDoIngrediente(l.nome, l.unidade), item.produtoId, item.pedidos, l.quantidade, faltas, compras);
              const travada = s.estado === 'Comprado' || s.origem === 'pedidos' || (s.origem === null && !(s.aEnviar > 0));
              const chave = `${item.produtoId}|${chaveDoIngrediente(l.nome, l.unidade)}`;
              const gravando = esperando.get(chave);
              const alternar = () => {
                if (gravando !== undefined) return;
                if (s.origem === 'produto') aoMudar(chave, false, { tipo: 'desmarcar', nome: l.nome, unidade: l.unidade, origem });
                else if (s.origem === null && s.aEnviar > 0) aoMudar(chave, true, { tipo: 'marcar', ingrediente: { nome: l.nome, unidade: l.unidade, quantidade: s.aEnviar }, origem });
              };
              return (
                <tr key={`${l.nome}|${l.unidade}`}>
                  {podeMexer && (
                    <td className={`${TABELA.celula} w-9 align-middle`}>
                      <Checkbox
                        aria-label={`Falta: ${l.nome}`}
                        checked={gravando ?? s.estado !== 'Disponível'}
                        aria-busy={gravando !== undefined || undefined}
                        disabled={travada && gravando === undefined}
                        title={s.estado === 'Comprado' ? 'Comprado: desfaça na lista de compras' : s.origem === 'pedidos' ? 'Já está na lista pelos pedidos: desfaça na visão por pedido' : undefined}
                        onCheckedChange={alternar}
                      />
                    </td>
                  )}
                  <td className={`${TABELA.celula} pr-3`}>
                    <span className="block">{emFrase(l.nome)}</span>
                    <SeloDoIngrediente estado={s.estado} />
                  </td>
                  <td className={`${TABELA.celula} ${TABELA.numero}`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum ingrediente.</p>
      )}
    </li>
  );
}
