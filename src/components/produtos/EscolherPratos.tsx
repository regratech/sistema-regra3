// A janela de escolher os pratos do cardápio. Saiu da tela do orçamento em
// 19/10/2026 (pedido da dona: "opção de criar cardápio aqui também") para a
// janela dos cardápios prontos usar a mesma, sem uma segunda cópia que
// ficaria diferente com o tempo.
import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Texto } from '@/components/crm/Campos';
import { brl } from '@/lib/financeiro';
import { cn } from '@/lib/utils';
import { semAcento } from '@/lib/robo';
import { SERVICOS_DO_CARDAPIO, posicaoDaCategoria, servicosDaCategoria, type Receita } from '@/lib/produtos';

const porcaoComMedida = (n: number, medida: string) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${medida}`;


/**
 * A janela dos pratos (refeita em 15/10/2026, pedido da dona: "separa por
 * categorias e com expandir, buscar categoria ou buscar receita"; depois
 * "separa os pratos por serviço"). Em cima, o serviço (Almoço/Jantar,
 * Sobremesas, Coffee break), com quantos pratos tem cada um. As partes
 * do cardápio vêm fechadas, cada uma com quantos pratos tem e quantos estão
 * marcados; o clique abre. A busca acha a categoria (mostra ela inteira) ou o
 * prato (mostra só os achados), e abre o que achou. O que já está no cardápio
 * aparece marcado e não entra de novo.
 */
export default function EscolherPratos({
  aberto, onFechar, receitas, custoDeHoje, convidados, jaNoCardapio, onAdicionar,
}: {
  aberto: boolean;
  onFechar: () => void;
  receitas: Receita[];
  custoDeHoje: Map<string, number | null>;
  convidados: number;
  jaNoCardapio: Set<string>;
  onAdicionar: (ids: string[]) => void;
}) {
  const [busca, setBusca] = useState('');
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [servico, setServico] = useState<string>(SERVICOS_DO_CARDAPIO[0].id);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  useEffect(() => { if (aberto) { setBusca(''); setMarcados(new Set()); setAbertas(new Set()); } }, [aberto]);

  const grupos = useMemo(() => {
    const porParte = new Map<string, Receita[]>();
    receitas.forEach((r) => {
      const l = porParte.get(r.categoria);
      if (l) l.push(r); else porParte.set(r.categoria, [r]);
    });
    return [...porParte.entries()]
      .sort(([a], [b]) => posicaoDaCategoria(a) - posicaoDaCategoria(b) || a.localeCompare(b, 'pt-BR'))
      .map(([parte, lista]) => ({ parte, lista: lista.sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')) }));
  }, [receitas]);

  const b = semAcento(busca.trim());
  // Com busca: a categoria que casa vem inteira; nas outras, só os pratos que casam.
  const achados = grupos
    .map((g) => ({
      ...g,
      servicos: servicosDaCategoria(g.parte),
      lista: !b || semAcento(g.parte).includes(b) ? g.lista : g.lista.filter((r) => semAcento(r.nome).includes(b)),
    }))
    .filter((g) => g.lista.length > 0);
  // As abas: os serviços com prato (e "Outros" só se sobrar categoria sem serviço).
  const abas = [...SERVICOS_DO_CARDAPIO, { id: 'outros', nome: 'Outros', categorias: [] }]
    .map((s) => ({
      ...s,
      total: grupos.filter((g) => servicosDaCategoria(g.parte).includes(s.id)).reduce((n, g) => n + g.lista.length, 0),
      achados: achados.filter((g) => g.servicos.includes(s.id)).reduce((n, g) => n + g.lista.length, 0),
    }))
    .filter((s) => s.total > 0);
  const servicoAtual = abas.some((s) => s.id === servico) ? servico : abas[0]?.id ?? servico;
  const visiveis = achados.filter((g) => g.servicos.includes(servicoAtual));
  const emOutro = abas.filter((s) => s.id !== servicoAtual && s.achados > 0);

  const alternar = (id: string) => setMarcados((m) => {
    const n = new Set(m);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const abrirOuFechar = (parte: string) => setAbertas((a) => {
    const n = new Set(a);
    if (n.has(parte)) n.delete(parte); else n.add(parte);
    return n;
  });

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      {/* Altura fixa (pedido da dona, 16/10/2026): a janela não muda de tamanho ao trocar de serviço ou buscar; só a lista rola. */}
      <DialogContent className="flex h-[min(38rem,92dvh)] flex-col gap-3 p-4 sm:max-w-2xl sm:p-5 [&_.glass-input]:!rounded [&_input.glass-input]:h-8 [&_input.glass-input]:text-[13px]">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Escolher pratos</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Texto autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar categoria ou prato" className="pl-8"
            aria-label="Buscar categoria ou prato" />
        </div>
        {abas.length > 1 && (
          <div role="tablist" aria-label="Serviço" className="-mt-1 flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]">
            {abas.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={s.id === servicoAtual}
                onClick={() => setServico(s.id)}
                className={cn('-mb-px shrink-0 border-b-2 px-2.5 py-1.5 text-[13px] transition-colors',
                  s.id === servicoAtual ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                {s.nome}
                <span className="ml-1.5 text-[11.5px] tabular-nums text-muted-foreground">{b ? s.achados : s.total}</span>
              </button>
            ))}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border text-[13px]" aria-label="Pratos">
          {visiveis.length === 0 && (
            <div className="px-3 py-8 text-center text-muted-foreground">
              <p>Nenhuma categoria ou prato encontrado{abas.length > 1 ? ' neste serviço' : ''}</p>
              {emOutro.length > 0 && (
                <p className="mt-1.5">
                  Achei em{' '}
                  {emOutro.map((s, i) => (
                    <span key={s.id}>
                      {i > 0 && (i === emOutro.length - 1 ? ' e ' : ', ')}
                      <button type="button" onClick={() => setServico(s.id)} className="font-medium text-primary hover:underline">
                        {s.nome} ({s.achados})
                      </button>
                    </span>
                  ))}
                </p>
              )}
            </div>
          )}
          {visiveis.map((g) => {
            // Buscando, o que achou já vem aberto.
            const estaAberta = !!b || abertas.has(g.parte);
            const marcadosAqui = g.lista.filter((r) => marcados.has(r.id)).length;
            return (
              <section key={g.parte} className="border-b border-border last:border-b-0">
                <button type="button" aria-expanded={estaAberta} onClick={() => abrirOuFechar(g.parte)} disabled={!!b}
                  className="sticky top-0 z-[1] flex w-full items-center gap-2 bg-muted/60 px-3 py-1.5 text-left backdrop-blur transition-colors hover:bg-muted disabled:cursor-default">
                  <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', !estaAberta && '-rotate-90')} />
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">{g.parte}</span>
                  {marcadosAqui > 0 && (
                    <span className="shrink-0 rounded bg-primary/15 px-1.5 text-[11.5px] font-medium leading-[18px] text-primary tabular-nums">
                      {marcadosAqui} {marcadosAqui === 1 ? 'marcado' : 'marcados'}
                    </span>
                  )}
                  <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{g.lista.length}</span>
                </button>
                {estaAberta && (
                  <ul className="divide-y divide-border/60">
                    {g.lista.map((r) => {
                      const ja = jaNoCardapio.has(r.id);
                      const marcado = ja || marcados.has(r.id);
                      const custo = custoDeHoje.get(r.id);
                      const porConvidado = custo != null && r.porcao ? r.porcao * (r.fator_correcao || 1) * custo : null;
                      return (
                        <li key={r.id}>
                          <button type="button" disabled={ja} onClick={() => alternar(r.id)} aria-pressed={marcado}
                            className={cn('flex w-full items-center gap-2.5 py-1.5 pl-8 pr-3 text-left transition-colors', !ja && 'hover:bg-muted/40', ja && 'opacity-60')}>
                            <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border',
                              marcado ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>
                              {marcado && <Check className="h-3 w-3" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-foreground">{r.nome}</span>
                              <span className="block truncate text-[12px] text-muted-foreground">
                                {r.porcao ? `${porcaoComMedida(r.porcao, r.medida)} por convidado` : 'Sem porção'}{ja ? ' · já no cardápio' : ''}
                              </span>
                            </span>
                            <span className="shrink-0 text-right text-[12.5px] tabular-nums text-muted-foreground" title="Custo por convidado">
                              {porConvidado != null ? brl(porConvidado) : 'sem custo'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12.5px] text-muted-foreground">
            {marcados.size > 0 && convidados > 0 ? `${marcados.size} marcado${marcados.size > 1 ? 's' : ''}` : 'Custo por convidado à direita'}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
            <Button disabled={marcados.size === 0} onClick={() => { onAdicionar([...marcados]); onFechar(); }}>
              {marcados.size > 1 ? `Adicionar ${marcados.size} pratos` : 'Adicionar prato'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
