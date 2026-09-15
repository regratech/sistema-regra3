// Cadastro/edição de um negócio do funil.
// O lead pode nascer de um cliente já cadastrado ou criar o cliente na hora —
// quem está atendendo no WhatsApp não pode ser obrigado a sair da tela.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AreaTexto, Campo, Grade, Secao, Selecao, Texto } from './Campos';
import SelecaoComOutro, { ehOutro } from '@/components/SelecaoComOutro';
import { useClientes, useCrm, useTiposEvento, useUsuarios } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { salvarCliente, salvarLead } from '@/lib/crm-store';
import {
  ETAPAS_FUNIL, MOTIVOS_PERDA, ORIGENS, mascaraTelefone, telefoneValidoOuVazio,
  type EtapaFunil, type Lead,
} from '@/lib/crm';
import TelefoneInput from '@/components/TelefoneInput';
import LocalInput from '@/components/LocalInput';

type FormState = {
  id?: string;
  cliente_id: string;
  titulo: string;
  tipo_evento_id: string;
  etapa_funil: EtapaFunil;
  data_desejada: string;
  pax_estimado: string;
  valor_estimado: string;
  local_evento: string;
  responsavel_usuario_id: string;
  observacoes: string;
  motivo_perda: string;
  /** Texto livre quando o motivo escolhido e "Outro" (coluna irma no banco). */
  motivo_perda_outro: string;
};

const vazio = (): FormState => ({
  cliente_id: '', titulo: '', tipo_evento_id: '', etapa_funil: 'novo',
  data_desejada: '', pax_estimado: '', valor_estimado: '', local_evento: '',
  responsavel_usuario_id: '', observacoes: '', motivo_perda: '', motivo_perda_outro: '',
});

