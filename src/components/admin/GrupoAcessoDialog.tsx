// Diálogo de criar/editar grupo de acesso.
//
// Fica fora da tela de grupos porque dois lugares precisam dele: a aba "Grupos
// de acesso" e o seletor de grupo da lista de usuários (que oferece "criar novo"
// sem tirar o admin do meio da classificação).
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  FUNCIONALIDADES_VISIVEIS, criarGrupo, atualizarGrupo, listarGrupos,
  type FuncionalidadeKey, type GrupoAcesso,
} from '@/lib/permissoes';
import {
  listarOfertasDoCatalogo, definirOfertasDoGrupo, listarProdutos, salvarProduto,
  type GuruProduto, type OfertaDoCatalogo,
} from '@/lib/guru-admin';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';

// Listas vazias FIXAS enquanto as consultas carregam. Com `= []` no
// destructuring nasce uma lista nova a cada render, e o efeito que marca as
// ofertas do grupo (dependente do catálogo) regravava o estado em laço até a
// consulta chegar.
const SEM_OFERTAS: OfertaDoCatalogo[] = [];
const SEM_PRODUTOS: GuruProduto[] = [];
const SEM_GRUPOS: GrupoAcesso[] = [];

/** O nome da oferta sem os espaços dobrados que vêm da plataforma. */
const nomeDaOferta = (o: OfertaDoCatalogo) =>
  (o.nome || o.produto_nome || o.oferta_id).replace(/\s+/g, ' ').trim();

/** "A", "A e B", "A, B e C". */
const juntar = (itens: string[]) =>
  itens.length <= 1 ? (itens[0] ?? '') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Grupo em edição; null = criar um novo. */
  grupo: GrupoAcesso | null;
  /** Recebe o grupo salvo — usado para já aplicar o grupo recém-criado. */
  onSalvo?: (grupo: GrupoAcesso | null) => void;
}

