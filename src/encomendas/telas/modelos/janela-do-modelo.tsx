import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Check, ClipboardList, ImageOff, Images, Loader2, VideoOff, type LucideIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useArquivoProtegido } from '@/encomendas/dados/midias';
import { caminhoDaMidiaDoModelo, chaveDoModelo, copiarProdutos, copiarReceitas, relerAsEncomendas, verProduto, verReceita } from '@/encomendas/dados/nossos-modelos';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { formatarReais, numeroBR } from '@/encomendas/dominio/dinheiro';
import type { IngredienteParaVer, ProdutoParaVer, ReceitaParaVer } from '@/encomendas/dominio/modelos-para-ver';
import { passosParaMostrar } from '@/encomendas/dominio/passos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { linkDoVideoExterno, nomeDoProvedor } from '@/encomendas/dominio/video-externo';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { ESTILO } from '../producao/ordem-regras';

const SOBRETITULO = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground';

/**
 * A janela só de leitura de um produto ou de uma receita do Festa salva que a loja ainda não copiou: tudo o que o item
 * tem (o cadastro, as fotos e os vídeos, o preço de venda, a receita com os ingredientes, as quantidades e o modo de
 * preparo) e "Copiar para a minha loja" (só para o ADM). Nada aqui muda o item.
 */
export function JanelaDoModelo({ item, id, aoFechar }: { item: 'produto' | 'receita'; id: string; aoFechar(): void }) {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const consultas = useQueryClient();
  const dados = useQuery({
    queryKey: chaveDoModelo(item, id),
    queryFn: (): Promise<ProdutoParaVer | ReceitaParaVer> => (item === 'produto' ? verProduto(id) : verReceita(id)),
    retry: false,
  });
  const copiar = useMutation({
    mutationFn: () => (item === 'produto' ? copiarProdutos([id]) : copiarReceitas([id])),
    // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo
    onSuccess: () => relerAsEncomendas(consultas),
  });
  const lido = dados.data;
  const titulo = lido ? emFrase('nome' in lido ? lido.nome : lido.titulo) : item === 'produto' ? 'Produto' : 'Receita';

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn(ESTILO.janela, 'max-w-3xl')}>
        <div className={ESTILO.conteudo}>
          {/* as margens do cabeçalho na medida do espaço desta janela (p-5), como na janela do produto: sem rolagem para o lado */}
          <DialogHeader className="gap-1 pr-10 text-left sm:-top-5 sm:-mx-5 sm:-mt-5 sm:px-5 sm:pr-12">
            {lido && <p className={SOBRETITULO}>{emFrase(lido.categoria)}</p>}
            <DialogTitle className="whitespace-normal break-words text-2xl leading-tight">{titulo}</DialogTitle>
            <p className="text-[13px] text-muted-foreground">
              {/* quem só lê não copia: fica só a primeira frase */}
              {podeGravar ? 'Do Festa salva, só para ver. Copie para a sua loja para editar.' : 'Do Festa salva, só para ver.'}
            </p>
          </DialogHeader>
          {dados.isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
          ) : dados.isError || !lido ? (
            <Alerta className="mb-0">{dados.error instanceof Error ? dados.error.message : 'Não foi possível carregar.'}</Alerta>
          ) : 'nome' in lido ? (
            <VistaDoProduto produto={lido} />
          ) : (
            <Bloco titulo="Receita" icone={BookOpen}>
              <ConteudoDaReceita receita={lido} />
            </Bloco>
          )}
          {copiar.isError && <Alerta className="mb-0">{copiar.error instanceof Error ? copiar.error.message : 'Não foi possível copiar.'}</Alerta>}
        </div>
        {/* sem as margens negativas de sempre, o rodapé não passa da borda da janela (p-0) */}
        <DialogFooter className={cn(ESTILO.rodape, 'mx-0 mb-0')}>
          <span role="status" className="inline-flex items-center gap-1 text-[13px] font-semibold text-foreground">
            {copiar.isSuccess && (
              <>
                <Check aria-hidden className="h-4 w-4 text-success" />
                Já está na sua loja
              </>
            )}
          </span>
          <span className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={aoFechar}>
              Fechar
            </Button>
            {podeGravar && !copiar.isSuccess && (
              <Button type="button" disabled={!lido || copiar.isPending} onClick={() => copiar.mutate()}>
                Copiar para a minha loja
              </Button>
            )}
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Um bloco da janela: o ícone no círculo e o título, como na janela do produto. */
function Bloco({ titulo, icone: Icone, children }: { titulo: string; icone: LucideIcon; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={ESTILO.bloco}>
      <h3 id={id} className={ESTILO.tituloDoBloco}>
        <span className={ESTILO.icone}>
          <Icone aria-hidden />
        </span>
        {titulo}
      </h3>
      {children}
    </section>
  );
}

