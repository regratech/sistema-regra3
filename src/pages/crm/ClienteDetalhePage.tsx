// Ficha do cliente: dados, contatos e linha do tempo.
// A linha do tempo com "próxima ação" é o que impede o CRM de virar lista
// telefônica — cliente sem próxima ação marcada aparece como esquecido.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeft, MessageCircle, Pencil, Plus, Trash2, UserPlus, Clock, AlertTriangle,
  ChevronDown, Handshake, CalendarCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Abas, AreaTexto, Campo, Grade, Selecao, Texto, Vazio } from '@/components/crm/Campos';
import ClienteForm from '@/components/crm/ClienteForm';
import ExcluirClienteDialog from '@/components/crm/ExcluirClienteDialog';
import {
  useCliente, useContatos, useInteracoes, useLeadsDoCliente, useEtapasDoLead,
} from '@/hooks/use-crm';
import { usePodeExcluirCliente } from '@/hooks/use-pode-excluir-cliente';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import {
  criarInteracao, excluirContato, excluirInteracao, salvarContato,
} from '@/lib/crm-store';
import { getOperacoesDoCliente } from '@/lib/operacoes-store';
import {
  ETAPAS_FUNIL, ORIGENS, PAPEIS_CONTATO, STATUS_CLIENTE, TIPOS_INTERACAO, formatBRL,
  formatData, labelDe, linkWhatsapp, mascaraDocumento, mascaraTelefone, telefoneValidoOuVazio,
  type ClienteContato, type TipoInteracao,
} from '@/lib/crm';
import TelefoneInput from '@/components/TelefoneInput';
import SelecaoComOutro, { ehOutro } from '@/components/SelecaoComOutro';
import CodigoBadge from '@/components/CodigoBadge';

type AbaFicha = 'dados' | 'contatos' | 'negocios' | 'operacoes' | 'historico';

/** Quantos dias o negócio passou nesta etapa (até a próxima, ou até hoje). */
function diasNaEtapa(desde: string, ate: string | undefined) {
  const fim = ate ? new Date(ate).getTime() : Date.now();
  return Math.max(0, Math.floor((fim - new Date(desde).getTime()) / 86_400_000));
}

