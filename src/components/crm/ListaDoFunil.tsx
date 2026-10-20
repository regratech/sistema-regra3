// O funil em LISTA (pedido do dono, 28/09/2026): os mesmos negócios do quadro,
// com os mesmos filtros, numa tabela que se ordena pelas colunas. Serve para
// comparar e achar rápido o que o quadro espalha em sete colunas.
//
// Clicar na linha abre o negócio. A etapa troca pela própria linha, um passo
// por vez (etapasVizinhas): o menu só oferece a etapa seguinte, a anterior e o
// Perdido. A troca passa pelas mesmas conferências do arrasto (ficha de "Novo
// lead", visita marcada, motivo da perda): quem decide é o `onMudarEtapa`.
//
// A ordem escolhida mora no banco (crm.funil-lista, useOrdemTabela): a do
// usuário, senão a que o admin escolheu para todos, senão a do funil.
import { useMemo } from 'react';
import { CalendarClock, ChevronDown, Clock } from 'lucide-react';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ETAPAS_FUNIL, diasDesde, etapasVizinhas, formatBRL, formatData, sentidoDoPasso, type EtapaFunil, type Lead,
} from '@/lib/crm';
import { cn } from '@/lib/utils';
import CodigoBadge from '@/components/CodigoBadge';

type Campo = 'negocio' | 'etapa' | 'data' | 'valor' | 'agenda';

/** A ordem de antes: a do funil, do começo para o fim. */
const ORDEM_DO_SISTEMA: Ordem<Campo> = { campo: 'etapa', asc: true };
const COLUNAS: readonly Campo[] = ['negocio', 'etapa', 'data', 'valor', 'agenda'];
/** O "Ordenar" do celular oferece as mesmas colunas do cabeçalho. */
const COLUNAS_DO_MENU: { id: Campo; label: string }[] = [
  { id: 'negocio', label: 'Negócio' },
  { id: 'etapa', label: 'Etapa' },
  { id: 'data', label: 'Evento' },
  { id: 'valor', label: 'Valor' },
  { id: 'agenda', label: 'Agenda' },
];

// O que o PRÓXIMO clique faz, para o título da coluna.
const DICAS: Record<Campo, [string, string]> = {
  negocio: ['A → Z', 'Z → A'],
  etapa: ['do início do funil para o fim', 'do fim do funil para o início'],
  data: ['evento mais próximo primeiro', 'evento mais distante primeiro'],
  valor: ['menor valor primeiro', 'maior valor primeiro'],
  agenda: ['próximo compromisso mais cedo primeiro', 'mais tarde primeiro'],
};

const ORDEM_DA_ETAPA = new Map(ETAPAS_FUNIL.map((e, i) => [e.value, i]));
const ETAPAS_FINAIS: EtapaFunil[] = ['fechado', 'perdido'];

export interface ProximoDaLista {
  texto: string;
  atrasado: boolean;
  /** Instante do compromisso, para ordenar a coluna. */
  inicio: string;
}

