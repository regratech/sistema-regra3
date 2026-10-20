// Gestão dos CARGOS do buffet — "o que a pessoa faz" (Comercial, Marketing,
// Cozinha…), que é coisa diferente da PERMISSÃO (o que ela pode mexer aqui
// dentro). Cada buffet monta a própria lista: o método da Regra 3 não dita o
// organograma de ninguém, então os cinco cargos que vêm de fábrica são só um
// ponto de partida — dá para renomear, apagar e acrescentar.
//
// Apagar um cargo não apaga ninguém: quem estava nele fica "sem cargo".
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Briefcase, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica from '@/components/InfoDica';
import { getCargos, criarCargo, renomearCargo, excluirCargo, type Cargo } from '@/lib/supabase-store';
import { cn } from '@/lib/utils';

export default function CargosDialog({
  aberto, onFechar, ownerId,
}: { aberto: boolean; onFechar: () => void; ownerId: string }) {
  const qc = useQueryClient();
  const { data: cargos = [], isLoading } = useQuery({
    queryKey: ['cargos', ownerId],
    enabled: aberto && !!ownerId,
    queryFn: () => getCargos(ownerId),
  });

  const [novo, setNovo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [emEdicao, setEmEdicao] = useState<{ id: string; nome: string } | null>(null);
  const [excluir, setExcluir] = useState<Cargo | null>(null);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['cargos', ownerId] });
    // A tabela da equipe mostra o nome do cargo de cada um.
    qc.invalidateQueries({ queryKey: ['members', ownerId] });
  };

  const adicionar = async () => {
    const nome = novo.trim();
    if (!nome) { toast.error('Escreva o nome do cargo'); return; }
    setSalvando(true);
    try {
      await criarCargo(ownerId, nome);
      setNovo('');
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao criar o cargo');
    } finally {
      setSalvando(false);
    }
  };

  const salvarNome = async () => {
    if (!emEdicao) return;
    const nome = emEdicao.nome.trim();
    if (!nome) { toast.error('O cargo precisa de um nome'); return; }
    try {
      await renomearCargo(emEdicao.id, nome);
      setEmEdicao(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao renomear');
    }
  };

  const confirmarExclusao = async () => {
    if (!excluir) return;
    try {
      await excluirCargo(excluir.id);
      toast.success(`Cargo "${excluir.nome}" excluído. Quem estava nele ficou sem cargo.`);
      setExcluir(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    }
  };

  return (
    <>
      <Dialog open={aberto} onOpenChange={(o) => { if (!o) onFechar(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 shrink-0 text-primary" />
              Cargos da equipe
              <InfoDica rotulo="Para que servem os cargos">
                <p>O cargo diz <strong>o que a pessoa faz</strong> no buffet (Comercial, Cozinha, Marketing).</p>
                <p className="mt-2">Não confunda com a <strong>permissão</strong>, que diz o que ela pode mexer no sistema (só ler, editar ou administrar a equipe).</p>
                <p className="mt-2">Apagar um cargo não remove ninguém: quem estava nele fica sem cargo.</p>
              </InfoDica>
            </DialogTitle>
          </DialogHeader>

          <div className="flex items-center gap-2">
            <Input
              value={novo}
              onChange={(e) => setNovo(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') adicionar(); }}
              placeholder='Ex.: "Atendimento", "Logística"'
              maxLength={60}
            />
            <Button onClick={adicionar} disabled={salvando || !novo.trim()} title="Adicionar cargo" className="shrink-0">
              <Plus className="h-4 w-4" />
            </Button>
          </div>

          <ul className="max-h-[45vh] space-y-1 overflow-y-auto">
            {isLoading ? (
              <li className="py-6 text-center text-sm text-muted-foreground">Carregando…</li>
            ) : cargos.length === 0 ? (
              <li className="py-6 text-center text-sm text-muted-foreground">Nenhum cargo ainda.</li>
            ) : (
              cargos.map((c) => (
                <li key={c.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5">
                  {emEdicao?.id === c.id ? (
                    <>
                      <Input
                        value={emEdicao.nome}
                        onChange={(e) => setEmEdicao({ id: c.id, nome: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') salvarNome(); if (e.key === 'Escape') setEmEdicao(null); }}
                        maxLength={60}
                        autoFocus
                        // Pedido da dona, 16/10/2026: obrigatório vazio fica com a
                        // borda vermelha e o salvar só libera preenchido.
                        className={cn('h-8', !emEdicao.nome.trim() && '!border-destructive')}
                      />
                      <button type="button" onClick={salvarNome}
                        disabled={!emEdicao.nome.trim()}
                        title={!emEdicao.nome.trim() ? 'Preencha os campos com borda vermelha' : 'Salvar'}
                        className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40">
                        <Check className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setEmEdicao(null)} title="Cancelar"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted">
                        <X className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{c.nome}</span>
                      <button type="button" onClick={() => setEmEdicao({ id: c.id, nome: c.nome })} title="Renomear"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setExcluir(c)} title="Excluir cargo"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </li>
              ))
            )}
          </ul>

          <DialogFooter>
            <Button variant="ghost" onClick={onFechar}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title="Excluir cargo"
        description={`"${excluir?.nome}" sai da lista. Quem estava neste cargo continua na equipe, só fica sem cargo.`}
        confirmLabel="Excluir"
        onConfirm={confirmarExclusao}
      />
    </>
  );
}
