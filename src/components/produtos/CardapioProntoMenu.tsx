// O "Cardápio pronto" no título do bloco Cardápio do orçamento. Pedido da
// dona, 19/10/2026: "alguns buffets já deixam alguns cardápios padrões; coloca
// a possibilidade dele gravar esse cardápio como padrão e colocar o nome que
// ele quiser, tipo cardápio premium, pro" e, olhando a tela, "coloca aqui um
// dropdown pra selecionar um deles ou criar um novo". Um dropdown só: em cima
// as ações (salvar como novo, atualizar o que está em uso), depois os
// cardápios do buffet e, no fim, o Gerenciar (renomear e excluir).
//
// Escolher um cardápio só avisa a tela (onEscolher): é ela que sabe o custo de
// hoje de cada receita e pergunta se troca ou junta os pratos.
//
// Pedido da dona, 19/10/2026 ("escolher o modelo de layout que ele vai usar ou
// se vai usar o resumido"): o Salvar como novo já vem com o layout que a
// proposta deste orçamento usa agora, e dá para trocar ali mesmo.
import { useState, type ComponentType } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BookOpen, BookmarkPlus, Check, ChevronDown, RefreshCw, Settings2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Campo, Texto } from '@/components/crm/Campos';
import { TituloComDica } from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import CardapiosProntosDialog from '@/components/produtos/CardapiosProntosDialog';
import Selecao from '@/components/Selecao';
import { OPCOES_DE_LAYOUT } from '@/components/produtos/layout-do-cardapio';
import { filtroCmdk } from '@/lib/texto';
import { cn } from '@/lib/utils';
import type { ItemDoOrcamento } from '@/lib/precificacao';
import { listarCardapiosProntos, salvarCardapioPronto, type CardapioPronto } from '@/lib/precificacao-store';
import {
  chaveDoCardapio, chaveDosCardapios, contarPratos, layoutDoCardapio, pratosDoOrcamento, rotuloDoCardapio,
  type LayoutDoCardapio,
} from '@/lib/cardapio-pronto';

const TRAVA = 'Preencha os campos com borda vermelha';
const SEM_PRATOS = 'Escolha os pratos primeiro';
const NOME_REPETIDO = 'Já existe um cardápio pronto com esse nome.';
/** O limite da tabela (prec_cardapio_pronto_itens). */
const MAXIMO_DE_PRATOS = 400;

export interface CardapioEmUso { id: string; nome: string }