export default function ListaDoFunil({
  leads, proximos, voltas, buffetDe, diasAlerta, podeEditar, onAbrir, onMudarEtapa,
}: {
  leads: Lead[];
  /** Para onde cada negócio perdido volta ao reabrir (useVoltasDaPerda). */
  voltas?: Map<string, EtapaFunil>;
  /** O próximo compromisso de cada negócio. undefined = a agenda ainda está carregando. */
  proximos: Map<string, ProximoDaLista> | undefined;
  /** O nome do buffet do negócio quando a tela mostra mais de um; senão nulo. */
  buffetDe: (empresaId: string) => string | null;
  /** Dias parado na etapa a partir dos quais o negócio acende em âmbar. */
  diasAlerta: number;
  podeEditar: boolean;
  onAbrir: (lead: Lead) => void;
  onMudarEtapa: (lead: Lead, etapa: EtapaFunil) => void;
}) {
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<Campo>(
    'crm.funil-lista', ORDEM_DO_SISTEMA, { validas: COLUNAS },
  );

  const linhas = useMemo(() => {
    const valor: Record<Campo, (l: Lead) => string | number | null> = {
      negocio: (l) => l.titulo || l.cliente?.nome || null,
      etapa: (l) => ORDEM_DA_ETAPA.get(l.etapa_funil) ?? 99,
      data: (l) => l.data_desejada ?? null,
      valor: (l) => l.valor_estimado ?? null,
      agenda: (l) => proximos?.get(l.id)?.inicio ?? null,
    };
    // Empate na etapa: o evento mais próximo primeiro, que é a pergunta do dia.
    const porData = compararPor<Lead>((l) => l.data_desejada ?? null, true);
    const principal = compararPor(valor[ordem.campo], ordem.asc);
    return [...leads].sort((a, b) => principal(a, b) || porData(a, b));
  }, [leads, proximos, ordem.campo, ordem.asc]);

  const ordProps = { ordem, dicas: DICAS, onOrdenar: ordenar };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background">
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <ThOrd campo="negocio" label="Negócio" cls="!px-3 !py-2" {...ordProps} />
            <ThOrd campo="etapa" label="Etapa" cls="!px-3 !py-2 hidden w-[244px] md:table-cell" {...ordProps} />
            <ThOrd campo="data" label="Evento" cls="!px-3 !py-2 hidden w-[128px] md:table-cell" {...ordProps} />
            <ThOrd campo="valor" label="Valor" cls="!px-3 !py-2 hidden w-[128px] text-right md:table-cell" {...ordProps} />
            <ThOrd campo="agenda" label="Agenda" cls="!px-3 !py-2 hidden w-[250px] xl:table-cell" {...ordProps} />
            {/* A coluna da ponta. Na tela larga ela só existe enquanto houver
                o "Voltar à ordem padrão". Enquanto falta coluna na tela (no
                celular só o negócio; até o `xl`, sem a agenda), ela traz
                também o "Ordenar": sem ele não daria para ver nem escolher a
                ordem por uma coluna escondida (a do admin pode ser a etapa ou
                a agenda). */}
            <th className={cn('px-1 py-2', personalizada ? 'w-[4.5rem] xl:w-10' : 'w-10 xl:hidden')}>
              <div className="flex items-center justify-end gap-0.5">
                <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="-my-1.5" />
                <div className="-my-1.5 xl:hidden">
                  <OrdenarPorMenu
                    colunas={COLUNAS_DO_MENU}
                    ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                    onOrdenar={(id) => ordenar(id as Campo)}
                  />
                </div>
              </div>
            </th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <LinhaDoNegocio
              key={l.id}
              lead={l}
              proximo={proximos === undefined ? undefined : proximos.get(l.id) ?? null}
              buffet={buffetDe(l.empresa_id)}
              diasAlerta={diasAlerta}
              podeEditar={podeEditar}
              voltaDaPerda={voltas?.get(l.id)}
              colunaDaPonta={personalizada}
              onAbrir={() => onAbrir(l)}
              onMudarEtapa={(e) => onMudarEtapa(l, e)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinhaDoNegocio({
  lead, proximo, buffet, diasAlerta, podeEditar, voltaDaPerda, colunaDaPonta = false, onAbrir, onMudarEtapa,
}: {
  lead: Lead;
  proximo: ProximoDaLista | null | undefined;
  buffet: string | null;
  diasAlerta: number;
  podeEditar: boolean;
  voltaDaPerda?: EtapaFunil;
  /**
   * A célula vazia embaixo da coluna da ponta. Abaixo do `xl` ela sempre
   * existe (o "Ordenar" mora ali); acima, só com o "Voltar à ordem padrão".
   */
  colunaDaPonta?: boolean;
  onAbrir: () => void;
  onMudarEtapa: (etapa: EtapaFunil) => void;
}) {
  const aberto = !ETAPAS_FINAIS.includes(lead.etapa_funil);
  const parado = diasDesde(lead.etapa_alterada_em);
  const esquecido = aberto && parado >= diasAlerta;
  const nome = lead.titulo || lead.cliente?.nome || 'Sem título';
  const cliente = lead.titulo && lead.cliente?.nome ? lead.cliente.nome : null;

  const agenda = !aberto ? null
    : proximo === undefined ? null
      : proximo ? (
        <span className={cn('flex min-w-0 items-center gap-1', proximo.atrasado ? 'font-medium text-destructive' : 'text-muted-foreground')}>
          <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate" title={proximo.texto}>{proximo.atrasado ? 'Atrasado: ' : ''}{proximo.texto}</span>
        </span>
      ) : (
        <span className="text-muted-foreground/80">Nada na agenda</span>
      );

  return (
    <tr
      onClick={onAbrir}
      className="cursor-pointer border-b border-border/60 align-top last:border-0 hover:bg-primary/[0.03]"
    >
      <td className="px-3 py-2">
        {buffet && (
          <span className="mb-0.5 inline-block max-w-full truncate rounded bg-muted px-1.5 text-[10px] font-medium uppercase leading-[16px] tracking-wide text-muted-foreground">
            {buffet}
          </span>
        )}
        <p className="flex min-w-0 items-center gap-1.5">
            <CodigoBadge codigo={lead.codigo} title="Código do negócio" />
            <span className="truncate text-[13.5px] font-medium text-foreground" title={nome}>{nome}</span>
          </p>
        {cliente && <p className="truncate text-[12px] text-muted-foreground">{cliente}</p>}
        {/* No celular as outras colunas somem: o essencial desce para cá. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground md:hidden">
          <Etapa lead={lead} parado={parado} esquecido={esquecido} podeEditar={podeEditar} voltaDaPerda={voltaDaPerda} onMudar={onMudarEtapa} />
          {lead.data_desejada && <span>{formatData(lead.data_desejada)}</span>}
          {lead.valor_estimado != null && <span className="font-medium text-foreground">{formatBRL(lead.valor_estimado)}</span>}
        </div>
        {agenda && <div className="mt-0.5 text-[12px] xl:hidden">{agenda}</div>}
      </td>
      <td className="hidden px-3 py-2 md:table-cell">
        <Etapa lead={lead} parado={parado} esquecido={esquecido} podeEditar={podeEditar} voltaDaPerda={voltaDaPerda} onMudar={onMudarEtapa} />
      </td>
      <td className="hidden px-3 py-2 text-[13px] md:table-cell">
        <p className="text-foreground">{lead.data_desejada ? formatData(lead.data_desejada) : <span className="text-muted-foreground/70">Sem data</span>}</p>
        {lead.pax_estimado != null && <p className="text-[12px] text-muted-foreground">{lead.pax_estimado} convidados</p>}
      </td>
      <td className="hidden px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-foreground md:table-cell">
        {lead.valor_estimado != null ? formatBRL(lead.valor_estimado) : ''}
      </td>
      <td className="hidden px-3 py-2 text-[12.5px] xl:table-cell">{agenda}</td>
      <td aria-hidden className={colunaDaPonta ? undefined : 'xl:hidden'} />
    </tr>
  );
}

const corDaEtapa = (e: EtapaFunil) => ETAPAS_FUNIL.find((x) => x.value === e)?.cor;
const rotuloDa = (e: EtapaFunil) => ETAPAS_FUNIL.find((x) => x.value === e)?.label ?? e;

/** A etapa com a cor dela e os dias parado; quem edita troca por aqui, um passo por vez. */
function Etapa({
  lead, parado, esquecido, podeEditar, voltaDaPerda, onMudar,
}: {
  lead: Lead;
  parado: number;
  esquecido: boolean;
  podeEditar: boolean;
  voltaDaPerda?: EtapaFunil;
  onMudar: (etapa: EtapaFunil) => void;
}) {
  const etapa = ETAPAS_FUNIL.find((e) => e.value === lead.etapa_funil);
  const passos = etapasVizinhas(lead.etapa_funil, voltaDaPerda);
  const grupo = (sentido: ReturnType<typeof sentidoDoPasso>) =>
    passos.filter((p) => sentidoDoPasso(lead.etapa_funil, p) === sentido);
  const avancar = grupo('avancar');
  const voltar = grupo('voltar');
  const reabrir = grupo('reabrir');
  const perder = grupo('perder');
  const conteudo = (
    <>
      <span className={cn('h-2 w-2 shrink-0 rounded-full', etapa?.cor)} aria-hidden />
      <span className="truncate" title={etapa?.label}>{etapa?.label ?? lead.etapa_funil}</span>
      <span
        className={cn('inline-flex shrink-0 items-center gap-0.5 text-[11px]', esquecido ? 'font-semibold text-warning' : 'text-muted-foreground/70')}
        title={`Parado há ${parado} dia(s) nesta etapa`}
      >
        <Clock className="h-3 w-3" aria-hidden />{parado}d
      </span>
    </>
  );
  const pilula = 'inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-muted/30 px-2 py-0.5 text-[12.5px] text-foreground';

  if (!podeEditar) return <span className={pilula}>{conteudo}</span>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          aria-label={`Etapa: ${etapa?.label ?? lead.etapa_funil}. Trocar a etapa`}
          className={cn(pilula, 'transition-colors hover:border-primary/40 hover:bg-primary/5')}
        >
          {conteudo}
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[220px]" onClick={(e) => e.stopPropagation()}>
        <GrupoDePassos titulo="Avançar para" etapas={avancar} onMudar={onMudar} />
        {avancar.length > 0 && voltar.length > 0 && <DropdownMenuSeparator />}
        <GrupoDePassos titulo="Voltar para" etapas={voltar} onMudar={onMudar} />
        <GrupoDePassos titulo="Reabrir em" etapas={reabrir} onMudar={onMudar} />
        {perder.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onMudar('perdido')} className="gap-2 text-destructive focus:bg-destructive/5 focus:text-destructive">
              <span className={cn('h-2 w-2 rounded-full', corDaEtapa('perdido'))} aria-hidden />
              Marcar como perdido
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Avançar para" com as etapas daquele sentido; sem etapa, o grupo some. */
function GrupoDePassos({
  titulo, etapas, onMudar,
}: {
  titulo: string;
  etapas: EtapaFunil[];
  onMudar: (etapa: EtapaFunil) => void;
}) {
  if (!etapas.length) return null;
  return (
    <>
      <DropdownMenuLabel className="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {titulo}
      </DropdownMenuLabel>
      {etapas.map((e) => (
        <DropdownMenuItem key={e} onSelect={() => onMudar(e)} className="gap-2">
          <span className={cn('h-2 w-2 rounded-full', corDaEtapa(e))} aria-hidden />
          {rotuloDa(e)}
        </DropdownMenuItem>
      ))}
    </>
  );
}
