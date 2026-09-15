// Agente WhatsApp na visão do admin (aba de /admin).
//
// Quatro blocos: a INSTÂNCIA na Evolution API (status/QR/webhook, via Edge
// Function `whatsapp-instancia`), a configuração do AGENTE, a EQUIPE vinculada
// (telefones autorizados no modo gestor) e as CONVERSAS recentes. Config,
// vínculos e conversas falam direto com o banco via `db()` — o RLS dessas
// tabelas só deixa o admin da plataforma passar; a Edge Function entra apenas
// onde precisa da apikey da Evolution (que nunca chega ao navegador).
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { supabase, db } from '@/integrations/supabase/client';
import { listarBuffets } from '@/lib/crm-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import {
  Bot, MessageSquare, Phone, Plus, Pencil, Trash2, QrCode, RefreshCw, RotateCw,
  Unplug, Webhook, Users,
} from 'lucide-react';
import Selecao from '@/components/Selecao';
import TelefoneInput from '@/components/TelefoneInput';
import { formatarTelefone, telefoneEmDigitos, telefoneValido } from '@/lib/telefone';

// ── Tipos locais ────────────────────────────────────────────────────────────
// As tabelas whatsapp_* não estão nos types gerados (que descrevem o schema
// calendario); os shapes vivem aqui e o acesso vai pelo handle destipado db().

type StatusInstancia = 'desconectada' | 'conectando' | 'conectada' | 'erro';

interface Notificacoes {
  agenda_diaria: boolean;
  contas_a_vencer: boolean;
  leads_parados: boolean;
  dias_lead_parado: number;
}

interface Instancia {
  id: string;
  empresa_id: string | null;
  empresa_atendimento_id: string | null;
  instance_name: string;
  apelido: string;
  telefone: string | null;
  status: StatusInstancia;
  status_em: string | null;
  agente_ativo: boolean;
  atendimento_ativo: boolean;
  nome_agente: string;
  instrucoes_extra: string | null;
  notificacoes: Notificacoes;
}

interface Vinculo {
  id: string;
  empresa_id: string;
  telefone: string;
  nome: string;
  papel: 'gestor' | 'equipe';
  recebe_notificacoes: boolean;
  ativo: boolean;
}

interface Conversa {
  id: string;
  telefone: string;
  nome_contato: string | null;
  modo: 'gestor' | 'atendimento';
  empresa_id: string | null;
  transferida_em: string | null;
  encerrada_em: string | null;
  atualizado_em: string;
}

interface Mensagem {
  id: string;
  papel: 'user' | 'assistant' | 'sistema';
  conteudo: string;
  criado_em: string;
}

const STATUS_LABEL: Record<StatusInstancia, string> = {
  desconectada: 'Desconectada',
  conectando: 'Conectando…',
  conectada: 'Conectada',
  erro: 'Erro',
};

const badgeStatus = (s: StatusInstancia) =>
  s === 'conectada' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
    : s === 'conectando' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
      : s === 'erro' ? 'bg-destructive/15 text-destructive'
        : 'bg-muted text-muted-foreground';

// ── Telefone ────────────────────────────────────────────────────────────────
// O valor GRAVADO aqui é só dígitos com DDI (ex.: 5511999999999): é a chave que
// identifica o gestor no canal, e a coluna tem check `^[0-9]{10,15}$`. O campo
// na tela usa o seletor de país do resto do sistema; a conversão para dígitos
// acontece na gravação.
const soDigitos = (v: string) => v.replace(/\D/g, '');
const digitosValidos = (v: string) => /^[0-9]{10,15}$/.test(v);

// Só para leitura nas tabelas. O "+" entra na hora porque o gravado não tem.
const fmtTelefone = (t: string) => formatarTelefone(`+${soDigitos(t)}`) || t;

const fmtData = (iso?: string | null) => {
  try { return iso ? format(parseISO(iso), 'dd/MM/yyyy HH:mm') : 'nunca'; } catch { return ''; }
};