export default function GrupoAcessoDialog({ open, onOpenChange, grupo, onSalvo }: Props) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [features, setFeatures] = useState<Set<FuncionalidadeKey>>(new Set());
  const [ofertas, setOfertas] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  /**
   * O nome foi preenchido pela oferta, não digitado.
   *
   * Na prática o grupo É a oferta ("quem comprou Receitas vê Receitas"), então
   * escolher a oferta já batiza o grupo. A marca existe para saber quando pode
   * reescrever: nome digitado à mão nunca é sobrescrito.
   */
  const [nomeVeioDaOferta, setNomeVeioDaOferta] = useState(false);

  // O catálogo de ofertas só é buscado com o diálogo aberto: são 349 e a tela
  // de grupos não precisa delas para nada.
  const { data: catalogo = SEM_OFERTAS } = useQuery({
    queryKey: ['guru-ofertas-catalogo'],
    queryFn: listarOfertasDoCatalogo,
    enabled: open,
    staleTime: 5 * 60 * 1000,
  });

  // Busca o catálogo de novo a cada abertura: a tabela de Ofertas também troca o
  // grupo das ofertas, e o Salvar daqui SUBSTITUI a lista do grupo. Com o
  // catálogo velho do cache (outra aba, outro admin), salvar só o nome desfazia
  // a troca feita lá. `refetchOnMount` não serve: o diálogo fica montado e só o
  // `open` muda.
  useEffect(() => {
    if (open) qc.invalidateQueries({ queryKey: ['guru-ofertas-catalogo'] });
  }, [open, qc]);

  // Os produtos, para saber quais das ofertas escolhidas estão com o produto
  // DESLIGADO. A liberação exige o produto ligado (guru-processador e a prévia
  // do aviãozinho), e ligar a oferta ao grupo sem ligar o produto não liberava
  // nada, sem aviso nenhum (caso de 15/09/2026).
  const { data: produtos = SEM_PRODUTOS } = useQuery({
    queryKey: ['guru-produtos'],
    queryFn: listarProdutos,
    enabled: open,
  });
  // Os nomes dos grupos, para o aviso dizer o que mais passa a liberar.
  const { data: grupos = SEM_GRUPOS } = useQuery({
    queryKey: ['access-groups'],
    queryFn: listarGrupos,
    enabled: open,
  });
  /** As ofertas que já estavam no grupo quando o diálogo abriu. */
  const [ofertasAoAbrir, setOfertasAoAbrir] = useState<string[]>([]);
  /**
   * A caixa de ligar de cada produto, quando o admin mexeu nela; sem entrada,
   * vale o padrão. Uma caixa POR PRODUTO: com uma só, marcar para um produto
   * valia também para o que entrasse na lista depois, inclusive um que amplia o
   * acesso, e não havia como ligar um sem religar o outro.
   */
  const [ligarEscolhido, setLigarEscolhido] = useState<Record<string, boolean>>({});

  /**
   * Os produtos desligados das ofertas escolhidas, com o que ligar cada um faz.
   *
   * Ligar vale para o PRODUTO inteiro, não só para a oferta deste grupo
   * (revisão de 15/09/2026): o grupo próprio do produto passa a valer para as
   * outras ofertas dele, e as ofertas dele ligadas a outros grupos passam a
   * liberar também. As duas coisas vão no aviso.
   */
  const produtosDesligados = useMemo(() => {
    const escolhidas = catalogo.filter((o) => ofertas.includes(o.oferta_id) && o.produto_id);
    // "grupo removido" só com a lista carregada; enquanto ela chega, "outro grupo".
    const nomeDoGrupo = (id: string) =>
      grupos.find((g) => g.id === id)?.name ?? (grupos.length ? 'grupo removido' : 'outro grupo');
    return produtos
      .filter((p) => !p.ativo && escolhidas.some((o) => o.produto_id === p.produto_id))
      .map((p) => {
        const dele = catalogo.filter((o) => o.produto_id === p.produto_id && !ofertas.includes(o.oferta_id));
        // O grupo próprio só amplia se há oferta vendida dele que cairia nele:
        // fora das escolhidas e sem grupo (a oferta com grupo ganha do produto).
        const caemNoProprio = p.group_id && !p.exige_oferta_mapeada
          ? dele.filter((o) => !o.group_id).length
          : 0;
        const outrasOfertas = dele
          .filter((o) => o.group_id && o.group_id !== grupo?.id)
          .map((o) => ({ nome: nomeDaOferta(o), grupo: nomeDoGrupo(o.group_id!) }));
        // Oferta deste produto que entrou no grupo AGORA, e não só estava nele.
        const novo = escolhidas.some((o) => o.produto_id === p.produto_id && !ofertasAoAbrir.includes(o.oferta_id));
        return {
          produto: p,
          grupoProprio: caemNoProprio > 0 ? nomeDoGrupo(p.group_id!) : null,
          outrasOfertas,
          /**
           * Marcada por padrão só no caso seguro: a oferta acabou de ser
           * escolhida (é a decisão que o "desligado" espera) e ligar não abre
           * nada além dela. Ao só editar o grupo, ou quando ligar amplia o
           * acesso, começa desmarcada: um Salvar para trocar o nome não pode
           * religar um produto pausado de propósito.
           */
          padrao: novo && caemNoProprio === 0 && outrasOfertas.length === 0,
        };
      });
  }, [catalogo, ofertas, produtos, grupos, grupo, ofertasAoAbrir]);

  const vaiLigar = (d: (typeof produtosDesligados)[number]) =>
    ligarEscolhido[d.produto.produto_id] ?? d.padrao;

  // Recarrega os campos toda vez que o diálogo abre (grupo diferente ou novo).
  useEffect(() => {
    if (!open) return;
    setName(grupo?.name ?? '');
    setDescription(grupo?.description ?? '');
    setLigarEscolhido({});
    /*
      Grupo NOVO já nasce com "Meus Dados" e "Minha Equipe" marcados: todo
      cliente precisa mexer na própria conta e montar a equipe — esquecer
      essas duas era o erro padrão ao criar um grupo. Dá para desmarcar,
      se algum grupo realmente não deve tê-las; ao EDITAR vale o que está
      gravado, sem forçar nada.
    */
    setFeatures(new Set(grupo?.features ?? ['meus_dados', 'equipe']));
  }, [open, grupo]);

  // As ofertas já mapeadas para este grupo entram marcadas. Depende do
  // catálogo, então é um efeito à parte — o de cima roda antes de ele chegar.
  useEffect(() => {
    if (!open) return;
    setNomeVeioDaOferta(false);
    const iniciais = grupo ? catalogo.filter((o) => o.group_id === grupo.id).map((o) => o.oferta_id) : [];
    setOfertas(iniciais);
    setOfertasAoAbrir(iniciais);
  }, [open, grupo, catalogo]);

  /**
   * A oferta batiza o grupo.
   *
   * Só ao CRIAR, e só enquanto o nome não foi digitado: quem escolhe a oferta
   * "Receitas" quer um grupo "Receitas", e digitar de novo o mesmo nome é
   * trabalho à toa. Para um grupo que junta várias ofertas com nome próprio,
   * basta escrever por cima — a partir daí o campo não é mais tocado.
   */
  useEffect(() => {
    if (!open || grupo) return;
    if (!nomeVeioDaOferta && name.trim()) return;

    const primeira = catalogo.find((o) => ofertas.includes(o.oferta_id));
    if (!primeira) {
      // Tirou a última oferta: o nome que veio dela sai junto.
      if (nomeVeioDaOferta) { setName(''); setNomeVeioDaOferta(false); }
      return;
    }
    setName((primeira.nome ?? '').slice(0, 60));
    setNomeVeioDaOferta(true);
    // `name` fora das dependências de propósito: ele é o que este efeito
    // escreve, e entrar aqui faria o laço se reescrever a cada tecla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, grupo, ofertas, catalogo]);

  const alternar = (key: FuncionalidadeKey) =>
    setFeatures((atual) => {
      const f = new Set(atual);
      if (f.has(key)) f.delete(key); else f.add(key);
      return f;
    });

  const salvar = async () => {
    if (!name.trim()) { toast.error('Dê um nome ao grupo'); return; }
    setSalvando(true);
    try {
      const payload = { name: name.trim(), description: description.trim(), features: [...features] };
      let salvo: GrupoAcesso | null = null;
      if (grupo) {
        await atualizarGrupo(grupo.id, payload);
        toast.success('Grupo atualizado');
      } else {
        salvo = await criarGrupo(payload);
        toast.success('Grupo criado');
      }

      // As ofertas vão DEPOIS, porque o grupo novo só tem id agora. É uma
      // substituição: o que saiu da lista perde o vínculo.
      const alvo = grupo?.id ?? salvo?.id;
      if (alvo) {
        const escolhidas = catalogo
          .filter((o) => ofertas.includes(o.oferta_id))
          .map((o) => ({ id: o.oferta_id, produto_id: o.produto_id, nome: o.nome }));
        await definirOfertasDoGrupo(alvo, escolhidas);
        qc.invalidateQueries({ queryKey: ['guru-ofertas-catalogo'] });

        // Depois das ofertas, e só os produtos com a caixa marcada: ligar é o
        // que faz a venda liberar de verdade, e a oferta já precisa estar no
        // grupo. Falha AQUI não volta para o catch de cima: grupo e ofertas já
        // estão gravados, e um segundo Salvar num grupo novo criaria outro grupo
        // igual. O diálogo fecha e o recado diz o que ficou por fazer.
        const aLigar = produtosDesligados.filter(vaiLigar).map((d) => d.produto);
        const ligados: string[] = [];
        try {
          for (const p of aLigar) {
            await salvarProduto(p.produto_id, { ativo: true });
            ligados.push(p.nome);
          }
        } catch {
          const faltaram = aLigar.map((p) => p.nome).filter((n) => !ligados.includes(n));
          toast.error(`${faltaram.length === 1 ? `O produto ${faltaram[0]} não foi ligado` : `Os produtos ${juntar(faltaram)} não foram ligados`}. Ligue em Plataformas, Produtos.`);
        }
        if (ligados.length) {
          toast.success(ligados.length === 1 ? `Produto ${ligados[0]} ligado` : `${ligados.length} produtos ligados`);
        }
        qc.invalidateQueries({ queryKey: ['guru-produtos'] });
      }

      await qc.invalidateQueries({ queryKey: ['access-groups'] });
      // Quem já está no grupo passa a ver o novo conjunto no próximo carregamento.
      qc.invalidateQueries({ queryKey: ['acesso'] });
      onOpenChange(false);
      onSalvo?.(salvo);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar o grupo');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Coluna com miolo rolável: o rodapé com "Salvar" fica sempre à vista,
          por mais que a lista de funcionalidades cresça. */}
      <DialogContent className="glass-strong flex flex-col sm:max-w-lg">
        <DialogHeader>
          <TituloComDica dica="Marque as funcionalidades que os buffets deste grupo poderão usar.">
            {grupo ? 'Editar grupo' : 'Novo grupo de acesso'}
          </TituloComDica>
        </DialogHeader>

        {/* `-mx-1 … p-1`: o miolo rola, e sem folga lateral o ANEL DE FOCO dos
            campos era decepado na borda do overflow. A margem negativa devolve
            o alinhamento e o padding dá o respiro por onde o anel aparece —
            mesmo remédio do formulário de operação. */}
        <div className="-mx-1 -my-1 min-h-0 flex-1 space-y-3 overflow-y-auto p-1">
          {/* Quem entra neste grupo. A oferta manda no produto na hora de
              liberar (`of?.group_id ?? prod?.group_id` no processador), então
              marcar aqui ganha do que estiver no de-para de produtos.

              Em ordem decrescente de última venda: a oferta que acabou de
              vender é a que se está mapeando; a de 2023, raramente. São 349,
              por isso o menu tem busca e é largo — o nome delas é comprido e
              começa igual. */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Ofertas que dão este grupo{' '}
                <span className="text-muted-foreground/70">({ofertas.length})</span>
              </p>
              {ofertas.length > 0 && (
                <button type="button" onClick={() => setOfertas([])}
                  className="rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-muted">
                  Limpar
                </button>
              )}
            </div>
            <FiltroDropdown
              multi
              opcoes={catalogo.map((o) => ({
                value: o.oferta_id,
                label: o.nome || o.produto_nome || o.oferta_id,
              }))}
              valores={ofertas}
              onChange={setOfertas}
              rotuloTodos="Nenhuma oferta"
              title="Escolher as ofertas que liberam este grupo"
              className="w-full"
              classeMenu="w-[min(520px,88vw)]"
              // Sem cortar em uma linha: as ofertas de um mesmo produto começam
              // todas iguais ("A Escalada - Treinamento de…") e, truncadas,
              // viravam nove linhas idênticas. O que distingue — [LOTE 1],
              // GOLD, 2 INSC — só aparece com o nome inteiro.
              envolverTexto
            />
            {/* Oferta que já aponta para OUTRO grupo: marcar aqui muda o dono
                dela, e isso precisa estar na cara antes de salvar. */}
            {(() => {
              const roubadas = catalogo.filter(
                (o) => ofertas.includes(o.oferta_id) && o.group_id && o.group_id !== grupo?.id,
              );
              if (!roubadas.length) return null;
              return (
                <p className="mt-1.5 text-[11.5px] text-amber-700 dark:text-amber-400">
                  {roubadas.length === 1
                    ? '1 oferta escolhida já libera outro grupo e passará a liberar este.'
                    : `${roubadas.length} ofertas escolhidas já liberam outro grupo e passarão a liberar este.`}
                </p>
              );
            })()}
            {/* Produto desligado não libera por oferta nenhuma. Um bloco por
                produto, com o que ligar abre além desta oferta e a caixa dele,
                que só vem marcada no caso seguro (ver `padrao`). */}
            {produtosDesligados.length > 0 && (
              <div className="mt-1.5 space-y-2.5 rounded-lg border border-amber-300/60 bg-amber-50/60 px-2.5 py-2 text-[11.5px] text-amber-800 [overflow-wrap:anywhere] dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
                {produtosDesligados.map((d) => (
                  <div key={d.produto.produto_id} className="space-y-1">
                    <p>
                      O produto {d.produto.nome} está desligado em Plataformas, Produtos. Desligado, ele não libera
                      acesso por nenhuma oferta.
                      {d.grupoProprio && ` Ligado, ele também passa a liberar o grupo ${d.grupoProprio} pelas outras ofertas dele, inclusive para quem já comprou.`}
                      {d.outrasOfertas.length === 1 && ` Ligado, a oferta ${d.outrasOfertas[0].nome} dele passa a liberar o grupo ${d.outrasOfertas[0].grupo}.`}
                      {d.outrasOfertas.length > 1 && ` Ligado, estas ofertas dele passam a liberar os grupos delas: ${juntar(d.outrasOfertas.map((o) => `${o.nome} (${o.grupo})`))}.`}
                    </p>
                    <label className="flex cursor-pointer items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 shrink-0 accent-[hsl(var(--primary))]"
                        checked={vaiLigar(d)}
                        onChange={(e) => setLigarEscolhido((atual) => ({ ...atual, [d.produto.produto_id]: e.target.checked }))}
                      />
                      {produtosDesligados.length === 1 ? 'Ligar o produto ao salvar' : `Ligar ${d.produto.nome} ao salvar`}
                    </label>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* O nome vem DEPOIS da oferta de propósito: na prática o grupo É a
              oferta, então escolher a oferta já batiza o grupo e este campo só
              precisa de atenção quando o nome for outro. */}
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
            <Input value={name}
              onChange={(e) => { setName(e.target.value); setNomeVeioDaOferta(false); }}
              placeholder="Ex.: Organização 2026" maxLength={60} autoFocus />
            {nomeVeioDaOferta && (
              <p className="mt-1 text-[11.5px] text-muted-foreground">
                Nome veio da oferta escolhida. Escreva por cima se este grupo tiver nome próprio.
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Descrição (opcional)</label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Para que serve este grupo" rows={2} maxLength={300} />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Funcionalidades <span className="text-muted-foreground/70">({features.size}/{FUNCIONALIDADES_VISIVEIS.length})</span>
              </p>
              {/* Atalhos: com a lista crescendo, marcar uma a uma cansa. */}
              <div className="flex items-center gap-1">
                {/* Os atalhos mexem só no que está à vista: uma funcionalidade
                    desligada continua gravada como estava, para não se perder
                    quando ela voltar. */}
                <button type="button"
                  onClick={() => setFeatures((atual) => {
                    const nova = new Set(atual);
                    FUNCIONALIDADES_VISIVEIS.forEach((f) => nova.add(f.key));
                    return nova;
                  })}
                  className="rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                  Marcar todas
                </button>
                <button type="button"
                  onClick={() => setFeatures((atual) => {
                    const nova = new Set(atual);
                    FUNCIONALIDADES_VISIVEIS.forEach((f) => nova.delete(f.key));
                    return nova;
                  })}
                  className="rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-muted">
                  Limpar
                </button>
              </div>
            </div>
            <div className="space-y-1.5 rounded-lg border border-border p-2.5">
              {/* A descrição vira o "i" (padrão do sistema): solta embaixo de
                  cada nome, a lista de sete ocupava a tela inteira do celular.
                  O texto continua a um toque de quem precisa dele. */}
              {FUNCIONALIDADES_VISIVEIS.map((f) => (
                <label key={f.key} className="flex cursor-pointer items-center gap-2.5 rounded-md p-1.5 hover:bg-muted/50">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                    checked={features.has(f.key)}
                    onChange={() => alternar(f.key)}
                  />
                  <span className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-foreground">
                    {f.label}
                    <InfoDica compacto rotulo={`Sobre: ${f.label}`}>{f.descricao}</InfoDica>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