export default function ClienteDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const { podeEditar, ehMeu, nomeDoBuffet } = useEscopo();
  const { data: cliente, isLoading } = useCliente(id);
  const podeExcluir = usePodeExcluirCliente();
  const navigate = useNavigate();
  const [aba, setAba] = useState<AbaFicha>('dados');
  const [editando, setEditando] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!cliente) {
    return (
      <Vazio
        icone={AlertTriangle}
        titulo="Cliente não encontrado"
        descricao="Ele pode ter sido excluído ou pertence a outro buffet."
        acao={<Button asChild variant="ghost"><Link to="/cadastros/clientes">Voltar para a lista</Link></Button>}
      />
    );
  }

  const wa = linkWhatsapp(cliente.telefone);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/cadastros/clientes"
            className="mb-1 inline-flex items-center gap-1 text-[12.5px] text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Clientes
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-xl font-bold text-foreground">{cliente.nome}</h2>
            <CodigoBadge codigo={cliente.codigo} variante="cliente" title="Código do cliente" />
          </div>
          <p className="text-[12.5px] text-muted-foreground">
            {!ehMeu && <span className="font-medium text-primary">{nomeDoBuffet(cliente.empresa_id)} · </span>}
            {cliente.tipo_pessoa === 'pj' ? 'Pessoa jurídica' : 'Pessoa física'}
            {' · '}{labelDe(STATUS_CLIENTE, cliente.status)}
            {cliente.origem && ` · ${labelDe(ORIGENS, cliente.origem)}`}
          </p>
        </div>
        <div className="flex gap-2">
          {wa && (
            <Button asChild variant="outline">
              <a href={wa} target="_blank" rel="noreferrer" title="Abrir no WhatsApp">
                <MessageCircle className="h-4 w-4" />
                <span className="hidden sm:inline">WhatsApp</span>
              </a>
            </Button>
          )}
          {/* Só para o dono, o admin da equipe e o admin do sistema: o
              vendedor cria e edita, mas não exclui (ver use-pode-excluir-cliente). */}
          {podeExcluir && (
            <Button variant="outline" onClick={() => setConfirmandoExclusao(true)} title="Excluir cliente" aria-label="Excluir cliente">
              <Trash2 className="h-4 w-4 text-destructive" />
              <span className="hidden sm:inline">Excluir</span>
            </Button>
          )}
          {podeEditar && (
            <Button onClick={() => setEditando(true)} title="Editar cliente">
              <Pencil className="h-4 w-4" />
              <span className="hidden sm:inline">Editar</span>
            </Button>
          )}
        </div>
      </div>

      {(cliente.restricoes?.length > 0 || cliente.restricoes_obs) && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2.5 text-[13px] text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 space-y-1.5">
            {cliente.restricoes?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {cliente.restricoes.map((r) => (
                  <span key={r} className="rounded-full bg-warning/15 px-2 py-0.5 text-[12.5px] font-medium">
                    {r}
                  </span>
                ))}
              </div>
            )}
            {cliente.restricoes_obs && <p>{cliente.restricoes_obs}</p>}
          </div>
        </div>
      )}

      <Abas
        abas={[
          { value: 'dados' as const,     label: 'Dados' },
          { value: 'contatos' as const,  label: 'Contatos' },
          { value: 'negocios' as const,  label: 'Negócios' },
          { value: 'operacoes' as const, label: 'Operações' },
          { value: 'historico' as const, label: 'Histórico' },
        ]}
        ativa={aba}
        onChange={setAba}
      />

      {aba === 'dados' && <AbaDados cliente={cliente} />}
      {aba === 'negocios' && <AbaNegocios clienteId={cliente.id} />}
      {aba === 'operacoes' && <AbaOperacoes clienteId={cliente.id} />}
      {aba === 'contatos' && <AbaContatos clienteId={cliente.id} empresaId={cliente.empresa_id} podeEditar={podeEditar} />}
      {aba === 'historico' && <AbaHistorico clienteId={cliente.id} empresaId={cliente.empresa_id} podeEditar={podeEditar} />}

      <ClienteForm aberto={editando} cliente={cliente} onFechar={() => setEditando(false)} />

      <ExcluirClienteDialog
        cliente={confirmandoExclusao ? cliente : null}
        onFechar={() => setConfirmandoExclusao(false)}
        // A ficha não existe mais: volta para a lista em vez de mostrar
        // "Cliente não encontrado".
        onExcluido={() => navigate('/cadastros/clientes', { replace: true })}
      />
    </div>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  return (
    <div>
      <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      <p className="text-[13.5px] tabular-nums text-foreground">{valor || ''}</p>
    </div>
  );
}

function AbaDados({ cliente }: { cliente: NonNullable<ReturnType<typeof useCliente>['data']> }) {
  const endereco = [
    cliente.logradouro && `${cliente.logradouro}${cliente.numero ? `, ${cliente.numero}` : ''}`,
    cliente.complemento, cliente.bairro,
    cliente.cidade && `${cliente.cidade}${cliente.uf ? `, ${cliente.uf}` : ''}`,
    cliente.cep,
  ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-5 rounded-xl border border-border p-4">
      <Grade cols={3}>
        <Linha rotulo="WhatsApp" valor={cliente.telefone ? mascaraTelefone(cliente.telefone) : null} />
        <Linha rotulo="Telefone alternativo" valor={cliente.telefone_alt ? mascaraTelefone(cliente.telefone_alt) : null} />
        <Linha rotulo="E-mail" valor={cliente.email} />
        <Linha
          rotulo={cliente.tipo_pessoa === 'pj' ? 'CNPJ' : 'CPF'}
          valor={cliente.documento ? mascaraDocumento(cliente.documento, cliente.tipo_pessoa) : null}
        />
        <Linha rotulo="Razão social" valor={cliente.razao_social} />
        <Linha rotulo="Instagram" valor={cliente.instagram} />
        <Linha rotulo="Nascimento" valor={cliente.data_nascimento ? formatData(cliente.data_nascimento) : null} />
        <Linha rotulo="Cadastrado em" valor={formatData(cliente.criado_em)} />
        <Linha rotulo="Tags" valor={cliente.tags?.length ? cliente.tags.join(', ') : null} />
      </Grade>

      <div className="border-t border-border pt-4">
        <Grade cols={2}>
          <Linha rotulo="Endereço" valor={endereco} />
          <Linha rotulo="Preferências" valor={cliente.preferencias} />
          <Linha rotulo="Observações" valor={cliente.observacoes} />
          <Linha
            rotulo="LGPD"
            valor={[
              cliente.consentimento_contato ? 'Contato autorizado' : 'Contato não autorizado',
              cliente.consentimento_imagem ? 'imagem autorizada' : 'imagem não autorizada',
            ].join(' · ')}
          />
        </Grade>
      </div>
    </div>
  );
}

