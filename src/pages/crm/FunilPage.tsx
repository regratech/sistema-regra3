// Funil de vendas em kanban.
// Arrastar e soltar no desktop (drag and drop nativo) e no celular (arrasto
// por toque, em use-arrastar-toque) — sem dependência nova em nenhum dos dois.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { KanbanSquare, Plus, Clock, Users2, CalendarDays, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Campo, Selecao, Texto, Vazio } from '@/components/crm/Campos';
import LeadForm from '@/components/crm/LeadForm';
import { abaDoCampo, type AbaLead } from '@/components/crm/abas-do-negocio';
import { useFichasDaColeta, useLeads } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { useSetCrmFiltros } from '@/contexts/CrmFiltrosContext';
import { moverLead } from '@/lib/crm-store';
import { donoDaEmpresa, leadTemOperacao, type Operacao } from '@/lib/operacoes-store';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import ReceitaFormDialog, { type ReceitaInicial } from '@/components/financeiro/ReceitaFormDialog';
import { useAcesso } from '@/hooks/use-acesso';
import {
  ETAPAS_FUNIL, MOTIVOS_PERDA, coletaFaltando, diasDesde, etapaExigeColeta, formatBRL, formatData,
  type EtapaFunil, type FichaDaColeta, type Lead,
} from '@/lib/crm';
import { cn } from '@/lib/utils';
import { useArrastarToque } from '@/hooks/use-arrastar-toque';
import CampoBusca from '@/components/CampoBusca';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';

// Depois destes dias sem andar, o cartão acende: em buffet a maior parte das
// vendas perdidas morre de esquecimento, não de preço.
const DIAS_ALERTA = 7;

// dd/MM/aa: no cartão estreito do celular o ano de quatro dígitos rouba o
// espaço do número de convidados. No desktop segue a data inteira.
const dataCurta = (v: string | null | undefined) =>
  formatData(v).replace(/\/(\d{2})(\d{2})$/, '/$2');
const ETAPAS_FINAIS: EtapaFunil[] = ['fechado', 'perdido'];

const semAcento = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

