import { Pencil, Plus, Settings2, Trash2, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { CampoDoNome } from '@/cardapios/componentes/campo-do-nome';
import { CartaoDeEscolha, GradeDeCartoes } from '@/cardapios/componentes/cartao-de-escolha';
import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { mesmasPartes, rotuloDaParte, type BibliotecaDeFormatos } from '@/cardapios/nucleo/formatos';
import type { Bloco, FormatoProprio, Servico, ServicoDoCardapio } from '@/cardapios/nucleo/modelo';
import { formatarNumero } from '@/cardapios/nucleo/numeros';
import { useFormatos, useSalvarFormatos } from '@/cardapios/lib/consultas';
import { juntarLista, plural, primeiraMaiuscula } from '@/cardapios/lib/formato';
import { useEditor } from '../cardapio/editor';
import { EditorDeFormato, PLANILHAS } from './editor-de-formato';

/** Passo 2 (Formato): o formato do serviço (da Regra 3 ou da equipe) ou, no cardápio do zero, as partes. */
export function EtapaTipo() {
  const { cardapio, indice } = useEditor();
  if (cardapio.servicoId === null) return <PartesDoZero />;
  const servico = indice.servicos.get(cardapio.servicoId);
  if (!servico) return <Alerta className="mt-5">O serviço deste cardápio não está mais na base.</Alerta>;
  return <FormatosDoServico servico={servico} />;
}

/** Botão só com ícone de um cartão (renomear, editar, excluir), com nome para leitores de tela. */
function BotaoDoCartao({ rotulo, icone: Icone, aoClicar }: { rotulo: string; icone: LucideIcon; aoClicar: () => void }) {
  return (
    <Button variant="ghost" size="icon" aria-label={rotulo} title={rotulo} onClick={aoClicar}>
      <Icone className="h-4 w-4" aria-hidden />
    </Button>
  );
}

/** `detalhe`: o que a parte tem (no formato da equipe, as categorias de onde vêm os itens). */
function ListaDePartes({ nome, partes }: { nome: string; partes: { id: string; rotulo: string; detalhe?: string }[] }) {
  return (
    <ul className="flex flex-col gap-1 border-t border-border/70 pt-3 text-sm text-muted-foreground" aria-label={`Partes do ${nome}`}>
      {partes.map((parte) => {
        // "2 entradas": o número em destaque, para comparar os formatos de relance
        const [, numero, resto] = /^(\d+) (.*)$/.exec(parte.rotulo) ?? [];
        return (
          <li key={parte.id}>
            <span className="flex items-baseline gap-2">
              {numero ? (
                <>
                  <b className="numeros min-w-[1.25rem] text-right font-titulo text-[15px] font-semibold text-foreground">{numero}</b> {resto}
                </>
              ) : (
                <span className="pl-7">{primeiraMaiuscula(parte.rotulo)}</span>
              )}
            </span>
            {parte.detalhe && <span className="block pl-7 text-xs leading-snug text-fraca">{parte.detalhe}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Os formatos para escolher. Sem `alvo`, o formato único do cardápio de antes (os do serviço da base). Com `alvo` (um
 * serviço do modelo, fluxo de 30/09/2026), o formato dele: só os da família dele (`servico`, o serviço da base cujos
 * formatos servem ao serviço do modelo; pedido de 01/10/2026). Os formatos da Regra 3 de uma família ainda sem produtos
 * na base não aparecem (não dá para escolher os itens deles); os da equipe, sim, e "Criar formato" fica em toda família
 * (pedido de 02/10/2026: na família sem formatos, só o botão de criar).
 */
export function FormatosDoServico({ servico, alvo }: { servico: Servico; alvo?: ServicoDoCardapio }) {
  const { cardapio, indice, executar } = useEditor();
  const consulta = useFormatos();
  const salvar = useSalvarFormatos();
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [editando, setEditando] = useState<FormatoProprio | 'novo' | null>(null);
  const [paraExcluir, setParaExcluir] = useState<FormatoProprio | null>(null);

  const biblioteca = consulta.data;
  const tipos = alvo && !servico.disponivel ? [] : servico.tiposIds.flatMap((id) => indice.tipos.get(id) ?? []);
  const proprios = (biblioteca?.formatos ?? []).filter((formato) => formato.servicoId === servico.id);
  // No serviço do modelo, a cópia do formato fica nas partes dele: clicar de novo no formato escolhido traz a versão guardada
  const copia = alvo ? null : cardapio.formatoProprio;
  const escolhido = alvo ? alvo.formatoId : cardapio.tipoId;
  const excluido = biblioteca && copia && !biblioteca.formatos.some((formato) => formato.id === copia.id) ? copia : null;
  const nomeOriginal = (id: string) => indice.catalogo.tipos.find((tipo) => tipo.id === id)?.nome ?? '';
  const erroAoGuardar = salvar.error && `Não deu para guardar os formatos: ${salvar.error.message}`;

  // Cada mudança vale sobre a biblioteca guardada agora; nomes trocados de formatos que saíram da base são esquecidos.
  const gravar = (mudar: (atual: BibliotecaDeFormatos) => BibliotecaDeFormatos, depois?: () => void) =>
    salvar.mutate(
      (atual) => {
        const nova = mudar(atual);
        return { ...nova, nomes: Object.fromEntries(Object.entries(nova.nomes).filter(([id]) => indice.tipos.has(id))) };
      },
      { onSuccess: depois },
    );

  const renomear = (id: string, novo: string | null) => {
    setRenomeando(null);
    if (novo === null) return;
    if (!indice.tipos.has(id)) {
      gravar((atual) => ({ ...atual, formatos: atual.formatos.map((formato) => (formato.id === id ? { ...formato, nome: novo } : formato)) }));
      return;
    }
    gravar((atual) => {
      const nomes = { ...atual.nomes };
      if (novo === nomeOriginal(id)) delete nomes[id];
      else nomes[id] = novo;
      return { ...atual, nomes };
    });
  };

  const voltarAoNomeOriginal = (id: string) =>
    gravar((atual) => {
      const nomes = { ...atual.nomes };
      delete nomes[id];
      return { ...atual, nomes };
    });

  const salvarFormato = (formato: FormatoProprio) =>
    gravar(
      (atual) => {
        const existe = atual.formatos.some((outro) => outro.id === formato.id);
        return { ...atual, formatos: existe ? atual.formatos.map((outro) => (outro.id === formato.id ? formato : outro)) : [...atual.formatos, formato] };
      },
      () => {
        setEditando(null);
        // No serviço do modelo, o formato criado já fica escolhido para ele (pedido de 30/09/2026: menos cliques)
        if (alvo && editando === 'novo') executar({ tipo: 'escolherFormatoDoServico', servicoId: alvo.id, formato });
      },
    );

  const excluir = (formato: FormatoProprio) =>
    gravar((atual) => ({ ...atual, formatos: atual.formatos.filter((outro) => outro.id !== formato.id) }), () => setParaExcluir(null));

  // A janela abre sem o erro da gravação anterior.
  const abrirEditor = (formato: FormatoProprio | 'novo') => {
    salvar.reset();
    setEditando(formato);
  };
  const abrirExcluir = (formato: FormatoProprio) => {
    salvar.reset();
    setParaExcluir(formato);
  };

  /** De onde vêm os itens da parte: os nomes das categorias (nada quando é uma só, com o nome da parte). */
  const categoriasDaParte = (parte: FormatoProprio['partes'][number]): string | undefined => {
    const nomes = parte.blocosIds.flatMap((id) => indice.blocos.get(id)?.nome ?? []);
    const repetido = nomes.length === 1 && nomes[0].toLocaleLowerCase('pt-BR') === parte.nome.trim().toLocaleLowerCase('pt-BR');
    return nomes.length === 0 || repetido ? undefined : `Itens de: ${juntarLista(nomes)}`;
  };

  const campoDoNome = (id: string, nome: string) =>
    renomeando === id ? <CampoDoNome nome={nome} aoTerminar={(novo) => renomear(id, novo)} /> : undefined;

  return (
    <section>
      {alvo ? (
        <h2 className="mb-4 font-titulo text-lg font-semibold">
          Formato de {alvo.nome}
          {alvo.id !== servico.id && <span className="font-sans text-sm font-normal text-fraca"> · família {servico.nome}</span>}
        </h2>
      ) : (
        <Cabecalho titulo="Escolher o formato" />
      )}
      {consulta.error && <Alerta>Não deu para abrir os formatos guardados: {consulta.error.message}</Alerta>}
      {consulta.error && copia && <Alerta tipo="info">Este cardápio usa o formato &quot;{copia.nome}&quot;.</Alerta>}
      {erroAoGuardar && <Alerta>{erroAoGuardar}</Alerta>}
      {excluido && (
        <Alerta tipo="info">
          Este cardápio usa o formato &quot;{excluido.nome}&quot;, que foi excluído. As partes continuam no cardápio.
        </Alerta>
      )}
      <GradeDeCartoes>
        {tipos.map((tipo) => (
          <CartaoDeEscolha
            key={tipo.id}
            titulo={tipo.nome}
            tituloDestacado={biblioteca?.nomes[tipo.id] !== undefined}
            selecionado={escolhido === tipo.id}
            aoEscolher={() => {
              if (alvo) executar({ tipo: 'escolherTipoDoServico', servicoId: alvo.id, tipoId: tipo.id });
              else if (cardapio.tipoId !== tipo.id) executar({ tipo: 'escolherTipo', tipoId: tipo.id });
            }}
            acoes={
              biblioteca && renomeando !== tipo.id ? (
                <BotaoDoCartao rotulo={`Renomear ${tipo.nome}`} icone={Pencil} aoClicar={() => setRenomeando(tipo.id)} />
              ) : undefined
            }
            campoDoTitulo={campoDoNome(tipo.id, tipo.nome)}
          >
            {tipo.resumo && <span className="text-sm text-muted-foreground">{tipo.resumo}</span>}
            <ListaDePartes nome={tipo.nome} partes={tipo.grupos.map((grupo) => ({ id: grupo.id, rotulo: grupo.rotulo }))} />
            {biblioteca?.nomes[tipo.id] !== undefined && (
              <p className="relative z-10 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                Nome original: {nomeOriginal(tipo.id)}
                <Button
                  variant="link"
                  className="h-auto p-0"
                  aria-label={`${tipo.nome}: voltar ao nome original`}
                  onClick={() => voltarAoNomeOriginal(tipo.id)}
                >
                  Voltar ao nome original
                </Button>
              </p>
            )}
          </CartaoDeEscolha>
        ))}
        {proprios.map((formato) => {
          const selecionado = escolhido === formato.id;
          const versaoAnterior = selecionado && copia !== null && copia.id === formato.id && !mesmasPartes(copia, formato);
          return (
            <CartaoDeEscolha
              key={formato.id}
              titulo={formato.nome}
              descricaoId={versaoAnterior ? `${formato.id}-versao` : undefined}
              selecionado={selecionado}
              aoEscolher={() => {
                if (alvo) executar({ tipo: 'escolherFormatoDoServico', servicoId: alvo.id, formato });
                else if (!selecionado || versaoAnterior) executar({ tipo: 'escolherFormatoProprio', formato });
              }}
              acoes={
                renomeando !== formato.id ? (
                  <>
                    <BotaoDoCartao rotulo={`Renomear ${formato.nome}`} icone={Pencil} aoClicar={() => setRenomeando(formato.id)} />
                    <BotaoDoCartao rotulo={`Editar ${formato.nome}`} icone={Settings2} aoClicar={() => abrirEditor(formato)} />
                    <BotaoDoCartao rotulo={`Excluir ${formato.nome}`} icone={Trash2} aoClicar={() => abrirExcluir(formato)} />
                  </>
                ) : undefined
              }
              campoDoTitulo={campoDoNome(formato.id, formato.nome)}
            >
              <span className="w-fit rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-primary-forte">Seu formato</span>
              <ListaDePartes
                nome={formato.nome}
                partes={formato.partes.map((parte) => ({ id: parte.id, rotulo: rotuloDaParte(parte), detalhe: categoriasDaParte(parte) }))}
              />
              {versaoAnterior && (
                <p id={`${formato.id}-versao`} className="text-sm text-warning">
                  Este cardápio usa uma versão anterior deste formato. Clique para atualizar.
                </p>
              )}
            </CartaoDeEscolha>
          );
        })}
        {biblioteca && (
          <button
            type="button"
            aria-label="Criar formato"
            onClick={() => abrirEditor('novo')}
            className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-primary/50 bg-accent/40 p-5 text-center transition-colors hover:bg-accent/70"
          >
            <span className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground shadow-botao">
              <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden />
            </span>
            <span className="font-titulo text-lg font-semibold">Criar formato</span>
            <span className="text-sm text-muted-foreground">Monte as partes e quantos itens entram em cada uma.</span>
          </button>
        )}
      </GradeDeCartoes>
      {!alvo && servico.observacoes.map((observacao) => (
        <p key={observacao} className="mt-3 text-sm text-muted-foreground">
          {observacao}
        </p>
      ))}

      {editando && (
        <EditorDeFormato
          formato={editando === 'novo' ? null : editando}
          servico={servico}
          para={alvo?.nome}
          salvando={salvar.isPending}
          erro={erroAoGuardar}
          aoSalvar={salvarFormato}
          aoFechar={() => setEditando(null)}
        />
      )}
      {paraExcluir && (
        <Dialog open onOpenChange={(aberto) => !aberto && setParaExcluir(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Excluir o formato {paraExcluir.nome}?</DialogTitle>
              <DialogDescription>Os cardápios que já usam este formato continuam iguais.</DialogDescription>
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

function descreverBloco(bloco: Bloco, produtos: number): string {
  const partes = [plural(produtos, 'produto', 'produtos')];
  if (bloco.escolher !== null) partes.push(`escolha ${bloco.escolher}`);
  if (bloco.alvoGramasPorPessoa !== null) partes.push(`${formatarNumero(bloco.alvoGramasPorPessoa)} g por pessoa`);
  return partes.join(' · ');
}

export function PartesDoZero() {
  const { cardapio, indice, executar } = useEditor();
  // A mesma categoria pode estar em mais de um título: aqui ela conta uma vez
  const escolhidos = [...new Set(cardapio.secoes.flatMap((secao) => (secao.origem.tipo === 'bloco' ? [secao.origem.blocoId] : [])))];

  const alternar = (blocoId: string) => {
    const blocosIds = escolhidos.includes(blocoId) ? escolhidos.filter((id) => id !== blocoId) : [...escolhidos, blocoId];
    executar({ tipo: 'definirSecoesLivres', blocosIds });
  };

  return (
    <section>
      <Cabecalho titulo="Escolher as partes" texto="Marque o que entra no cardápio. Dá para mudar depois." />
      {PLANILHAS.map(({ planilha, titulo }) => {
        const blocos = indice.catalogo.blocos.filter((bloco) => bloco.planilha === planilha);
        if (blocos.length === 0) return null;
        return (
          <div key={planilha} className="mb-7">
            <h2 className="sobretitulo mb-3">{titulo}</h2>
            <GradeDeCartoes>
              {blocos.map((bloco) => (
                <CartaoDeEscolha
                  key={bloco.id}
                  titulo={bloco.nome}
                  marca="Incluída"
                  selecionado={escolhidos.includes(bloco.id)}
                  aoEscolher={() => alternar(bloco.id)}
                >
                  <span className="text-sm text-muted-foreground">
                    {descreverBloco(bloco, indice.catalogo.produtos.filter((produto) => produto.blocoId === bloco.id).length)}
                  </span>
                </CartaoDeEscolha>
              ))}
            </GradeDeCartoes>
          </div>
        );
      })}
    </section>
  );
}