/** Uma linha de dado (rótulo e valor), só de leitura. */
function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 border-b border-border/60 py-2 last:border-b-0 sm:grid-cols-[11rem_1fr] sm:gap-3">
      <dt className="text-[13px] text-muted-foreground">{rotulo}</dt>
      <dd className="min-w-0 whitespace-pre-line break-words text-sm">{children}</dd>
    </div>
  );
}

/**
 * Uma foto ou um vídeo do produto do Festa salva, pelo endereço que a ponte dá (a rota confere o produto). Enquanto
 * carrega, o lugar vazio; o que não carrega (sem permissão, apagado, endereço vencido) vira um ícone apagado, com o mesmo
 * nome, e o resto da janela continua.
 */
function Arquivo({ produtoId, arquivo, nome, video = false }: { produtoId: string; arquivo: { id: string; tipo: string }; nome: string; video?: boolean }) {
  const { url, falhou } = useArquivoProtegido(caminhoDaMidiaDoModelo(produtoId, arquivo.id));
  // o endereço que o navegador não conseguiu abrir (um endereço novo vale de novo)
  const [quebrado, setQuebrado] = useState<string>();
  const classe = 'aspect-square w-full object-cover';
  const Icone = video ? VideoOff : ImageOff;
  return (
    <li className="overflow-hidden rounded-lg border border-border bg-muted">
      {falhou || (url !== undefined && quebrado === url) ? (
        <span role="img" aria-label={nome} className="grid aspect-square w-full place-items-center text-muted-foreground">
          <Icone className="h-6 w-6" aria-hidden />
        </span>
      ) : !url ? (
        <span aria-hidden className="block aspect-square w-full" />
      ) : video ? (
        <video controls preload="metadata" aria-label={nome} className={classe}>
          <source src={url} type={arquivo.tipo} onError={() => setQuebrado(url)} />
        </video>
      ) : (
        <img src={url} alt={nome} loading="lazy" className={classe} onError={() => setQuebrado(url)} />
      )}
    </li>
  );
}

function VistaDoProduto({ produto: p }: { produto: ProdutoParaVer }) {
  const temMidia = p.fotos.length > 0 || p.videos.length > 0 || !!p.videoExterno;
  return (
    <>
      {temMidia && (
        <Bloco titulo="Fotos e vídeos" icone={Images}>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Fotos e vídeos">
            {p.fotos.map((f, i) => (
              <Arquivo key={f.id} produtoId={p.id} arquivo={f} nome={`${emFrase(p.nome)}: foto ${i + 1}`} />
            ))}
            {p.videos.map((v, i) => (
              <Arquivo key={v.id} produtoId={p.id} arquivo={v} nome={`${emFrase(p.nome)}: vídeo ${i + 1}`} video />
            ))}
          </ul>
          {p.videoExterno && (
            <p className="mt-3 text-sm">
              <a className="font-medium text-primary underline underline-offset-2" href={linkDoVideoExterno(p.videoExterno)} target="_blank" rel="noreferrer">
                Ver o vídeo no {nomeDoProvedor(p.videoExterno)}
              </a>
            </p>
          )}
        </Bloco>
      )}
      <Bloco titulo="Cadastro" icone={ClipboardList}>
        <dl>
          <Dado rotulo="Nome">{emFrase(p.nome)}</Dado>
          <Dado rotulo="Categoria">{emFrase(p.categoria)}</Dado>
          <Dado rotulo="Descrição">{p.descricao?.trim() || 'Sem descrição'}</Dado>
          <Dado rotulo="Preço de venda">{p.preco === null ? 'Sem preço de venda' : `${formatarReais(p.preco)} / ${p.unidadeDeVenda}`}</Dado>
          {p.pesoOuQuantidade?.trim() && <Dado rotulo="Peso ou quantidade">{p.pesoOuQuantidade}</Dado>}
          {p.servePessoas !== undefined && <Dado rotulo="Serve">{p.servePessoas === 1 ? '1 pessoa' : `${numeroBR(p.servePessoas, 0)} pessoas`}</Dado>}
        </dl>
      </Bloco>
      {p.receita && (
        <Bloco titulo={`Receita: ${emFrase(p.receita.titulo)}`} icone={BookOpen}>
          <ConteudoDaReceita receita={p.receita} />
        </Bloco>
      )}
    </>
  );
}