export default function FunilPage() {
  const qc = useQueryClient();
  const { podeEditar, podeCriar, ehMeu, nomeDoBuffet, empresaAlvo } = useEscopo();
  const { data: leads, isLoading } = useLeads();
  // Sem o módulo Operações liberado, o convite não aparece — mandaria o usuário
  // para uma tela que ele não pode abrir.
  const { pode: podeFuncionalidade } = useAcesso();
  const podeOperacoes = podeFuncionalidade('operacoes');
  const podeFinanceiro = podeFuncionalidade('financeiro');
  const { data: donoDoBuffet = null } = useQuery({
    queryKey: ['dono-do-buffet', empresaAlvo],
    enabled: !!empresaAlvo && podeOperacoes,
    queryFn: () => donoDaEmpresa(empresaAlvo!),
  });

  const [busca, setBusca] = useEstadoPersistente('crm.funil.busca', '');
  // Data ENTRE duas datas, como nas outras telas. Filtra pela DATA DESEJADA do
  // evento: é a pergunta que se faz no funil ("o que tenho para dezembro?").
  const [periodo, setPeriodo] = useEstadoPersistente<Periodo>('crm.funil.periodo', PERIODO_VAZIO);
  const [form, setForm] = useState<{ aberto: boolean; lead: Lead | null; aba?: AbaLead }>({ aberto: false, lead: null });
  // O que ainda falta na ficha de cada negócio. Consulta enxuta (5 colunas):
  // é ela que faz o cartão avisar e o arrasto parar antes de ir ao banco.
  const { data: fichas } = useFichasDaColeta();
  const faltandoPorLead = useMemo(() => {
    const m = new Map<string, string[]>();
    // Enquanto as fichas não chegam, o mapa fica VAZIO de propósito: com ele
    // meio pronto o quadro cobraria campos que já estão preenchidos e barraria
    // um arrasto legítimo. Nesse intervalo quem decide é o banco, que tem o
    // dado certo e devolve o motivo.
    if (!fichas) return m;
    const porId = new Map<string, FichaDaColeta>(fichas.map((x) => [x.lead_id, x]));
    (leads ?? []).forEach((l) => {
      if (l.etapa_funil !== 'novo') return;
      m.set(l.id, coletaFaltando(l, porId.get(l.id)));
    });
    return m;
  }, [leads, fichas]);
  // Negócio que o time tentou mover sem a ficha pronta.
  const [coletaPendente, setColetaPendente] = useState<{ lead: Lead; faltando: string[] } | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<EtapaFunil | null>(null);
  const [perda, setPerda] = useState<{ leadId: string; motivo: string } | null>(null);
  // Operação nascendo de um negócio fechado (null = ninguém pediu).
  const [novaOperacao, setNovaOperacao] =
    useState<React.ComponentProps<typeof OperacaoFormDialog>['inicial']>(null);
  // Faturamento nascendo da MESMA venda, logo depois da operação (ver
  // ofereceFaturamento). null = nada a lançar agora.
  const [novoFaturamento, setNovoFaturamento] = useState<ReceitaInicial | null>(null);

  // Busca por cliente, título, local ou tipo de evento. O funil vira uma tela
  // longa com o tempo: sem busca, achar um negócio é rolar cinco colunas.
  const visiveis = useMemo(() => {
    const t = busca.trim();
    const alvo = semAcento(t);
    return (leads ?? []).filter((l) => {
      // Com período marcado, negócio sem data desejada fica de fora: não dá
      // para afirmar que ele cai no intervalo perguntado.
      if (periodo.de) {
        const d = l.data_desejada?.slice(0, 10);
        if (!d || d < periodo.de || d > (periodo.ate || periodo.de)) return false;
      }
      if (!t) return true;
      return [l.cliente?.nome, l.titulo, l.local_evento, l.tipo_evento?.nome]
        .some((campo) => campo && semAcento(campo).includes(alvo));
    });
  }, [leads, busca, periodo]);

  const porEtapa = useMemo(() => {
    const mapa = new Map<EtapaFunil, Lead[]>();
    ETAPAS_FUNIL.forEach((e) => mapa.set(e.value, []));
    visiveis.forEach((l) => mapa.get(l.etapa_funil)?.push(l));
    return mapa;
  }, [visiveis]);

  async function mover(leadId: string, etapa: EtapaFunil, motivo?: string) {
    try {
      await moverLead(leadId, etapa, motivo);
      qc.invalidateQueries({ queryKey: ['crm', 'leads'] });
      if (etapa === 'fechado') {
        const lead = (leads ?? []).find((l) => l.id === leadId);
        if (lead) ofereceOperacao(lead);
      }
    } catch (e) {
      toast.error('Não foi possível mover o cartão', { description: (e as Error).message });
    }
  }

  /**
   * Negócio fechado é o fim da venda e o começo de DUAS execuções ao mesmo
   * tempo: a operação (o checklist do evento) e o financeiro (sinal, parcelas,
   * cobrança — que não esperam a festa acontecer). Em vez de o usuário
   * redigitar cliente, valor, data e local em Operações, o convite aparece aqui
   * com tudo preenchido — ele só confere e escolhe o tipo (que define o
   * checklist). Salvou a operação, o faturamento abre em seguida
   * (ofereceFaturamento).
   *
   * É convite, não automatismo: nem todo negócio fechado vira operação na hora,
   * e criar sozinho encheria a agenda de gente que ainda não quer isso lá.
   */
  function ofereceOperacao(lead: Lead) {
    if (!podeOperacoes) return;
    toast.success('Negócio fechado! 🎉', {
      // A promessa do faturamento só aparece quando ele PODE acontecer — a
      // mesma guarda de ofereceFaturamento. Sem empresaAlvo (admin vendo
      // "todos os buffets") o encadeamento não roda, e prometer seria mentir.
      description: podeFinanceiro && empresaAlvo
        ? 'Quer já abrir a operação? O faturamento vem em seguida: execução e cobrança começam juntas.'
        : 'Quer já abrir a operação para executar este evento?',
      duration: 12_000,
      action: {
        label: 'Criar operação',
        onClick: () => setNovaOperacao({
          lead_id: lead.id,
          cliente_id: lead.cliente_id,
          cliente_nome: lead.cliente?.nome ?? '',
          name: lead.titulo || lead.cliente?.nome || '',
          titulo_negocio: lead.titulo ?? '',
          event_date: lead.data_desejada ?? '',
          convidados: lead.pax_estimado,
          valor_proposta: lead.valor_estimado,
          local_evento: lead.local_evento ?? '',
        }),
      },
    });
  }

  /**
   * A OUTRA metade do negócio fechado: o evento vai para a Operação e para o
   * Financeiro AO MESMO TEMPO. Enquanto a equipe executa o checklist, o
   * financeiro cuida do dinheiro — o sinal e as primeiras parcelas entram muito
   * antes de o evento acontecer, e esperar a operação "concluir" era atrasar a
   * cobrança em meses.
   *
   * Abre o lançamento já preenchido (cliente, valor fechado, data) assim que a
   * operação nasce do funil. Fechar sem salvar não perde nada: o evento fica na
   * bandeja "A faturar" do Financeiro até alguém lançar.
   */
  function ofereceFaturamento(op: Operacao) {
    if (!podeFinanceiro || !podeEditar || !empresaAlvo) return;
    setNovoFaturamento({
      descricao: op.name,
      cliente_id: op.cliente_id,
      cliente_nome: op.cliente_nome ?? '',
      operacao_id: op.id,
      valor_operacao: op.valor_proposta != null ? Number(op.valor_proposta) : null,
      data_evento: op.event_date,
    });
  }

  function soltar(etapa: EtapaFunil) {
    const id = arrastando;
    setArrastando(null);
    setSobre(null);
    if (id) soltarLead(id, etapa);
  }

  // Mesmo destino para o mouse (drag nativo) e para o dedo (use-arrastar-toque).
  async function soltarLead(id: string, etapa: EtapaFunil) {
    const lead = (leads ?? []).find((l) => l.id === id);
    if (!lead || lead.etapa_funil === etapa) return;

    /*
      FECHADO COM OPERAÇÃO NÃO VOLTA. Enquanto o negócio está só na bandeja
      "Do funil", desfazer o fechamento é barato — ninguém começou nada e o
      cartão sai dali sozinho. Com a operação criada, já há checklist andando
      e faturamento pendurado: voltar deixaria um "negócio em negociação" com
      evento em execução, e ninguém saberia qual dos dois vale. O caminho
      certo é excluir a operação primeiro (isso apaga o faturamento junto e
      solta este bloqueio).
    */
    if (lead.etapa_funil === 'fechado') {
      try {
        if (await leadTemOperacao(id)) {
          toast.error('Este negócio já está em execução', {
            description:
              'Ele virou operação (e entrou no financeiro). Para desfazer o fechamento, exclua a operação primeiro. O faturamento dela sai junto.',
          });
          return;
        }
      } catch {
        // Sem como conferir, não solta: melhor travar um arrasto do que
        // desfazer um fechamento que já tem trabalho em cima.
        toast.error('Não foi possível conferir se o negócio já virou operação');
        return;
      }
    }

    /*
      NOVO LEAD SÓ ANDA COM A FICHA FEITA. A coleta do primeiro contato é o que
      permite orçar sem voltar a ligar para o cliente, e um lead que anda sem
      ela leva o buraco junto: a proposta sai errada e a cozinha descobre a
      restrição alimentar na véspera. O banco recusa de qualquer jeito
      (public.lead_exige_coleta); aqui a recusa vira o caminho para preencher.
      Perder o negócio nunca depende de ficha.
    */
    if (etapaExigeColeta(lead.etapa_funil, etapa)) {
      const faltando = faltandoPorLead.get(id) ?? [];
      if (faltando.length > 0) {
        setColetaPendente({ lead, faltando });
        return;
      }
    }

    // Perder um lead sem motivo padronizado é perder também o relatório.
    if (etapa === 'perdido') {
      setPerda({ leadId: id, motivo: '' });
      return;
    }
    mover(id, etapa);
  }

  // Arrastar com o DEDO: o `draggable` do HTML só responde a mouse.
  const arrastoToque = useArrastarToque((id, coluna) => soltarLead(id, coluna as EtapaFunil), podeEditar);

  // Contagem e ação moram no cabeçalho fixo do módulo. Precisa vir antes do
  // `return` de carregamento — hook não pode ficar atrás de condição.
  useSetCrmFiltros(
    {
      // `compacto`: é só uma contagem, cabe ao lado do seletor de buffet — no
      // celular a contagem, o buffet e o "+" ficam na MESMA linha, em vez de
      // gastar duas faixas de um cabeçalho que é fixo o tempo todo.
      compacto: true,
      busca: <CampoBusca value={busca} onChange={setBusca} placeholder="Buscar negócio" className="w-full" />,
      filtros: (
        <div className="flex min-w-0 items-center gap-2">
          {/* Data desejada ENTRE duas datas — no celular vira só o ícone. */}
          <FiltroPeriodo valor={periodo} onChange={setPeriodo} className="shrink-0" />
          {/* A contagem some no celular: quem tem 380px de tela precisa da
              busca, não do número — que aparece no topo de cada coluna. */}
          <p className="hidden shrink-0 truncate text-[12.5px] text-muted-foreground lg:block">
            {visiveis.length} negócio(s)
            {podeEditar && ' · arraste o cartão para mudar de etapa'}
          </p>
        </div>
      ),
      acao: podeCriar ? (
        <Button
          className="shrink-0 px-2.5 sm:px-4"
          title="Novo negócio"
          onClick={() => setForm({ aberto: true, lead: null })}
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Novo</span>
        </Button>
      ) : null,
    },
    [visiveis.length, busca, periodo, podeEditar, podeCriar]
  );

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!visiveis.length ? (
        <Vazio
          icone={KanbanSquare}
          titulo={busca.trim() ? 'Nenhum negócio encontrado' : 'Funil vazio'}
          descricao={busca.trim()
            ? `Nada casa com “${busca.trim()}”. A busca olha cliente, título, local e tipo de evento.`
            : 'Cada pedido de orçamento vira um cartão aqui. É assim que nenhum lead fica perdido no WhatsApp pessoal do vendedor.'}
          acao={
            busca.trim() ? (
              <Button variant="ghost" onClick={() => setBusca('')}>Limpar a busca</Button>
            ) : podeCriar ? (
              <Button onClick={() => setForm({ aberto: true, lead: null })}>
                <Plus className="mr-1.5 h-4 w-4" /> Criar o primeiro
              </Button>
            ) : null
          }
        />
      ) : (
        // Mesmo mini kanban das Próximas Ações: no celular a faixa sangra até
        // a borda (-mx-4 px-4) e encaixa coluna a coluna; do `sm:` para cima
        // volta às colunas largas de sempre.
        <div data-faixa-kanban className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-3 sm:mx-0 sm:gap-3 sm:px-0">
          {ETAPAS_FUNIL.map((etapa) => {
            const itens = porEtapa.get(etapa.value) ?? [];
            const total = itens.reduce((s, l) => s + (l.valor_estimado ?? 0), 0);
            return (
              <section
                key={etapa.value}
                // `data-coluna`: por onde o arrasto com o DEDO descobre em que
                // etapa o cartão foi solto (ver use-arrastar-toque).
                data-coluna={etapa.value}
                onDragOver={(e) => { if (arrastando) { e.preventDefault(); setSobre(etapa.value); } }}
                onDragLeave={() => setSobre((s) => (s === etapa.value ? null : s))}
                onDrop={() => soltar(etapa.value)}
                className={cn(
                  'flex w-[152px] shrink-0 snap-start flex-col rounded-xl border bg-muted/20 transition-colors sm:w-[248px]',
                  sobre === etapa.value ? 'border-primary bg-primary/5' : 'border-border'
                )}
              >
                <header className="flex items-center gap-1.5 border-b border-border px-2 py-1.5 sm:gap-2 sm:px-3 sm:py-2.5">
                  <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full sm:h-2 sm:w-2', etapa.cor)} />
                  <h3 className="flex-1 truncate text-[11px] font-semibold text-foreground sm:text-[13px]">{etapa.label}</h3>
                  <span className="rounded-full bg-background px-1.5 text-[10px] text-muted-foreground sm:text-[11.5px]">
                    {itens.length}
                  </span>
                </header>

                {total > 0 && (
                  <p className="px-2 pt-1.5 text-[10px] font-semibold text-foreground/70 sm:px-3 sm:pt-2 sm:text-[11.5px]" title="Valor somado dos negócios desta etapa">{formatBRL(total)}</p>
                )}

                <div className="flex flex-1 flex-col gap-1.5 p-1.5 sm:gap-2 sm:p-2">
                  {itens.map((l) => (
                    <Cartao
                      key={l.id}
                      lead={l}
                      buffet={ehMeu ? null : nomeDoBuffet(l.empresa_id)}
                      arrastavel={podeEditar}
                      onArrastar={() => setArrastando(l.id)}
                      onSoltar={() => setArrastando(null)}
                      propsToque={podeEditar ? arrastoToque.props(l.id) : {}}
                      acabouDeArrastar={arrastoToque.acabouDeArrastar}
                      faltando={faltandoPorLead.get(l.id)}
                      onAbrir={() => setForm({ aberto: true, lead: l })}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <LeadForm
        aberto={form.aberto}
        lead={form.lead}
        abaInicial={form.aba}
        onFechar={() => setForm({ aberto: false, lead: null })}
      />

      {/* Tentou mover um "Novo lead" sem a coleta feita: o aviso diz o que
          falta e abre a ficha na aba do primeiro campo. */}
      <Dialog open={!!coletaPendente} onOpenChange={(v) => !v && setColetaPendente(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Falta a ficha do primeiro contato</DialogTitle>
          </DialogHeader>
          <p className="text-[13.5px] text-muted-foreground">
            Antes de tirar{' '}
            <span className="font-semibold text-foreground">
              {coletaPendente?.lead.titulo || coletaPendente?.lead.cliente?.nome || 'este negócio'}
            </span>{' '}
            de Novo lead, preencha:
          </p>
          <ul className="space-y-1">
            {(coletaPendente?.faltando ?? []).map((campo) => (
              <li key={campo} className="flex items-center gap-2 text-[13.5px] font-medium text-foreground">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />{campo}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setColetaPendente(null)}>Agora não</Button>
            <Button
              onClick={() => {
                if (!coletaPendente) return;
                setForm({ aberto: true, lead: coletaPendente.lead, aba: abaDoCampo(coletaPendente.faltando[0]) });
                setColetaPendente(null);
              }}
            >
              Preencher agora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Venda → execução: a operação nasce do negócio fechado, já preenchida.
          Salvou, o faturamento abre em seguida — operação e financeiro recebem
          o evento juntos. */}
      <OperacaoFormDialog
        open={!!novaOperacao}
        onOpenChange={(v) => { if (!v) setNovaOperacao(null); }}
        operacao={null}
        buffetId={donoDoBuffet}
        inicial={novaOperacao}
        onSalvo={(op) => { setNovaOperacao(null); ofereceFaturamento(op); }}
      />

      {/* A mesma venda, do lado do dinheiro: parcelas e vencimentos. */}
      <ReceitaFormDialog
        open={!!novoFaturamento}
        onOpenChange={(v) => { if (!v) setNovoFaturamento(null); }}
        receita={null}
        inicial={novoFaturamento}
        empresaId={empresaAlvo}
        podeEditar={podeEditar}
      />

      <Dialog open={!!perda} onOpenChange={(v) => !v && setPerda(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Por que este negócio foi perdido?</DialogTitle></DialogHeader>
          <Campo label="Motivo *" dica="Se 'preço' domina em festa infantil mas não em casamento, o problema é posicionamento, não precificação.">
            <Selecao
              value={perda?.motivo ?? ''}
              onChange={(v) => setPerda((p) => (p ? { ...p, motivo: v } : p))}
              vazio="Escolha o motivo"
              options={MOTIVOS_PERDA.map((m) => ({ value: m, label: m }))}
            />
          </Campo>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPerda(null)}>Cancelar</Button>
            <Button
              disabled={!perda?.motivo}
              onClick={async () => {
                if (!perda?.motivo) return;
                await mover(perda.leadId, 'perdido', perda.motivo);
                setPerda(null);
              }}
            >
              Marcar como perdido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Cartao({
  lead, buffet, arrastavel, onArrastar, onSoltar, onAbrir, propsToque = {}, acabouDeArrastar,
  faltando = [],
}: {
  lead: Lead;
  buffet: string | null;
  /** Campos da ficha que faltam (só nos cartões de "Novo lead"). */
  faltando?: string[];
  arrastavel: boolean;
  onArrastar: () => void;
  onSoltar: () => void;
  onAbrir: () => void;
  /** Handlers do arrasto por toque (use-arrastar-toque). */
  propsToque?: Record<string, unknown>;
  /** Acabou de arrastar? Então o toque não era para abrir o lead. */
  acabouDeArrastar?: () => boolean;
}) {
  const parado = diasDesde(lead.etapa_alterada_em);
  const esquecido = parado >= DIAS_ALERTA && !ETAPAS_FINAIS.includes(lead.etapa_funil);

  return (
    <article
      draggable={arrastavel}
      onDragStart={onArrastar}
      onDragEnd={onSoltar}
      {...propsToque}
      // Soltar o cartão dispara um clique logo depois; sem isto, arrastar no
      // celular também abriria o formulário do lead.
      onClick={() => { if (!acabouDeArrastar?.()) onAbrir(); }}
      // TODO CARTÃO TEM A MESMA ALTURA, no celular e no desktop. Nada aqui
      // cresce sozinho: cada bloco ocupa um número FIXO de linhas (título 2,
      // cliente 1, valor 1, datas 1, extra 1) e nenhuma linha quebra. Antes o
      // tipo do evento pulava para a segunda linha em uns cartões e não em
      // outros, e o quadro ficava com cartões de alturas diferentes.
      className={cn(
        'cursor-pointer overflow-hidden rounded-lg border bg-background p-2 shadow-sm transition-shadow hover:shadow-md sm:p-2.5',
        esquecido ? 'border-amber-400' : 'border-border'
      )}
      title={[lead.titulo, lead.cliente?.nome, lead.tipo_evento?.nome].filter(Boolean).join(' · ') || undefined}
    >
      {buffet && (
        <p className="mb-1 h-[15px] truncate rounded bg-muted px-1.5 text-[9.5px] font-medium uppercase leading-[15px] tracking-wide text-muted-foreground sm:h-[17px] sm:text-[10.5px] sm:leading-[17px]">
          {buffet}
        </p>
      )}

      {/* QUEM / O QUÊ — duas linhas sempre: "Jantar de Posse ACABC" cortado
          em "Jantar de Posse AC…" não diz de que negócio se trata. */}
      <p className="line-clamp-2 h-[28px] text-[11.5px] font-semibold leading-[14px] text-foreground sm:h-[34px] sm:text-[13px] sm:leading-[17px]">
        {lead.titulo || lead.cliente?.nome || 'Sem título'}
      </p>
      {/* A linha do cliente ocupa o lugar dela mesmo vazia. */}
      <p className="h-[13px] truncate text-[10px] leading-[13px] text-muted-foreground sm:h-[16px] sm:text-[11.5px] sm:leading-[16px]">
        {lead.titulo && lead.cliente?.nome ? lead.cliente.nome : ' '}
      </p>

      {/* OS NÚMEROS, separados do texto por uma divisória: é aqui que o olho
          bate para comparar um cartão com o outro. */}
      <div className="mt-1.5 border-t border-border/60 pt-1.5">
        <div className="flex items-baseline justify-between gap-1">
          <span className="truncate text-[12px] font-bold leading-[16px] text-foreground sm:text-[13px] sm:leading-[18px]">
            {lead.valor_estimado != null ? formatBRL(lead.valor_estimado) : ''}
          </span>
          {/* Dias parados: discreto no normal, âmbar quando passou do ponto. */}
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-0.5 text-[10px] leading-[16px] sm:text-[11px] sm:leading-[18px]',
              esquecido ? 'font-semibold text-amber-600' : 'text-muted-foreground/70'
            )}
            title={`Parado há ${parado} dia(s) nesta etapa`}
          >
            <Clock className="h-3 w-3" />{parado}d
          </span>
        </div>

        {/* Data e convidados: uma linha, sem quebrar. */}
        <div className="mt-0.5 flex h-[14px] items-center gap-2 overflow-hidden text-[10px] leading-[14px] text-muted-foreground sm:h-[17px] sm:gap-x-2.5 sm:text-[11.5px] sm:leading-[17px]">
          {lead.data_desejada && (
            <span className="inline-flex shrink-0 items-center gap-1" title={`Data desejada: ${formatData(lead.data_desejada)}`}>
              <CalendarDays className="h-3 w-3 shrink-0" />
              <span className="sm:hidden">{dataCurta(lead.data_desejada)}</span>
              <span className="hidden sm:inline">{formatData(lead.data_desejada)}</span>
            </span>
          )}
          {lead.pax_estimado != null && (
            <span className="inline-flex shrink-0 items-center gap-1" title={`${lead.pax_estimado} convidado(s)`}>
              <Users2 className="h-3 w-3 shrink-0" />{lead.pax_estimado}
            </span>
          )}
        </div>

        {/* Última linha, sempre presente: no "Novo lead" sem ficha ela mostra
            o que falta (é o que segura o cartão nesta coluna), depois o MOTIVO
            da perda quando existe e, fora disso, o tipo do evento. Cada um na
            sua vez, na mesma linha: nada empurra a altura do cartão. */}
        <p
          className={cn(
            'h-[14px] truncate text-[10px] leading-[14px] sm:h-[17px] sm:text-[11.5px] sm:leading-[17px]',
            faltando.length > 0 ? 'font-semibold text-amber-600'
              : lead.motivo_perda ? 'text-rose-600' : 'text-muted-foreground'
          )}
          title={faltando.length > 0 ? `Falta na ficha: ${faltando.join(', ')}` : undefined}
        >
          {faltando.length > 0
            ? `Ficha: faltam ${faltando.length}`
            : lead.motivo_perda || lead.tipo_evento?.nome || ' '}
        </p>
      </div>
    </article>
  );
}
