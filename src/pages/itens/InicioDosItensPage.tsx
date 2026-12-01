// Início do cadastro de itens (30/11/2026): a porta de entrada do "Itens do buffet". Mostra, por tipo, quantos
// registros ativos o buffet tem e o que está pendente (sem preço, ficha estimada, atualizado na Regra 3), o aviso
// de que a Regra 3 mudou o que o buffet copiou e o caminho para a biblioteca. Fora do menu: abre pelo endereço (/itens).
//
// O escopo é o do módulo Produtos: o admin vê as contagens da biblioteca (é o cadastro dele, sem aviso, sem cartão da
// Biblioteca e sem "Copiar"); o buffet vê as próprias; quem só lê vê o aviso e as contagens, sem "Copiar".
import { useMemo, type ElementType } from 'react';
import { Link } from 'react-router-dom';
import {
  Apple, Boxes, ClipboardList, CookingPot, Library, RefreshCw, ShoppingBasket, Wine,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { cn } from '@/lib/utils';
import { useAcervo } from '@/itens/dados/acervo-consultas';
import { useItens } from '@/itens/dados/consultas';
import { useCadastroDasFichas } from '@/itens/dados/fichas-consultas';
import { rotuloDosAtualizados } from '@/itens/dominio/biblioteca';
import { situacaoDoPreco, type ItemComprado } from '@/itens/dominio/itens';
import { AbasDoCadastro } from '@/itens/telas/abas-do-cadastro';
import { LinkCopiarDaBiblioteca, type TipoNaBiblioteca } from '@/itens/telas/atualizacao-da-regra3';
import { useAvisosDaRegra3 } from '@/itens/telas/avisos-da-regra3';

interface Contagem {
  /** Registros ativos. */
  total: number;
  semPreco: number;
  estimadas: number;
  atualizados: number;
}

interface Cartao {
  tipo: TipoNaBiblioteca;
  titulo: string;
  rota: string;
  icone: ElementType;
  contagem: Contagem;
}

const pendencias = (c: Partial<Contagem>): Contagem => ({ total: 0, semPreco: 0, estimadas: 0, atualizados: 0, ...c });

function CartaoDoTipo({ cartao, mostrarCopiar }: { cartao: Cartao; mostrarCopiar: boolean }) {
  const { titulo, rota, icone: Icone, contagem: c } = cartao;
  return (
    <Card data-cartao className="flex flex-col gap-2 p-4 transition-colors hover:border-primary/40">
      <Link
        to={rota}
        className="flex items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Icone className="h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 flex-1 text-[14px] font-semibold text-foreground">{titulo}</span>
        <span className="text-[22px] font-semibold tabular-nums text-foreground">{c.total}</span>
      </Link>
      {(c.semPreco > 0 || c.estimadas > 0 || c.atualizados > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {c.semPreco > 0 && (
            <span className="inline-flex h-6 items-center rounded-md bg-warning/15 px-2 text-[11.5px] font-medium text-warning">
              {`${c.semPreco} sem preço` /* TEXTO NOVO */}
            </span>
          )}
          {c.estimadas > 0 && (
            <span className="inline-flex h-6 items-center rounded-md bg-warning/15 px-2 text-[11.5px] font-medium text-warning">
              {`${c.estimadas} ${c.estimadas === 1 ? 'estimada' : 'estimadas'}` /* TEXTO NOVO */}
            </span>
          )}
          {c.atualizados > 0 && (
            <Link
              to={`${rota}?atualizados=1`}
              className="inline-flex h-6 items-center rounded-md bg-primary/10 px-2 text-[11.5px] font-medium text-primary hover:bg-primary/15"
            >
              {/* As fichas são "atualizadas", como na lista delas. */}
              {rotuloDosAtualizados(c.atualizados, cartao.tipo === 'prato')}
            </Link>
          )}
        </div>
      )}
      {c.total === 0 && mostrarCopiar && (
        <div className="text-[13px]"><LinkCopiarDaBiblioteca tipo={cartao.tipo} /></div>
      )}
    </Card>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  );
}

export default function InicioDosItensPage() {
  const escopo = useProdutosEscopo();
  const { podeEditar, carregando: carregandoEscopo } = escopo;

  const alimentos = useItens(escopo, 'alimento');
  const bebidas = useItens(escopo, 'bebida');
  const suprimentos = useItens(escopo, 'suprimento');
  const acervo = useAcervo(escopo);
  const cadastro = useCadastroDasFichas(escopo);
  const avisos = useAvisosDaRegra3(escopo);
  const { atualizado, bibliotecaErro } = avisos;

  const cartoes = useMemo(() => {
    // Sem a biblioteca, nada de "atualizado": parte dela pode ter vindo, e meia novidade engana.
    const novidades = (n: number) => (bibliotecaErro ? 0 : n);
    const doItem = (lista: ItemComprado[] | undefined) => {
      const ativos = (lista ?? []).filter((i) => i.ativo);
      return pendencias({
        total: ativos.length,
        semPreco: ativos.filter((i) => situacaoDoPreco(i) === 'sem').length,
        atualizados: novidades(ativos.filter((i) => atualizado('item', i)).length),
      });
    };
    const doTipoDeFicha = (tipo: 'prato' | 'preparo') => {
      const ativas = cadastro.fichas.filter((f) => f.ativo && f.tipo === tipo);
      return pendencias({
        total: ativas.length,
        estimadas: ativas.filter((f) => f.estimada).length,
        atualizados: novidades(ativas.filter((f) => atualizado('ficha', f)).length),
      });
    };
    const materiais = (acervo.data ?? []).filter((a) => a.ativo);
    const compra: Cartao[] = [
      { tipo: 'alimento', titulo: 'Alimentos', rota: '/itens/alimentos', icone: Apple, contagem: doItem(alimentos.data) },
      { tipo: 'bebida', titulo: 'Bebidas', rota: '/itens/bebidas', icone: Wine, contagem: doItem(bebidas.data) },
      { tipo: 'suprimento', titulo: 'Suprimentos', rota: '/itens/suprimentos', icone: ShoppingBasket, contagem: doItem(suprimentos.data) },
    ];
    const tem: Cartao[] = [
      {
        tipo: 'acervo', titulo: 'Acervo de materiais', rota: '/itens/acervo', icone: Boxes,
        contagem: pendencias({
          total: materiais.length,
          semPreco: materiais.filter((a) => a.preco_compra == null).length,
          atualizados: novidades(materiais.filter((a) => atualizado('acervo', a)).length),
        }),
      },
      { tipo: 'preparo', titulo: 'Preparos', rota: '/itens/preparos', icone: CookingPot, contagem: doTipoDeFicha('preparo') },
      { tipo: 'prato', titulo: 'Fichas técnicas', rota: '/itens/fichas', icone: ClipboardList, contagem: doTipoDeFicha('prato') },
    ];
    return { compra, tem };
  }, [alimentos.data, bebidas.data, suprimentos.data, acervo.data, cadastro.fichas, atualizado, bibliotecaErro]);

  const todos = [...cartoes.compra, ...cartoes.tem];
  const totalAtualizados = todos.reduce((soma, c) => soma + c.contagem.atualizados, 0);
  // O aviso leva à primeira lista que tem atualizados; os cartões levam às demais.
  const primeiraComAtualizados = todos.find((c) => c.contagem.atualizados > 0);

  const erro = escopo.erro ?? alimentos.error ?? bebidas.error ?? suprimentos.error ?? acervo.error ?? cadastro.erro;
  // A biblioteca entra na espera: o aviso e as etiquetas aparecem junto com os cartões, sem pular depois.
  const carregando = carregandoEscopo || alimentos.isLoading || bebidas.isLoading || suprimentos.isLoading
    || acervo.isLoading || cadastro.carregando || avisos.bibliotecaCarregando;
  const mostrarCopiar = avisos.ativo && podeEditar;

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <AbasDoCadastro className="mb-4" />
      {erro ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
          {/* TEXTO NOVO */}
          Não foi possível abrir os itens: {(erro as Error).message}
        </p>
      ) : carregando ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <div className="animate-fade-in">
          {avisos.bibliotecaErro && (
            <p data-sem-novidades className="mb-6 text-[12.5px] text-muted-foreground">
              Não deu para ver as novidades da Regra 3.{/* TEXTO NOVO */}
            </p>
          )}
          {!avisos.bibliotecaErro && totalAtualizados > 0 && primeiraComAtualizados && (
            <div
              data-aviso
              className={cn(
                'mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3',
                'text-[13px] text-foreground',
              )}
            >
              <RefreshCw className="h-4 w-4 shrink-0 text-primary" />
              <span className="font-medium">
                {/* TEXTO NOVO */}
                {`A Regra 3 atualizou ${totalAtualizados} ${totalAtualizados === 1 ? 'item que você copiou' : 'itens que você copiou'}`}
              </span>
              <Link to={`${primeiraComAtualizados.rota}?atualizados=1`} className="font-medium text-primary hover:underline">
                Ver os atualizados →{/* TEXTO NOVO */}
              </Link>
            </div>
          )}

          <Secao titulo="O que você compra">{/* TEXTO NOVO */}
            {cartoes.compra.map((c) => <CartaoDoTipo key={c.tipo} cartao={c} mostrarCopiar={mostrarCopiar} />)}
          </Secao>
          <Secao titulo="O que você tem e o que você prepara">{/* TEXTO NOVO */}
            {cartoes.tem.map((c) => <CartaoDoTipo key={c.tipo} cartao={c} mostrarCopiar={mostrarCopiar} />)}
          </Secao>

          {avisos.ativo && (
            <Secao titulo="Da Regra 3">{/* TEXTO NOVO */}
              <Card data-cartao className="p-4 transition-colors hover:border-primary/40">
                <Link
                  to="/itens/biblioteca"
                  className="flex items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <Library className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1 text-[14px] font-semibold text-foreground">Biblioteca da Regra 3{/* TEXTO NOVO */}</span>
                </Link>
              </Card>
            </Secao>
          )}
        </div>
      )}
    </div>
  );
}