// Chama a Edge Function de gestão da instância traduzindo o `{ erro }` dela
// (mesmo desembrulho que invokeMemberFn faz em supabase-store).
async function invocarInstancia(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('whatsapp-instancia', { body });
  if (error) {
    let msg = error.message || 'Falha na operação';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ctx: any = (error as any).context;
    if (ctx && typeof ctx.json === 'function') {
      try { const j = await ctx.json(); if (j?.erro) msg = j.erro; } catch { /* ignora */ }
    }
    throw new Error(msg);
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

export default function WhatsAppAdmin() {
  const qc = useQueryClient();

  // ── Dados ─────────────────────────────────────────────────────────────────
  // Hoje existe uma instância só (a global 'regra3', do seed); a mais antiga é
  // ela. Multi-instância fica para quando o schema for usado por empresa.
  const { data: instancia, isLoading } = useQuery({
    queryKey: ['admin', 'whatsapp', 'instancia'],
    queryFn: async (): Promise<Instancia | null> => {
      const { data, error } = await db().from('whatsapp_instancia')
        .select('*').order('criado_em', { ascending: true }).limit(1);
      if (error) throw error;
      return (data?.[0] ?? null) as Instancia | null;
    },
  });

  const { data: vinculos = [] } = useQuery({
    queryKey: ['admin', 'whatsapp', 'vinculos'],
    queryFn: async (): Promise<Vinculo[]> => {
      const { data, error } = await db().from('whatsapp_vinculo').select('*').order('nome');
      if (error) throw error;
      return (data ?? []) as Vinculo[];
    },
  });

  const { data: conversas = [] } = useQuery({
    queryKey: ['admin', 'whatsapp', 'conversas'],
    queryFn: async (): Promise<Conversa[]> => {
      const { data, error } = await db().from('whatsapp_conversa')
        .select('*').order('atualizado_em', { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as Conversa[];
    },
  });

  // Mesma lista de buffets do seletor do CRM (RPC crm_buffets, só admin).
  const { data: buffets = [] } = useQuery({
    queryKey: ['admin', 'whatsapp', 'buffets'],
    queryFn: listarBuffets,
  });
  const nomeEmpresa = (id: string | null) =>
    buffets.find((b) => b.empresa_id === id)?.nome ?? '';

  const invalidarInstancia = () =>
    qc.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'instancia'] });

  // ── Instância: ações via Edge Function ────────────────────────────────────
  const [qrOpen, setQrOpen] = useState(false);
  const [qr, setQr] = useState<{ qrcode_base64?: string; pairing_code?: string } | null>(null);
  const [confirmaDesconectar, setConfirmaDesconectar] = useState(false);

  const mStatus = useMutation({
    mutationFn: () => invocarInstancia({ acao: 'status', instancia_id: instancia?.id }),
    onSuccess: (r) => {
      invalidarInstancia();
      toast.success(`Status: ${STATUS_LABEL[(r?.status ?? 'desconectada') as StatusInstancia].toLowerCase()}`);
    },
    onError: (e) => toast.error((e as Error).message || 'Erro ao consultar o status'),
  });

  const mConectar = useMutation({
    mutationFn: () => invocarInstancia({ acao: 'conectar', instancia_id: instancia?.id }),
    onSuccess: (r) => {
      setQr(r ?? null);
      setQrOpen(true);
      invalidarInstancia();
    },
    onError: (e) => toast.error((e as Error).message || 'Erro ao gerar o QR code'),
  });

  const mDesconectar = useMutation({
    mutationFn: () => invocarInstancia({ acao: 'desconectar', instancia_id: instancia?.id }),
    onSuccess: () => { invalidarInstancia(); toast.success('Instância desconectada'); },
    onError: (e) => toast.error((e as Error).message || 'Erro ao desconectar'),
  });

  const mReiniciar = useMutation({
    mutationFn: () => invocarInstancia({ acao: 'reiniciar', instancia_id: instancia?.id }),
    onSuccess: () => { invalidarInstancia(); toast.success('Instância reiniciada'); },
    onError: (e) => toast.error((e as Error).message || 'Erro ao reiniciar'),
  });

  const mWebhook = useMutation({
    mutationFn: () => invocarInstancia({ acao: 'configurar_webhook', instancia_id: instancia?.id }),
    onSuccess: () => toast.success('Webhook configurado na Evolution (mensagens vão para o n8n)'),
    onError: (e) => toast.error((e as Error).message || 'Erro ao configurar o webhook'),
  });

  // Enquanto o Dialog do QR está aberto, sonda o status a cada 5s: assim que o
  // usuário escaneia e a Evolution reporta 'conectada', fecha sozinho.
  useEffect(() => {
    if (!qrOpen || !instancia?.id) return;
    const timer = setInterval(async () => {
      try {
        const r = await invocarInstancia({ acao: 'status', instancia_id: instancia.id });
        invalidarInstancia();
        if (r?.status === 'conectada') {
          setQrOpen(false);
          toast.success('WhatsApp conectado!');
        }
      } catch { /* silencioso: tenta de novo no próximo tick */ }
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrOpen, instancia?.id]);

  // A Evolution ora devolve o base64 puro, ora já com o prefixo data-URI.
  const qrSrc = qr?.qrcode_base64
    ? (qr.qrcode_base64.startsWith('data:') ? qr.qrcode_base64 : `data:image/png;base64,${qr.qrcode_base64}`)
    : null;

  // ── Agente: formulário de configuração ────────────────────────────────────
  const [form, setForm] = useState({
    agente_ativo: false,
    atendimento_ativo: false,
    nome_agente: '',
    instrucoes_extra: '',
    empresa_atendimento_id: '',
    agenda_diaria: true,
    contas_a_vencer: true,
    leads_parados: true,
    dias_lead_parado: 3,
  });
  const [salvandoConfig, setSalvandoConfig] = useState(false);

  // Preenche quando a instância carrega. Amarrado ao id (e não ao objeto) de
  // propósito: o polling do QR refaz a query e não pode atropelar o que o
  // admin está digitando.
  useEffect(() => {
    if (!instancia) return;
    setForm({
      agente_ativo: instancia.agente_ativo,
      atendimento_ativo: instancia.atendimento_ativo,
      nome_agente: instancia.nome_agente,
      instrucoes_extra: instancia.instrucoes_extra ?? '',
      empresa_atendimento_id: instancia.empresa_atendimento_id ?? '',
      agenda_diaria: instancia.notificacoes?.agenda_diaria ?? true,
      contas_a_vencer: instancia.notificacoes?.contas_a_vencer ?? true,
      leads_parados: instancia.notificacoes?.leads_parados ?? true,
      dias_lead_parado: instancia.notificacoes?.dias_lead_parado ?? 3,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instancia?.id]);

  const salvarConfig = async () => {
    if (!instancia) return;
    if (!form.nome_agente.trim()) { toast.error('Informe o nome do agente'); return; }
    if (form.atendimento_ativo && !form.empresa_atendimento_id) {
      toast.error('Escolha a empresa que recebe os leads do atendimento');
      return;
    }
    setSalvandoConfig(true);
    try {
      const { error } = await db().from('whatsapp_instancia').update({
        agente_ativo: form.agente_ativo,
        atendimento_ativo: form.atendimento_ativo,
        nome_agente: form.nome_agente.trim(),
        instrucoes_extra: form.instrucoes_extra.trim() || null,
        empresa_atendimento_id: form.empresa_atendimento_id || null,
        notificacoes: {
          agenda_diaria: form.agenda_diaria,
          contas_a_vencer: form.contas_a_vencer,
          leads_parados: form.leads_parados,
          dias_lead_parado: Math.max(1, Number(form.dias_lead_parado) || 3),
        },
      }).eq('id', instancia.id);
      if (error) throw error;
      toast.success('Configuração do agente salva');
      invalidarInstancia();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar a configuração');
    } finally {
      setSalvandoConfig(false);
    }
  };

  // ── Equipe vinculada: CRUD ────────────────────────────────────────────────
  const [vincOpen, setVincOpen] = useState(false);
  const [vincEdit, setVincEdit] = useState<Vinculo | null>(null);
  const [vNome, setVNome] = useState('');
  const [vTelefone, setVTelefone] = useState('');
  const [vEmpresa, setVEmpresa] = useState('');
  const [vPapel, setVPapel] = useState<'gestor' | 'equipe'>('gestor');
  const [vNotif, setVNotif] = useState(true);
  const [vAtivo, setVAtivo] = useState(true);
  const [vBusy, setVBusy] = useState(false);
  const [vincExcluir, setVincExcluir] = useState<Vinculo | null>(null);

  const abrirVinculo = (v: Vinculo | null) => {
    setVincEdit(v);
    setVNome(v?.nome ?? '');
    // Gravado sem "+": devolve para o campo em E.164, que é o que ele fala.
    setVTelefone(v?.telefone ? `+${soDigitos(v.telefone)}` : '');
    setVEmpresa(v?.empresa_id ?? '');
    setVPapel(v?.papel ?? 'gestor');
    setVNotif(v?.recebe_notificacoes ?? true);
    setVAtivo(v?.ativo ?? true);
    setVincOpen(true);
  };

  const salvarVinculo = async () => {
    const tel = telefoneEmDigitos(vTelefone);
    if (!vNome.trim()) { toast.error('Informe o nome'); return; }
    if (!vEmpresa) { toast.error('Escolha o buffet'); return; }
    if (!telefoneValido(vTelefone) || !digitosValidos(tel)) {
      toast.error('Telefone inválido', { description: 'Confira o país e o número.' });
      return;
    }
    setVBusy(true);
    try {
      const payload = {
        empresa_id: vEmpresa,
        telefone: tel,
        nome: vNome.trim(),
        papel: vPapel,
        recebe_notificacoes: vNotif,
        ativo: vAtivo,
      };
      const { error } = vincEdit
        ? await db().from('whatsapp_vinculo').update(payload).eq('id', vincEdit.id)
        : await db().from('whatsapp_vinculo').insert(payload);
      if (error) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if ((error as any).code === '23505') throw new Error('Este telefone já está vinculado a alguém.');
        throw error;
      }
      toast.success(vincEdit ? 'Vínculo atualizado' : 'Telefone vinculado');
      setVincOpen(false);
      qc.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'vinculos'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar o vínculo');
    } finally {
      setVBusy(false);
    }
  };

  const excluirVinculo = async () => {
    if (!vincExcluir) return;
    try {
      const { error } = await db().from('whatsapp_vinculo').delete().eq('id', vincExcluir.id);
      if (error) throw error;
      toast.success('Vínculo removido');
      setVincExcluir(null);
      qc.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'vinculos'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao remover o vínculo');
    }
  };

  // ── Conversas: leitura ────────────────────────────────────────────────────
  const [convAberta, setConvAberta] = useState<Conversa | null>(null);

  const { data: mensagens = [], isLoading: carregandoMsgs } = useQuery({
    queryKey: ['admin', 'whatsapp', 'mensagens', convAberta?.id],
    enabled: !!convAberta,
    queryFn: async (): Promise<Mensagem[]> => {
      const { data, error } = await db().from('whatsapp_mensagem')
        .select('id, papel, conteudo, criado_em')
        .eq('conversa_id', convAberta!.id)
        .order('criado_em', { ascending: true });
      if (error) throw error;
      return (data ?? []) as Mensagem[];
    },
  });

  if (isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!instancia) {
    return (
      <div className="glass-strong rounded-2xl p-6 shadow-sm text-sm text-muted-foreground">
        Nenhuma instância de WhatsApp cadastrada. Rode a migration
        <code className="mx-1 rounded bg-muted px-1.5 py-0.5 text-xs">20260817120000_whatsapp_agente.sql</code>
        para criar a instância global.
      </div>
    );
  }

  const rotuloPapel = (p: Vinculo['papel']) => (p === 'gestor' ? 'Gestor' : 'Equipe');

  return (
    <div className="space-y-6">
      {/* ── 1. Instância ─────────────────────────────────────────────────── */}
      <section className="glass-strong rounded-2xl p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Phone className="h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold text-foreground">Instância</h2>
            <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${badgeStatus(instancia.status)}`}>
              {STATUS_LABEL[instancia.status]}
            </span>
          </div>
          <span className="text-xs text-muted-foreground">
            {instancia.apelido} · <code className="rounded bg-muted px-1 py-0.5">{instancia.instance_name}</code>
          </span>
        </div>

        <div className="mb-4 grid gap-2 text-sm sm:grid-cols-2">
          <p className="text-muted-foreground">
            Número conectado:{' '}
            <span className="font-medium text-foreground">
              {instancia.telefone ? fmtTelefone(instancia.telefone) : 'nenhum'}
            </span>
          </p>
          <p className="text-muted-foreground">
            Status checado em: <span className="font-medium text-foreground">{fmtData(instancia.status_em)}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => mStatus.mutate()} disabled={mStatus.isPending}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${mStatus.isPending ? 'animate-spin' : ''}`} />
            Atualizar status
          </Button>
          {instancia.status !== 'conectada' && (
            <Button size="sm" onClick={() => mConectar.mutate()} disabled={mConectar.isPending}>
              <QrCode className="mr-1.5 h-4 w-4" />
              {mConectar.isPending ? 'Gerando QR…' : 'Conectar'}
            </Button>
          )}
          {instancia.status === 'conectada' && (
            <Button variant="outline" size="sm" onClick={() => setConfirmaDesconectar(true)} disabled={mDesconectar.isPending}>
              <Unplug className="mr-1.5 h-4 w-4" />
              {mDesconectar.isPending ? 'Desconectando…' : 'Desconectar'}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => mReiniciar.mutate()} disabled={mReiniciar.isPending}>
            <RotateCw className={`mr-1.5 h-4 w-4 ${mReiniciar.isPending ? 'animate-spin' : ''}`} />
            Reiniciar
          </Button>
          <Button variant="outline" size="sm" onClick={() => mWebhook.mutate()} disabled={mWebhook.isPending}>
            <Webhook className="mr-1.5 h-4 w-4" />
            {mWebhook.isPending ? 'Configurando…' : 'Configurar webhook'}
          </Button>
        </div>
      </section>

      {/* ── 2. Agente ────────────────────────────────────────────────────── */}
      <section className="glass-strong rounded-2xl p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <Bot className="h-5 w-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">Agente</h2>
        </div>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-[13.5px] font-medium text-foreground">
                Agente ativo
                <InfoDica rotulo="Sobre: agente ativo">Liga/desliga todas as respostas automáticas</InfoDica>
              </span>
              <Switch checked={form.agente_ativo} onCheckedChange={(v) => setForm((f) => ({ ...f, agente_ativo: v }))} />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-[13.5px] font-medium text-foreground">
                Atendimento a leads
                <InfoDica rotulo="Sobre: atendimento a leads">Responder números desconhecidos (clientes finais)</InfoDica>
              </span>
              <Switch checked={form.atendimento_ativo} onCheckedChange={(v) => setForm((f) => ({ ...f, atendimento_ativo: v }))} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome do agente</label>
              <Input value={form.nome_agente} maxLength={80}
                onChange={(e) => setForm((f) => ({ ...f, nome_agente: e.target.value }))}
                placeholder="Assistente Regra 3" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Empresa que recebe os leads do atendimento
              </label>
              <Selecao
                value={form.empresa_atendimento_id}
                onChange={(v) => setForm((f) => ({ ...f, empresa_atendimento_id: v }))}
                vazio="Escolher…"
                className="text-sm font-medium"
                options={buffets.map((b) => ({ value: b.empresa_id, label: b.nome }))}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Instruções extras (tom de voz, faixas de preço, orientações)
            </label>
            <Textarea rows={4} maxLength={4000} value={form.instrucoes_extra}
              onChange={(e) => setForm((f) => ({ ...f, instrucoes_extra: e.target.value }))}
              placeholder="Ex.: Trate os clientes por 'você'. Festas infantis a partir de R$ 6 mil (faixa, nunca preço fechado)." />
          </div>

          {/* Notificações proativas (digest diário via n8n) */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Notificações diárias para a equipe
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {([
                { k: 'agenda_diaria' as const, t: 'Agenda do dia' },
                { k: 'contas_a_vencer' as const, t: 'Contas a vencer' },
                { k: 'leads_parados' as const, t: 'Leads parados' },
              ]).map(({ k, t }) => (
                <div key={k} className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                  <span className="text-[13.5px] text-foreground">{t}</span>
                  <Switch checked={form[k]} onCheckedChange={(v) => setForm((f) => ({ ...f, [k]: v }))} />
                </div>
              ))}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5">
                <span className="text-[13.5px] text-foreground">Lead parado após (dias)</span>
                <Input type="number" min={1} max={30} value={form.dias_lead_parado}
                  onChange={(e) => setForm((f) => ({ ...f, dias_lead_parado: Number(e.target.value) }))}
                  className="w-16 text-center" />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={salvarConfig} disabled={salvandoConfig}>
              {salvandoConfig ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </div>
      </section>

      {/* ── 3. Equipe vinculada ──────────────────────────────────────────── */}
      <section className="glass-strong rounded-2xl p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            <h2 className="flex items-center gap-1.5 text-base font-semibold text-foreground">
              Equipe vinculada
              <InfoDica rotulo="Sobre a equipe vinculada">
                Quem manda mensagem por um destes telefones conversa com o agente no <strong>modo gestor</strong>,
                com os dados do buffet vinculado. Os demais números caem no modo atendimento (leads).
              </InfoDica>
            </h2>
          </div>
          <Button size="sm" onClick={() => abrirVinculo(null)}>
            <Plus className="mr-1.5 h-4 w-4" /> Vincular telefone
          </Button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5">Nome</th>
                <th className="whitespace-nowrap px-4 py-2.5">Telefone</th>
                <th className="hidden px-4 py-2.5 sm:table-cell">Buffet</th>
                <th className="px-4 py-2.5">Papel</th>
                <th className="hidden px-4 py-2.5 text-center md:table-cell">Notificações</th>
                <th className="px-4 py-2.5 text-center">Ativo</th>
                <th className="px-4 py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {vinculos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum telefone vinculado ainda.
                  </td>
                </tr>
              ) : (
                vinculos.map((v) => (
                  <tr key={v.id} className={`border-b border-border/60 transition-colors last:border-0 hover:bg-primary/[0.03] ${v.ativo ? '' : 'opacity-60'}`}>
                    <td className="px-4 py-3 font-medium text-foreground">{v.nome}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{fmtTelefone(v.telefone)}</td>
                    <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">{nomeEmpresa(v.empresa_id)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                        v.papel === 'gestor' ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                      }`}>
                        {rotuloPapel(v.papel)}
                      </span>
                    </td>
                    <td className="hidden px-4 py-3 text-center text-muted-foreground md:table-cell">
                      {v.recebe_notificacoes ? 'Sim' : 'Não'}
                    </td>
                    <td className="px-4 py-3 text-center text-muted-foreground">{v.ativo ? 'Sim' : 'Não'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" onClick={() => abrirVinculo(v)} title="Editar vínculo"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => setVincExcluir(v)} title="Remover vínculo"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── 4. Conversas recentes ────────────────────────────────────────── */}
      <section className="glass-strong rounded-2xl p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">Conversas recentes</h2>
        </div>

        {conversas.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhuma conversa ainda. Elas aparecem aqui quando o agente começar a responder.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2.5">Contato</th>
                  <th className="px-4 py-2.5">Modo</th>
                  <th className="hidden px-4 py-2.5 sm:table-cell">Empresa</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Última atividade</th>
                </tr>
              </thead>
              <tbody>
                {conversas.map((c) => (
                  <tr key={c.id} onClick={() => setConvAberta(c)}
                    className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-primary/[0.03]">
                    <td className="px-4 py-3">
                      <span className="block font-medium text-foreground">{c.nome_contato || fmtTelefone(c.telefone)}</span>
                      {c.nome_contato && (
                        <span className="block text-xs text-muted-foreground">{fmtTelefone(c.telefone)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                          c.modo === 'gestor' ? 'bg-primary/15 text-primary' : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                        }`}>
                          {c.modo === 'gestor' ? 'Gestor' : 'Atendimento'}
                        </span>
                        {c.transferida_em && (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-amber-600 dark:text-amber-400">
                            Transferida
                          </span>
                        )}
                        {c.encerrada_em && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                            Encerrada
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">{nomeEmpresa(c.empresa_id)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{fmtData(c.atualizado_em)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── QR code de conexão ───────────────────────────────────────────── */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="glass-strong sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Conectar WhatsApp</DialogTitle>
            <DialogDescription>
              No celular: WhatsApp → Aparelhos conectados → Conectar um aparelho.
              A tela fecha sozinha quando conectar.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-3">
            {qrSrc ? (
              // Fundo branco de propósito: QR em tema escuro não escaneia.
              <img src={qrSrc} alt="QR code de conexão do WhatsApp" className="h-56 w-56 rounded-lg bg-white p-2" />
            ) : (
              <div className="flex h-56 w-56 items-center justify-center rounded-lg bg-muted">
                <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              </div>
            )}
            {qr?.pairing_code && (
              <p className="text-center text-xs text-muted-foreground">
                Ou use o código de pareamento:{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 font-semibold text-foreground">{qr.pairing_code}</code>
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setQrOpen(false)}>Fechar</Button>
            <Button variant="outline" onClick={() => mConectar.mutate()} disabled={mConectar.isPending}>
              {mConectar.isPending ? 'Gerando…' : 'Gerar novo QR'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Adicionar/editar vínculo ─────────────────────────────────────── */}
      <Dialog open={vincOpen} onOpenChange={setVincOpen}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <TituloComDica dica="Esse telefone passa a conversar com o agente no modo gestor, vendo os dados do buffet escolhido.">
              {vincEdit ? 'Editar vínculo' : 'Vincular telefone'}
            </TituloComDica>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
              <Input value={vNome} onChange={(e) => setVNome(e.target.value)} maxLength={100}
                placeholder="Ex.: Maria (financeiro)" autoFocus />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                Telefone
                <InfoDica rotulo="Sobre: telefone">
                  É o número que identifica esta pessoa no WhatsApp. Escolha o país à esquerda.
                  O DDI entra sozinho.
                </InfoDica>
              </label>
              <TelefoneInput value={vTelefone} onChange={setVTelefone} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Buffet</label>
              <Selecao
                value={vEmpresa}
                onChange={setVEmpresa}
                vazio="Escolher…"
                className="text-sm font-medium"
                options={buffets.map((b) => ({ value: b.empresa_id, label: b.nome }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Papel</label>
              <Selecao
                value={vPapel}
                onChange={(v) => setVPapel(v as 'gestor' | 'equipe')}
                className="text-sm font-medium"
                options={[
                  { value: 'gestor', label: 'Gestor · consulta e escreve (criar lead, mover etapa…)' },
                  { value: 'equipe', label: 'Equipe · só consulta' },
                ]}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <span className="text-[13.5px] text-foreground">Recebe notificações</span>
                <Switch checked={vNotif} onCheckedChange={setVNotif} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <span className="text-[13.5px] text-foreground">Ativo</span>
                <Switch checked={vAtivo} onCheckedChange={setVAtivo} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setVincOpen(false)}>Cancelar</Button>
            <Button onClick={salvarVinculo} disabled={vBusy}>{vBusy ? 'Salvando…' : 'Salvar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Mensagens da conversa (só leitura) ───────────────────────────── */}
      <Dialog open={!!convAberta} onOpenChange={(o) => { if (!o) setConvAberta(null); }}>
        <DialogContent className="glass-strong sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-primary" />
              {convAberta?.nome_contato || (convAberta ? fmtTelefone(convAberta.telefone) : '')}
            </DialogTitle>
            <DialogDescription>
              {convAberta?.modo === 'gestor' ? 'Modo gestor' : 'Modo atendimento'}
              {convAberta?.empresa_id ? ` · ${nomeEmpresa(convAberta.empresa_id)}` : ''}
              {convAberta ? ` · ${fmtData(convAberta.atualizado_em)}` : ''}
            </DialogDescription>
          </DialogHeader>

          {carregandoMsgs ? (
            <div className="flex min-h-[20vh] items-center justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            </div>
          ) : (
            <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
              {mensagens.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Conversa sem mensagens.</p>
              ) : (
                mensagens.map((m) => (
                  m.papel === 'sistema' ? (
                    <p key={m.id} className="py-1 text-center text-xs italic text-muted-foreground">{m.conteudo}</p>
                  ) : (
                    <div key={m.id} className={`flex ${m.papel === 'assistant' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap ${
                        m.papel === 'assistant' ? 'bg-primary/10 text-foreground' : 'bg-muted text-foreground'
                      }`}>
                        {m.conteudo}
                        <span className="mt-1 block text-right text-[10px] text-muted-foreground">
                          {fmtData(m.criado_em)}
                        </span>
                      </div>
                    </div>
                  )
                ))
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Desconectar derruba a sessão do número — pede confirmação. */}
      <ConfirmDialog
        open={confirmaDesconectar}
        onOpenChange={setConfirmaDesconectar}
        title="Desconectar o WhatsApp"
        description="A instância sai da conta do WhatsApp e o agente para de receber mensagens até alguém escanear o QR de novo. Continuar?"
        confirmLabel="Desconectar"
        onConfirm={() => mDesconectar.mutate()}
      />

      <ConfirmDialog
        open={!!vincExcluir}
        onOpenChange={(o) => { if (!o) setVincExcluir(null); }}
        title="Remover vínculo"
        description={`"${vincExcluir?.nome ?? ''}" perde o acesso de gestor pelo WhatsApp. As conversas já registradas continuam no histórico.`}
        confirmLabel="Remover"
        onConfirm={excluirVinculo}
      />
    </div>
  );
}
