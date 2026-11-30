import { CheckCircle2, Film, ImagePlus, Trash2 } from 'lucide-react';
import { useId, useState, type ChangeEvent, type ComponentProps, type ReactNode } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useCategorias } from '@/encomendas/dados/consultas-dos-produtos';
import { enderecoDaMidiaDoProduto } from '@/encomendas/dados/midias';
import {
  custoDaReceitaLigada,
  erroDaFoto,
  erroDoVideo,
  MENSAGEM_MAXIMO_DE_FOTOS,
  MENSAGEM_MAXIMO_DE_VIDEOS,
  MENSAGEM_TIPO_DA_FOTO,
  percentualDeVendaValido,
} from '@/encomendas/dominio/cadastro-de-produto';
import { categoriasDaTela } from '@/encomendas/dominio/categorias';
import { arredondar, formatarReais, lerNumero, numeroBR } from '@/encomendas/dominio/dinheiro';
import { ORIENTACAO_DAS_FOTOS_DO_PRODUTO } from '@/encomendas/dominio/orientacao-do-envio';
import { precoDoPeso } from '@/encomendas/dominio/precificacao';
import {
  DISPONIBILIDADES,
  PESOS_DE_VENDA,
  rotuloDoPeso,
  type PesoDeVenda,
  type Produto,
  MAXIMO_DA_UNIDADE_DE_VENDA,
  MAXIMO_DE_FOTOS,
  MAXIMO_DE_VIDEOS,
  TAMANHO_MAXIMO_DO_VIDEO,
  TIPOS_DA_IMAGEM,
  TIPOS_DO_VIDEO,
  type Categoria,
  type Disponibilidade,
  type Embalagem,
  type Midia,
} from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { nomeDoProvedor, lerLinkDoVideo } from '@/encomendas/dominio/video-externo';
import { cn } from '@/lib/utils';
import { EscolhaDaEmbalagem } from '../embalagens/escolha-da-embalagem';
import { lerComoDataUrl } from '../embalagens/embalagens-regras';
import type { ErrosDoCadastro, RascunhoDoCadastro } from './cadastro-regras';
import { prepararFoto } from './comprimir-imagem';
import { QuadroEnviarFoto } from './quadro-enviar-foto';
import { useCadastro } from './usar-cadastro';

const CAIXA_DE_TEXTO = 'min-h-[5.5rem] resize-y py-2.5 text-[15px] leading-snug';