const quantidade = (q: number | null, unidade: string) => (q === null ? 'Sem quantidade' : `${numeroBR(q, 3)} ${unidade}`.trim());

/** A tabela dos ingredientes: o nome e a quantidade com a unidade (e o detalhe, se houver). */
function Ingredientes({ linhas }: { linhas: IngredienteParaVer[] }) {
  if (!linhas.length) return <p className="text-sm text-muted-foreground">Sem ingredientes.</p>;
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className={cn(SOBRETITULO, 'border-b border-border text-left')}>
          <th scope="col" className="pb-2 pr-3 font-semibold">
            Ingrediente
          </th>
          <th scope="col" className="pb-2 text-right font-semibold">
            Quantidade
          </th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l, i) => (
          <tr key={`${l.nome}-${i}`} className="border-b border-border/60 last:border-b-0">
            <th scope="row" className="py-2 pr-3 text-left align-middle font-normal">
              {emFrase(l.nome)}
              {l.descricao?.trim() && <span className="block text-[12px] text-muted-foreground">{l.descricao}</span>}
            </th>
            <td className="py-2 text-right align-middle tabular-nums">{quantidade(l.quantidade, l.unidade)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Passos({ passos: guardados }: { passos: string[] }) {
  // os passos juntos num só (14/11/2026) aparecem separados, sem o número digitado
  const passos = passosParaMostrar(guardados).map((p) => p.texto);
  if (!passos.length) return null;
  return (
    <div className="grid gap-2">
      <h4 className={SOBRETITULO}>Modo de preparo</h4>
      <ol className="grid list-decimal gap-1.5 pl-5 text-sm marker:font-semibold marker:text-muted-foreground">
        {passos.map((p, i) => (
          <li key={i} className="whitespace-pre-line break-words">
            {p}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A receita inteira: a descrição, o rendimento, os ingredientes com as quantidades e o modo de preparo de cada parte. */
function ConteudoDaReceita({ receita: r }: { receita: ReceitaParaVer }) {
  return (
    <div className="grid gap-5">
      {(r.descricao?.trim() || r.rendimento) && (
        <dl>
          {r.descricao?.trim() && <Dado rotulo="Descrição">{r.descricao}</Dado>}
          {r.rendimento && <Dado rotulo="Rendimento">{quantidade(r.rendimento.quantidade, r.rendimento.unidade)}</Dado>}
        </dl>
      )}
      {r.ingredientes && (
        <div className="grid gap-4">
          <Ingredientes linhas={r.ingredientes} />
          <Passos passos={r.passos ?? []} />
        </div>
      )}
      {r.preparos?.map((b, i) => (
        <section key={`${b.nome}-${i}`} aria-label={emFrase(b.nome)} className="grid gap-3 border-t border-border/70 pt-4 first:border-t-0 first:pt-0">
          <h4 className="font-semibold leading-snug">{emFrase(b.nome)}</h4>
          {b.meta.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {b.meta.map((m) => (
                <li key={m.nome} className="rounded-full border border-border/80 bg-muted/60 px-3 py-1 text-[12px] leading-snug">
                  <span className="font-semibold">{m.nome}</span> <span className="text-muted-foreground">{m.valor}</span>
                </li>
              ))}
            </ul>
          )}
          <Ingredientes linhas={b.ingredientes} />
          <Passos passos={b.passos} />
          {b.observacoes.length > 0 && (
            <div className="grid gap-2 rounded-md bg-muted/50 px-4 py-3.5">
              <h5 className={SOBRETITULO}>Observações</h5>
              <ul className="grid list-disc gap-1 pl-4 text-[13.5px] text-muted-foreground">
                {b.observacoes.map((o, j) => (
                  <li key={j}>{o}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
