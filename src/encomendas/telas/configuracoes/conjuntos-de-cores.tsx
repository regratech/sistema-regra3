import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import {
  conjuntoDoProprio,
  corHexValida,
  derivarCores,
  errosDoConjuntoProprio,
  hslParaHex,
  MAXIMO_DO_NOME_DO_CONJUNTO,
  type ConjuntoDeCores,
  type ConjuntoProprio,
  type IdentidadeVisual,
} from '@/encomendas/dominio/identidade-visual';
import { Alerta } from '../pedidos/alerta';
import { motivoDaFalha } from '../pedidos/regras';
import { CONJUNTOS_LEGIVEIS, conjuntoMarcado } from './identidade-regras';
import { usePodeGravar } from './secao-regras';

/** O id do conjunto que ainda está sendo criado ou editado (só existe na prévia). */
const ID_DO_RASCUNHO = 'rascunho';

type DadosDoConjunto = { id?: string; nome: string; cor: string };

/** As três cores de destaque de um conjunto, lado a lado (as do modo claro: o Regra+ não tem o escuro). */
function Amostra({ conjunto: { claro } }: { conjunto: ConjuntoDeCores }) {
  return (
    <span aria-hidden className="flex h-6 overflow-hidden rounded-sm border border-border/80">
      {[claro.destaque, claro.destaqueForte, claro.destaqueSuave].map((cor, i) => (
        <span key={i} className="flex-1" style={{ background: hslParaHex(cor) }} />
      ))}
    </span>
  );
}

/** "a87a2a", "#A87A2A " → "#a87a2a" (o que não for um HEX completo volta como foi digitado). */
function limparHex(texto: string): string {
  const limpo = texto.trim().toLowerCase();
  const comCerquilha = limpo.startsWith('#') ? limpo : `#${limpo}`;
  return corHexValida(comCerquilha) ? comCerquilha : texto;
}

/**
 * "Novo conjunto de cores" ou a edição de um conjunto próprio: um nome e a cor principal, pelo seletor de cores ou pelo
 * código HEX. As outras cores saem da principal (`derivarCores`); quando a cor escolhida é clara demais para ler, o tom é
 * ajustado e a tela diz isso. Enquanto o formulário está aberto, a prévia mostra o rascunho.
 */
