import { Check, Loader2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AvisoDeSaida } from '@/cardapios/componentes/aviso-de-saida';
import { Alerta, Carregando } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import type { Etapa } from '@/cardapios/nucleo/comandos/tipos';
import { indiceComNomes } from '@/cardapios/nucleo/formatos';
import { plural } from '@/cardapios/lib/formato';
import { ErroApi } from '@/cardapios/dados/api';
import { useCardapio, useCatalogo, useFormatos } from '@/cardapios/lib/consultas';
import { EtapaModelo } from '../modelo/etapa-modelo';
import { EtapaServicos } from '../modelo/etapa-servicos';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { TelaEmAndamento } from '../em-andamento'; // MUDANÇA NO REGRA+
import { EtapaFormatos } from '../tipo/etapa-formatos';
import { ProvedorDoEditor, useEditor } from './editor';
import { useLojaCardapio } from './loja';
import { Progresso } from './progresso';
import { Rodape } from './rodape';
import { SalvamentoContexto, useSalvamento, useSalvar, type EstadoDoSalvamento } from './salvamento';

// MUDANÇA NO REGRA+: o passo Finalizar (o editor da proposta) vem na parte 3: até lá, o passo mostra este aviso.
function EtapaFinalizar() {
  // TEXTO NOVO
  return <Alerta tipo="info">O passo Finalizar chega na próxima etapa.</Alerta>;
}

const TELAS: Record<Etapa, ComponentType> = {
  1: EtapaModelo,
  2: EtapaServicos,
  3: EtapaFormatos,
  4: TelaEmAndamento, // MUDANÇA NO REGRA+: os Itens chegam numa próxima tarefa
  5: TelaEmAndamento, // MUDANÇA NO REGRA+: a Planilha chega numa próxima tarefa
  6: EtapaFinalizar,
  // O 7 só existe nos cardápios gravados no fluxo 2 (trazidos ao 6 ao abrir)
  7: EtapaFinalizar,
};

/** Rota /cardapios/:id — cada cardápio aberto começa do zero (histórico, salvamento). */
export function RotaDoCardapio() {
  const { id = '' } = useParams();
  return (
    <AbrirCardapio key={id} id={id}>
      <EditorDoCardapio />
    </AbrirCardapio>
  );
}

/** Abre o cardápio (lê do servidor, põe na loja) e dá o editor a quem está dentro: os 6 passos ou a tela curta da proposta. */
export function AbrirCardapio({ id, children }: { id: string; children: ReactNode }) {
  const catalogo = useCatalogo();
  const formatos = useFormatos();
  const consulta = useCardapio(id);
  const carregar = useLojaCardapio((estado) => estado.carregar);
  const cardapio = useLojaCardapio((estado) => estado.cardapio);
  const [pronto, setPronto] = useState(false);
  // Os nomes trocados dos formatos da Regra 3 valem nos cartões, nos avisos e na lista (sem a biblioteca, os da base).
  const indice = useMemo(
    () => (catalogo.data ? indiceComNomes(catalogo.data, formatos.data?.nomes ?? {}) : undefined),
    [catalogo.data, formatos.data],
  );

  // O cardápio vai para a loja uma vez só: depois disso, a tela é a fonte da verdade (e o servidor, a cópia).
  // Só vale a leitura feita depois de abrir: a que ficou de outra tela (a tela curta, os 6 passos) é velha.
  useEffect(() => {
    if (!consulta.data || !consulta.isFetchedAfterMount || pronto) return;
    carregar(consulta.data);
    setPronto(true);
  }, [consulta.data, consulta.isFetchedAfterMount, pronto, carregar]);

  const falha = consulta.error ?? catalogo.error;
  if (falha) {
    const naoExiste = falha instanceof ErroApi && falha.status === 404;
    return (
      <div className="pt-6">
        <Alerta>{naoExiste ? 'Este cardápio não existe ou foi arquivado.' : falha.message}</Alerta>
        <Button variant="outline" asChild>
          <Link to={caminhos.inicio}>Voltar para Meus cardápios</Link>
        </Button>
      </div>
    );
  }
  // Espera os formatos só até a primeira resposta: se não abrirem, tentar de novo não fecha o cardápio.
  const esperandoFormatos = formatos.isPending && formatos.errorUpdateCount === 0;
  if (!pronto || !indice || esperandoFormatos || !cardapio || cardapio.id !== id) return <Carregando texto="Abrindo o cardápio…" />;
  return (
    <ProvedorDoEditor indice={indice} cardapio={cardapio}>
      {children}
    </ProvedorDoEditor>
  );
}

