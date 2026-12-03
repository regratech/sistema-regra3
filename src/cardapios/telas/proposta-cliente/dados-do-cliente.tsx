import type { Evento } from '@/cardapios/nucleo/modelo';
import { emailInvalido, formatarHorario, formatarTelefone, horarioInvalido } from '@/cardapios/lib/formato';
import { CampoConvidados } from '../cardapio/campo-convidados';
import { useEditor } from '../cardapio/editor';
import { CampoLigado } from '../proposta/campos';
import { idDoCampo } from '../proposta/proposta';

type CampoDeTexto = Exclude<keyof Evento, 'data' | 'horario' | 'horarioFim'>;

const ANTES_DA_DATA: readonly [CampoDeTexto, string][] = [
  ['cliente', 'Cliente'],
  ['telefone', 'Telefone'],
  ['email', 'E-mail'],
  ['tipoEvento', 'Tipo de evento'],
];

const DEPOIS_DO_HORARIO: readonly [CampoDeTexto, string][] = [
  ['local', 'Local'],
  ['cidade', 'Cidade'],
];

/** O que o campo dos convidados diz quando a pessoa tenta seguir sem ele. */
export const CONVIDADOS_OBRIGATORIOS = 'O número de convidados é obrigatório.';
/** O que os horários dizem quando a pessoa tenta seguir sem os dois (pedido da dona de 06/10/2026). */
export const HORARIOS_OBRIGATORIOS = 'O horário de início e o horário final são obrigatórios.';

/** Faltam o horário de início ou o horário final do evento. */
export const faltamOsHorarios = (evento: Evento): boolean => (evento.horario ?? '').trim() === '' || (evento.horarioFim ?? '').trim() === '';

/**
 * Os dados do cliente e do evento de uma proposta, e o número de convidados, que é obrigatório (design de 28/09/2026 e
 * pedidos de 29 e 30/09). O horário de início é digitado só com os números. Por enquanto os dados são digitados;
 * este componente é o ponto de entrada da integração com o Sistema Regra3: quando ela vier, os dados do cliente
 * escolhido no sistema entram pelos mesmos comandos (`definirEvento` e `definirConvidados`).
 */
export function DadosDoCliente({
  faltamConvidados = false,
  faltamHorarios = false,
}: {
  /** A pessoa tentou seguir sem os convidados: o campo fica em destaque. */
  faltamConvidados?: boolean;
  /** A pessoa tentou seguir sem os dois horários: eles ficam em destaque. */
  faltamHorarios?: boolean;
}) {
  const { cardapio, ligar } = useEditor();
  const campo = ([nome, rotulo]: readonly [CampoDeTexto, string]) => (
    <CampoLigado
      key={nome}
      campo={`evento.${nome}`}
      rotulo={rotulo}
      valor={cardapio.evento[nome] ?? ''}
      comando={(valor) => ({ tipo: 'definirEvento', campo: nome, valor: nome === 'email' ? valor.trim() : valor })}
      {...(nome === 'telefone' ? { mascara: formatarTelefone, entrada: 'tel' as const, vazio: '(11) 99999-9999' } : {})}
      {...(nome === 'email' ? { validar: emailInvalido, entrada: 'email' as const, vazio: 'nome@email.com' } : {})}
    />
  );
  const data = ligar('evento.data', (valor: string) => ({ tipo: 'definirEvento', campo: 'data', valor }));
  const semHorarios = faltamHorarios && faltamOsHorarios(cardapio.evento);
  /** Um dos dois horários: digitado só com os números ("1234") e já aparece como 12:34 (pedido de 30/09/2026). */
  const horario = (nome: 'horario' | 'horarioFim', rotulo: string, vazio: string) => (
    <CampoLigado
      campo={`evento.${nome}`}
      rotulo={rotulo}
      valor={cardapio.evento[nome] ?? ''}
      vazio={vazio}
      comando={(valor) => ({ tipo: 'definirEvento', campo: nome, valor })}
      mascara={formatarHorario}
      validar={horarioInvalido}
      entrada="numeric"
      dica={semHorarios && (cardapio.evento[nome] ?? '').trim() === '' ? <span className="text-destructive">Obrigatório</span> : undefined}
    />
  );
  return (
    <div className="cartao flex max-w-3xl flex-col gap-5 p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {ANTES_DA_DATA.map(campo)}
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={idDoCampo('evento.data')} className="text-sm font-medium text-muted-foreground">
            Data
          </label>
          <input
            id={idDoCampo('evento.data')}
            type="date"
            className="campo-caixa"
            value={cardapio.evento.data ?? ''}
            onChange={(evento) => data.aoMudar(evento.target.value)}
            onBlur={data.aoTerminar}
          />
        </div>
        {/* Os horários de início e final lado a lado, obrigatórios (pedido da dona de 06/10/2026) */}
        <fieldset aria-label="Horário do evento" className="grid min-w-0 grid-cols-2 gap-4 sm:col-span-2">
          {horario('horario', 'Horário de início', 'Ex.: 19:30')}
          {horario('horarioFim', 'Horário final', 'Ex.: 23:00')}
          {semHorarios && (
            <p role="alert" className="col-span-2 text-[13px] text-destructive">
              {HORARIOS_OBRIGATORIOS}
            </p>
          )}
        </fieldset>
        {DEPOIS_DO_HORARIO.map(campo)}
      </div>
      <div className="border-t border-border/70 pt-5">
        <CampoConvidados erro={faltamConvidados && cardapio.convidados === null ? CONVIDADOS_OBRIGATORIOS : null} />
      </div>
    </div>
  );
}