function FormularioDoConjunto(props: {
  inicial?: ConjuntoProprio;
  corInicial: string;
  existentes: readonly ConjuntoProprio[];
  aoSalvar(dados: DadosDoConjunto): Promise<void>;
  aoCancelar(): void;
  aoMudarRascunho(conjunto: ConjuntoDeCores | null): void;
}) {
  const { inicial, corInicial, existentes, aoSalvar, aoCancelar, aoMudarRascunho } = props;
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [hex, setHex] = useState((inicial?.cor ?? corInicial).toUpperCase());
  const [erros, setErros] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  /** Um salvamento por vez, também com dois Enter seguidos. */
  const ocupado = useRef(false);
  const idNome = useId();
  const idCor = useId();
  const idHex = useId();

  const cor = limparHex(hex);
  const valida = corHexValida(cor);
  const derivadas = valida ? derivarCores(cor) : null;

  useEffect(() => {
    aoMudarRascunho(valida ? { id: ID_DO_RASCUNHO, nome: nome.trim(), ...derivarCores(cor) } : null);
    // o rascunho só depende da cor e do nome digitados
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cor, valida, nome]);
  // ao fechar o formulário, a prévia volta para o conjunto marcado
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => aoMudarRascunho(null), []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (ocupado.current) return;
    const dados = { ...(inicial && { id: inicial.id }), nome: nome.trim(), cor };
    const achados = errosDoConjuntoProprio(dados, existentes);
    setErros(achados);
    if (achados.length) return;
    ocupado.current = true;
    setSalvando(true);
    try {
      await aoSalvar(dados);
    } catch (falha) {
      setErros([motivoDaFalha(falha, 'Não foi possível salvar o conjunto.')]);
      ocupado.current = false;
      setSalvando(false);
    }
  }

  const titulo = inicial ? 'Editar conjunto de cores' : 'Novo conjunto de cores';
  return (
    <form onSubmit={(e) => void enviar(e)} noValidate aria-label={titulo} className="grid min-w-0 grid-cols-1 gap-3 rounded-lg border border-dashed border-primary px-4 py-3">
      <p className="text-sm font-semibold">{titulo}</p>
      <div className="grid gap-1.5">
        <Label htmlFor={idNome}>Nome do conjunto</Label>
        <Input id={idNome} value={nome} maxLength={MAXIMO_DO_NOME_DO_CONJUNTO} onChange={(e) => setNome(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={idCor}>Cor principal</Label>
          <input
            id={idCor}
            type="color"
            value={valida ? cor : '#000000'}
            onChange={(e) => setHex(e.target.value.toUpperCase())}
            className="h-10 w-16 cursor-pointer rounded-md border border-input bg-card p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
        </div>
        <div className="grid min-w-0 flex-1 gap-1.5">
          <Label htmlFor={idHex}>Código HEX</Label>
          <Input id={idHex} value={hex} maxLength={9} spellCheck={false} autoCapitalize="characters" className="min-w-28 tabular-nums" aria-invalid={!valida || undefined} onChange={(e) => setHex(e.target.value)} />
        </div>
      </div>
      <p className="text-[13px] text-muted-foreground">Você escolhe a cor principal. As outras cores do conjunto saem dela e ficam sempre legíveis, no modo claro e no escuro.</p>
      {derivadas?.ajustada && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-3 py-2 text-[13px] text-foreground">
          <span>
            O tom foi ajustado para garantir a leitura: de <span className="font-semibold tabular-nums">{cor.toUpperCase()}</span> para{' '}
            <span className="font-semibold tabular-nums">{derivadas.corUsada.toUpperCase()}</span>.
          </span>
          <span aria-hidden className="flex overflow-hidden rounded-sm border border-border/80">
            <span className="h-4 w-5" style={{ background: cor }} />
            <span className="h-4 w-5" style={{ background: derivadas.corUsada }} />
          </span>
        </p>
      )}
      {erros.length > 0 && <Alerta className="mb-0">{erros.join(' ')}</Alerta>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={salvando}>
          Salvar conjunto
        </Button>
        <Button type="button" variant="outline" disabled={salvando} onClick={aoCancelar}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/**
 * Os conjuntos de cores para escolher (os prontos e os próprios), com criar, editar e excluir os próprios (só para quem
 * grava). Escolher marca só nesta tela (`aoMarcar`); quem grava é o "Salvar identidade visual". Um conjunto salvo fica
 * marcado aqui.
 */
export function EscolhaDoConjunto(props: {
  marcado: string;
  guardado: IdentidadeVisual;
  aoMarcar(id: string): void;
  aoMudarRascunho(conjunto: ConjuntoDeCores | null): void;
}) {
  const { marcado, guardado, aoMarcar, aoMudarRascunho } = props;
  const pode = usePodeGravar();
  const consultas = useQueryClient();
  /** O formulário de conjunto próprio aberto: 'novo', o id do que está sendo editado ou nenhum. */
  const [editando, setEditando] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const nomeDoGrupo = useId();
  const proprios = guardado.proprios ?? [];

  const remover = useMutation({
    mutationFn: (id: string) => chamarRepositorio<IdentidadeVisual>('identidade', 'removerConjunto', id),
    onSuccess: (nova) => {
      consultas.setQueryData(chavesDasEncomendas.identidade, nova);
      setExcluindo(null);
    },
  });

  async function salvarConjunto(dados: DadosDoConjunto) {
    const resposta = await chamarRepositorio<{ conjunto: ConjuntoProprio; identidade: IdentidadeVisual }>('identidade', 'salvarConjunto', dados);
    consultas.setQueryData(chavesDasEncomendas.identidade, resposta.identidade);
    // o conjunto salvo fica marcado: aparece na prévia e vai para as telas com o "Salvar identidade visual"
    aoMarcar(resposta.conjunto.id);
    setEditando(null);
  }

  const aExcluir = proprios.find((p) => p.id === excluindo);
  const aEditar = proprios.find((p) => p.id === editando);
  const opcoes = [...CONJUNTOS_LEGIVEIS.map((c) => ({ c, proprio: false })), ...proprios.map((p) => ({ c: conjuntoDoProprio(p), proprio: true }))];

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <fieldset className="grid min-w-0 gap-2">
        <legend className="sr-only">Conjunto de cores</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {opcoes.map(({ c, proprio }) => (
            <div key={c.id} className="flex min-w-0 flex-col gap-1">
              <label className="relative flex-1 cursor-pointer">
                <input type="radio" name={nomeDoGrupo} value={c.id} checked={c.id === marcado} onChange={() => aoMarcar(c.id)} className="peer sr-only" />
                <span className="flex h-full flex-col gap-2 break-words rounded-md border border-input bg-card p-2.5 text-sm transition-[border-color,box-shadow] hover:border-foreground/40 peer-checked:border-foreground peer-checked:font-semibold peer-checked:shadow-[inset_0_0_0_1px_hsl(var(--foreground))] peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                  <Amostra conjunto={c} />
                  {c.nome}
                </span>
              </label>
              {proprio && pode && (
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    aria-label={`Editar o conjunto ${c.nome}`}
                    title="Editar"
                    onClick={() => {
                      setExcluindo(null);
                      setEditando(c.id);
                    }}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    aria-label={`Excluir o conjunto ${c.nome}`}
                    title="Excluir"
                    onClick={() => {
                      remover.reset();
                      setEditando(null);
                      setExcluindo(c.id);
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </fieldset>

      {pode && aExcluir && (
        <div role="group" aria-label={`Excluir o conjunto ${aExcluir.nome}?`} className="grid grid-cols-1 gap-2 rounded-md bg-muted px-3 py-2.5 text-sm">
          <p className="break-words">
            Excluir o conjunto {aExcluir.nome}?{aExcluir.id === guardado.conjunto ? ' As telas usam este conjunto e voltam para o Ocre.' : ''}
          </p>
          {remover.isError && <Alerta className="mb-0">Não foi possível excluir.</Alerta>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={remover.isPending} onClick={() => remover.mutate(aExcluir.id)}>
              Excluir
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={remover.isPending} onClick={() => setExcluindo(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {pode &&
        (editando === 'novo' || aEditar ? (
          <FormularioDoConjunto
            key={editando}
            inicial={aEditar}
            corInicial={hslParaHex(conjuntoMarcado(marcado, proprios).claro.destaque)}
            existentes={proprios}
            aoSalvar={salvarConjunto}
            aoCancelar={() => setEditando(null)}
            aoMudarRascunho={aoMudarRascunho}
          />
        ) : (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setExcluindo(null);
                setEditando('novo');
              }}
            >
              <Plus aria-hidden />
              Novo conjunto de cores
            </Button>
          </div>
        ))}
    </div>
  );
}
