import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { invalidarCategorias, useCategorias, useIconesDasCategorias } from '@/encomendas/dados/consultas-dos-produtos';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { mesmaCategoria } from '@/encomendas/dominio/categorias';
import { iconeDe, type IdDoIcone } from '@/encomendas/dominio/icones-das-categorias';
import type { Produto } from '@/encomendas/dominio/produtos';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { Janela } from '../producao/janela';
import { mensagemDaRegra } from '../producao/regras-da-producao';
import { BotaoDoIcone, EscolhaDoIcone } from './escolha-do-icone';

/** O que está aberto na janela: o campo da nova categoria, o de renomear uma, ou a pergunta de excluir uma. */
type Modo = { tipo: 'nova' } | { tipo: 'renomear'; nome: string } | { tipo: 'excluir'; nome: string } | { tipo: 'icone'; nome: string };

/**
 * A janela "Categorias da vitrine" de Produtos (pedido da dona de 04/11/2026): a lista na ordem das abas da vitrine, com
 * setas, renomear, excluir (escolhendo para onde vão os produtos, se houver) e a nova categoria. As recusas do
 * repositório aparecem junto da ação. Arrumação de 10/11/2026: "Nova categoria" no alto; em cada linha as setas à
 * esquerda, o nome, "Renomear" (o campo abre na própria linha) e "Excluir". Pedido da dona (10/11/2026): os dois viram
 * ícones (lápis e lixeira) que só aparecem com o mouse ou o foco na linha (no toque, sempre); sem a contagem.
 */
