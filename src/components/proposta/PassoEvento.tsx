// A aba Evento do orçamento (pedido da dona, 16/10/2026): o evento como o
// sistema já tem, com as listas do sistema (tipo de evento, tipo de serviço,
// restrições, bebidas, UF), para ninguém digitar duas vezes. Com negócio, os
// campos são os do negócio e o Salvar devolve para lá; sem negócio, ficam na
// proposta. Ao lado, a operação do evento (só para conferir, com o link) e,
// junto das restrições, as do cadastro do cliente.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, ExternalLink, Plus } from 'lucide-react';
import { CampoCep, Campo, Grade, ListaChips, Texto } from '@/components/crm/Campos';
import Selecao, { type OpcaoSelecao } from '@/components/Selecao';
import CampoHora from '@/components/CampoHora';
import CodigoBadge from '@/components/CodigoBadge';
import InfoDica from '@/components/InfoDica';
import { BEBIDAS_COMUNS, RESTRICOES_COMUNS, TIPOS_SERVICO, UFS, type TipoEvento } from '@/lib/crm';
import { faltaNoEvento, linhaDasRestricoes, type ClienteDoEvento, type EventoDoOrcamento } from '@/lib/evento-do-orcamento';
import type { Operacao } from '@/lib/operacoes-store';
import { cn } from '@/lib/utils';

const LIVRE = '__livre';
const ehOutro = (v: string | null | undefined) => (v ?? '').trim().toLocaleLowerCase('pt-BR') === 'outro';
const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

export interface PassoEventoProps {
  evento: EventoDoOrcamento;
  onMudar: (e: EventoDoOrcamento) => void;
  /** Os tipos de evento do buffet; null = o orçamento não tem lista (Regra 3), o tipo é escrito. */
  tipos: TipoEvento[] | null;
  /** O negócio do orçamento: os campos são os dele. */
  negocio: { codigo?: number | null; titulo: string | null } | null;
  cliente: ClienteDoEvento | null;
  operacao: Operacao | null;
  podeEditar: boolean;
}

const Sobretitulo = ({ children }: { children: ReactNode }) => (
  <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>
);