const TEXTOS_DO_SALVAMENTO: Record<EstadoDoSalvamento, string> = {
  salvo: 'Salvo',
  salvando: 'Salvando…',
  erro: 'Não salvo – tentar de novo',
};

/** Vai para outra tela deste mesmo cardápio (a tela curta, os 6 passos) salvando antes, para ela abrir o que está aqui. */
export function useIrSalvando() {
  const { salvar } = useSalvar();
  const navegar = useNavigate();
  return async (destino: string) => {
    if (await salvar()) navegar(destino);
  };
}

function editandoTexto(alvo: EventTarget | null): boolean {
  return alvo instanceof HTMLElement && (alvo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName));
}

/** Os 6 passos do cardápio; numa proposta de cliente, com o atalho de volta à tela curta. */
function EditorDoCardapio() {
  const { cardapio, executar } = useEditor();
  const irPara = (etapa: Etapa) => {
    executar({ tipo: 'irParaEtapa', etapa }, { semHistorico: true });
    window.scrollTo({ top: 0 });
  };
  // O endereço pode pedir o passo (?passo=3, de "Editar o cardápio completo"): vai para ele e limpa o endereço.
  const [parametros, setParametros] = useSearchParams();
  const pedido = Number(parametros.get('passo'));
  useEffect(() => {
    if (!parametros.has('passo')) return;
    if (Number.isInteger(pedido) && pedido >= 1 && pedido <= 6) executar({ tipo: 'irParaEtapa', etapa: pedido as Etapa }, { semHistorico: true });
    setParametros({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido]);
  const Tela = TELAS[cardapio.etapa];
  return (
    <MolduraDoEditor
      passos={<Progresso etapa={cardapio.etapa} aoEscolher={irPara} />}
      atalho={cardapio.uso === 'cliente' ? <VoltarParaATelaCurta /> : undefined}
    >
      <Tela />
      {/* MUDANÇA NO REGRA+: sem o passo Finalizar não há o que concluir pelo rodapé (o botão volta com ele, na parte 3) */}
      <Rodape etapa={cardapio.etapa} aoIr={irPara} />
    </MolduraDoEditor>
  );
}

/** O atalho dos 6 passos de uma proposta de cliente: volta à tela curta, salvando antes. */
function VoltarParaATelaCurta() {
  const { cardapio } = useEditor();
  const irSalvando = useIrSalvando();
  return (
    <Button variant="link" size="sm" onClick={() => void irSalvando(caminhos.proposta(cardapio.id))}>
      Voltar à tela curta
    </Button>
  );
}

/**
 * O que todo editor de cardápio tem: o nome, o salvamento automático (de volta por decisão da dona, 29/09/2026),
 * desfazer e refazer pelo teclado (Ctrl+Z e Ctrl+Y; as setas do topo saíram a pedido da dona, 30/09/2026), os avisos e
 * a proteção ao sair. Ao sair, o que falta salvar é enviado; a pergunta só aparece se
 * ficou alguma alteração por salvar. O cardápio criado agora e em que ninguém mexeu não fica guardado. `passos` é a
 * barra de passos; dentro vão a tela do passo e o rodapé.
 */
export function MolduraDoEditor({ passos, atalho, children }: { passos: ReactNode; atalho?: ReactNode; children: ReactNode }) {
  const { cardapio, indice } = useEditor();
  const salvamento = useSalvamento(cardapio);
  // O cardápio novo e não concluído não sai sozinho: a tela pergunta, e "Sair mesmo assim" o descarta
  const antesDeSair = async (): Promise<boolean> => (salvamento.porDescartar() ? false : salvamento.salvar());
  // Em que cardápio se está: o serviço, o formato e os convidados, numa linha discreta
  const contexto = [
    cardapio.servicoId ? indice.servicos.get(cardapio.servicoId)?.nome : undefined,
    cardapio.formatoProprio?.nome ?? (cardapio.tipoId ? indice.tipos.get(cardapio.tipoId)?.nome : undefined),
    cardapio.convidados === null ? undefined : plural(cardapio.convidados, 'convidado', 'convidados'),
  ].filter((parte): parte is string => Boolean(parte));
  const mensagem = useLojaCardapio((estado) => estado.mensagem);
  const limparMensagem = useLojaCardapio((estado) => estado.limparMensagem);
  const desfazer = useLojaCardapio((estado) => estado.desfazer);
  const refazer = useLojaCardapio((estado) => estado.refazer);

  // Ctrl+Z / Ctrl+Y fora dos campos (dentro deles, valem o desfazer e o refazer do próprio texto).
  useEffect(() => {
    const teclas = (evento: KeyboardEvent) => {
      if (!(evento.ctrlKey || evento.metaKey) || editandoTexto(evento.target)) return;
      const tecla = evento.key.toLowerCase();
      if (tecla === 'z' && !evento.shiftKey) desfazer();
      else if (tecla === 'y' || (tecla === 'z' && evento.shiftKey)) refazer();
      else return;
      evento.preventDefault();
    };
    window.addEventListener('keydown', teclas);
    return () => window.removeEventListener('keydown', teclas);
  }, [desfazer, refazer]);

  return (
    <SalvamentoContexto.Provider value={salvamento}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-5">
        <div className="min-w-0 flex-1">
          <p className="truncate font-titulo text-[15px] font-semibold">{cardapio.nome}</p>
          {contexto.length > 0 && (
            <p className="truncate text-[13px] text-fraca" data-testid="contexto-do-cardapio">
              {contexto.join(' · ')}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {atalho}
          {salvamento.estado === 'erro' ? (
            <Button variant="link" size="sm" className="text-destructive" title={salvamento.erro ?? undefined} onClick={() => void salvamento.salvar()}>
              {TEXTOS_DO_SALVAMENTO.erro}
            </Button>
          ) : (
            <span role="status" className="flex items-center gap-1.5 px-2 text-[13px] text-fraca">
              {salvamento.estado === 'salvando' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
              {TEXTOS_DO_SALVAMENTO[salvamento.estado]}
            </span>
          )}
        </div>
      </div>
      {passos}
      {salvamento.estado === 'erro' && salvamento.erro && <Alerta className="mt-3">Não foi possível salvar: {salvamento.erro}</Alerta>}
      {mensagem && (
        <Alerta tipo={mensagem.tipo} className="mt-3">
          <span className="flex items-start gap-2">
            <span className="flex-1">{mensagem.texto}</span>
            <button type="button" aria-label="Fechar aviso" className="rounded-sm opacity-70 hover:opacity-100" onClick={limparMensagem}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          </span>
        </Alerta>
      )}
      {children}
      <AvisoDeSaida
        ativo={() => salvamento.porDescartar() || salvamento.temMudancas()}
        antesDeSair={antesDeSair}
        ignorar={(destino) => destino === caminhos.impressao(cardapio.id)}
        titulo={salvamento.porDescartar() ? 'Sair sem concluir?' : 'Sair sem salvar?'}
        texto={
          salvamento.porDescartar()
            ? cardapio.uso === 'cliente'
              ? 'Esta proposta ainda não foi concluída: se você sair agora, não fica guardada. Deseja sair mesmo assim?'
              : 'Este cardápio ainda não foi concluído: se você sair agora, não fica guardado. Deseja sair mesmo assim?'
            : `Você tem alterações pendentes${salvamento.erro ? ` (${salvamento.erro})` : ''}. Deseja sair mesmo assim?`
        }
        aoSairMesmoAssim={async () => {
          if (salvamento.porDescartar()) await salvamento.descartar();
        }}
      />
    </SalvamentoContexto.Provider>
  );
}
