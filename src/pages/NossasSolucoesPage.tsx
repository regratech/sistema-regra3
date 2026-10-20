import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, cal } from '@/integrations/supabase/client';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { Plus, Trash2, Pencil, ExternalLink, X, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { cn } from '@/lib/utils';

interface Solution {
  id: string;
  title: string;
  content: string;
  link_url: string | null;
  image_url: string | null;
  video_url: string | null;
  sort_order: number;
  created_by: string;
}

export default function NossasSolucoesPage() {
  const { user } = useAuth();
  const { isAdmin, loading: adminLoading } = useIsAdmin();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Solution | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    title: '',
    content: '',
    link_url: '',
    image_url: '',
    video_url: '',
  });

  const novaSolucaoBtn = isAdmin && !showForm ? (
    <Button onClick={() => setShowForm(true)} className="gap-1.5">
      <Plus className="h-4 w-4" /> Nova solução
    </Button>
  ) : null;
  useSetHeaderActions(novaSolucaoBtn, [isAdmin, showForm]);

  const { data: solutions = [], isLoading: loading } = useQuery({
    queryKey: ['solutions'],
    queryFn: async () => {
      const { data, error } = await cal()
        .from('solutions')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return (data ?? []) as Solution[];
    },
  });
  const recarregar = () => queryClient.invalidateQueries({ queryKey: ['solutions'] });

  const resetForm = () => {
    setForm({ title: '', content: '', link_url: '', image_url: '', video_url: '' });
    setEditing(null);
    setShowForm(false);
  };

  const handleEdit = (s: Solution) => {
    setForm({
      title: s.title,
      content: s.content,
      link_url: s.link_url || '',
      image_url: s.image_url || '',
      video_url: s.video_url || '',
    });
    setEditing(s);
    setShowForm(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploading(true);
    const ext = file.name.split('.').pop();
    const path = `${user.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('solutions-media').upload(path, file);
    if (error) {
      toast.error('Erro ao fazer upload da imagem');
      setUploading(false);
      return;
    }
    const { data: urlData } = supabase.storage.from('solutions-media').getPublicUrl(path);
    setForm(prev => ({ ...prev, image_url: urlData.publicUrl }));
    setUploading(false);
  };

  const handleSubmit = async () => {
    if (!form.title.trim()) {
      toast.error('Título é obrigatório');
      return;
    }
    if (!user) return;

    if (editing) {
      const { error } = await cal()
        .from('solutions')
        .update({
          title: form.title,
          content: form.content,
          link_url: form.link_url || null,
          image_url: form.image_url || null,
          video_url: form.video_url || null,
        })
        .eq('id', editing.id);
      if (error) { toast.error('Erro ao atualizar'); return; }
      toast.success('Solução atualizada');
    } else {
      const { error } = await cal()
        .from('solutions')
        .insert({
          title: form.title,
          content: form.content,
          link_url: form.link_url || null,
          image_url: form.image_url || null,
          video_url: form.video_url || null,
          sort_order: solutions.length,
          created_by: user.id,
        });
      if (error) { toast.error('Erro ao criar'); return; }
      toast.success('Solução adicionada');
    }
    resetForm();
    recarregar();
  };

  const handleDelete = async (id: string) => {
    const { error } = await cal().from('solutions').delete().eq('id', id);
    if (error) { toast.error('Erro ao excluir'); return; }
    toast.success('Solução excluída');
    recarregar();
  };

  const getEmbedUrl = (url: string) => {
    const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/);
    if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;
    const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
    if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
    return url;
  };

  if (loading || adminLoading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl px-4 py-8 md:px-8 animate-fade-in">
      <div className="flex items-center justify-between mb-8 lg:hidden">
        <h1 className="text-2xl font-bold text-foreground">Nossas soluções</h1>
        {novaSolucaoBtn}
      </div>

      {/* Admin Form */}
      {isAdmin && showForm && (
        <div className="glass rounded-2xl p-6 mb-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-foreground">
              {editing ? 'Editar solução' : 'Nova solução'}
            </h2>
            <button onClick={resetForm} className="p-1 text-muted-foreground hover:text-foreground">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Título *</label>
            {/* Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde
                a abertura e o Salvar só libera preenchido. */}
            <input
              value={form.title}
              onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
              className={cn('w-full rounded-xl border border-border bg-background/50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30', !form.title.trim() && '!border-destructive')}
              placeholder="Título da solução"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Descrição</label>
            <textarea
              value={form.content}
              onChange={e => setForm(p => ({ ...p, content: e.target.value }))}
              className="w-full rounded-xl border border-border bg-background/50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
              rows={4}
              placeholder="Descreva a solução..."
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1">Link externo</label>
              <input
                value={form.link_url}
                onChange={e => setForm(p => ({ ...p, link_url: e.target.value }))}
                className="w-full rounded-xl border border-border bg-background/50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                placeholder="https://..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1">URL do vídeo (YouTube/Vimeo)</label>
              <input
                value={form.video_url}
                onChange={e => setForm(p => ({ ...p, video_url: e.target.value }))}
                className="w-full rounded-xl border border-border bg-background/50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                placeholder="https://youtube.com/watch?v=..."
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Imagem</label>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-xl border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-primary/5 transition-colors">
                <Upload className="h-4 w-4" />
                {uploading ? 'Enviando...' : 'Upload'}
                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} disabled={uploading} />
              </label>
              {form.image_url && (
                <div className="flex items-center gap-2">
                  <img src={form.image_url} alt="Preview" className="h-10 w-10 rounded-lg object-cover" />
                  <button onClick={() => setForm(p => ({ ...p, image_url: '' }))} className="text-xs text-destructive">
                    Remover
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <Button
              onClick={handleSubmit}
              disabled={!form.title.trim()}
              title={!form.title.trim() ? 'Preencha os campos com borda vermelha' : undefined}
            >
              {editing ? 'Salvar' : 'Adicionar'}
            </Button>
            <Button variant="outline" onClick={resetForm}>Cancelar</Button>
          </div>
        </div>
      )}

      {/* Solutions List */}
      {solutions.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <p className="text-muted-foreground">Nenhuma solução publicada ainda.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {solutions.map(s => (
            <div key={s.id} className="glass rounded-2xl overflow-hidden">
              {s.image_url && (
                <img src={s.image_url} alt={s.title} className="w-full h-48 md:h-64 object-cover" />
              )}
              {s.video_url && (
                <div className="aspect-video">
                  <iframe
                    src={getEmbedUrl(s.video_url)}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    title={s.title}
                  />
                </div>
              )}
              <div className="p-6">
                <div className="flex items-start justify-between gap-4">
                  <h2 className="text-lg font-bold text-foreground">{s.title}</h2>
                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button onClick={() => handleEdit(s)} className="p-1.5 text-muted-foreground hover:text-foreground transition-colors" title="Editar">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button onClick={() => handleDelete(s.id)} className="p-1.5 text-destructive/60 hover:text-destructive transition-colors" title="Excluir">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
                {s.content && (
                  <p className="mt-2 text-sm text-muted-foreground whitespace-pre-wrap">{s.content}</p>
                )}
                {s.link_url && (
                  <a
                    href={s.link_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Acessar link
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
