import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Truck } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import InfoDica from '@/components/InfoDica';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useFrete } from '@/encomendas/dados/consultas-das-configuracoes';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { ENDERECO_VAZIO, formatarEndereco, type Endereco } from '@/encomendas/dominio/contas';
import { lerNumero } from '@/encomendas/dominio/dinheiro';
import {
  enderecoCompletoParaOFrete,
  errosDaConfiguracaoDoFrete,
  NOME_DO_VEICULO_DO_FRETE,
  REGRA_PADRAO_DO_FRETE,
  type ConfiguracaoDoFrete,
  type ModoDoFrete,
} from '@/encomendas/dominio/frete';
import { cn } from '@/lib/utils';
import { useConfiguracao } from '../pedido/dados';
import { SOBRETITULO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { apararEndereco } from './aparar-endereco';
import { Campo } from './campo';
import { CamposDoEndereco } from './campos-do-endereco';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { usePodeGravar } from './secao-regras';

const emTexto = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','));

/** A tabela do sistema, só para leitura, com os valores de `REGRA_PADRAO_DO_FRETE`. */
const TABELA_DO_SISTEMA: [rotulo: string, valor: string][] = [
  ['Taxa de saída (R$)', emTexto(REGRA_PADRAO_DO_FRETE.taxaDeSaida)],
  ['Km incluídos na taxa de saída', emTexto(REGRA_PADRAO_DO_FRETE.kmIncluidos)],
  ['Valor por km adicional (R$)', emTexto(REGRA_PADRAO_DO_FRETE.valorPorKm)],
  ['Valor mínimo (R$)', emTexto(REGRA_PADRAO_DO_FRETE.valorMinimo)],
  ['Limite de distância (km)', emTexto(REGRA_PADRAO_DO_FRETE.limiteKm)],
  ['Arredondar para cima a cada (R$)', emTexto(REGRA_PADRAO_DO_FRETE.arredondarPara)],
  ['Veículo das entregas', NOME_DO_VEICULO_DO_FRETE[REGRA_PADRAO_DO_FRETE.veiculo]],
  ['Multiplicador do carro', emTexto(REGRA_PADRAO_DO_FRETE.multiplicadorDoCarro)],
];

const MODOS: [ModoDoFrete, string][] = [
  ['sistema', 'Frete do sistema (pela distância)'],
  ['proprio', 'Frete próprio (valor fixo)'],
];

/** Uma caixa de marcar com a explicação no "i"; para quem só vê, o "i" estaria travado e a frase aparece embaixo. */
function CaixaComDica({ rotulo, dica, marcada, aoMudar }: { rotulo: string; dica: string; marcada: boolean; aoMudar(marcada: boolean): void }) {
  const id = useId();
  const pode = usePodeGravar();
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <Checkbox id={id} checked={marcada} onCheckedChange={(v) => aoMudar(v === true)} />
        <Label htmlFor={id} className="leading-snug">
          {rotulo}
        </Label>
        {pode && <InfoDica rotulo={`Sobre: ${rotulo}`}>{dica}</InfoDica>}
      </div>
      {!pode && <p className="mt-1 text-[13px] text-muted-foreground">{dica}</p>}
    </div>
  );
}

/**
 * Frete. Desde 04/11/2026 (pedido da dona): o frete do sistema, com a tabela travada (a mesma para todas as lojas,
 * `REGRA_PADRAO_DO_FRETE`), o liga/desliga e de onde saem as entregas; ou o frete próprio, um valor fixo para qualquer
 * entrega (sem medir a distância, o endereço de saída não entra na conta). Mudar não mexe no frete dos pedidos que já
 * existem (cada pedido guarda o seu).
 */
