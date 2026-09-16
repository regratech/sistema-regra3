// As telas das plataformas de venda no /admin — o de-para produto → grupo de
// acesso.
//
// É a peça que faz a integração existir. O sistema traz os produtos das
// plataformas sozinho, mas eles nascem DESLIGADOS e sem grupo: nenhuma venda
// libera nada até alguém decidir aqui o que cada produto abre. Provisionar sem
// essa decisão seria dar a chave sem saber de qual porta — a mesma regra que a
// tela de criar usuário já aplica ao exigir grupo.
//
// São DUAS plataformas, Guru e Kirvano, e uma base só: as listas mostram as
// duas juntas e quem precisa separar usa o filtro de origem. A rota continua
// sendo /admin/guru/... de propósito: trocá-la quebraria link salvo e não
// mudaria nada para quem usa.
//
// Cinco telas, na ordem em que o trabalho acontece. Elas vivem no submenu
// "Plataformas" do menu lateral, não em abas dentro da página:
//   Produtos    o de-para. É aqui que se desbloqueia uma venda parada
//   Clientes    quem comprou, com a ficha de compras de cada um
//   Vendas      transação a transação, com filtros
//   Eventos     o que a plataforma mandou, e o que aconteceu com cada coisa
//   Pendências  o que parou esperando uma decisão humana
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import {
  AlertTriangle, CheckCircle2, CircleSlash, RefreshCw, Ban,
} from 'lucide-react';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica from '@/components/InfoDica';
import GrupoPicker from '@/components/admin/GrupoPicker';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Clientes, Vendas } from '@/components/admin/GuruListas';
import { listarGrupos } from '@/lib/permissoes';
import {
  ignorarEvento, listarEventos, listarOfertasDoCatalogo, listarPendencias, listarProdutos,
  nomeDoStatus, nomeDaOrigem, numerosDoGuru, OPCOES_ORIGEM, reprocessarEvento,
  resolverPendencia, resumoDosProdutos, salvarProduto, situacaoDoProduto, ofertaTeveVendaPaga,
  type GuruProduto, type OfertaDoCatalogo, type Origem,
} from '@/lib/guru-admin';

/** Lista vazia fixa enquanto o catálogo carrega: `= []` mudaria a cada render. */
const SEM_OFERTAS: OfertaDoCatalogo[] = [];

type Sub = 'produtos' | 'clientes' | 'vendas' | 'eventos' | 'pendencias';

const SUBS: Sub[] = ['produtos', 'clientes', 'vendas', 'eventos', 'pendencias'];

const dataHora = (iso: string) => {
  try { return format(parseISO(iso), 'dd/MM/yy HH:mm'); } catch { return ''; }
};

export default function GuruAba() {
  const qc = useQueryClient();
  // Qual tela mostrar vem da ROTA (/admin/guru/vendas). A faixa de botões que
  // ficava aqui virou o submenu "Guru" do menu lateral, pelo mesmo motivo das
  // telas do CRM: aba é navegação escondida.
  const { secao } = useParams();
  const sub: Sub = SUBS.includes(secao as Sub) ? (secao as Sub) : 'produtos';

  return (
    <div className="flex flex-col gap-4">
      <Numeros />

      {sub === 'produtos' && <Produtos />}
      {sub === 'clientes' && <Clientes />}
      {sub === 'vendas' && <Vendas />}
      {sub === 'eventos' && <Eventos />}
      {sub === 'pendencias' && <Pendencias onResolver={() => qc.invalidateQueries({ queryKey: ['guru-pendencias'] })} />}
    </div>
  );
}

// ── Os números da base ────────────────────────────────────────────────────

/**
 * O retrato da base, numa linha.
 *
 * Os números somam as DUAS plataformas, porque o painel é único: separar aqui
 * daria dois retratos e nenhum total. Faturamento e ticket médio não se mexem
 * com venda sem valor, como são as da Kirvano, porque soma e média ignoram
 * nulo; só as contagens passam a somar as duas.
 *
 * Mostra as vendas PAGAS separadas do total de propósito: contar tentativas
 * como venda infla o número e esconde o que importa. E "recorrentes" é quem
 * pagou mais de uma vez — é a métrica que separa base crescendo de base
 * girando.
 */
