import { useState } from 'react';
import { Alerta } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { ItemProprio, Medida } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro, formatarNumero, lerNumeroBR } from '@/cardapios/nucleo/numeros';
import { formatarDecimal } from '@/cardapios/lib/formato';
import { ligarAoMotivo, Motivo, OpcoesDeCategoria } from '../tipo/editor-de-formato';

const MEDIDAS: { valor: Medida; nome: string }[] = [
  { valor: 'G', nome: 'gramas' },
  { valor: 'ML', nome: 'mililitros' },
  { valor: 'UND', nome: 'unidades' },
];

/** A unidade do preço de cada medida: o preço é por kg, por litro ou por unidade. */
const UNIDADE_DO_PRECO: Record<Medida, string> = { G: 'kg', ML: 'L', UND: 'un' };

/** Medida em que a ficha começa: mL nas bebidas e g no resto, como no cardápio. */
const medidaDaCategoria = (indice: IndiceCatalogo, blocoId: string): Medida => (indice.blocos.get(blocoId)?.tipoCusto === 'bebidas' ? 'ML' : 'G');

/** A ficha de um item da equipe numa linha ("180 g por pessoa · R$ 40,00 / kg"); null sem peso nem preço. */
export function fichaEmTexto(item: ItemProprio, indice: IndiceCatalogo): string | null {
  const medida = item.medida ?? medidaDaCategoria(indice, item.blocoId);
  const partes: string[] = [];
  if (item.pesoUnitario !== undefined) {
    const peso = `${formatarNumero(item.pesoUnitario)} ${medida === 'ML' ? 'mL' : 'g'}`;
    partes.push(medida === 'UND' ? `${peso} cada unidade` : `${peso} por pessoa`);
  }
  if (item.precoUnitario !== undefined) partes.push(`${formatarDinheiro(item.precoUnitario)} / ${UNIDADE_DO_PRECO[medida]}`);
  return partes.length === 0 ? null : partes.join(' · ');
}

/** Número digitado: vazio vale "sem valor"; `erro` diz por que o texto não serve. */
function lerCampo(texto: string, minimo: 'maior que zero' | 'zero ou mais'): { valor: number | undefined; erro: string | null } {
  if (texto.trim() === '') return { valor: undefined, erro: null };
  const numero = lerNumeroBR(texto);
  if (numero === null) return { valor: undefined, erro: 'Número inválido' };
  if (minimo === 'maior que zero' ? numero <= 0 : numero < 0) return { valor: undefined, erro: `Use um número ${minimo}` };
  return { valor: numero, erro: null };
}

/**
 * Janela de cadastrar (item null) ou editar um item da equipe: o nome, a categoria e a ficha (medida, peso e preço).
 * O peso e o preço são opcionais (decisão da dona, 28/09/2026): com eles, o item entra no cardápio já com o custo;
 * sem eles, os dois são digitados em cada cardápio.
 */
