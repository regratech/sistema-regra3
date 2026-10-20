// Criar uma degustação coletiva (dia, hora, duração, vagas, local e
// responsável), ou remarcar e mudar uma que já existe. O banco abre a
// operação dela ao criar e leva os clientes e a operação junto ao remarcar.
//
// Horário: montado com instanteDeBrasilia e lido com partesDeBrasilia, como no
// formulário do compromisso. Quem abre de outro fuso grava o horário que o
// buffet combinou.
//
// As regras de verdade moram no banco (horário do responsável ocupado, menos
// vagas do que clientes, responsável de outro buffet). Aqui a tela só avisa o
// que dá para saber antes e, quando o banco recusa, mostra a mensagem dele
// como veio.
//
// A individual quase nunca chega aqui (ela nasce com o compromisso do
// cliente), mas quando chega o horário dela vai pelo COMPROMISSO: na
// individual é o compromisso que manda e a degustação acompanha (gatilho
// crm_compromisso_degustacao). Mudar a degustação direto deixaria o cliente
// no horário velho e a operação no novo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { MapPin } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import { cn } from '@/lib/utils';
import CampoData from '@/components/CampoData';
import CampoHora from '@/components/CampoHora';
import { AreaTexto, Campo, Grade, Secao, Selecao, Texto } from './Campos';
import { useClientesDaDegustacao, useMeuUsuarioId, useNomesUsuarios, useUsuarios } from '@/hooks/use-crm';
import { criarDegustacao, mudarDegustacao, obterDegustacao, salvarCompromisso } from '@/lib/crm-store';
import { horaCompleta } from '@/lib/hora';
import {
  MEIOS_COMPROMISSO, duracaoMinutos, estaPendente, horaFalada, instanteDeBrasilia, partesDeBrasilia,
  somarDias, somarMinutos,
  type Degustacao, type MeioCompromisso,
} from '@/lib/agenda';
import { invalidarDaAgenda } from '@/lib/agenda-cache';

export interface NovaDegustacaoDialogProps {
  aberto: boolean;
  onFechar: () => void;
  /** O buffet da degustação nova. Na edição vale o da degustação. */
  empresaId: string | null;
  /** Dia e hora sugeridos para a nova (AAAA-MM-DD e HH:MM). */
  inicial?: { data?: string; hora?: string };
  /** Degustação que já existe: o diálogo vira "Remarcar ou mudar". */
  degustacao?: Degustacao | null;
  /** Depois de gravar, com a degustação como ficou. */
  onSalva?: (d: Degustacao) => void;
}

type FormState = {
  data: string;
  hora: string;
  /** Minutos. O fim sai do início mais a duração. */
  duracao: number;
  vagas: string;
  meio: MeioCompromisso;
  local: string;
  responsavel: string;
  observacoes: string;
};

/** De 1h a 3h, de meia em meia hora: é o que uma degustação dura. */
const DURACOES = [60, 90, 120, 150, 180];
const DURACAO_PADRAO = 120;
const VAGAS_PADRAO = 8;
const VAGAS_MAXIMO = 200;

/** A coletiva é presencial: no buffet ou fora (num salão parceiro, na casa do cliente). */
const MEIOS_DA_COLETIVA: MeioCompromisso[] = ['presencial_buffet', 'presencial_fora'];

