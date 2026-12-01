import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { BotaoIcone } from '@/cardapios/componentes/botao-icone';
import { CampoNumero } from '@/cardapios/componentes/campo-numero';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { LinhaDeAviso } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { textoAviso } from '@/cardapios/nucleo/calculo/avisos';
import type { Escolha, ResultadoSecao } from '@/cardapios/nucleo/calculo/secao';
import type { SecaoCardapio } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { plural } from '@/cardapios/lib/formato';
import { cn } from '@/lib/utils';
import { useEditor } from '../cardapio/editor';
import { BuscaDeItens } from './busca';
import { LinhaDoItem } from './linha-do-item';

/** "escolha N": em verde quando a quantidade bate; antes disso, neutra (não é um erro). */
function RegraDeEscolha({ escolha }: { escolha: Escolha }) {
  const completa = escolha.escolhidos === escolha.esperado;
  const texto = escolha.nome ? `${escolha.nome}: escolha ${escolha.esperado}` : `escolha ${escolha.esperado}`;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
        completa ? 'bg-success-suave text-success' : 'bg-muted text-muted-foreground',
      )}
    >
      {completa && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
      {texto}
      <span className="sr-only">{completa ? ' (completo)' : ` (${escolha.escolhidos} escolhidos)`}</span>
    </span>
  );
}

export interface ParteDaEstruturaProps {
  secao: SecaoCardapio;
  resultado: ResultadoSecao;
  primeira: boolean;
  ultima: boolean;
  /** Em que página a parte fica (`nova` = ela começa uma página); sem isso, a parte não escolhe (a primeira do cardápio e as adicionais). */
  pagina?: { nova: boolean };
  /**
   * 'itens' (passo 4): a parte com os itens dela, sem a organização das páginas; 'paginas' (passo 5): só a
   * organização (a ordem e em que página a parte fica), com os itens em resumo. Sem o modo, tudo.
   */
  modo?: 'itens' | 'paginas';
}