function Numeros() {
  const { data: n } = useQuery({ queryKey: ['guru-numeros'], queryFn: numerosDoGuru });
  if (!n || !n.vendas) return null;

  const reais = (v: number) =>
    v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

  const itens = [
    { rotulo: 'Clientes', valor: n.clientes.toLocaleString('pt-BR'),
      nota: `${n.clientes_recorrentes.toLocaleString('pt-BR')} compraram mais de uma vez` },
    { rotulo: 'Vendas pagas', valor: n.pagas.toLocaleString('pt-BR'),
      nota: `de ${n.vendas.toLocaleString('pt-BR')} tentativas` },
    { rotulo: 'Faturamento', valor: reais(n.faturamento),
      nota: `Ticket médio ${reais(n.ticket)}` },
    { rotulo: 'Período', valor: n.primeira_venda ? format(parseISO(n.primeira_venda), 'MM/yy') : '',
      nota: n.ultima_venda ? `até ${format(parseISO(n.ultima_venda), 'dd/MM/yy')}` : '' },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {itens.map((i) => (
        <div key={i.rotulo} className="rounded-lg border border-border/70 bg-card px-3 py-2.5">
          <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
            {i.rotulo}
          </span>
          <span className="block text-[19px] font-semibold tabular-nums text-foreground">{i.valor}</span>
          {i.nota && <span className="block text-[11.5px] text-muted-foreground">{i.nota}</span>}
        </div>
      ))}
    </div>
  );
}

// ── Produtos ──────────────────────────────────────────────────────────────

