// "Em exclusão": os buffets marcados para apagar, abaixo da lista de usuários.
//
// Decisão do dono (07/10/2026): excluir bloqueia na hora e apaga de vez em 30
// dias, sozinho (rotina agendada). Até lá o admin desfaz aqui e o buffet volta
// ativo, com a equipe, como estava. Quando a rotina já começou a apagar
// ("Apagando"), não há mais volta e o botão some.
import { RotateCcw, Users } from 'lucide-react';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { diaEmTexto, type BuffetSituacao } from '@/lib/buffet-situacao';

interface Props {
  buffets: BuffetSituacao[];
  /** A busca do topo da tela: filtra por nome e e-mail. */
  busca: string;
  onDesfazer: (b: BuffetSituacao) => void;
}

export default function BuffetsEmExclusao({ buffets, busca, onDesfazer }: Props) {
  const q = busca.trim().toLowerCase();
  const visiveis = buffets
    .filter((b) => b.situacao === 'em_exclusao')
    .filter((b) => !q || (b.nome ?? '').toLowerCase().includes(q) || (b.email ?? '').toLowerCase().includes(q));
  if (visiveis.length === 0) return null;

  return (
    <section className="mt-6" aria-label="Em exclusão">
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground">
        Em exclusão
        <InfoDica rotulo="Sobre: em exclusão">
          Buffets bloqueados que serão apagados de vez na data indicada. Desfazer devolve o buffet ativo, com a
          equipe, como estava.
        </InfoDica>
      </h2>
      <ul className="overflow-hidden rounded-xl border border-border">
        {visiveis.map((b) => (
          <li key={b.owner_id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/60 px-4 py-3 last:border-0">
            <div className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">{b.nome || b.email || 'Sem nome'}</span>
              {b.email && <span className="block truncate text-xs text-muted-foreground">{b.email}</span>}
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground"
              title="Membros da equipe">
              <Users className="h-3 w-3" /> {b.membros}
            </span>
            {b.apagado_em ? (
              <span className="shrink-0 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[11px] font-semibold text-destructive">
                Apagando
              </span>
            ) : (
              <>
                <span className="shrink-0 whitespace-nowrap text-xs font-medium text-warning">
                  Apaga em {diaEmTexto(b.apagar_em)}
                </span>
                <Button variant="outline" size="sm" className="shrink-0" onClick={() => onDesfazer(b)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Desfazer
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
