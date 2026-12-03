import { Clock, MapPin } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ENDERECO_VAZIO, type Endereco } from '@/encomendas/dominio/contas';
import { mascararHora } from '@/encomendas/dominio/recebimento';
import { errosDoHorarioDeFuncionamento, HORARIO_VAZIO, horarioConfigurado, NOMES_DOS_DIAS, TEXTO_COMBINAR_O_HORARIO, type HorarioDeFuncionamento } from '@/encomendas/dominio/retirada';
import { Alerta } from '../pedidos/alerta';
import { useSalvarConfiguracao } from '../produtos/usar-salvar-configuracao';
import { apararEndereco } from './aparar-endereco';
import { CamposDoEndereco } from './campos-do-endereco';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { useConfiguracaoDoCartao } from './usar-configuracao-da-pagina';

/** Endereço de retirada: os mesmos campos do endereço do cliente. Todos vazios: sem retirada no local. */
function SecaoEnderecoDeRetirada() {
  const atual = useConfiguracaoDoCartao();
  const [retirada, setRetirada] = useState<Endereco>(ENDERECO_VAZIO);
  const [erroDoCep, setErroDoCep] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  // os campos vêm do que está guardado uma vez só: salvar outra parte não apaga o que ainda está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setRetirada(atual.data.retirada ?? ENDERECO_VAZIO);
  }, [atual.data]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // O CEP pode ficar vazio; preenchido, tem 8 números.
    const cepRuim = retirada.cep.trim() !== '' && retirada.cep.replace(/\D/g, '').length !== 8;
    setErroDoCep(cepRuim ? 'CEP com 8 números.' : undefined);
    if (cepRuim) return;
    salvar.mutate({ retirada: apararEndereco(retirada) });
  }

  return (
    <SecaoDeConfiguracao titulo="Endereço de retirada" icone={MapPin}>
      {(id) => (
        <form onSubmit={enviar} noValidate aria-labelledby={id}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <CamposDoEndereco
              valor={retirada}
              aoMudar={(novo) => {
                setRetirada(novo);
                setErroDoCep(undefined);
                setSalvo(false);
              }}
              erros={{ cep: erroDoCep }}
              manterDigitado
              avisoDeCepNaoEncontrado="CEP não encontrado."
            />
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          {/* sem o guardado lido, salvar gravaria o vazio por cima dele */}
          <RodapeDaSecao rotulo="Salvar endereço" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}

/**
 * Horário de funcionamento para retirada (16/10/2026): por dia da semana, aberto ou fechado e das tantas às tantas. Nada
 * vem preenchido de fábrica: enquanto nenhum dia estiver aberto, a retirada fica "Combinar o horário com a loja". O
 * intervalo entre os horários não aparece (a pedido da dona): vale o já guardado (de fábrica, 30 minutos).
 */
function SecaoHorarioDeRetirada() {
  const idDosDias = useId();
  const atual = useConfiguracaoDoCartao();
  const [horario, setHorario] = useState<HorarioDeFuncionamento>(HORARIO_VAZIO);
  const [erros, setErros] = useState<string[]>([]);
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    if (atual.data.horarioDeRetirada) setHorario(atual.data.horarioDeRetirada);
  }, [atual.data]);

  const mudarDia = (i: number, parte: Partial<HorarioDeFuncionamento['dias'][number]>) => {
    setHorario((h) => ({ ...h, dias: h.dias.map((d, n) => (n === i ? { ...d, ...parte } : d)) }));
    setSalvo(false);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // dia fechado não guarda horas
    const limpo: HorarioDeFuncionamento = { ...horario, dias: horario.dias.map((d) => (d.aberto ? d : { aberto: false, inicio: '', fim: '' })) };
    const problemas = errosDoHorarioDeFuncionamento(limpo);
    setErros(problemas);
    if (!problemas.length) salvar.mutate({ horarioDeRetirada: limpo });
  }

  return (
    <SecaoDeConfiguracao titulo="Horário de funcionamento para retirada" icone={Clock}>
      {(id) => (
        <form onSubmit={enviar} noValidate aria-labelledby={id}>
          <CorpoDaSecao>
            {atual.data && !horarioConfigurado(atual.data.horarioDeRetirada) && (
              <p role="note" aria-label="Sem horário configurado" className="rounded-md border border-dashed border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
                Nenhum horário configurado. Até a configuração, na retirada o cliente vê &quot;{TEXTO_COMBINAR_O_HORARIO}&quot;. Marque os dias abertos e informe o início e o fim.
              </p>
            )}
            <ul className="grid grid-cols-1 gap-2">
              {NOMES_DOS_DIAS.map((nome, i) => {
                const d = horario.dias[i];
                return (
                  <li
                    key={nome}
                    aria-label={nome}
                    className="grid min-h-[3.25rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-md border border-border/70 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Checkbox id={`${idDosDias}-${i}`} checked={d.aberto} onCheckedChange={(v) => mudarDia(i, { aberto: v === true })} />
                      <Label htmlFor={`${idDosDias}-${i}`}>{nome}</Label>
                    </span>
                    {d.aberto ? (
                      <span className="col-span-2 flex items-center gap-2 sm:col-span-1">
                        <Input
                          aria-label={`${nome}: início`}
                          inputMode="numeric"
                          placeholder="09:00"
                          className="h-9 w-24 tabular-nums"
                          value={d.inicio}
                          onChange={(e) => mudarDia(i, { inicio: mascararHora(e.target.value) })}
                        />
                        <span className="text-sm text-muted-foreground">às</span>
                        <Input
                          aria-label={`${nome}: fim`}
                          inputMode="numeric"
                          placeholder="18:00"
                          className="h-9 w-24 tabular-nums"
                          value={d.fim}
                          onChange={(e) => mudarDia(i, { fim: mascararHora(e.target.value) })}
                        />
                      </span>
                    ) : (
                      <span className="text-right text-sm text-muted-foreground sm:text-left">Fechado</span>
                    )}
                  </li>
                );
              })}
            </ul>
            {erros.length > 0 && (
              <Alerta className="mb-0">
                {erros.map((e) => (
                  <p key={e}>{e}</p>
                ))}
              </Alerta>
            )}
            {salvar.isError && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar horário" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}

/** A aba Retirada das Configurações da loja: o endereço e o horário, cada um com o próprio Salvar. */
export function Retirada() {
  return (
    <div className="grid grid-cols-1 gap-5">
      <SecaoEnderecoDeRetirada />
      <SecaoHorarioDeRetirada />
    </div>
  );
}