export default function CardapioProntoMenu({
  empresaId, itens, emUso, onEscolher, onEmUso, layoutDaProposta = null,
}: {
  empresaId: string;
  /** Os pratos do orçamento agora (o que se salva). */
  itens: ItemDoOrcamento[];
  /** O cardápio usado ou salvo por último nesta tela. */
  emUso: CardapioEmUso | null;
  onEscolher: (c: CardapioPronto) => void;
  onEmUso: (c: CardapioEmUso | null) => void;
  /** O layout que a proposta do orçamento usa agora (o Salvar como novo começa com ele). */
  layoutDaProposta?: LayoutDoCardapio | null;
}) {
  const qc = useQueryClient();
  const lista = useQuery({
    queryKey: chaveDosCardapios(empresaId),
    queryFn: () => listarCardapiosProntos(empresaId),
  });
  const cardapios = lista.data ?? [];
  // Renomeado na janela de gerenciar, vale o nome novo; excluído, sai de uso.
  const atual = emUso ? cardapios.find((c) => c.id === emUso.id) ?? (lista.isFetched ? null : emUso) : null;

  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState<string | null>(null);
  const [layoutNovo, setLayoutNovo] = useState<LayoutDoCardapio | null>(null);
  const [gravando, setGravando] = useState(false);
  const [atualizar, setAtualizar] = useState<CardapioEmUso | null>(null);
  const [gerenciar, setGerenciar] = useState(false);

  const semPratos = itens.length === 0;
  const repetido = novo != null && cardapios.some((c) => chaveDoCardapio(c.nome) === chaveDoCardapio(novo));
  const faltaNome = novo != null && (!novo.trim() || repetido);

  const abrirOuFechar = (v: boolean) => { setAberto(v); if (!v) setBusca(''); };

  /** O layout só vai no cardápio novo; atualizar troca só os pratos. */
  async function gravar(id: string | null, nome: string, layout?: LayoutDoCardapio | null) {
    if (gravando) return;
    if (itens.length > MAXIMO_DE_PRATOS) { toast.error(`Um cardápio pronto vai até ${MAXIMO_DE_PRATOS} pratos.`); return; }
    setGravando(true);
    try {
      const salvo = await salvarCardapioPronto(empresaId, {
        id, nome, itens: pratosDoOrcamento(itens), ...(layout !== undefined ? { layout } : {}),
      });
      await qc.invalidateQueries({ queryKey: chaveDosCardapios(empresaId) });
      onEmUso({ id: salvo.id || id || '', nome: salvo.nome || nome.trim() });
      toast.success(`${rotuloDoCardapio(salvo.nome || nome)} salvo. Os próximos orçamentos já podem usar.`);
      setNovo(null);
    } catch (e) {
      toast.error('Não foi possível salvar o cardápio', { description: (e as Error).message });
    } finally {
      setGravando(false);
    }
  }

  // As ações: em cima da lista, como no "Novo cliente"; buscando, vão para o
  // fim, para o Enter escolher o cardápio achado e não "salvar".
  const acoes: { rotulo: string; icone: ComponentType<{ className?: string }>; onSelecionar: () => void; travada?: string }[] = [
    { rotulo: 'Salvar este cardápio como novo', icone: BookmarkPlus, onSelecionar: () => { setNovo(''); setLayoutNovo(layoutDaProposta); }, travada: semPratos ? SEM_PRATOS : undefined },
    ...(atual ? [{
      rotulo: `Atualizar o cardápio ${atual.nome} com estes pratos`, icone: RefreshCw,
      onSelecionar: () => setAtualizar(atual), travada: semPratos ? SEM_PRATOS : undefined,
    }] : []),
  ];
  const grupoDeAcoes = (noFim: boolean) => (
    <CommandGroup forceMount className={noFim ? 'border-t border-border/70' : 'border-b border-border/70'}>
      {acoes.map((a) => (
        // O title fica fora do item: o item travado não recebe o mouse.
        <div key={a.rotulo} title={a.travada}>
          <CommandItem
            forceMount
            value={`__acao__ ${a.rotulo}`}
            disabled={!!a.travada}
            onSelect={() => { abrirOuFechar(false); a.onSelecionar(); }}
            className="cursor-pointer gap-2 text-[13px] font-medium text-primary aria-selected:bg-primary/10"
          >
            <a.icone className="h-4 w-4 shrink-0" />
            <span className="truncate">{a.rotulo}</span>
          </CommandItem>
        </div>
      ))}
    </CommandGroup>
  );

  return (
    <>
      <Popover open={aberto} onOpenChange={abrirOuFechar}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={aberto}
            aria-label={atual ? `Cardápio pronto: ${atual.nome}` : 'Cardápio pronto'}
            title="Usar um cardápio pronto do buffet ou salvar estes pratos como um"
            className={cn(
              'glass-input flex h-7 max-w-[13rem] items-center gap-1.5 rounded px-2 text-left text-[12.5px] normal-case tracking-normal transition-colors',
              'hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30',
              atual ? 'font-medium text-foreground' : 'text-muted-foreground',
            )}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate">{atual?.nome ?? 'Cardápio pronto'}</span>
            <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform', aberto && 'rotate-180')} />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="pointer-events-auto w-[min(22rem,calc(100vw-2rem))] p-0">
          <Command filter={filtroCmdk}>
            <CommandInput placeholder="Buscar cardápio" value={busca} onValueChange={setBusca} className="h-9 text-[13px]" />
            <CommandList className="max-h-[320px]">
              {!busca.trim() && grupoDeAcoes(false)}
              {cardapios.length > 0 && (
                <CommandEmpty className="px-3 py-4 text-center text-[12.5px] text-muted-foreground">Nenhum cardápio encontrado</CommandEmpty>
              )}
              {lista.isFetched && cardapios.length === 0 && (
                <p className="px-3 py-3 text-[12.5px] text-muted-foreground">Nenhum cardápio salvo ainda</p>
              )}
              {cardapios.length > 0 && (
                <CommandGroup heading="Cardápios do buffet">
                  {cardapios.map((c) => (
                    <CommandItem
                      key={c.id}
                      value={`${c.nome} ${c.id}`}
                      onSelect={() => { abrirOuFechar(false); onEscolher(c); }}
                      className="cursor-pointer gap-2 py-1.5 text-[13px]"
                    >
                      <Check className={cn('h-4 w-4 shrink-0 text-primary', atual?.id === c.id ? 'opacity-100' : 'opacity-0')} />
                      <span className="min-w-0 flex-1 truncate text-foreground">{c.nome}</span>
                      <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{contarPratos(c.itens.length)}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {busca.trim() && grupoDeAcoes(true)}
              {/* Sempre à vista (19/10/2026): também é por ali que se cria o primeiro cardápio. */}
              {(
                <CommandGroup forceMount className="border-t border-border/70">
                  <CommandItem
                    forceMount
                    value="__acao__ Gerenciar cardápios"
                    onSelect={() => { abrirOuFechar(false); setGerenciar(true); }}
                    className="cursor-pointer gap-2 text-[13px] text-muted-foreground"
                  >
                    <Settings2 className="h-4 w-4 shrink-0" />
                    Gerenciar cardápios
                  </CommandItem>
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {/* Salvar como novo: só o nome (obrigatório, borda vermelha desde a abertura). */}
      <Dialog open={novo != null} onOpenChange={(v) => !v && setNovo(null)}>
        <DialogContent className="gap-3 sm:max-w-md [&_.glass-input]:!rounded [&_input.glass-input]:h-8 [&_input.glass-input]:py-1 [&_input.glass-input]:text-[13px]">
          <DialogHeader>
            <TituloComDica dica="Os pratos deste orçamento, com a porção de cada um, viram um cardápio do buffet. O custo não fica guardado: quem usar o cardápio recalcula pelo preço de hoje.">
              Salvar como cardápio pronto
            </TituloComDica>
          </DialogHeader>
          <form
            className="space-y-1 text-[13px]"
            onSubmit={(e) => { e.preventDefault(); if (novo != null && !faltaNome) void gravar(null, novo, layoutNovo); }}
          >
            <Campo label="Nome *" falta={faltaNome}>
              <Texto
                autoFocus
                value={novo ?? ''}
                onChange={(e) => setNovo(e.target.value)}
                placeholder="Ex.: Cardápio premium"
                maxLength={80}
                aria-label="Nome do cardápio"
              />
            </Campo>
            {repetido && <p className="text-[12px] text-destructive">{NOME_REPETIDO}</p>}
            <Campo label="Layout da proposta" className="pt-2" dica="Com que documento a proposta sai quando o orçamento usar este cardápio. Já vem com o que a proposta deste orçamento usa agora. Sem preferência, vale o que a proposta já tiver.">
              <Selecao
                value={layoutNovo ?? ''}
                onChange={(v) => setLayoutNovo(layoutDoCardapio(v))}
                options={OPCOES_DE_LAYOUT}
                vazio="Sem preferência"
                busca={false}
                title="Layout da proposta"
                className="h-8 py-1 text-[13px]"
              />
            </Campo>
            <p className="pt-1 text-[12px] text-muted-foreground">{contarPratos(itens.length)} deste orçamento</p>
            <DialogFooter className="flex-row justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setNovo(null)}>Cancelar</Button>
              <span title={faltaNome ? (repetido ? NOME_REPETIDO : TRAVA) : undefined}>
                <Button type="submit" disabled={faltaNome || gravando}>{gravando ? 'Salvando…' : 'Salvar'}</Button>
              </span>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!atualizar}
        onOpenChange={(v) => !v && setAtualizar(null)}
        title={`Trocar os pratos do cardápio "${atualizar?.nome ?? ''}" pelos deste orçamento?`}
        description={`${itens.length === 1 ? 'O cardápio fica com o prato' : `O cardápio fica com os ${itens.length} pratos`} deste orçamento.\n\nOs orçamentos que já usaram este cardápio não mudam.`}
        confirmLabel="Trocar os pratos"
        onConfirm={() => { const alvo = atualizar; setAtualizar(null); if (alvo) void gravar(alvo.id, alvo.nome); }}
      />

      {gerenciar && <CardapiosProntosDialog aberto onFechar={() => setGerenciar(false)} empresaId={empresaId} />}
    </>
  );
}
