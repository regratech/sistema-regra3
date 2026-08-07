// Criar / editar uma operação (evento fechado).
// Ao CRIAR, o checklist do tipo escolhido é instanciado na hora — por isso o
// tipo não é editável depois: trocar o tipo não deve apagar o trabalho feito.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useMembership } from '@/hooks/use-membership';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getTipos, getOperacao, getClientesSugestoes, criarOperacao, updateOperacao,
} from '@/lib/operacoes-store';
import ComboboxBusca from '@/components/ComboboxBusca';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import BarraFixa from '@/components/BarraFixa';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ClipboardList, ArrowLeft } from 'lucide-react';

export default function OperacaoFormPage() {
  const { id } = useParams<{ id: string }>();
  const editando = !!id;
  const navigate = useNavigate();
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

  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos-ativos'], queryFn: () => getTipos(true) });
  const { data: clientes = [] } = useQuery({ queryKey: ['operacao-clientes'], enabled: !!user, queryFn: getClientesSugestoes });
  const { data: membros = [] } = useQuery({
    queryKey: ['membros', donoId], enabled: !!donoId, queryFn: () => getMyMembers(donoId),
  });
  const nomesEquipe = useMemo(() => membros.map((m) => m.name), [membros]);

  const { data: operacao } = useQuery({
    queryKey: ['operacao', id], enabled: editando, queryFn: () => getOperacao(id!),
  });

  // Edição: preenche o formulário quando a operação chega.
  useEffect(() => {
    if (!operacao) return;
    setEventDate(operacao.event_date);
    setName(operacao.name);
    setTipoKey(operacao.tipo_key);
    setCliente(operacao.cliente_nome);
    setTitulo(operacao.titulo_negocio);
    setConvidados(operacao.convidados != null ? String(operacao.convidados) : '');
    setValor(operacao.valor_proposta != null ? String(operacao.valor_proposta) : '');
    setLocal(operacao.local_evento);
    setResponsavel(operacao.responsible);
    setNotes(operacao.notes);
  }, [operacao]);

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
      if (editando) {
        await updateOperacao(id!, payload);
        toast.success('Operação atualizada');
      } else {
        const op = await criarOperacao(payload);
        toast.success('Operação criada com o checklist do tipo escolhido');
        qc.invalidateQueries({ queryKey: ['operacoes'] });
        qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
        qc.invalidateQueries({ queryKey: ['operacao-clientes'] });
        navigate(`/operacoes/${op.id}`, { replace: true });
        return;
      }
      qc.invalidateQueries({ queryKey: ['operacoes'] });
      qc.invalidateQueries({ queryKey: ['operacao', id] });
      qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
      qc.invalidateQueries({ queryKey: ['operacao-clientes'] });
      navigate(`/operacoes/${id}`, { replace: true });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar a operação');
    } finally {
      setSalvando(false);
    }
  };

  const label = 'mb-1 block text-xs font-medium text-muted-foreground';

  return (
    <div className="max-w-3xl px-4 pb-4 md:px-8 md:pb-6">
      <BarraFixa>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => navigate(-1)} title="Voltar"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <ClipboardList className="h-5 w-5 text-primary" />
            {editando ? 'Editar operação' : 'Nova operação'}
          </h1>
        </div>
      </BarraFixa>

      <div className="glass-strong animate-fade-in rounded-2xl p-5 shadow-sm md:p-7">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label}>Data do evento *</label>
            <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          </div>
          <div>
            <label className={label}>Tipo de evento *</label>
            {editando ? (
              <p className="glass-input cursor-not-allowed rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground"
                title="O tipo define o checklist criado; ele não muda depois.">
                {tipos.find((x) => x.key === tipoKey)?.label ?? tipoKey}
              </p>
            ) : (
              <select value={tipoKey} onChange={(e) => setTipoKey(e.target.value)}
                className="glass-input w-full rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30">
                <option value="">Escolha o tipo…</option>
                {tipos.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
              </select>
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

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => navigate(-1)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar operação'}
          </Button>
        </div>
      </div>
    </div>
  );
}