function Produtos() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<string[]>([]);
  const [salvando, setSalvando] = useState<string | null>(null);

  const { data: produtos = [], isLoading } = useQuery({ queryKey: ['guru-produtos'], queryFn: listarProdutos });
  const { data: grupos = [] } = useQuery({ queryKey: ['access-groups'], queryFn: listarGrupos });
  const { data: resumo = {} } = useQuery({ queryKey: ['guru-resumo-produtos'], queryFn: resumoDosProdutos });
  // As ofertas de cada produto, com e sem grupo. A oferta ganha grupo pela tela
  // de grupos de acesso, e sem olhar para elas aqui o produto parecia sem grupo e
  // a chave de ligar ficava travada (caso de 15/09/2026).
  //
  // Sai do catálogo das VENDAS, e não de `guru_ofertas`, porque importa também
  // a oferta que vendeu e nunca ganhou grupo: a liberação é por venda (grupo da
  // oferta, senão o do produto), e um produto com grupo em só uma das ofertas
  // libera só essa. "Mesas & Receitas" tem a oferta de teste com grupo e a da
  // cliente real sem.
  const { data: catalogo = SEM_OFERTAS } = useQuery({
    queryKey: ['guru-ofertas-catalogo'],
    queryFn: listarOfertasDoCatalogo,
    staleTime: 5 * 60 * 1000,
  });
  const ofertasPorProduto = useMemo(() => {
    const porProduto = new Map<string, { comGrupo: OfertaDoCatalogo[]; semGrupo: number }>();
    for (const o of catalogo) {
      if (!o.produto_id) continue;
      const atual = porProduto.get(o.produto_id) ?? { comGrupo: [], semGrupo: 0 };
      // Grupo que não está na lista carregada (excluído há pouco, com o
      // catálogo ainda no cache) não conta. Enquanto a lista carrega, vale o
      // que o catálogo diz.
      const grupoValido = !!o.group_id && (grupos.length === 0 || grupos.some((g) => g.id === o.group_id));
      if (grupoValido) atual.comGrupo.push(o);
      // Só oferta com venda paga conta como "sem grupo": a que só teve boleto
      // expirado não deixa ninguém sem acesso.
      else if (ofertaTeveVendaPaga(o)) atual.semGrupo += 1;
      porProduto.set(o.produto_id, atual);
    }
    return porProduto;
  }, [catalogo, grupos]);

  const salvar = async (p: GuruProduto, campos: Parameters<typeof salvarProduto>[1], recado: string) => {
    setSalvando(p.produto_id);
    try {
      await salvarProduto(p.produto_id, campos);
      qc.invalidateQueries({ queryKey: ['guru-produtos'] });
      toast.success(recado);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar');
    } finally {
      setSalvando(null);
    }
  };

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return produtos.filter((p) => {
      if (termo && !p.nome.toLowerCase().includes(termo) && !p.produto_id.includes(termo)) return false;
      if (!filtro.length) return true;
      const { pronto, temGrupo, parcial } = situacaoDoProduto(p, ofertasPorProduto.get(p.produto_id));
      if (filtro.includes('liberando') && pronto) return true;
      // O parcial também é "sem grupo": tem oferta vendida que não libera nada.
      if (filtro.includes('sem_grupo') && (!temGrupo || parcial)) return true;
      if (filtro.includes('desligado') && temGrupo && !p.ativo) return true;
      if (filtro.includes('esperando') && (resumo[p.produto_id]?.esperando ?? 0) > 0) return true;
      if (filtro.includes('vendeu_90d') && resumo[p.produto_id]?.recente) return true;
      if (filtro.includes('nunca_vendeu') && !resumo[p.produto_id]) return true;
      return false;
    });
  }, [produtos, busca, filtro, resumo, ofertasPorProduto]);

  return (
    <div className="flex flex-col gap-3">
      {/* Celular: dois filtros por linha, como no resto do sistema. */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
        <CampoBusca
          value={busca} onChange={setBusca}
          placeholder="Buscar produto..." className="col-span-2 sm:w-72"
        />
        <FiltroDropdown
          opcoes={[
            { value: 'liberando', label: 'Liberando acesso' },
            { value: 'sem_grupo', label: 'Sem grupo definido' },
            { value: 'desligado', label: 'Com grupo, mas desligado' },
            { value: 'esperando', label: 'Com venda esperando' },
            { value: 'vendeu_90d', label: 'Vendeu nos últimos 90 dias' },
            { value: 'nunca_vendeu', label: 'Nunca vendeu' },
          ]}
          valores={filtro} onChange={setFiltro} multi
          rotuloTodos="Todos os produtos" rotuloTodosCurto="Todos"
          title="Filtrar por situação"
          className="sm:w-56"
        />
        <span className="self-center text-[12px] text-muted-foreground">
          {visiveis.length} de {produtos.length}
        </span>
      </div>

      {isLoading && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && !visiveis.length && (
        <p className="py-6 text-sm text-muted-foreground">Nenhum produto com esse filtro.</p>
      )}

      <div className="flex flex-col gap-2">
        {visiveis.map((p) => {
          const ofertasDele = ofertasPorProduto.get(p.produto_id);
          const pelaOferta = ofertasDele?.comGrupo ?? [];
          const { pronto, temGrupo, parcial } = situacaoDoProduto(p, ofertasDele);
          const esperando = resumo[p.produto_id]?.esperando ?? 0;
          return (
            <div key={p.produto_id}
              className={`rounded-lg border px-3 py-2.5 ${
                esperando ? 'border-amber-300/70 bg-amber-50/50 dark:bg-amber-950/20' : 'border-border/70 bg-card'
              }`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {/* Âmbar quando libera só por parte das ofertas: o verde dizia
                    "liberando" para um produto em que a venda da oferta sem
                    grupo continua sem acesso. */}
                {pronto
                  ? <CheckCircle2 className={`h-4 w-4 shrink-0 ${parcial ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
                  : <CircleSlash className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-foreground" title={p.nome}>
                  {p.nome || p.produto_id}
                </span>
                {/* De qual plataforma é este produto. Sai do próprio id, que
                    nasce com o prefixo 'kirvano:' para nunca colidir com um id
                    do Guru. Sem tarja nenhuma no produto do Guru: ele é a
                    maioria da lista, e marcar todo mundo não informa nada. */}
                {p.produto_id.startsWith('kirvano:') && (
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                    Kirvano
                  </span>
                )}
                {/* O que este produto vendeu DE VERDADE. É o que separa os
                    poucos que a Regra 3 vende hoje dos lotes antigos, cópias e
                    testes que enchem o catálogo. */}
                {resumo[p.produto_id] ? (
                  <span className={`text-[11px] ${resumo[p.produto_id].recente ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                    {resumo[p.produto_id].pagas} paga{resumo[p.produto_id].pagas === 1 ? '' : 's'}
                    {resumo[p.produto_id].ultima_venda && ` · última ${format(parseISO(resumo[p.produto_id].ultima_venda!), 'MM/yy')}`}
                    {resumo[p.produto_id].recente && ' · vende hoje'}
                  </span>
                ) : (
                  <span className="text-[11px] text-muted-foreground/70">Nunca vendeu</span>
                )}
                {!!esperando && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-3 w-3" />
                    {esperando} venda{esperando === 1 ? '' : 's'} esperando
                  </span>
                )}
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <GrupoPicker
                  grupos={grupos}
                  value={p.group_id ?? ''}
                  onChange={(id) => salvar(p, { group_id: id }, 'Grupo definido')}
                  placeholder="Escolha o grupo…"
                  className="col-span-2 sm:w-[220px]"
                  disabled={salvando === p.produto_id}
                />

                <div className="flex items-center gap-1.5">
                  <Input
                    type="number" min={1} inputMode="numeric"
                    defaultValue={p.duracao_dias ?? ''}
                    placeholder="Sem prazo"
                    title="Dias de acesso a partir da compra. Vazio: vitalício."
                    className="h-9 w-[110px] text-[13px]"
                    disabled={salvando === p.produto_id}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      const dias = v ? Math.max(1, Number(v)) : null;
                      if (dias === (p.duracao_dias ?? null)) return;
                      salvar(p, { duracao_dias: dias },
                        dias ? `Acesso por ${dias} dias` : 'Acesso sem prazo');
                    }}
                  />
                  <span className="text-[12px] text-muted-foreground">dias</span>
                </div>

                <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  {/* Travada só para LIGAR sem grupo nenhum. Desligar vale sempre:
                      antes, um produto ligado sem grupo não tinha como voltar. */}
                  <Switch
                    checked={p.ativo}
                    disabled={salvando === p.produto_id || (!temGrupo && !p.ativo)}
                    onCheckedChange={(v) => salvar(p, { ativo: v },
                      v ? 'Produto liberando acesso' : 'Produto desligado')}
                  />
                  {p.ativo ? 'Liberando' : 'Desligado'}
                </label>
              </div>

              {/* Só aparece quando é a informação que falta: o admin ligou a
                  chave sem escolher o grupo, e nada aconteceria. */}
              {!temGrupo && p.ativo && (
                <p className="mt-1.5 text-[12px] text-amber-700 dark:text-amber-400">
                  Ligado, mas sem grupo: continua sem liberar nada.
                </p>
              )}

              {/* O grupo que vem pela oferta (tela Grupos de acesso). Sem esta
                  linha o produto parecia sem grupo, mesmo liberando. */}
              {pelaOferta.length > 0 && (
                <p className={`mt-1.5 text-[12px] [overflow-wrap:anywhere] ${
                  p.ativo && !parcial ? 'text-muted-foreground' : 'text-amber-700 dark:text-amber-400'
                }`}>
                  {pelaOferta.length === 1 ? 'Grupo pela oferta: ' : 'Grupos pelas ofertas: '}
                  {pelaOferta.slice(0, 2).map((o) =>
                    `${(o.nome ?? '').replace(/\s+/g, ' ').trim() || 'oferta sem nome'} libera ${grupos.find((g) => g.id === o.group_id)?.name ?? 'grupo removido'}`,
                  ).join('; ')}
                  {pelaOferta.length > 2 && `; mais ${pelaOferta.length - 2} ${pelaOferta.length - 2 === 1 ? 'oferta' : 'ofertas'} com grupo`}.
                  {parcial && (ofertasDele?.semGrupo === 1
                    ? ' Uma oferta vendida deste produto continua sem grupo.'
                    : ` ${ofertasDele?.semGrupo} ofertas vendidas deste produto continuam sem grupo.`)}
                  {!p.ativo && ' Com o produto desligado, nenhuma venda libera acesso.'}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Eventos ───────────────────────────────────────────────────────────────

const CORES: Record<string, string> = {
  concluido: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  pendente: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
  processando: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
  revisao: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  erro: 'bg-destructive/15 text-destructive',
  ignorado: 'bg-muted text-muted-foreground',
  cancelado: 'bg-muted text-muted-foreground',
};

function Eventos() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState('');
  const [origem, setOrigem] = useState<string[]>([]);
  const { data: eventos = [], isLoading } = useQuery({
    queryKey: ['guru-eventos', busca, origem],
    queryFn: () => listarEventos(busca, (origem[0] ?? '') as '' | Origem),
  });

  const agir = async (fn: () => Promise<void>, recado: string) => {
    try {
      await fn();
      qc.invalidateQueries({ queryKey: ['guru-eventos'] });
      toast.success(recado);
    } catch (e) {
      toast.error((e as Error).message || 'Erro');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* A primeira pergunta do suporte é sempre o e-mail do cliente. O filtro
          de origem fica ao lado porque a fila é a MESMA para as duas
          plataformas: quando uma delas entrega errado, é por ele que se isola
          o que veio de lá. */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
        <CampoBusca
          value={busca} onChange={setBusca}
          placeholder="Buscar por e-mail do cliente ou ID da transação..."
          className="col-span-2 sm:w-96"
        />
        <FiltroDropdown
          opcoes={OPCOES_ORIGEM}
          valores={origem}
          onChange={(v) => setOrigem(v.slice(-1))}
          rotuloTodos="Origem"
          title="Filtrar pela plataforma que mandou o evento"
          className="sm:w-32"
        />
      </div>

      {isLoading && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && !eventos.length && (
        <p className="py-6 text-sm text-muted-foreground">
          {busca ? 'Nada encontrado com esse termo.'
            : origem.length ? 'Nada encontrado com esse filtro.'
            : 'Nenhuma venda recebida ainda.'}
        </p>
      )}

      <div className="flex flex-col gap-2">
        {eventos.map((e) => (
          <div key={e.id} className="rounded-lg border border-border/70 bg-card px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${CORES[e.situacao] ?? 'bg-muted text-muted-foreground'}`}>
                {e.situacao}
              </span>
              {/* Quem mandou o evento. Cinza de propósito: a cor desta linha é
                  da SITUAÇÃO, e uma segunda cor competiria com ela. */}
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {nomeDaOrigem(e.origem)}
              </span>
              <span className="text-[13px] font-medium text-foreground">{e.contato_email ?? ''}</span>
              <span className="text-[12px] text-muted-foreground">{e.produto_nome ?? e.produto_id ?? ''}</span>
              <span className="ml-auto text-[11.5px] tabular-nums text-muted-foreground">
                {dataHora(e.recebido_em)}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
              {/* O status como a plataforma mandou, já traduzido para leitura.
                  O rótulo não cita mais o Guru: o mesmo campo guarda o status
                  da Kirvano, traduzido na entrada para o vocabulário que o
                  catálogo entende. */}
              <span>Status da venda: <strong className="font-medium text-foreground">{nomeDoStatus(e.status_guru).toLowerCase()}</strong></span>
              {e.transacao_id && <span className="font-mono">{e.transacao_id}</span>}
              {e.tentativas > 1 && <span>{e.tentativas} tentativas</span>}
            </div>

            {e.erro && (
              <p className={`mt-1.5 text-[12px] ${e.erro_tipo === 'permanente' ? 'text-destructive' : 'text-amber-700 dark:text-amber-400'}`}>
                {e.erro_tipo === 'permanente' ? 'Erro que não se resolve sozinho: ' : 'Erro temporário: '}
                {e.erro}
              </p>
            )}

            {['erro', 'revisao'].includes(e.situacao) && (
              <div className="mt-2 flex gap-1.5">
                <Button size="sm" variant="outline"
                  onClick={() => agir(() => reprocessarEvento(e.id), 'Devolvido para a fila')}>
                  <RefreshCw className="mr-1 h-3.5 w-3.5" /> Reprocessar
                </Button>
                <Button size="sm" variant="ghost"
                  onClick={() => agir(() => ignorarEvento(e.id), 'Evento ignorado')}>
                  <Ban className="mr-1 h-3.5 w-3.5" /> Ignorar
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Pendências ────────────────────────────────────────────────────────────

function Pendencias({ onResolver }: { onResolver: () => void }) {
  const { data: pendencias = [], isLoading } = useQuery({
    queryKey: ['guru-pendencias'], queryFn: listarPendencias,
  });

  const resolver = async (id: string) => {
    try {
      await resolverPendencia(id);
      onResolver();
      toast.success('Pendência resolvida');
    } catch (e) {
      toast.error((e as Error).message || 'Erro');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-muted-foreground">
        O que o sistema recusou a decidir sozinho.
        <InfoDica rotulo="Sobre as pendências">
          Produto sem grupo, status que a plataforma mandou e não está no catálogo,
          comprador que já é membro de equipe de outro buffet. Em todos esses
          casos nada foi criado nem alterado: liberar por omissão seria acesso
          de graça, e ignorar por omissão seria cliente pagando sem receber.
        </InfoDica>
      </p>

      {isLoading && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && !pendencias.length && (
        <p className="py-6 text-sm text-muted-foreground">Nenhuma pendência. Tudo que chegou foi resolvido sozinho.</p>
      )}

      {pendencias.map((p) => (
        <div key={p.id} className="rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 dark:border-amber-500/30 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              {p.tipo}
            </span>
            <span className="ml-auto text-[11.5px] tabular-nums text-muted-foreground">{dataHora(p.criado_em)}</span>
          </div>
          <p className="mt-1.5 text-[13px] text-foreground">{p.resumo}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => resolver(p.id)}>
            Marcar como resolvida
          </Button>
        </div>
      ))}
    </div>
  );
}