/** 60 vira "1h" e 90 vira "1h30". */
function duracaoFalada(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h${m ? String(m).padStart(2, '0') : ''}`;
}

/**
 * O fim `min` minutos depois do início, escrito no fuso -03:00. A hora de fim
 * menor ou igual à de início cai no dia seguinte (a das 23h de 2h termina à 1h
 * do outro dia), como o fimDoDia do formulário do compromisso.
 */
function fimDaDegustacao(data: string, hora: string, min: number): string {
  const fim = partesDeBrasilia(somarMinutos(instanteDeBrasilia(data, hora), min)).hora;
  return instanteDeBrasilia(fim <= hora ? somarDias(data, 1) : data, fim);
}

/** Sem dia sugerido, a nova começa na próxima hora cheia (entre 8h e 20h). */
function proximaHoraCheia(): { data: string; hora: string } {
  const agora = partesDeBrasilia(new Date());
  const cheia = instanteDeBrasilia(agora.data, `${agora.hora.slice(0, 2)}:00`);
  const proxima = partesDeBrasilia(somarMinutos(cheia, 60));
  const h = Number(proxima.hora.slice(0, 2));
  if (h < 8) return { data: proxima.data, hora: '10:00' };
  if (h >= 20) return { data: somarDias(proxima.data, 1), hora: '10:00' };
  return { data: proxima.data, hora: proxima.hora };
}

function estadoInicial(d: Degustacao | null | undefined, ini: NovaDegustacaoDialogProps['inicial']): FormState {
  if (d) {
    const comeco = partesDeBrasilia(d.inicio);
    const duracao = duracaoMinutos(d.inicio, d.fim);
    return {
      data: comeco.data,
      hora: comeco.hora,
      duracao: duracao > 0 ? duracao : DURACAO_PADRAO,
      vagas: String(d.vagas),
      meio: d.meio,
      local: d.local ?? '',
      responsavel: d.responsavel_usuario_id ?? '',
      observacoes: d.observacoes ?? '',
    };
  }
  const sugestao = proximaHoraCheia();
  return {
    data: ini?.data || sugestao.data,
    hora: ini?.hora || sugestao.hora,
    duracao: DURACAO_PADRAO,
    vagas: String(VAGAS_PADRAO),
    meio: 'presencial_buffet',
    local: '',
    responsavel: '',
    observacoes: '',
  };
}

/** A mensagem que o banco devolveu (é o texto do raise, já em português). */
const mensagemDoErro = (e: unknown) =>
  (e as { message?: string } | null)?.message || 'Não foi possível salvar a degustação';

/** Inteiro de 1 a 200, ou `undefined` quando não é. */
function vagasValidas(v: string): number | undefined {
  const n = Number(v.trim());
  return v.trim() && Number.isInteger(n) && n >= 1 && n <= VAGAS_MAXIMO ? n : undefined;
}

export default function NovaDegustacaoDialog(props: NovaDegustacaoDialogProps) {
  // Enquanto o diálogo some na animação de fechar, o miolo continua com o que
  // estava na tela: quem chama costuma zerar a degustação junto com o
  // `aberto`, e o título piscaria "Nova degustação coletiva" no meio.
  const ultimo = useRef(props);
  if (props.aberto) ultimo.current = props;
  const p = ultimo.current;

  return (
    <Dialog open={props.aberto} onOpenChange={(v) => !v && props.onFechar()}>
      <DialogContent
        aria-describedby={undefined}
        className="grid max-h-[calc(100dvh-1.5rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-lg"
      >
        {/* O Radix desmonta o miolo ao fechar: cada abertura começa do que
            veio, e a lista da equipe só carrega quando alguém abre. */}
        <Formulario key={p.degustacao?.id ?? 'nova'} {...p} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ onFechar, empresaId, inicial, degustacao, onSalva }: Omit<NovaDegustacaoDialogProps, 'aberto'>) {
  const qc = useQueryClient();
  // Estado nasce uma vez por abertura: `inicial` costuma vir como objeto novo
  // a cada render, e reiniciar por ele apagaria o que a pessoa digita.
  const [f, setF] = useState<FormState>(() => estadoInicial(degustacao, inicial));
  const [salvando, setSalvando] = useState(false);

  // Na edição grava no buffet DA DEGUSTAÇÃO, nunca no de quem está mexendo.
  const empresaDoRegistro = degustacao?.empresa_id ?? empresaId;
  const ehIndividual = degustacao?.tipo === 'degustacao_individual';

  const { data: usuarios } = useUsuarios(empresaDoRegistro);
  const { data: nomesDaEquipe } = useNomesUsuarios();
  const { data: meuId } = useMeuUsuarioId();
  // Só a individual precisa do compromisso do cliente (é por ele que ela muda).
  const { data: clientes } = useClientesDaDegustacao(ehIndividual ? degustacao?.id : null);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((a) => ({ ...a, [k]: v }));

  // Responsável padrão na nova: quem está logado, se for da equipe deste
  // buffet. O admin olhando outro buffet não é, e o banco recusaria.
  useEffect(() => {
    if (degustacao || f.responsavel || !meuId || !usuarios) return;
    if (usuarios.some((u) => u.id === meuId)) setF((a) => ({ ...a, responsavel: meuId }));
  }, [degustacao, f.responsavel, meuId, usuarios]);

  const nomeDe = (id: string) => (nomesDaEquipe ?? []).find((u) => u.id === id)?.nome ?? '';
  // O responsável gravado pode ter perdido o acesso: ele aparece marcado
  // "sem acesso" em vez de o campo ficar vazio, e salvar pede para trocar.
  const opcoesEquipe = [
    ...(usuarios ?? []).map((u) => ({ value: u.id, label: u.nome })),
    ...(f.responsavel && usuarios && !usuarios.some((u) => u.id === f.responsavel)
      ? [{ value: f.responsavel, label: `${nomeDe(f.responsavel) || 'Pessoa'} (sem acesso)` }]
      : []),
  ];

  const opcoesDuracao = (DURACOES.includes(f.duracao) ? DURACOES : [...DURACOES, f.duracao].sort((a, b) => a - b))
    .map((m) => ({ value: String(m), label: duracaoFalada(m) }));

  // O meio que já estava gravado (uma individual por WhatsApp, por exemplo)
  // continua na lista para o campo não aparecer vazio.
  const opcoesMeio = MEIOS_COMPROMISSO.filter((m) => MEIOS_DA_COLETIVA.includes(m.value) || m.value === f.meio);

  const termina = useMemo(() => {
    if (!f.data || !horaCompleta(f.hora)) return '';
    const fim = fimDaDegustacao(f.data, f.hora, f.duracao);
    const p = partesDeBrasilia(fim);
    return p.data === f.data ? horaFalada(p.hora) : `${horaFalada(p.hora)} do dia seguinte`;
  }, [f.data, f.hora, f.duracao]);

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. As mesmas regras do salvar(),
  // que continua conferindo antes de gravar.
  const faltaDia = !f.data;
  const faltaInicio = !horaCompleta(f.hora);
  const vagasDigitadas = ehIndividual ? 1 : vagasValidas(f.vagas);
  const faltaVagas = vagasDigitadas === undefined
    || (!!degustacao && !ehIndividual && vagasDigitadas < degustacao.inscritos);
  const faltaResponsavel = !f.responsavel || (!!usuarios && !usuarios.some((u) => u.id === f.responsavel));
  const faltaLocal = f.meio === 'presencial_fora' && !f.local.trim();
  const faltaCampo = faltaDia || faltaInicio || faltaVagas || faltaResponsavel || faltaLocal;

  // A agenda, as vagas, os negócios e a operação da degustação.
  const invalidar = () => invalidarDaAgenda(qc);

  async function salvar() {
    if (salvando) return;
    if (!empresaDoRegistro) { toast.error('Escolha o buffet antes de criar a degustação'); return; }
    if (!f.data) { toast.error('Escolha o dia da degustação'); return; }
    if (!horaCompleta(f.hora)) { toast.error('Informe a hora de início'); return; }
    const vagas = ehIndividual ? 1 : vagasValidas(f.vagas);
    if (vagas === undefined) { toast.error(`As vagas precisam ser um número de 1 a ${VAGAS_MAXIMO}`); return; }
    // O banco recusa do mesmo jeito; aqui só poupa a ida.
    if (degustacao && !ehIndividual && vagas < degustacao.inscritos) {
      toast.error(`A degustação já tem mais clientes do que ${vagas} vagas`);
      return;
    }
    if (!f.responsavel) { toast.error('Escolha o responsável'); return; }
    if (usuarios && !usuarios.some((u) => u.id === f.responsavel)) {
      toast.error('Escolha um responsável que entre no sistema e seja deste buffet');
      return;
    }
    const fora = f.meio === 'presencial_fora';
    if (fora && !f.local.trim()) { toast.error('Informe o endereço da degustação'); return; }

    const inicio = instanteDeBrasilia(f.data, f.hora);
    const fim = fimDaDegustacao(f.data, f.hora, f.duracao);
    // Local só no presencial fora: no buffet não há endereço a guardar, e o
    // banco copia o local para o compromisso de cada cliente.
    const local = fora ? f.local.trim() : null;
    const observacoes = f.observacoes.trim() || null;
    const mudouHorario = !!degustacao && (
      new Date(inicio).getTime() !== new Date(degustacao.inicio).getTime()
      || new Date(fim).getTime() !== new Date(degustacao.fim).getTime());

    setSalvando(true);
    try {
      let salva: Degustacao | null;
      let aviso: string;
      if (!degustacao) {
        salva = await criarDegustacao({
          empresa_id: empresaDoRegistro,
          tipo: 'degustacao_coletiva',
          inicio, fim, meio: f.meio, local,
          responsavel_usuario_id: f.responsavel,
          vagas, observacoes,
        });
        // Sem dono no buffet o banco não tem onde abrir a operação: o painel
        // da degustação oferece abrir de novo.
        aviso = salva.operacao_id
          ? 'Degustação criada. A operação dela já está em Operações.'
          : 'Degustação criada, mas a operação dela não abriu. Dá para abrir pelo painel da degustação.';
      } else if (ehIndividual) {
        const doCliente = (clientes ?? []).find((c) => estaPendente(c.status));
        if (!doCliente) {
          toast.error('A degustação individual segue o compromisso do cliente, que não está mais marcado');
          return;
        }
        await salvarCompromisso({
          id: doCliente.id,
          empresa_id: doCliente.empresa_id,
          inicio, fim, meio: f.meio, local,
          responsavel_usuario_id: f.responsavel,
        });
        if (observacoes !== (degustacao.observacoes ?? null)) {
          await mudarDegustacao(degustacao.id, { observacoes });
        }
        salva = await obterDegustacao(degustacao.id);
        aviso = mudouHorario ? 'Degustação remarcada' : 'Degustação salva';
      } else {
        await mudarDegustacao(degustacao.id, {
          inicio, fim, meio: f.meio, local,
          responsavel_usuario_id: f.responsavel,
          vagas, observacoes,
        });
        salva = await obterDegustacao(degustacao.id);
        aviso = mudouHorario ? 'Degustação remarcada: os clientes e a operação foram junto.' : 'Degustação salva';
      }
      invalidar();
      toast.success(aviso);
      if (salva) onSalva?.(salva);
      onFechar();
    } catch (e) {
      // Horário ocupado, menos vagas do que clientes: o banco já diz o quê.
      toast.error(mensagemDoErro(e));
    } finally {
      setSalvando(false);
    }
  }

  const titulo = !degustacao ? 'Nova degustação coletiva' : 'Remarcar a degustação';

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-1.5">
          {titulo}
          {!degustacao ? (
            <InfoDica rotulo="Sobre a degustação coletiva">
              Um horário para vários clientes. Cada um entra com o seu compromisso e a sua baixa. Ao criar, a operação da degustação abre em Operações com o checklist do pacote.
            </InfoDica>
          ) : !ehIndividual && (
            <InfoDica rotulo="O que acontece ao remarcar">
              Os clientes a confirmar ou confirmados vão junto para o novo horário. A data da operação e a do checklist também mudam.
            </InfoDica>
          )}
        </DialogTitle>
      </DialogHeader>

      {/* A margem negativa com o padding devolve o espaço do anel de foco. */}
      <div className="scroll-fino -mx-1.5 space-y-5 overflow-y-auto px-1.5 py-2">
        <Secao>
          <Grade>
            <Campo label="Dia *" falta={faltaDia}>
              <CampoData
                valor={f.data}
                onChange={(v) => set('data', v)}
                compacto={false}
                title="Dia da degustação"
                placeholder="Escolha o dia"
                // O botão do dia não é combobox: a borda do Campo não chega nele.
                className={cn('w-full', faltaDia && '!border-destructive')}
              />
            </Campo>
            <Campo label="Início *" falta={faltaInicio}>
              <CampoHora value={f.hora} onChange={(v) => set('hora', v)} placeholder="Ex.: 14:00" />
            </Campo>
            <Campo label="Duração">
              <Selecao
                value={String(f.duracao)}
                onChange={(v) => { const n = Number(v); if (n) set('duracao', n); }}
                options={opcoesDuracao}
                busca={false}
              />
            </Campo>
            <div className="flex flex-col gap-1">
              <span className="text-[12.5px] font-medium text-muted-foreground">Termina</span>
              <div
                data-testid="termina"
                className="flex min-h-[38px] items-center rounded-lg border border-dashed border-border px-3 py-2 text-[13.5px] text-muted-foreground"
              >
                {termina || 'Escolha o início'}
              </div>
            </div>
            <Campo
              label="Vagas *"
              falta={faltaVagas}
              dica={ehIndividual
                ? 'A degustação individual é de um cliente só: a vaga é sempre uma.'
                : 'Ocupa vaga quem está a confirmar, confirmado ou já teve baixa (veio ou faltou). Não dá para deixar menos vagas do que clientes já dentro.'}
            >
              <Texto
                type="number"
                inputMode="numeric"
                min={1}
                max={VAGAS_MAXIMO}
                value={ehIndividual ? '1' : f.vagas}
                onChange={(e) => set('vagas', e.target.value)}
                disabled={ehIndividual}
              />
            </Campo>
            <Campo label="Meio">
              <Selecao
                value={f.meio}
                onChange={(v) => set('meio', v as MeioCompromisso)}
                options={opcoesMeio}
                busca={false}
              />
            </Campo>

            {f.meio === 'presencial_fora' ? (
              <Campo label="Local *" falta={faltaLocal} className="col-span-2" dica="O endereço vai para o compromisso de cada cliente e para a operação.">
                <Texto
                  value={f.local}
                  onChange={(e) => set('local', e.target.value)}
                  placeholder="Endereço"
                  maxLength={200}
                />
              </Campo>
            ) : f.meio === 'presencial_buffet' && (
              <div className="col-span-2 flex flex-col gap-1">
                <span className="text-[12.5px] font-medium text-muted-foreground">Local</span>
                <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-[13.5px] text-muted-foreground">
                  <MapPin className="h-4 w-4 shrink-0" /> No buffet
                </div>
              </div>
            )}

            <Campo
              label="Responsável *"
              falta={faltaResponsavel}
              className="col-span-2"
              dica="A degustação ocupa o horário dessa pessoa mesmo antes de entrar o primeiro cliente."
            >
              <Selecao
                value={f.responsavel}
                onChange={(v) => set('responsavel', v)}
                options={opcoesEquipe}
                placeholder="Escolha o responsável"
              />
            </Campo>

            <Campo label="Observações" className="col-span-2">
              <AreaTexto
                value={f.observacoes}
                onChange={(e) => set('observacoes', e.target.value)}
                placeholder="Ex.: Cardápio de casamento, com o chef"
                maxLength={1000}
              />
            </Campo>
          </Grade>
        </Secao>
      </div>

      <DialogFooter className="flex-row gap-2">
        <Button variant="ghost" className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={onFechar} disabled={salvando}>
          Cancelar
        </Button>
        <Button
          className="h-11 flex-1 sm:h-10 sm:flex-none"
          onClick={salvar}
          disabled={salvando || faltaCampo}
          title={!salvando && faltaCampo ? 'Preencha os campos com borda vermelha' : undefined}
        >
          {salvando ? 'Salvando…' : degustacao ? 'Salvar' : 'Criar degustação'}
        </Button>
      </DialogFooter>
    </>
  );
}
