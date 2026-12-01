import { Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CampoDoNome } from '@/cardapios/componentes/campo-do-nome';
import { Alerta, Cabecalho, Carregando } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { BibliotecaDeItens } from '@/cardapios/nucleo/itens-proprios';
import type { ItemProprio } from '@/cardapios/nucleo/modelo';
import { dividirNome } from '@/cardapios/nucleo/textos';
import { useCatalogo, useItensProprios, useSalvarItensProprios } from '@/cardapios/lib/consultas';
import { filtrarPorTexto, plural } from '@/cardapios/lib/formato';
import { precoDoProduto } from '../estrutura/busca';
import { OpcoesDeCategoria } from '../tipo/editor-de-formato';
import { FichaDoItem, fichaEmTexto } from './ficha-do-item';

/** Nome e descrição de uma linha, como nas listas do cardápio ("Nome (descrição)" vira duas linhas). */
function NomeDoItem({ nome }: { nome: string }) {
  const partes = dividirNome(nome);
  return (
    <span className="min-w-0">
      <span className="block font-medium">{partes.nome}</span>
      {partes.descricao && <span className="block text-sm text-muted-foreground">{partes.descricao}</span>}
    </span>
  );
}

/**
 * Banco de itens (design de 21/09/2026, Parte 2): os produtos das planilhas por categoria (os blocos da base), com
 * descrição, preço e unidade, e os itens cadastrados pela equipe ("Seu item"), que se cadastram, editam (nome,
 * categoria, peso e preço), renomeiam e excluem aqui. Busca pelo nome em todas as categorias e filtro de categoria.
 */
