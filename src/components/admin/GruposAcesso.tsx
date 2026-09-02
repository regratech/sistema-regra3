// Grupos de acesso na visão do admin (aba de /admin).
//
// Aqui o administrador decide o que cada tipo de cliente enxerga: cria grupos
// ("Organização 2026" e quantas variações quiser) e marca as funcionalidades
// liberadas em cada um. "Todos" e "Nenhum" são de sistema — servem de extremos
// e não podem ser editados nem apagados.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  FUNCIONALIDADES_VISIVEIS, listarGrupos, excluirGrupo,
  getGruposDosUsuarios, type GrupoAcesso,
} from '@/lib/permissoes';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import GrupoAcessoDialog from '@/components/admin/GrupoAcessoDialog';
import InfoDica from '@/components/InfoDica';
import { ShieldCheck, Plus, Pencil, Trash2, Users, Lock } from 'lucide-react';

export default function GruposAcesso() {
  const qc = useQueryClient();
  const { data: grupos = [], isLoading } = useQuery({ queryKey: ['access-groups'], queryFn: listarGrupos });
  const { data: vinculos = {} } = useQuery({ queryKey: ['user-access-groups'], queryFn: getGruposDosUsuarios });

  const [dialogAberto, setDialogAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<GrupoAcesso | null>(null);
  const [excluir, setExcluir] = useState<GrupoAcesso | null>(null);

  // Quantos buffets estão em cada grupo (o grupo padrão recebe também quem
  // nunca foi classificado, mas esse total não dá para contar por aqui).
  const usoPorGrupo = useMemo(() => {
    const mapa: Record<string, number> = {};
    Object.values(vinculos).forEach((gid) => { mapa[gid] = (mapa[gid] ?? 0) + 1; });
    return mapa;
  }, [vinculos]);

  const abrirNovo = () => { setEmEdicao(null); setDialogAberto(true); };
  const abrirEdicao = (g: GrupoAcesso) => { setEmEdicao(g); setDialogAberto(true); };

  const confirmarExclusao = async () => {
    if (!excluir) return;
    try {
      await excluirGrupo(excluir.id);
      toast.success('Grupo excluído. Os usuários dele voltaram ao grupo padrão.');
      setExcluir(null);
      qc.invalidateQueries({ queryKey: ['access-groups'] });
      qc.invalidateQueries({ queryKey: ['user-access-groups'] });
      qc.invalidateQueries({ queryKey: ['acesso'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {/* A explicação da tela virou o "i" colado no título (padrão do
            sistema) — a aba não tem título próprio dentro deste componente. */}
        <h2 className="flex items-center gap-1.5 text-base font-semibold text-foreground">
          <ShieldCheck className="h-5 w-5 shrink-0 text-primary" />
          Grupos de acesso
          <InfoDica rotulo="Sobre os grupos de acesso">
            Cada grupo define <strong>o que o cliente enxerga</strong> no sistema. O grupo é do buffet:
            os membros da equipe herdam o grupo do dono e, dentro dele, o papel de cada um
            (leitura, editor, admin da equipe) continua valendo. Quem ainda não foi classificado
            entra no grupo padrão.
          </InfoDica>
        </h2>
        <Button onClick={abrirNovo} title="Novo grupo de acesso" className="shrink-0">
          <Plus className="h-4 w-4" /> Novo
        </Button>
      </div>

      {/* Mesma lista da aba "Usuários": tabela no desktop, com a descrição do
          grupo logo abaixo do nome. */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2.5">Grupo</th>
              <th className="hidden px-4 py-2.5 sm:table-cell">Funcionalidades liberadas</th>
              <th className="hidden whitespace-nowrap px-4 py-2.5 text-center md:table-cell">Usuários</th>
              <th className="px-4 py-2.5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <tr key={g.id} className="border-b border-border/60 align-top last:border-0">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    {g.is_system
                      ? <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      : <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />}
                    <span className="font-medium text-foreground">{g.name}</span>
                    {g.is_default && (
                      <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                        padrão
                      </span>
                    )}
                  </div>
                  {g.description && (
                    <p className="mt-0.5 max-w-md text-xs text-muted-foreground">{g.description}</p>
                  )}
                  {/* Em tela estreita a coluna de funcionalidades sai; as
                      etiquetas descem para cá, embaixo do nome do grupo. */}
                  <div className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden">
                    {g.features.length === 0 ? (
                      <span className="text-xs italic text-muted-foreground">Nenhuma funcionalidade liberada</span>
                    ) : (
                      FUNCIONALIDADES_VISIVEIS.filter((f) => g.features.includes(f.key)).map((f) => (
                        <span key={f.key} className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {f.label}
                        </span>
                      ))
                    )}
                  </div>
                </td>
                <td className="hidden px-4 py-3 sm:table-cell">
                  {g.features.length === 0 ? (
                    <span className="text-xs italic text-muted-foreground">Nenhuma funcionalidade liberada</span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {FUNCIONALIDADES_VISIVEIS.filter((f) => g.features.includes(f.key)).map((f) => (
                        <span key={f.key} className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {f.label}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="hidden px-4 py-3 text-center md:table-cell">
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground"
                    title={g.is_default ? 'Mais os buffets que ainda não foram classificados' : undefined}
                  >
                    <Users className="h-3 w-3" /> {usoPorGrupo[g.id] ?? 0}{g.is_default ? '+' : ''}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {g.is_system ? (
                      <span className="text-[11px] text-muted-foreground">grupo fixo</span>
                    ) : (
                      <>
                        <button type="button" onClick={() => abrirEdicao(g)} title="Editar grupo"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => setExcluir(g)} title="Excluir grupo"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        {grupos.length} grupo(s). O grupo padrão vale para todo buffet ainda não classificado.
      </p>

      <GrupoAcessoDialog
        open={dialogAberto}
        onOpenChange={setDialogAberto}
        grupo={emEdicao}
      />

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title="Excluir grupo de acesso"
        description={`Os usuários de "${excluir?.name ?? ''}" voltam para o grupo padrão. Deseja continuar?`}
        confirmLabel="Excluir"
        onConfirm={confirmarExclusao}
      />
    </div>
  );
}
