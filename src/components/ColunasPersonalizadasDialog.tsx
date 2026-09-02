// Gerência (admin) das colunas personalizadas das tabelas de ações.
//
// O admin cria a coluna escolhendo nome, tipo (texto, número, data, sim/não,
// dropdown com opções), o módulo onde vale e EM QUAIS ETAPAS aparece —
// "Pré-produção" sim, "Comercial" não. A coluna vale para todos os buffets; o
// valor de cada linha é de cada ação.
//
// A lista de etapas SEGUE O MÓDULO escolhido: marcar "Operação" não deve
// oferecer etapa de calendário, senão a coluna é criada para uma etapa que
// nunca vai aparecer.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { GripVertical, Layers, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import ConfirmDialog from '@/components/ConfirmDialog';
import EtapasPicker, { type GrupoDeEtapas } from '@/components/EtapasPicker';
import Selecao from '@/components/Selecao';
import {
  ESCOPOS_COLUNA, TIPOS_COLUNA, atualizarColuna, criarColuna, excluirColuna,
  listarColunas, listarEtapas, salvarOrdemDasColunas,
  type ColunaPersonalizada, type EscopoColuna, type TipoColuna,
} from '@/lib/colunas-store';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  /** Escopo pré-selecionado ao criar (a tela de campanhas sugere 'campanha'…). */
  escopoPadrao: EscopoColuna;
}

type Rascunho = {
  id?: string;
  label: string;
  tipo: TipoColuna;
  opcoes: string[];
  escopo: EscopoColuna;
  etapas: string[];
};

const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

const rotuloEscopo = (e: EscopoColuna) =>
  ESCOPOS_COLUNA.find((x) => x.value === e)?.label ?? e;

