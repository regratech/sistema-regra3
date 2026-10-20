// Nova ação: um formulário, não uma linha em branco.
//
// Antes o "+ Adicionar ação" inseria direto no banco uma linha vazia com prazo
// fixo de 30 dias, e a pessoa preenchia depois na tabela. Duas consequências
// chatas: a ação nascia sem texto (e o checklist de todo mundo ganhava uma
// linha muda, porque o admin ainda propaga), e o prazo de 30 dias decidia
// sozinho onde ela ia parar na lista.
//
// Aqui a ação só existe depois de completa: TODOS os campos do bloco são
// obrigatórios, inclusive as colunas que o admin criou. Cancelar não deixa
// rastro. As exceções: a coluna marcada como não obrigatória
// (`obrigatoria = false`), a que só se preenche depois que a ação acontece,
// como o "Resultado / próximo passo" da degustação; e o responsável (pedido do
// dono em 06/10/2026): a ação pode nascer sem dono e ser distribuída depois,
// como as que o filtro "Sem responsável" das Próximas ações já mostra.
import { useEffect, useMemo, useState } from 'react';
import { differenceInCalendarDays, format, parseISO, subDays } from 'date-fns';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { TituloComDica } from '@/components/InfoDica';
import CampoExtra from '@/components/CampoExtra';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import Selecao from '@/components/Selecao';
import { cn } from '@/lib/utils';
import { OPCOES_STATUS_ACAO } from '@/lib/operacoes-store';
import {
  campoPreenchido, colunaObrigatoria, type CamposExtras, type ColunaPersonalizada,
} from '@/lib/colunas-store';
import type { Workload } from '@/lib/supabase-store';

/** O que sai daqui — já pronto para virar linha de `calendario.actions`. */
/** O responsável é opcional aqui; o resto segue a regra da coluna. */
const obrigatoriaAqui = (c: ColunaPersonalizada): boolean =>
  c.chave !== 'responsavel' && colunaObrigatoria(c);

export interface NovaAcao {
  what_to_do: string;
  days_to_delivery: number | null;
  delivery_date: string | null;
  status: string;
  responsible: string;
  campos_extras: CamposExtras;
}

