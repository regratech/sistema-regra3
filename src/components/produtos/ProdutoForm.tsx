// Cadastro e edição de produto: a mercadoria que o buffet compra e que entra nas receitas.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AreaTexto, Campo, Grade, Secao, Selecao, Texto } from '@/components/crm/Campos';
import { TituloComDica } from '@/components/InfoDica';
import { salvarProduto } from '@/lib/produtos-store';
import {
  CATEGORIAS_PRODUTO, MEDIDAS, chaveDoProduto, rotuloEmbalagem,
  type Medida, type Produto,
} from '@/lib/produtos';

interface FormState {
  nome: string;
  categoria: string;
  marca: string;
  medida: Medida;
  embalagem: string;
  fator_correcao: string;
  codigo_barras: string;
  observacoes: string;
  ativo: boolean;
}

const VAZIO: FormState = {
  nome: '', categoria: '', marca: '', medida: 'g', embalagem: '1000',
  fator_correcao: '1', codigo_barras: '', observacoes: '', ativo: true,
};

const doProduto = (p: Produto): FormState => ({
  nome: p.nome,
  categoria: p.categoria,
  marca: p.marca ?? '',
  medida: p.medida,
  embalagem: String(p.embalagem),
  fator_correcao: String(p.fator_correcao),
  codigo_barras: p.codigo_barras ?? '',
  observacoes: p.observacoes ?? '',
  ativo: p.ativo,
});

/** Aceita "1,25" e "1.25": o teclado do celular brasileiro manda a vírgula. */
const lerNumero = (texto: string): number => Number(texto.trim().replace(',', '.'));

const ROTULO_EMBALAGEM: Record<Medida, string> = {
  g: 'Tamanho da embalagem (g) *',
  ml: 'Tamanho da embalagem (ml) *',
  un: 'Unidades na embalagem *',
};