export function FichaDoItem(props: {
  indice: IndiceCatalogo;
  item: ItemProprio | null;
  /** Categoria do filtro da tela ('' = nenhuma), para o item novo. */
  categoriaInicial: string;
  salvando: boolean;
  /** Por que o último Salvar não foi guardado (null = nada a dizer). */
  erro: string | null;
  aoSalvar: (item: ItemProprio) => void;
  aoFechar: () => void;
}) {
  const { indice, item } = props;
  const [nome, setNome] = useState(item?.nome ?? '');
  const [blocoId, setBlocoId] = useState(item?.blocoId ?? props.categoriaInicial);
  /** null = a medida acompanha a categoria (ninguém escolheu outra). */
  const [medidaEscolhida, setMedidaEscolhida] = useState<Medida | null>(item?.medida ?? null);
  const [peso, setPeso] = useState(item?.pesoUnitario === undefined ? '' : formatarNumero(item.pesoUnitario));
  const [preco, setPreco] = useState(item?.precoUnitario === undefined ? '' : formatarDecimal(item.precoUnitario, 2));
  const [conferir, setConferir] = useState(false);

  const medida = medidaEscolhida ?? medidaDaCategoria(indice, blocoId);
  const pesoLido = lerCampo(peso, 'maior que zero');
  const precoLido = lerCampo(preco, 'zero ou mais');
  const mostrar = (texto: string | null) => (conferir ? texto : null);
  const faltaNome = nome.trim() === '' ? 'Dê um nome ao item' : null;
  const faltaCategoria = blocoId === '' ? 'Escolha a categoria' : null;

  const salvar = () => {
    if (faltaNome || faltaCategoria || pesoLido.erro || precoLido.erro) {
      setConferir(true);
      return;
    }
    // A medida escolhida fica guardada mesmo sem peso nem preço, quando não é a da categoria
    const comFicha = pesoLido.valor !== undefined || precoLido.valor !== undefined || medida !== medidaDaCategoria(indice, blocoId);
    props.aoSalvar({
      id: item?.id ?? `item-${crypto.randomUUID()}`,
      nome: nome.trim(),
      blocoId,
      ...(comFicha ? { medida } : {}),
      ...(pesoLido.valor !== undefined ? { pesoUnitario: pesoLido.valor } : {}),
      ...(precoLido.valor !== undefined ? { precoUnitario: precoLido.valor } : {}),
    });
  };

  const rotulo = 'text-[13px] font-medium text-muted-foreground';
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && props.aoFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? 'Editar item' : 'Cadastrar item'}</DialogTitle>
          <DialogDescription>
            Com o peso e o preço, o item entra no cardápio já com o custo. Sem eles, os dois são digitados em cada cardápio.
          </DialogDescription>
        </DialogHeader>
        <div>
          <label htmlFor="nome-do-item" className={rotulo}>
            Nome do item
          </label>
          <Input
            id="nome-do-item"
            className="mt-1.5"
            value={nome}
            onChange={(evento) => setNome(evento.target.value)}
            {...ligarAoMotivo('nome-do-item-motivo', mostrar(faltaNome))}
          />
          <Motivo id="nome-do-item-motivo" texto={mostrar(faltaNome)} />
        </div>
        <div>
          <label htmlFor="categoria-do-item" className={rotulo}>
            Categoria
          </label>
          <select
            id="categoria-do-item"
            className="campo-caixa mt-1.5"
            value={blocoId}
            onChange={(evento) => setBlocoId(evento.target.value)}
            {...ligarAoMotivo('categoria-do-item-motivo', mostrar(faltaCategoria))}
          >
            <option value="">Escolha a categoria</option>
            <OpcoesDeCategoria indice={indice} />
          </select>
          <Motivo id="categoria-do-item-motivo" texto={mostrar(faltaCategoria)} />
        </div>

        <fieldset className="flex min-w-0 flex-col gap-4 rounded-lg border border-border/80 bg-muted/40 p-4">
          <legend className="rounded-full bg-accent px-3 py-0.5 text-xs font-semibold text-primary-forte">Peso e preço (opcional)</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="medida-do-item" className={rotulo}>
                Medida
              </label>
              <select id="medida-do-item" className="campo-caixa mt-1.5" value={medida} onChange={(evento) => setMedidaEscolhida(evento.target.value as Medida)}>
                {MEDIDAS.map((uma) => (
                  <option key={uma.valor} value={uma.valor}>
                    {uma.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="peso-do-item" className={rotulo}>
                {medida === 'UND' ? 'Peso de cada unidade' : 'Porção por pessoa'} ({medida === 'ML' ? 'mL' : 'g'})
              </label>
              <Input
                id="peso-do-item"
                className="numeros mt-1.5"
                inputMode="decimal"
                value={peso}
                onChange={(evento) => setPeso(evento.target.value)}
                {...ligarAoMotivo('peso-do-item-motivo', mostrar(pesoLido.erro))}
              />
              <Motivo id="peso-do-item-motivo" texto={mostrar(pesoLido.erro)} />
            </div>
            <div>
              <label htmlFor="preco-do-item" className={rotulo}>
                Preço por {UNIDADE_DO_PRECO[medida]} (R$)
              </label>
              <Input
                id="preco-do-item"
                className="numeros mt-1.5"
                inputMode="decimal"
                value={preco}
                onChange={(evento) => setPreco(evento.target.value)}
                {...ligarAoMotivo('preco-do-item-motivo', mostrar(precoLido.erro))}
              />
              <Motivo id="preco-do-item-motivo" texto={mostrar(precoLido.erro)} />
            </div>
          </div>
          <p className="text-xs text-fraca">No cardápio dá para mudar o peso e o preço só naquele cardápio, como nos itens das planilhas.</p>
        </fieldset>

        {props.erro && <Alerta className="mb-0">{props.erro}</Alerta>}
        <DialogFooter>
          <Button variant="outline" onClick={props.aoFechar}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={props.salvando}>
            {item ? 'Salvar' : 'Cadastrar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
