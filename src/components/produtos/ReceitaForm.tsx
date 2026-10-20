// Cadastro e edição de receita (o item pronto que entra no cardápio).
//
// A receita é feita de PRODUTOS: a ficha técnica lista cada produto e a
// quantidade, e o custo sai do preço deles. Sem pelo menos um produto a
// receita não é gravada (regra do dono, 13/10/2026; o banco recusa também).
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AreaTexto, Campo, Grade, Secao, Selecao, Texto } from '@/components/crm/Campos';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import ProdutoForm from '@/components/produtos/ProdutoForm';
import { brl } from '@/lib/financeiro';
import { salvarReceita } from '@/lib/produtos-store';
import {
  CATEGORIAS_RECEITA, MEDIDAS, chaveDoProduto, custoDaFicha, custoPorUnidadeDaFicha, precoNaUnidade,
  rotuloEmbalagem, unidadeDoPreco,
  type ItemDaFicha, type Medida, type PrecoDeReferencia, type Produto, type Receita,
} from '@/lib/produtos';

interface LinhaDaFicha {
  /** Só para o React: a linha existe antes de ter produto escolhido. */
  chave: number;
  produto_id: string;
  quantidade: string;
}

interface FormState {
  nome: string;
  categoria: string;
  medida: Medida;
  porcao: string;
  fator_correcao: string;
  rendimento: string;
  observacoes: string;
  ativo: boolean;
  ficha_estimada: boolean;
}

const VAZIO: FormState = {
  nome: '', categoria: '', medida: 'g', porcao: '', fator_correcao: '1',
  rendimento: '1000', observacoes: '', ativo: true, ficha_estimada: false,
};

const daReceita = (r: Receita): FormState => ({
  nome: r.nome,
  categoria: r.categoria,
  medida: r.medida,
  porcao: r.porcao == null ? '' : String(r.porcao),
  fator_correcao: String(r.fator_correcao),
  rendimento: String(r.rendimento),
  observacoes: r.observacoes ?? '',
  ativo: r.ativo,
  ficha_estimada: r.ficha_estimada,
});

/** Aceita "1,25" e "1.25": o teclado do celular brasileiro manda a vírgula. */
const lerNumero = (texto: string): number => Number(texto.trim().replace(',', '.'));

const ROTULO_PORCAO: Record<Medida, string> = {
  g: 'Porção por pessoa (g)',
  ml: 'Porção por pessoa (ml)',
  un: 'Unidades por pessoa',
};
const ROTULO_RENDIMENTO: Record<Medida, string> = {
  g: 'A ficha rende quantos g *',
  ml: 'A ficha rende quantos ml *',
  un: 'A ficha rende quantas unidades *',
};

let proximaChave = 1;
const linhaVazia = (): LinhaDaFicha => ({ chave: proximaChave++, produto_id: '', quantidade: '' });