// ── Negócios ────────────────────────────────────────────────────────────────

/** Todas as negociações do cliente; cada uma abre a trilha de etapas. */
/**
 * Operações deste cliente — os eventos que saíram do papel e foram executados.
 *
 * É o outro lado da história que a aba Negócios conta: lá está o que foi
 * negociado, aqui o que virou evento de verdade. As duas juntas respondem
 * "quanto esse cliente já rendeu" sem ninguém cruzar planilha.
 */
function AbaOperacoes({ clienteId }: { clienteId: string }) {
  const { data: operacoes, isLoading } = useQuery({
    queryKey: ['operacoes-do-cliente', clienteId],
    queryFn: () => getOperacoesDoCliente(clienteId),
  });

  if (isLoading) {
    return <p className="text-[13px] text-muted-foreground">Carregando…</p>;
  }

  if (!operacoes?.length) {
    return (
      <Vazio
        icone={CalendarCheck}
        titulo="Nenhuma operação"
        descricao="Quando um evento deste cliente for executado, ele aparece aqui com data, valor e local."
      />
    );
  }

  const total = operacoes.reduce((s, o) => s + (o.valor_proposta ?? 0), 0);
  const convidados = operacoes.reduce((s, o) => s + (o.convidados ?? 0), 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-xl border border-border px-4 py-2.5 text-[12.5px] text-muted-foreground">
        <span><strong className="text-foreground">{operacoes.length}</strong> operação(ões)</span>
        {convidados > 0 && <span><strong className="text-foreground">{convidados}</strong> convidados no total</span>}
        <span>Valor somado: <strong className="text-foreground">{formatBRL(total)}</strong></span>
      </div>

      <ol className="space-y-2">
        {operacoes.map((o) => (
          <li key={o.id} className="rounded-xl border border-border">
            <Link to={`/operacoes/${o.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/30">
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <CodigoBadge codigo={o.codigo} title="Código da operação" />
                  <span className="block truncate text-[13.5px] font-semibold text-foreground">{o.name}</span>
                </span>
                <span className="block truncate text-[12px] text-muted-foreground">
                  {[
                    formatData(o.event_date),
                    o.titulo_negocio,
                    o.local_evento,
                    o.convidados != null && `${o.convidados} convidados`,
                  ].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="shrink-0 text-[13px] font-semibold text-foreground">
                {o.valor_proposta != null ? formatBRL(o.valor_proposta) : ''}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AbaNegocios({ clienteId }: { clienteId: string }) {
  const { data: negocios, isLoading } = useLeadsDoCliente(clienteId);
  const [aberto, setAberto] = useState<string | null>(null);

  if (isLoading) {
    return <p className="text-[13px] text-muted-foreground">Carregando…</p>;
  }

  if (!negocios?.length) {
    return (
      <Vazio
        icone={Handshake}
        titulo="Nenhuma negociação"
        descricao="Quando este cliente entrar no funil, cada negócio aparece aqui com a trilha completa pelas etapas."
      />
    );
  }

  const total = negocios.reduce((s, n) => s + (n.valor_estimado ?? 0), 0);
  const fechados = negocios.filter((n) => n.etapa_funil === 'fechado');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-xl border border-border px-4 py-2.5 text-[12.5px] text-muted-foreground">
        <span><strong className="text-foreground">{negocios.length}</strong> negociação(ões)</span>
        <span><strong className="text-foreground">{fechados.length}</strong> fechada(s)</span>
        <span>Valor somado: <strong className="text-foreground">{formatBRL(total)}</strong></span>
      </div>

      <ol className="space-y-2">
        {negocios.map((n) => {
          const etapa = ETAPAS_FUNIL.find((e) => e.value === n.etapa_funil);
          const expandido = aberto === n.id;
          return (
            <li key={n.id} className="rounded-xl border border-border">
              <button
                type="button"
                onClick={() => setAberto(expandido ? null : n.id)}
                className="flex w-full items-center gap-2 px-4 py-3 text-left"
              >
                <span className={cn('h-2 w-2 shrink-0 rounded-full', etapa?.cor)} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <CodigoBadge codigo={n.codigo} title="Código do negócio" />
                    <span className="block truncate text-[13.5px] font-semibold text-foreground">
                      {n.titulo || n.tipo_evento?.nome || 'Negócio'}
                    </span>
                  </span>
                  <span className="block truncate text-[12px] text-muted-foreground">
                    {[
                      etapa?.label,
                      n.tipo_evento?.nome,
                      n.data_desejada && formatData(n.data_desejada),
                      n.pax_estimado != null && `${n.pax_estimado} convidados`,
                    ].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] font-semibold text-foreground">
                  {n.valor_estimado != null ? formatBRL(n.valor_estimado) : ''}
                </span>
                <ChevronDown
                  className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expandido && 'rotate-180')}
                />
              </button>

              {expandido && <TrilhaDeEtapas leadId={n.id} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Por onde o negócio passou, e quanto tempo ficou em cada etapa. */
function TrilhaDeEtapas({ leadId }: { leadId: string }) {
  const { data: etapas, isLoading } = useEtapasDoLead(leadId);

  if (isLoading) {
    return <p className="px-4 pb-3 text-[12.5px] text-muted-foreground">Carregando trilha…</p>;
  }
  if (!etapas?.length) {
    return <p className="px-4 pb-3 text-[12.5px] text-muted-foreground">Sem movimentações registradas.</p>;
  }

  return (
    <ol className="border-t border-border px-4 py-3">
      {etapas.map((e, i) => {
        const proxima = etapas[i + 1];
        const dias = diasNaEtapa(e.ocorrida_em, proxima?.ocorrida_em);
        const rotulo = (v: string | null) => ETAPAS_FUNIL.find((x) => x.value === v)?.label ?? v;
        return (
          <li key={e.id} className="flex gap-3 text-[12.5px]">
            {/* Linha do tempo: bolinha + fio ligando ao próximo passo */}
            <div className="flex flex-col items-center">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
              {proxima && <span className="w-px flex-1 bg-border" />}
            </div>
            <div className="min-w-0 flex-1 pb-3">
              <p className="text-foreground">
                {e.etapa_de
                  ? <>De <strong>{rotulo(e.etapa_de)}</strong> para <strong>{rotulo(e.etapa_para)}</strong></>
                  : <>Entrou no funil em <strong>{rotulo(e.etapa_para)}</strong></>}
              </p>
              <p className="text-muted-foreground">
                {formatData(e.ocorrida_em)}
                {' · '}
                {proxima ? `${dias} dia(s) nesta etapa` : `há ${dias} dia(s), etapa atual`}
                {e.usuario?.nome && ` · ${e.usuario.nome}`}
              </p>
              {e.motivo_perda && (
                <p className="mt-0.5 text-destructive">Motivo: {e.motivo_perda}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ── Contatos ────────────────────────────────────────────────────────────────

function AbaContatos({
  clienteId, empresaId, podeEditar,
}: {
  clienteId: string; empresaId: string; podeEditar: boolean;
}) {
  const qc = useQueryClient();
  const { data: contatos } = useContatos(clienteId);
  const [form, setForm] = useState<Partial<ClienteContato> | null>(null);
  const [excluir, setExcluir] = useState<ClienteContato | null>(null);

  const recarregar = () => qc.invalidateQueries({ queryKey: ['crm', 'contatos', clienteId] });

  // Pedido da dona, 16/10/2026: o nome fica com a borda vermelha desde a
  // abertura e o Salvar só libera com ele preenchido. O telefone é opcional,
  // mas pela metade também fica vermelho e segura: o salvar recusaria.
  const faltaNome = !form?.nome?.trim();
  const faltaTelefone = !telefoneValidoOuVazio(form?.telefone);
  const faltaAlgo = faltaNome || faltaTelefone;

  async function salvar() {
    if (!form?.nome?.trim()) { toast.error('Informe o nome do contato.'); return; }
    if (!telefoneValidoOuVazio(form.telefone)) {
      toast.error('O telefone não é um número válido.', { description: 'Confira o país e o número.' });
      return;
    }
    try {
      await salvarContato({
        ...form,
        empresa_id: empresaId,
        cliente_id: clienteId,
        nome: form.nome.trim(),
        telefone: form.telefone ?? null,
        // Texto livre só quando o papel É "Outro": senão fica lixo de uma
        // escolha que não existe mais.
        papel_outro: ehOutro(form.papel) ? (form.papel_outro?.trim() || null) : null,
      });
      recarregar();
      setForm(null);
      toast.success('Contato salvo.');
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    }
  }

  return (
    <div className="space-y-3">
      {podeEditar && (
        <Button variant="outline" onClick={() => setForm({ principal: false })} title="Adicionar contato">
          <UserPlus className="h-4 w-4" />
          <span className="hidden sm:inline">Adicionar contato</span>
        </Button>
      )}

      {!contatos?.length ? (
        <Vazio
          icone={UserPlus}
          titulo="Nenhum contato adicional"
          descricao="Em casamento se fala com a noiva, com a mãe e com a cerimonialista, e se cobra do pai. Cadastre cada um com o papel dele."
        />
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border">
          {contatos.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-medium text-foreground">
                  {c.nome}
                  {c.principal && (
                    <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">principal</span>
                  )}
                </p>
                <p className="truncate text-[12px] tabular-nums text-muted-foreground">
                  {[c.papel, c.telefone && mascaraTelefone(c.telefone), c.email].filter(Boolean).join(' · ') || ''}
                </p>
              </div>
              {podeEditar && (
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="icon" onClick={() => setForm(c)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setExcluir(c)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? 'Editar contato' : 'Novo contato'}</DialogTitle></DialogHeader>
          <Grade>
            <Campo label="Nome *" className="col-span-2" falta={faltaNome}>
              <Texto
                value={form?.nome ?? ''}
                onChange={(e) => setForm((f) => ({ ...(f ?? {}), nome: e.target.value }))}
                autoFocus
              />
            </Campo>
            <Campo label="Papel">
              <SelecaoComOutro
                value={form?.papel ?? ''}
                onChange={(v) => setForm((f) => ({ ...(f ?? {}), papel: v || null }))}
                outro={form?.papel_outro ?? ''}
                onOutroChange={(v) => setForm((f) => ({ ...(f ?? {}), papel_outro: v }))}
                vazio="Sem papel"
                options={PAPEIS_CONTATO.map((p) => ({ value: p, label: p }))}
                rotuloOutro="Qual é o papel?"
              />
            </Campo>
            <Campo label="Telefone" className="col-span-2" falta={faltaTelefone}>
              <TelefoneInput
                value={form?.telefone ?? ''}
                onChange={(v) => setForm((f) => ({ ...(f ?? {}), telefone: v }))}
              />
            </Campo>
            <Campo label="E-mail" className="col-span-2">
              <Texto
                type="email"
                value={form?.email ?? ''}
                onChange={(e) => setForm((f) => ({ ...(f ?? {}), email: e.target.value }))}
              />
            </Campo>
          </Grade>
          <label className="flex items-center gap-2 text-[13px] text-foreground">
            <input
              type="checkbox"
              checked={!!form?.principal}
              onChange={(e) => setForm((f) => ({ ...(f ?? {}), principal: e.target.checked }))}
            />
            Contato principal
          </label>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setForm(null)}>Cancelar</Button>
            <Button
              onClick={salvar}
              disabled={faltaAlgo}
              title={faltaAlgo ? 'Preencha os campos com borda vermelha' : undefined}
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!excluir}
        title="Excluir contato"
        description={`Remover "${excluir?.nome}" dos contatos deste cliente?`}
        confirmLabel="Excluir"
        onOpenChange={(v) => !v && setExcluir(null)}
        onConfirm={async () => {
          if (!excluir) return;
          await excluirContato(excluir.id);
          setExcluir(null);
          recarregar();
        }}
      />
    </div>
  );
}

// ── Linha do tempo ──────────────────────────────────────────────────────────

function AbaHistorico({
  clienteId, empresaId, podeEditar,
}: {
  clienteId: string; empresaId: string; podeEditar: boolean;
}) {
  const qc = useQueryClient();
  const { data: interacoes } = useInteracoes({ clienteId });
  const [tipo, setTipo] = useState<TipoInteracao>('whatsapp');
  const [descricao, setDescricao] = useState('');
  const [proximaAcao, setProximaAcao] = useState('');
  const [proximaEm, setProximaEm] = useState('');
  const [salvando, setSalvando] = useState(false);

  const recarregar = () => qc.invalidateQueries({ queryKey: ['crm', 'interacoes', clienteId] });

  async function registrar() {
    if (!descricao.trim()) { toast.error('Descreva o que aconteceu.'); return; }
    setSalvando(true);
    try {
      await criarInteracao({
        empresa_id: empresaId,
        cliente_id: clienteId,
        tipo,
        descricao: descricao.trim(),
        proxima_acao: proximaAcao.trim() || null,
        proxima_acao_em: proximaEm || null,
      });
      setDescricao(''); setProximaAcao(''); setProximaEm('');
      recarregar();
      toast.success('Interação registrada.');
    } catch (e) {
      toast.error('Não foi possível registrar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-4">
      {podeEditar && (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <Grade cols={3}>
            <Campo label="Tipo">
              <Selecao value={tipo} onChange={(v) => setTipo(v as TipoInteracao)} options={TIPOS_INTERACAO} />
            </Campo>
            <Campo label="Próxima ação" className="col-span-2">
              <Texto
                value={proximaAcao}
                onChange={(e) => setProximaAcao(e.target.value)}
                placeholder="Ex.: ligar para confirmar a degustação"
              />
            </Campo>
          </Grade>
          {/* Pedido da dona, 16/10/2026: o obrigatório fica vermelho até ser
              preenchido, e o Registrar só libera com ele. */}
          <Campo label="O que aconteceu *" falta={!descricao.trim()}>
            <AreaTexto value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </Campo>
          <div className="flex flex-wrap items-end gap-3">
            <Campo label="Fazer até">
              <Texto type="date" value={proximaEm} onChange={(e) => setProximaEm(e.target.value)} />
            </Campo>
            <Button
              onClick={registrar}
              disabled={salvando || !descricao.trim()}
              className="ml-auto"
              title={!salvando && !descricao.trim() ? 'Preencha os campos com borda vermelha' : 'Registrar interação'}
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Registrar</span>
            </Button>
          </div>
        </div>
      )}

      {!interacoes?.length ? (
        <Vazio
          icone={Clock}
          titulo="Sem histórico ainda"
          descricao="Registre ligações, visitas e propostas aqui. É o histórico que mostra por que o cliente fechou ou por que esfriou."
        />
      ) : (
        <ol className="space-y-2">
          {interacoes.map((i) => (
            <li key={i.id} className="rounded-xl border border-border px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-primary">
                    {labelDe(TIPOS_INTERACAO, i.tipo)}
                    <span className="ml-2 font-normal normal-case tracking-normal text-muted-foreground">
                      {formatData(i.ocorrida_em)}
                    </span>
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-[13.5px] text-foreground">{i.descricao}</p>
                  {i.proxima_acao && (
                    <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-warning/5 px-2 py-1 text-[12.5px] text-warning">
                      <Clock className="h-3.5 w-3.5" />
                      {i.proxima_acao}
                      {i.proxima_acao_em && ` · até ${formatData(i.proxima_acao_em)}`}
                    </p>
                  )}
                </div>
                {podeEditar && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={async () => { await excluirInteracao(i.id); recarregar(); }}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
