import { Calculator, ChefHat, ChevronRight, Coins, Pencil, Plus, Trash2, Users, UtensilsCrossed } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { comEscritaBrasileira, contaDoAdicional, GRUPOS_DE_ADICIONAIS, rotuloDoGrupo, temConta, type BibliotecaDeAdicionais, type ItemDoAdicional, type ServicoAdicional } from '@/cardapios/nucleo/adicionais';
import { formatarDinheiro, formatarNumero } from '@/cardapios/nucleo/numeros';
import { useAdicionais, useSalvarAdicionais } from '@/cardapios/lib/consultas';
import { plural } from '@/cardapios/lib/formato';
import { cn } from '@/lib/utils';
import { useEditor } from '../cardapio/editor';

/**
 * Passo Adicionais da proposta do cliente (pedido de 02/10/2026): os serviços do banco de adicionais (estações,
 * carrinhos, ilhas) que o buffet pode oferecer a este cliente além do cardápio. Marcar um adicional guarda a cópia
 * dele na proposta e soma o valor por convidado ao total (decisão da dona: "entram no total"). O valor sai da conta
 * da planilha do adicional, para os convidados desta proposta (05/10/2026). Os cartões são pequenos, organizados por
 * grupo; "Ver" abre a planilha do adicional (o que entra, a equipe, os outros valores e a conta). O banco se edita
 * aqui mesmo (novo, editar, excluir) e vale para todas as propostas; excluir do banco não mexe nas propostas que já
 * o usam. O total com os adicionais fica na Planilha.
 */
