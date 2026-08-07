// Formulário de operação em POPUP — criar e editar sem sair da lista.
// Em telas baixas o conteúdo rola dentro do diálogo (max-h + overflow), então
// o formulário inteiro continua alcançável no celular.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useOperacoesEscopo } from '@/hooks/use-operacoes-escopo';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getTipos, getClientesSugestoes, criarOperacao, updateOperacao,
  COR_TIPO_PADRAO, type Operacao,
} from '@/lib/operacoes-store';
import ComboboxBusca from '@/components/ComboboxBusca';
import TipoPicker from '@/components/operacoes/TipoPicker';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Lock } from 'lucide-react';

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
  /** Chamado após salvar (na criação recebe a operação nova). */
  onSalvo?: (op: Operacao) => void;
}

export default function OperacaoFormDialog({ open, onOpenChange, operacao, buffetId, onSalvo }: Props) {
  const editando = !!operacao;
  const qc = useQueryClient();
  const { isAdmin } = useOperacoesEscopo();
  // Ao editar, o dono é o que a operação já tem; ao criar, o buffet em foco.
  const donoId = operacao?.user_id ?? buffetId ?? '';

  const [eventDate, setEventDate] = useState('');
  const [name, setName] = useState('');
  const [tipoKey, setTipoKey] = useState('');
  const [cliente, setCliente] = useState('');
  const [titulo, setTitulo] = useState('');
  const [convidados, setConvidados] = useState('');
  const [valor, setValor] = useState('');
  const [local, setLocal] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [notes, setNotes] = useState('');
  const [salvando, setSalvando] = useState(false);

  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos-ativos'], enabled: open, queryFn: () => getTipos(true) });
  const { data: clientes = [] } = useQuery({
    queryKey: ['operacao-clientes', donoId], enabled: open && !!donoId, queryFn: () => getClientesSugestoes(donoId),
  });
  const { data: membros = [] } = useQuery({
    queryKey: ['membros', donoId], enabled: open && !!donoId, queryFn: () => getMyMembers(donoId),
  });
  const nomesEquipe = useMemo(() => membros.map((m) => m.name), [membros]);

  // Recarrega os campos a cada abertura (nova operação ou edição de outra).
  useEffect(() => {
    if (!open) return;
    setEventDate(operacao?.event_date ?? '');
    setName(operacao?.name ?? '');
    setTipoKey(operacao?.tipo_key ?? '');
    setCliente(operacao?.cliente_nome ?? '');
    setTitulo(operacao?.titulo_negocio ?? '');
    setConvidados(operacao?.convidados != null ? String(operacao.convidados) : '');
    setValor(operacao?.valor_proposta != null ? String(operacao.valor_proposta) : '');
    setLocal(operacao?.local_evento ?? '');
    setResponsavel(operacao?.responsible ?? '');
    setNotes(operacao?.notes ?? '');
  }, [open, operacao]);

  const salvar = async () => {
    if (!donoId) { toast.error('Escolha o buffet no seletor antes de criar a operação'); return; }
    if (!eventDate) { toast.error('Informe a data do evento'); return; }
    if (!name.trim()) { toast.error('Dê um nome ao evento'); return; }
    if (!tipoKey) { toast.error('Escolha o tipo de evento'); return; }
    setSalvando(true);
    try {
      // `user_id` fica FORA daqui: ele é do cadastro, não da edição. Mandá-lo
      // no update transferiria a operação de buffet sem ninguém pedir.
      const payload = {
        name: name.trim(),
        event_date: eventDate,
        tipo_key: tipoKey,
        cliente_nome: cliente.trim(),
        titulo_negocio: titulo.trim(),
        convidados: convidados.trim() ? Number(convidados) : null,
        valor_proposta: valor.trim() ? Number(valor.replace(',', '.')) : null,
        local_evento: local.trim(),
        responsible: responsavel,
        notes: notes.trim(),
      };
      let salva: Operacao;
      if (editando) {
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
      qc.invalidateQueries({ queryKey: ['operacao-clientes'] });
      onOpenChange(false);
      onSalvo?.(salva);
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
      <DialogContent className="glass-strong flex max-h-[92vh] w-[calc(100vw-1.5rem)] flex-col gap-3 p-4 sm:max-w-2xl sm:p-5">
        <DialogHeader>
          <DialogTitle>{editando ? 'Editar operação' : 'Nova operação'}</DialogTitle>
          <DialogDescription>
            {editando
              ? 'Ajuste os dados do evento. Prazos em "dias antes" acompanham a nova data.'
              : 'O checklist do tipo escolhido é criado junto com a operação.'}
          </DialogDescription>
        </DialogHeader>

        {/* gap menor e scrollbar fina: com 10 campos, cada pixel de altura
            economizado é uma rolagem a menos. */}
        <div className="-mr-1 grid min-h-0 flex-1 grid-cols-1 gap-x-4 gap-y-3 overflow-y-auto pr-2 [scrollbar-width:thin] sm:grid-cols-2">
          <div>
            <label className={label}>Data do evento *</label>
            <Input className={campo} type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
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
                title="O tipo não muda depois de criada — ele define o checklist da operação."
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tipos.find((x) => x.key === tipoKey)?.color ?? COR_TIPO_PADRAO }} />
                {tipos.find((x) => x.key === tipoKey)?.label ?? tipoKey}
                <Lock className="ml-auto h-3 w-3 shrink-0" />
              </p>
            ) : (
              <TipoPicker
                tipos={tipos}
                value={tipoKey}
                onChange={setTipoKey}
                podeCriar={isAdmin}
                className="h-9 px-3 py-0"
              />
            )}
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Nome do evento *</label>
            <Input className={campo} value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Casamento Ana & Pedro" maxLength={120} />
          </div>
          <div>
            <label className={label}>Nome do cliente</label>
            <ComboboxBusca
              value={cliente}
              onChange={setCliente}
              options={clientes}
              placeholder="Escolher ou digitar…"
              searchPlaceholder="Buscar cliente ou digitar um novo…"
              emptyLabel="Digite o nome do cliente."
              maxLength={120}
              className="h-9"
            />
          </div>
          <div>
            <label className={label}>Título do negócio</label>
            <Input className={campo} value={titulo} onChange={(e) => setTitulo(e.target.value)}
              placeholder="Como o negócio é chamado internamente" maxLength={120} />
          </div>
          <div>
            <label className={label}>Quantidade de convidados</label>
            <Input className={campo} type="number" min={0} value={convidados} onChange={(e) => setConvidados(e.target.value)} placeholder="Ex.: 150" />
          </div>
          <div>
            <label className={label}>Valor da proposta (R$)</label>
            <Input className={campo} type="number" min={0} step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Ex.: 25000,00" />
          </div>
          <div>
            <label className={label}>Local do evento</label>
            <Input className={campo} value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Salão, endereço…" maxLength={160} />
          </div>
          <div>
            <label className={label}>Responsável</label>
            <ResponsavelPicker value={responsavel} options={nomesEquipe} onChange={setResponsavel} className="h-9 w-full justify-between" />
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Observações importantes</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="min-h-0 text-sm"
              placeholder="Restrições alimentares, combinados, detalhes do contrato…" maxLength={2000} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar operação'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
