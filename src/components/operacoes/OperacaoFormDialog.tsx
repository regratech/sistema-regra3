// Formulário de operação em POPUP — criar e editar sem sair da lista.
// Em telas baixas o conteúdo rola dentro do diálogo (max-h + overflow), então
// o formulário inteiro continua alcançável no celular.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useMembership } from '@/hooks/use-membership';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getTipos, getClientesSugestoes, criarOperacao, updateOperacao, type Operacao,
} from '@/lib/operacoes-store';
import ComboboxBusca from '@/components/ComboboxBusca';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Operação em edição; null = criar uma nova. */
  operacao: Operacao | null;
  /** Chamado após salvar (na criação recebe a operação nova). */
  onSalvo?: (op: Operacao) => void;
}

export default function OperacaoFormDialog({ open, onOpenChange, operacao, onSalvo }: Props) {
  const editando = !!operacao;
  const qc = useQueryClient();
  const { user } = useAuth();
  const { ownerId } = useMembership();
  // Membro cria no calendário do dono; dono (e admin) no próprio.
  const donoId = ownerId ?? user?.id ?? '';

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
  const { data: clientes = [] } = useQuery({ queryKey: ['operacao-clientes'], enabled: open && !!user, queryFn: getClientesSugestoes });
  const { data: membros = [] } = useQuery({
    queryKey: ['membros', donoId], enabled: open && !!donoId, queryFn: () => getMyMembers(donoId),
  });
  const nomesEquipe = useMemo(() => membros.map((m) => m.name), [membros]);
  const trocouTipo = editando && !!tipoKey && tipoKey !== operacao?.tipo_key;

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
    if (!eventDate) { toast.error('Informe a data do evento'); return; }
    if (!name.trim()) { toast.error('Dê um nome ao evento'); return; }
    if (!tipoKey) { toast.error('Escolha o tipo de evento'); return; }
    setSalvando(true);
    try {
      const payload = {
        user_id: donoId,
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
        salva = await criarOperacao(payload);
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

  const label = 'mb-1 block text-xs font-medium text-muted-foreground';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Coluna com miolo rolável: o popup nunca passa da tela e o rodapé com
          os botões fica sempre à vista, mesmo em tela baixa. */}
      <DialogContent className="glass-strong flex max-h-[90vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editando ? 'Editar operação' : 'Nova operação'}</DialogTitle>
          <DialogDescription>
            {editando
              ? 'Ajuste os dados do evento. Prazos em "dias antes" acompanham a nova data.'
              : 'O checklist do tipo escolhido é criado junto com a operação.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
          <div>
            <label className={label}>Data do evento *</label>
            <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          </div>
          <div>
            <label className={label}>Tipo de evento *</label>
            <select value={tipoKey} onChange={(e) => setTipoKey(e.target.value)}
              className="glass-input w-full rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30">
              <option value="">Escolha o tipo…</option>
              {tipos.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
            {/* Trocar o tipo não mexe no checklist em andamento: as ações já
                criadas são trabalho do buffet. O pacote do tipo novo entra por
                escolha, no botão do checklist. */}
            {trocouTipo && (
              <p className="mt-1.5 text-[11.5px] text-amber-600 dark:text-amber-400">
                O checklist atual continua como está. Para trazer as ações padrão
                do novo tipo, use “Aplicar ações padrão” na tela da operação.
              </p>
            )}
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Nome do evento *</label>
            <Input value={name} onChange={(e) => setName(e.target.value)}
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
            />
          </div>
          <div>
            <label className={label}>Título do negócio</label>
            <Input value={titulo} onChange={(e) => setTitulo(e.target.value)}
              placeholder="Como o negócio é chamado internamente" maxLength={120} />
          </div>
          <div>
            <label className={label}>Quantidade de convidados</label>
            <Input type="number" min={0} value={convidados} onChange={(e) => setConvidados(e.target.value)} placeholder="Ex.: 150" />
          </div>
          <div>
            <label className={label}>Valor da proposta (R$)</label>
            <Input type="number" min={0} step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Ex.: 25000,00" />
          </div>
          <div>
            <label className={label}>Local do evento</label>
            <Input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Salão, endereço…" maxLength={160} />
          </div>
          <div>
            <label className={label}>Responsável</label>
            <ResponsavelPicker value={responsavel} options={nomesEquipe} onChange={setResponsavel} />
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Observações importantes</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
              placeholder="Restrições alimentares, combinados com o cliente, detalhes do contrato…" maxLength={2000} />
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