export function SecaoFrete() {
  const consultas = useQueryClient();
  const atual = useFrete();
  const configuracao = useConfiguracao();
  const id = useId();
  const [modo, setModo] = useState<ModoDoFrete>(REGRA_PADRAO_DO_FRETE.modo);
  const [ligado, setLigado] = useState(REGRA_PADRAO_DO_FRETE.calcularPorDistancia);
  const [valorProprio, setValorProprio] = useState('');
  const [saida, setSaida] = useState<Endereco>(ENDERECO_VAZIO);
  // o endereço de saída só abre quando as entregas saem de outro lugar (fechado, valem as da retirada)
  const [outraSaida, setOutraSaida] = useState(false);
  const [erroDoValor, setErroDoValor] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const salvar = useMutation({
    mutationFn: (c: ConfiguracaoDoFrete) => chamarRepositorio<ConfiguracaoDoFrete>('frete', 'salvar', c),
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.frete });
    },
  });

  // os campos vêm do que está guardado uma vez só
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setModo(atual.data.modo);
    setLigado(atual.data.calcularPorDistancia);
    setValorProprio(emTexto(atual.data.valorProprio));
    setSaida(atual.data.saida ?? ENDERECO_VAZIO);
    setOutraSaida(!!atual.data.saida);
  }, [atual.data]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    const valor = lerNumero(valorProprio);
    const c: ConfiguracaoDoFrete = {
      ...REGRA_PADRAO_DO_FRETE,
      modo,
      calcularPorDistancia: ligado,
      // no frete do sistema, o valor fixo só vai quando é válido (fica guardado para quando voltar ao próprio)
      ...(modo === 'proprio' ? { valorProprio: valor ?? Number.NaN } : valor !== null && valor > 0 && { valorProprio: valor }),
      ...(outraSaida && { saida: apararEndereco(saida) }),
    };
    const [problema] = errosDaConfiguracaoDoFrete(c);
    setErroDoValor(problema);
    if (!problema) salvar.mutate(c);
  }

  // de onde saem as entregas: o outro endereço (completo) ou o de retirada (a aba Retirada)
  const retirada = configuracao.data?.retirada;
  const retiradaEmUmaLinha = retirada ? formatarEndereco(retirada).replace('\n', ' · ') : '';
  // só decide com as duas configurações carregadas (antes disso o aviso piscaria na tela)
  const semEnderecoDeSaida = !!configuracao.data && !!atual.data && !(outraSaida && enderecoCompletoParaOFrete(saida)) && !enderecoCompletoParaOFrete(retirada);

  return (
    <SecaoDeConfiguracao titulo="Frete" icone={Truck}>
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <div role="radiogroup" aria-labelledby={idDoTitulo} className="grid grid-cols-1 gap-2 sm:col-span-2 sm:grid-cols-2">
              {MODOS.map(([m, rotulo]) => (
                <label
                  key={m}
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2.5 transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
                    modo === m ? 'border-accent bg-accent text-accent-foreground' : 'border-input bg-card hover:border-primary/50',
                  )}
                >
                  {/* desenhado à mão: marcado, a bolinha de fábrica seria laranja sobre o laranja */}
                  <input
                    type="radio"
                    name={`${id}-modo`}
                    className="h-4 w-4 shrink-0 cursor-[inherit] appearance-none rounded-full border border-muted-foreground checked:border-[5px] checked:border-accent-foreground focus:outline-none"
                    checked={modo === m}
                    onChange={() => {
                      setModo(m);
                      setErroDoValor(undefined);
                      setSalvo(false);
                    }}
                  />
                  <span className="min-w-0 text-[15px] font-semibold leading-snug">{rotulo}</span>
                </label>
              ))}
            </div>
            {modo === 'proprio' ? (
              <Campo
                rotulo="Valor do frete"
                inputMode="decimal"
                className="tabular-nums"
                value={valorProprio}
                erro={erroDoValor}
                onChange={(e) => {
                  setValorProprio(e.target.value.replace(/[^\d.,]/g, '').slice(0, 8));
                  setErroDoValor(undefined);
                  setSalvo(false);
                }}
              />
            ) : (
              <>
                <div className="sm:col-span-2">
                  <CaixaComDica
                    rotulo="Calcular frete por distância"
                    dica={'Desligado: o cliente vê "Frete a combinar" e a loja combina o frete pelo WhatsApp ao fechar o pedido. Nada é somado ao total.'}
                    marcada={ligado}
                    aoMudar={(marcada) => {
                      setLigado(marcada);
                      setSalvo(false);
                    }}
                  />
                </div>
                <p className="text-[13px] text-muted-foreground sm:col-span-2">A tabela do sistema é a mesma para todas as lojas e não pode ser alterada.</p>
                {TABELA_DO_SISTEMA.map(([rotulo, valor]) => (
                  <Campo key={rotulo} rotulo={rotulo} className="bg-muted/50 tabular-nums" value={valor} readOnly />
                ))}
                <div className="grid min-w-0 grid-cols-1 gap-4 border-t border-border/70 pt-4 sm:col-span-2 sm:grid-cols-2">
                  <div className="grid grid-cols-1 gap-3 sm:col-span-2">
                    <h3 className={SOBRETITULO}>Endereço de saída das entregas</h3>
                    {!outraSaida && retiradaEmUmaLinha && (
                      <p className="break-words text-sm">
                        {retiradaEmUmaLinha}{' '}
                        <Link to={{ search: '?aba=retirada' }} className="font-medium underline underline-offset-4">
                          Editar em Retirada
                        </Link>
                      </p>
                    )}
                    {semEnderecoDeSaida && (
                      <p role="status" className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
                        <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                        Sem endereço de saída, o frete fica a combinar
                      </p>
                    )}
                    <CaixaComDica
                      rotulo="As entregas saem de outro endereço"
                      dica="Desmarcado: as entregas saem do endereço de retirada."
                      marcada={outraSaida}
                      aoMudar={(marcada) => {
                        setOutraSaida(marcada);
                        setSalvo(false);
                      }}
                    />
                  </div>
                  {outraSaida && (
                    <CamposDoEndereco
                      valor={saida}
                      aoMudar={(novo) => {
                        setSaida(novo);
                        setSalvo(false);
                      }}
                      erros={{}}
                      manterDigitado
                      avisoDeCepNaoEncontrado="CEP não encontrado."
                    />
                  )}
                </div>
              </>
            )}
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          {/* sem o guardado lido, salvar gravaria os valores de fábrica por cima dele */}
          <RodapeDaSecao rotulo="Salvar frete" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