export default function ReceitaForm({
  aberto, onFechar, receita, itens, empresaDaNova, naBase, existentes, produtos, precos,
}: {
  aberto: boolean;
  onFechar: () => void;
  receita?: Receita | null;
  /** A ficha atual da receita em edição. */
  itens: ItemDaFicha[];
  /** Onde a receita NOVA nasce: a empresa do buffet, ou null na base. */
  empresaDaNova: string | null;
  /** A receita nova vai para a base da Regra 3 (quem cadastra é o admin). */
  naBase: boolean;
  /** As receitas que quem está olhando já vê, para avisar de repetição. */
  existentes: Receita[];
  /** Os produtos que quem está olhando enxerga. */
  produtos: Produto[];
  /** O preço de referência de cada produto, para o custo aparecer na hora. */
  precos: Map<string, PrecoDeReferencia | null>;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<FormState>(VAZIO);
  const [ficha, setFicha] = useState<LinhaDaFicha[]>([]);
  const [salvando, setSalvando] = useState(false);
  // "Novo produto" na lista de uma linha da ficha: a janela de produto abre
  // por cima com o nome que a pessoa digitou, e o produto gravado já entra
  // na linha.
  const [criando, setCriando] = useState<{ chave: number; nome: string } | null>(null);

  useEffect(() => {
    if (!aberto) return;
    setF(receita ? daReceita(receita) : VAZIO);
    setFicha(
      receita && itens.length > 0
        ? itens.map((i) => ({ chave: proximaChave++, produto_id: i.produto_id, quantidade: String(i.quantidade) }))
        : [linhaVazia()],
    );
    // Só ao abrir: a lista de itens é relida depois de cada gravação e não
    // pode apagar o que está sendo digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, receita?.id]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  const empresaAlvo = receita ? receita.empresa_id : empresaDaNova;
  const porId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos]);

  // Receita da base só usa produto da base; a do buffet usa a base e os dele.
  // Produto inativo sai da escolha, mas o que já está na ficha continua nela.
  const opcoes = useMemo(() => {
    const naFicha = new Set(ficha.map((l) => l.produto_id));
    return produtos
      .filter((p) => p.empresa_id === null || p.empresa_id === empresaAlvo)
      .filter((p) => p.ativo || naFicha.has(p.id))
      .map((p) => ({
        value: p.id,
        label: p.marca ? `${p.nome} (${p.marca})` : p.nome,
        detalhe: p.categoria,
      }));
  }, [produtos, empresaAlvo, ficha]);

  const rendimento = lerNumero(f.rendimento);
  const fc = lerNumero(f.fator_correcao);
  const porcao = f.porcao.trim() ? lerNumero(f.porcao) : null;

  const preenchidas = ficha
    .filter((l) => l.produto_id)
    .map((l) => ({ produto_id: l.produto_id, quantidade: lerNumero(l.quantidade) }));
  const validas = preenchidas.filter((l) => l.quantidade > 0);
  // O produto que aparece em mais de uma linha (o Salvar recusa).
  const repetidos = new Set(preenchidas
    .map((l) => l.produto_id)
    .filter((id, i, todos) => todos.indexOf(id) !== i));
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. Espelha o que o salvar recusa:
  // a linha da ficha sem produto só falta quando a ficha não tem nenhum (a
  // linha vazia a mais é ignorada ao gravar).
  const fichaSemProduto = preenchidas.length === 0;
  const porcaoInvalida = porcao !== null && !(porcao > 0);
  const faltaAlgo = !f.nome.trim() || !f.categoria || !(fc > 0) || !(rendimento > 0) || porcaoInvalida
    || fichaSemProduto || preenchidas.some((l) => !(l.quantidade > 0)) || repetidos.size > 0;
  const custo = custoDaFicha(validas, porId, precos);
  const custoPorUnidade = custoPorUnidadeDaFicha(custo, { rendimento, medida: f.medida });
  const unidade = unidadeDoPreco(f.medida);

  const mudarLinha = (chave: number, patch: Partial<LinhaDaFicha>) =>
    setFicha((atual) => atual.map((l) => (l.chave === chave ? { ...l, ...patch } : l)));

  async function salvar() {
    const nome = f.nome.trim();
    if (!nome) { toast.error('Informe o nome da receita.'); return; }
    if (!f.categoria) { toast.error('Escolha a categoria.'); return; }
    if (!(fc > 0)) { toast.error('O fator de correção precisa ser maior que zero.'); return; }
    if (!(rendimento > 0)) { toast.error('Informe quanto a ficha rende.'); return; }
    if (porcao !== null && !(porcao > 0)) { toast.error('A porção por pessoa precisa ser maior que zero.'); return; }

    if (preenchidas.length === 0) {
      toast.error('Coloque pelo menos um produto na ficha técnica.', {
        description: 'É dos produtos que sai o custo da receita.',
      });
      return;
    }
    if (preenchidas.some((l) => !(l.quantidade > 0))) {
      toast.error('Informe a quantidade de cada produto da ficha.');
      return;
    }
    if (new Set(preenchidas.map((l) => l.produto_id)).size !== preenchidas.length) {
      toast.error('O mesmo produto aparece duas vezes na ficha.', { description: 'Junte as quantidades em uma linha só.' });
      return;
    }

    const repetida = existentes.find((r) =>
      r.id !== receita?.id
      && r.empresa_id === empresaAlvo
      && chaveDoProduto(r.nome) === chaveDoProduto(nome));
    if (repetida) {
      toast.error('Essa receita já está cadastrada.', { description: 'Mude o nome ou edite a que já existe.' });
      return;
    }

    setSalvando(true);
    try {
      await salvarReceita({
        id: receita?.id,
        // Ao editar, grava na empresa DO REGISTRO, nunca na de quem está mexendo.
        empresa_id: empresaAlvo,
        nome,
        categoria: f.categoria,
        medida: f.medida,
        porcao,
        fator_correcao: fc,
        rendimento,
        // O custo da planilha é só referência: a tela não mexe nele.
        custo_medio: receita?.custo_medio ?? null,
        custo_em: receita?.custo_em ?? null,
        observacoes: f.observacoes.trim() || null,
        ativo: f.ativo,
        ficha_estimada: f.ficha_estimada,
      }, preenchidas);
      qc.invalidateQueries({ queryKey: ['prod', 'receitas'] });
      qc.invalidateQueries({ queryKey: ['prod', 'fichas'] });
      toast.success(receita ? 'Receita atualizada.' : 'Receita cadastrada.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  const titulo = `${receita ? 'Editar' : 'Nova'} receita`;

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          {naBase && !receita ? (
            <TituloComDica dica="Entra na base da Regra 3, que todos os buffets com a tela de receitas enxergam.">
              {titulo}
            </TituloComDica>
          ) : (
            <DialogTitle>{titulo}</DialogTitle>
          )}
        </DialogHeader>

        <div className="scroll-fino -mx-1.5 max-h-[calc(100dvh-13rem)] space-y-5 overflow-y-auto px-1.5 py-2">
          <Secao>
            <Grade>
              <Campo label="Nome *" className="col-span-2" falta={!f.nome.trim()}>
                <Texto
                  value={f.nome}
                  onChange={(e) => set('nome', e.target.value)}
                  placeholder="Ex.: Risoto de limão siciliano"
                  maxLength={200}
                  autoFocus={!receita}
                />
              </Campo>
              <Campo label="Categoria *" falta={!f.categoria}>
                <Selecao
                  value={f.categoria}
                  onChange={(v) => set('categoria', v)}
                  placeholder="Escolha"
                  options={CATEGORIAS_RECEITA.map((c) => ({ value: c, label: c }))}
                />
              </Campo>
              <Campo label="Medida" dica="Como a receita pronta é medida. O custo aparece por kg, por litro ou por unidade.">
                <Selecao value={f.medida} onChange={(v) => set('medida', v as Medida)} options={MEDIDAS} busca={false} />
              </Campo>
              <Campo
                label={ROTULO_PORCAO[f.medida]}
                dica="Quanto vai por convidado: 60 para 60 g de sobremesa, 120 para 120 g de filé. É dela que sai a quantidade do cardápio."
                falta={porcaoInvalida}
              >
                <Texto
                  inputMode="decimal"
                  value={f.porcao}
                  onChange={(e) => set('porcao', e.target.value)}
                  title={porcao && porcao > 0 ? rotuloEmbalagem(f.medida, porcao) : undefined}
                />
              </Campo>
              <Campo
                label="Fator de correção *"
                dica="Quanto se produz para servir 1 da porção. Sem perda, deixe 1."
                falta={!(fc > 0)}
              >
                <Texto
                  inputMode="decimal"
                  value={f.fator_correcao}
                  onChange={(e) => set('fator_correcao', e.target.value)}
                />
              </Campo>
            </Grade>
          </Secao>

          <div className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
              Ficha técnica
              <InfoDica rotulo="Sobre a ficha técnica">
                Os produtos que entram na receita e a quantidade de cada um, já limpa. O custo sai do preço de cada
                produto, com o fator de correção dele. Toda receita precisa de pelo menos um produto.
              </InfoDica>
            </h3>

            <Campo
              label={ROTULO_RENDIMENTO[f.medida]}
              dica="Quanto de receita pronta os produtos abaixo rendem. 1000 se as quantidades são para 1 kg ou 1 litro."
              falta={!(rendimento > 0)}
              className="max-w-[240px]"
            >
              <Texto
                inputMode="decimal"
                value={f.rendimento}
                onChange={(e) => set('rendimento', e.target.value)}
                title={rendimento > 0 ? rotuloEmbalagem(f.medida, rendimento) : undefined}
              />
            </Campo>

            <ul className="space-y-2" aria-label="Produtos da ficha técnica">
              {ficha.map((l) => {
                const produto = porId.get(l.produto_id);
                const preco = l.produto_id ? precos.get(l.produto_id) : undefined;
                const quantidade = lerNumero(l.quantidade);
                const custoDoItem = produto && preco && quantidade > 0
                  ? quantidade * produto.fator_correcao * preco.precoBase
                  : null;
                return (
                  <li key={l.chave} className="grid grid-cols-[minmax(0,1fr)_96px_auto] items-start gap-2">
                    <div className="min-w-0">
                      <Selecao
                        value={l.produto_id}
                        onChange={(v) => mudarLinha(l.chave, { produto_id: v })}
                        placeholder="Escolha o produto"
                        busca
                        options={opcoes}
                        acoes={[{
                          rotulo: 'Novo produto',
                          icone: Plus,
                          levaBusca: true,
                          onSelecionar: (nome) => setCriando({ chave: l.chave, nome }),
                        }]}
                        className={(!l.produto_id && fichaSemProduto) || repetidos.has(l.produto_id) ? '!border-destructive' : undefined}
                      />
                      {produto && (
                        <span className="mt-0.5 block truncate px-1 text-[11.5px] text-muted-foreground">
                          {preco
                            ? `${brl(precoNaUnidade(preco.precoBase, produto.medida))} por ${unidadeDoPreco(produto.medida)}${preco.estimado ? ', estimado' : ''}`
                            : 'Produto sem preço registrado'}
                          {custoDoItem != null && ` · ${brl(custoDoItem)} na receita`}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Texto
                        inputMode="decimal"
                        value={l.quantidade}
                        onChange={(e) => mudarLinha(l.chave, { quantidade: e.target.value })}
                        placeholder="Qtd."
                        aria-label={`Quantidade de ${produto?.nome ?? 'produto'}`}
                        className={`pr-8 text-right ${l.produto_id && !(quantidade > 0) ? '!border-destructive' : ''}`}
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground">
                        {produto?.medida ?? ''}
                      </span>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9"
                      title="Tirar da ficha"
                      aria-label={`Tirar ${produto?.nome ?? 'a linha'} da ficha`}
                      onClick={() => setFicha((atual) => (atual.length > 1 ? atual.filter((x) => x.chave !== l.chave) : [linhaVazia()]))}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </li>
                );
              })}
            </ul>

            <Button variant="outline" size="sm" onClick={() => setFicha((atual) => [...atual, linhaVazia()])}>
              <Plus className="mr-1.5 h-4 w-4" /> Adicionar produto
            </Button>

            {/* O custo na hora, antes de gravar: é aqui que uma quantidade com
                um zero a mais aparece. */}
            <p className="rounded-lg bg-muted/50 px-3 py-2 text-[13px] text-muted-foreground" aria-live="polite">
              {validas.length === 0
                ? 'Coloque os produtos e as quantidades para ver o custo da receita.'
                : custoPorUnidade != null
                  ? <>Custo calculado: <strong className="font-semibold text-foreground">{brl(custoPorUnidade)} por {unidade}</strong>{custo.estimados > 0 ? `, com ${custo.estimados === 1 ? '1 preço estimado' : `${custo.estimados} preços estimados`}` : ''}.</>
                  : `Falta o preço de ${custo.semPreco === 1 ? '1 produto' : `${custo.semPreco} produtos`} para fechar o custo. Registre na aba Produtos.`}
              {receita?.custo_medio != null && receita.rendimento > 0 && (
                <> Custo de referência: {brl(precoNaUnidade(receita.custo_medio / receita.rendimento, receita.medida))} por {unidadeDoPreco(receita.medida)}.</>
              )}
            </p>
          </div>

          <Secao>
            <Campo label="Observações">
              <AreaTexto value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
            </Campo>

            {receita?.ficha_estimada && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <span className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-foreground">
                  Ficha conferida
                  <InfoDica rotulo="Sobre: ficha conferida">
                    Esta ficha foi estimada a partir do nome da receita. Depois de conferir os produtos e as
                    quantidades, ligue aqui para ela deixar de aparecer como estimada.
                  </InfoDica>
                </span>
                <Switch aria-label="Ficha conferida" checked={!f.ficha_estimada} onCheckedChange={(v) => set('ficha_estimada', !v)} />
              </div>
            )}

            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
              <span className="text-[13.5px] text-foreground">Ativa</span>
              <Switch aria-label="Ativa" checked={f.ativo} onCheckedChange={(v) => set('ativo', v)} />
            </div>
          </Secao>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando || faltaAlgo}
            title={!salvando && faltaAlgo ? 'Preencha os campos com borda vermelha' : undefined}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>

        {/* Dentro da janela da receita (e não ao lado): o clique na janela do
            produto não conta como clique fora da receita e ela não fecha. O
            produto nasce onde a receita mora: na base, se ela é da base; no
            buffet, se é do buffet. */}
        <ProdutoForm
          aberto={!!criando}
          produto={null}
          empresaDoNovo={empresaAlvo}
          naBase={empresaAlvo === null}
          existentes={produtos}
          nomeInicial={criando?.nome ?? ''}
          onSalvo={(novo) => { if (criando) mudarLinha(criando.chave, { produto_id: novo.id }); }}
          onFechar={() => setCriando(null)}
        />
      </DialogContent>
    </Dialog>
  );
}
