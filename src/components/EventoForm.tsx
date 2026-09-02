import { useState, useEffect } from 'react';
import {
  saveEvento, getEvento, updateEvento, propagateNewEvent, instantiateTemplatesForEvent,
} from '@/lib/supabase-store';
import { useAuth } from '@/contexts/AuthContext';
import { CalendarIcon, ToggleLeft, ToggleRight, Eye, EyeOff, Check, X, Loader2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useEventCategories } from '@/hooks/use-event-categories';
import InfoDica from '@/components/InfoDica';
import { toast } from 'sonner';
import Selecao from '@/components/Selecao';

// Formulário de evento reutilizável — usado na página (/eventos/novo, edição)
// e no modal "Novo evento" do calendário. Não inclui título nem container:
// o pai (página ou Dialog) decide o invólucro.
// `forUserId`: admin visualizando outro usuário — o evento nasce no calendário
// DESSE usuário (como evento do usuário, sem propagação oficial).
export default function EventoForm({
  id, onSaved, onCancel, forUserId,
}: { id?: string; onSaved: () => void; onCancel: () => void; forUserId?: string | null }) {
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { isMember, ownerId } = useMembership();
  const eventCategories = useEventCategories();
  // Alvo do evento: usuário indicado (admin) > dono do buffet (membro) > o próprio.
  const calendarUserId = forUserId ?? (isMember && ownerId ? ownerId : user?.id);
  const isEdit = !!id;

  const [data, setData] = useState('');
  const [nome, setNome] = useState('');
  const [potencial, setPotencial] = useState('');
  const [sug1, setSug1] = useState('');
  // Novo evento nasce desabilitado (opt-in) mas visível; ao editar, o useEffect restaura o valor real.
  const [acoesAtivas, setAcoesAtivas] = useState(false);
  const [oculta, setOculta] = useState(false);
  const [categoria, setCategoria] = useState('');
  const [subcategoria, setSubcategoria] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isEdit && id) {
      getEvento(id).then((existing) => {
        if (existing) {
          setData(existing.event_date);
          setNome(existing.name);
          setPotencial(existing.sales_potential);
          setSug1(existing.suggestion || '');
          setAcoesAtivas(existing.has_actions);
          setOculta(existing.hidden);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          setCategoria((existing as any).event_category || '');
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          setSubcategoria((existing as any).event_subcategory || '');
        }
        setLoading(false);
      });
    }
  }, [id, isEdit]);

  /*
    Categoria e subcategoria são OBRIGATÓRIAS: é delas que sai o pacote de
    ações do evento — sem elas o evento nascia mudo, sem checklist nenhum.
    A subcategoria só é cobrada quando a categoria escolhida TEM subcategorias;
    exigi-la numa categoria sem nenhuma travaria o formulário para sempre.
  */
  const subcategoriasDaCategoria = categoria
    ? (eventCategories[categoria]?.subcategories ?? [])
    : [];
  const incompleto =
    !data || !nome.trim() || !categoria
    || (subcategoriasDaCategoria.length > 0 && !subcategoria);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!data) e.data = 'Data é obrigatória';
    if (!nome.trim()) e.nome = 'Nome é obrigatório';
    if (!categoria) e.categoria = 'Categoria é obrigatória';
    else if (subcategoriasDaCategoria.length > 0 && !subcategoria) e.subcategoria = 'Subcategoria é obrigatória';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || !user || saving) return;
    setSaving(true);
    try {
      if (isEdit) {
        await updateEvento(id!, {
          event_date: data, name: nome, sales_potential: potencial || 'Médio', suggestion: sug1,
          has_actions: acoesAtivas, hidden: oculta,
          event_category: categoria || null, event_subcategory: subcategoria || null,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any);
        toast.success('Evento atualizado');
      } else {
        const newEvento = await saveEvento({
          user_id: calendarUserId!,
          event_date: data, name: nome, sales_potential: potencial || 'Médio', suggestion: sug1,
          has_actions: acoesAtivas, hidden: oculta,
          event_category: categoria || null, event_subcategory: subcategoria || null,
          // Evento criado PARA um usuário específico conta como evento do usuário.
          is_user_created: forUserId ? true : !isAdmin,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any);
        if (newEvento) {
          // Traz o pacote de ações-modelo (definido pelo admin) para este evento
          await instantiateTemplatesForEvent(newEvento.id, calendarUserId!, data, categoria || null, subcategoria || null);
          // Admin SEM alvo específico: propaga o evento (oficial) para todos.
          if (isAdmin && !forUserId) await propagateNewEvent(newEvento.id);
        }
        toast.success('Evento criado');
      }
      onSaved();
    } catch {
      toast.error('Erro ao salvar o evento');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[200px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label className="mb-1.5 block text-sm font-semibold text-foreground">Data *</label>
        <div className="relative">
          <CalendarIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="date"
            value={data}
            onChange={e => setData(e.target.value)}
            className="glass-input w-full rounded-lg py-2.5 pl-10 pr-4 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        {errors.data && <p className="mt-1 text-xs font-medium text-destructive">{errors.data}</p>}
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-semibold text-foreground">Nome do evento / Data comemorativa *</label>
        <input
          type="text"
          value={nome}
          onChange={e => setNome(e.target.value)}
          placeholder="Ex: Dia das Mães"
          className="glass-input w-full rounded-lg px-4 py-2.5 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        {errors.nome && <p className="mt-1 text-xs font-medium text-destructive">{errors.nome}</p>}
      </div>

      {/* Potencial é classificação do método, definida pelo Regra 3: só o
          admin vê. Sem escolha, entra "Médio" — o mesmo padrão da coluna. */}
      {isAdmin && (
        <div>
          <label className="mb-1.5 block text-sm font-semibold text-foreground">Potencial de venda</label>
          <Selecao
            value={potencial}
            onChange={setPotencial}
            vazio="Médio (padrão)"
            className="w-full px-4 py-2.5 text-sm font-medium"
            options={[
              { value: 'Alto', label: 'Alto' },
              { value: 'Médio', label: 'Médio' },
              { value: 'Baixo', label: 'Baixo' },
            ]}
          />
        </div>
      )}

      <div>
        <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-foreground">
          Categoria do evento *
          {!isEdit && (
            <InfoDica rotulo="Sobre a categoria do evento">
              O evento receberá o pacote de ações recomendado para esta categoria/subcategoria.
            </InfoDica>
          )}
        </label>
        <Selecao
          value={categoria}
          onChange={(v) => { setCategoria(v); setSubcategoria(''); }}
          placeholder="Selecione…"
          className="w-full px-4 py-2.5 text-sm font-medium"
          options={Object.entries(eventCategories).map(([key, cat]) => ({
            value: key, label: cat.label, cor: cat.color,
          }))}
        />
      </div>
      {categoria && (
        <div>
          <label className="mb-1.5 block text-sm font-semibold text-foreground">Subcategoria *</label>
          <Selecao
            value={subcategoria}
            onChange={setSubcategoria}
            placeholder="Selecione…"
            className="w-full px-4 py-2.5 text-sm font-medium"
            options={(eventCategories[categoria]?.subcategories ?? []).map((sub) => ({
              value: sub, label: sub,
            }))}
          />
        </div>
      )}

      {/* Mesma regra da tela do evento: a orientação é conteúdo do método,
          escrito pelo Regra 3 — só o admin edita. */}
      {isAdmin && (
        <div>
          <label className="mb-1.5 block text-sm font-semibold text-foreground">Orientação para a campanha de vendas</label>
          <textarea
            value={sug1}
            onChange={e => setSug1(e.target.value)}
            rows={3}
            className="glass-input w-full rounded-lg px-4 py-2.5 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
          />
        </div>
      )}

      {/*
        Liga/desliga de verdade (Switch), não etiqueta clicável: a etiqueta
        mostrava o estado ATUAL e ninguém sabia dizer se clicar ligava ou
        desligava. O switch mostra o estado e o gesto ao mesmo tempo.
      */}
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
        <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground">
          {acoesAtivas
            ? <ToggleRight className="h-4 w-4 shrink-0 text-success" />
            : <ToggleLeft className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className="truncate">Ações ativadas</span>
          <InfoDica rotulo="Sobre as ações ativadas">
            Desativar oculta as ações sem excluí-las.
          </InfoDica>
        </span>
        <Switch checked={acoesAtivas} onCheckedChange={setAcoesAtivas} className="shrink-0 data-[state=checked]:bg-success" />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
        <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground">
          {!oculta
            ? <Eye className="h-4 w-4 shrink-0 text-success" />
            : <EyeOff className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className="truncate">Visível na listagem</span>
          <InfoDica rotulo="Sobre a visibilidade na listagem">
            Datas ocultas não aparecem na listagem principal.
          </InfoDica>
        </span>
        {/* O estado guardado é `oculta`; o switch fala em "visível", que é como
            a pessoa pensa. Daí a inversão nos dois sentidos. */}
        <Switch checked={!oculta} onCheckedChange={(v) => setOculta(!v)} className="shrink-0 data-[state=checked]:bg-success" />
      </div>

      <div className="flex gap-3 pt-2">
        {/* O Salvar só ARMA com os obrigatórios preenchidos (data e nome):
            botão vivo que responde com "Data é obrigatória" ensina no erro;
            botão apagado ensina antes dele. O title diz o que falta. */}
        <button
          type="submit"
          disabled={saving || incompleto}
          title={incompleto
            ? 'Preencha data, nome, categoria e subcategoria para salvar'
            : undefined}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-md transition-all hover:shadow-lg hover:brightness-110 disabled:opacity-60"
        >
          {saving
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <Check className="h-4 w-4" />}
          {saving ? 'Salvando...' : 'Salvar evento'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 rounded-md bg-muted px-6 py-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/70"
        >
          <X className="h-4 w-4" />
          Cancelar
        </button>
      </div>
    </form>
  );
}