export function JanelaDasCategorias({ produtos, aoFechar }: { produtos: Produto[]; aoFechar(): void }) {
  const consultas = useQueryClient();
  const lista = useCategorias().data ?? [];
  // o ícone de cada categoria (11/11/2026): o botão antes do nome abre a escolha embaixo da linha
  const icones = useIconesDasCategorias().data;
  const [modo, setModo] = useState<Modo | null>(null);
  const [texto, setTexto] = useState('');
  const [destino, setDestino] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const executar = useMutation({
    mutationFn: ({ acao }: { acao: () => Promise<unknown>; fecha: boolean }) => acao(),
    onSuccess: async (_, { fecha }) => {
      await invalidarCategorias(consultas);
      // as setas não mexem no painel aberto (renomear / nova), nem no que foi digitado nele
      if (fecha) {
        setModo(null);
        setErro(null);
      }
    },
    onError: (e) => setErro(mensagemDaRegra(e, 'Não foi possível salvar.')),
  });
  const rodar = (acao: () => Promise<unknown>, fecha = true) => executar.mutate({ acao, fecha });

  const abrir = (m: Modo, valor = '') => {
    setModo(m);
    setTexto(valor);
    setDestino('');
    setErro(null);
  };
  const emUso = (nome: string) => produtos.filter((p) => mesmaCategoria(p.categoria, nome)).length;
  const fechar = () => {
    setModo(null);
    setErro(null);
  };

  return (
    <Janela titulo="Categorias da vitrine" aoFechar={aoFechar} classe="max-w-lg">
      <div className="min-w-0 space-y-4 p-4 sm:p-6">
        {/* a nova categoria no alto, como uma linha a mais da lista */}
        {modo?.tipo === 'nova' ? (
          <div className="rounded-xl border border-border bg-card px-4 py-3">
            <CampoDoNome texto={texto} aoMudar={setTexto} erro={erro} ocupado={executar.isPending} aoCancelar={fechar} aoSalvar={() => rodar(() => chamarRepositorio('categorias', 'criar', texto))} />
          </div>
        ) : (
          <Button variant="outline" className="w-full border-dashed border-primary/40 text-primary hover:bg-accent hover:text-accent-foreground" onClick={() => abrir({ tipo: 'nova' })}>
            <Plus aria-hidden /> Nova categoria
          </Button>
        )}
        <ul className="overflow-hidden rounded-xl border border-border bg-card">
          {lista.map((nome, i) => {
            const renomeando = modo?.tipo === 'renomear' && modo.nome === nome;
            return (
              <li key={nome} className={cn('border-t border-border/60 first:border-t-0', modo && 'nome' in modo && modo.nome === nome && 'bg-muted/40')}>
                <div className="group/linha flex flex-wrap items-center gap-x-2 gap-y-1 py-2 pl-2 pr-2 sm:flex-nowrap">
                  {/* as setas numa coluna à esquerda, sempre no mesmo lugar */}
                  <div className="flex shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Subir ${nome}`}
                      disabled={i === 0 || executar.isPending}
                      onClick={() => rodar(() => chamarRepositorio('categorias', 'mover', nome, 'acima'), false)}
                    >
                      <ChevronUp aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Descer ${nome}`}
                      disabled={i === lista.length - 1 || executar.isPending}
                      onClick={() => rodar(() => chamarRepositorio('categorias', 'mover', nome, 'abaixo'), false)}
                    >
                      <ChevronDown aria-hidden />
                    </Button>
                  </div>
                  {renomeando ? (
                    <div className="min-w-0 flex-1 basis-full py-1 sm:basis-0">
                      <CampoDoNome
                        naLinha
                        texto={texto}
                        aoMudar={setTexto}
                        erro={erro}
                        ocupado={executar.isPending}
                        aoCancelar={fechar}
                        aoSalvar={() => rodar(() => chamarRepositorio('categorias', 'renomear', nome, texto))}
                      />
                    </div>
                  ) : (
                    <>
                      <BotaoDoIcone
                        nome={nome}
                        icone={iconeDe(icones, nome)}
                        aberto={modo?.tipo === 'icone' && modo.nome === nome}
                        aoClicar={() => (modo?.tipo === 'icone' && modo.nome === nome ? fechar() : abrir({ tipo: 'icone', nome }))}
                      />
                      <span className="min-w-0 flex-1 truncate font-medium" title={nome}>
                        {nome}
                      </span>
                      {/* lápis e lixeira só com o mouse ou o foco na linha; no toque (sem mouse), sempre à vista */}
                      <div className="flex shrink-0 opacity-0 transition-opacity group-hover/linha:opacity-100 group-focus-within/linha:opacity-100 [@media(hover:none)]:opacity-100">
                        <Button variant="ghost" size="icon" title="Renomear" aria-label={`Renomear ${nome}`} onClick={() => abrir({ tipo: 'renomear', nome }, nome)}>
                          <Pencil aria-hidden />
                        </Button>
                        <Button variant="ghost" size="icon" title="Excluir" className="text-destructive hover:text-destructive" aria-label={`Excluir ${nome}`} onClick={() => abrir({ tipo: 'excluir', nome })}>
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
                {modo?.tipo === 'icone' && modo.nome === nome && (
                  <EscolhaDoIcone
                    nome={nome}
                    icone={iconeDe(icones, nome)}
                    ocupado={executar.isPending}
                    aoEscolher={(icone: IdDoIcone | null) => rodar(() => chamarRepositorio('categorias', 'definirIcone', nome, icone))}
                  />
                )}
                {modo?.tipo === 'excluir' && modo.nome === nome && (
                  <PerguntaDeExcluir
                    nome={nome}
                    quantos={emUso(nome)}
                    outras={lista.filter((c) => !mesmaCategoria(c, nome))}
                    destino={destino}
                    aoEscolher={setDestino}
                    erro={erro}
                    ocupado={executar.isPending}
                    aoCancelar={fechar}
                    aoExcluir={() => rodar(() => chamarRepositorio('categorias', 'excluir', nome, emUso(nome) > 0 ? destino : undefined))}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {erro && !modo && <Alerta>{erro}</Alerta>}
      </div>
    </Janela>
  );
}

/**
 * O campo "Nome da categoria" com Cancelar e Salvar ao lado (para a nova e para renomear). `naLinha` (renomear): o campo
 * fica na própria linha da categoria, com o rótulo só para o leitor de tela.
 */
function CampoDoNome({
  texto,
  aoMudar,
  erro,
  ocupado,
  aoCancelar,
  aoSalvar,
  naLinha = false,
}: {
  texto: string;
  aoMudar(t: string): void;
  erro: string | null;
  ocupado: boolean;
  aoCancelar(): void;
  aoSalvar(): void;
  naLinha?: boolean;
}) {
  const id = useId();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        aoSalvar();
      }}
    >
      <Label htmlFor={id} className={cn(naLinha && 'sr-only')}>
        Nome da categoria
      </Label>
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <Input id={id} value={texto} onChange={(e) => aoMudar(e.target.value)} autoFocus className={cn('min-w-0 flex-1 basis-full sm:basis-0', naLinha && 'h-9')} />
        <div className="ml-auto flex shrink-0 gap-2">
          <Button type="button" variant="ghost" size={naLinha ? 'sm' : 'default'} onClick={aoCancelar}>
            Cancelar
          </Button>
          <Button type="submit" size={naLinha ? 'sm' : 'default'} disabled={ocupado}>
            Salvar
          </Button>
        </div>
      </div>
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
    </form>
  );
}

/** Excluir: a confirmação simples, ou, se há produtos, a escolha da categoria para onde eles vão. */
function PerguntaDeExcluir({
  nome,
  quantos,
  outras,
  destino,
  aoEscolher,
  erro,
  ocupado,
  aoCancelar,
  aoExcluir,
}: {
  nome: string;
  quantos: number;
  outras: string[];
  destino: string;
  aoEscolher(d: string): void;
  erro: string | null;
  ocupado: boolean;
  aoCancelar(): void;
  aoExcluir(): void;
}) {
  return (
    <div className="space-y-2 border-t border-border/60 px-4 py-3">
      <p className="font-medium">{`Excluir a categoria ${nome}?`}</p>
      {quantos > 0 && (
        <>
          <p>{`${quantos} produtos estão nela. Para qual categoria eles vão?`}</p>
          <FiltroDropdown
            opcoes={outras.map((c) => ({ value: c, label: c }))}
            valores={destino ? [destino] : []}
            onChange={(v) => aoEscolher(v[0] ?? '')}
            // TEXTO NOVO: na origem era um <select> com a primeira opção em branco; o FiltroDropdown precisa de um rótulo
            rotuloTodos="Escolha a categoria"
            semOpcaoTodos
            manterEscolha
            // TEXTO NOVO: o nome do controle para quem usa leitor de tela
            title="Categoria de destino"
            className="w-full"
          />
        </>
      )}
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button disabled={ocupado} onClick={aoExcluir}>
          {quantos > 0 ? 'Mover e excluir' : 'Excluir'}
        </Button>
      </div>
    </div>
  );
}
