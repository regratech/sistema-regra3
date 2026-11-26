import { Search, Trash2, Upload } from 'lucide-react';
import { useId, useState, type ChangeEvent, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCategorias, useEmbalagens, useFornecedores } from '@/encomendas/dados/consultas-dos-produtos';
import { useImagemProtegida } from '@/encomendas/dados/midias';
import { linkDoFornecedorConferido, MENSAGEM_LINK_DO_FORNECEDOR } from '@/encomendas/dominio/biblioteca';
import { categoriasDaTela } from '@/encomendas/dominio/categorias';
import { ORIENTACAO_DA_IMAGEM_DA_EMBALAGEM } from '@/encomendas/dominio/orientacao-do-envio';
import { TAMANHO_MAXIMO_DA_IMAGEM, TIPOS_DA_IMAGEM, type Embalagem, type Produto } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { SOBRETITULO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { QuadroEnviarFoto } from '../produtos/quadro-enviar-foto';
import { lerComoDataUrl, lerCusto, semAcento, slug } from './embalagens-regras';

/**
 * Janela do formulário: uma rolagem só (a da janela), com o título sempre à vista. Larga no computador (13/11/2026: a
 * dona achou pequena), quase a tela toda no celular.
 */
export function JanelaDaEmbalagem({ aberta, titulo, aoFechar, children }: { aberta: boolean; titulo: string; aoFechar(): void; children: ReactNode }) {
  return (
    <Dialog open={aberta} onOpenChange={(o) => !o && aoFechar()}>
      {/* sm:p-0 e as margens do cabeçalho zeradas: o DialogContent do Regra+ tem sm:p-6, e o rodapé fixo (sticky) grudava
          24px acima da borda de baixo, com a lista passando visível por baixo dele; na origem a janela não tem espaço */}
      <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-3xl gap-0 overflow-y-auto p-0 sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100%-2rem)] sm:p-0">
        <DialogHeader className="sticky top-0 z-10 border-b border-border/60 bg-card px-6 py-4 pr-12 mx-0 mt-0 sm:top-0 sm:mx-0 sm:mt-0">
          <DialogTitle>{titulo}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Campo de formulário: rótulo, entrada e a mensagem de erro logo abaixo. */
function Campo({ rotulo, erro, id, ...props }: ComponentProps<typeof Input> & { rotulo: string; erro?: string }) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={idCampo}>{rotulo}</Label>
      <Input id={idCampo} aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${idCampo}-erro` : undefined} {...props} />
      {erro && (
        <p id={`${idCampo}-erro`} className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

interface Props {
  inicial?: Embalagem;
  /** Com a lista, mostra "Usar Nos Produtos" (marcados os que já usam esta embalagem). */
  produtos?: Produto[];
  /**
   * `usarEm`: ids dos produtos marcados (só quando há a lista de produtos). `fornecedor`: o nome escolhido ou digitado
   * no campo Fornecedor (vazio = sem fornecedor); quem salva liga a embalagem ao fornecedor com esse nome.
   */
  aoSalvar(e: Embalagem, usarEm: string[] | undefined, fornecedor: string): void;
  aoCancelar(): void;
  /** Mensagem de quando o salvamento falhou (por exemplo, a regra recusada pelo servidor). */
  erroAoSalvar?: string;
  /**
   * Na biblioteca dos modelos (12/11/2026, decisão 6.8 da dona): o link do fornecedor (opcional, só http e https) e o
   * custo chamado de "Preço de referência". Nas lojas o campo não aparece (o link guardado fica como está).
   */
  comLink?: boolean;
  /**
   * O "Excluir" dentro da janela (13/11/2026, só ao editar): `aoExcluir` mostra a confirmação, que vem pronta em
   * `confirmacao` e aparece no rodapé, junto dos botões.
   */
  aoExcluir?(): void;
  confirmacao?: ReactNode;
}

/** Formulário de embalagem (nova ou existente): Nome, Custo, Fornecedor, Tamanho, Descrição, Imagem e, se houver, os produtos que a usam. */
export function FormularioEmbalagem({ inicial, produtos, aoSalvar, aoCancelar, erroAoSalvar, comLink = false, aoExcluir, confirmacao }: Props) {
  const idImagem = useId();
  const idFornecedores = useId();
  const fornecedores = useFornecedores();
  const categorias = useCategorias();
  // o nome da embalagem que cada produto usa hoje, ao lado dele (marcar um produto o passa para esta)
  const embalagens = useEmbalagens();
  const [buscaDoProduto, setBuscaDoProduto] = useState('');
  // `null` = ainda não mexeu: vale o fornecedor já ligado à embalagem (a lista chega depois da janela abrir).
  const [fornecedorDigitado, setFornecedorDigitado] = useState<string | null>(null);
  const fornecedor = fornecedorDigitado ?? fornecedores.data?.find((f) => f.id === inicial?.fornecedorId)?.nome ?? '';
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [custo, setCusto] = useState(inicial ? String(inicial.custo).replace('.', ',') : '');
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '');
  const [tamanho, setTamanho] = useState(inicial?.tamanho ?? '');
  const [imagem, setImagem] = useState(inicial?.imagem);
  // a imagem que já existe vem pela ponte (protegida); a recém-escolhida (data URL) aparece como está
  const previa = useImagemProtegida(imagem);
  const [erroImagem, setErroImagem] = useState('');
  const [lendoImagem, setLendoImagem] = useState(false);
  const [link, setLink] = useState(inicial?.linkDoFornecedor ?? '');
  const [erros, setErros] = useState<{ nome?: string; custo?: string; link?: string }>({});
  // `null` = ainda não mexeu: valem os que já usam esta embalagem.
  const [escolhidos, setEscolhidos] = useState<Set<string> | null>(null);
  const marcados = escolhidos ?? new Set((produtos ?? []).filter((p) => inicial && p.embalagemId === inicial.id).map((p) => p.id));

  function alternar(id: string) {
    const novo = new Set(marcados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    setEscolhidos(novo);
  }

  async function escolherImagem(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    setErroImagem('');
    if (!TIPOS_DA_IMAGEM.includes(arquivo.type)) return setErroImagem('Envie uma imagem JPG, PNG ou WEBP.');
    if (arquivo.size > TAMANHO_MAXIMO_DA_IMAGEM) return setErroImagem('Imagem maior que 1 MB.');
    setLendoImagem(true);
    try {
      setImagem(await lerComoDataUrl(arquivo));
    } catch {
      setErroImagem('Não foi possível ler a imagem.');
    } finally {
      setLendoImagem(false);
    }
  }

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    // aberto de dentro do cadastro do produto (13/11/2026), o envio não sobe para o formulário do produto (o React leva
    // o evento pela árvore dos componentes, mesmo com a janela fora dele na página)
    ev.stopPropagation();
    const valor = lerCusto(custo);
    const linkConferido = comLink ? linkDoFornecedorConferido(link) : inicial?.linkDoFornecedor;
    const novos = {
      nome: nome.trim() ? undefined : 'Informe o nome.',
      custo: valor === null ? 'Informe o custo, por exemplo 12,50.' : undefined,
      link: linkConferido === undefined && comLink ? MENSAGEM_LINK_DO_FORNECEDOR : undefined,
    };
    setErros(novos);
    if (novos.nome || valor === null || novos.link) return;
    aoSalvar(
      {
        id: inicial?.id ?? `${slug(nome) || 'embalagem'}-${crypto.randomUUID().slice(0, 6)}`,
        nome: nome.trim(),
        custo: valor,
        ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
        ...(tamanho.trim() ? { tamanho: tamanho.trim() } : {}),
        // a imagem nova segue como data URL (o `chamarRepositorio` a sobe pelo envio); a que já existia segue como o caminho
        ...(imagem ? { imagem } : {}),
        // Sem mexer no campo, a ligação guardada continua (mesmo que a lista de fornecedores ainda não tenha chegado).
        ...(fornecedorDigitado === null && inicial?.fornecedorId ? { fornecedorId: inicial.fornecedorId } : {}),
        // o link do fornecedor (12/11/2026): o digitado na biblioteca; nas lojas, o guardado continua
        ...(linkConferido ? { linkDoFornecedor: linkConferido } : {}),
      },
      produtos ? [...marcados] : undefined,
      fornecedor.trim(),
    );
  }

  // os produtos pela categoria, na ordem da lista do buffet (04/11/2026); a de um produto antigo fora da lista, com o nome gravado
  const todos = produtos ?? [];
  // a busca dos produtos (13/11/2026): pelo nome; os marcados continuam marcados mesmo fora da busca
  const termo = semAcento(buscaDoProduto.trim());
  const achados = termo ? todos.filter((p) => semAcento(p.nome).includes(termo)) : todos;
  const grupos = categoriasDaTela(categorias.data ?? [], todos.map((p) => p.categoria))
    .map((categoria) => ({ categoria, itens: achados.filter((p) => p.categoria === categoria) }))
    .filter((g) => g.itens.length > 0);
  const embalagemDeHoje = (p: Produto) => (p.embalagemId && p.embalagemId !== inicial?.id ? embalagens.data?.find((e) => e.id === p.embalagemId) : undefined);

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4 sm:grid-cols-2 sm:gap-x-5">
      <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
      <Campo rotulo={comLink ? 'Preço de referência (R$)' : 'Custo (R$)'} inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} erro={erros.custo} />
      {/* Busca entre os fornecedores já cadastrados; um nome novo é cadastrado ao salvar. */}
      <Campo rotulo="Fornecedor (opcional)" list={idFornecedores} autoComplete="off" value={fornecedor} onChange={(e) => setFornecedorDigitado(e.target.value)} />
      <datalist id={idFornecedores}>
        {fornecedores.data?.map((f) => (
          <option key={f.id} value={f.nome} />
        ))}
      </datalist>
      {comLink && (
        <Campo
          rotulo="Link do fornecedor (opcional)"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          erro={erros.link}
        />
      )}
      <Campo rotulo={comLink ? 'Medidas e características (opcional)' : 'Tamanho (opcional)'} placeholder="Ex.: 25 cm ou 20 x 20 x 8 cm" value={tamanho} onChange={(e) => setTamanho(e.target.value)} />
      <div className={comLink ? undefined : 'sm:col-span-2'}>
        <Campo rotulo="Descrição (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <p className={SOBRETITULO}>Imagem</p>
        <div className="flex flex-wrap items-center gap-3">
          {imagem ? (
            previa ? (
              <img src={previa} alt="Prévia da imagem" className="h-20 w-20 shrink-0 rounded-md border border-border/80 object-cover" />
            ) : (
              <span aria-hidden className="h-20 w-20 shrink-0 rounded-md border border-border/80 bg-muted" />
            )
          ) : (
            <QuadroEnviarFoto htmlFor={idImagem} className="h-20 w-20" />
          )}
          <input id={idImagem} type="file" accept={TIPOS_DA_IMAGEM.join(',')} className="peer sr-only" onChange={escolherImagem} />
          <label
            htmlFor={idImagem}
            className={cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2',
            )}
          >
            <Upload className="h-4 w-4" aria-hidden />
            {imagem ? 'Trocar imagem' : 'Enviar imagem'}
          </label>
          {imagem && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setImagem(undefined)}>
              Remover
            </Button>
          )}
        </div>
        {/* antes de escolher: o tamanho recomendado e os formatos (10/11/2026) */}
        <p data-orientacao-do-envio className="text-[12px] text-muted-foreground">
          {ORIENTACAO_DA_IMAGEM_DA_EMBALAGEM}
        </p>
        {erroImagem && (
          <p role="alert" className="text-[13px] text-destructive">
            {erroImagem}
          </p>
        )}
      </div>
      {produtos && (
        <fieldset className="grid gap-3 sm:col-span-2">
          <legend className={cn(SOBRETITULO, 'mb-2')}>Usar nos produtos</legend>
          {/* a busca e, ao lado de cada produto, a embalagem que ele usa hoje (13/11/2026): marcar passa para esta */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input type="search" aria-label="Buscar produto" placeholder="Nome do produto" className="pl-10" value={buscaDoProduto} onChange={(e) => setBuscaDoProduto(e.target.value)} />
          </div>
          <div className="grid gap-3 rounded-md border border-border/80 p-3 sm:grid-cols-2 sm:gap-x-5">
            {grupos.map((g) => (
              <fieldset key={g.categoria} className="grid content-start gap-1">
                <legend className="mb-1 text-[12px] font-semibold text-muted-foreground">{g.categoria}</legend>
                {g.itens.map((p) => {
                  const outra = embalagemDeHoje(p);
                  return (
                    <div key={p.id} className="grid min-w-0">
                      <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13px]">
                        <Checkbox checked={marcados.has(p.id)} onCheckedChange={() => alternar(p.id)} />
                        {emFrase(p.nome)}
                      </label>
                      {outra && <span className="pl-[1.625rem] text-[12px] text-muted-foreground">Hoje usa: {emFrase(outra.nome)}</span>}
                    </div>
                  );
                })}
              </fieldset>
            ))}
            {grupos.length === 0 && <p className="py-4 text-center text-[13px] text-muted-foreground sm:col-span-2">Nenhum produto encontrado</p>}
          </div>
        </fieldset>
      )}
      {erroAoSalvar && <Alerta className="mb-0 sm:col-span-2">{erroAoSalvar}</Alerta>}
      <div className="sticky bottom-0 z-10 -mx-6 grid gap-3 border-t border-border/60 bg-card px-6 py-3 sm:col-span-2">
        {confirmacao}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          {/* o "Excluir" (13/11/2026): à esquerda, longe do Salvar */}
          {aoExcluir && !confirmacao && (
            <Button type="button" variant="ghost" className="text-destructive hover:text-destructive sm:mr-auto" onClick={aoExcluir}>
              <Trash2 aria-hidden />
              Excluir
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={aoCancelar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={lendoImagem}>
            Salvar
          </Button>
        </div>
      </div>
    </form>
  );
}
