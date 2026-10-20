// "Gerenciar custos" — o catálogo por trás do dropdown de Novo Custo.
//
// Aqui não há dinheiro: são as CATEGORIAS (Administrativos, Recursos Humanos,
// Contratação de terceiros, Desenvolvimento interno) e os SUB-CUSTOS que
// aparecem como sugestão. O que veio da planilha do método fica marcado como
// "do método" — o buffet pode renomear, desativar e apagar, mas sabe o que é
// dele e o que veio pronto.
//
// Desativar em vez de excluir é o caminho normal: o item some do dropdown sem
// derrubar o histórico de quem já lançou um custo com aquele nome.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ChevronRight, Eye, EyeOff, FolderInput, Info, Loader2, Pencil, Plus, Trash2, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { TituloComDica } from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import Selecao from '@/components/Selecao';
import { inputCls } from '@/components/crm/Campos';
import type { CategoriaCusto, CustoFixo, ItemCusto } from '@/lib/financeiro';
import {
  atualizarCategoria, atualizarItem, criarCategoria, excluirCategoria, excluirItem,
  garantirItem,
} from '@/lib/financeiro-store';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  empresaId: string | null;
  categorias: CategoriaCusto[];
  itens: ItemCusto[];
  custos: CustoFixo[];
  podeEditar: boolean;
}

