// Diálogo de criar/editar grupo de acesso.
//
// Fica fora da tela de grupos porque dois lugares precisam dele: a aba "Grupos
// de acesso" e o seletor de grupo da lista de usuários (que oferece "criar novo"
// sem tirar o admin do meio da classificação).
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  FUNCIONALIDADES_VISIVEIS, criarGrupo, atualizarGrupo,
  type FuncionalidadeKey, type GrupoAcesso,
} from '@/lib/permissoes';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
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
    /*
      Grupo NOVO já nasce com "Meus Dados" e "Minha Equipe" marcados: todo
      cliente precisa mexer na própria conta e montar a equipe — esquecer
      essas duas era o erro padrão ao criar um grupo. Dá para desmarcar,
      se algum grupo realmente não deve tê-las; ao EDITAR vale o que está
      gravado, sem forçar nada.
    */
    setFeatures(new Set(grupo?.features ?? ['meus_dados', 'equipe']));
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
      {/* Coluna com miolo rolável: o rodapé com "Salvar" fica sempre à vista,
          por mais que a lista de funcionalidades cresça. */}
      <DialogContent className="glass-strong flex flex-col sm:max-w-lg">
        <DialogHeader>
          <TituloComDica dica="Marque as funcionalidades que os buffets deste grupo poderão usar.">
            {grupo ? 'Editar grupo' : 'Novo grupo de acesso'}
          </TituloComDica>
        </DialogHeader>

        {/* `-mx-1 … p-1`: o miolo rola, e sem folga lateral o ANEL DE FOCO dos
            campos era decepado na borda do overflow. A margem negativa devolve
            o alinhamento e o padding dá o respiro por onde o anel aparece —
            mesmo remédio do formulário de operação. */}
        <div className="-mx-1 -my-1 min-h-0 flex-1 space-y-3 overflow-y-auto p-1">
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
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Funcionalidades <span className="text-muted-foreground/70">({features.size}/{FUNCIONALIDADES_VISIVEIS.length})</span>
              </p>
              {/* Atalhos: com a lista crescendo, marcar uma a uma cansa. */}
              <div className="flex items-center gap-1">
                {/* Os atalhos mexem só no que está à vista: uma funcionalidade
                    desligada continua gravada como estava, para não se perder
                    quando ela voltar. */}
                <button type="button"
                  onClick={() => setFeatures((atual) => {
                    const nova = new Set(atual);
                    FUNCIONALIDADES_VISIVEIS.forEach((f) => nova.add(f.key));
                    return nova;
                  })}
                  className="rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                  Marcar todas
                </button>
                <button type="button"
                  onClick={() => setFeatures((atual) => {
                    const nova = new Set(atual);
                    FUNCIONALIDADES_VISIVEIS.forEach((f) => nova.delete(f.key));
                    return nova;
                  })}
                  className="rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-muted">
                  Limpar
                </button>
              </div>
            </div>
            <div className="space-y-1.5 rounded-lg border border-border p-2.5">
              {/* A descrição vira o "i" (padrão do sistema): solta embaixo de
                  cada nome, a lista de sete ocupava a tela inteira do celular.
                  O texto continua a um toque de quem precisa dele. */}
              {FUNCIONALIDADES_VISIVEIS.map((f) => (
                <label key={f.key} className="flex cursor-pointer items-center gap-2.5 rounded-md p-1.5 hover:bg-muted/50">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                    checked={features.has(f.key)}
                    onChange={() => alternar(f.key)}
                  />
                  <span className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-foreground">
                    {f.label}
                    <InfoDica compacto rotulo={`Sobre: ${f.label}`}>{f.descricao}</InfoDica>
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