export default function NovaAcaoDialog({
  aberto, onFechar, bloco, colunas, dataDoEvento, responsaveis, workload, onAdicionar,
}: {
  aberto: boolean;
  onFechar: () => void;
  /** Nome do bloco que vai receber a ação. */
  bloco: string;
  /** As colunas DESTE bloco, na ordem da tabela — o formulário segue a tabela. */
  colunas: ColunaPersonalizada[];
  /** Data do evento: é dela que sai a conta entre "dias" e "entrega". */
  dataDoEvento: string;
  responsaveis: string[];
  workload?: Workload;
  onAdicionar: (dados: NovaAcao) => Promise<void>;
}) {
  const [texto, setTexto] = useState('');
  const [dias, setDias] = useState('');
  const [data, setData] = useState('');
  const [status, setStatus] = useState('Pendente');
  const [responsavel, setResponsavel] = useState('');
  const [extras, setExtras] = useState<CamposExtras>({});
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setTexto(''); setDias(''); setData('');
    setStatus('Pendente'); setResponsavel(''); setExtras({});
    setSalvando(false);
  }, [aberto]);

  // Dias e entrega são o MESMO dado visto de dois jeitos (a tabela já trabalha
  // assim): mexer num acerta o outro, para não existir ação com prazo de 20
  // dias entregando daqui a 40. Negativo = depois do evento (o pós da
  // degustação): prender em 0 gravava a data certa com prazo 0, e a ação
  // pulava para o dia do evento na próxima troca da data dele.
  const mudarDias = (v: string) => {
    setDias(v);
    const n = v === '' ? null : Number(v);
    if (n === null || !Number.isFinite(n) || !dataDoEvento) { setData(''); return; }
    setData(format(subDays(parseISO(dataDoEvento), n), 'yyyy-MM-dd'));
  };
  const mudarData = (v: string) => {
    setData(v);
    if (!v || !dataDoEvento) { setDias(''); return; }
    setDias(String(differenceInCalendarDays(parseISO(dataDoEvento), parseISO(v))));
  };

  const valorDa = (c: ColunaPersonalizada): unknown => {
    switch (c.chave) {
      case 'what_to_do': return texto;
      case 'dias': return dias === '' ? null : Number(dias);
      case 'data': return data;
      case 'status': return status;
      case 'responsavel': return responsavel;
      default: return extras[c.id];
    }
  };

  const faltando = useMemo(
    () => colunas.filter((c) => obrigatoriaAqui(c) && !campoPreenchido(c, valorDa(c))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [colunas, texto, dias, data, status, responsavel, extras],
  );

  // O texto é exigido mesmo que a coluna "O que fazer" não esteja na tabela
  // deste bloco: é por ele que a propagação encontra a ação no calendário dos
  // outros buffets. Ação sem texto chegaria lá como linha muda.
  const incompleto = faltando.length > 0 || texto.trim() === '';

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Adicionar só libera preenchido.
  const falta = (c: ColunaPersonalizada): boolean =>
    faltando.includes(c) || (c.chave === 'what_to_do' && texto.trim() === '');

  const adicionar = async () => {
    if (incompleto) return;
    setSalvando(true);
    try {
      await onAdicionar({
        what_to_do: texto.trim(),
        days_to_delivery: dias === '' ? null : Number(dias),
        delivery_date: data || null,
        status,
        responsible: responsavel,
        campos_extras: extras,
      });
      onFechar();
    } finally {
      setSalvando(false);
    }
  };

  const controle = (c: ColunaPersonalizada) => {
    const borda = falta(c) && BORDA_FALTA;
    switch (c.chave) {
      case 'what_to_do':
        return (
          <input
            autoFocus
            type="text"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={1000}
            placeholder="Ex.: Fotografar o cardápio finalizado"
            className={cn(estiloCampo, borda)}
          />
        );
      case 'dias':
        return (
          <input
            type="number"
            value={dias}
            onChange={(e) => mudarDias(e.target.value)}
            placeholder="30"
            className={cn(estiloCampo, '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none', borda)}
          />
        );
      case 'data':
        return (
          <input
            type="date"
            value={data}
            onChange={(e) => mudarData(e.target.value)}
            className={cn(estiloCampo, borda)}
          />
        );
      case 'status':
        return (
          <Selecao
            value={status}
            onChange={setStatus}
            options={OPCOES_STATUS_ACAO}
            className={cn(estiloCampo, borda)}
          />
        );
      case 'responsavel':
        return (
          <div className={cn('rounded-lg border border-border bg-background px-1 py-0.5', borda)}>
            <ResponsavelPicker
              value={responsavel}
              options={responsaveis}
              workload={workload}
              onChange={setResponsavel}
            />
          </div>
        );
      default:
        return (
          <div className={cn('rounded-lg border border-border bg-background px-1 py-0.5', borda)}>
            <CampoExtra
              coluna={c}
              valor={extras[c.id]}
              onChange={(v) => setExtras((e) => ({ ...e, [c.id]: v }))}
            />
          </div>
        );
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="glass-strong max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          {/* O lugar da nova é decidido em EventoDetalhePage (encaixeDaNova):
              pelo prazo na etapa em ordem de entrega, no fim nas outras. */}
          <TituloComDica dica={`A ação entra no bloco “${bloco}” pelo prazo, quando o bloco está na ordem de entrega (o que vence antes fica em cima). Se alguém escolheu outra ordem para o bloco, ela vai para o fim. Os campos são obrigatórios, menos os marcados como opcionais (o responsável pode ficar para depois). Depois de criada, dá para reposicioná-la arrastando a linha.`}>
            Nova ação
          </TituloComDica>
        </DialogHeader>

        {/* Dois por linha no celular também: são campos curtos, e um por linha
            empurraria o botão para fora da tela. "O que fazer" fica sozinho. */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
          {colunas.map((c) => (
            <div key={c.id} className={c.chave === 'what_to_do' ? 'col-span-2' : 'col-span-2 sm:col-span-1'}>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {c.label}
                {/* Em span: o rótulo continua sendo só o nome da coluna. */}
                {obrigatoriaAqui(c) && <span aria-hidden> *</span>}
                {!obrigatoriaAqui(c) && (
                  <span className="ml-1 font-normal normal-case tracking-normal text-muted-foreground/70">(opcional)</span>
                )}
              </label>
              {controle(c)}
            </div>
          ))}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          {faltando.length > 0 && (
            <p className="mr-auto text-[12.5px] text-muted-foreground">
              Falta preencher: <span className="font-semibold text-foreground">
                {faltando.map((c) => c.label).join(', ')}
              </span>.
            </p>
          )}
          <div className="flex flex-row gap-2">
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={onFechar}>
              Cancelar
            </Button>
            <Button
              className="flex-1 sm:flex-none"
              disabled={incompleto || salvando}
              title={incompleto && !salvando ? 'Preencha os campos com borda vermelha' : undefined}
              onClick={adicionar}
            >
              {salvando ? 'Adicionando…' : 'Adicionar'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A borda vermelha do obrigatório vazio. O `!` vence o `.glass-input`. */
const BORDA_FALTA = '!border-destructive';

const estiloCampo =
  'glass-input w-full rounded-lg px-3 py-2 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';
