// Registrar o preço pago por um produto e ver o que já foi registrado.
//
// O preço entra com a embalagem comprada: a mesma mercadoria vem em lata de
// 395 g e em balde de 2,5 kg, e o que se compara é o preço por kg, por litro
// ou por unidade. A cidade e o estado dizem de que região é o preço; só o
// admin pode deixar os dois vazios, para o preço geral da Regra 3.
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Campo, Grade, Secao, Selecao, Texto } from '@/components/crm/Campos';
import { TituloComDica } from '@/components/InfoDica';
import CampoDinheiro from '@/components/CampoDinheiro';
import CampoData from '@/components/CampoData';
import { UFS } from '@/lib/crm';
import { cn } from '@/lib/utils';
import { brl, hojeIso } from '@/lib/financeiro';
import { excluirPreco, registrarPreco } from '@/lib/produtos-store';
import {
  precoBaseDe, precoNaUnidade, regiaoCompleta, rotuloEmbalagem, unidadeDoPreco,
  type Preco, type Produto, type Regiao,
} from '@/lib/produtos';

const dataBr = (iso: string) => iso.split('-').reverse().join('/');
const lerNumero = (texto: string): number => Number(texto.trim().replace(',', '.'));

export default function PrecoDialog({
  produto, onFechar, empresaId, regiao, aoDefinirRegiao, precos, podeEditar, souAdmin,
}: {
  /** O produto em foco. null = fechado. */
  produto: Produto | null;
  onFechar: () => void;
  /** Quem registra: a empresa do buffet, ou null para a Regra 3. */
  empresaId: string | null;
  regiao: Regiao | null;
  /** O buffet sem região passa a ter a do primeiro preço que registrar. */
  aoDefinirRegiao: (r: Regiao) => Promise<void>;
  /** Os preços de quem está olhando, de todos os produtos. */
  precos: Preco[];
  podeEditar: boolean;
  souAdmin: boolean;
}) {
  const qc = useQueryClient();
  const [valor, setValor] = useState(0);
  const [embalagem, setEmbalagem] = useState('');
  const [data, setData] = useState(hojeIso());
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [mercado, setMercado] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!produto) return;
    setValor(0);
    setEmbalagem(String(produto.embalagem));
    setData(hojeIso());
    setCidade(regiao?.cidade ?? '');
    setUf(regiao?.uf ?? '');
    setMercado('');
    // Só ao abrir: trocar a região com o diálogo aberto não pode apagar o que
    // já foi digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produto?.id]);

  const historico = useMemo(
    () => (produto ? precos.filter((p) => p.produto_id === produto.id).slice(0, 8) : []),
    [precos, produto],
  );

  if (!produto) return null;

  const unidade = unidadeDoPreco(produto.medida);
  const tamanho = lerNumero(embalagem);
  const base = precoBaseDe(valor, tamanho);
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Registrar só libera preenchido. Cidade e estado: o admin pode
  // deixar os dois vazios (preço geral), mas não um só.
  const dataInvalida = !data || data > hojeIso();
  const faltaCidade = souAdmin ? !!uf && !cidade.trim() : !cidade.trim();
  const faltaUf = souAdmin ? !!cidade.trim() && !uf : !uf;
  const faltaAlgo = !(valor > 0) || !(tamanho > 0) || dataInvalida || faltaCidade || faltaUf;

  async function salvar() {
    if (!produto) return;
    if (!(valor > 0)) { toast.error('Informe o preço pago.'); return; }
    if (!(tamanho > 0)) { toast.error('Informe o tamanho da embalagem comprada.'); return; }
    if (!data) { toast.error('Informe a data da compra.'); return; }
    if (data > hojeIso()) { toast.error('A data da compra não pode estar no futuro.'); return; }
    const onde = { cidade: cidade.trim(), uf };
    // O admin pode registrar o preço GERAL da Regra 3: sem cidade e sem estado.
    const semRegiao = souAdmin && !onde.cidade && !onde.uf;
    if (!semRegiao && !regiaoCompleta(onde)) {
      toast.error(souAdmin
        ? 'Informe a cidade e o estado, ou deixe os dois vazios para o preço geral.'
        : 'Informe a cidade e o estado da compra.');
      return;
    }

    setSalvando(true);
    try {
      await registrarPreco({
        produto_id: produto.id, empresa_id: empresaId,
        preco: valor, embalagem: tamanho, data,
        cidade: semRegiao ? null : onde.cidade, uf: semRegiao ? null : onde.uf, mercado,
      });
      // Primeira compra registrada: a região dela vira a do buffet, para a
      // referência de preço já valer sem um passo a mais.
      if (!semRegiao && !souAdmin && !regiaoCompleta(regiao)) await aoDefinirRegiao(onde);
      qc.invalidateQueries({ queryKey: ['prod', 'precos'] });
      qc.invalidateQueries({ queryKey: ['prod', 'referencias'] });
      toast.success('Preço registrado.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível registrar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  async function apagar(p: Preco) {
    try {
      await excluirPreco(p.id);
      qc.invalidateQueries({ queryKey: ['prod', 'precos'] });
      qc.invalidateQueries({ queryKey: ['prod', 'referencias'] });
      toast.success('Preço apagado.');
    } catch (e) {
      toast.error('Não foi possível apagar', { description: (e as Error).message });
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <TituloComDica
            dica={`O preço fica guardado com a data e a região. A lista mostra o mais recente por ${unidade}, e é ele que entra na conta dos cardápios.`}
          >
            <span className="truncate">Preço de {produto.nome}</span>
          </TituloComDica>
        </DialogHeader>

        <div className="scroll-fino -mx-1.5 max-h-[calc(100dvh-13rem)] space-y-5 overflow-y-auto px-1.5 py-2">
          {podeEditar && (
            <Secao>
              <Grade>
                <Campo label="Preço pago (R$) *" falta={!(valor > 0)}>
                  <CampoDinheiro valor={valor} onChange={setValor} autoFocus onEnter={salvar} />
                </Campo>
                <Campo
                  label={produto.medida === 'un' ? 'Unidades compradas *' : `Embalagem comprada (${produto.medida}) *`}
                  dica="O tamanho do que você comprou por esse preço. Já vem com a embalagem do cadastro, e você muda quando comprou outro tamanho."
                  falta={!(tamanho > 0)}
                >
                  <Texto inputMode="decimal" value={embalagem} onChange={(e) => setEmbalagem(e.target.value)} />
                </Campo>
                <Campo label="Data da compra *" falta={dataInvalida}>
                  {/* O CampoData é um botão sem role=combobox: a borda do Campo não chega nele. */}
                  <CampoData valor={data} onChange={setData} compacto={false}
                    className={cn('w-full', dataInvalida && '!border-destructive')} />
                </Campo>
                <Campo label="Mercado ou fornecedor">
                  <Texto value={mercado} onChange={(e) => setMercado(e.target.value)} maxLength={80} />
                </Campo>
                <Campo
                  label={souAdmin ? 'Cidade' : 'Cidade *'}
                  dica={souAdmin ? 'Deixe a cidade e o estado vazios para registrar o preço geral da Regra 3, que vale para quem não tem preço na própria região.' : undefined}
                  falta={faltaCidade}
                >
                  <Texto value={cidade} onChange={(e) => setCidade(e.target.value)} maxLength={80} />
                </Campo>
                <Campo label={souAdmin ? 'Estado' : 'Estado *'} falta={faltaUf}>
                  <Selecao
                    value={uf}
                    onChange={setUf}
                    placeholder="UF"
                    vazio={souAdmin ? 'Sem estado' : undefined}
                    busca
                    options={UFS.map((u) => ({ value: u, label: u }))}
                  />
                </Campo>
              </Grade>

              {/* O número que vai para a lista, antes de gravar: é aqui que um
                  zero a mais na embalagem aparece. */}
              <p className="rounded-lg bg-muted/50 px-3 py-2 text-[13px] text-muted-foreground">
                {Number.isFinite(base)
                  ? <>Dá <strong className="font-semibold text-foreground">{brl(precoNaUnidade(base, produto.medida))} por {unidade}</strong>{tamanho > 0 ? ` (${rotuloEmbalagem(produto.medida, tamanho)})` : ''}.</>
                  : `Informe o preço e a embalagem para ver o valor por ${unidade}.`}
              </p>
            </Secao>
          )}

          <Secao titulo={souAdmin ? 'Preços da Regra 3' : 'Seus preços'}>
            {historico.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
                Nenhum preço registrado para este produto.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {historico.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-[13px]">
                    <span className="w-[76px] shrink-0 tabular-nums text-muted-foreground">{dataBr(p.data)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium tabular-nums text-foreground">
                        {brl(precoNaUnidade(p.preco_base, produto.medida))} por {unidade}
                      </span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {brl(p.preco)} em {rotuloEmbalagem(produto.medida, p.embalagem)} · {p.cidade && p.uf ? `${p.cidade}, ${p.uf}` : 'Preço geral'}
                        {p.mercado ? ` · ${p.mercado}` : ''}
                      </span>
                    </span>
                    {podeEditar && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" title="Apagar este preço"
                        aria-label={`Apagar o preço de ${dataBr(p.data)}`} onClick={() => apagar(p)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Secao>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>{podeEditar ? 'Cancelar' : 'Fechar'}</Button>
          {podeEditar && (
            <Button onClick={salvar} disabled={salvando || faltaAlgo}
              title={!salvando && faltaAlgo ? 'Preencha os campos com borda vermelha' : undefined}>
              {salvando ? 'Registrando…' : 'Registrar preço'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
