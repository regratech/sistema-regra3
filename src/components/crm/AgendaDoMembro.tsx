// A linha "Agenda" na ficha do membro (Minha equipe).
//
// Pedido da dona, 19/10/2026: "coloca uma opção de ligar agenda, porque vamos
// pedir para o agente verificar a agenda dos nossos funcionários que estão
// disponíveis". O interruptor liga a agenda para o agente e "Horários livres"
// abre os dias e horários da pessoa.
//
// A agenda é da pessoa do Comercial (public.usuario), e a ficha é do membro da
// equipe do calendário (calendario.members): a ponte é usuario.member_id.
// Membro que ainda não tem pessoa no Comercial (nunca entrou) não tem agenda.
//
// Grava na hora, como o acesso e o nível das conversas da mesma ficha.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarClock } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import InfoDica from '@/components/InfoDica';
import DisponibilidadeDialog from './DisponibilidadeDialog';
import { useDisponibilidade, usePessoaDoMembro, invalidarDisponibilidade } from '@/hooks/use-disponibilidade';
import { DURACAO_PADRAO, INTERVALO_PADRAO, salvarDisponibilidade } from '@/lib/disponibilidade';

export default function AgendaDoMembro({ memberId }: { memberId: string }) {
  const qc = useQueryClient();
  const { data: pessoa, isLoading } = usePessoaDoMembro(memberId);
  const { data: disponibilidade } = useDisponibilidade(pessoa?.id);
  const [aberto, setAberto] = useState<{ ligar: boolean } | null>(null);
  const [gravando, setGravando] = useState(false);
  // O valor escolhido aparece na hora; se o banco recusar, volta ao gravado.
  const [escolhido, setEscolhido] = useState<boolean | null>(null);

  if (isLoading) return null;

  const rotulo = (
    <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
      Agenda
      <InfoDica compacto rotulo="Sobre a agenda do membro">
        Ligada, o agente do WhatsApp pode sugerir aos clientes um dia e um horário com esta pessoa, dentro dos
        horários livres dela e sem bater com o que já está marcado. Fora desses horários a agenda dela fica
        trancada em cinza. A própria pessoa também pode mudar na Agenda ou em Meus dados.
      </InfoDica>
    </span>
  );

  if (!pessoa) {
    return (
      <div className="flex items-center justify-between gap-3 px-3 py-2.5">
        {rotulo}
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          Sem agenda
          <InfoDica compacto rotulo="Por que este membro não tem agenda">
            A agenda nasce no primeiro acesso do membro ao Comercial. Depois disso dá para ligar aqui.
          </InfoDica>
        </span>
      </div>
    );
  }

  const ligada = escolhido ?? !!disponibilidade?.agenda_ligada;

  const alternar = async (ligar: boolean) => {
    // Ligar sem horário nenhum salvo abre os horários: agenda ligada sem
    // horário livre não daria ao agente nada para sugerir.
    if (ligar && !disponibilidade?.horarios.length) { setAberto({ ligar: true }); return; }
    setEscolhido(ligar);
    setGravando(true);
    try {
      await salvarDisponibilidade(pessoa.id, {
        agenda_ligada: ligar,
        horarios: disponibilidade?.horarios ?? [],
        duracao_min: disponibilidade?.duracao_min ?? DURACAO_PADRAO,
        intervalo_min: disponibilidade?.intervalo_min ?? INTERVALO_PADRAO,
      }, pessoa.empresa_id);
      toast.success(ligar ? 'Agenda ligada para o agente' : 'Agenda desligada para o agente');
    } catch (e) {
      toast.error('Não foi possível mudar a agenda', { description: (e as Error)?.message });
    } finally {
      await invalidarDisponibilidade(qc);
      setEscolhido(null);
      setGravando(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5" data-agenda-do-membro={pessoa.id}>
      {rotulo}
      <span className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAberto({ ligar: false })}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          <CalendarClock className="h-3.5 w-3.5" /> Horários livres
        </button>
        <Switch
          checked={ligada}
          disabled={gravando}
          aria-label="Agenda ligada para o agente"
          onCheckedChange={(v) => void alternar(v)}
          className="shrink-0 data-[state=checked]:bg-success"
        />
      </span>
      <DisponibilidadeDialog
        usuarioId={aberto ? pessoa.id : null}
        nome={pessoa.nome}
        empresaId={pessoa.empresa_id}
        ligarAoAbrir={aberto?.ligar}
        onFechar={() => setAberto(null)}
      />
    </div>
  );
}
