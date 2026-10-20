// Formulário de operação em POPUP — criar e editar sem sair da lista.
// Em telas baixas o conteúdo rola dentro do diálogo (max-h + overflow), então
// o formulário inteiro continua alcançável no celular.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useOperacoesEscopo } from '@/hooks/use-operacoes-escopo';
import {
  getTipos, empresaDoDono, getEquipeDoBuffet, criarOperacao, updateOperacao,
  ehOperacaoDeDegustacao, ehTipoDeDegustacao,
  COR_TIPO_PADRAO, type Operacao, type OperacaoInsert,
} from '@/lib/operacoes-store';
import ClientePicker from '@/components/crm/ClientePicker';
import LocalInput from '@/components/LocalInput';
import TipoPicker from '@/components/operacoes/TipoPicker';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import { Check, Loader2, Lock, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Operação em edição; null = criar uma nova. */
  operacao: Operacao | null;
  /**
   * Buffet dono da operação nova. Vem de quem abriu o diálogo (a tela sabe qual
   * buffet está em foco) — ler o seletor daqui daria valor velho, porque este
   * componente monta junto com a página e não é remontado a cada troca.
   */
  buffetId?: string | null;
  /**
   * Operação NOVA já preenchida. Usado quando um negócio é fechado no funil:
   * o que foi vendido (cliente, valor, data, local, convidados) vira o ponto de
   * partida da execução, em vez de ser redigitado.
   */
  inicial?: {
    lead_id: string;
    cliente_id: string | null;
    cliente_nome: string;
    name?: string;
    titulo_negocio?: string;
    event_date?: string;
    convidados?: number | null;
    valor_proposta?: number | null;
    local_evento?: string;
  } | null;
  /** Chamado após salvar (na criação recebe a operação nova). */
  onSalvo?: (op: Operacao) => void;
}