export function PassoAdicionais() {
  const { cardapio, resultado, executar } = useEditor();
  const banco = useAdicionais();
  const salvar = useSalvarAdicionais();
  const [vendo, setVendo] = useState<ServicoAdicional | null>(null);
  const [editando, setEditando] = useState<ServicoAdicional | 'novo' | null>(null);
  const [paraExcluir, setParaExcluir] = useState<ServicoAdicional | null>(null);
  const lista = banco.data?.adicionais ?? [];
  const escolhido = (id: string) => cardapio.adicionaisEscolhidos.find((adicional) => adicional.id === id);
  // Os escolhidos que saíram do banco (ou vieram de outra proposta): continuam valendo nesta proposta
  const foraDoBanco = cardapio.adicionaisEscolhidos.filter((adicional) => !lista.some((doBanco) => doBanco.id === adicional.id)).map(comEscritaBrasileira);
  const doBanco = (adicional: ServicoAdicional) => lista.some((outro) => outro.id === adicional.id);
  const convidados = cardapio.convidados ?? 0;
  const extra = resultado.adicionaisEscolhidos;
  const extraPorConvidado = extra.reduce((soma, adicional) => soma + adicional.porConvidado, 0);
  // Os grupos na ordem das planilhas, depois os outros grupos que a dona criar (na ordem em que aparecem), e os sem grupo
  const todos = [...lista, ...foraDoBanco];
  const grupos = [...new Set([...GRUPOS_DE_ADICIONAIS, ...todos.map((adicional) => adicional.grupo)])].filter((grupo) => todos.some((adicional) => adicional.grupo === grupo));
  const marcados = (grupo: string) => todos.filter((adicional) => adicional.grupo === grupo && escolhido(adicional.id)).length;

  const gravar = (mudar: (atual: BibliotecaDeAdicionais) => BibliotecaDeAdicionais) => salvar.mutate(mudar);
  const guardar = (adicional: ServicoAdicional) => {
    gravar((atual) => ({
      adicionais: atual.adicionais.some((outro) => outro.id === adicional.id)
        ? atual.adicionais.map((outro) => (outro.id === adicional.id ? adicional : outro))
        : [...atual.adicionais, adicional],
    }));
    // Se este cliente já tem o adicional, a cópia dele acompanha a edição
    if (escolhido(adicional.id)) executar({ tipo: 'escolherAdicional', adicional, usar: true });
    setEditando(null);
    setVendo(null);
  };
  const excluir = (adicional: ServicoAdicional) => {
    gravar((atual) => ({ adicionais: atual.adicionais.filter((outro) => outro.id !== adicional.id) }));
    setParaExcluir(null);
    setVendo(null);
  };
  const marcar = (adicional: ServicoAdicional, usar: boolean) => executar({ tipo: 'escolherAdicional', adicional, usar });

  return (
    <section className="pb-4">
      <Cabecalho
        titulo="Adicionais"
        texto="Selecione os serviços que deseja oferecer ao cliente."
        acao={
          <Button variant="outline" onClick={() => setEditando('novo')}>
            <Plus /> Novo adicional
          </Button>
        }
      />
      {/* MUDANÇA NO REGRA+: a contagem é dado vivo, fica visível (a explicação vai para a InfoDica) */}
      <p className="numeros mb-4 text-sm text-foreground">
        {plural(extra.length, 'adicional selecionado', 'adicionais selecionados')} · <b>{formatarDinheiro(extraPorConvidado)}</b> por convidado
      </p>
      {banco.error && <Alerta className="mb-4">Não deu para abrir o banco de adicionais: {banco.error.message}</Alerta>}
      {salvar.error && <Alerta className="mb-4">Não deu para guardar o banco de adicionais: {salvar.error.message}</Alerta>}
      {banco.data && lista.length === 0 && foraDoBanco.length === 0 && (
        <Alerta tipo="info" className="mb-4">
          O banco de adicionais está vazio. Crie um em &quot;Novo adicional&quot;.
        </Alerta>
      )}
      {grupos.map((grupo) => (
        // Cada categoria num bloco compacto: o nome em destaque e a quantidade discreta (brief da dona de 05/10/2026)
        <section key={grupo || 'sem-grupo'} aria-label={rotuloDoGrupo(grupo) || 'Sem grupo'} className="mb-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-2 border-primary/30 px-1 pb-2">
            <h2 className="font-titulo text-[15px] font-semibold uppercase tracking-wide text-foreground">{rotuloDoGrupo(grupo) || 'Sem grupo'}</h2>
            <p className="text-[13px] text-fraca">
              {plural(todos.filter((adicional) => adicional.grupo === grupo).length, 'opção disponível', 'opções disponíveis')}
              {marcados(grupo) > 0 && <span className="ml-3 font-medium text-primary-forte">{plural(marcados(grupo), 'selecionado', 'selecionados')}</span>}
            </p>
          </div>
          <ul aria-label={`Adicionais: ${rotuloDoGrupo(grupo) || 'sem grupo'}`} className="divide-y divide-border/60">
            {todos
              .filter((adicional) => adicional.grupo === grupo)
              .map((adicional) => {
                const marcado = escolhido(adicional.id) !== undefined;
                return (
                  // Uma linha: a caixa, o nome e, só com o mouse em cima, a seta que abre a composição; o duplo clique na
                  // linha também abre (pedido da dona de 06/10/2026). O duplo clique na caixa não conta (ela marca e desmarca).
                  <li
                    key={adicional.id}
                    className={cn(
                      'group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-2 py-2.5 transition-colors sm:gap-x-6',
                      marcado ? 'border-l-2 border-primary bg-accent/40 pl-3' : 'border-l-2 border-transparent hover:bg-muted/40',
                    )}
                    onDoubleClick={(evento) => {
                      if ((evento.target as HTMLElement).closest('[role="checkbox"]')) return;
                      setVendo(adicional);
                    }}
                  >
                    <Checkbox checked={marcado} onCheckedChange={(valor) => marcar(adicional, valor === true)} aria-label={adicional.nome} />
                    <span className="min-w-0">
                      <span className={cn('block text-[15px] leading-tight', marcado ? 'font-semibold text-primary-forte' : 'font-medium')}>{adicional.nome}</span>
                      {!doBanco(adicional) && <span className="block text-xs text-fraca">Fora do banco: vale só nesta proposta</span>}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="col-start-3 row-start-1 h-8 w-8 text-fraca opacity-0 transition-opacity hover:bg-accent/60 hover:text-primary-forte focus-visible:opacity-100 group-hover:opacity-100 sm:row-auto"
                      aria-label={`Ver ${adicional.nome}`}
                      title="Ver composição"
                      onClick={() => setVendo(adicional)}
                    >
                      <ChevronRight aria-hidden />
                    </Button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}

      {/* O resumo financeiro, fixo embaixo enquanto a lista rola (brief da dona de 05/10/2026): muda na hora ao marcar */}
      <div aria-label="Total do evento" className="sticky bottom-3 z-10 mt-4 rounded-lg border border-border bg-card/95 px-5 py-3 shadow-botao backdrop-blur">
        {/* Os valores centralizados (pedido da dona de 06/10/2026); sem "Continuar": o do rodapé dos passos basta. No celular, os três lado a lado em letra menor */}
        <div className="grid grid-cols-3 items-center gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-8 sm:gap-y-3">
          <div className="numeros">
            <p className="text-xs text-fraca">Cardápio</p>
            <p className="text-sm font-medium sm:text-base">
              {convidados > 0 ? formatarDinheiro(resultado.resumo.porConvidado) : '—'} <span className="hidden text-xs text-fraca sm:inline">/ convidado</span>
            </p>
          </div>
          <div className="numeros">
            <p className="text-xs text-fraca">Adicionais</p>
            <p className="text-sm font-medium sm:text-base">
              {formatarDinheiro(extraPorConvidado)} <span className="hidden text-xs text-fraca sm:inline">/ convidado</span>
            </p>
          </div>
          <div className="numeros">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary-forte">Total</p>
            <p className="font-titulo text-lg font-semibold sm:text-xl">
              {convidados > 0 ? formatarDinheiro(resultado.comAdicionais.porConvidado) : '—'} <span className="hidden font-sans text-xs font-normal text-fraca sm:inline">/ convidado</span>
            </p>
          </div>
          {convidados > 0 && (
            <p className="numeros col-span-3 text-center text-sm text-muted-foreground sm:col-span-1">
              {plural(convidados, 'convidado', 'convidados')} · <b className="text-foreground">{formatarDinheiro(resultado.comAdicionais.total)}</b>
            </p>
          )}
        </div>
      </div>

      {vendo && (
        <DetalhesDoAdicional
          adicional={vendo}
          marcado={escolhido(vendo.id) !== undefined}
          convidados={convidados}
          doBanco={doBanco(vendo)}
          aoMarcar={(usar) => marcar(vendo, usar)}
          aoEditar={() => setEditando(vendo)}
          aoExcluir={() => setParaExcluir(vendo)}
          aoFechar={() => setVendo(null)}
        />
      )}

      {editando !== null && <EditorDeAdicional adicional={editando === 'novo' ? null : editando} grupos={grupos} aoGuardar={guardar} aoFechar={() => setEditando(null)} />}

      <Dialog open={paraExcluir !== null} onOpenChange={(aberto) => !aberto && setParaExcluir(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {paraExcluir?.nome}?</DialogTitle>
            <DialogDescription>Ele sai do banco e da lista de todas as propostas novas. As propostas que já o oferecem continuam como estão.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setParaExcluir(null)}>
              Cancelar
            </Button>
            <Button onClick={() => paraExcluir && excluir(paraExcluir)}>Excluir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** "Categoria: itens" → a categoria em destaque e os itens; sem os dois-pontos, só o texto. */
function partesDoInclui(linha: string): { titulo: string | null; texto: string } {
  const corte = linha.indexOf(':');
  return corte > 0 && corte <= 40 ? { titulo: linha.slice(0, corte).trim(), texto: linha.slice(corte + 1).trim() } : { titulo: null, texto: linha };
}

const celula = 'py-1 pr-3 align-middle';
const numero = `${celula} numeros text-right`;

/**
 * As cores do modelo da dona (05/10/2026): fundo creme sólido, blocos brancos, títulos verde-escuro, dourado nos
 * destaques. A janela não rola inteira: o conteúdo rola e o X e o rodapé ficam no lugar (o X ganha um fundo branco
 * para não sumir sobre o conteúdo).
 */
const ESTILO_DA_JANELA = {
  janela:
    'flex max-h-[92vh] flex-col gap-0 overflow-hidden border-[#e8e2d6] bg-[#f6f3ec] p-0 [&>button:last-child]:right-4 [&>button:last-child]:top-4 [&>button:last-child]:rounded-full [&>button:last-child]:border [&>button:last-child]:border-[#e8e2d6] [&>button:last-child]:bg-white [&>button:last-child]:p-1.5 [&>button:last-child]:text-[#1f3b2e] [&>button:last-child]:shadow-sm',
  conteudo: 'flex flex-col gap-4 overflow-y-auto p-4 sm:p-5',
  rodape: 'gap-2 border-t border-[#e8e2d6] px-4 py-3 sm:px-5',
  bloco: 'rounded-xl border border-[#e8e2d6] bg-white p-4 sm:p-5',
  tituloDoBloco: 'mb-3 flex items-center gap-2.5 font-titulo text-lg font-semibold text-[#1f3b2e]',
  icone: 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#fbf3e3] text-[#c48a1e] [&_svg]:h-[18px] [&_svg]:w-[18px]',
  cabecalho: 'sobretitulo border-b border-[#ebe5d9] text-left',
  /** A linha da categoria da planilha: pequena, dourada, sem fundo (fina e elegante, pedido de 05/10/2026). */
  categoria: 'pb-1 pt-3 pr-3 text-[11px] font-semibold uppercase tracking-wide text-[#b8791c]',
  linhaDeItem: 'border-b border-[#f0ebe1] last:border-b-0',
};

/**
 * A janela de um adicional, no desenho da dona (05/10/2026): o cabeçalho com o nome e a descrição; o valor por
 * convidado com o total para os convidados da proposta e o botão de oferecer; à esquerda, os itens do cardápio e a
 * equipe; à direita, os outros valores; embaixo, o resumo (custo total, margem, comissão, imposto, total e por
 * convidado). No adicional de valor fechado, a tabela do que inclui. Dali se edita ou exclui.
 */
function DetalhesDoAdicional(props: {
  adicional: ServicoAdicional;
  marcado: boolean;
  convidados: number;
  doBanco: boolean;
  aoMarcar: (usar: boolean) => void;
  aoEditar: () => void;
  aoExcluir: () => void;
  aoFechar: () => void;
}) {
  const { adicional, marcado, convidados, doBanco } = props;
  const conta = contaDoAdicional(adicional, convidados);
  const comConta = temConta(adicional);
  const fator = conta.convidados / adicional.pax;
  const categorias = [...new Set(adicional.itens.map((item) => item.categoria))];
  const { bloco, tituloDoBloco, icone, cabecalho } = ESTILO_DA_JANELA;
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && props.aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn(ESTILO_DA_JANELA.janela, 'sm:max-w-5xl')}>
        <div className={ESTILO_DA_JANELA.conteudo} role="group" aria-label={`Detalhes de ${adicional.nome}`}>
          {/* O cabeçalho: nome, descrição e o valor com o botão de oferecer */}
          <div className={bloco}>
            <DialogHeader className="flex-row items-start gap-3 space-y-0 pr-8 text-left">
              <span className={cn(icone, 'h-10 w-10 [&_svg]:h-5 [&_svg]:w-5')}>
                <ChefHat aria-hidden />
              </span>
              <div className="min-w-0">
                <DialogTitle className="font-titulo text-2xl font-semibold leading-tight text-[#1f3b2e]">{adicional.nome}</DialogTitle>
                {adicional.descricao !== '' && <DialogDescription className="mt-1">{adicional.descricao}</DialogDescription>}
                {!doBanco && <p className="mt-1 text-xs text-fraca">Este adicional saiu do banco: vale só nesta proposta.</p>}
              </div>
            </DialogHeader>
            <div className={cn('mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3', marcado ? 'border-[#e9c98a] bg-[#fbf3e3]' : 'border-[#ebe5d9] bg-[#f6f3ec]')}>
              <p className="numeros flex items-center gap-3">
                <Users className="h-5 w-5 shrink-0 text-primary-forte" aria-hidden />
                <span>
                  <b className="font-titulo text-2xl text-[#1f3b2e]">{formatarDinheiro(conta.porConvidado)}</b> <span className="text-sm text-muted-foreground">por convidado</span>
                  <span className="block text-sm text-muted-foreground">
                    {formatarDinheiro(conta.total)} para {plural(conta.convidados, 'convidado', 'convidados')}
                    {convidados === 0 && ' (os da planilha)'}
                  </span>
                </span>
              </p>
              <label className={cn('flex cursor-pointer items-center gap-3 rounded-lg border bg-white px-4 py-2.5 font-medium text-[#b8791c]', marcado ? 'border-[#c48a1e]' : 'border-[#e9c98a]')}>
                <Checkbox checked={marcado} onCheckedChange={(valor) => props.aoMarcar(valor === true)} aria-label={`Oferecer ${adicional.nome}`} />
                Oferecer a este cliente
              </label>
            </div>
          </div>

          {comConta ? (
            <>
              {/* Tudo em toda a largura, um bloco embaixo do outro (pedido da dona de 05/10/2026: os outros valores na horizontal) */}
              <div className="flex flex-col gap-4">
                <div className="contents">
                  {adicional.itens.length > 0 && (
                    <section className={bloco}>
                      <h3 className={tituloDoBloco}>
                        <span className={icone}>
                          <UtensilsCrossed aria-hidden />
                        </span>
                        Itens do cardápio
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[520px] border-collapse text-[13px]" aria-label="Itens do adicional">
                          <thead>
                            <tr className={cabecalho}>
                              <th className="py-2 pr-3 font-medium">Item</th>
                              <th className="py-2 pr-3 text-right font-medium">Por pessoa</th>
                              <th className="py-2 pr-3 text-right font-medium">Peso unit.</th>
                              <th className="py-2 pr-3 text-right font-medium">Preço unit.</th>
                              <th className="py-2 pr-3 text-right font-medium">Custo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {categorias.map((categoria) => (
                              <CategoriaDaPlanilha key={categoria || '(sem)'} categoria={categoria} itens={adicional.itens.filter((item) => item.categoria === categoria)} fator={fator} />
                            ))}
                            <tr className="border-t border-border/70 font-semibold">
                              <td className={celula} colSpan={4}>
                                Alimentos
                              </td>
                              <td className={numero}>{formatarDinheiro(conta.alimentos)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                </div>
                {adicional.outros.length > 0 && (
                  <section className={bloco}>
                    <h3 className={tituloDoBloco}>
                      <span className={icone}>
                        <Coins aria-hidden />
                      </span>
                      Outros valores
                    </h3>
                    <table className="w-full border-collapse text-[13px]" aria-label="Outros valores do adicional">
                      <thead>
                        <tr className={cabecalho}>
                          <th className="py-2 pr-3 font-medium">Serviço / item</th>
                          <th className="py-2 pr-3 text-right font-medium">Unitário</th>
                          <th className="py-2 pr-3 text-right font-medium">Como</th>
                          <th className="py-2 pr-3 text-right font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adicional.outros.map((linha, i) => (
                          <tr key={i} className="border-b border-border/60">
                            <td className={celula}>{linha.nome}</td>
                            <td className={numero}>{formatarDinheiro(linha.unitario)}</td>
                            <td className={`${celula} text-right text-fraca`}>{linha.porConvidado ? `por convidado × ${conta.convidados}` : 'por evento'}</td>
                            <td className={numero}>{formatarDinheiro(linha.quantidade * linha.unitario * (linha.porConvidado ? conta.convidados : 1))}</td>
                          </tr>
                        ))}
                        <tr className="font-semibold">
                          <td className={celula} colSpan={3}>
                            Outros valores
                          </td>
                          <td className={numero}>{formatarDinheiro(conta.outros)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </section>
                )}
              </div>
              {adicional.equipe.length > 0 && (
                <section className={bloco}>
                  <h3 className={tituloDoBloco}>
                    <span className={icone}>
                      <Users aria-hidden />
                    </span>
                    Equipe
                  </h3>
                  <table className="w-full border-collapse text-[13px]" aria-label="Equipe do adicional">
                    <thead>
                      <tr className={cabecalho}>
                        <th className="py-2 pr-3 font-medium">Equipe</th>
                        <th className="py-2 pr-3 text-right font-medium">Qtde</th>
                        <th className="py-2 pr-3 text-right font-medium">Diária</th>
                        <th className="py-2 pr-3 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adicional.equipe.map((linha, i) => (
                        <tr key={i} className="border-b border-border/60">
                          <td className={celula}>{linha.nome}</td>
                          <td className={numero}>{formatarNumero(linha.quantidade, 0)}</td>
                          <td className={numero}>{formatarDinheiro(linha.valorDiaria)}</td>
                          <td className={numero}>{formatarDinheiro(linha.quantidade * linha.diarias * linha.valorDiaria)}</td>
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td className={celula} colSpan={3}>
                          Equipe
                        </td>
                        <td className={numero}>{formatarDinheiro(conta.equipe)}</td>
                      </tr>
                    </tbody>
                  </table>
                </section>
              )}

              {/* O resumo, como o quadro "Total de custos" da planilha */}
              <section className={bloco} aria-label="Conta do adicional">
                <h3 className={tituloDoBloco}>
                  <span className={icone}>
                    <Calculator aria-hidden />
                  </span>
                  Resumo do cardápio
                </h3>
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-stretch">
                  <ValorDoResumo rotulo="Custo total" valor={conta.subtotal} />
                  <ValorDoResumo rotulo={`Margem ${formatarNumero(adicional.margemPct, 1)}%`} valor={conta.comMargem} />
                  {adicional.comissaoPct > 0 || adicional.impostoPct > 0 ? (
                    <ValorDoResumo
                      rotulo={[adicional.comissaoPct > 0 ? `Comissão ${formatarNumero(adicional.comissaoPct, 1)}%` : '', adicional.impostoPct > 0 ? `Imposto ${formatarNumero(adicional.impostoPct, 1)}%` : '']
                        .filter(Boolean)
                        .join(' · ')}
                      valor={conta.total}
                    />
                  ) : (
                    <span />
                  )}
                  <div className="numeros rounded-lg bg-[#fbf0dc] px-5 py-3 text-[#b8791c] sm:min-w-[240px]">
                    <p className="text-sm">Total</p>
                    <p className="font-titulo text-2xl font-semibold">{formatarDinheiro(conta.total)}</p>
                  </div>
                </div>
                <p className="numeros mt-3 flex items-center gap-2 text-sm">
                  <Users className="h-4 w-4 text-primary-forte" aria-hidden /> Por convidado <b className="text-primary-forte">{formatarDinheiro(conta.porConvidado)}</b>
                </p>
              </section>
            </>
          ) : adicional.inclui.length > 0 ? (
            <>
              {/* O adicional de valor fechado, no mesmo desenho dos da planilha (pedido da dona de 05/10/2026): o que inclui, por categoria */}
              <section className={bloco}>
                <h3 className={tituloDoBloco}>
                  <span className={icone}>
                    <UtensilsCrossed aria-hidden />
                  </span>
                  Itens do cardápio
                </h3>
                <table className="w-full border-collapse text-[13px]" aria-label="Itens do adicional">
                  <thead>
                    <tr className={cabecalho}>
                      <th className="py-2 pr-3 font-medium">Item</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adicional.inclui.map(partesDoInclui).map((parte, i) => (
                      <Fragment key={i}>
                        {parte.titulo !== null && (
                          <tr>
                            <td className={ESTILO_DA_JANELA.categoria}>{parte.titulo}</td>
                          </tr>
                        )}
                        <tr className={ESTILO_DA_JANELA.linhaDeItem}>
                          <td className={`${celula} leading-relaxed`}>{parte.texto}</td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </section>
              <section className={bloco} aria-label="Conta do adicional">
                <h3 className={tituloDoBloco}>
                  <span className={icone}>
                    <Calculator aria-hidden />
                  </span>
                  Resumo do cardápio
                </h3>
                <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-stretch">
                  <ValorDoResumo rotulo="Valor fechado por convidado" valor={conta.porConvidado} />
                  <div className="numeros rounded-lg bg-[#fbf0dc] px-5 py-3 text-[#b8791c] sm:min-w-[240px]">
                    <p className="text-sm">Total</p>
                    <p className="font-titulo text-2xl font-semibold">{formatarDinheiro(conta.total)}</p>
                  </div>
                </div>
                <p className="numeros mt-3 flex items-center gap-2 text-sm">
                  <Users className="h-4 w-4 text-primary-forte" aria-hidden /> Por convidado <b className="text-primary-forte">{formatarDinheiro(conta.porConvidado)}</b>
                </p>
              </section>
            </>
          ) : (
            <p className="text-sm text-fraca">Sem a lista do que inclui. Edite o adicional para escrever uma.</p>
          )}
        </div>
        <DialogFooter className={cn(ESTILO_DA_JANELA.rodape, 'sm:justify-between')}>
          {doBanco ? (
            <span className="flex gap-1">
              <Button variant="ghost" aria-label={`Editar ${adicional.nome}`} onClick={props.aoEditar}>
                <Pencil /> Editar
              </Button>
              <Button variant="ghost" className="text-fraca" aria-label={`Excluir ${adicional.nome}`} onClick={props.aoExcluir}>
                <Trash2 /> Excluir
              </Button>
            </span>
          ) : (
            <span />
          )}
          <Button variant="outline" onClick={props.aoFechar}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Um valor do resumo da planilha: o rótulo em cima e o número embaixo. */
function ValorDoResumo({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="numeros border-l border-border/70 pl-4 first:border-l-0 first:pl-0">
      <p className="text-sm text-muted-foreground">{rotulo}</p>
      <p className="text-lg font-medium">{formatarDinheiro(valor)}</p>
    </div>
  );
}

/** Uma categoria da planilha do adicional: a linha com o nome e o subtotal, e as linhas dos itens dela. */
function CategoriaDaPlanilha({ categoria, itens, fator }: { categoria: string; itens: ServicoAdicional['itens']; fator: number }) {
  const unidade = (und: string) => (und.toLowerCase() === 'g' ? 'g' : und.toLowerCase() === 'ml' ? 'ml' : und.toLowerCase() === 'und' ? 'und' : '');
  const subtotal = itens.reduce((soma, item) => soma + item.custo * fator, 0);
  return (
    <>
      {categoria !== '' && (
        <tr>
          <td className={ESTILO_DA_JANELA.categoria} colSpan={4}>
            {categoria}
          </td>
          <td className={`numeros ${ESTILO_DA_JANELA.categoria} text-right`}>{formatarDinheiro(subtotal)}</td>
        </tr>
      )}
      {itens.map((item, i) => (
        <tr key={i} className={ESTILO_DA_JANELA.linhaDeItem}>
          <td className={celula}>{item.nome}</td>
          <td className={numero}>{formatarNumero(item.porPax, 2)}</td>
          <td className={numero}>
            {formatarNumero(item.pesoUnitario, 0)} {unidade(item.und)}
          </td>
          <td className={numero}>{formatarDinheiro(item.precoUnitario)}</td>
          <td className={numero}>{formatarDinheiro(item.custo * fator)}</td>
        </tr>
      ))}
    </>
  );
}

/** "12,5" ou "12.5" → 12.5; vazio ou inválido → null. */
function lerValor(texto: string): number | null {
  const limpo = texto.trim().replace(/\./g, '').replace(',', '.');
  if (limpo === '') return null;
  const numero = Number(limpo);
  return Number.isFinite(numero) && numero >= 0 ? numero : null;
}

/** Percentual digitado ("50" ou "2,5") → número; vazio → 0; inválido → null. */
function lerPercentual(texto: string): number | null {
  if (texto.trim() === '') return 0;
  return lerValor(texto);
}

/** Uma linha editável dos itens da planilha (os números como texto enquanto se digita). */
interface LinhaDeItem {
  categoria: string;
  nome: string;
  und: string;
  porPax: string;
  pesoUnitario: string;
  precoUnitario: string;
  /** O custo da planilha para esta linha (null = linha nova) e o produto por pessoa × peso × preço de quando ela veio. */
  custoBase: number | null;
  fatorBase: number;
}
interface LinhaDeEquipe {
  nome: string;
  quantidade: string;
  diarias: string;
  valorDiaria: string;
}
interface LinhaDeOutro {
  nome: string;
  quantidade: string;
  unitario: string;
  porConvidado: boolean;
  grupoResumo: ServicoAdicional['outros'][number]['grupoResumo'];
}
const UNIDADES = ['G', 'ML', 'UN'] as const;
const CAIXA = 'h-8 px-2 text-[13px]';
const NUMERO = 'w-24 text-right';
const numeroEmTexto = (numero: number): string => String(numero).replace('.', ',');
const linhaDeItemPreenchida = (linha: LinhaDeItem): boolean => linha.nome.trim() !== '' || linha.porPax.trim() !== '' || linha.pesoUnitario.trim() !== '' || linha.precoUnitario.trim() !== '';

/**
 * O custo calculado de uma linha de item (não se edita). Numa linha da planilha, o custo acompanha a mudança na
 * proporção de por pessoa × peso × preço (a embalagem e o fator de correção da planilha ficam os mesmos). Numa linha
 * nova, o peso é em g ou ml e o preço por kg ou litro (embalagem de 1.000); em unidades, o preço é por unidade.
 */
function custoDaLinha(linha: LinhaDeItem, pax: number): number | null {
  const porPax = lerValor(linha.porPax);
  const peso = lerValor(linha.pesoUnitario);
  const preco = lerValor(linha.precoUnitario);
  if (porPax === null || peso === null || preco === null) return null;
  const fator = porPax * peso * preco;
  // Sem mudança na linha, o custo é exatamente o da planilha (sem resto de ponto flutuante)
  if (linha.custoBase !== null && linha.fatorBase > 0) return fator === linha.fatorBase ? linha.custoBase : (linha.custoBase * fator) / linha.fatorBase;
  return linha.und.toUpperCase() === 'UN' ? porPax * pax * preco : ((porPax * pax * peso) / 1000) * preco;
}

/** A linha editável como item do adicional; null quando algum número não serve (com `tolerante`, vale 0). */
function itemDaLinha(linha: LinhaDeItem, pax: number, tolerante: boolean): ItemDoAdicional | null {
  const custo = custoDaLinha(linha, pax);
  if (custo === null && !tolerante) return null;
  return {
    categoria: linha.categoria.trim(),
    nome: linha.nome.trim() || '(sem nome)',
    und: linha.und.toUpperCase(),
    porPax: lerValor(linha.porPax) ?? 0,
    pesoUnitario: lerValor(linha.pesoUnitario) ?? 0,
    precoUnitario: lerValor(linha.precoUnitario) ?? 0,
    custo: custo ?? 0,
  };
}

/** Um chip de escolha (o grupo do adicional). */
const CHIP = 'rounded-full border px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const CHIP_ATIVO = 'border-[#c48a1e] bg-[#fbf3e3] font-semibold text-[#8a5a10]';
const CHIP_INATIVO = 'border-[#e8e2d6] bg-white text-foreground hover:border-[#c9b89a]';

/**
 * Janela para criar ou editar um adicional do banco (redesenho de 05/10/2026, a pedido da dona: "elegante e
 * intuitiva", no desenho da janela de composição): o nome; o grupo escolhido entre os existentes, em chips, ou um
 * novo; a descrição. No adicional com a conta da planilha, os percentuais (os itens, a equipe e os outros valores
 * vêm da planilha); no de valor fechado, o valor por convidado e o que inclui, por categoria (cada categoria vira
 * uma linha "Categoria: o que entra" do adicional). O adicional novo é de valor fechado.
 */
function EditorDeAdicional({
  adicional,
  grupos,
  aoGuardar,
  aoFechar,
}: {
  adicional: ServicoAdicional | null;
  /** Os grupos que já existem no banco (além dos das planilhas). */
  grupos: readonly string[];
  aoGuardar: (adicional: ServicoAdicional) => void;
  aoFechar: () => void;
}) {
  const comConta = adicional !== null && temConta(adicional);
  const opcoesDeGrupo = [...new Set([...GRUPOS_DE_ADICIONAIS, ...grupos, adicional?.grupo ?? ''])].filter((grupo) => grupo !== '');
  const [nome, setNome] = useState(adicional?.nome ?? '');
  const [grupo, setGrupo] = useState(adicional?.grupo ?? GRUPOS_DE_ADICIONAIS[0]);
  // "Outro grupo": o nome é digitado (um adicional já sem grupo começa aqui)
  const [outroGrupo, setOutroGrupo] = useState(adicional !== null && adicional.grupo === '');
  const [descricao, setDescricao] = useState(adicional?.descricao ?? '');
  const [categorias, setCategorias] = useState<{ categoria: string; texto: string }[]>(() => {
    const lidas = (adicional?.inclui ?? []).map(partesDoInclui).map((parte) => ({ categoria: parte.titulo ?? '', texto: parte.texto }));
    return lidas.length > 0 ? lidas : [{ categoria: '', texto: '' }];
  });
  const [valor, setValor] = useState(adicional?.porConvidado !== undefined ? adicional.porConvidado.toFixed(2).replace('.', ',') : '');
  const [margem, setMargem] = useState(adicional ? String(adicional.margemPct).replace('.', ',') : '');
  const [comissao, setComissao] = useState(adicional ? String(adicional.comissaoPct).replace('.', ',') : '');
  const [imposto, setImposto] = useState(adicional ? String(adicional.impostoPct).replace('.', ',') : '');
  // As linhas da planilha, editáveis (pedido da dona de 26/10/2026): os números ficam como texto enquanto se digita
  const [itens, setItens] = useState<LinhaDeItem[]>(() =>
    (adicional?.itens ?? []).map((item) => ({
      categoria: item.categoria,
      nome: item.nome,
      und: item.und,
      porPax: numeroEmTexto(item.porPax),
      pesoUnitario: numeroEmTexto(item.pesoUnitario),
      precoUnitario: numeroEmTexto(item.precoUnitario),
      custoBase: item.custo,
      fatorBase: item.porPax * item.pesoUnitario * item.precoUnitario,
    })),
  );
  const [equipe, setEquipe] = useState<LinhaDeEquipe[]>(() =>
    (adicional?.equipe ?? []).map((pessoa) => ({ nome: pessoa.nome, quantidade: numeroEmTexto(pessoa.quantidade), diarias: numeroEmTexto(pessoa.diarias), valorDiaria: numeroEmTexto(pessoa.valorDiaria) })),
  );
  const [outros, setOutros] = useState<LinhaDeOutro[]>(() =>
    (adicional?.outros ?? []).map((outro) => ({ nome: outro.nome, quantidade: numeroEmTexto(outro.quantidade), unitario: numeroEmTexto(outro.unitario), porConvidado: outro.porConvidado, grupoResumo: outro.grupoResumo })),
  );
  const pax = adicional?.pax ?? 100;
  const mudarItem = (i: number, mudanca: Partial<LinhaDeItem>) => setItens((atuais) => atuais.map((linha, n) => (n === i ? { ...linha, ...mudanca } : linha)));
  const mudarPessoa = (i: number, mudanca: Partial<LinhaDeEquipe>) => setEquipe((atuais) => atuais.map((linha, n) => (n === i ? { ...linha, ...mudanca } : linha)));
  const mudarOutro = (i: number, mudanca: Partial<LinhaDeOutro>) => setOutros((atuais) => atuais.map((linha, n) => (n === i ? { ...linha, ...mudanca } : linha)));
  // O rascunho da conta, com o que está digitado (o que não é número vale 0): o resumo calculado acompanha a digitação
  const rascunho: ServicoAdicional | null = comConta
    ? {
        ...(adicional as ServicoAdicional),
        itens: itens.filter(linhaDeItemPreenchida).map((linha) => itemDaLinha(linha, pax, true) as ItemDoAdicional),
        equipe: equipe.filter((linha) => linha.nome.trim() !== '').map((linha) => ({ nome: linha.nome.trim(), quantidade: lerValor(linha.quantidade) ?? 0, diarias: lerValor(linha.diarias) ?? 0, valorDiaria: lerValor(linha.valorDiaria) ?? 0 })),
        outros: outros.filter((linha) => linha.nome.trim() !== '').map((linha) => ({ nome: linha.nome.trim(), quantidade: lerValor(linha.quantidade) ?? 0, unitario: lerValor(linha.unitario) ?? 0, porConvidado: linha.porConvidado, grupoResumo: linha.grupoResumo })),
        margemPct: Math.min(lerPercentual(margem) ?? 0, 99.99),
        comissaoPct: Math.min(lerPercentual(comissao) ?? 0, 99.99),
        impostoPct: Math.min(lerPercentual(imposto) ?? 0, 99.99),
      }
    : null;
  const conta = rascunho ? contaDoAdicional(rascunho, pax) : null;
  const [falta, setFalta] = useState<string | null>(null);
  const mudarCategoria = (i: number, mudanca: Partial<{ categoria: string; texto: string }>) =>
    setCategorias((atuais) => atuais.map((linha, n) => (n === i ? { ...linha, ...mudanca } : linha)));
  const guardar = () => {
    if (nome.trim() === '') return setFalta('Dê um nome ao adicional.');
    const base: ServicoAdicional = adicional
      ? structuredClone(adicional)
      : { id: `adicional-${crypto.randomUUID()}`, nome: '', grupo: '', descricao: '', inclui: [], pax: 100, itens: [], equipe: [], outros: [], margemPct: 0, comissaoPct: 0, impostoPct: 0 };
    base.nome = nome.trim();
    base.grupo = grupo.trim();
    base.descricao = descricao.trim();
    if (comConta) {
      const margemPct = lerPercentual(margem);
      const comissaoPct = lerPercentual(comissao);
      const impostoPct = lerPercentual(imposto);
      if (margemPct === null || comissaoPct === null || impostoPct === null) return setFalta('Os percentuais precisam ser números.');
      if (margemPct >= 100 || comissaoPct >= 100 || impostoPct >= 100) return setFalta('Os percentuais precisam ser menores que 100.');
      base.margemPct = margemPct;
      base.comissaoPct = comissaoPct;
      base.impostoPct = impostoPct;
      // As linhas da planilha: as vazias saem; as preenchidas precisam de nome e números válidos
      const itensPreenchidos = itens.filter(linhaDeItemPreenchida);
      if (itensPreenchidos.some((linha) => linha.nome.trim() === '')) return setFalta('Cada item precisa de um nome.');
      const itensLidos = itensPreenchidos.map((linha) => itemDaLinha(linha, pax, false));
      if (itensLidos.some((item) => item === null)) return setFalta('Os números dos itens (por pessoa, peso e preço) precisam ser válidos.');
      const equipeLida = equipe
        .filter((linha) => linha.nome.trim() !== '' || linha.quantidade.trim() !== '' || linha.valorDiaria.trim() !== '')
        .map((linha) => (linha.nome.trim() === '' ? null : { nome: linha.nome.trim(), quantidade: lerValor(linha.quantidade), diarias: lerValor(linha.diarias || '1'), valorDiaria: lerValor(linha.valorDiaria) }));
      if (equipeLida.some((pessoa) => pessoa === null || pessoa.quantidade === null || pessoa.diarias === null || pessoa.valorDiaria === null)) return setFalta('Cada pessoa da equipe precisa de função, quantidade, diárias e valor da diária.');
      const outrosLidos = outros
        .filter((linha) => linha.nome.trim() !== '' || linha.quantidade.trim() !== '' || linha.unitario.trim() !== '')
        .map((linha) => (linha.nome.trim() === '' ? null : { nome: linha.nome.trim(), quantidade: lerValor(linha.quantidade), unitario: lerValor(linha.unitario), porConvidado: linha.porConvidado, grupoResumo: linha.grupoResumo }));
      if (outrosLidos.some((outro) => outro === null || outro.quantidade === null || outro.unitario === null)) return setFalta('Cada outro valor precisa de nome, quantidade e valor unitário.');
      base.itens = itensLidos as ItemDoAdicional[];
      base.equipe = equipeLida.map((pessoa) => ({ nome: pessoa!.nome, quantidade: pessoa!.quantidade!, diarias: pessoa!.diarias!, valorDiaria: pessoa!.valorDiaria! }));
      base.outros = outrosLidos.map((outro) => ({ nome: outro!.nome, quantidade: outro!.quantidade!, unitario: outro!.unitario!, porConvidado: outro!.porConvidado, grupoResumo: outro!.grupoResumo }));
    } else {
      const porConvidado = lerValor(valor);
      if (porConvidado === null) return setFalta('Informe o valor por convidado.');
      // Cada categoria vira uma linha "Categoria: o que entra" (só a categoria, ou só o texto, quando falta o outro)
      base.inclui = categorias
        .map(({ categoria, texto }) => [categoria.trim(), texto.trim()])
        .map(([categoria, texto]) => (categoria !== '' && texto !== '' ? `${categoria}: ${texto}` : categoria || texto))
        .filter((linha) => linha !== '');
      base.porConvidado = porConvidado;
    }
    // Tudo no padrão brasileiro (a primeira letra maiúscula), como pediu a dona em 26/10/2026
    aoGuardar(comEscritaBrasileira(base));
  };
  const { bloco, tituloDoBloco, icone } = ESTILO_DA_JANELA;
  const campo = 'flex flex-col gap-1.5 text-[13px] font-medium text-muted-foreground';
  const escolherGrupo = (opcao: string) => {
    setOutroGrupo(false);
    setGrupo(opcao);
  };
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn(ESTILO_DA_JANELA.janela, comConta ? 'sm:max-w-5xl' : 'sm:max-w-2xl')}>
        <form
          id="formulario-do-adicional"
          aria-label={adicional ? 'Editar adicional' : 'Novo adicional'}
          className={ESTILO_DA_JANELA.conteudo}
          onSubmit={(evento) => {
            evento.preventDefault();
            guardar();
          }}
        >
          <div className={bloco}>
            <DialogHeader className="flex-row items-start gap-3 space-y-0 pr-8 text-left">
              <span className={cn(icone, 'h-10 w-10 [&_svg]:h-5 [&_svg]:w-5')}>{adicional ? <Pencil aria-hidden /> : <Plus aria-hidden />}</span>
              <div className="min-w-0">
                <DialogTitle className="font-titulo text-2xl font-semibold leading-tight text-[#1f3b2e]">{adicional ? `Editar ${adicional.nome}` : 'Novo adicional'}</DialogTitle>
                <DialogDescription className="mt-1">
                  {comConta
                    ? 'Tudo da planilha pode ser mudado aqui: os itens, a equipe, os outros valores e os percentuais. Os custos são calculados e não se editam.'
                    : 'Ele entra no banco e fica disponível para todas as propostas.'}
                </DialogDescription>
              </div>
            </DialogHeader>
            <div className="mt-4 grid gap-4">
              <label className={campo}>
                Nome
                <Input value={nome} onChange={(evento) => setNome(evento.target.value)} aria-label="Nome do adicional" placeholder="Ex.: Estação de Risotos" />
              </label>
              <div className={campo}>
                Grupo
                <div role="radiogroup" aria-label="Grupo do adicional" className="flex flex-wrap gap-2">
                  {opcoesDeGrupo.map((opcao) => {
                    const ativo = !outroGrupo && grupo === opcao;
                    return (
                      <button key={opcao} type="button" role="radio" aria-checked={ativo} className={cn(CHIP, ativo ? CHIP_ATIVO : CHIP_INATIVO)} onClick={() => escolherGrupo(opcao)}>
                        {rotuloDoGrupo(opcao)}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={outroGrupo}
                    className={cn(CHIP, outroGrupo ? CHIP_ATIVO : CHIP_INATIVO)}
                    onClick={() => {
                      setOutroGrupo(true);
                      setGrupo('');
                    }}
                  >
                    Outro grupo
                  </button>
                </div>
                {outroGrupo && (
                  <Input className="max-w-[280px]" value={grupo} onChange={(evento) => setGrupo(evento.target.value)} aria-label="Nome do novo grupo" placeholder="Ex.: Mesas" />
                )}
              </div>
              <label className={campo}>
                Descrição
                <Textarea rows={2} className="min-h-[72px]" value={descricao} onChange={(evento) => setDescricao(evento.target.value)} aria-label="Descrição do adicional" placeholder="Uma frase para o cliente" />
              </label>
            </div>
          </div>

          {comConta ? (
            <>
              {/* Os itens da planilha, editáveis; o custo de cada um é calculado (pedido da dona de 26/10/2026) */}
              <section className={bloco}>
                <h3 className={tituloDoBloco}>
                  <span className={icone}>
                    <UtensilsCrossed aria-hidden />
                  </span>
                  Itens do cardápio
                </h3>
                <p className="mb-3 text-[13px] text-muted-foreground">Por pessoa, peso e preço como na planilha (para {pax} convidados). O custo é calculado e não se edita.</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-[13px]" aria-label="Itens editáveis do adicional">
                    <thead>
                      <tr className={ESTILO_DA_JANELA.cabecalho}>
                        <th className="py-2 pr-2 font-medium">Categoria</th>
                        <th className="py-2 pr-2 font-medium">Item</th>
                        <th className="py-2 pr-2 font-medium">Und</th>
                        <th className="py-2 pr-2 text-right font-medium">Por pessoa</th>
                        <th className="py-2 pr-2 text-right font-medium">Peso unit.</th>
                        <th className="py-2 pr-2 text-right font-medium">Preço unit.</th>
                        <th className="py-2 pr-2 text-right font-medium">Custo</th>
                        <th className="py-2 font-medium" />
                      </tr>
                    </thead>
                    <tbody>
                      {itens.map((linha, i) => {
                        const custo = custoDaLinha(linha, pax);
                        return (
                          <tr key={i} className={ESTILO_DA_JANELA.linhaDeItem}>
                            <td className="py-1 pr-2"><Input className={CAIXA} value={linha.categoria} aria-label={`Categoria do item ${i + 1}`} onChange={(evento) => mudarItem(i, { categoria: evento.target.value })} /></td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, 'min-w-[200px]')} value={linha.nome} aria-label={`Item ${i + 1}`} onChange={(evento) => mudarItem(i, { nome: evento.target.value })} /></td>
                            <td className="py-1 pr-2">
                              <select className={cn(CAIXA, 'campo-caixa w-16')} value={linha.und.toUpperCase()} aria-label={`Unidade do item ${i + 1}`} onChange={(evento) => mudarItem(i, { und: evento.target.value })}>
                                {UNIDADES.map((und) => (
                                  <option key={und} value={und}>
                                    {und.toLowerCase()}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, NUMERO)} inputMode="decimal" value={linha.porPax} aria-label={`Por pessoa do item ${i + 1}`} onChange={(evento) => mudarItem(i, { porPax: evento.target.value })} /></td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, NUMERO)} inputMode="decimal" value={linha.pesoUnitario} aria-label={`Peso unitário do item ${i + 1}`} onChange={(evento) => mudarItem(i, { pesoUnitario: evento.target.value })} /></td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, NUMERO)} inputMode="decimal" value={linha.precoUnitario} aria-label={`Preço unitário do item ${i + 1}`} onChange={(evento) => mudarItem(i, { precoUnitario: evento.target.value })} /></td>
                            <td className="numeros py-1 pr-2 text-right text-muted-foreground">{custo === null ? '—' : formatarDinheiro(custo)}</td>
                            <td className="py-1">
                              <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-fraca hover:text-destructive" aria-label={`Tirar item ${i + 1}`} onClick={() => setItens((atuais) => atuais.filter((_, n) => n !== i))}>
                                <Trash2 />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setItens((atuais) => [...atuais, { categoria: atuais[atuais.length - 1]?.categoria ?? '', nome: '', und: 'G', porPax: '', pesoUnitario: '', precoUnitario: '', custoBase: null, fatorBase: 0 }])}>
                  <Plus /> Adicionar item
                </Button>
              </section>

              <div className="grid gap-4 lg:grid-cols-2">
                <section className={bloco}>
                  <h3 className={tituloDoBloco}>
                    <span className={icone}>
                      <Users aria-hidden />
                    </span>
                    Equipe
                  </h3>
                  <table className="w-full border-collapse text-[13px]" aria-label="Equipe editável do adicional">
                    <thead>
                      <tr className={ESTILO_DA_JANELA.cabecalho}>
                        <th className="py-2 pr-2 font-medium">Função</th>
                        <th className="py-2 pr-2 text-right font-medium">Qtde</th>
                        <th className="py-2 pr-2 text-right font-medium">Diárias</th>
                        <th className="py-2 pr-2 text-right font-medium">Diária</th>
                        <th className="py-2 pr-2 text-right font-medium">Total</th>
                        <th className="py-2 font-medium" />
                      </tr>
                    </thead>
                    <tbody>
                      {equipe.map((linha, i) => {
                        const total = (lerValor(linha.quantidade) ?? 0) * (lerValor(linha.diarias) ?? 0) * (lerValor(linha.valorDiaria) ?? 0);
                        return (
                          <tr key={i} className={ESTILO_DA_JANELA.linhaDeItem}>
                            <td className="py-1 pr-2"><Input className={CAIXA} value={linha.nome} aria-label={`Função ${i + 1}`} onChange={(evento) => mudarPessoa(i, { nome: evento.target.value })} /></td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, 'w-14 text-right')} inputMode="decimal" value={linha.quantidade} aria-label={`Quantidade da função ${i + 1}`} onChange={(evento) => mudarPessoa(i, { quantidade: evento.target.value })} /></td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, 'w-14 text-right')} inputMode="decimal" value={linha.diarias} aria-label={`Diárias da função ${i + 1}`} onChange={(evento) => mudarPessoa(i, { diarias: evento.target.value })} /></td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, NUMERO)} inputMode="decimal" value={linha.valorDiaria} aria-label={`Diária da função ${i + 1}`} onChange={(evento) => mudarPessoa(i, { valorDiaria: evento.target.value })} /></td>
                            <td className="numeros py-1 pr-2 text-right text-muted-foreground">{formatarDinheiro(total)}</td>
                            <td className="py-1">
                              <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-fraca hover:text-destructive" aria-label={`Tirar função ${i + 1}`} onClick={() => setEquipe((atuais) => atuais.filter((_, n) => n !== i))}>
                                <Trash2 />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setEquipe((atuais) => [...atuais, { nome: '', quantidade: '1', diarias: '1', valorDiaria: '' }])}>
                    <Plus /> Adicionar função
                  </Button>
                </section>

                <section className={bloco}>
                  <h3 className={tituloDoBloco}>
                    <span className={icone}>
                      <Coins aria-hidden />
                    </span>
                    Outros valores
                  </h3>
                  <table className="w-full border-collapse text-[13px]" aria-label="Outros valores editáveis do adicional">
                    <thead>
                      <tr className={ESTILO_DA_JANELA.cabecalho}>
                        <th className="py-2 pr-2 font-medium">Serviço / item</th>
                        <th className="py-2 pr-2 text-right font-medium">Qtde</th>
                        <th className="py-2 pr-2 text-right font-medium">Unitário</th>
                        <th className="py-2 pr-2 font-medium">Como</th>
                        <th className="py-2 pr-2 text-right font-medium">Total</th>
                        <th className="py-2 font-medium" />
                      </tr>
                    </thead>
                    <tbody>
                      {outros.map((linha, i) => {
                        const total = (lerValor(linha.quantidade) ?? 0) * (lerValor(linha.unitario) ?? 0) * (linha.porConvidado ? pax : 1);
                        return (
                          <tr key={i} className={ESTILO_DA_JANELA.linhaDeItem}>
                            <td className="py-1 pr-2"><Input className={CAIXA} value={linha.nome} aria-label={`Outro valor ${i + 1}`} onChange={(evento) => mudarOutro(i, { nome: evento.target.value })} /></td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, 'w-14 text-right')} inputMode="decimal" value={linha.quantidade} aria-label={`Quantidade do outro valor ${i + 1}`} onChange={(evento) => mudarOutro(i, { quantidade: evento.target.value })} /></td>
                            <td className="py-1 pr-2"><Input className={cn(CAIXA, NUMERO)} inputMode="decimal" value={linha.unitario} aria-label={`Unitário do outro valor ${i + 1}`} onChange={(evento) => mudarOutro(i, { unitario: evento.target.value })} /></td>
                            <td className="py-1 pr-2">
                              <select className={cn(CAIXA, 'campo-caixa w-[118px]')} value={linha.porConvidado ? 'convidado' : 'evento'} aria-label={`Como do outro valor ${i + 1}`} onChange={(evento) => mudarOutro(i, { porConvidado: evento.target.value === 'convidado' })}>
                                <option value="convidado">por convidado</option>
                                <option value="evento">por evento</option>
                              </select>
                            </td>
                            <td className="numeros py-1 pr-2 text-right text-muted-foreground">{formatarDinheiro(total)}</td>
                            <td className="py-1">
                              <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-fraca hover:text-destructive" aria-label={`Tirar outro valor ${i + 1}`} onClick={() => setOutros((atuais) => atuais.filter((_, n) => n !== i))}>
                                <Trash2 />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setOutros((atuais) => [...atuais, { nome: '', quantidade: '1', unitario: '', porConvidado: true, grupoResumo: 'cmv' }])}>
                    <Plus /> Adicionar outro valor
                  </Button>
                </section>
              </div>

            <section className={bloco}>
              <h3 className={tituloDoBloco}>
                <span className={icone}>
                  <Calculator aria-hidden />
                </span>
                Percentuais da conta
              </h3>
              <div className="grid grid-cols-3 gap-3">
                <label className={campo}>
                  Margem (%)
                  <Input inputMode="decimal" value={margem} onChange={(evento) => setMargem(evento.target.value)} aria-label="Margem do adicional" />
                </label>
                <label className={campo}>
                  Comissão (%)
                  <Input inputMode="decimal" value={comissao} onChange={(evento) => setComissao(evento.target.value)} aria-label="Comissão do adicional" />
                </label>
                <label className={campo}>
                  Imposto (%)
                  <Input inputMode="decimal" value={imposto} onChange={(evento) => setImposto(evento.target.value)} aria-label="Imposto do adicional" />
                </label>
              </div>
            </section>

              {/* O resumo calculado com o que está digitado: não se edita */}
              {conta && (
                <section className={bloco} aria-label="Resumo calculado">
                  <h3 className={tituloDoBloco}>
                    <span className={icone}>
                      <Calculator aria-hidden />
                    </span>
                    Resumo calculado
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-stretch">
                    <ValorDoResumo rotulo="Custo total" valor={conta.subtotal} />
                    <ValorDoResumo rotulo={`Margem ${formatarNumero(rascunho?.margemPct ?? 0, 1)}%`} valor={conta.comMargem} />
                    <ValorDoResumo rotulo="Com comissão e imposto" valor={conta.total} />
                    <div className="numeros rounded-lg bg-[#fbf0dc] px-5 py-3 text-[#b8791c] sm:min-w-[240px]">
                      <p className="text-sm">Por convidado ({pax} da planilha)</p>
                      <p className="font-titulo text-2xl font-semibold">{formatarDinheiro(conta.porConvidado)}</p>
                    </div>
                  </div>
                </section>
              )}
            </>
          ) : (
            <>
              <section className={bloco}>
                <h3 className={tituloDoBloco}>
                  <span className={icone}>
                    <Users aria-hidden />
                  </span>
                  Valor
                </h3>
                <label className={`${campo} max-w-[240px]`}>
                  Valor por convidado (R$)
                  <Input inputMode="decimal" value={valor} onChange={(evento) => setValor(evento.target.value)} aria-label="Valor por convidado" placeholder="Ex.: 45,00" />
                </label>
              </section>
              <section className={bloco}>
                <h3 className={tituloDoBloco}>
                  <span className={icone}>
                    <UtensilsCrossed aria-hidden />
                  </span>
                  O que inclui
                </h3>
                <p className="mb-3 text-[13px] text-muted-foreground">Uma linha por categoria: o nome dela e o que entra, separado por vírgulas.</p>
                <ul aria-label="Categorias do adicional" className="flex flex-col gap-3">
                  {categorias.map((linha, i) => (
                    <li key={i} className="grid gap-2 rounded-lg border border-[#ebe5d9] bg-[#faf8f3] p-3 sm:grid-cols-[200px_minmax(0,1fr)_auto]">
                      <Input value={linha.categoria} aria-label={`Categoria ${i + 1}`} placeholder="Ex.: Sobremesas" onChange={(evento) => mudarCategoria(i, { categoria: evento.target.value })} />
                      <Textarea
                        rows={2}
                        className="min-h-[44px]"
                        value={linha.texto}
                        aria-label={`O que entra ${i + 1}`}
                        placeholder="Ex.: verrine de mousse, mini mil-folhas, tiramisù"
                        onChange={(evento) => mudarCategoria(i, { texto: evento.target.value })}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-fraca hover:text-destructive"
                        aria-label={`Tirar categoria ${i + 1}`}
                        disabled={categorias.length === 1}
                        onClick={() => setCategorias((atuais) => atuais.filter((_, n) => n !== i))}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
                <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setCategorias((atuais) => [...atuais, { categoria: '', texto: '' }])}>
                  <Plus /> Adicionar categoria
                </Button>
              </section>
            </>
          )}
          {falta && (
            <p role="alert" className="text-sm text-destructive">
              {falta}
            </p>
          )}
        </form>
        <DialogFooter className={ESTILO_DA_JANELA.rodape}>
          <Button type="button" variant="outline" onClick={aoFechar}>
            Cancelar
          </Button>
          <Button type="submit" form="formulario-do-adicional">
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
