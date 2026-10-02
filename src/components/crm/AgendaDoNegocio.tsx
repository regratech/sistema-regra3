// A agenda de um negócio: a aba do diálogo do negócio.
//
// Em cima, a linha do próximo passo (a mesma do cartão do funil): negócio
// aberto sem nada pendente fica em vermelho, porque é negócio que esfria sem
// ninguém ver. Embaixo, os próximos compromissos pela data e o histórico, do
// mais recente, com o resultado de cada baixa.
//
// O clique segue o que o compromisso pede: pedido (solicitado) abre o
// formulário para confirmar ou ajustar; confirmado abre a baixa rápida; o que
// já passou abre o formulário só para ver. Quem não pode editar só vê.
//
// O cliente de degustação coletiva aparece como "Coletiva · sáb 03/10 14h",
// com as vagas dela enquanto ela ainda vem: é o que diz se cabe mais gente.
import { useCallback, useMemo, useState } from 'react';
import { CalendarClock, CalendarPlus, MapPin, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import { useCompromissosDoLead, useDegustacao, useLeads, useNomesUsuarios, useUsuarios } from '@/hooks/use-crm';
import { faseDaEtapa } from '@/lib/crm';
import {
  CLASSIFICACOES, SEQUENCIAS_FOLLOW_UP, STATUS_COMPROMISSO, diaFalado, ehDaColetiva, estaPendente,
  ehPresencial, hojeEmBrasilia, horaFalada, partesDeBrasilia, primeiroNome, rotuloMeio,
  rotuloProximoPasso, rotuloTipo, tipoDoCompromisso, vagasFaladas, type Compromisso,
} from '@/lib/agenda';
import CompromissoForm from './CompromissoForm';
import BaixaRapida from './BaixaRapida';

// A leitura comercial como temperatura, na paleta R3: terracota no quente,
// dourado no morno, petróleo no frio. Quente é boa notícia: não usa o
// vermelho, que no app quer dizer atraso ou erro.
const COR_CLASSIFICACAO: Record<string, string> = {
  quente: 'bg-terracota/10 text-terracota',
  morno: 'bg-primary/10 text-primary',
  frio: 'bg-petrol/10 text-petrol',
};

const instante = (iso: string) => new Date(iso).getTime();

/**
 * "Follow up 2" quando o follow up tem sequência; "Coletiva" para o cliente de
 * uma degustação coletiva (o curto da agenda); senão o nome do tipo.
 */
function nomeDoTipo(c: Compromisso): string {
  if (c.tipo === 'follow_up' && c.follow_up_seq) {
    return SEQUENCIAS_FOLLOW_UP.find((s) => s.value === c.follow_up_seq)?.label ?? rotuloTipo(c.tipo);
  }
  if (ehDaColetiva(c)) return tipoDoCompromisso(c.tipo)?.curto ?? rotuloTipo(c.tipo);
  return rotuloTipo(c.tipo);
}

/** "sex 02/10 10h", com o ano quando não é o deste ano (o histórico vai longe). */
function quando(c: Compromisso, hoje: string): string {
  const { data, hora } = partesDeBrasilia(c.inicio);
  const dia = diaFalado(data, hoje);
  const perto = dia === 'hoje' || dia === 'amanhã' || dia === 'ontem';
  const comAno = !perto && data.slice(0, 4) !== hoje.slice(0, 4) ? `${dia}/${data.slice(0, 4)}` : dia;
  return `${comAno} ${horaFalada(hora)}`;
}

export default function AgendaDoNegocio({
  leadId, empresaId, podeEditar,
}: {
  leadId: string;
  empresaId: string;
  podeEditar: boolean;
}) {
  const { data: lista, isLoading, isError } = useCompromissosDoLead(leadId);
  const { data: leads } = useLeads();
  const { data: usuarios } = useUsuarios(empresaId);
  // Para exibir o nome também de quem não tem login.
  const { data: nomesDaEquipe } = useNomesUsuarios();

  // O item fica guardado depois de fechar: o diálogo some com a animação sem
  // trocar de conteúdo no meio do caminho.
  const [form, setForm] = useState<{ aberto: boolean; item: Compromisso | null }>({ aberto: false, item: null });
  const [baixa, setBaixa] = useState<Compromisso | null>(null);

  const nomeDoUsuario = useCallback(
    (id: string | null) => (id
      ? usuarios?.find((u) => u.id === id)?.nome ?? nomesDaEquipe?.find((u) => u.id === id)?.nome ?? ''
      : ''),
    [usuarios, nomesDaEquipe],
  );

  const lead = leads?.find((l) => l.id === leadId);
  // A etapa vem do quadro; sem ele (lista ainda carregando), da junção do compromisso.
  const etapa = lead?.etapa_funil ?? lista?.find((c) => c.lead)?.lead?.etapa_funil ?? null;
  const fase = etapa ? faseDaEtapa(etapa) : undefined;
  const negocioAberto = fase !== 'ganho' && fase !== 'perda';

  const hoje = hojeEmBrasilia();

  const { proximos, historico } = useMemo(() => {
    const todos = lista ?? [];
    return {
      // Pendentes pela data, do mais cedo: o primeiro é o próximo passo (a mesma
      // regra da view crm_proximo_compromisso, que o cartão do funil lê).
      proximos: todos.filter((c) => estaPendente(c.status))
        .sort((a, b) => instante(a.inicio) - instante(b.inicio)),
      historico: todos.filter((c) => !estaPendente(c.status))
        .sort((a, b) => instante(b.inicio) - instante(a.inicio)),
    };
  }, [lista]);

  const proximo = proximos[0] ?? null;
  // Pendente que já passou sem baixa: é o lead esquecido, como no cartão do funil.
  const atrasado = !!proximo && instante(proximo.inicio) < Date.now();

  const abrirForm = (item: Compromisso | null) => setForm({ aberto: true, item });

  const abrirPendente = (c: Compromisso) => {
    if (!podeEditar) { abrirForm(c); return; }
    if (c.status === 'confirmado') setBaixa(c);
    else abrirForm(c);
  };

  // cliente_id vai junto para o formulário já nascer com o "com quem" do negócio.
  const inicial = useMemo<Partial<Compromisso>>(
    () => (lead?.cliente_id ? { lead_id: leadId, cliente_id: lead.cliente_id } : { lead_id: leadId }),
    [leadId, lead?.cliente_id],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" />
          {isLoading ? (
            <span className="text-[13px] text-muted-foreground">Carregando…</span>
          ) : proximo ? (
            <p className="min-w-0 text-[13.5px]">
              <span className={atrasado ? 'font-semibold text-destructive' : 'text-muted-foreground'}>
                {atrasado ? 'Próximo passo atrasado: ' : 'Próximo passo: '}
              </span>
              <span className={cn('font-medium', atrasado ? 'text-destructive' : 'text-foreground')}>
                {rotuloProximoPasso(proximo, nomeDoUsuario(proximo.responsavel_usuario_id), hoje)}
              </span>
            </p>
          ) : negocioAberto ? (
            <p className="text-[13.5px] text-muted-foreground">Nada na agenda</p>
          ) : (
            <p className="text-[13.5px] text-muted-foreground">Nenhum compromisso pendente</p>
          )}
          <InfoDica rotulo="Sobre o próximo passo" compacto>
            Todo negócio aberto precisa de um compromisso marcado: é o que aparece no cartão do funil.
            Ao dar baixa num compromisso realizado, o sistema pede o próximo.
          </InfoDica>
        </div>
        {podeEditar && (
          <Button
            type="button"
            className="h-11 shrink-0 sm:h-9"
            onClick={() => abrirForm(null)}
          >
            <CalendarPlus /> Novo compromisso
          </Button>
        )}
      </div>

      {isError ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
          Não foi possível carregar a agenda deste negócio.
        </p>
      ) : isLoading ? (
        <div className="flex min-h-[120px] items-center justify-center">
          <div className="h-5 w-5 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : !proximos.length && !historico.length ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
          Nenhum compromisso neste negócio ainda.
        </p>
      ) : (
        <>
          {proximos.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[12.5px] font-semibold text-muted-foreground">Próximos ({proximos.length})</h3>
              <ul className="space-y-1.5" aria-label="Próximos compromissos">
                {proximos.map((c) => (
                  <Linha
                    key={c.id}
                    c={c}
                    hoje={hoje}
                    nomeDoUsuario={nomeDoUsuario}
                    onClick={() => abrirPendente(c)}
                    // Confirmado abre a baixa; o lápis é para mudar o resto (horário, quem vai).
                    onEditar={podeEditar && c.status === 'confirmado' ? () => abrirForm(c) : undefined}
                  />
                ))}
              </ul>
            </div>
          )}

          {historico.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[12.5px] font-semibold text-muted-foreground">Histórico ({historico.length})</h3>
              <ul className="space-y-1.5" aria-label="Histórico de compromissos">
                {historico.map((c) => (
                  <Linha key={c.id} c={c} hoje={hoje} nomeDoUsuario={nomeDoUsuario} onClick={() => abrirForm(c)} />
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <CompromissoForm
        aberto={form.aberto}
        onFechar={() => setForm((f) => ({ ...f, aberto: false }))}
        compromisso={form.item}
        inicial={form.item ? undefined : inicial}
        empresaId={empresaId}
      />
      <BaixaRapida
        compromisso={baixa}
        onFechar={() => setBaixa(null)}
        nomeDoUsuario={nomeDoUsuario}
        onEditar={(c) => { setBaixa(null); abrirForm(c); }}
      />
    </div>
  );
}

function Linha({
  c, hoje, nomeDoUsuario, onClick, onEditar,
}: {
  c: Compromisso;
  hoje: string;
  nomeDoUsuario: (id: string | null) => string;
  onClick: () => void;
  onEditar?: () => void;
}) {
  const tipo = tipoDoCompromisso(c.tipo);
  const status = STATUS_COMPROMISSO.find((s) => s.value === c.status);
  const pendente = estaPendente(c.status);
  // Mesma régua da tela Hoje: atrasado é o confirmado de um dia que já passou.
  const atrasado = c.status === 'confirmado' && partesDeBrasilia(c.inicio).data < hoje;
  const cancelado = c.status === 'cancelado';
  const responsavel = primeiroNome(nomeDoUsuario(c.responsavel_usuario_id));
  const classificacao = CLASSIFICACOES.find((x) => x.value === c.classificacao);
  // As vagas da coletiva só interessam enquanto ela vem; a do histórico não é lida.
  const { data: degustacao } = useDegustacao(ehDaColetiva(c) && pendente ? c.degustacao_id : null);
  const vagas = degustacao && degustacao.id === c.degustacao_id ? vagasFaladas(degustacao) : null;
  const detalhe = [rotuloMeio(c.meio), c.local && ehPresencial(c.meio) ? c.local : null, responsavel, vagas]
    .filter(Boolean).join(' · ');

  return (
    <li className="flex items-stretch gap-1.5">
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'flex min-h-[44px] min-w-0 flex-1 items-start gap-2.5 rounded-lg border bg-card px-3 py-2 text-left transition-colors hover:bg-muted/40',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
          c.status === 'solicitado' ? 'border-dashed border-foreground/40' : 'border-border',
          !pendente && 'bg-muted/10',
        )}
      >
        <span aria-hidden className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', tipo?.cor ?? 'bg-muted-foreground/45')} />
        <span className="min-w-0 flex-1">
          <span className={cn('flex min-w-0 items-center gap-1 text-[13.5px] font-medium text-foreground', cancelado && 'line-through')}>
            <span className="truncate">{nomeDoTipo(c)} · {quando(c, hoje)}</span>
            {ehPresencial(c.meio) && <MapPin aria-label="Presencial" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
          </span>
          {detalhe && <span className="block truncate text-[12.5px] text-muted-foreground">{detalhe}</span>}
          {!pendente && c.resultado && (
            <span className="mt-0.5 block whitespace-pre-line text-[12.5px] text-foreground/80">{c.resultado}</span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {atrasado ? (
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11.5px] font-medium text-destructive">Atrasado</span>
          ) : status && (
            <span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-medium', status.cor)}>{status.label}</span>
          )}
          {classificacao && (
            <span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-medium', COR_CLASSIFICACAO[classificacao.value])}>
              {classificacao.label}
            </span>
          )}
        </span>
      </button>
      {onEditar && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-auto min-h-[44px] w-11 shrink-0"
          aria-label={`Editar ${nomeDoTipo(c)} de ${quando(c, hoje)}`}
          title="Editar"
          onClick={onEditar}
        >
          <Pencil />
        </Button>
      )}
    </li>
  );
}
