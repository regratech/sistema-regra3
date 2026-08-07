// Diálogo de criar/editar grupo de acesso.
//
// Fica fora da tela de grupos porque dois lugares precisam dele: a aba "Grupos
// de acesso" e o seletor de grupo da lista de usuários (que oferece "criar novo"
// sem tirar o admin do meio da classificação).
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  FUNCIONALIDADES, criarGrupo, atualizarGrupo,
  type FuncionalidadeKey, type GrupoAcesso,
} from '@/lib/permissoes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Grupo em edição; null = criar um novo. */
  grupo: GrupoAcesso | null;
  /** Recebe o grupo salvo — usado para já aplicar o grupo recém-criado. */
  onSalvo?: (grupo: GrupoAcesso | null) => void;
}

export default function GrupoAcessoDialog({ open, onOpenChange, grupo, onSalvo }: Props) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [features, setFeatures] = useState<Set<FuncionalidadeKey>>(new Set());
  const [salvando, setSalvando] = useState(false);

  // Recarrega os campos toda vez que o diálogo abre (grupo diferente ou novo).
  useEffect(() => {
    if (!open) return;
    setName(grupo?.name ?? '');
    setDescription(grupo?.description ?? '');
    setFeatures(new Set(grupo?.features ?? []));
  }, [open, grupo]);

  const alternar = (key: FuncionalidadeKey) =>
    setFeatures((atual) => {
      const f = new Set(atual);
      if (f.has(key)) f.delete(key); else f.add(key);
      return f;
    });

  const salvar = async () => {
    if (!name.trim()) { toast.error('Dê um nome ao grupo'); return; }
    setSalvando(true);
    try {
      const payload = { name: name.trim(), description: description.trim(), features: [...features] };
      let salvo: GrupoAcesso | null = null;
      if (grupo) {
        await atualizarGrupo(grupo.id, payload);
        toast.success('Grupo atualizado');
      } else {
        salvo = await criarGrupo(payload);
        toast.success('Grupo criado');
      }
      await qc.invalidateQueries({ queryKey: ['access-groups'] });
      // Quem já está no grupo passa a ver o novo conjunto no próximo carregamento.
      qc.invalidateQueries({ queryKey: ['acesso'] });
      onOpenChange(false);
      onSalvo?.(salvo);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar o grupo');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{grupo ? 'Editar grupo' : 'Novo grupo de acesso'}</DialogTitle>
          <DialogDescription>
            Marque as funcionalidades que os buffets deste grupo poderão usar.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
            <Input value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Organização 2026" maxLength={60} autoFocus />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Descrição (opcional)</label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Para que serve este grupo" rows={2} maxLength={300} />
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Funcionalidades</p>
            <div className="space-y-1.5 rounded-lg border border-border p-2.5">
              {FUNCIONALIDADES.map((f) => (
                <label key={f.key} className="flex cursor-pointer items-start gap-2.5 rounded-md p-1.5 hover:bg-muted/50">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
                    checked={features.has(f.key)}
                    onChange={() => alternar(f.key)}
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-foreground">{f.label}</span>
                    <span className="block text-[11.5px] text-muted-foreground">{f.descricao}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
