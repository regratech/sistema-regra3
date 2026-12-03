import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, TicketPercent } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useCupons } from '@/encomendas/dados/consultas-das-configuracoes';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { codigoRepetido, MENSAGEM_CODIGO_REPETIDO, NOME_DO_TIPO_DE_DESCONTO, normalizarCodigo, TIPOS_DE_DESCONTO, type Cupom, type TipoDeDesconto } from '@/encomendas/dominio/cupons';
import { formatarReais, numeroBR } from '@/encomendas/dominio/dinheiro';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { Janela, RodapeDaJanela } from '../producao/janela';
import { TABELA } from '../producao/regras-da-producao';
import { Campo } from './campo';
import { lerValor } from './ler-valor';
import { CorpoDaSecao, SecaoDeConfiguracao } from './secao';
import { usePodeGravar } from './secao-regras';

/** O número no campo, sem o ponto dos milhares. */
const textoDoNumero = (n?: number) => (n === undefined ? '' : String(n).replace('.', ','));
const textoDoDesconto = (c: Pick<Cupom, 'tipo' | 'desconto'>) => (c.tipo === 'porcentagem' ? `${numeroBR(c.desconto, 2)}%` : formatarReais(c.desconto));
/** 'AAAA-MM-DD' → 'DD/MM/AAAA'. */
const dataBR = (data?: string) => (data ? data.split('-').reverse().join('/') : '');
const OPCOES_DO_TIPO = TIPOS_DE_DESCONTO.map((t) => ({ value: t, label: NOME_DO_TIPO_DE_DESCONTO[t] }));

/**
 * O cupom novo ou em edição, conferido antes de salvar. `guardados`: os cupons da lista, para avisar no Código quando ele
 * já é de outro cupom.
 */
