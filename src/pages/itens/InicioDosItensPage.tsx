// Início do cadastro de itens (30/11/2026; cartões novos em 02/12/2026): a porta de entrada do "Itens do buffet". Mostra,
// por tipo, quantos registros ativos o buffet tem, o que há dentro (as maiores categorias) e o que está pendente (sem
// preço, ficha estimada, atualizado na Regra 3), o aviso de que a Regra 3 mudou o que o buffet copiou e o caminho para a
// biblioteca. É a aba "Cadastro de itens" do menu (/itens); das telas dos cartões, a setinha volta para cá.
//
// O escopo é o do módulo Produtos: o admin vê as contagens da biblioteca (é o cadastro dele, sem aviso, sem cartão da
// Biblioteca e sem "Copiar"); o buffet vê as próprias; quem só lê vê o aviso e as contagens, sem "Copiar".
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Apple, Boxes, ClipboardList, CookingPot, RefreshCw, ShoppingBasket, Wine } from 'lucide-react';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { useAcervo } from '@/itens/dados/acervo-consultas';
import { useBibliotecaDaRegra3 } from '@/itens/dados/biblioteca-consultas';
import { useItens } from '@/itens/dados/consultas';
import { useCadastroDasFichas } from '@/itens/dados/fichas-consultas';
import { situacaoDoPreco, type ItemComprado } from '@/itens/dominio/itens';
import { resumoDasCategorias } from '@/itens/dominio/resumo-das-categorias';
import { useAvisosDaRegra3 } from '@/itens/telas/avisos-da-regra3';
import {
  CartaoDaBiblioteca, CartaoDoTipo, type CartaoDoCadastro, type ContagemDoCartao,
} from '@/itens/telas/cartao-do-cadastro';

const contagem = (c: Partial<ContagemDoCartao>): ContagemDoCartao => ({
  total: 0, semPreco: 0, estimadas: 0, atualizados: 0, categorias: null, ...c,
});

const ativos = <T extends { ativo: boolean }>(lista: readonly T[] | undefined): T[] => (lista ?? []).filter((r) => r.ativo);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-[15px] font-semibold text-foreground">{titulo}</h2>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">{children}</div>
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
  const biblioteca = useBibliotecaDaRegra3(escopo); // as mesmas consultas do aviso: nada a mais na rede
  const { atualizado, bibliotecaErro } = avisos;

  const cartoes = useMemo(() => {
    // Sem a biblioteca, nada de "atualizado": parte dela pode ter vindo, e meia novidade engana.
    const novidades = (n: number) => (bibliotecaErro ? 0 : n);
    const doItem = (lista: ItemComprado[] | undefined) => {
      const itens = ativos(lista);
      return contagem({
        total: itens.length,
        categorias: resumoDasCategorias(itens.map((i) => i.categoria)),
        semPreco: itens.filter((i) => situacaoDoPreco(i) === 'sem').length,
        atualizados: novidades(itens.filter((i) => atualizado('item', i)).length),
      });
    };
    const doTipoDeFicha = (tipo: 'prato' | 'preparo') => {
      const fichas = ativos(cadastro.fichas).filter((f) => f.tipo === tipo);
      return contagem({
        total: fichas.length,
        categorias: resumoDasCategorias(fichas.map((f) => f.categoria)),
        estimadas: fichas.filter((f) => f.estimada).length,
        atualizados: novidades(fichas.filter((f) => atualizado('ficha', f)).length),
      });
    };
    const materiais = ativos(acervo.data);
    const compra: CartaoDoCadastro[] = [
      { tipo: 'alimento', titulo: 'Alimentos', rota: '/itens/alimentos', icone: Apple, contagem: doItem(alimentos.data) },
      { tipo: 'bebida', titulo: 'Bebidas', rota: '/itens/bebidas', icone: Wine, contagem: doItem(bebidas.data) },
      { tipo: 'suprimento', titulo: 'Suprimentos', rota: '/itens/suprimentos', icone: ShoppingBasket, contagem: doItem(suprimentos.data) },
    ];
    const tem: CartaoDoCadastro[] = [
      {
        tipo: 'acervo', titulo: 'Acervo de materiais', rota: '/itens/acervo', icone: Boxes,
        contagem: contagem({
          total: materiais.length,
          categorias: resumoDasCategorias(materiais.map((a) => a.subcategoria)),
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

  // Só o que a Biblioteca mostra para copiar: o que a Regra 3 desativou fica de fora.
  const oQueTemNaBiblioteca = bibliotecaErro
    ? 'Itens, fichas e materiais para copiar' // TEXTO NOVO
    : [
      `${plural(ativos(biblioteca.itens).length, 'item', 'itens')}, `,
      `${plural(ativos(biblioteca.fichas).length, 'ficha', 'fichas')} e `,
      `${plural(ativos(biblioteca.acervo).length, 'material', 'materiais')} para copiar`, // TEXTO NOVO
    ].join('');

  const erro = escopo.erro ?? alimentos.error ?? bebidas.error ?? suprimentos.error ?? acervo.error ?? cadastro.erro;
  // A biblioteca entra na espera: o aviso e as etiquetas aparecem junto com os cartões, sem pular depois.
  const carregando = carregandoEscopo || alimentos.isLoading || bebidas.isLoading || suprimentos.isLoading
    || acervo.isLoading || cadastro.carregando || avisos.bibliotecaCarregando;
  const mostrarCopiar = avisos.ativo && podeEditar;

  return (
    <div className="max-w-7xl px-4 pb-6 pt-4 md:px-8 md:pt-6">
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
          {bibliotecaErro && (
            <p data-sem-novidades className="mb-6 text-[12.5px] text-muted-foreground">
              Não deu para ver as novidades da Regra 3.{/* TEXTO NOVO */}
            </p>
          )}
          {!bibliotecaErro && totalAtualizados > 0 && primeiraComAtualizados && (
            <div
              data-aviso
              className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-[13px] text-foreground"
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
            {cartoes.compra.map((c) => <CartaoDoTipo key={c.tipo} cartao={c} tom="compra" mostrarCopiar={mostrarCopiar} semNovidades={!!bibliotecaErro} />)}
          </Secao>
          <Secao titulo="O que você tem e o que você prepara">{/* TEXTO NOVO */}
            {cartoes.tem.map((c) => <CartaoDoTipo key={c.tipo} cartao={c} tom="tem" mostrarCopiar={mostrarCopiar} semNovidades={!!bibliotecaErro} />)}
          </Secao>

          {avisos.ativo && <CartaoDaBiblioteca oQueTem={oQueTemNaBiblioteca} />}
        </div>
      )}
    </div>
  );
}