/** Uma parte do cardápio no passo 3: título, regras, itens, avisos e "Adicionar item". */
export function ParteDaEstrutura({ secao, resultado, primeira, ultima, pagina, modo }: ParteDaEstruturaProps) {
  const comItens = modo !== 'paginas';
  const comOrganizacao = modo !== 'itens';
  const { resultado: geral, executar, ligar } = useEditor();
  const [buscando, setBuscando] = useState(false);
  const extra = secao.origem.tipo === 'bloco';
  const adicional = geral.adicionais.find((a) => a.secaoId === secao.id);
  const resultados = new Map(resultado.itens.map((item) => [item.id, item]));
  // Quantidade fixa (design de 28/09/2026): com a quantidade da parte inteira cumprida, ela não recebe mais itens. As
  // regras de uma categoria ou de um subgrupo da parte (1 molho, 1 suco) não fecham a parte para os outros itens.
  const daParte = resultado.escolhas.length === 1 && resultado.escolhas[0].nome === '' ? resultado.escolhas[0] : null;
  const cheia = daParte !== null && daParte.escolhidos >= daParte.esperado;

  return (
    <section aria-label={secao.titulo} className="cartao mb-4 px-4 pb-3 pt-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="min-w-[200px] max-w-[340px] flex-1">
          <CampoTexto
            className="px-1 font-titulo text-lg font-semibold"
            rotulo="Nome da parte"
            valor={secao.titulo}
            {...ligar(`${secao.id}:titulo`, (titulo: string) => ({ tipo: 'renomearSecao', secaoId: secao.id, titulo }))}
          />
        </div>
        {resultado.escolhas.map((escolha) => (
          <RegraDeEscolha key={escolha.nome || 'parte'} escolha={escolha} />
        ))}
        <span className="text-[13px] text-fraca">{plural(secao.itens.length, 'item escolhido', 'itens escolhidos')}</span>
        {comItens ? (
          <span className="numeros ml-auto font-titulo text-lg font-semibold" title="Custo da parte">
            {formatarDinheiro(resultado.custo)}
          </span>
        ) : (
          <span className="ml-auto" />
        )}
        <div className="flex items-center">
          {comOrganizacao && (
            <>
              <BotaoIcone rotulo={`Mover ${secao.titulo} para cima`} desabilitado={primeira} onClick={() => executar({ tipo: 'moverSecao', secaoId: secao.id, direcao: 'cima' })}>
                <ArrowUp />
              </BotaoIcone>
              <BotaoIcone rotulo={`Mover ${secao.titulo} para baixo`} desabilitado={ultima} onClick={() => executar({ tipo: 'moverSecao', secaoId: secao.id, direcao: 'baixo' })}>
                <ArrowDown />
              </BotaoIcone>
            </>
          )}
          {extra && comItens && (
            <BotaoIcone rotulo={`Excluir a parte ${secao.titulo}`} onClick={() => executar({ tipo: 'removerSecao', secaoId: secao.id })}>
              <Trash2 />
            </BotaoIcone>
          )}
        </div>
      </div>

      {pagina && comOrganizacao && (
        <div role="radiogroup" aria-label={`Página de ${secao.titulo}`} className="flex flex-wrap items-center gap-1.5 px-1 pt-1 text-[13px]">
          <span className="mr-1 text-muted-foreground" aria-hidden>
            Fica
          </span>
          {(
            [
              [false, 'Na mesma página'],
              [true, 'Na página seguinte'],
            ] as const
          ).map(([nova, nome]) => (
            <button
              key={nome}
              type="button"
              role="radio"
              aria-checked={pagina.nova === nova}
              onClick={() => pagina.nova !== nova && executar({ tipo: 'definirPaginaDaParte', secaoId: secao.id, novaPagina: nova })}
              className={cn(
                'rounded-full border px-3 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                pagina.nova === nova ? 'border-primary bg-accent font-semibold text-primary-forte' : 'border-border/80 text-muted-foreground hover:border-input hover:bg-muted',
              )}
            >
              {nome}
            </button>
          ))}
        </div>
      )}

      {extra && comItens && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 pt-1 text-[13px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden>Quantos itens</span>
            <CampoNumero
              inteiro
              className="w-[92px]"
              rotulo={`Quantos itens em ${secao.titulo}`}
              valor={secao.escolher ?? null}
              vazio="Sem número"
              manual={secao.escolher !== undefined}
              aoRestaurar={() => executar({ tipo: 'definirQuantidadeDaParte', secaoId: secao.id, quantidade: null })}
              rotuloRestaurar={`Quantos itens em ${secao.titulo}: tirar o número`}
              {...ligar(`${secao.id}:escolher`, (quantidade: number) => ({ tipo: 'definirQuantidadeDaParte', secaoId: secao.id, quantidade }))}
            />
          </span>
          {/* "Marcar como adicional" saiu do passo 4 (pedido de 02/10/2026); a parte marcada antes ainda mostra a caixa, para desmarcar */}
          {secao.adicional && (
            <>
              <label className="flex items-center gap-2">
                <Checkbox checked onCheckedChange={(marcado) => marcado !== true && executar({ tipo: 'marcarAdicional', secaoId: secao.id, adicional: false })} />
                Adicional
              </label>
              {adicional && (
                <span className="numeros font-medium text-primary-forte">
                  Adicional: {formatarDinheiro(adicional.porConvidado)} por pessoa (fora do preço principal)
                </span>
              )}
            </>
          )}
        </div>
      )}

      {!comItens && (
        <p className="px-1 pt-1 text-[13px] text-fraca">{secao.itens.length === 0 ? 'Sem itens ainda (passo 4).' : secao.itens.map((item) => resultados.get(item.id)?.nome ?? '').filter(Boolean).join(' · ')}</p>
      )}
      {comItens && secao.itens.length > 0 && (
        <div className="grade-itens cabecalho-itens sobretitulo mt-3 border-b border-border/70 pb-1.5" aria-hidden>
          <span className="pl-2">Item</span>
          <span className="pr-2 text-right">Quantidade</span>
          <span className="pl-2">Unidade</span>
          <span className="pr-2 text-right">Preço unitário</span>
          <span className="pr-2 text-right">Total</span>
          <span />
        </div>
      )}
      {comItens && (
        <>
      <ul aria-label={`Itens de ${secao.titulo}`}>
        {secao.itens.map((item, posicao) => (
          <LinhaDoItem key={item.id} secao={secao} item={item} resultado={resultados.get(item.id)} primeiro={posicao === 0} />
        ))}
      </ul>

      {/* O item que saiu da base já avisa na linha dele, com trocar e excluir. */}
      {resultado.avisos
        .filter((aviso) => aviso.tipo !== 'produtoInexistente' && aviso.tipo !== 'ideiaInexistente')
        .map((aviso, posicao) => (
          <LinhaDeAviso key={posicao}>{textoAviso(aviso)}</LinhaDeAviso>
        ))}

      {cheia ? (
        <p className="pt-2 text-[13px] text-fraca">
          {daParte.escolhidos > daParte.esperado
            ? `Esta parte tem ${plural(daParte.escolhidos, 'item', 'itens')}, e o formato pede ${daParte.esperado}. Exclua um item para acertar.`
            : `Esta parte já tem ${plural(daParte.esperado, 'item', 'itens')}, como o formato pede. Para mudar, troque um item ou exclua um.`}
        </p>
      ) : buscando ? (
        <BuscaDeItens secao={secao} modo={{ tipo: 'adicionar' }} aoFechar={() => setBuscando(false)} />
      ) : (
        <div className="pt-2">
          <Button variant="ghost" size="sm" className="text-primary-forte hover:bg-accent hover:text-primary-forte" onClick={() => setBuscando(true)}>
            <Plus /> Adicionar item
          </Button>
        </div>
      )}
        </>
      )}
    </section>
  );
}
