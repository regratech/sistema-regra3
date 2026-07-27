import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { saveEvento, getEvento, updateEvento, propagateNewEvent } from '@/lib/supabase-store';
import { useAuth } from '@/contexts/AuthContext';
import { CalendarIcon, ToggleLeft, ToggleRight, Eye, EyeOff } from 'lucide-react';
import { useEffect } from 'react';
import type { DbEvent } from '@/lib/supabase-store';
import { EVENT_CATEGORIES, getCategoryColor, getCategoryLabel, type EventCategoryKey } from '@/lib/types';
import { useIsAdmin } from '@/hooks/use-is-admin';

export default function EventoFormPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const isEdit = !!id;

  const [data, setData] = useState('');
  const [nome, setNome] = useState('');
  const [potencial, setPotencial] = useState('');
  const [sug1, setSug1] = useState('');
  const [acoesAtivas, setAcoesAtivas] = useState(true);
  const [oculta, setOculta] = useState(false);
  const [categoria, setCategoria] = useState('');
  const [subcategoria, setSubcategoria] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(isEdit);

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
          setCategoria((existing as any).event_category || '');
          setSubcategoria((existing as any).event_subcategory || '');
        }
        setLoading(false);
      });
    }
  }, [id, isEdit]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!data) e.data = 'Data é obrigatória';
    if (!nome.trim()) e.nome = 'Nome é obrigatório';
    if (!potencial) e.potencial = 'Selecione o potencial';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || !user) return;
    if (isEdit) {
      await updateEvento(id!, {
        event_date: data,
        name: nome,
        sales_potential: potencial,
        suggestion: sug1,
        has_actions: acoesAtivas,
        hidden: oculta,
        event_category: categoria || null,
        event_subcategory: subcategoria || null,
      } as any);
    } else {
      const newEvento = await saveEvento({
        user_id: user.id,
        event_date: data,
        name: nome,
        sales_potential: potencial,
        suggestion: sug1,
        has_actions: acoesAtivas,
        hidden: oculta,
        event_category: categoria || null,
        event_subcategory: subcategoria || null,
      } as any);
      // If admin, propagate the new event to all users
      if (isAdmin && newEvento) {
        await propagateNewEvent(newEvento.id);
      }
    }
    navigate('/eventos');
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 animate-fade-in">
      <div className="glass-strong rounded-2xl p-6 md:p-8">
        <h1 className="mb-6 text-2xl font-bold text-foreground">
          {isEdit ? 'Editar Evento' : 'Novo Evento'}
        </h1>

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

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-foreground">Potencial de venda *</label>
            <select
              value={potencial}
              onChange={e => setPotencial(e.target.value)}
              className="glass-input w-full rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="">Selecione...</option>
              <option value="Alto">Alto</option>
              <option value="Médio">Médio</option>
              <option value="Baixo">Baixo</option>
            </select>
            {errors.potencial && <p className="mt-1 text-xs font-medium text-destructive">{errors.potencial}</p>}
          </div>

          {isAdmin ? (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-foreground">Categoria do evento</label>
                <select
                  value={categoria}
                  onChange={e => { setCategoria(e.target.value); setSubcategoria(''); }}
                  className="glass-input w-full rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <option value="">Selecione...</option>
                  {Object.entries(EVENT_CATEGORIES).map(([key, cat]) => (
                    <option key={key} value={key}>{cat.label}</option>
                  ))}
                </select>
              </div>
              {categoria && (
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-foreground">Subcategoria</label>
                  <select
                    value={subcategoria}
                    onChange={e => setSubcategoria(e.target.value)}
                    className="glass-input w-full rounded-lg px-4 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="">Selecione...</option>
                    {EVENT_CATEGORIES[categoria as EventCategoryKey]?.subcategories.map(sub => (
                      <option key={sub} value={sub}>{sub}</option>
                    ))}
                  </select>
                </div>
              )}
            </>
          ) : categoria ? (
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-foreground">Categoria do evento</label>
              <span
                className="inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold"
                style={{ backgroundColor: (getCategoryColor(categoria) || '#8b9096') + '30', color: 'hsl(var(--foreground))' }}
              >
                {getCategoryLabel(categoria)}
                {subcategoria && ` · ${subcategoria}`}
              </span>
            </div>
          ) : null}

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-foreground">Orientação para a campanha de vendas</label>
            <textarea
              value={sug1}
              onChange={e => setSug1(e.target.value)}
              rows={3}
              className="glass-input w-full rounded-lg px-4 py-2.5 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-foreground">Ações ativadas</label>
            <button
              type="button"
              onClick={() => setAcoesAtivas(!acoesAtivas)}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                acoesAtivas ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
              }`}
            >
              {acoesAtivas ? (
                <><ToggleRight className="h-4 w-4" /> Ações ativadas</>
              ) : (
                <><ToggleLeft className="h-4 w-4" /> Ações desativadas</>
              )}
            </button>
            <p className="mt-1 text-xs text-muted-foreground">Desativar oculta as ações sem excluí-las.</p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-foreground">Visibilidade na listagem</label>
            <button
              type="button"
              onClick={() => setOculta(!oculta)}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                !oculta ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
              }`}
            >
              {!oculta ? (
                <><Eye className="h-4 w-4" /> Visível</>
              ) : (
                <><EyeOff className="h-4 w-4" /> Oculta</>
              )}
            </button>
            <p className="mt-1 text-xs text-muted-foreground">Datas ocultas não aparecem na listagem principal.</p>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              className="rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-md transition-all hover:shadow-lg hover:brightness-110"
            >
              Salvar evento
            </button>
            <button
              type="button"
              onClick={() => navigate('/eventos')}
              className="rounded-lg bg-muted px-6 py-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/70"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
