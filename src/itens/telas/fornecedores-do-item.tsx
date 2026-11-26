// A seção "Fornecedores" do painel do item (prévia de 23/11/2026, parte 2):
// cada fornecedor ligado ao item, com o preço e a estrela do preferido, e o
// "+ Ligar fornecedor" que abre uma linha com o fornecedor e o preço opcional.
//
// Só o buffet tem fornecedores: quem chama não põe a seção para o admin.
import { useMemo, useState } from 'react';
import { Plus, Star, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import FiltroDropdown from '@/components/FiltroDropdown';
import { useCrm, useFornecedores } from '@/hooks/use-crm';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { brl } from '@/lib/financeiro';
import { cn } from '@/lib/utils';
import {
  useDesligarFornecedor, useLigacoes, useLigarFornecedor, useTornarPreferencial,
} from '@/itens/dados/consultas';
import { lerNumero, type ItemComprado } from '@/itens/dominio/itens';

/** O Intl põe um espaço sem quebra depois do R$; na tela vale o espaço comum. */
const ESPACO_FIXO = String.fromCharCode(160);

export function FornecedoresDoItem({ item, podeEditar }: { item: ItemComprado; podeEditar: boolean }) {
  const escopo = useProdutosEscopo();
  const { data: todasLigacoes = [], error: erroLigacoes } = useLigacoes(escopo);
  const { data: fornecedores = [], error: erroFornecedores } = useFornecedores();
  // Fornecedor mora no cadastro de fornecedores (CRM): sem esse acesso não há empresa
  // lá e a lista de fornecedores vem vazia, sem erro. Então não dá para ligar nenhum.
  const crm = useCrm();
  const semCrm = !crm.loading && !crm.error && !crm.empresaId;
  const deuErro = !!(erroLigacoes || erroFornecedores || crm.error);
  const ligar = useLigarFornecedor(escopo);
  const desligar = useDesligarFornecedor(escopo);
  const preferir = useTornarPreferencial(escopo);

  const [ligando, setLigando] = useState(false);
  const [fornecedorId, setFornecedorId] = useState('');
  const [preco, setPreco] = useState('');

  const nomes = useMemo(() => new Map(fornecedores.map((f) => [f.id, f.nome])), [fornecedores]);
  const ligacoes = useMemo(
    () => todasLigacoes
      .filter((l) => l.item_id === item.id)
      .sort((a, b) => Number(b.preferencial) - Number(a.preferencial)
        || (nomes.get(a.fornecedor_id) ?? '').localeCompare(nomes.get(b.fornecedor_id) ?? '', 'pt-BR')),
    [todasLigacoes, item.id, nomes],
  );
  const opcoes = useMemo(() => {
    const ligados = new Set(ligacoes.map((l) => l.fornecedor_id));
    return fornecedores
      .filter((f) => !ligados.has(f.id))
      .map((f) => ({ value: f.id, label: f.nome }))
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [fornecedores, ligacoes]);

  const fechar = () => { setLigando(false); setFornecedorId(''); setPreco(''); };

  const avisar = (titulo: string, e: unknown) => toast.error(titulo, { description: (e as Error).message });

  async function confirmar() {
    if (!fornecedorId || !escopo.empresaId) return;
    const valor = preco.trim() ? lerNumero(preco) : null;
    if (preco.trim() && (valor == null || valor <= 0)) {
      toast.error('Preço inválido', { description: 'Digite um valor maior que zero, ou deixe em branco.' }); // TEXTO NOVO
      return;
    }
    try {
      await ligar.mutateAsync({
        item_id: item.id,
        fornecedor_id: fornecedorId,
        empresa_id: escopo.empresaId,
        preco: valor,
        unidade: valor == null ? null : item.unidade,
        // O banco só aceita um preferido por item: a primeira ligação já nasce preferida.
        preferencial: !ligacoes.some((l) => l.preferencial),
      });
      fechar();
    } catch (e) {
      avisar('Não foi possível ligar o fornecedor', e); // TEXTO NOVO
    }
  }

  async function tirar(id: string) {
    try {
      await desligar.mutateAsync(id);
    } catch (e) {
      avisar('Não foi possível tirar o fornecedor', e); // TEXTO NOVO
    }
  }

  async function tornarPreferido(ligacaoId: string) {
    try {
      await preferir.mutateAsync({ itemId: item.id, ligacaoId });
    } catch (e) {
      avisar('Não foi possível trocar o preferido', e); // TEXTO NOVO
    }
  }

  const ocupado = ligar.isPending || desligar.isPending || preferir.isPending;

  return (
    <section>
      <span className="block text-[11.5px] text-muted-foreground">Fornecedores{/* TEXTO NOVO */}</span>

      {deuErro ? (
        <p className="mt-1 text-[12.5px] text-destructive">
          Não foi possível carregar os fornecedores.{/* TEXTO NOVO */}
        </p>
      ) : ligacoes.length === 0 ? (
        <p className="mt-1 text-[12.5px] text-muted-foreground">Nenhum ainda{/* TEXTO NOVO */}</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {ligacoes.map((l) => {
            const nome = nomes.get(l.fornecedor_id) ?? 'Fornecedor' /* TEXTO NOVO */;
            return (
              <li key={l.id} className="flex items-center gap-1.5 text-[13px]">
                {podeEditar && !l.preferencial ? (
                  <button
                    type="button"
                    disabled={ocupado}
                    aria-label={`Tornar ${nome} o preferido` /* TEXTO NOVO */}
                    title="Tornar o preferido" // TEXTO NOVO
                    onClick={() => tornarPreferido(l.id)}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary disabled:opacity-60"
                  >
                    <Star className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <span
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center"
                    title={l.preferencial ? 'Fornecedor preferido' /* TEXTO NOVO */ : undefined}
                  >
                    <Star className={cn('h-3.5 w-3.5', l.preferencial ? 'fill-primary text-primary' : 'text-muted-foreground/40')} />
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">{nome}</span>
                {l.preco != null && (
                  <span className="shrink-0 text-muted-foreground">{brl(l.preco).split(ESPACO_FIXO).join(' ')}</span>
                )}
                {podeEditar && (
                  <button
                    type="button"
                    disabled={ocupado}
                    aria-label={`Tirar ${nome}` /* TEXTO NOVO */}
                    title="Tirar" // TEXTO NOVO
                    onClick={() => tirar(l.id)}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-destructive disabled:opacity-60"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {podeEditar && semCrm && (
        <p className="mt-1.5 text-[12px] text-muted-foreground">
          Para ligar fornecedores, libere o cadastro de fornecedores no seu acesso.{/* TEXTO NOVO */}
        </p>
      )}

      {podeEditar && !semCrm && !ligando && (
        <button
          type="button"
          onClick={() => setLigando(true)}
          className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
        >
          <Plus className="h-3.5 w-3.5" />
          Ligar fornecedor{/* TEXTO NOVO */}
        </button>
      )}

      {podeEditar && !semCrm && ligando && (
        <div className="mt-2 space-y-2">
          <FiltroDropdown
            opcoes={opcoes}
            valores={fornecedorId ? [fornecedorId] : []}
            onChange={(v) => setFornecedorId(v[0] ?? '')}
            rotuloTodos="Escolha o fornecedor" // TEXTO NOVO
            title="Escolher o fornecedor" // TEXTO NOVO
            semOpcaoTodos
            manterEscolha
            className="w-full"
          />
          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="decimal"
              aria-label="Preço (opcional)" // TEXTO NOVO
              placeholder="Preço (opcional)" // TEXTO NOVO
              value={preco}
              onChange={(e) => setPreco(e.target.value)}
              className="glass-input h-9 min-w-0 flex-1 rounded-lg px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <Button size="sm" disabled={!fornecedorId || ligar.isPending} onClick={confirmar}>
              Ligar{/* TEXTO NOVO */}
            </Button>
            <Button size="sm" variant="ghost" onClick={fechar}>
              Cancelar{/* TEXTO NOVO */}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