export function BancoDeItens() {
  const catalogo = useCatalogo();
  const consulta = useItensProprios();
  const salvar = useSalvarItensProprios();
  const [termo, setTermo] = useState('');
  const [categoria, setCategoria] = useState('');
  const [cadastrando, setCadastrando] = useState(false);
  const [editando, setEditando] = useState<ItemProprio | null>(null);
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [paraExcluir, setParaExcluir] = useState<ItemProprio | null>(null);

  const indice = catalogo.data;
  const proprios = consulta.data?.itens ?? [];
  const erroAoGuardar = salvar.error && `Não deu para guardar os itens: ${salvar.error.message}`;

  // Cada mudança vale sobre os itens guardados agora (outra janela pode ter cadastrado outro).
  const gravar = (mudar: (atual: BibliotecaDeItens) => BibliotecaDeItens, depois?: () => void) => salvar.mutate(mudar, { onSuccess: depois });

  // O item novo fica à vista: a busca se apaga e o filtro vai para a categoria dele.
  const cadastrar = (item: ItemProprio) =>
    gravar(
      (atual) => ({ itens: [...atual.itens, item] }),
      () => {
        setCadastrando(false);
        setTermo('');
        setCategoria(item.blocoId);
      },
    );
  const salvarEdicao = (item: ItemProprio) =>
    gravar(
      (atual) => ({ itens: atual.itens.map((outro) => (outro.id === item.id ? item : outro)) }),
      () => setEditando(null),
    );
  const abrirEdicao = (item: ItemProprio) => {
    salvar.reset();
    setEditando(item);
  };
  const renomear = (id: string, novo: string | null) => {
    setRenomeando(null);
    if (novo !== null) gravar((atual) => ({ itens: atual.itens.map((item) => (item.id === id ? { ...item, nome: novo } : item)) }));
  };
  const excluir = (item: ItemProprio) =>
    gravar((atual) => ({ itens: atual.itens.filter((outro) => outro.id !== item.id) }), () => setParaExcluir(null));

  // As janelas abrem sem o erro da gravação anterior.
  const abrirCadastro = () => {
    salvar.reset();
    setCadastrando(true);
  };
  const abrirExcluir = (item: ItemProprio) => {
    salvar.reset();
    setParaExcluir(item);
  };

  const categorias = (indice?.catalogo.blocos ?? [])
    .filter((bloco) => categoria === '' || bloco.id === categoria)
    .map((bloco) => ({
      bloco,
      produtos: filtrarPorTexto(indice?.catalogo.produtos.filter((produto) => produto.blocoId === bloco.id) ?? [], termo, (produto) => produto.nome),
      seus: filtrarPorTexto(proprios.filter((item) => item.blocoId === bloco.id), termo, (item) => item.nome),
    }))
    .filter(({ produtos, seus }) => produtos.length + seus.length > 0);

  return (
    <section>
      <Cabecalho
        titulo="Banco de itens"
        texto="Os itens das planilhas da Regra 3, por categoria, e os que a equipe cadastrou."
        acao={
          <Button onClick={abrirCadastro} disabled={!indice || !consulta.data}>
            <Plus /> Cadastrar item
          </Button>
        }
      />
      {catalogo.error && <Alerta>{catalogo.error.message}</Alerta>}
      {consulta.error && <Alerta>Não deu para abrir os seus itens: {consulta.error.message}</Alerta>}
      {erroAoGuardar && !cadastrando && !editando && !paraExcluir && <Alerta>{erroAoGuardar}</Alerta>}
      {!indice ? (
        !catalogo.error && <Carregando />
      ) : (
        <>
          <div className="cartao mb-6 flex flex-wrap items-end gap-4 p-5">
            <div className="min-w-[14rem] flex-1">
              <label htmlFor="busca-no-banco" className="text-[13px] font-medium text-muted-foreground">
                Buscar pelo nome
              </label>
              <Input id="busca-no-banco" className="mt-1.5" value={termo} onChange={(evento) => setTermo(evento.target.value)} />
            </div>
            <div className="w-full sm:w-72">
              <label htmlFor="categoria-do-banco" className="text-[13px] font-medium text-muted-foreground">
                Categoria
              </label>
              <select id="categoria-do-banco" className="campo-caixa mt-1.5" value={categoria} onChange={(evento) => setCategoria(evento.target.value)}>
                <option value="">Todas as categorias</option>
                <OpcoesDeCategoria indice={indice} />
              </select>
            </div>
          </div>

          {/* Com uma categoria no filtro, a busca olha só nela: a tela diz isso e oferece buscar em todas. */}
          {categorias.length === 0 && (
            <p className="flex flex-wrap items-center gap-x-2 py-6 text-muted-foreground">
              {categoria === '' ? 'Nenhum item com esse nome.' : `Nenhum item com esse nome em ${indice.blocos.get(categoria)?.nome ?? 'nesta categoria'}.`}
              {categoria !== '' && (
                <Button variant="link" className="h-auto p-0" onClick={() => setCategoria('')}>
                  Buscar em todas as categorias
                </Button>
              )}
            </p>
          )}
          {categorias.map(({ bloco, produtos, seus }) => (
            <section key={bloco.id} aria-label={bloco.nome} className="cartao mb-5 overflow-hidden">
              <h2 className="border-b border-border/70 bg-muted/40 px-5 py-3 font-titulo text-base font-semibold">
                {bloco.nome} <span className="text-sm font-normal text-fraca">({plural(produtos.length + seus.length, 'item', 'itens')})</span>
              </h2>
              <ul>
                {produtos.map((produto) => (
                  <li key={produto.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-border/70 px-5 py-2.5 transition-colors last:border-b-0 hover:bg-muted/40">
                    <NomeDoItem nome={produto.nome} />
                    <span className="numeros shrink-0 text-sm font-medium text-foreground">{precoDoProduto(produto)}</span>
                  </li>
                ))}
                {seus.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/70 px-5 py-2.5 transition-colors last:border-b-0 hover:bg-muted/40">
                    {renomeando === item.id ? (
                      <CampoDoNome nome={item.nome} className="h-8 max-w-sm text-base" aoTerminar={(novo) => renomear(item.id, novo)} />
                    ) : (
                      <>
                        <NomeDoItem nome={item.nome} />
                        <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">Seu item</span>
                        {fichaEmTexto(item, indice) ? (
                          <span className="numeros ml-auto text-sm font-medium text-foreground">{fichaEmTexto(item, indice)}</span>
                        ) : (
                          <span className="ml-auto text-sm text-muted-foreground">sem peso e preço: digite no cardápio ou edite o item</span>
                        )}
                        <span className="flex">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Editar ${item.nome}`}
                            title="Editar (categoria, peso e preço)"
                            onClick={() => abrirEdicao(item)}
                          >
                            <Settings2 className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Renomear ${item.nome}`}
                            title="Renomear"
                            onClick={() => setRenomeando(item.id)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Excluir ${item.nome}`}
                            title="Excluir"
                            onClick={() => abrirExcluir(item)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      {cadastrando && indice && (
        <FichaDoItem
          indice={indice}
          item={null}
          categoriaInicial={categoria}
          salvando={salvar.isPending}
          erro={erroAoGuardar}
          aoSalvar={cadastrar}
          aoFechar={() => setCadastrando(false)}
        />
      )}
      {editando && indice && (
        <FichaDoItem
          indice={indice}
          item={editando}
          categoriaInicial=""
          salvando={salvar.isPending}
          erro={erroAoGuardar}
          aoSalvar={salvarEdicao}
          aoFechar={() => setEditando(null)}
        />
      )}
      {paraExcluir && (
        <Dialog open onOpenChange={(aberto) => !aberto && setParaExcluir(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Excluir o item {paraExcluir.nome}?</DialogTitle>
              <DialogDescription>Os cardápios que já usam este item continuam iguais.</DialogDescription>
            </DialogHeader>
            {erroAoGuardar && <Alerta className="mb-0">{erroAoGuardar}</Alerta>}
            <DialogFooter>
              <Button variant="outline" onClick={() => setParaExcluir(null)}>
                Cancelar
              </Button>
              <Button variant="destructive" disabled={salvar.isPending} onClick={() => excluir(paraExcluir)}>
                Excluir
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