export default function LeadForm({
  aberto, onFechar, lead,
}: {
  aberto: boolean;
  onFechar: () => void;
  lead?: Lead | null;
}) {
  const qc = useQueryClient();
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  // A empresa DO NEGÓCIO decide as listas: editar um negócio da Casa de Arte
  // com o filtro em "Todos os buffets" oferecia clientes e equipe de TODAS as
  // contas — dava para vincular um cliente de outro buffet sem perceber.
  const empresaDoRegistro = lead?.empresa_id ?? empresaAlvo ?? empresaId;
  const { data: clientes } = useClientes(empresaDoRegistro);
  const { data: tipos } = useTiposEvento();
  const { data: usuarios } = useUsuarios(empresaDoRegistro);

  const [f, setF] = useState<FormState>(vazio());
  const [novoCliente, setNovoCliente] = useState(false);
  const [nc, setNc] = useState({ nome: '', telefone: '', origem: '' });
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setNovoCliente(false);
    setNc({ nome: '', telefone: '', origem: '' });
    setF(lead ? {
      id: lead.id,
      cliente_id: lead.cliente_id,
      titulo: lead.titulo ?? '',
      tipo_evento_id: lead.tipo_evento_id ?? '',
      etapa_funil: lead.etapa_funil,
      data_desejada: lead.data_desejada ?? '',
      pax_estimado: lead.pax_estimado?.toString() ?? '',
      valor_estimado: lead.valor_estimado?.toString() ?? '',
      local_evento: lead.local_evento ?? '',
      responsavel_usuario_id: lead.responsavel_usuario_id ?? '',
      observacoes: lead.observacoes ?? '',
      motivo_perda: lead.motivo_perda ?? '',
      motivo_perda_outro: lead.motivo_perda_outro ?? '',
    } : vazio());
  }, [aberto, lead]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  async function salvar() {
    if (!empresaDoRegistro) return;

    let clienteId = f.cliente_id;

    if (novoCliente) {
      if (!nc.nome.trim()) { toast.error('Informe o nome do cliente.'); return; }
      if (!telefoneValidoOuVazio(nc.telefone)) {
        toast.error('O WhatsApp não é um número válido.', { description: 'Confira o país e o número.' });
        return;
      }
    } else if (!clienteId) {
      toast.error('Escolha o cliente do negócio.');
      return;
    }

    setSalvando(true);
    try {
      if (novoCliente) {
        const criado = await salvarCliente({
          empresa_id: empresaDoRegistro,
          nome: nc.nome.trim(),
          telefone: nc.telefone || null,
          origem: nc.origem || null,
          status: 'lead',
        });
        clienteId = criado.id;
        qc.invalidateQueries({ queryKey: ['crm', 'clientes'] });
      }

      await salvarLead({
        id: f.id,
        empresa_id: empresaDoRegistro,
        cliente_id: clienteId,
        titulo: f.titulo.trim() || null,
        tipo_evento_id: f.tipo_evento_id || null,
        etapa_funil: f.etapa_funil,
        data_desejada: f.data_desejada || null,
        pax_estimado: f.pax_estimado ? Number(f.pax_estimado) : null,
        valor_estimado: f.valor_estimado ? Number(f.valor_estimado) : null,
        local_evento: f.local_evento.trim() || null,
        responsavel_usuario_id: f.responsavel_usuario_id || null,
        observacoes: f.observacoes.trim() || null,
        motivo_perda: f.etapa_funil === 'perdido' ? (f.motivo_perda || null) : null,
        // So grava o texto livre quando o motivo E "Outro": senao fica lixo de
        // uma escolha que nao existe mais.
        motivo_perda_outro:
          f.etapa_funil === 'perdido' && ehOutro(f.motivo_perda)
            ? (f.motivo_perda_outro.trim() || null)
            : null,
      });

      qc.invalidateQueries({ queryKey: ['crm', 'leads'] });
      toast.success(f.id ? 'Negócio atualizado.' : 'Negócio criado.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{lead ? 'Editar negócio' : 'Novo negócio'}</DialogTitle>
        </DialogHeader>

        <Secao>
          {!lead && (
            <div className="flex gap-2">
              {[
                { v: false, t: 'Cadastrado' },
                { v: true, t: 'Cadastrar' },
              ].map(({ v, t }) => (
                <button
                  key={String(v)}
                  type="button"
                  onClick={() => setNovoCliente(v)}
                  className={
                    'rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors ' +
                    (novoCliente === v
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:text-foreground')
                  }
                >
                  {t}
                </button>
              ))}
            </div>
          )}

          {novoCliente && !lead ? (
            <Grade cols={3}>
              <Campo label="Nome do cliente *" className="col-span-2">
                <Texto value={nc.nome} onChange={(e) => setNc({ ...nc, nome: e.target.value })} autoFocus />
              </Campo>
              <Campo label="WhatsApp" className="col-span-2">
                <TelefoneInput value={nc.telefone} onChange={(v) => setNc({ ...nc, telefone: v })} />
              </Campo>
              <Campo label="Como conheceu">
                <Selecao
                  value={nc.origem}
                  onChange={(v) => setNc({ ...nc, origem: v })}
                  vazio="Não informado"
                  options={ORIGENS}
                />
              </Campo>
            </Grade>
          ) : (
            <Campo label="Cliente *">
              <Selecao
                value={f.cliente_id}
                onChange={(v) => set('cliente_id', v)}
                vazio="Escolha o cliente"
                options={(clientes ?? []).map((c) => ({
                  value: c.id,
                  label: c.nome,
                  // Telefone na segunda linha: é o que separa dois clientes
                  // com o mesmo nome.
                  detalhe: c.telefone ? mascaraTelefone(c.telefone) : undefined,
                }))}
                disabled={!!lead}
              />
            </Campo>
          )}

          <Grade>
            <Campo label="Título do negócio" dica="Ex.: Casamento Ana & João" className="col-span-2">
              <Texto value={f.titulo} onChange={(e) => set('titulo', e.target.value)} />
            </Campo>
            <Campo label="Tipo de evento">
              <Selecao
                value={f.tipo_evento_id}
                onChange={(v) => set('tipo_evento_id', v)}
                vazio="Sem tipo"
                options={(tipos ?? []).map((t) => ({ value: t.id, label: t.nome }))}
              />
            </Campo>
            <Campo label="Etapa do funil">
              <Selecao
                value={f.etapa_funil}
                onChange={(v) => set('etapa_funil', v as EtapaFunil)}
                options={ETAPAS_FUNIL.map((e) => ({ value: e.value, label: e.label }))}
              />
            </Campo>
            <Campo label="Data desejada">
              <Texto type="date" value={f.data_desejada} onChange={(e) => set('data_desejada', e.target.value)} />
            </Campo>
            <Campo label="Convidados (estimativa)">
              {/* Número de pessoas: inteiro, não negativo. O `type=number` puro
                  aceitava "12,5" e "-3" — e meio convidado não existe. */}
              <Texto
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                placeholder="Ex.: 150"
                value={f.pax_estimado}
                onChange={(e) => set('pax_estimado', e.target.value.replace(/\D/g, ''))}
              />
            </Campo>
            <Campo label="Valor estimado (R$)">
              <Texto
                type="number"
                step="0.01"
                value={f.valor_estimado}
                onChange={(e) => set('valor_estimado', e.target.value)}
              />
            </Campo>
            <Campo label="Local do evento" className="col-span-2">
              <LocalInput value={f.local_evento} onChange={(v) => set('local_evento', v)} />
            </Campo>
            <Campo label="Responsável" className="col-span-2">
              <Selecao
                value={f.responsavel_usuario_id}
                onChange={(v) => set('responsavel_usuario_id', v)}
                vazio="Sem responsável"
                options={(usuarios ?? []).map((u) => ({ value: u.id, label: u.nome }))}
              />
            </Campo>
          </Grade>

          {f.etapa_funil === 'perdido' && (
            <Campo label="Motivo da perda *" dica="Sem motivo padronizado não existe relatório de perda">
              {/* "Outro" abre o campo do lado: é justamente no relatório de
                  perda que "Outro" não diz nada — e é ele que deveria mudar o
                  próximo orçamento. */}
              <SelecaoComOutro
                value={f.motivo_perda}
                onChange={(v) => set('motivo_perda', v)}
                outro={f.motivo_perda_outro}
                onOutroChange={(v) => set('motivo_perda_outro', v)}
                vazio="Escolha o motivo"
                options={MOTIVOS_PERDA.map((m) => ({ value: m, label: m }))}
                rotuloOutro="Qual foi o motivo?"
              />
            </Campo>
          )}

          <Campo label="Observações">
            <AreaTexto value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
          </Campo>
        </Secao>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