export default function GerenciarCustosDialog({
  open, onOpenChange, empresaId, categorias, itens, custos, podeEditar,
}: Props) {
  const qc = useQueryClient();
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [novaCategoria, setNovaCategoria] = useState('');
  const [novoItem, setNovoItem] = useState<Record<string, string>>({});
  const [editando, setEditando] = useState<{ tipo: 'cat' | 'item'; id: string; nome: string } | null>(null);
  const [excluir, setExcluir] = useState<{ tipo: 'cat' | 'item'; id: string; nome: string } | null>(null);
  /** Categoria em edição de nome + descrição (o "i" que aparece na folha). */
  const [descrevendo, setDescrevendo] = useState<CategoriaCusto | null>(null);
  /** Id do sub-custo que está trocando de categoria (a linha vira o seletor). */
  const [movendo, setMovendo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['fin', 'categorias'] });
    qc.invalidateQueries({ queryKey: ['fin', 'itens'] });
    qc.invalidateQueries({ queryKey: ['fin', 'custos'] });
  };

  const executar = async (acao: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    try {
      await acao();
      recarregar();
      toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível concluir');
    } finally {
      setOcupado(false);
    }
  };

  const adicionarCategoria = () => {
    if (!empresaId || !novaCategoria.trim()) return;
    executar(async () => { await criarCategoria(empresaId, novaCategoria); setNovaCategoria(''); }, 'Categoria criada');
  };

  const adicionarItem = (categoriaId: string) => {
    const nome = (novoItem[categoriaId] ?? '').trim();
    if (!empresaId || !nome) return;
    executar(
      async () => {
        await garantirItem(empresaId, categoriaId, nome);
        setNovoItem((m) => ({ ...m, [categoriaId]: '' }));
      },
      'Custo adicionado ao catálogo',
    );
  };

  const salvarRenomeacao = () => {
    if (!editando || !editando.nome.trim()) { setEditando(null); return; }
    const { tipo, id, nome } = editando;
    executar(
      () => (tipo === 'cat' ? atualizarCategoria(id, { nome: nome.trim() }) : atualizarItem(id, { nome: nome.trim() })),
      'Nome atualizado',
    ).finally(() => setEditando(null));
  };

  const confirmarExclusao = () => {
    if (!excluir) return;
    const { tipo, id } = excluir;
    executar(() => (tipo === 'cat' ? excluirCategoria(id) : excluirItem(id)), 'Excluído');
    setExcluir(null);
  };

  /** Quantos custos LANÇADOS existem numa categoria (impede exclusão silenciosa). */
  const lancadosNa = (categoriaId: string) => custos.filter((c) => c.categoria_id === categoriaId).length;

  const linhaAcao =
    'inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40';

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="glass-strong flex max-h-[92vh] flex-col overflow-hidden sm:max-w-2xl">
          <DialogHeader>
            <TituloComDica dica="Esta é a lista que aparece no dropdown ao lançar um custo. Ela já vem com uma lista sugerida; o que você criar aqui vale só para o seu buffet. Desative o que não usa: o item some das sugestões sem apagar o que já foi lançado.">
              Gerenciar custos
            </TituloComDica>
          </DialogHeader>

          <div className="scroll-fino -mx-1 flex-1 space-y-2 overflow-y-auto px-1 py-1">
            {categorias.length === 0 && (
              <p className="py-8 text-center text-[13px] text-muted-foreground">
                Nenhuma categoria ainda.
              </p>
            )}

            {categorias.map((cat) => {
              const filhos = itens.filter((i) => i.categoria_id === cat.id);
              const aberto = abertos[cat.id] ?? false;
              const emUso = lancadosNa(cat.id);

              return (
                <div key={cat.id} className={cn('rounded-lg border border-border', !cat.ativo && 'opacity-60')}>
                  <div className="flex items-center gap-1.5 px-2 py-2">
                    {/* Renomeando, o campo fica FORA do botão: input dentro de
                        button é HTML inválido e o clique nem sempre chega nele. */}
                    {editando?.tipo === 'cat' && editando.id === cat.id ? (
                      <input
                        autoFocus
                        value={editando.nome}
                        onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
                        onBlur={salvarRenomeacao}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); salvarRenomeacao(); }
                          if (e.key === 'Escape') setEditando(null);
                        }}
                        className={cn(inputCls, 'h-8 min-w-0 flex-1 py-1')}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAbertos((m) => ({ ...m, [cat.id]: !aberto }))}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                      >
                        <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberto && 'rotate-90')} />
                        <span className="truncate text-[13.5px] font-semibold text-foreground">{cat.nome}</span>
                        <span className="shrink-0 text-[11.5px] text-muted-foreground">
                          {filhos.length} {filhos.length === 1 ? 'item' : 'itens'}
                        </span>
                        {cat.sistema && (
                          <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            método
                          </span>
                        )}
                      </button>
                    )}

                    {podeEditar && (
                      <div className="flex shrink-0 items-center">
                        <button
                          type="button" className={linhaAcao} disabled={ocupado} title="Renomear"
                          onClick={() => setEditando({ tipo: 'cat', id: cat.id, nome: cat.nome })}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {/*
                          DESCREVER — o texto do "i" ao lado do nome do grupo
                          na folha e na lista por categoria.

                          Renomear é inline (a linha vira um campo), mas uma
                          descrição de três linhas não cabe numa linha de
                          tabela: por isso esta abre em diálogo, com o nome
                          junto para quem entrou aqui querendo mexer nos dois.

                          Aceso quando já existe descrição: é a pista de que
                          aquele grupo tem explicação, e de que ela é editável.
                        */}
                        <button
                          type="button"
                          className={cn(linhaAcao, cat.descricao && 'text-primary')}
                          disabled={ocupado}
                          title={cat.descricao
                            ? `Editar o que entra em "${cat.nome}"`
                            : `Descrever o que entra em "${cat.nome}"`}
                          onClick={() => setDescrevendo(cat)}
                        >
                          <Info className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button" className={linhaAcao} disabled={ocupado}
                          title={cat.ativo ? 'Desativar (some do dropdown)' : 'Reativar'}
                          onClick={() => executar(() => atualizarCategoria(cat.id, { ativo: !cat.ativo }), cat.ativo ? 'Categoria desativada' : 'Categoria reativada')}
                        >
                          {cat.ativo ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          className={cn(linhaAcao, 'hover:bg-destructive/10 hover:text-destructive')}
                          disabled={ocupado || emUso > 0}
                          title={emUso > 0 ? `${emUso} custo(s) lançado(s) aqui. Desative em vez de excluir` : 'Excluir categoria'}
                          onClick={() => setExcluir({ tipo: 'cat', id: cat.id, nome: cat.nome })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {aberto && (
                    <div className="space-y-0.5 border-t border-border/70 px-2 py-2">
                      {filhos.map((item) => (
                        <div
                          key={item.id}
                          className={cn('flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-muted/60', !item.ativo && 'opacity-55')}
                        >
                          {editando?.tipo === 'item' && editando.id === item.id ? (
                            <input
                              autoFocus
                              value={editando.nome}
                              onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
                              onBlur={salvarRenomeacao}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); salvarRenomeacao(); }
                                if (e.key === 'Escape') setEditando(null);
                              }}
                              className={cn(inputCls, 'h-8 flex-1 py-1')}
                            />
                          ) : movendo === item.id ? (
                            /*
                              Mover é o mesmo gesto de renomear: a linha vira o
                              controle, no lugar de abrir mais um diálogo em
                              cima do diálogo. O nome fica à vista para não se
                              perder qual item está sendo movido.
                            */
                            <>
                              <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{item.nome}</span>
                              <Selecao
                                value={item.categoria_id}
                                onChange={(destino) => {
                                  setMovendo(null);
                                  if (destino === item.categoria_id) return;
                                  const nomeDestino = categorias.find((c) => c.id === destino)?.nome ?? '';
                                  executar(
                                    () => atualizarItem(item.id, { categoria_id: destino }),
                                    `"${item.nome}" foi para ${nomeDestino}`,
                                  );
                                }}
                                options={categorias.map((c) => ({ value: c.id, label: c.nome }))}
                                title={`Mover "${item.nome}" para outra categoria`}
                                className="w-[190px] shrink-0 px-2 py-1 text-[12.5px]"
                              />
                              <button
                                type="button" className={linhaAcao} title="Cancelar"
                                onClick={() => setMovendo(null)}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">{item.nome}</span>
                          )}
                          {item.sistema && (
                            <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
                              método
                            </span>
                          )}
                          {podeEditar && movendo !== item.id && (
                            <div className="flex shrink-0 items-center">
                              <button
                                type="button" className={linhaAcao} disabled={ocupado} title="Renomear"
                                onClick={() => setEditando({ tipo: 'item', id: item.id, nome: item.nome })}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {/* Trocar de categoria: o conserto de quem cadastrou
                                  o sub-custo no grupo errado. Só aparece quando há
                                  para onde mover. */}
                              {categorias.length > 1 && (
                                <button
                                  type="button" className={linhaAcao} disabled={ocupado}
                                  title="Mover para outra categoria"
                                  onClick={() => { setEditando(null); setMovendo(item.id); }}
                                >
                                  <FolderInput className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button" className={linhaAcao} disabled={ocupado}
                                title={item.ativo ? 'Desativar (some do dropdown)' : 'Reativar'}
                                onClick={() => executar(() => atualizarItem(item.id, { ativo: !item.ativo }), item.ativo ? 'Item desativado' : 'Item reativado')}
                              >
                                {item.ativo ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                className={cn(linhaAcao, 'hover:bg-destructive/10 hover:text-destructive')}
                                disabled={ocupado}
                                title="Excluir do catálogo"
                                onClick={() => setExcluir({ tipo: 'item', id: item.id, nome: item.nome })}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}

                      {podeEditar && (
                        <div className="flex gap-2 pt-1.5">
                          <input
                            value={novoItem[cat.id] ?? ''}
                            onChange={(e) => setNovoItem((m) => ({ ...m, [cat.id]: e.target.value }))}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarItem(cat.id); } }}
                            placeholder="Novo custo nesta categoria…"
                            maxLength={80}
                            className={cn(inputCls, 'h-8 flex-1 py-1')}
                          />
                          {/* Pedido da dona, 16/10/2026: o botão só libera com o
                              nome digitado, como o "Criar" da categoria. */}
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={ocupado || !(novoItem[cat.id] ?? '').trim()}
                            onClick={() => adicionarItem(cat.id)}
                          >
                            <Plus className="h-3.5 w-3.5" /> Adicionar
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {podeEditar && (
            <div className="flex gap-2 border-t border-border pt-3">
              <input
                value={novaCategoria}
                onChange={(e) => setNovaCategoria(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarCategoria(); } }}
                placeholder="Nova categoria de custo…"
                maxLength={60}
                className={cn(inputCls, 'flex-1')}
              />
              <Button variant="outline" disabled={ocupado || !novaCategoria.trim()} onClick={adicionarCategoria}>
                {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Criar
              </Button>
            </div>
          )}

          <DialogFooter>
            <Button onClick={() => onOpenChange(false)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title={excluir?.tipo === 'cat' ? 'Excluir categoria' : 'Excluir do catálogo'}
        description={
          excluir?.tipo === 'cat'
            ? `"${excluir?.nome}" e os subcustos dela saem do catálogo. Os custos já lançados não são apagados.`
            : `"${excluir?.nome}" deixa de aparecer nas sugestões. Os custos já lançados com esse nome continuam onde estão.`
        }
        confirmLabel="Excluir"
        destrutiva
        onConfirm={confirmarExclusao}
      />

      {/* `key` no id: o InputDialog guarda os campos em estado próprio e só os
          relê ao montar — sem isto, abrir a segunda categoria mostraria o texto
          da primeira. */}
      <InputDialog
        key={descrevendo?.id ?? ''}
        open={!!descrevendo}
        onOpenChange={(o) => { if (!o) setDescrevendo(null); }}
        title={`Editar "${descrevendo?.nome ?? ''}"`}
        defaultValue={descrevendo?.nome ?? ''}
        placeholder="Nome da categoria"
        descricao={{
          rotulo: 'O que entra nesta categoria (opcional)',
          placeholder: 'Combustível, manutenção e seguro dos veículos do buffet…',
          valor: descrevendo?.descricao ?? '',
        }}
        onConfirm={(nome, texto) => {
          const cat = descrevendo;
          if (!cat) return;
          executar(
            () => atualizarCategoria(cat.id, {
              nome: nome.trim(),
              // Apagado vira NULL, e não string vazia: é o NULL que faz o "i"
              // sumir da tela em vez de abrir um balão em branco.
              descricao: texto?.trim() || null,
            }),
            'Categoria atualizada',
          );
        }}
      />
    </>
  );
}
