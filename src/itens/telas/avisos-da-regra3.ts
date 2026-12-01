// A ligação dos avisos "A Regra 3 atualizou…" (30/11/2026) com as telas do cadastro: quem está atrás da
// biblioteca, o registro de origem de cada cópia e as ações (trazer, usar o custo, manter), com os avisos
// de sucesso e de erro. As quatro telas (itens, fichas, ficha aberta e acervo) usam esta mesma peça.
//
// Só o buffet: para o admin (que cuida da própria biblioteca) tudo volta desligado e a biblioteca nem é lida.
import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import type { ProdutosEscopo } from '@/hooks/use-produtos';
import { brl } from '@/lib/financeiro';
import {
  useBibliotecaDaRegra3, useManterOMeu, useTrazerMudanca, useTrazerTodas,
} from '@/itens/dados/biblioteca-consultas';
import type { ItemDeAcervo } from '@/itens/dominio/acervo';
import {
  custoDoAcervoEhDoBuffet, custoEhDoBuffet, diferencasDoAcervo, diferencasDoItem, estaAtualizadoNaRegra3,
  mudancaDosComponentes, type MudancaDosComponentes, type TipoDaBiblioteca, type Versionado,
} from '@/itens/dominio/biblioteca';
import type { CadastroDasFichas, ComponenteDaFicha, FichaTecnica } from '@/itens/dominio/fichas';
import type { ItemComprado } from '@/itens/dominio/itens';

const SEM_COMPONENTES: readonly ComponenteDaFicha[] = [];

/** O Intl põe um espaço sem quebra depois do R$; na tela vale o espaço comum. */
const reais = (n: number) => brl(n).replace(/\s/g, ' ');
const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/**
 * "a caixa", "a embalagem", "o saco": o artigo pelo jeito da palavra. Terminada em -a, -agem, -dade ou -ção
 * é feminina ("a lata", "a unidade", "a porção"); o resto, masculina ("o pacote", "o fardo", "o galão", "o maço").
 */
const FEMININA = /(a|agem|dade|ção)$/i;
const comArtigo = (palavra: string) => `${FEMININA.test(palavra.trim()) ? 'a' : 'o'} ${palavra.trim()}`;

/** O custo do item, por extenso: "R$ 12,90 a caixa de 1 kg". */
export function rotuloDoCustoDoItem(i: ItemComprado): string {
  if (i.preco_embalagem == null) return 'sem preço'; // TEXTO NOVO
  const embalagem = comArtigo(i.tipo_embalagem?.trim() || 'embalagem'); // TEXTO NOVO
  return `${reais(i.preco_embalagem)} ${embalagem} de ${numero(i.quantidade_embalagem)} ${i.unidade}`;
}

/** O preço de compra do material: "R$ 30,00". */
export function rotuloDoCustoDoAcervo(i: ItemDeAcervo): string {
  return i.preco_compra == null ? 'sem preço' : reais(i.preco_compra); // TEXTO NOVO
}

const ehBuffet = (escopo: ProdutosEscopo) => escopo.pronto && !escopo.isAdmin && !!escopo.empresaId;

/** Cada tipo com o seu registro inteiro: item e material comparam os campos para ver se há o que mostrar. */
type Atualizado = {
  (tipo: 'item', meu: ItemComprado): boolean;
  (tipo: 'ficha', meu: FichaTecnica): boolean;
  (tipo: 'acervo', meu: ItemDeAcervo): boolean;
};

