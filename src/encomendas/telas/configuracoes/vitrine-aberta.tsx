import { Power } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { mascararHora } from '@/encomendas/dominio/recebimento';
import { NOMES_DOS_DIAS, type DiaDeFuncionamento } from '@/encomendas/dominio/retirada';
import { errosDaVitrineAberta, ORDEM_DOS_DIAS_DA_SEMANA, VITRINE_ABERTA_PADRAO, vitrineAbertaDe, type VitrineAberta } from '@/encomendas/dominio/vitrine-aberta';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { useSalvarConfiguracao } from '../produtos/usar-salvar-configuracao';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { useConfiguracaoDoCartao } from './usar-configuracao-da-pagina';

/**
 * Vitrine aberta (06/11/2026): a chave manual (a vitrine ligada ou desligada a qualquer hora) e o horário automático,
 * ligado ou não: por dia da semana (a semana começa na segunda), aberta ou fechada e das tantas às tantas, no horário de
 * São Paulo.
 */
export function SecaoVitrineAberta() {
  const atual = useConfiguracaoDoCartao();
  const id = useId();
  const [vitrine, setVitrine] = useState<VitrineAberta>(VITRINE_ABERTA_PADRAO);
  const [erros, setErros] = useState<string[]>([]);
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  // vem do que está guardado uma vez só: salvar outra parte não apaga o que está sendo mudado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setVitrine(vitrineAbertaDe(atual.data.vitrineAberta));
  }, [atual.data]);

  const mudar = (parte: Partial<VitrineAberta>) => {
    setVitrine((v) => ({ ...v, ...parte }));
    setErros([]);
    setSalvo(false);
  };
  const mudarDia = (i: number, parte: Partial<DiaDeFuncionamento>) => {
    setVitrine((v) => ({ ...v, dias: v.dias.map((d, n) => (n === i ? { ...d, ...parte } : d)) }));
    setErros([]);
    setSalvo(false);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // dia fechado não guarda horas
    const limpa: VitrineAberta = { ...vitrine, dias: vitrine.dias.map((d) => (d.aberto ? d : { aberto: false, inicio: '', fim: '' })) };
    const problemas = errosDaVitrineAberta(limpa);
    setErros(problemas);
    if (!problemas.length) salvar.mutate({ vitrineAberta: limpa });
  }

  // o botão liga e desliga na hora (09/11/2026): grava só `ligada` sobre o que está guardado (o horário sendo mudado
  // aqui fica para o Salvar); se não gravar, o botão volta
  const ligar = useSalvarConfiguracao(() => undefined);
  function alternar() {
    const ligada = !vitrine.ligada;
    setVitrine((v) => ({ ...v, ligada }));
    ligar.mutate((guardada) => ({ vitrineAberta: { ...vitrineAbertaDe(guardada.vitrineAberta), ligada } }), {
      onError: () => setVitrine((v) => ({ ...v, ligada: !ligada })),
    });
  }
  // um de cada vez: o Salvar também grava a chave, que pode voltar se o botão não gravar
  const ocupado = salvar.isPending || ligar.isPending || !atual.data;

  return (
    <SecaoDeConfiguracao titulo="Vitrine aberta" icone={Power}>
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao>
            <Button
              type="button"
              variant="outline"
              aria-pressed={vitrine.ligada}
              disabled={ocupado}
              onClick={alternar}
              className={cn('w-fit', vitrine.ligada ? 'bg-accent text-accent-foreground' : 'text-muted-foreground')}
            >
              <Power aria-hidden />
              <span className="sr-only">Vitrine </span>
              {vitrine.ligada ? 'Ligada' : 'Desligada'}
            </Button>
            <div className="flex items-center gap-2">
              <Checkbox id={`${id}-automatico`} checked={vitrine.automatico} onCheckedChange={(v) => mudar({ automatico: v === true })} />
              <Label htmlFor={`${id}-automatico`} className="cursor-pointer leading-snug">
                Abrir e fechar sozinha pelo horário
              </Label>
            </div>
            {vitrine.automatico && (
              <ul className="grid grid-cols-1 gap-2" aria-label="Horário da vitrine">
                {ORDEM_DOS_DIAS_DA_SEMANA.map((i) => {
                  const nome = NOMES_DOS_DIAS[i];
                  const d = vitrine.dias[i];
                  return (
                    <li
                      key={nome}
                      aria-label={nome}
                      className="grid min-h-[3.25rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-md border border-border/70 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Checkbox id={`${id}-dia-${i}`} checked={d.aberto} onCheckedChange={(v) => mudarDia(i, { aberto: v === true })} />
                        <Label htmlFor={`${id}-dia-${i}`} className="cursor-pointer">
                          {nome}
                        </Label>
                      </div>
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
            )}
            {erros.length > 0 && (
              <Alerta className="mb-0">
                {erros.map((e) => (
                  <p key={e}>{e}</p>
                ))}
              </Alerta>
            )}
            {(salvar.isError || ligar.isError) && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar vitrine" salvo={salvo} desabilitado={ocupado} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