function FormularioDoCupom({
  inicial,
  guardados,
  erro,
  aoSalvar,
  aoCancelar,
  salvando,
}: {
  inicial?: Cupom;
  guardados: readonly Cupom[];
  /** Por que o servidor não guardou. */
  erro?: string;
  aoSalvar(c: Cupom): void;
  aoCancelar(): void;
  salvando: boolean;
}) {
  const id = useId();
  const [codigo, setCodigo] = useState(inicial?.codigo ?? '');
  const [tipo, setTipo] = useState<TipoDeDesconto>(inicial?.tipo ?? 'porcentagem');
  const [desconto, setDesconto] = useState(textoDoNumero(inicial?.desconto));
  const [validoAte, setValidoAte] = useState(inicial?.validoAte ?? '');
  const [pedidoMinimo, setPedidoMinimo] = useState(textoDoNumero(inicial?.pedidoMinimo));
  const [limiteDeUsos, setLimiteDeUsos] = useState(inicial?.limiteDeUsos === undefined ? '' : String(inicial.limiteDeUsos));
  const [ativo, setAtivo] = useState(inicial?.ativo ?? true);
  const [erros, setErros] = useState<{ codigo?: string; desconto?: string; pedidoMinimo?: string; limiteDeUsos?: string }>({});

  /** A porcentagem fica em no máximo 100 (digitar acima do máximo fica no máximo). */
  const comLimite = (texto: string, t: TipoDeDesconto = tipo) => {
    const n = lerValor(texto);
    return t === 'porcentagem' && n !== null && n > 100 ? '100' : texto;
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    const valor = lerValor(desconto);
    const minimo = pedidoMinimo.trim() ? lerValor(pedidoMinimo) : undefined;
    const limite = limiteDeUsos.trim() ? lerValor(limiteDeUsos) : undefined;
    const novos = {
      codigo: codigoRepetido(codigo, inicial?.id, guardados) ? MENSAGEM_CODIGO_REPETIDO : undefined,
      desconto: valor !== null && valor > 0 ? undefined : 'Use um valor maior que zero.',
      pedidoMinimo: minimo === undefined || (minimo !== null && minimo > 0) ? undefined : 'Use um valor maior que zero.',
      limiteDeUsos: limite === undefined || (limite !== null && Number.isInteger(limite) && limite > 0) ? undefined : 'Use um número inteiro maior que zero.',
    };
    setErros(novos);
    if (novos.codigo || novos.desconto || novos.pedidoMinimo || novos.limiteDeUsos || !normalizarCodigo(codigo)) return;
    aoSalvar({
      id: inicial?.id ?? globalThis.crypto.randomUUID(),
      codigo: normalizarCodigo(codigo),
      tipo,
      desconto: valor!,
      ...(validoAte && { validoAte }),
      ...(minimo != null && { pedidoMinimo: minimo }),
      ...(limite != null && { limiteDeUsos: limite }),
      ativo,
      usos: inicial?.usos ?? 0,
    });
  }

  return (
    <form onSubmit={enviar} noValidate className="grid grid-cols-1 gap-4 px-6 pt-4">
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <Campo rotulo="Código" value={codigo} erro={erros.codigo} className="uppercase" autoCapitalize="characters" autoComplete="off" onChange={(e) => setCodigo(e.target.value)} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${id}-tipo`}>Tipo de desconto</Label>
          <FiltroDropdown
            id={`${id}-tipo`}
            opcoes={OPCOES_DO_TIPO}
            valores={[tipo]}
            onChange={([novo]) => {
              setTipo(novo as TipoDeDesconto);
              setDesconto((d) => comLimite(d, novo as TipoDeDesconto));
            }}
            rotuloTodos="Tipo de desconto"
            semOpcaoTodos
            manterEscolha
            className="w-full px-3"
          />
        </div>
        <Campo rotulo="Desconto" inputMode="decimal" className="tabular-nums" value={desconto} erro={erros.desconto} onChange={(e) => setDesconto(comLimite(e.target.value))} />
        <Campo rotulo="Válido até" type="date" className="min-w-0 tabular-nums" value={validoAte} onChange={(e) => setValidoAte(e.target.value)} />
        <Campo rotulo="Pedido mínimo" inputMode="decimal" className="tabular-nums" value={pedidoMinimo} erro={erros.pedidoMinimo} onChange={(e) => setPedidoMinimo(e.target.value)} />
        <Campo rotulo="Limite de usos" inputMode="numeric" className="tabular-nums" value={limiteDeUsos} erro={erros.limiteDeUsos} onChange={(e) => setLimiteDeUsos(e.target.value)} />
      </div>
      <div className="flex items-center gap-2.5">
        <Checkbox id={`${id}-ativo`} checked={ativo} onCheckedChange={(v) => setAtivo(v === true)} />
        <Label htmlFor={`${id}-ativo`}>Ativo</Label>
      </div>
      <RodapeDaJanela aoCancelar={aoCancelar} acao="Salvar" ocupado={salvando || !normalizarCodigo(codigo)} />
    </form>
  );
}

/** No celular a linha da tabela vira um bloco de duas colunas, sem rolar para o lado. */
const LINHA = 'grid grid-cols-2 gap-x-4 gap-y-2.5 border-b border-border/60 py-3 last:border-b-0 md:table-row md:border-b-0 md:py-0';
/** No celular cada célula leva o nome da coluna em cima (`data-coluna`) e a vazia some. */
const CELULA = cn(
  TABELA.celula,
  'md:pr-4 md:align-middle',
  'max-md:min-w-0 max-md:border-b-0 max-md:py-0 max-md:text-left max-md:empty:hidden',
  'max-md:before:mb-0.5 max-md:before:block max-md:before:text-[12px] max-md:before:font-normal max-md:before:text-muted-foreground max-md:before:content-[attr(data-coluna)]',
);
const CELULA_DE_NUMERO = cn(TABELA.numero, CELULA);

/**
 * Cupons de desconto (pedido da dona de 04/11/2026): a lista dos cupons, com quantos pedidos já usaram cada um (`Usos`,
 * contado pelo servidor), "Novo cupom", editar e ligar ou desligar (`Ativo`). Quem só lê vê a lista.
 */
export function SecaoCuponsDeDesconto() {
  const consultas = useQueryClient();
  const pode = usePodeGravar();
  const lista = useCupons();
  // `null` = fechado; `'novo'` = cadastro; senão, o cupom em edição
  const [aberto, setAberto] = useState<Cupom | 'novo' | null>(null);
  const salvar = useMutation({
    mutationFn: (c: Cupom) => chamarRepositorio<Cupom>('cupons', 'salvar', c),
    onSuccess: () => void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.cupons }),
  });
  const abrir = (qual: Cupom | 'novo') => {
    salvar.reset();
    setAberto(qual);
  };

  return (
    <SecaoDeConfiguracao titulo="Cupons de desconto" icone={TicketPercent}>
      {() => (
        <CorpoDaSecao>
          {pode && (
            <Button type="button" className="w-fit" disabled={!lista.data} onClick={() => abrir('novo')}>
              Novo cupom
            </Button>
          )}
          {salvar.isError && aberto === null && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
          {lista.isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />}
          {!lista.isLoading && !lista.data && <Alerta className="mb-0">Não foi possível carregar.</Alerta>}
          {!!lista.data?.length && (
            <table aria-label="Cupons de desconto" className={cn(TABELA.tabela, 'block md:table')}>
              <thead className="sr-only md:not-sr-only md:table-header-group">
                <tr>
                  <th scope="col" className={cn(TABELA.cabeca, 'pr-4')}>
                    Código
                  </th>
                  <th scope="col" className={cn(TABELA.cabeca, 'pr-4 text-right')}>
                    Desconto
                  </th>
                  <th scope="col" className={cn(TABELA.cabeca, 'pr-4')}>
                    Válido até
                  </th>
                  <th scope="col" className={cn(TABELA.cabeca, 'pr-4 text-right')}>
                    Pedido mínimo
                  </th>
                  <th scope="col" className={cn(TABELA.cabeca, 'pr-4 text-right')}>
                    Limite de usos
                  </th>
                  <th scope="col" className={cn(TABELA.cabeca, 'pr-4 text-right')}>
                    Usos
                  </th>
                  <th scope="col" className={cn(TABELA.cabeca, 'pr-4')}>
                    Ativo
                  </th>
                  {pode && (
                    <th scope="col" className={TABELA.cabeca}>
                      <span className="sr-only">Editar</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="block md:table-row-group">
                {lista.data.map((c) => (
                  <tr key={c.id} className={LINHA}>
                    <td className={cn(CELULA, 'font-semibold [overflow-wrap:anywhere] max-md:col-span-2 max-md:col-start-1 max-md:row-start-1 max-md:self-center max-md:pr-12 max-md:before:hidden')}>{c.codigo}</td>
                    <td data-coluna="Desconto" className={CELULA_DE_NUMERO}>
                      {textoDoDesconto(c)}
                    </td>
                    <td data-coluna="Válido até" className={cn(CELULA, 'tabular-nums')}>
                      {dataBR(c.validoAte)}
                    </td>
                    <td data-coluna="Pedido mínimo" className={CELULA_DE_NUMERO}>
                      {c.pedidoMinimo === undefined ? '' : formatarReais(c.pedidoMinimo)}
                    </td>
                    <td data-coluna="Limite de usos" className={CELULA_DE_NUMERO}>
                      {c.limiteDeUsos ?? ''}
                    </td>
                    <td data-coluna="Usos" className={CELULA_DE_NUMERO}>
                      {c.usos}
                    </td>
                    <td data-coluna="Ativo" className={CELULA}>
                      <Checkbox aria-label={`Ativo: ${c.codigo}`} className="align-middle" checked={c.ativo} disabled={salvar.isPending} onCheckedChange={(v) => salvar.mutate({ ...c, ativo: v === true })} />
                    </td>
                    {pode && (
                      <td className={cn(TABELA.celula, 'text-right max-md:col-start-2 max-md:row-start-1 max-md:border-b-0 max-md:py-0 md:py-1 md:align-middle')}>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${c.codigo}`} title="Editar" onClick={() => abrir(c)}>
                          <Pencil aria-hidden />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {pode && aberto && (
            <Janela titulo={aberto === 'novo' ? 'Novo cupom' : aberto.codigo} aoFechar={() => setAberto(null)}>
              <FormularioDoCupom
                inicial={aberto === 'novo' ? undefined : aberto}
                guardados={lista.data ?? []}
                erro={salvar.isError ? (salvar.error.message === MENSAGEM_CODIGO_REPETIDO ? MENSAGEM_CODIGO_REPETIDO : 'Não foi possível salvar.') : undefined}
                salvando={salvar.isPending}
                aoCancelar={() => setAberto(null)}
                aoSalvar={(c) => salvar.mutate(c, { onSuccess: () => setAberto(null) })}
              />
            </Janela>
          )}
        </CorpoDaSecao>
      )}
    </SecaoDeConfiguracao>
  );
}
