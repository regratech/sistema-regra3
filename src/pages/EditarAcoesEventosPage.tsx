// Editar ações de eventos (SÓ ADMIN) — o padrão de cada tipo de operação.
//
// Aqui a Regra 3 dita o método: para cada TIPO de evento (Social, Corporativo,
// Encomenda…), os BLOCOS (ex.: "Comercial", "Pré-produção") e as AÇÕES de cada
// bloco, com o prazo em dias antes do evento. É esse conjunto que toda operação
// nova daquele tipo recebe — mesma estrutura do checklist que o buffet executa.
//
// Mudanças valem para operações NOVAS; as já criadas não são tocadas (o
// trabalho em andamento do buffet é dele).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-is-admin';
import {
  getTipos, addTipo, updateTipo, deleteTipo,
  getTemplates, getTemplateCountsPorTipo, addTemplate, updateTemplate, deleteTemplate,
  renameBloco, deleteBloco, CORES_SUGERIDAS,
  type OperacaoTemplate, type OperacaoTipo,
} from '@/lib/operacoes-store';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import BarraFixa from '@/components/BarraFixa';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import { Button } from '@/components/ui/button';
import { FolderCog, Plus, Pencil, Trash2, Layers, EyeOff, Eye } from 'lucide-react';

export default function EditarAcoesEventosPage() {
  const { isAdmin, loading } = useIsAdmin();
  const qc = useQueryClient();

  const [tipoSel, setTipoSel] = useState('');
  const [novoTipoAberto, setNovoTipoAberto] = useState(false);
  const [renomearTipo, setRenomearTipo] = useState<OperacaoTipo | null>(null);
  const [excluirTipo, setExcluirTipo] = useState<OperacaoTipo | null>(null);
  const [novoBlocoAberto, setNovoBlocoAberto] = useState(false);
  const [renomearBlocoDe, setRenomearBlocoDe] = useState<string | null>(null);
  const [excluirBlocoNome, setExcluirBlocoNome] = useState<string | null>(null);
  const [excluirTpl, setExcluirTpl] = useState<OperacaoTemplate | null>(null);

  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], enabled: isAdmin, queryFn: () => getTipos(false) });
  const { data: counts = {} } = useQuery({ queryKey: ['operacao-tpl-counts'], enabled: isAdmin, queryFn: getTemplateCountsPorTipo });
  const tipoAtivo = tipoSel || tipos[0]?.key || '';
  const { data: templatesServidor = [] } = useQuery({
    queryKey: ['operacao-templates', tipoAtivo],
    enabled: isAdmin && !!tipoAtivo,
    queryFn: () => getTemplates(tipoAtivo),
  });

  // Cópia local para a edição na linha responder na hora.
  const [templates, setTemplates] = useState<OperacaoTemplate[]>([]);
  useEffect(() => { setTemplates(templatesServidor); }, [templatesServidor]);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const blocos = useMemo(() => {
    const mapa = new Map<string, OperacaoTemplate[]>();
    templates.forEach((t) => (mapa.get(t.bloco) ?? mapa.set(t.bloco, []).get(t.bloco)!).push(t));
    return [...mapa.entries()];
  }, [templates]);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['operacao-templates', tipoAtivo] });
    qc.invalidateQueries({ queryKey: ['operacao-tpl-counts'] });
  };
  const recarregarTipos = () => qc.invalidateQueries({ queryKey: ['operacao-tipos'] });

  const rodar = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message || 'Erro');
    }
  };

  /** Edita a linha na tela e grava (texto e número com folga). */
  const mudar = (t: OperacaoTemplate, campo: 'what_to_do' | 'days_to_delivery', valor: string | number | null) => {
    setTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, [campo]: valor } as OperacaoTemplate : x)));
    const chave = `${t.id}:${campo}`;
    if (timers.current[chave]) clearTimeout(timers.current[chave]);
    timers.current[chave] = setTimeout(async () => {
      try {
        await updateTemplate(t.id, { [campo]: valor } as Partial<OperacaoTemplate>);
        qc.invalidateQueries({ queryKey: ['operacao-tpl-counts'] });
      } catch (e) {
        toast.error((e as Error).message || 'Erro ao salvar');
        recarregar();
      }
    }, 600);
  };

  const adicionarAcao = async (bloco: string) => {
    const doBloco = templates.filter((x) => x.bloco === bloco);
    const maxOrder = Math.max(0, ...doBloco.map((x) => x.sort_order));
    const dias = doBloco.length ? doBloco[doBloco.length - 1].days_to_delivery : null;
    await rodar(async () => {
      await addTemplate({ tipo_key: tipoAtivo, bloco, what_to_do: '', days_to_delivery: dias, sort_order: maxOrder + 10 });
      recarregar();
    });
  };

  const criarBloco = async (nome: string) => {
    if (templates.some((t) => t.bloco.toLowerCase() === nome.toLowerCase())) {
      toast.error('Já existe um bloco com esse nome neste tipo');
      return;
    }
    await adicionarAcao(nome);
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/operacoes" replace />;

  const tipoObj = tipos.find((x) => x.key === tipoAtivo) ?? null;

  const campoTexto = (t: OperacaoTemplate) => (
    <input
      type="text"
      value={t.what_to_do}
      onChange={(e) => mudar(t, 'what_to_do', e.target.value)}
      placeholder="Insira a ação padrão…"
      className="w-full rounded bg-transparent px-1 text-sm font-medium text-foreground placeholder:text-muted-foreground/40 focus:bg-primary/5 focus:outline-none"
    />
  );

  const campoDias = (t: OperacaoTemplate) => (
    <input
      type="number"
      min={0}
      value={t.days_to_delivery ?? ''}
      onChange={(e) => mudar(t, 'days_to_delivery', e.target.value ? parseInt(e.target.value) : null)}
      placeholder="—"
      className="w-16 rounded-md border border-transparent bg-transparent px-1 py-1 text-center text-sm font-medium text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
    />
  );

  const cabecalhoDoBloco = (bloco: string) => (
    <div className="flex items-center justify-between border-b border-border bg-muted/50 px-5 py-3">
      <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
        <Layers className="h-4 w-4 shrink-0 text-muted-foreground/60" /> {bloco}
      </h3>
      <div className="flex items-center gap-2">
        <button onClick={() => adicionarAcao(bloco)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80">
          <Plus className="h-3.5 w-3.5" /> Adicionar ação
        </button>
        <button onClick={() => setRenomearBlocoDe(bloco)} title="Renomear bloco"
          className="p-1 text-muted-foreground/60 transition-colors hover:text-primary">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button onClick={() => setExcluirBlocoNome(bloco)} title="Excluir bloco"
          className="p-1 text-destructive/60 transition-colors hover:text-destructive">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6">
      <BarraFixa>
        <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold text-foreground md:text-3xl lg:hidden">
          <FolderCog className="h-6 w-6 text-primary" /> Editar ações de eventos
        </h1>
        {/* Tipos de evento: escolher um edita o padrão dele. */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          {tipos.map((x) => (
            <button key={x.key} type="button" onClick={() => setTipoSel(x.key)}
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-all"
              style={{
                backgroundColor: tipoAtivo === x.key ? `${x.color}33` : 'transparent',
                borderColor: tipoAtivo === x.key ? x.color : 'hsl(var(--border))',
                color: 'hsl(var(--foreground))',
                opacity: x.active ? 1 : 0.5,
              }}>
              {!x.active && <EyeOff className="h-3 w-3" />}
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: x.color }} />
              {x.label}
              <span className="opacity-70">({counts[x.key] ?? 0})</span>
            </button>
          ))}
          <button type="button" onClick={() => setNovoTipoAberto(true)}
            className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-border px-3 py-1.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary">
            <Plus className="h-3.5 w-3.5" /> Novo tipo
          </button>
        </div>
      </BarraFixa>

      {tipoObj && (
        <div className="animate-fade-in">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="max-w-2xl text-sm text-muted-foreground">
              Toda operação do tipo <strong className="text-foreground">{tipoObj.label}</strong> nasce com estes
              blocos e ações. O prazo conta em dias <strong>antes</strong> da data do evento.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Cor do tipo: pinta a borda do card na lista de Operações e as
                  etiquetas, como as categorias fazem no Calendário. */}
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" title="Cor do tipo">
                    <span className="mr-1.5 h-3.5 w-3.5 rounded-full ring-1 ring-border" style={{ backgroundColor: tipoObj.color }} />
                    Cor
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="pointer-events-auto w-56">
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">Cor do tipo “{tipoObj.label}”</p>
                  <div className="mb-3 grid grid-cols-5 gap-2">
                    {CORES_SUGERIDAS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        title={c}
                        onClick={() => rodar(async () => { await updateTipo(tipoObj.key, { color: c }); recarregarTipos(); })}
                        className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110 ${
                          tipoObj.color.toLowerCase() === c ? 'ring-2 ring-foreground' : 'ring-1 ring-border'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Outra:
                    <input
                      type="color"
                      value={tipoObj.color}
                      onChange={(e) => rodar(async () => { await updateTipo(tipoObj.key, { color: e.target.value }); recarregarTipos(); })}
                      className="h-7 w-12 cursor-pointer rounded border border-border bg-transparent"
                    />
                  </label>
                </PopoverContent>
              </Popover>
              <Button variant="outline" size="sm" onClick={() => setRenomearTipo(tipoObj)}>
                <Pencil className="mr-1.5 h-3.5 w-3.5" /> Renomear
              </Button>
              <Button variant="outline" size="sm"
                title={tipoObj.active ? 'Esconder do dropdown do usuário' : 'Voltar a mostrar para o usuário'}
                onClick={() => rodar(async () => { await updateTipo(tipoObj.key, { active: !tipoObj.active }); recarregarTipos(); },
                  tipoObj.active ? 'Tipo desativado (some do dropdown)' : 'Tipo reativado')}>
                {tipoObj.active ? <EyeOff className="mr-1.5 h-3.5 w-3.5" /> : <Eye className="mr-1.5 h-3.5 w-3.5" />}
                {tipoObj.active ? 'Desativar' : 'Ativar'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setExcluirTipo(tipoObj)}
                className="text-destructive hover:bg-destructive/10">
                <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Excluir
              </Button>
              <Button size="sm" onClick={() => setNovoBlocoAberto(true)}>
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo bloco
              </Button>
            </div>
          </div>

          {blocos.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              Este tipo ainda não tem padrão. Crie o primeiro bloco — ex.: “Comercial”, “Pré-produção”, “Dia do evento”.
            </div>
          ) : (
            <>
              {/* Desktop: uma tabela por bloco (mesmo formato do checklist) */}
              <div className="hidden md:block">
                {blocos.map(([bloco, lista]) => (
                  <div key={bloco} className="glass mb-4 overflow-hidden rounded-2xl">
                    {cabecalhoDoBloco(bloco)}
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-2.5 text-left" style={{ minWidth: 260 }}>O que fazer</th>
                          <th className="w-40 px-4 py-2.5 text-center">Dias p/ entrega</th>
                          <th className="w-16 px-4 py-2.5" />
                        </tr>
                      </thead>
                      <tbody>
                        {lista.map((t) => (
                          <tr key={t.id} className="border-b border-border/60 last:border-0">
                            <td className="px-4 py-2">{campoTexto(t)}</td>
                            <td className="px-4 py-2 text-center">{campoDias(t)}</td>
                            <td className="px-4 py-2">
                              <button onClick={() => setExcluirTpl(t)} title="Excluir ação"
                                className="p-1 text-destructive/60 transition-colors hover:text-destructive">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>

              {/* Celular: cartões empilhados */}
              <div className="space-y-4 md:hidden">
                {blocos.map(([bloco, lista]) => (
                  <div key={bloco} className="glass overflow-hidden rounded-2xl">
                    {cabecalhoDoBloco(bloco)}
                    <div className="divide-y divide-border/60">
                      {lista.map((t) => (
                        <div key={t.id} className="space-y-2 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">O que fazer</span>
                              {campoTexto(t)}
                            </div>
                            <button onClick={() => setExcluirTpl(t)} title="Excluir ação"
                              className="p-1 text-destructive/60 transition-colors hover:text-destructive">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div>
                            <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Dias p/ entrega</span>
                            {campoDias(t)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tipos */}
      <InputDialog open={novoTipoAberto} onOpenChange={setNovoTipoAberto}
        title="Novo tipo de evento" placeholder="Ex.: Formatura"
        onConfirm={(v) => rodar(async () => { const t = await addTipo(v); recarregarTipos(); setTipoSel(t.key); }, 'Tipo criado')} />
      <InputDialog open={!!renomearTipo} onOpenChange={(o) => { if (!o) setRenomearTipo(null); }}
        title="Renomear tipo" defaultValue={renomearTipo?.label ?? ''}
        onConfirm={(v) => rodar(async () => { await updateTipo(renomearTipo!.key, { label: v }); recarregarTipos(); }, 'Tipo renomeado')} />
      <ConfirmDialog open={!!excluirTipo} onOpenChange={(o) => { if (!o) setExcluirTipo(null); }}
        title="Excluir tipo de evento"
        description={`"${excluirTipo?.label ?? ''}" e todo o padrão dele serão excluídos. Se houver operações desse tipo, a exclusão é bloqueada — nesse caso, desative.`}
        confirmLabel="Excluir"
        onConfirm={() => rodar(async () => { await deleteTipo(excluirTipo!.key); setExcluirTipo(null); setTipoSel(''); recarregarTipos(); }, 'Tipo excluído')} />

      {/* Blocos e ações */}
      <InputDialog open={novoBlocoAberto} onOpenChange={setNovoBlocoAberto}
        title="Novo bloco" placeholder='Ex.: "Comercial", "Pré-produção", "Dia do evento"'
        onConfirm={criarBloco} />
      <InputDialog open={!!renomearBlocoDe} onOpenChange={(o) => { if (!o) setRenomearBlocoDe(null); }}
        title="Renomear bloco" defaultValue={renomearBlocoDe ?? ''}
        onConfirm={(v) => rodar(async () => { await renameBloco(tipoAtivo, renomearBlocoDe!, v); setRenomearBlocoDe(null); recarregar(); }, 'Bloco renomeado')} />
      <ConfirmDialog open={!!excluirBlocoNome} onOpenChange={(o) => { if (!o) setExcluirBlocoNome(null); }}
        title="Excluir bloco"
        description={`O bloco "${excluirBlocoNome ?? ''}" e todas as ações padrão dele saem deste tipo.`}
        confirmLabel="Excluir"
        onConfirm={() => rodar(async () => { await deleteBloco(tipoAtivo, excluirBlocoNome!); setExcluirBlocoNome(null); recarregar(); }, 'Bloco excluído')} />
      <ConfirmDialog open={!!excluirTpl} onOpenChange={(o) => { if (!o) setExcluirTpl(null); }}
        title="Excluir ação padrão"
        description={`"${excluirTpl?.what_to_do || 'Ação sem descrição'}" sai do padrão deste tipo.`}
        confirmLabel="Excluir"
        onConfirm={() => rodar(async () => { await deleteTemplate(excluirTpl!.id); setExcluirTpl(null); recarregar(); })} />
    </div>
  );
}