export default function OperacaoFormDialog({ open, onOpenChange, operacao, buffetId, inicial, onSalvo }: Props) {
  const editando = !!operacao;
  /*
    Operação de DEGUSTAÇÃO: nasce da agenda comercial, sem cliente, valor nem
    negócio, e o dia é o da degustação (remarcar na agenda leva a operação
    junto). As telas de Operações não abrem este formulário para ela; se um
    caminho novo abrir, o cliente não é exigido, os campos de venda somem e a
    data fica travada, para a operação não se desencontrar da agenda.
  */
  const ehDegustacao = editando && ehOperacaoDeDegustacao(operacao);
  const qc = useQueryClient();
  const { isAdmin } = useOperacoesEscopo();
  // Ao editar, o dono é o que a operação já tem; ao criar, o buffet em foco.
  const donoId = operacao?.user_id ?? buffetId ?? '';

  const [eventDate, setEventDate] = useState('');
  const [name, setName] = useState('');
  const [tipoKey, setTipoKey] = useState('');
  // Cliente agora é vínculo com o CRM. O nome anda junto só como cópia, para as
  // telas que ainda leem `cliente_nome`.
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [clienteNome, setClienteNome] = useState('');
  /** Negociação que originou esta operação. Nunca editável na tela: é história. */
  const [leadId, setLeadId] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [convidados, setConvidados] = useState('');
  const [valor, setValor] = useState('');
  const [local, setLocal] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [notes, setNotes] = useState('');
  const [salvando, setSalvando] = useState(false);

  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos-ativos'], enabled: open, queryFn: () => getTipos(true) });
  // Na criação os tipos de degustação ficam de fora: a degustação nasce pela
  // agenda, e a operação dela vem com o checklist do pacote do Calendário.
  // Criada aqui, ela nasceria sem degustação e sem checklist.
  const tiposParaCriar = tipos.filter((x) => !ehTipoDeDegustacao(x.key));
  // Buffet dono → empresa do CRM: é ela que diz de quem são os clientes.
  const { data: empresaId = null } = useQuery({
    queryKey: ['empresa-do-dono', donoId], enabled: open && !!donoId, queryFn: () => empresaDoDono(donoId),
  });
  // Equipe como PESSOAS do buffet (id + nome), não como lista de nomes: o
  // responsável agora é vínculo.
  const { data: equipe = [] } = useQuery({
    queryKey: ['equipe-do-buffet', empresaId],
    enabled: open && !!empresaId,
    queryFn: () => getEquipeDoBuffet(empresaId!),
  });

  // Recarrega os campos a cada abertura (nova operação ou edição de outra).
  // Ao criar, `inicial` (negócio fechado no funil) entra como ponto de partida.
  useEffect(() => {
    if (!open) return;
    const base = operacao ?? inicial ?? null;
    setEventDate(base?.event_date ?? '');
    setName(base?.name ?? '');
    // Tipo não vem do funil: o tipo do negócio (dim_tipo_evento) e o da operação
    // (operacao_tipos) são catálogos diferentes, e é ele que define o checklist.
    setTipoKey(operacao?.tipo_key ?? '');
    setClienteId(base?.cliente_id ?? null);
    setClienteNome(base?.cliente_nome ?? '');
    setLeadId(operacao?.lead_id ?? inicial?.lead_id ?? null);
    setTitulo(base?.titulo_negocio ?? '');
    setConvidados(base?.convidados != null ? String(base.convidados) : '');
    setValor(base?.valor_proposta != null ? String(base.valor_proposta) : '');
    setLocal(base?.local_evento ?? '');
    setResponsavel(operacao?.responsavel_usuario_id ?? '');
    setNotes(operacao?.notes ?? '');
  }, [open, operacao, inicial]);

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. As checagens do salvar ficam
  // como rede de segurança.
  const falta = {
    data: !eventDate,
    tipo: !tipoKey,
    nome: !name.trim(),
    cliente: !clienteId && !ehDegustacao,
  };
  const incompleto = Object.values(falta).some(Boolean);
  const BORDA_FALTA = '!border-destructive';

  const salvar = async () => {
    if (!donoId) { toast.error('Escolha o buffet no seletor antes de criar a operação'); return; }
    if (!eventDate) { toast.error('Informe a data do evento'); return; }
    if (!name.trim()) { toast.error('Dê um nome ao evento'); return; }
    if (!tipoKey) { toast.error('Escolha o tipo de evento'); return; }
    // Evento sem cliente não existe: é ele que liga a operação ao funil e ao
    // financeiro — sem cliente, o negócio não teria como nascer fechado no CRM.
    // A degustação é a exceção: os clientes dela estão na agenda.
    if (!clienteId && !ehDegustacao) { toast.error('Escolha o cliente do evento'); return; }
    setSalvando(true);
    try {
      // `user_id` fica FORA daqui: ele é do cadastro, não da edição. Mandá-lo
      // no update transferiria a operação de buffet sem ninguém pedir.
      const payload: Omit<OperacaoInsert, 'user_id'> = {
        name: name.trim(),
        event_date: eventDate,
        tipo_key: tipoKey,
        cliente_id: clienteId,
        lead_id: leadId,
        titulo_negocio: titulo.trim(),
        convidados: convidados.trim() ? Number(convidados) : null,
        valor_proposta: valor.trim() ? Number(valor.replace(',', '.')) : null,
        local_evento: local.trim(),
        responsavel_usuario_id: responsavel || null,
        notes: notes.trim(),
      };
      let salva: Operacao;
      if (ehDegustacao) {
        // Só o que é da execução. Data, cliente, negócio e valores ficam como
        // o banco deixou: a data é a da degustação, e o resto ela não tem.
        salva = await updateOperacao(operacao!.id, {
          name: payload.name,
          local_evento: payload.local_evento,
          responsavel_usuario_id: payload.responsavel_usuario_id,
          notes: payload.notes,
        });
        toast.success('Operação atualizada');
        qc.invalidateQueries({ queryKey: ['operacao', operacao!.id] });
      } else if (editando) {
        salva = await updateOperacao(operacao!.id, payload);
        toast.success('Operação atualizada');
        qc.invalidateQueries({ queryKey: ['operacao', operacao!.id] });
        qc.invalidateQueries({ queryKey: ['operacao-acoes', operacao!.id] });
      } else {
        // Só na criação o dono é definido: o buffet em foco.
        salva = await criarOperacao({ ...payload, user_id: donoId });
        toast.success('Operação criada com o checklist do tipo escolhido');
      }
      qc.invalidateQueries({ queryKey: ['operacoes'] });
      qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
      qc.invalidateQueries({ queryKey: ['crm', 'clientes'] });
      // Criar direto também registra o negócio FECHADO no funil (ver
      // criarOperacao) — o kanban e a bandeja "Do funil" precisam recarregar.
      qc.invalidateQueries({ queryKey: ['crm', 'leads'] });
      qc.invalidateQueries({ queryKey: ['negocios-fechados'] });
      onOpenChange(false);
      // `cliente_nome` é derivado do vínculo e não volta no insert/update — vai
      // daqui, onde já está em tela. Quem encadeia o faturamento depende dele.
      onSalvo?.({ ...salva, cliente_nome: clienteNome });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar a operação');
    } finally {
      setSalvando(false);
    }
  };

  const label = 'mb-0.5 block text-[11.5px] font-medium text-muted-foreground';
  // Controles 4px mais baixos que o padrão: com 10 campos, isso é o que faz o
  // formulário caber numa tela de notebook sem rolagem.
  const campo = 'h-9 text-sm';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Coluna com miolo rolável: o popup nunca passa da tela e o rodapé com
          os botões fica sempre à vista, mesmo em tela baixa. */}
      {/*
        Sem `max-h` próprio: o padrão do DialogContent usa `dvh`, que é a altura
        que existe DE VERDADE no celular. Com `92vh` o diálogo ficava mais alto
        que a área visível (a barra do navegador não entra na conta de `vh`), o
        miolo não tinha onde rolar e o rodapé — que é fixo — subia para o meio
        da tela, por cima dos campos.
      */}
      <DialogContent className="glass-strong flex w-[calc(100vw-1.5rem)] flex-col gap-3 p-4 sm:max-w-2xl sm:p-5">
        <DialogHeader>
          <TituloComDica
            dica={
              ehDegustacao
                ? 'Dia, hora e clientes da degustação se mudam na Agenda comercial. A operação acompanha sozinha.'
                : editando
                  ? 'Ajuste os dados do evento. Prazos em "dias antes" acompanham a nova data.'
                  : inicial
                    ? 'Dados trazidos do negócio fechado. Confira a data e escolha o tipo: é ele que define o checklist.'
                    : 'O checklist do tipo escolhido é criado junto com a operação. Degustação não se cria aqui: ela nasce na Agenda comercial e já chega com o checklist do pacote.'
            }
          >
            {editando ? 'Editar evento' : 'Novo evento'}
          </TituloComDica>
        </DialogHeader>

        {/* gap menor e scrollbar fina: com 10 campos, cada pixel de altura
            economizado é uma rolagem a menos. */}
        <div className="-mx-1 -my-1 grid min-h-0 flex-1 grid-cols-1 gap-x-4 gap-y-3 overflow-y-auto p-1 pr-2 [scrollbar-width:thin] sm:grid-cols-2">
          <div>
            <label className={label}>Data do evento *</label>
            {ehDegustacao ? (
              <p
                className="glass-input flex h-9 cursor-not-allowed items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground"
                // A operação não sabe se a degustação já aconteceu: o texto vale
                // antes e depois, sem mandar remarcar a que não se remarca mais.
                title="A data é a da degustação e acompanha a Agenda comercial."
              >
                {eventDate ? eventDate.split('-').reverse().join('/') : ''}
                <Lock className="ml-auto h-3 w-3 shrink-0" />
              </p>
            ) : (
              <Input className={cn(campo, falta.data && BORDA_FALTA)} type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
            )}
          </div>
          <div>
            <label className={label}>Tipo de evento *</label>
            {/* Depois de criada, a operação não troca de tipo: o checklist
                nasceu do tipo escolhido e já está sendo executado — trocar
                deixaria a operação classificada como uma coisa e trabalhando
                como outra. */}
            {editando ? (
              <p
                className="glass-input flex h-9 cursor-not-allowed items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground"
                title="O tipo não muda depois de criada: ele define o checklist da operação."
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tipos.find((x) => x.key === tipoKey)?.color ?? COR_TIPO_PADRAO }} />
                {tipos.find((x) => x.key === tipoKey)?.label ?? tipoKey}
                <Lock className="ml-auto h-3 w-3 shrink-0" />
              </p>
            ) : (
              <TipoPicker
                tipos={tiposParaCriar}
                value={tipoKey}
                onChange={setTipoKey}
                podeCriar={isAdmin}
                className={cn('h-9 px-3 py-0', falta.tipo && BORDA_FALTA)}
              />
            )}
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Nome do evento *</label>
            <Input className={cn(campo, falta.nome && BORDA_FALTA)} value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Casamento Ana & Pedro" maxLength={120} />
          </div>
          {/* Os campos da venda. A degustação não tem nenhum deles: os
              clientes estão na agenda, e ela não tem valor nem convidados. */}
          {!ehDegustacao && (
            <>
              <div>
                <label className={label}>Cliente *</label>
                <ClientePicker
                  empresaId={empresaId}
                  value={clienteId}
                  nomeAtual={clienteNome}
                  onChange={(id, nome) => { setClienteId(id); setClienteNome(nome); }}
                  className={cn('h-9', falta.cliente && BORDA_FALTA)}
                />
              </div>
              <div>
                <label className={label}>Título do negócio</label>
                <Input className={campo} value={titulo} onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Como o negócio é chamado internamente" maxLength={120} />
              </div>
              <div>
                <label className={label}>Quantidade de convidados</label>
                {/* Inteiro não negativo: meio convidado não existe. */}
                <Input
                  className={campo} type="number" inputMode="numeric" min={0} step={1}
                  value={convidados}
                  onChange={(e) => setConvidados(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ex.: 150"
                />
              </div>
              <div>
                <label className={label}>Valor da proposta (R$)</label>
                <Input className={campo} type="number" min={0} step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Ex.: 25000,00" />
              </div>
            </>
          )}
          {/* Linha inteira: com o CEP na frente, o local dividindo a coluna com
              outro campo deixava um punhado de pixels para o nome do espaço. */}
          <div className="sm:col-span-2">
            <label className={label}>Local do evento</label>
            <LocalInput value={local} onChange={setLocal} maxLength={160} />
          </div>
          <div>
            <label className={label}>Responsável</label>
            <ResponsavelPicker
              value={responsavel} pessoas={equipe} onChange={setResponsavel} className="h-9 w-full justify-between"
              // O nome que a operação já traz vale só para o responsável que veio gravado.
              nomeAtual={operacao && responsavel === operacao.responsavel_usuario_id ? operacao.responsible : null}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Observações importantes</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="min-h-0 text-sm"
              placeholder="Restrições alimentares, combinados, detalhes do contrato…" maxLength={2000} />
          </div>
        </div>

        {/* Mesmo rodapé do formulário do Calendário: ação principal PRIMEIRO,
            à esquerda, com ícone — e "Cancelar" ao lado, discreto. Os dois
            popups de "Novo evento" precisam ser a mesma coisa. */}
        <DialogFooter className="justify-start sm:justify-start">
          <Button
            onClick={salvar}
            disabled={salvando || incompleto}
            title={incompleto && !salvando ? 'Preencha os campos com borda vermelha' : undefined}
            className="gap-1.5"
          >
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Salvar evento'}
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="gap-1.5">
            <X className="h-4 w-4" /> Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