/** Rótulo, campo e a mensagem de erro logo abaixo (o `Campo` da origem, sobre o `Input` do Regra+). */
function Campo({ rotulo, erro, id, className, ...props }: { rotulo: string; erro?: string } & ComponentProps<typeof Input>) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={idCampo}>{rotulo}</Label>
      <Input id={idCampo} aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${idCampo}-erro` : undefined} className={className} {...props} />
      {erro && (
        <p id={`${idCampo}-erro`} className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</legend>
      {children}
    </fieldset>
  );
}

/** A escolha única de uma lista (o `Seletor` da origem, no `FiltroDropdown` do Regra+): sempre há uma escolhida. */
function Escolha({ id, valor, opcoes, aoMudar, erroId }: { id: string; valor: string; opcoes: { value: string; label: string }[]; aoMudar(valor: string): void; erroId?: string }) {
  return (
    <FiltroDropdown
      id={id}
      opcoes={opcoes}
      valores={[valor]}
      onChange={(v) => aoMudar(v[0] ?? valor)}
      rotuloTodos={opcoes.find((o) => o.value === valor)?.label ?? valor}
      ariaInvalid={!!erroId}
      ariaDescribedBy={erroId}
      semOpcaoTodos
      manterEscolha
      className="w-full"
    />
  );
}

interface Props {
  rascunho: RascunhoDoCadastro;
  aoMudar(mudanca: Partial<RascunhoDoCadastro>): void;
  erros: ErrosDoCadastro;
  /** Os erros só aparecem depois de tentar salvar. */
  mostrarErros: boolean;
  /** Produto cadastrado à mão (novo ou já guardado): escolhe a receita aqui e, no Preço Calculado, vê só o custo. */
  criadoNoAdm: boolean;
  /** Com a lista, o cadastro mostra a escolha da embalagem (nos produtos da planilha ela fica na seção Venda). */
  embalagem?: { embalagens: Embalagem[]; valor: string; aoMudar(id: string): void };
  /** O preço que a conta da planilha dá hoje (só nos produtos da planilha). */
  precoDaPlanilha?: number;
  /** Avisa enquanto um arquivo está sendo lido (para o Salvar esperar). */
  aoLer?(lendo: boolean): void;
  /** Papel `leitura`: os valores aparecem, mas nada se edita (campos desligados, sem enviar foto nem vídeo, sem trocar a embalagem). */
  somenteLeitura?: boolean;
}

/**
 * Os campos do cadastro de um produto, iguais em "Novo Produto" e na janela do produto: nome, descrição, categoria,
 * peso ou quantidade, pessoas que serve, disponibilidade, fotos, vídeo, embalagem, receita e o preço de venda.
 */
export function CamposDoCadastro({ rascunho: r, aoMudar, erros, mostrarErros, criadoNoAdm, embalagem, precoDaPlanilha, aoLer, somenteLeitura = false }: Props) {
  const id = useId();
  const { cadastro } = useCadastro();
  // as categorias da lista do buffet (04/11/2026); a que o produto tinha ao abrir, fora da lista (dado antigo), continua como opção
  const categorias = useCategorias();
  const [categoriaAoAbrir] = useState(r.categoria);
  const opcoesDeCategoria = categoriasDaTela(categorias.data ?? [], [categoriaAoAbrir, r.categoria]);
  const erro = (campo: keyof ErrosDoCadastro) => (mostrarErros ? erros[campo] : undefined);
  const receita = cadastro?.receitas.find((x) => x.id === r.receitaId);
  const custo = cadastro && receita ? custoDaReceitaLigada(receita, cadastro) : null;
  const embalagemEscolhida = embalagem?.embalagens.find((e) => e.id === embalagem.valor);
  // o valor do aviso da vitrine (04/11/2026): produto cadastrado à mão, a conta da receita; produto da planilha, o preço da conta dela
  const valorCalculado = criadoNoAdm ? contaDoPreco(custo, r.percentualVenda, embalagemEscolhida).preco : (precoDaPlanilha ?? null);

  return (
    // o <fieldset disabled> desliga todos os campos de uma vez (papel leitura)
    <fieldset disabled={somenteLeitura} className="grid min-w-0 gap-6 border-0 p-0">
      <Grupo titulo="Dados do produto">
        <Campo rotulo="Nome" value={r.nome} onChange={(e) => aoMudar({ nome: e.target.value })} erro={erro('nome')} maxLength={120} />
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-descricao`}>Descrição</Label>
          <Textarea id={`${id}-descricao`} className={CAIXA_DE_TEXTO} value={r.descricao} onChange={(e) => aoMudar({ descricao: e.target.value })} maxLength={1200} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-categoria`}>Categoria</Label>
          <Escolha id={`${id}-categoria`} valor={r.categoria} opcoes={opcoesDeCategoria.map((c) => ({ value: c, label: c }))} aoMudar={(c) => aoMudar({ categoria: c as Categoria })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Peso ou quantidade" placeholder="Ex.: 1,2 kg" value={r.pesoOuQuantidade} onChange={(e) => aoMudar({ pesoOuQuantidade: e.target.value })} maxLength={60} />
          <Campo
            rotulo="Serve quantas pessoas"
            inputMode="numeric"
            value={r.servePessoas}
            onChange={(e) => aoMudar({ servePessoas: e.target.value.replace(/\D/g, '').slice(0, 4) })}
            erro={erro('servePessoas')}
          />
          <Campo
            rotulo="Unidade de venda"
            placeholder="unidade"
            value={r.unidadeDeVenda}
            onChange={(e) => aoMudar({ unidadeDeVenda: e.target.value })}
            maxLength={MAXIMO_DA_UNIDADE_DE_VENDA}
          />
        </div>
      </Grupo>

      <Grupo titulo="Fotos e vídeos">
        <Fotos fotos={r.fotos} nome={r.nome} aoMudar={(fotos) => aoMudar({ fotos })} aoLer={aoLer} somenteLeitura={somenteLeitura} />
        <Video
          videos={r.videos}
          link={r.linkDoVideo}
          erroDoLink={erros.linkDoVideo}
          mostrarErro={mostrarErros}
          aoMudarVideos={(videos) => aoMudar({ videos })}
          aoMudarLink={(linkDoVideo) => aoMudar({ linkDoVideo })}
          aoLer={aoLer}
          somenteLeitura={somenteLeitura}
        />
      </Grupo>

      <Grupo titulo="Preço de venda">
        {/* TEXTO NOVO: "Como é vendido", "Por unidade", "Por peso" */}
        <div role="radiogroup" aria-label="Como é vendido" className="grid gap-2 sm:grid-cols-2">
          {(
            [
              [false, 'Por unidade'],
              [true, 'Por peso'],
            ] as const
          ).map(([porPeso, titulo]) => (
            <label
              key={titulo}
              className={cn(
                'flex cursor-pointer items-center gap-2.5 rounded-md border bg-card px-3 py-2.5 transition-colors',
                r.porPeso === porPeso ? 'border-primary ring-[3px] ring-accent' : 'border-input hover:border-primary/50',
              )}
            >
              <input type="radio" name={`${id}-jeito`} className="h-4 w-4 shrink-0 accent-primary" checked={r.porPeso === porPeso} onChange={() => aoMudar({ porPeso })} />
              <span className="text-[15px] font-semibold leading-snug">{titulo}</span>
            </label>
          ))}
        </div>
        {r.porPeso && (
          <PesosDoProduto
            id={id}
            pesos={r.pesos}
            aoMudar={(pesos) => aoMudar({ pesos })}
            erro={erro('pesos')}
            preco={r.precoInformado.trim() ? lerNumero(r.precoInformado) : null}
            precoDoKg={
              <Campo
                rotulo="Preço do kg (R$)" // TEXTO NOVO
                inputMode="decimal"
                placeholder="0,00"
                className="tabular-nums"
                value={r.precoInformado}
                onChange={(e) => aoMudar({ precoInformado: e.target.value.replace(/[^\d.,]/g, '').slice(0, 10) })}
                erro={erro('precoInformado')}
              />
            }
          />
        )}
        {!r.porPeso && (
          <>
        <div role="radiogroup" aria-label="Como o preço é definido" className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ['informado', 'Preço informado', 'Você digita o preço'],
              ['calculado', 'Preço calculado', 'Sai da receita e dos custos'],
            ] as const
          ).map(([modo, titulo, texto]) => (
            <label
              key={modo}
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-md border bg-card px-3 py-2.5 transition-colors',
                r.modoDePreco === modo ? 'border-primary ring-[3px] ring-accent' : 'border-input hover:border-primary/50',
              )}
            >
              <input type="radio" name={`${id}-modo`} className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={r.modoDePreco === modo} onChange={() => aoMudar({ modoDePreco: modo })} />
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-snug">{titulo}</span>
                <span className="block text-[13px] leading-snug text-muted-foreground">{texto}</span>
              </span>
            </label>
          ))}
        </div>
        {r.modoDePreco === 'informado' ? (
          <div className="sm:max-w-[14rem]">
            <Campo
              rotulo="Preço de venda (R$)"
              inputMode="decimal"
              placeholder="0,00"
              className="tabular-nums"
              value={r.precoInformado}
              onChange={(e) => aoMudar({ precoInformado: e.target.value.replace(/[^\d.,]/g, '').slice(0, 10) })}
              erro={erro('precoInformado')}
            />
          </div>
        ) : criadoNoAdm ? (
          <ContaDoPrecoCalculado
            id={id}
            percentual={r.percentualVenda}
            aoMudarPercentual={(percentualVenda) => aoMudar({ percentualVenda })}
            erroDoPercentual={erro('percentualVenda')}
            custo={custo}
            temReceita={!!receita}
            embalagem={embalagemEscolhida}
          />
        ) : (
          precoDaPlanilha !== undefined && (
            <p className="text-sm tabular-nums text-muted-foreground">
              Pela conta da planilha: <b className="font-semibold text-foreground">{formatarReais(precoDaPlanilha)}</b>
            </p>
          )
        )}
          </>
        )}
      </Grupo>

      <Grupo titulo="Venda e produção">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-disponibilidade`}>Disponibilidade</Label>
          <Escolha
            id={`${id}-disponibilidade`}
            valor={r.disponibilidade}
            opcoes={DISPONIBILIDADES.map((d) => ({ value: d.id, label: d.nome }))}
            aoMudar={(d) => aoMudar({ disponibilidade: d as Disponibilidade })}
            erroId={erro('disponibilidade') ? `${id}-disponibilidade-erro` : undefined}
          />
          {erro('disponibilidade') && <p id={`${id}-disponibilidade-erro`} className="text-[13px] text-destructive">{erro('disponibilidade')}</p>}
        </div>
        {/* "Por peso" (27/11/2026): o valor calculado é o de uma unidade pela receita e confunde; a linha some */}
        {r.disponibilidade !== 'oculto' && <AvisoDoCusto valor={r.porPeso ? null : valorCalculado} temReceita={!!receita} daPlanilha={!criadoNoAdm} />}
        {embalagem && (
          <div role="group" aria-labelledby={`${id}-embalagem-rotulo`} className="space-y-1.5">
            <Label id={`${id}-embalagem-rotulo`}>Embalagem</Label>
            <EscolhaDaEmbalagem embalagens={embalagem.embalagens} valor={embalagem.valor} aoMudar={embalagem.aoMudar} somenteLeitura={somenteLeitura} />
          </div>
        )}
        {criadoNoAdm && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-receita`}>Receita</Label>
            <Escolha
              id={`${id}-receita`}
              valor={r.receitaId}
              opcoes={[{ value: '', label: 'Sem receita' }, ...(cadastro?.receitas ?? []).map((x) => ({ value: x.id, label: emFrase(x.titulo) }))]}
              aoMudar={(receitaId) => aoMudar({ receitaId })}
              erroId={erro('receita') ? `${id}-receita-erro` : undefined}
            />
            {erro('receita') && <p id={`${id}-receita-erro`} className="text-[13px] text-destructive">{erro('receita')}</p>}
          </div>
        )}
      </Grupo>
    </fieldset>
  );
}

/**
 * A conta do preço calculado (a da planilha dela): custo da receita ÷ (1 − % de venda) = preço sem embalagem; mais a
 * embalagem = preço de venda. Um só lugar para a conta aberta e para o aviso "Valor calculado" (04/11/2026).
 */
function contaDoPreco(custo: ReturnType<typeof custoDaReceitaLigada>, percentual: string, embalagem?: Embalagem) {
  const lido = percentual.trim() ? lerNumero(percentual) : 0;
  const pct = percentualDeVendaValido(lido) ? lido : null;
  const semEmbalagem = custo && custo.total > 0 && pct !== null ? custo.total / (1 - pct / 100) : null;
  const preco = semEmbalagem === null ? null : arredondar(semEmbalagem + (embalagem?.custo ?? 0));
  return { pct, semEmbalagem, preco };
}

/**
 * "Por peso": as caixas dos pesos (500 g, 1 kg, 1,5 kg, 2 kg), o preço do kg e o preço de cada peso marcado
 * (`precoDoPeso`: o preço do kg vezes o peso). Textos novos (26/11/2026): "Pesos à venda", "Preço de cada peso".
 * As caixas são o `Checkbox` do Regra+; no papel leitura o <fieldset disabled> as desliga.
 */
function PesosDoProduto({
  id,
  pesos,
  aoMudar,
  erro,
  preco,
  precoDoKg,
}: {
  id: string;
  pesos: PesoDeVenda[];
  aoMudar(pesos: PesoDeVenda[]): void;
  erro?: string;
  preco: number | null;
  precoDoKg: ReactNode;
}) {
  const marcados = PESOS_DE_VENDA.filter((g) => pesos.includes(g));
  // o produto só para a conta do preço de cada peso: a embalagem não entra no preço do kg
  const conta = (g: PesoDeVenda) => precoDoPeso({ vendaPorPeso: { pesos: marcados }, modoDePreco: 'informado', precoInformado: preco ?? undefined } as Produto, undefined, g);
  return (
    <div className="grid gap-3">
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-sm font-medium">Pesos à venda{/* TEXTO NOVO */}</legend>
        <div className="flex flex-wrap gap-2">
          {PESOS_DE_VENDA.map((g) => (
            <div
              key={g}
              className={cn(
                'flex items-center gap-2 rounded-md border bg-card px-3 py-2 transition-colors',
                marcados.includes(g) ? 'border-primary ring-[3px] ring-accent' : 'border-input hover:border-primary/50',
              )}
            >
              <Checkbox
                id={`${id}-peso-${g}`}
                checked={marcados.includes(g)}
                onCheckedChange={(marcado) => aoMudar(PESOS_DE_VENDA.filter((x) => (x === g ? marcado === true : marcados.includes(x))))}
              />
              <Label htmlFor={`${id}-peso-${g}`} className="cursor-pointer text-[15px] font-semibold">
                {rotuloDoPeso(g)}
              </Label>
            </div>
          ))}
        </div>
        {erro && <p className="text-[13px] text-destructive">{erro}</p>}
      </fieldset>
      <div className="sm:max-w-[14rem]">{precoDoKg}</div>
      {marcados.length > 0 && preco !== null && preco > 0 && (
        <ul aria-label="Preço de cada peso" /* TEXTO NOVO */ className="grid gap-1 text-sm tabular-nums text-muted-foreground">
          {marcados.map((g) => (
            <li key={g} className="flex gap-2">
              <span>{rotuloDoPeso(g)}</span>
              <b className="font-semibold text-foreground">{formatarReais(conta(g))}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * O Preço Calculado de um produto cadastrado à mão (decisão da dona de 15/10/2026, a conta da planilha dela): a % de
 * venda e a conta aberta, linha a linha: custo da receita ÷ (1 − % de venda) = preço sem embalagem; mais a embalagem =
 * preço de venda.
 */
function ContaDoPrecoCalculado(props: {
  id: string;
  percentual: string;
  aoMudarPercentual(texto: string): void;
  erroDoPercentual?: string;
  custo: ReturnType<typeof custoDaReceitaLigada>;
  temReceita: boolean;
  embalagem?: Embalagem;
}) {
  const { id, percentual, aoMudarPercentual, erroDoPercentual, custo, temReceita, embalagem } = props;
  const { pct, semEmbalagem, preco } = contaDoPreco(custo, percentual, embalagem);
  const linha = (rotulo: string, valor: string, forte?: boolean) => (
    <div className={cn('flex items-baseline justify-between gap-3 border-b border-border/60 py-1.5 last:border-b-0', forte && 'font-semibold')}>
      <dt className={forte ? 'text-foreground' : 'text-muted-foreground'}>{rotulo}</dt>
      <dd className="text-right tabular-nums">{valor}</dd>
    </div>
  );
  return (
    <div className="grid gap-3">
      <div className="sm:max-w-[14rem]">
        <Campo
          id={`${id}-percentual`}
          rotulo="% de venda"
          inputMode="decimal"
          placeholder="0"
          className="tabular-nums"
          value={percentual}
          onChange={(e) => aoMudarPercentual(e.target.value.replace(/[^\d.,]/g, '').slice(0, 5))}
          erro={erroDoPercentual}
        />
      </div>
      <section aria-label="Conta do preço de venda" className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
        {!temReceita ? (
          <p className="py-1 text-muted-foreground">Escolha a receita para ver o custo e o preço.</p>
        ) : !custo || !(custo.total > 0) ? (
          <p className="py-1 text-muted-foreground">Não foi possível calcular o custo desta receita. Sem custo, o produto não aparece na loja.</p>
        ) : (
          <dl>
            {linha(
              'Custo da receita',
              formatarReais(custo.total) + (custo.rendimento ? ` (rende ${numeroBR(custo.rendimento.quantidade, 3)} ${custo.rendimento.unidade})` : ''),
            )}
            {linha('% de venda', pct === null ? 'Sem valor' : `${numeroBR(pct, 1)}%`)}
            {linha('Preço sem embalagem', semEmbalagem === null ? 'Sem valor' : formatarReais(semEmbalagem))}
            {linha('Embalagem', embalagem ? formatarReais(embalagem.custo) : 'Sem embalagem')}
            {linha('Preço de venda', preco === null ? 'Sem valor' : formatarReais(preco), true)}
          </dl>
        )}
      </section>
    </div>
  );
}

/**
 * O aviso de custo de quem está na vitrine (pedido da dona de 04/11/2026): sem receita, só informa que o custo não foi
 * calculado (não impede nada); com receita, mostra o valor calculado. O produto da planilha tem o preço da conta dela.
 */
function AvisoDoCusto({ valor, temReceita, daPlanilha }: { valor: number | null; temReceita: boolean; daPlanilha: boolean }) {
  if (!daPlanilha && !temReceita) {
    return (
      <p role="status" className="rounded-md border border-border bg-muted/60 px-3 py-2 text-[13px] leading-snug text-foreground">
        Este produto não tem receita, então o custo não foi calculado. Ele pode ir para a vitrine mesmo assim.
      </p>
    );
  }
  if (valor === null) return null;
  return (
    <p role="status" className="rounded-md border border-border bg-muted/60 px-3 py-2 text-[13px] leading-snug tabular-nums text-foreground">
      Valor calculado: {formatarReais(valor)}
    </p>
  );
}

const BOTAO_DE_ARQUIVO = cn(buttonVariants({ variant: 'outline' }), 'cursor-pointer focus-within:ring-2 focus-within:ring-ring');
const BOTAO_DE_ARQUIVO_DESLIGADO = 'pointer-events-none opacity-50';

/** O aviso dos produtos antigos com mais fotos ou vídeos do que a vitrine mostra: a dona escolhe o que tirar. */
function AvisoDoQueSobra({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="rounded-md border border-border bg-muted/60 px-3 py-2 text-[13px] leading-snug text-foreground">
      {children}
    </p>
  );
}

/**
 * As fotos do produto (até `MAXIMO_DE_FOTOS`, 26/10/2026): miniaturas com Remover e o botão que acrescenta (várias de uma
 * vez). Antes de enviar, cada foto é reduzida (até 1600 px, WebP) e ganha a versão pequena da lista da loja. Produto
 * antigo com mais fotos: todas continuam aqui, as que passam do limite marcadas "Fora da vitrine", com o aviso. A foto já
 * guardada vem de `/api/midia/:id` no endereço completo da loja (`enderecoDaMidiaDoProduto`), a recém-escolhida do próprio conteúdo.
 */
function Fotos({ fotos, nome, aoMudar, aoLer, somenteLeitura }: { fotos: Midia[]; nome: string; aoMudar(fotos: Midia[]): void; aoLer?(lendo: boolean): void; somenteLeitura: boolean }) {
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const cheio = fotos.length >= MAXIMO_DE_FOTOS;
  const idDoArquivo = useId();

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivos.length) return;
    setErro('');
    if (arquivos.some((a) => !TIPOS_DA_IMAGEM.includes(a.type))) return setErro(MENSAGEM_TIPO_DA_FOTO);
    if (fotos.length + arquivos.length > MAXIMO_DE_FOTOS) return setErro(MENSAGEM_MAXIMO_DE_FOTOS);
    setLendo(true);
    aoLer?.(true);
    try {
      const prontas = await Promise.all(arquivos.map(prepararFoto));
      // o limite de 1 MB vale para a foto já reduzida
      const recusada = prontas.map((p) => erroDaFoto(p.tipo, p.tamanho)).find(Boolean);
      if (recusada) return setErro(recusada);
      const novas = prontas.map(
        (p): Midia => ({ id: globalThis.crypto.randomUUID(), tipo: p.tipo, conteudo: p.conteudo, ...(p.miniatura && { conteudoDaMiniatura: p.miniatura }) }),
      );
      aoMudar([...fotos, ...novas]);
    } catch {
      setErro('Não foi possível ler a foto.');
    } finally {
      setLendo(false);
      aoLer?.(false);
    }
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Fotos</p>
      {fotos.length > MAXIMO_DE_FOTOS && (
        <AvisoDoQueSobra>
          Este produto tem {fotos.length} fotos; a vitrine mostra as {MAXIMO_DE_FOTOS} primeiras.
        </AvisoDoQueSobra>
      )}
      {fotos.length > 0 && (
        <ul aria-label="Fotos do produto" className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2">
          {fotos.map((f, i) => {
            const fora = i >= MAXIMO_DE_FOTOS;
            return (
              <li
                key={f.id}
                data-fora-da-vitrine={fora || undefined}
                className={cn('relative aspect-square overflow-hidden rounded-md border bg-muted', fora ? 'border-dashed border-muted-foreground' : 'border-border')}
              >
                <img
                  src={enderecoDaMidiaDoProduto(f)}
                  alt={`Foto ${i + 1}${nome.trim() ? ` de ${nome.trim()}` : ''}`}
                  width={160}
                  height={160}
                  loading="lazy"
                  decoding="async"
                  className={cn('h-full w-full object-cover', fora && 'opacity-60')}
                />
                {fora && (
                  <span className="absolute inset-x-0 bottom-0 bg-black/65 px-1 py-0.5 text-center text-[10.5px] font-medium leading-tight text-white">Fora da vitrine</span>
                )}
                {!somenteLeitura && (
                <button
                  type="button"
                  aria-label={`Remover foto ${i + 1}`}
                  onClick={() => aoMudar(fotos.filter((x) => x.id !== f.id))}
                  className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full border border-border bg-card/95 text-destructive shadow-sm hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!somenteLeitura && fotos.length === 0 && <QuadroEnviarFoto htmlFor={idDoArquivo} className={cn('h-20 w-20', lendo && BOTAO_DE_ARQUIVO_DESLIGADO)} />}
      {!somenteLeitura && (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className={cn(BOTAO_DE_ARQUIVO, (cheio || lendo) && BOTAO_DE_ARQUIVO_DESLIGADO)}>
          <ImagePlus aria-hidden />
          {lendo ? 'Lendo…' : 'Adicionar fotos'}
          <input id={idDoArquivo} type="file" multiple accept={TIPOS_DA_IMAGEM.join(',')} className="sr-only" aria-label="Adicionar fotos" disabled={lendo || cheio} onChange={(e) => void escolher(e)} />
        </label>
        {/* antes de escolher: o tamanho recomendado e os formatos (10/11/2026) */}
        <span data-orientacao-do-envio className="text-[12px] text-muted-foreground">
          {/* padrão-dos-textos: manter (frase nova depois da orientação, que termina em ponto) */}
          {`${ORIENTACAO_DAS_FOTOS_DO_PRODUTO} No máximo ${MAXIMO_DE_FOTOS} fotos. As fotos grandes são reduzidas antes de enviar.`}
        </span>
      </div>
      )}
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

/**
 * O vídeo do produto (um só, 26/10/2026): o arquivo (MP4 ou WEBM, até `TAMANHO_MAXIMO_DO_VIDEO`) OU o link do YouTube ou
 * do Vimeo. Com um, o outro fica desligado. Produto antigo com mais vídeos: todos continuam aqui, com o aviso; a
 * vitrine mostra só o primeiro.
 */
function Video(props: {
  videos: Midia[];
  link: string;
  erroDoLink?: string;
  mostrarErro: boolean;
  aoMudarVideos(videos: Midia[]): void;
  aoMudarLink(link: string): void;
  aoLer?(lendo: boolean): void;
  somenteLeitura: boolean;
}) {
  const { videos, link, erroDoLink, mostrarErro, aoMudarVideos, aoMudarLink, aoLer, somenteLeitura } = props;
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const [saiuDoLink, setSaiuDoLink] = useState(false);
  const temLink = link.trim() !== '';
  const reconhecido = temLink ? lerLinkDoVideo(link) : null;
  const semArquivo = videos.length >= MAXIMO_DE_VIDEOS || temLink || lendo;

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    setErro('');
    const recusado = erroDoVideo(arquivo.type, arquivo.size);
    if (recusado) return setErro(recusado);
    if (videos.length + 1 > MAXIMO_DE_VIDEOS || temLink) return setErro(MENSAGEM_MAXIMO_DE_VIDEOS);
    setLendo(true);
    aoLer?.(true);
    try {
      aoMudarVideos([...videos, { id: globalThis.crypto.randomUUID(), tipo: arquivo.type, conteudo: await lerComoDataUrl(arquivo) }]);
    } catch {
      setErro('Não foi possível ler o vídeo.');
    } finally {
      setLendo(false);
      aoLer?.(false);
    }
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Vídeo</p>
      {videos.length > MAXIMO_DE_VIDEOS && <AvisoDoQueSobra>Este produto tem {videos.length} vídeos; a vitrine mostra só o primeiro.</AvisoDoQueSobra>}
      {videos.length > 0 && (
        <ul aria-label="Vídeos do produto" className="grid gap-1.5">
          {videos.map((v, i) => {
            const fora = i >= MAXIMO_DE_VIDEOS;
            return (
              <li
                key={v.id}
                data-fora-da-vitrine={fora || undefined}
                className={cn('flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm', fora ? 'border-dashed border-muted-foreground' : 'border-border')}
              >
                <Film className={cn('h-4 w-4 shrink-0', fora ? 'text-muted-foreground' : 'text-primary')} aria-hidden />
                <span className="font-medium">Vídeo {i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{fora ? 'Fora da vitrine' : v.conteudo?.startsWith('data:') ? 'Novo, pronto para salvar' : 'Guardado'}</span>
                {!somenteLeitura && (
                <button
                  type="button"
                  aria-label={`Remover vídeo ${i + 1}`}
                  onClick={() => aoMudarVideos(videos.filter((x) => x.id !== v.id))}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!somenteLeitura && (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className={cn(BOTAO_DE_ARQUIVO, semArquivo && BOTAO_DE_ARQUIVO_DESLIGADO)}>
          <Film aria-hidden />
          {lendo ? 'Lendo…' : 'Adicionar vídeo'}
          <input type="file" accept={TIPOS_DO_VIDEO.join(',')} className="sr-only" aria-label="Adicionar vídeo" disabled={semArquivo} onChange={(e) => void escolher(e)} />
        </label>
        <span className="text-[12px] text-muted-foreground">MP4 ou WEBM, até {Math.round(TAMANHO_MAXIMO_DO_VIDEO / 1024 / 1024)} MB</span>
      </div>
      )}
      <div className="grid gap-1">
        <Campo
          rotulo="Ou o link do vídeo (YouTube ou Vimeo)"
          type="url"
          inputMode="url"
          placeholder="https://youtu.be/…"
          autoComplete="off"
          maxLength={500}
          value={link}
          disabled={videos.length > 0}
          onChange={(e) => {
            aoMudarLink(e.target.value);
            setSaiuDoLink(false);
          }}
          onBlur={() => setSaiuDoLink(true)}
          erro={(mostrarErro || saiuDoLink) && erroDoLink ? erroDoLink : undefined}
        />
        {reconhecido && !erroDoLink && (
          <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden />
            Vídeo do {nomeDoProvedor(reconhecido)} reconhecido.
          </p>
        )}
      </div>
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
