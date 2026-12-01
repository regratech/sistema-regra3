import { AlertTriangle, ArrowUp, Repeat, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { BotaoIcone } from '@/cardapios/componentes/botao-icone';
import { CampoNumero } from '@/cardapios/componentes/campo-numero';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { LinhaDeAviso } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { textoAviso } from '@/cardapios/nucleo/calculo/avisos';
import type { ResultadoItem } from '@/cardapios/nucleo/calculo/item';
import { itemDaBase } from '@/cardapios/nucleo/comandos/apoio';
import type { ItemCardapio, Medida, SecaoCardapio } from '@/cardapios/nucleo/modelo';
import { capitalizarFrase, dividirNome } from '@/cardapios/nucleo/textos';
import {
  CampoNomeDoItem,
  CampoPreco,
  CampoQuantidade,
  CampoTotal,
  CampoUnidade,
  useCamposDoItem,
} from '../cardapio/campos-do-item';
import { useEditor } from '../cardapio/editor';
import { BuscaDeItens, BuscaDeReferencia } from './busca';

const MEDIDAS: { valor: Medida; nome: string }[] = [
  { valor: 'G', nome: 'gramas' },
  { valor: 'ML', nome: 'mililitros' },
  { valor: 'UND', nome: 'unidades' },
];

const classeDoSeletor = 'rounded-sm border border-input bg-card px-1.5 py-0.5 text-foreground';

/** Célula com o nome da coluna visível só no celular (onde o cabeçalho some). */
function Celula({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="rotulo-celula" aria-hidden>
        {rotulo}
      </span>
      {children}
    </div>
  );
}

export interface LinhaDoItemProps {
  secao: SecaoCardapio;
  item: ItemCardapio;
  /** Resultado do cálculo; ausente quando o produto ou a ideia saiu da base. */
  resultado: ResultadoItem | undefined;
  primeiro: boolean;
}

/** Um item da parte: nome e descrição · quantidade · unidade · preço unitário · total, tudo editável (seção 8). */
export function LinhaDoItem({ secao, item, resultado, primeiro }: LinhaDoItemProps) {
  const { executar } = useEditor();
  const campos = useCamposDoItem(item.id);
  const [painel, setPainel] = useState<'trocar' | 'referencia' | null>(null);

  if (!resultado) {
    const guardado = item.ajustes.nome;
    return (
      <li className="border-b border-border/70 py-2.5">
        <div className="flex items-center gap-2 text-[13px] text-warning">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="flex-1">{guardado ? `${guardado}: não está mais na base.` : 'Este item não está mais na base.'} Exclua ou troque por outro.</span>
          <BotaoIcone rotulo="Trocar item" expandido={painel === 'trocar'} onClick={() => setPainel((aberto) => (aberto === 'trocar' ? null : 'trocar'))}>
            <Repeat />
          </BotaoIcone>
          <BotaoIcone rotulo="Excluir item" onClick={campos.excluir}>
            <Trash2 />
          </BotaoIcone>
        </div>
        {painel === 'trocar' && <BuscaDeItens secao={secao} modo={{ tipo: 'trocar', itemId: item.id, nome: guardado ?? 'item' }} aoFechar={() => setPainel(null)} />}
      </li>
    );
  }

  const { nome } = resultado;
  // Item do Guia ou da equipe: o nome vem de fora da base; o custo, de um produto parecido ou da ficha.
  const deFora = !itemDaBase(item);
  const origem = item.itemProprio ? 'Seu item' : 'Guia';
  const alternar = (qual: 'trocar' | 'referencia') => setPainel((aberto) => (aberto === qual ? null : qual));

  return (
    <li className="border-b border-border/70 py-2.5 last:border-b-0">
      <div className="grade-itens">
        <div className="coluna-larga min-w-0">
          <div className="flex items-center gap-1.5">
            <CampoNomeDoItem item={item} resultado={resultado} />
            {deFora && (
              <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                {resultado.fichaDigitada ? `${origem} · ficha` : origem}
              </span>
            )}
          </div>
          <CampoTexto
            className="py-0.5 text-[13px] text-muted-foreground"
            rotulo={`Descrição de ${nome}`}
            vazio="Adicionar descrição"
            valor={resultado.descricao}
            {...campos.texto('descricao')}
          />
        </div>
        <Celula rotulo="Quantidade">
          <CampoQuantidade item={item} resultado={resultado} />
        </Celula>
        <Celula rotulo="Unidade">
          <CampoUnidade item={item} resultado={resultado} />
        </Celula>
        <Celula rotulo="Preço unitário">
          <CampoPreco item={item} resultado={resultado} />
        </Celula>
        <Celula rotulo="Total">
          <CampoTotal item={item} resultado={resultado} />
        </Celula>
        <div className="coluna-larga flex justify-end">
          <BotaoIcone rotulo={`Subir ${nome}`} oculto={primeiro} onClick={() => executar({ tipo: 'moverItem', itemId: item.id, direcao: 'cima' })}>
            <ArrowUp />
          </BotaoIcone>
          <BotaoIcone rotulo={`Trocar ${nome}`} expandido={painel === 'trocar'} onClick={() => alternar('trocar')}>
            <Repeat />
          </BotaoIcone>
          <BotaoIcone rotulo={`Excluir ${nome}`} onClick={campos.excluir}>
            <Trash2 />
          </BotaoIcone>
        </div>
      </div>

      {deFora && <DetalhesDoGuia item={item} resultado={resultado} aoPedirReferencia={() => alternar('referencia')} />}
      {resultado.avisos.map((aviso) => (
        <LinhaDeAviso key={aviso.tipo}>{textoAviso(aviso)}</LinhaDeAviso>
      ))}
      {painel === 'trocar' && <BuscaDeItens secao={secao} modo={{ tipo: 'trocar', itemId: item.id, nome }} aoFechar={() => setPainel(null)} />}
      {painel === 'referencia' && (
        <BuscaDeReferencia secao={secao} itemId={item.id} nome={nome} produtoAtual={item.produtoId} aoFechar={() => setPainel(null)} />
      )}
    </li>
  );
}

/**
 * Item do Guia (seção 5.7) ou da equipe (Banco de itens): produto de referência (custo) ou ficha própria (peso e preço
 * digitados), e a escolha do subgrupo quando o Guia não indica (ex.: Canapés).
 */
function DetalhesDoGuia(props: { item: ItemCardapio; resultado: ResultadoItem; aoPedirReferencia: () => void }) {
  const { item, resultado } = props;
  const { indice, executar } = useEditor();
  const campos = useCamposDoItem(item.id);
  const ideia = item.ideiaId === undefined ? undefined : indice.ideias.get(item.ideiaId);
  const produto = item.produtoId === null ? undefined : indice.produtos.get(item.produtoId);
  const bloco = indice.blocos.get(resultado.blocoId);
  const categoria = item.itemProprio && indice.blocos.get(item.itemProprio.blocoId)?.nome;
  const temRegraPorSubgrupo = bloco?.subgrupos.some((s) => s.escolher !== null || s.alvoGramasPorPessoa !== null) ?? false;
  const escolherSubgrupo = bloco && temRegraPorSubgrupo && (item.subgrupoId !== undefined || resultado.subgrupoId === null);

  return (
    <div className="mb-1 ml-2 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md bg-muted/70 px-3.5 py-2 text-[13px] text-muted-foreground">
      {resultado.fichaDigitada ? (
        <>
          <span className="font-medium text-foreground">Ficha própria</span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden>Medida</span>
            <select
              aria-label={`Medida de ${resultado.nome}`}
              className={classeDoSeletor}
              value={resultado.medida}
              onChange={(evento) => executar({ tipo: 'ajustarItem', itemId: item.id, campo: 'medida', valor: evento.target.value as Medida })}
            >
              {MEDIDAS.map((medida) => (
                <option key={medida.valor} value={medida.valor}>
                  {medida.nome}
                </option>
              ))}
            </select>
          </span>
          <span className="flex items-center gap-1.5">
            {resultado.medida === 'UND' ? 'Peso de cada unidade' : 'Porção'}
            <CampoNumero
              className="w-[110px]"
              rotulo={`Peso da porção de ${resultado.nome}`}
              valor={item.ajustes.pesoUnitario ?? item.itemProprio?.pesoUnitario ?? null}
              vazio="Informe"
              sufixo={resultado.medida === 'ML' ? 'mL' : 'g'}
              aoRestaurar={campos.restaurar('pesoUnitario')}
              {...campos.numero('pesoUnitario')}
            />
          </span>
          <Button variant="link" size="sm" className="h-auto p-0" onClick={props.aoPedirReferencia}>
            Usar o custo de um produto parecido
          </Button>
        </>
      ) : (
        <>
          <span>
            Custo de: <span className="font-medium text-foreground">{produto ? dividirNome(produto.nome).nome : 'produto fora da base'}</span>
          </span>
          <Button variant="link" size="sm" className="h-auto p-0" onClick={props.aoPedirReferencia}>
            Trocar produto
          </Button>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => executar({ tipo: 'definirReferencia', itemId: item.id, produtoId: null })}
          >
            Usar ficha própria
          </Button>
        </>
      )}
      {escolherSubgrupo && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden>Conta em</span>
          <select
            aria-label={`Subgrupo de ${resultado.nome}`}
            className={classeDoSeletor}
            value={item.subgrupoId ?? ''}
            onChange={(evento) => executar({ tipo: 'definirSubgrupo', itemId: item.id, subgrupoId: evento.target.value || null })}
          >
            <option value="">escolha o subgrupo</option>
            {bloco.subgrupos.map((subgrupo) => (
              <option key={subgrupo.id} value={subgrupo.id}>
                {subgrupo.nome}
              </option>
            ))}
          </select>
        </span>
      )}
      {ideia && (
        <span className="basis-full text-xs text-fraca">
          Guia MIL Ideias: {ideia.categoria} ({capitalizarFrase(ideia.secao)}){ideia.nota ? ` · ${ideia.nota}` : ''}
        </span>
      )}
      {item.itemProprio && (
        <span className="basis-full text-xs text-fraca">
          Banco de itens{categoria ? `: ${categoria}` : ''}
        </span>
      )}
    </div>
  );
}