export default function ColunasPersonalizadasDialog({ aberto, onFechar, escopoPadrao }: Props) {
  const qc = useQueryClient();
  const { data: colunas = [] } = useQuery({
    queryKey: ['acao-colunas', 'todas'],
    enabled: aberto,
    queryFn: () => listarColunas(true),
  });

  // Catálogos de etapa, um por módulo. Carregam junto e ficam em cache.
  const { data: etapasCampanha = [], isLoading: carregandoA } = useQuery({
    queryKey: ['etapas', 'campanha'], enabled: aberto, staleTime: 5 * 60_000,
    queryFn: () => listarEtapas('campanha'),
  });
  const { data: etapasOperacao = [], isLoading: carregandoB } = useQuery({
    queryKey: ['etapas', 'operacao'], enabled: aberto, staleTime: 5 * 60_000,
    queryFn: () => listarEtapas('operacao'),
  });

  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [novaOpcao, setNovaOpcao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [excluir, setExcluir] = useState<ColunaPersonalizada | null>(null);
  const [arrastada, setArrastada] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);

  const recarregar = () => qc.invalidateQueries({ queryKey: ['acao-colunas'] });

  /**
   * Arrastar e soltar para montar a ordem das colunas — a mesma mecânica dos
   * blocos de etapa: a lista reordena na hora (otimista) e a gravação vai por
   * trás; se falhar, recarrega do banco para a ordem não ficar mentindo.
   *
   * É a ordem daqui que decide a sequência das colunas na tabela de ações.
   */
  const soltar = async (destinoId: string) => {
    const origemId = arrastada;
    setArrastada(null);
    setSobre(null);
    if (!origemId || origemId === destinoId) return;

    const de = colunas.findIndex((c) => c.id === origemId);
    const para = colunas.findIndex((c) => c.id === destinoId);
    if (de < 0 || para < 0) return;

    const nova = [...colunas];
    const [movida] = nova.splice(de, 1);
    nova.splice(para, 0, movida);

    const ordens = nova.map((c, i) => ({ id: c.id, ordem: (i + 1) * 10 }));
    // Reordena o cache antes da resposta: o cartão acompanha o dedo.
    qc.setQueryData<ColunaPersonalizada[]>(['acao-colunas', 'todas'],
      nova.map((c, i) => ({ ...c, sort_order: (i + 1) * 10 })));

    try {
      await salvarOrdemDasColunas(ordens);
    } catch {
      toast.error('Não foi possível salvar a ordem das colunas.');
    } finally {
      recarregar();
    }
  };

  /** Props de arrastar aplicadas à linha inteira. */
  const propsDaLinha = (id: string) => ({
    draggable: true,
    onDragStart: () => setArrastada(id),
    onDragEnd: () => { setArrastada(null); setSobre(null); },
    onDragOver: (e: React.DragEvent) => {
      if (arrastada) { e.preventDefault(); setSobre(id); }
    },
    onDragLeave: () => setSobre((s) => (s === id ? null : s)),
    onDrop: () => soltar(id),
  });

  // Etapas oferecidas = as do módulo escolhido. Em "Ambos", as duas listas
  // separadas por cabeçalho.
  const grupos: GrupoDeEtapas[] = useMemo(() => {
    if (!rascunho) return [];
    if (rascunho.escopo === 'campanha') return [{ titulo: 'Calendário', etapas: etapasCampanha }];
    if (rascunho.escopo === 'operacao') return [{ titulo: 'Operação', etapas: etapasOperacao }];
    return [
      { titulo: 'Calendário', etapas: etapasCampanha },
      { titulo: 'Operação', etapas: etapasOperacao },
    ];
  }, [rascunho, etapasCampanha, etapasOperacao]);

  // Trocou o módulo → as etapas que não existem mais lá saem da seleção. Sem
  // isso a coluna nasceria apontando para etapa que nunca vai renderizar.
  useEffect(() => {
    if (!rascunho || rascunho.etapas.length === 0) return;
    const validas = new Set(grupos.flatMap((g) => g.etapas).map(normalizar));
    const mantidas = rascunho.etapas.filter((e) => validas.has(normalizar(e)));
    if (mantidas.length !== rascunho.etapas.length) {
      const fora = rascunho.etapas.length - mantidas.length;
      setRascunho({ ...rascunho, etapas: mantidas });
      toast.info(`${fora} etapa(s) saíram da seleção — não existem em "${rotuloEscopo(rascunho.escopo)}".`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rascunho?.escopo, etapasCampanha, etapasOperacao]);

  const abrirNova = () =>
    setRascunho({ label: '', tipo: 'texto', opcoes: [], escopo: escopoPadrao, etapas: [] });

  const abrirEdicao = (c: ColunaPersonalizada) =>
    setRascunho({ id: c.id, label: c.label, tipo: c.tipo, opcoes: [...c.opcoes], escopo: c.escopo, etapas: [...c.etapas] });

  const salvar = async () => {
    if (!rascunho) return;
    if (!rascunho.label.trim()) { toast.error('Dê um nome à coluna'); return; }
    if (rascunho.etapas.length === 0) { toast.error('Escolha ao menos uma etapa onde a coluna aparece'); return; }
    if (rascunho.tipo === 'dropdown' && rascunho.opcoes.length < 2) {
      toast.error('Um dropdown precisa de pelo menos 2 opções'); return;
    }
    setSalvando(true);
    try {
      const payload = {
        label: rascunho.label.trim(),
        tipo: rascunho.tipo,
        opcoes: rascunho.tipo === 'dropdown' ? rascunho.opcoes : [],
        escopo: rascunho.escopo,
        etapas: rascunho.etapas,
      };
      if (rascunho.id) await atualizarColuna(rascunho.id, payload);
      else await criarColuna(payload);
      toast.success(rascunho.id ? 'Coluna atualizada' : 'Coluna criada — já está nas etapas escolhidas');
      recarregar();
      setRascunho(null);
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  };

  const addOpcao = (bruto: string) => {
    const v = bruto.trim();
    if (!v || !rascunho) return;
    if (rascunho.opcoes.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    setRascunho({ ...rascunho, opcoes: [...rascunho.opcoes, v] });
  };

  // O rótulo é flex para o "i" da dica ficar colado no texto (padrão do sistema).
  const rotulo = 'mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-foreground';
  const selectCls = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) { setRascunho(null); onFechar(); } }}>
      <DialogContent className="max-w-xl overflow-y-auto">
        <DialogHeader>
          <TituloComDica
            dica={
              rascunho
                ? 'A coluna aparece para todos os usuários, só nas etapas escolhidas.'
                : (
                  <>
                    Colunas extras nas tabelas de ações, visíveis para todos os usuários.
                    {colunas.length > 1 && (
                      <>
                        {' '}Arraste pela alça <GripVertical className="inline h-3 w-3 align-[-2px]" /> para
                        mudar a ordem em que as colunas aparecem na tabela.
                      </>
                    )}
                  </>
                )
            }
          >
            {rascunho ? (rascunho.id ? 'Editar coluna' : 'Nova coluna') : 'Colunas personalizadas'}
          </TituloComDica>
        </DialogHeader>

        {!rascunho ? (
          <>
            {colunas.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
                <Layers className="mx-auto mb-2 h-6 w-6 text-muted-foreground/50" />
                <p className="text-[13px] text-muted-foreground">
                  Nenhuma coluna criada ainda.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                {colunas.map((c) => (
                  <li
                    key={c.id}
                    {...propsDaLinha(c.id)}
                    className={[
                      'flex items-center gap-2 px-3 py-2.5 transition-colors',
                      c.active ? '' : 'opacity-55',
                      sobre === c.id && arrastada !== c.id ? 'ring-2 ring-inset ring-primary' : '',
                      arrastada === c.id ? 'opacity-40' : '',
                    ].join(' ')}
                  >
                    <span className="shrink-0 cursor-grab active:cursor-grabbing" title="Arraste para reordenar">
                      <GripVertical className="h-4 w-4 text-muted-foreground/50" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-foreground">{c.label}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {c.sistema ? (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                            Coluna do sistema · todas as etapas
                          </span>
                        ) : (
                          <>
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                              {TIPOS_COLUNA.find((t) => t.value === c.tipo)?.label}
                            </span>
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                              {rotuloEscopo(c.escopo)}
                            </span>
                            <span className="truncate text-[11.5px] text-muted-foreground">
                              {c.etapas.length} etapa{c.etapas.length === 1 ? '' : 's'}
                              {c.etapas.length > 0 && ` · ${c.etapas.slice(0, 2).join(', ')}${c.etapas.length > 2 ? '…' : ''}`}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    {/* Coluna nativa: só reordena. Desligar "O que fazer" ou
                        trocar seu tipo deixaria a tabela sem sentido. */}
                    {!c.sistema && (
                      <>
                        <Switch
                          checked={c.active}
                          title={c.active ? 'Ativa — desligar esconde sem apagar os valores' : 'Desativada'}
                          onCheckedChange={async (v) => { await atualizarColuna(c.id, { active: v }); recarregar(); }}
                          className="scale-75"
                        />
                        <button onClick={() => abrirEdicao(c)} className="p-1 text-muted-foreground hover:text-foreground" title="Editar">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => setExcluir(c)} className="p-1 text-destructive/60 hover:text-destructive" title="Excluir">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <DialogFooter>
              <Button variant="ghost" onClick={onFechar}>Fechar</Button>
              <Button onClick={abrirNova} title="Nova coluna"><Plus className="h-4 w-4" /> Novo</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="space-y-5">
              {/* 1. Identidade */}
              <div>
                <label className={rotulo}>
                  Nome da coluna *
                  <InfoDica rotulo="Sobre o nome da coluna">
                    É o título que aparece no topo da coluna.
                  </InfoDica>
                </label>
                <Input
                  value={rascunho.label}
                  onChange={(e) => setRascunho({ ...rascunho, label: e.target.value })}
                  placeholder="Ex.: Aprovação da arte"
                  maxLength={40}
                />
              </div>

              {/* 2. Formato e alcance */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={rotulo}>Tipo do campo *</label>
                  <Selecao
                    value={rascunho.tipo}
                    onChange={(v) => setRascunho({ ...rascunho, tipo: v as TipoColuna })}
                    className={selectCls}
                    options={TIPOS_COLUNA.map((t) => ({ value: t.value, label: t.label }))}
                  />
                </div>
                <div>
                  <label className={rotulo}>
                    Módulo *
                    <InfoDica rotulo="Sobre o módulo">Filtra as etapas oferecidas abaixo.</InfoDica>
                  </label>
                  <Selecao
                    value={rascunho.escopo}
                    onChange={(v) => setRascunho({ ...rascunho, escopo: v as EscopoColuna })}
                    className={selectCls}
                    options={ESCOPOS_COLUNA.map((e) => ({ value: e.value, label: e.label }))}
                  />
                </div>
              </div>

              {rascunho.tipo === 'dropdown' && (
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <label className={rotulo}>Opções do dropdown * (mínimo 2)</label>
                  <div className="flex gap-2">
                    <Input
                      value={novaOpcao}
                      onChange={(e) => setNovaOpcao(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOpcao(novaOpcao); setNovaOpcao(''); } }}
                      placeholder="Digite a opção e Enter"
                      maxLength={60}
                    />
                    <Button type="button" variant="outline" onClick={() => { addOpcao(novaOpcao); setNovaOpcao(''); }}>
                      Adicionar
                    </Button>
                  </div>
                  {rascunho.opcoes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {rascunho.opcoes.map((o) => (
                        <span key={o} className="inline-flex items-center gap-1 rounded-md bg-background px-2 py-1 text-[12px] font-medium text-foreground ring-1 ring-border">
                          {o}
                          <button
                            onClick={() => setRascunho({ ...rascunho, opcoes: rascunho.opcoes.filter((x) => x !== o) })}
                            className="opacity-60 hover:opacity-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 3. Onde aparece */}
              <div>
                <label className={rotulo}>
                  Em quais etapas aparece? *
                  <InfoDica rotulo="Sobre as etapas oferecidas">
                    Só as etapas de <strong className="text-foreground">{rotuloEscopo(rascunho.escopo)}</strong> são
                    oferecidas. A busca ajuda quando a lista é longa.
                  </InfoDica>
                </label>
                <EtapasPicker
                  grupos={grupos}
                  valor={rascunho.etapas}
                  carregando={carregandoA || carregandoB}
                  onChange={(etapas) => setRascunho({ ...rascunho, etapas })}
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="ghost" onClick={() => setRascunho(null)}>Voltar</Button>
              <Button onClick={salvar} disabled={salvando}>
                {salvando ? 'Salvando…' : rascunho.id ? 'Salvar alterações' : 'Criar coluna'}
              </Button>
            </DialogFooter>
          </>
        )}

        <ConfirmDialog
          open={!!excluir}
          onOpenChange={(v) => { if (!v) setExcluir(null); }}
          title="Excluir esta coluna?"
          description={`"${excluir?.label}" some das tabelas de todos os usuários. Os valores já preenchidos deixam de aparecer. Para esconder sem perder nada, desative em vez de excluir.`}
          onConfirm={async () => {
            if (!excluir) return;
            await excluirColuna(excluir.id);
            setExcluir(null);
            recarregar();
            toast.success('Coluna excluída');
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
