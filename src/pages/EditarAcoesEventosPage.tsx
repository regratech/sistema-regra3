// Editar ações de eventos (SÓ ADMIN) — o padrão de cada tipo de operação.
//
// Aqui a Regra 3 dita o método: para cada TIPO de evento (Social, Corporativo,
// Encomenda…), os blocos e as ações que toda operação daquele tipo recebe ao
// ser criada. Mudanças valem para operações NOVAS; as já criadas não são
// tocadas (o trabalho em andamento do buffet é dele).
import { useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-is-admin';
import {
  getTipos, addTipo, updateTipo, deleteTipo,
  getTemplates, getTemplateCountsPorTipo, addTemplate, updateTemplate, deleteTemplate,
  renameBloco, deleteBloco, type OperacaoTemplate, type OperacaoTipo,
} from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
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

  // Nova/editar ação padrão
  const [acaoDialog, setAcaoDialog] = useState<{ bloco: string; tpl: OperacaoTemplate | null } | null>(null);
  const [acaoTexto, setAcaoTexto] = useState('');
  const [acaoDias, setAcaoDias] = useState('');
  const [excluirTpl, setExcluirTpl] = useState<OperacaoTemplate | null>(null);

  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], enabled: isAdmin, queryFn: () => getTipos(false) });
  const { data: counts = {} } = useQuery({ queryKey: ['operacao-tpl-counts'], enabled: isAdmin, queryFn: getTemplateCountsPorTipo });
  const tipoAtivo = tipoSel || tipos[0]?.key || '';
  const { data: templates = [] } = useQuery({
    queryKey: ['operacao-templates', tipoAtivo],
    enabled: isAdmin && !!tipoAtivo,
    queryFn: () => getTemplates(tipoAtivo),
  });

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

  const rodar = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message || 'Erro');
    }
  };

  const salvarAcao = async () => {
    if (!acaoDialog) return;
    if (!acaoTexto.trim()) { toast.error('Descreva a ação'); return; }
    const dias = acaoDias.trim() ? Number(acaoDias) : null;
    await rodar(async () => {
      if (acaoDialog.tpl) {
        await updateTemplate(acaoDialog.tpl.id, { what_to_do: acaoTexto.trim(), days_to_delivery: dias });
      } else {
        const doBloco = templates.filter((t) => t.bloco === acaoDialog.bloco);
        const maxOrder = Math.max(0, ...doBloco.map((t) => t.sort_order));
        await addTemplate({
          tipo_key: tipoAtivo, bloco: acaoDialog.bloco,
          what_to_do: acaoTexto.trim(), days_to_delivery: dias, sort_order: maxOrder + 10,
        });
      }
      setAcaoDialog(null);
      recarregar();
    }, acaoDialog.tpl ? 'Ação atualizada' : 'Ação adicionada');
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/operacoes" replace />;

  return (
    <div className="max-w-5xl px-4 pb-4 md:px-8 md:pb-6">
      <BarraFixa>
        <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold text-foreground md:text-3xl lg:hidden">
          <FolderCog className="h-6 w-6 text-primary" /> Editar ações de eventos
        </h1>
        {/* Tipos: escolher um edita o padrão dele; o lápis renomeia, o olho
            esconde do dropdown do usuário. */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          {tipos.map((x) => (
            <button key={x.key} type="button" onClick={() => setTipoSel(x.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                tipoAtivo === x.key
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              } ${!x.active ? 'opacity-50' : ''}`}>
              {!x.active && <EyeOff className="h-3 w-3" />}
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

      {tipoAtivo && (
        <div className="animate-fade-in">
          {/* Cabeçalho do tipo selecionado */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Toda operação do tipo <strong className="text-foreground">{tipos.find((x) => x.key === tipoAtivo)?.label}</strong> nasce
              com os blocos e ações abaixo. Prazos contam em dias ANTES da data do evento.
            </p>
            <div className="flex items-center gap-1.5">
              {(() => {
                const t = tipos.find((x) => x.key === tipoAtivo);
                if (!t) return null;
                return (
                  <>
                    <Button variant="outline" size="sm" onClick={() => setRenomearTipo(t)}>
                      <Pencil className="mr-1.5 h-3.5 w-3.5" /> Renomear
                    </Button>
                    <Button variant="outline" size="sm"
                      title={t.active ? 'Esconder do dropdown do usuário' : 'Voltar a mostrar para o usuário'}
                      onClick={() => rodar(async () => { await updateTipo(t.key, { active: !t.active }); recarregarTipos(); },
                        t.active ? 'Tipo desativado (some do dropdown)' : 'Tipo reativado')}>
                      {t.active ? <EyeOff className="mr-1.5 h-3.5 w-3.5" /> : <Eye className="mr-1.5 h-3.5 w-3.5" />}
                      {t.active ? 'Desativar' : 'Ativar'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setExcluirTipo(t)}
                      className="text-destructive hover:bg-destructive/10">
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Excluir
                    </Button>
                  </>
                );
              })()}
            </div>
          </div>

          {blocos.length === 0 ? (
            <div className="mb-4 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              Este tipo ainda não tem padrão. Crie o primeiro bloco (ex.: "Pré-produção", "Compras", "Dia do evento").
            </div>
          ) : (
            blocos.map(([bloco, lista]) => (
              <section key={bloco} className="mb-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">
                    <Layers className="h-3.5 w-3.5" /> {bloco}
                  </h3>
                  <div className="flex items-center">
                    <button type="button" title="Renomear bloco" onClick={() => setRenomearBlocoDe(bloco)}
                      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" title="Excluir bloco e suas ações" onClick={() => setExcluirBlocoNome(bloco)}
                      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-border">
                  {lista.map((t, i) => (
                    <div key={t.id} className={`flex items-center gap-2 px-3 py-2.5 ${i > 0 ? 'border-t border-border/60' : ''}`}>
                      <p className="min-w-0 flex-1 text-[13.5px] text-foreground">{t.what_to_do}</p>
                      <span className="shrink-0 text-[12px] text-muted-foreground">
                        {t.days_to_delivery != null ? `${t.days_to_delivery}d antes` : 'sem prazo'}
                      </span>
                      <button type="button" title="Editar ação"
                        onClick={() => { setAcaoDialog({ bloco, tpl: t }); setAcaoTexto(t.what_to_do); setAcaoDias(t.days_to_delivery != null ? String(t.days_to_delivery) : ''); }}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" title="Excluir ação" onClick={() => setExcluirTpl(t)}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button type="button"
                    onClick={() => { setAcaoDialog({ bloco, tpl: null }); setAcaoTexto(''); setAcaoDias(''); }}
                    className="flex w-full items-center gap-1.5 border-t border-border/60 px-3 py-2 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-primary/5 hover:text-primary">
                    <Plus className="h-3.5 w-3.5" /> Adicionar ação em {bloco}
                  </button>
                </div>
              </section>
            ))
          )}

          <Button variant="outline" onClick={() => setNovoBlocoAberto(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Novo bloco
          </Button>
        </div>
      )}

      {/* Diálogos de tipo e bloco */}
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

      <InputDialog open={novoBlocoAberto} onOpenChange={setNovoBlocoAberto}
        title="Novo bloco" placeholder='Ex.: "Pré-produção", "Dia do evento"'
        onConfirm={(v) => { setAcaoDialog({ bloco: v, tpl: null }); setAcaoTexto(''); setAcaoDias(''); }} />
      <InputDialog open={!!renomearBlocoDe} onOpenChange={(o) => { if (!o) setRenomearBlocoDe(null); }}
        title="Renomear bloco" defaultValue={renomearBlocoDe ?? ''}
        onConfirm={(v) => rodar(async () => { await renameBloco(tipoAtivo, renomearBlocoDe!, v); recarregar(); }, 'Bloco renomeado')} />
      <ConfirmDialog open={!!excluirBlocoNome} onOpenChange={(o) => { if (!o) setExcluirBlocoNome(null); }}
        title="Excluir bloco"
        description={`O bloco "${excluirBlocoNome ?? ''}" e todas as ações padrão dele serão excluídos deste tipo.`}
        confirmLabel="Excluir"
        onConfirm={() => rodar(async () => { await deleteBloco(tipoAtivo, excluirBlocoNome!); setExcluirBlocoNome(null); recarregar(); }, 'Bloco excluído')} />

      {/* Nova/editar ação padrão */}
      <Dialog open={!!acaoDialog} onOpenChange={(o) => { if (!o) setAcaoDialog(null); }}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{acaoDialog?.tpl ? 'Editar ação padrão' : `Nova ação em "${acaoDialog?.bloco ?? ''}"`}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">O que fazer</label>
              <Textarea value={acaoTexto} onChange={(e) => setAcaoTexto(e.target.value)} rows={2} maxLength={300} autoFocus />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Prazo (dias antes do evento)</label>
              <Input type="number" min={0} value={acaoDias} onChange={(e) => setAcaoDias(e.target.value)} placeholder="Vazio = sem prazo" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAcaoDialog(null)}>Cancelar</Button>
            <Button onClick={salvarAcao}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