export default function PassoEvento({ evento: e, onMudar, tipos, negocio, cliente, operacao, podeEditar }: PassoEventoProps) {
  const set = <K extends keyof EventoDoOrcamento>(k: K, v: EventoDoOrcamento[K]) => onMudar({ ...e, [k]: v });
  const falta = faltaNoEvento(e);

  // O tipo: a lista do buffet; o que foi escrito à mão antes aparece como uma opção a mais.
  const opcoesDeTipo: OpcaoSelecao[] = (tipos ?? []).map((t) => ({ value: t.id, label: t.nome }));
  if (e.tipoEventoLivre && !e.tipoEventoId) opcoesDeTipo.unshift({ value: LIVRE, label: e.tipoEventoLivre });
  const nomeDoTipo = (tipos ?? []).find((t) => t.id === e.tipoEventoId)?.nome ?? '';
  const escolherTipo = (v: string) => {
    if (v === LIVRE) return;
    const nome = (tipos ?? []).find((t) => t.id === v)?.nome ?? '';
    // Trocou para um tipo da lista: o texto do "Outro" e o escrito à mão saem.
    onMudar({ ...e, tipoEventoId: v, tipoEventoLivre: '', tipoEventoOutro: ehOutro(nome) ? e.tipoEventoOutro : '' });
  };

  // As restrições do cadastro do cliente que o evento ainda não tem.
  const doCliente = cliente ? linhaDasRestricoes(cliente.restricoes, cliente.restricoesObs) : '';
  const faltamDoCliente = (cliente?.restricoes ?? []).filter((r) => !e.restricoes.some((x) => x.toLowerCase() === r.toLowerCase()));
  const trazerDoCliente = () => onMudar({
    ...e,
    restricoes: [...e.restricoes, ...faltamDoCliente],
    restricoesObs: e.restricoesObs || cliente?.restricoesObs || '',
  });

  return (
    <section aria-label="Evento" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <fieldset disabled={!podeEditar} className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sobretitulo>
            O evento
            <InfoDica compacto rotulo="Sobre o evento">
              {negocio
                ? 'São os dados do negócio: o que mudar aqui vai para o negócio ao salvar, e a operação vê o mesmo. Os horários de início e fim são obrigatórios para a proposta.'
                : 'O que a proposta mostra do evento. Os horários de início e fim são obrigatórios para a proposta.'}
            </InfoDica>
          </Sobretitulo>
          {negocio && (
            <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
              <ClipboardList className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Do negócio {negocio.titulo || 'sem título'}</span>
              <CodigoBadge codigo={negocio.codigo} title="Código do negócio" />
            </span>
          )}
        </div>
        <Grade>
          <Campo label="Tipo de evento">
            {tipos ? (
              <Selecao value={e.tipoEventoId || (e.tipoEventoLivre ? LIVRE : '')} onChange={escolherTipo} vazio="Sem tipo"
                options={opcoesDeTipo} placeholder="Escolha o tipo" />
            ) : (
              <Texto value={e.tipoEventoLivre} onChange={(x) => set('tipoEventoLivre', x.target.value)} placeholder="Ex.: Casamento" aria-label="Tipo de evento" />
            )}
          </Campo>
          {/* "Outro" pergunta qual, como no negócio. */}
          {ehOutro(nomeDoTipo) ? (
            <Campo label="Qual é o tipo?">
              <Texto value={e.tipoEventoOutro} maxLength={120} onChange={(x) => set('tipoEventoOutro', x.target.value)} aria-label="Qual é o tipo?" />
            </Campo>
          ) : (
            <Campo label="Cerimonial">
              <Texto value={e.cerimonial} onChange={(x) => set('cerimonial', x.target.value)} aria-label="Cerimonial" />
            </Campo>
          )}
          <Campo label="Horário de início *" falta={falta.inicio}>
            <CampoHora value={e.horaInicio} onChange={(v) => set('horaInicio', v)} aria-label="Horário de início" disabled={!podeEditar} />
          </Campo>
          <Campo label="Horário final *" falta={falta.fim}>
            <CampoHora value={e.horaFim} onChange={(v) => set('horaFim', v)} aria-label="Horário final" placeholder="Ex.: 23:00" sugestao="23:00" disabled={!podeEditar} />
          </Campo>
          {ehOutro(nomeDoTipo) && (
            <Campo label="Cerimonial" className="col-span-2">
              <Texto value={e.cerimonial} onChange={(x) => set('cerimonial', x.target.value)} aria-label="Cerimonial" />
            </Campo>
          )}

          <Campo label="Nome do espaço" className="col-span-2">
            <Texto value={e.espaco} maxLength={160} onChange={(x) => set('espaco', x.target.value)} aria-label="Nome do espaço"
              placeholder="Ex.: Salão Jardim, Chácara do tio" />
          </Campo>
          <Campo label="CEP" dica="Preenche o endereço do evento sozinho">
            <CampoCep value={e.cep} onChange={(v) => set('cep', v)}
              onEndereco={(end) => onMudar({
                ...e, logradouro: end.logradouro || e.logradouro, bairro: end.bairro || e.bairro, cidade: end.cidade || e.cidade, uf: end.uf || e.uf,
              })} />
          </Campo>
          <Campo label="Número">
            <Texto value={e.numero} inputMode="numeric" onChange={(x) => set('numero', x.target.value)} aria-label="Número" />
          </Campo>
          <Campo label="Logradouro" className="col-span-2">
            <Texto value={e.logradouro} onChange={(x) => set('logradouro', x.target.value)} aria-label="Logradouro" />
          </Campo>
          <Campo label="Complemento">
            <Texto value={e.complemento} onChange={(x) => set('complemento', x.target.value)} aria-label="Complemento" />
          </Campo>
          <Campo label="Bairro">
            <Texto value={e.bairro} onChange={(x) => set('bairro', x.target.value)} aria-label="Bairro" />
          </Campo>
          <Campo label="Cidade">
            <Texto value={e.cidade} onChange={(x) => set('cidade', x.target.value)} aria-label="Cidade" placeholder="Ex.: Campinas" />
          </Campo>
          <Campo label="UF">
            <Selecao value={e.uf} onChange={(v) => set('uf', v)} vazio="Sem UF" options={UFS.map((u) => ({ value: u, label: u }))} />
          </Campo>

          <Campo label="Tipo de serviço" className="col-span-2">
            <ListaChips itens={e.tipoServico} onChange={(v) => set('tipoServico', v)} sugestoes={TIPOS_SERVICO} placeholder="Ex.: Empratado" />
          </Campo>
          <Campo label="Sobre o serviço" className="col-span-2">
            <Texto value={e.tipoServicoObs} onChange={(x) => set('tipoServicoObs', x.target.value)} aria-label="Sobre o serviço" />
          </Campo>

          <Campo label="Restrições alimentares" className="col-span-2" dica="Do evento: alergias e restrições dos convidados. Entram no resumo da proposta.">
            <ListaChips itens={e.restricoes} onChange={(v) => set('restricoes', v)} sugestoes={RESTRICOES_COMUNS} placeholder="Ex.: Glúten" />
          </Campo>
          {(doCliente || cliente?.preferencias) && (
            <div className="col-span-2 -mt-1 rounded border border-border/70 bg-muted/30 px-2.5 py-1.5 text-[12px]" aria-label="Restrições do cliente">
              {doCliente && (
                <p><span className="font-medium text-foreground">No cadastro de {cliente?.nome || 'cliente'}:</span> <span className="text-muted-foreground">{doCliente}</span></p>
              )}
              {cliente?.preferencias && (
                <p className="text-muted-foreground"><span className="font-medium text-foreground">Preferências:</span> {cliente.preferencias}</p>
              )}
              {faltamDoCliente.length > 0 && podeEditar && (
                <button type="button" onClick={trazerDoCliente}
                  className="mt-0.5 inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  <Plus className="h-3 w-3" /> Trazer para o evento
                </button>
              )}
            </div>
          )}
          <Campo label="Sobre as restrições" className="col-span-2">
            <Texto value={e.restricoesObs} onChange={(x) => set('restricoesObs', x.target.value)} aria-label="Sobre as restrições" />
          </Campo>
          <Campo label="Bebidas" className="col-span-2">
            <ListaChips itens={e.bebidas} onChange={(v) => set('bebidas', v)} sugestoes={BEBIDAS_COMUNS} placeholder="Ex.: Cerveja" />
          </Campo>
          <Campo label="Sobre as bebidas" className="col-span-2">
            <Texto value={e.bebidasObs} onChange={(x) => set('bebidasObs', x.target.value)} aria-label="Sobre as bebidas" />
          </Campo>
        </Grade>
      </fieldset>

      {operacao && (
        <aside aria-label="Na operação" className="h-fit space-y-1.5 rounded-md border border-border/70 p-3 lg:sticky lg:top-14">
          <Sobretitulo>
            Na operação
            <InfoDica compacto rotulo="Sobre a operação">O evento já está na operação. O que faltar aqui, como o local, vem dela.</InfoDica>
          </Sobretitulo>
          <p className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-foreground">
            <span className="truncate">{operacao.name || 'Operação'}</span>
            <CodigoBadge codigo={operacao.codigo} title="Código da operação" />
          </p>
          <dl className="space-y-1 text-[12.5px]">
            {([
              ['Data', dataBr(operacao.event_date)],
              ['Local', operacao.local_evento],
              ['Convidados', operacao.convidados ? String(operacao.convidados) : ''],
              ['Observações', operacao.notes],
            ] as [string, string | null | undefined][]).filter(([, v]) => (v ?? '').trim() !== '').map(([rotulo, valor]) => (
              <div key={rotulo} className="flex gap-2">
                <dt className="w-24 shrink-0 text-muted-foreground">{rotulo}</dt>
                <dd className={cn('min-w-0 flex-1 break-words', rotulo === 'Observações' && 'line-clamp-4 whitespace-pre-line')}>{valor}</dd>
              </div>
            ))}
          </dl>
          <Link to={`/operacoes/${operacao.id}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted">
            <ExternalLink className="h-3.5 w-3.5" /> Abrir a operação
          </Link>
        </aside>
      )}
    </section>
  );
}
