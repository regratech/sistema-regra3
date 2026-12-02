// /admin/encomendas: liga cada buffet do Regra+ à sua loja das Encomendas.
// Uma loja só pode estar ligada a UM buffet, então a loja que já é de outro
// buffet some das opções das demais linhas; a da própria linha continua lá.
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getAllOwners } from '@/lib/supabase-store';
import { desligarLoja, ligarLoja, listarVinculos, MENSAGEM_PADRAO } from '@/encomendas/dados/api';
import { esquecerALojaLigada } from '@/encomendas/dados/caixa-de-entrada';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica from '@/components/InfoDica';

const CHAVE_DONOS = ['encomendas', 'admin', 'donos'];
const CHAVE_VINCULOS = ['encomendas', 'admin', 'vinculos'];

export default function LojasDasEncomendas() {
  const qc = useQueryClient();
  const donos = useQuery({ queryKey: CHAVE_DONOS, queryFn: getAllOwners });
  const vinculos = useQuery({ queryKey: CHAVE_VINCULOS, queryFn: listarVinculos, retry: false });

  const trocar = useMutation({
    mutationFn: ({ donoId, lojaId }: { donoId: string; lojaId: string | null }) =>
      lojaId ? ligarLoja(donoId, lojaId) : desligarLoja(donoId),
    onError: (e) => toast.error((e as Error).message || MENSAGEM_PADRAO),
    onSettled: () => {
      // também na falha: sem a resposta, não dá para saber se o vínculo mudou
      esquecerALojaLigada(qc);
      return qc.invalidateQueries({ queryKey: CHAVE_VINCULOS });
    },
  });

  const lojas = vinculos.data?.lojas ?? [];
  const lojaDoDono = useMemo(
    () => new Map((vinculos.data?.vinculos ?? []).map((v) => [v.donoId, v.buffetId])),
    [vinculos.data],
  );
  const lojasEmUso = useMemo(() => new Set(lojaDoDono.values()), [lojaDoDono]);

  if (donos.isLoading || vinculos.isLoading) {
    return <p className="py-8 text-center text-sm text-muted-foreground">Carregando…</p>;
  }
  if (donos.isError || vinculos.isError) {
    const erro = (vinculos.error ?? donos.error) as Error | null;
    return <p className="py-8 text-center text-sm text-destructive">{erro?.message || MENSAGEM_PADRAO}</p>;
  }

  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2.5">Buffet</th>
              <th className="px-4 py-2.5">
                <span className="inline-flex items-center gap-1.5">
                  Loja
                  <InfoDica>
                    Escolha qual loja das Encomendas pertence a cada buffet. Uma loja só pode estar
                    ligada a um buffet. Para desligar, escolha &ldquo;Sem loja&rdquo;.
                  </InfoDica>
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {(donos.data ?? []).map((d) => {
              const atual = lojaDoDono.get(d.user_id);
              const opcoes = lojas
                .filter((l) => l.id === atual || !lojasEmUso.has(l.id))
                .map((l) => ({ value: l.id, label: l.nome }));
              return (
                <tr key={d.user_id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-2.5">
                    <div className="font-medium">{d.name}</div>
                    <div className="text-xs text-muted-foreground">{d.email}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <FiltroDropdown
                      opcoes={opcoes}
                      valores={atual ? [atual] : []}
                      onChange={(v) => trocar.mutate({ donoId: d.user_id, lojaId: v[0] ?? null })}
                      rotuloTodos="Sem loja"
                      manterEscolha
                      disabled={trocar.isPending}
                      className="w-full sm:w-64"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