export function useAvisosDaRegra3(escopo: ProdutosEscopo) {
  const ativo = ehBuffet(escopo);
  const biblioteca = useBibliotecaDaRegra3(escopo);
  const trazerM = useTrazerMudanca(escopo);
  const manterM = useManterOMeu(escopo);
  const todasM = useTrazerTodas(escopo);

  const itens = useMemo(() => new Map(biblioteca.itens.map((i) => [i.id, i])), [biblioteca.itens]);
  const fichas = useMemo(() => new Map(biblioteca.fichas.map((f) => [f.id, f])), [biblioteca.fichas]);
  const acervo = useMemo(() => new Map(biblioteca.acervo.map((a) => [a.id, a])), [biblioteca.acervo]);
  const componentes = useMemo(() => {
    const porFicha = new Map<string, ComponenteDaFicha[]>();
    for (const c of biblioteca.componentes) {
      const lista = porFicha.get(c.ficha_id);
      if (lista) lista.push(c);
      else porFicha.set(c.ficha_id, [c]);
    }
    return porFicha;
  }, [biblioteca.componentes]);

  const mapaDo = useCallback((tipo: TipoDaBiblioteca): Map<string, Versionado> => (
    tipo === 'item' ? itens : tipo === 'ficha' ? fichas : acervo
  ), [itens, fichas, acervo]);

  /**
   * A cópia está atrás da biblioteca e há o que mostrar (sempre falso para o admin). Item e material atrás sem
   * diferença nenhuma (a Regra 3 mudou só o que "Trazer" nunca traz, como a quantidade, o fator de locação ou a
   * foto que o buffet subiu) não contam: nada de etiqueta nem bloco vazio. O banco fica como está.
   */
  const atualizado = useCallback((tipo: TipoDaBiblioteca, meu: Versionado): boolean => {
    if (!ativo || !estaAtualizadoNaRegra3(meu, mapaDo(tipo))) return false;
    if (tipo === 'item') {
      const origem = itens.get(meu.origem_id ?? '');
      return !!origem && diferencasDoItem(meu as ItemComprado, origem).length > 0;
    }
    if (tipo === 'acervo') {
      const origem = acervo.get(meu.origem_id ?? '');
      return !!origem && diferencasDoAcervo(meu as ItemDeAcervo, origem).length > 0;
    }
    return true;
  }, [ativo, mapaDo, itens, acervo]) as Atualizado;

  const origemDoItem = useCallback(
    (meu: ItemComprado) => (meu.origem_id ? itens.get(meu.origem_id) ?? null : null), [itens],
  );
  const origemDaFicha = useCallback(
    (meu: FichaTecnica) => (meu.origem_id ? fichas.get(meu.origem_id) ?? null : null), [fichas],
  );
  const origemDoAcervo = useCallback(
    (meu: ItemDeAcervo) => (meu.origem_id ? acervo.get(meu.origem_id) ?? null : null), [acervo],
  );

  /**
   * O custo é do buffet e a Regra 3 tem outro custo: fica fora do "Trazer todas" (o buffet decide um por um).
   * Sem diferença de custo, ou com a Regra 3 sem preço (não há custo para usar), o custo próprio não tem o que
   * perder e o registro entra no lote.
   */
  const custoDoItemFicaDeFora = useCallback((meu: ItemComprado): boolean => {
    const origem = origemDoItem(meu);
    return !!origem && origem.preco_embalagem != null && custoEhDoBuffet(meu)
      && diferencasDoItem(meu, origem).some((d) => d.grupo === 'custo');
  }, [origemDoItem]);
  const custoDoAcervoFicaDeFora = useCallback((meu: ItemDeAcervo): boolean => {
    const origem = origemDoAcervo(meu);
    return !!origem && origem.preco_compra != null && custoDoAcervoEhDoBuffet(meu)
      && diferencasDoAcervo(meu, origem).some((d) => d.grupo === 'custo');
  }, [origemDoAcervo]);

  /** O que entra, sai e muda nas linhas da ficha, comparando as do buffet com as da ficha de origem. */
  const mudancaDaFicha = useCallback((meu: FichaTecnica, origem: FichaTecnica, cadastro: CadastroDasFichas): MudancaDosComponentes => {
    // Os ids são únicos: o nome vem do cadastro do buffet ou, para a linha da biblioteca, da própria biblioteca.
    const nomeDe = (c: ComponenteDaFicha): string => {
      if (c.item_id) return (cadastro.itens.get(c.item_id) ?? itens.get(c.item_id))?.nome ?? '—';
      if (c.preparo_id) return (cadastro.fichas.get(c.preparo_id) ?? fichas.get(c.preparo_id))?.nome ?? '—';
      return '—';
    };
    const origemDe = (c: ComponenteDaFicha): string | null => {
      if (c.item_id) return cadastro.itens.get(c.item_id)?.origem_id ?? null;
      if (c.preparo_id) return cadastro.fichas.get(c.preparo_id)?.origem_id ?? null;
      return null;
    };
    return mudancaDosComponentes(
      cadastro.componentes.get(meu.id) ?? SEM_COMPONENTES, componentes.get(origem.id) ?? SEM_COMPONENTES, nomeDe, origemDe,
    );
  }, [itens, fichas, componentes]);

  const trazer = useCallback(async (tipo: TipoDaBiblioteca, id: string, usarCusto: boolean) => {
    try {
      const { fotoFalhou } = await trazerM.mutateAsync({ tipo, id, usarCusto });
      toast.success(usarCusto ? 'Pronto: o custo agora é o da Regra 3.' : 'Mudança trazida.'); // TEXTO NOVO
      if (fotoFalhou) toast.warning('A foto nova não veio; dá para enviar pelo material.'); // TEXTO NOVO
    } catch (e) {
      toast.error('Não foi possível trazer a mudança', { description: (e as Error).message }); // TEXTO NOVO
    }
  }, [trazerM]);

  const manter = useCallback(async (tipo: TipoDaBiblioteca, ids: string[]) => {
    if (ids.length === 0) return;
    try {
      const marcados = await manterM.mutateAsync({ tipo, ids });
      // O banco não marcou nenhum (já em dia, ou sem permissão): não é sucesso.
      if (marcados === 0) {
        toast.error('Não deu para dispensar o aviso.'); // TEXTO NOVO
        return;
      }
      toast.success(ids.length === 1 ? 'Aviso dispensado.' : `${ids.length} avisos dispensados.`); // TEXTO NOVO
    } catch (e) {
      toast.error('Não foi possível dispensar o aviso', { description: (e as Error).message }); // TEXTO NOVO
    }
  }, [manterM]);

  const trazerTodas = useCallback(async (tipo: TipoDaBiblioteca, ids: string[]) => {
    if (ids.length === 0) return;
    try {
      const r = await todasM.mutateAsync({ tipo, ids });
      if (r.trazidos > 0) {
        toast.success(r.trazidos === 1 ? 'Mudança trazida.' : `${r.trazidos} mudanças trazidas.`); // TEXTO NOVO
      }
      if (r.fotosQueFalharam > 0) toast.warning('A foto nova não veio; dá para enviar pelo material.'); // TEXTO NOVO
      if (r.erros.length > 0) {
        toast.error(
          r.erros.length === 1 ? 'Uma mudança não veio' : `${r.erros.length} mudanças não vieram`, // TEXTO NOVO
          { description: r.erros[0] },
        );
      }
    } catch (e) {
      toast.error('Não foi possível trazer as mudanças', { description: (e as Error).message }); // TEXTO NOVO
    }
  }, [todasM]);

  return {
    /** É um buffet: mostra etiqueta, marca, aviso e "Copiar da biblioteca". */
    ativo,
    /** A biblioteca ainda chegando (só o buffet a lê): até lá, nada parece "em dia". */
    bibliotecaCarregando: ativo && biblioteca.carregando,
    /** A biblioteca não veio: os avisos não têm como saber o que mudou. */
    bibliotecaErro: ativo ? biblioteca.erro : null,
    atualizado,
    origemDoItem,
    origemDaFicha,
    origemDoAcervo,
    custoDoItemFicaDeFora,
    custoDoAcervoFicaDeFora,
    mudancaDaFicha,
    trazer,
    manter,
    trazerTodas,
    ocupado: trazerM.isPending || manterM.isPending || todasM.isPending,
  };
}

export type AvisosDaRegra3 = ReturnType<typeof useAvisosDaRegra3>;