export default function ProdutoForm({
  aberto, onFechar, produto, empresaDoNovo, naBase, existentes, nomeInicial, onSalvo,
}: {
  aberto: boolean;
  onFechar: () => void;
  produto?: Produto | null;
  /** Onde o produto NOVO nasce: a empresa do buffet, ou null na base. */
  empresaDoNovo: string | null;
  /** O produto novo vai para a base da Regra 3 (quem cadastra é o admin). */
  naBase: boolean;
  /** Os produtos que quem está olhando já vê, para avisar de repetição. */
  existentes: Produto[];
  /** Nome já escrito no produto novo (o que a pessoa digitou na busca da receita). */
  nomeInicial?: string;
  /** Chamado com o produto gravado, antes de fechar (a receita escolhe o produto novo na linha). */
  onSalvo?: (p: Produto) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<FormState>(VAZIO);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (aberto) setF(produto ? doProduto(produto) : { ...VAZIO, nome: nomeInicial ?? '' });
  }, [aberto, produto, nomeInicial]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  const embalagem = lerNumero(f.embalagem);
  const fc = lerNumero(f.fator_correcao);
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido.
  const faltaAlgo = !f.nome.trim() || !f.categoria || !(embalagem > 0) || !(fc > 0);

  async function salvar() {
    const nome = f.nome.trim();
    if (!nome) { toast.error('Informe o nome do produto.'); return; }
    if (!f.categoria) { toast.error('Escolha a categoria.'); return; }
    if (!(embalagem > 0)) { toast.error('Informe o tamanho da embalagem.'); return; }
    if (!(fc > 0)) { toast.error('O fator de correção precisa ser maior que zero.'); return; }

    // Mesmo nome e marca na mesma lista: quase sempre é o mesmo produto
    // digitado duas vezes, e dois cadastros dividem o histórico de preço.
    const empresaAlvo = produto ? produto.empresa_id : empresaDoNovo;
    const repetido = existentes.find((p) =>
      p.id !== produto?.id
      && p.empresa_id === empresaAlvo
      && chaveDoProduto(p.nome, p.marca) === chaveDoProduto(nome, f.marca));
    if (repetido) {
      toast.error('Esse produto já está cadastrado.', {
        description: 'Mude o nome ou a marca, ou edite o que já existe.',
      });
      return;
    }

    setSalvando(true);
    try {
      const salvo = await salvarProduto({
        id: produto?.id,
        // Ao editar, grava na empresa DO REGISTRO, nunca na de quem está mexendo.
        empresa_id: empresaAlvo,
        nome,
        categoria: f.categoria,
        marca: f.marca.trim() || null,
        medida: f.medida,
        embalagem,
        fator_correcao: fc,
        codigo_barras: f.codigo_barras.replace(/\D/g, '') || null,
        observacoes: f.observacoes.trim() || null,
        ativo: f.ativo,
      });
      qc.invalidateQueries({ queryKey: ['prod', 'produtos'] });
      onSalvo?.(salvo);
      toast.success(produto ? 'Produto atualizado.' : 'Produto cadastrado.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  const titulo = `${produto ? 'Editar' : 'Novo'} produto`;

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          {naBase && !produto ? (
            <TituloComDica dica="Entra na base da Regra 3, que todos os buffets com a tela de produtos enxergam.">
              {titulo}
            </TituloComDica>
          ) : (
            <DialogTitle>{titulo}</DialogTitle>
          )}
        </DialogHeader>

        <div className="scroll-fino -mx-1.5 max-h-[calc(100dvh-13rem)] overflow-y-auto px-1.5 py-2">
          <Secao>
            <Grade>
              <Campo label="Nome *" className="col-span-2" falta={!f.nome.trim()}>
                <Texto
                  value={f.nome}
                  onChange={(e) => set('nome', e.target.value)}
                  placeholder="Ex.: Arroz agulhinha"
                  maxLength={200}
                  autoFocus
                />
              </Campo>
              <Campo label="Categoria *" falta={!f.categoria}>
                <Selecao
                  value={f.categoria}
                  onChange={(v) => set('categoria', v)}
                  placeholder="Escolha"
                  options={CATEGORIAS_PRODUTO.map((c) => ({ value: c, label: c }))}
                />
              </Campo>
              <Campo label="Marca">
                <Texto value={f.marca} onChange={(e) => set('marca', e.target.value)} maxLength={80} />
              </Campo>
              <Campo label="Medida" dica="Como o produto é medido na receita. O preço aparece por kg, por litro ou por unidade.">
                <Selecao value={f.medida} onChange={(v) => set('medida', v as Medida)} options={MEDIDAS} />
              </Campo>
              <Campo
                label={ROTULO_EMBALAGEM[f.medida]}
                dica="O tamanho em que você costuma comprar: 395 para a lata de 395 g, 1000 para 1 kg, 2000 para a garrafa de 2 litros, 12 para a dúzia."
                falta={!(embalagem > 0)}
              >
                <Texto
                  inputMode="decimal"
                  value={f.embalagem}
                  onChange={(e) => set('embalagem', e.target.value)}
                  title={embalagem > 0 ? rotuloEmbalagem(f.medida, embalagem) : undefined}
                />
              </Campo>
              <Campo
                label="Fator de correção *"
                dica="Quanto se compra para ter 1 de produto limpo. 1 kg de filé que rende 800 g limpos tem fator 1,25. Sem perda, deixe 1."
                falta={!(fc > 0)}
              >
                <Texto
                  inputMode="decimal"
                  value={f.fator_correcao}
                  onChange={(e) => set('fator_correcao', e.target.value)}
                />
              </Campo>
              <Campo label="Código de barras" dica="O número embaixo das barras da embalagem. É por ele que a nota do mercado vai achar o produto.">
                <Texto
                  inputMode="numeric"
                  value={f.codigo_barras}
                  onChange={(e) => set('codigo_barras', e.target.value)}
                  maxLength={20}
                />
              </Campo>
              <Campo label="Observações" className="col-span-2">
                <AreaTexto value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
              </Campo>
            </Grade>

            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
              <span className="text-[13.5px] text-foreground">Ativo</span>
              <Switch checked={f.ativo} onCheckedChange={(v) => set('ativo', v)} />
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
      </DialogContent>
    </Dialog>
  );
}
