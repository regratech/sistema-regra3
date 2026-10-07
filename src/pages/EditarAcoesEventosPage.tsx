// Editar ações de eventos (SÓ ADMIN) — o padrão de cada tipo de operação.
//
// Mesma estrutura da aba "Ações padrão" de Editar ações de vendas: escolhe-se o
// TIPO no topo, e abaixo vêm as ETAPAS (blocos) com suas ações — o que fazer,
// dias p/ entrega e se o usuário pode editar aquele texto. É este pacote que
// toda operação nova daquele tipo recebe pronto.
//
// O que muda aqui alcança também as operações deste tipo que já existem
// (desde 06/10/2026, "o evento do buffet segue o modelo do admin"):
//   a TRAVA: virar o cadeado vale para todas, porque trava que não vale para
//     o que já existe não protege o método;
//   a ORDEM: ordenar uma etapa pelo cabeçalho ou mover a etapa pelas setas
//     desce para as operações deste tipo, menos nas etapas que o buffet
//     ordenou do jeito dele (o banco decide, em propagar_ordem_tipo_operacao);
//   o CONTEÚDO: ação nova, texto, prazo, nome da etapa e exclusão descem pelos
//     gatilhos do banco (20261006220000), sem nada daqui além de gravar o
//     tipo. Texto e prazo só mudam onde ainda têm o valor antigo do tipo (onde
//     o buffet mudou, fica o dele); a ação excluída só sai onde está pendente
//     e o buffet não mexeu no texto, no prazo, na nota nem no responsável. A
//     operação que já passou e não tem mais nada pendente fica fora do
//     conteúdo e da ordem (decisão do dono de 07/10/2026,
//     private.modelo_alvo_vivo, também em propagar_ordem_tipo_operacao); só
//     a trava continua chegando a ela.
//
// A ordem de entrega (desde 06/10/2026): a ação nova entra no lugar dela pelo
// prazo e o prazo mudado (ao sair do campo) leva a ação ao lugar do prazo,
// esteja a etapa toda em ordem de entrega ou não (parte 4). Só a seta do
// cabeçalho em outra coluna deixa a etapa como está. Essa sequência não é
// propagada às operações: lá quem leva a ação nova e o prazo ao lugar dele é
// o banco, pelos prazos de cada operação. Ver encaixarAcaoNova e
// moverPeloPrazo em supabase-store.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-is-admin';
import {
  getTipos, updateTipo, deleteTipo,
  getTemplates, getTemplateCountsPorTipo, addTemplate, updateTemplate, deleteTemplate,
  propagarTravaDaOperacao, ehTipoDeDegustacao, salvarOrdemDosTemplates, calcularMoverBloco,
  renameBloco, deleteBloco, CORES_SUGERIDAS, COR_TIPO_PADRAO,
  type OperacaoTemplate,
} from '@/lib/operacoes-store';
import {
  ACAO_NOVA_DESCARTADA, aplicarOrdem, criarFilaDaOrdem, encaixarAcaoNova, escolheuOutraOrdem, moverPeloPrazo,
  ordenarAcoesDoModelo, posicaoDaAcaoNova, reordenarNoBloco, type FilaDaOrdem,
} from '@/lib/supabase-store';
import { propagarOrdemTipoOperacao } from '@/lib/ordem-propria';
import { proximaDirecao, type OrdenacaoDoBloco } from '@/lib/acoes-ordem';
import { invalidarAcoesDeOperacao } from '@/lib/acoes-sync';
import ThArrastavel, { type ArrastarColuna } from '@/components/ThArrastavel';
import BarraFixa from '@/components/BarraFixa';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import TipoPicker from '@/components/operacoes/TipoPicker';
import InfoDica from '@/components/InfoDica';
import BotaoDuplicarAcao from '@/components/BotaoDuplicarAcao';
import { podeDuplicar, textoDaCopia } from '@/lib/duplicar-acao';
import ColunasPersonalizadasDialog from '@/components/ColunasPersonalizadasDialog';
import {
  colunasDaEtapa, colunaDeUmEvento, listarColunas, renomearEtapaNasColunasDoEvento,
  type ColunaPersonalizada, type EventoDaColuna,
} from '@/lib/colunas-store';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Plus, Trash2, Lock, LockOpen, Eye, EyeOff, ChevronUp, ChevronDown, Search, X, Palette, Columns3,
} from 'lucide-react';

// Busca tolerante: ignora acento e caixa.
const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

function CampoBusca({ value, onChange, placeholder, className = '' }: {
  value: string; onChange: (v: string) => void; placeholder: string; className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="glass-input w-full rounded-lg py-2 pl-9 pr-8 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      {value && (
        <button onClick={() => onChange('')} title="Limpar busca"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Fora do componente para ter identidade ESTÁVEL entre renders. O valor padrão
 * do `useQuery` é avaliado a cada render: com `[]` ali, enquanto a consulta
 * estava desligada (tipos ainda carregando) cada render criava uma lista nova,
 * o efeito que copia para o estado local disparava, gravava, renderizava de
 * novo, e o React acusava "Maximum update depth exceeded". Mesma correção do
 * `SEM_ACOES` em OperacaoDetalhePage.
 */
const SEM_TEMPLATES: OperacaoTemplate[] = [];

// Os cabeçalhos daqui só ORDENAM as linhas: a ordem das colunas é fixa.
const SEM_ARRASTAR: ArrastarColuna = {
  arrastada: null, sobre: null, setArrastada: () => {}, setSobre: () => {}, soltar: () => {}, ativo: false,
};

// Nas colunas estreitas, no celular, a seta apagada (coluna que não manda na
// ordem) some: o rótulo já ocupa a coluna e a seta invadia a vizinha. A da
// coluna ativa continua. O seletor pega a `opacity-40` da seta apagada do
// ThArrastavel.
const SETA_SO_ATIVA_NO_CELULAR = 'max-sm:[&_svg.opacity-40]:hidden';

// Um aviso só por rajada de cliques: o mesmo id troca o anterior.
const AVISO_DA_ORDEM = 'ordem-do-modelo';

/** Os números novos do tipo (só os que mudam) e o mapa completo, para a tela mudar na hora. */
type CalcDaOrdem = { updates: Array<{ id: string; sort_order: number }>; nova: Map<string, number> } | null;

/**
 * O que uma gravação de ordem pode levar além dos números (mesma ideia da
 * tela de pacotes). `depoisDe`: a gravação do prazo que levou a ação de lugar;
 * se ela falhar, a ordem não grava e a tela volta. `inserir`: a ação nova,
 * inserida depois de abrir a vaga dela; a ordem das que já existiam não muda
 * e a propagação da ordem não roda (a ação chega às operações pelo banco).
 * `semDescer`: a ordem nova veio do prazo; o banco leva o prazo e o lugar
 * dele só onde o buffet não mexeu, e a sequência do tipo passaria por cima.
 */
type ExtraDaOrdem = { depoisDe?: Promise<boolean>; inserir?: () => Promise<OperacaoTemplate>; semDescer?: boolean };

/** Sem mudança de número: só põe a lista na sequência do sort_order. */
const SEM_MUDANCA: ReadonlyMap<string, number> = new Map();

/**
 * As confirmações de excluir dizem o que o banco faz nas operações que já
 * existem (modelo_desligar, 20261006220000): some a cópia pendente em que o
 * buffet não mexeu no texto, no prazo, na nota nem no responsável; a
 * iniciada, a concluída e a que ele mexeu nesses quatro campos ficam, sem
 * ligação. O que ele preencheu numa coluna personalizada não entra na
 * conferência do banco, por isso a frase lista os quatro. O primeiro
 * parágrafo é a consequência, o segundo a ressalva (a divisão do
 * ConfirmDialog).
 *
 * A ação sem descrição segue a mesma regra: ela também pode ter descido.
 * Criar a operação e "Aplicar ações padrão" copiam todas as linhas do tipo, a
 * vazia inclusive, e o banco liga a cópia pela etapa e pelo texto vazio.
 */
function textoExcluirAcao(texto: string): string {
  const qual = texto.trim() ? `"${texto}"` : 'A ação sem descrição';
  return `${qual} sai do padrão deste tipo e some das operações deste tipo onde ainda está pendente.\n\n`
    + 'Onde o buffet já iniciou, concluiu ou mexeu nela (texto, prazo, nota ou responsável), a ação fica e deixa de seguir o tipo.';
}
function textoExcluirEtapa(etapa: string): string {
  return `A etapa "${etapa}" e todas as ações padrão dela saem deste tipo e somem das operações deste tipo onde ainda estão pendentes.\n\n`
    + 'As que o buffet criou, já iniciou ou concluiu ficam onde estão. Também ficam aquelas em que ele mexeu no texto, '
    + 'no prazo, na nota ou no responsável.';
}

/**
 * O texto apagado não grava. Gravado vazio, o banco levava o vazio às
 * operações onde ainda estava o texto antigo, e a lixeira da linha vazia
 * apagava essas cópias depois. Ao sair do campo vazio, volta o último texto
 * gravado (ver voltarTextoSeVazio). Para tirar a ação, a lixeira, que
 * pergunta antes.
 */
const SEM_DESCRICAO = 'A ação precisa de uma descrição. Para tirar a ação, use a lixeira.';

/**
 * O alvo de uma confirmação continua valendo enquanto a caixa some: o estado
 * é limpo quando ela fecha, e o texto calculado do nulo aparecia durante o
 * fade de saída ('A ação sem descrição...', 'A etapa ""...').
 */
function useUltimoAlvo<T>(alvo: T | null): T | null {
  const [ultimo, setUltimo] = useState<T | null>(alvo);
  useEffect(() => { if (alvo !== null) setUltimo(alvo); }, [alvo]);
  return alvo ?? ultimo;
}

export default function EditarAcoesEventosPage() {
  const { isAdmin, loading } = useIsAdmin();
  const qc = useQueryClient();

  const [tipoSel, setTipoSel] = useState('');
  const [busca, setBusca] = useState('');
  const [excluirTipoAberto, setExcluirTipoAberto] = useState(false);
  const [novaEtapaAberta, setNovaEtapaAberta] = useState(false);
  const [excluirEtapa, setExcluirEtapa] = useState<string | null>(null);
  const [excluirTpl, setExcluirTpl] = useState<OperacaoTemplate | null>(null);
  // O texto das confirmações sai destes, que não se limpam ao fechar (useUltimoAlvo).
  const etapaNaConfirmacao = useUltimoAlvo(excluirEtapa);
  const tplNaConfirmacao = useUltimoAlvo(excluirTpl);
  // Colunas personalizadas DESTE tipo de evento (ver o editor de campanhas).
  const [colunaDlg, setColunaDlg] = useState<{ bloco: string | null; coluna: ColunaPersonalizada | null } | null>(null);
  const { data: colunasCatalogo = [] } = useQuery({
    queryKey: ['acao-colunas'], enabled: isAdmin, staleTime: 5 * 60_000, queryFn: () => listarColunas(),
  });

  const { data: todosOsTipos = [] } = useQuery({ queryKey: ['operacao-tipos'], enabled: isAdmin, queryFn: () => getTipos(false) });
  // Os tipos de degustação não se editam aqui: o checklist deles é o pacote
  // das Ações padrão do Calendário (Relacionamento), copiado pelo banco quando
  // a operação nasce. Um padrão montado aqui nunca seria usado, e o banco não
  // deixa excluir nem desativar esses tipos.
  const tipos = useMemo(() => todosOsTipos.filter((x) => !ehTipoDeDegustacao(x.key)), [todosOsTipos]);
  const temDegustacao = todosOsTipos.length > tipos.length;
  const { data: counts = {} } = useQuery({ queryKey: ['operacao-tpl-counts'], enabled: isAdmin, queryFn: getTemplateCountsPorTipo });
  const tipoAtivo = tipoSel || tipos[0]?.key || '';
  const { data: templatesServidor = SEM_TEMPLATES } = useQuery({
    queryKey: ['operacao-templates', tipoAtivo],
    enabled: isAdmin && !!tipoAtivo,
    queryFn: () => getTemplates(tipoAtivo),
  });

  /**
   * A ordem que a tela já mostra e o banco ainda não confirmou, por tipo.
   *
   * O cache do React Query só recebe a ordem nova na releitura do fim da
   * fila. Sem isto, qualquer cópia do cache para a tela antes disso (trocar de
   * tipo e voltar, a releitura de uma trava virada no meio da rajada) pintava
   * a ordem velha, e o clique seguinte calculava os números em cima dela.
   * `conferirDepoisDe` marca quando a fila terminou (ou falhou): a primeira
   * leitura do banco feita depois disso já traz a ordem certa e a marca sai.
   */
  const ordemNaFila = useRef<Record<string, { ordem: Map<string, number>; conferirDepoisDe?: number }>>({});

  // Cópia local para a edição na linha responder na hora.
  const [templates, setTemplates] = useState<OperacaoTemplate[]>([]);
  useEffect(() => {
    const naFila = ordemNaFila.current[tipoAtivo];
    const lidoEm = qc.getQueryState(['operacao-templates', tipoAtivo])?.dataUpdatedAt ?? 0;
    if (naFila?.conferirDepoisDe !== undefined && lidoEm >= naFila.conferirDepoisDe) {
      delete ordemNaFila.current[tipoAtivo];
      setTemplates(templatesServidor);
      return;
    }
    setTemplates(naFila ? aplicarOrdem(templatesServidor, naFila.ordem) : templatesServidor);
  }, [templatesServidor, tipoAtivo, qc]);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // A gravação de cada campo ("id:campo"): a que espera a folga e a última
  // que saiu. Sair do campo de prazo grava na hora e espera o resultado: a
  // ação só muda de lugar pelo prazo que o banco aceitou (ver levarPeloPrazo).
  const aGravar = useRef<Record<string, () => Promise<boolean>>>({});
  const gravando = useRef<Record<string, Promise<boolean>>>({});
  // O último texto que o banco aceitou em cada linha nesta tela: é o que volta
  // quando o admin apaga o texto e sai do campo (voltarTextoSeVazio).
  const textoGravado = useRef<Record<string, string>>({});
  // O prazo de cada linha quando o campo ganhou o foco. Enquanto se digita a
  // lista já tem o número novo; a etapa "de antes da mudança" é com este.
  const prazoAoEntrar = useRef<Record<string, number | null>>({});
  // O tipo que a tela mostra agora: a ação nova de um tipo não entra na lista
  // de outro, se o admin trocou de tipo enquanto ela gravava.
  const tipoNaTela = useRef('');
  tipoNaTela.current = tipoAtivo;

  const q = normalizar(busca.trim());
  const visiveis = useMemo(
    () => (q ? templates.filter((t) => normalizar(`${t.bloco} ${t.what_to_do}`).includes(q)) : templates),
    [templates, q],
  );

  // Ordem das etapas: a do menor sort_order de cada bloco.
  const blocos = useMemo(() => {
    const mapa = new Map<string, OperacaoTemplate[]>();
    [...visiveis].sort((a, b) => a.sort_order - b.sort_order)
      .forEach((t) => (mapa.get(t.bloco) ?? mapa.set(t.bloco, []).get(t.bloco)!).push(t));
    return [...mapa.entries()];
  }, [visiveis]);
  const ordemBlocos = useMemo(() => {
    const nomes: string[] = [];
    [...templates].sort((a, b) => a.sort_order - b.sort_order)
      .forEach((t) => { if (!nomes.includes(t.bloco)) nomes.push(t.bloco); });
    return nomes;
  }, [templates]);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['operacao-templates', tipoAtivo] });
    qc.invalidateQueries({ queryKey: ['operacao-tpl-counts'] });
  };
  const recarregarTipos = () => qc.invalidateQueries({ queryKey: ['operacao-tipos'] });

  const rodar = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message || 'Erro');
    }
  };

  /**
   * Edita a linha na tela e grava com folga (texto e número). O banco leva o
   * valor novo às operações deste tipo onde o campo ainda tem o valor antigo,
   * e a linha sem texto que ganha um entra nelas como ação nova.
   *
   * Texto apagado não grava (ver SEM_DESCRICAO): a gravação que esperava a
   * folga sai da fila, e ao sair do campo volta o último texto gravado.
   */
  const mudar = (t: OperacaoTemplate, campo: 'what_to_do' | 'days_to_delivery', valor: string | number | null) => {
    setTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, [campo]: valor } as OperacaoTemplate : x)));
    const chave = `${t.id}:${campo}`;
    if (timers.current[chave]) clearTimeout(timers.current[chave]);
    if (campo === 'what_to_do' && !String(valor ?? '').trim()) {
      delete aGravar.current[chave];
      return;
    }
    aGravar.current[chave] = () => {
      delete aGravar.current[chave];
      const vez = (async () => {
        try {
          await updateTemplate(t.id, { [campo]: valor } as Partial<OperacaoTemplate>);
          if (campo === 'what_to_do') textoGravado.current[t.id] = String(valor);
          qc.invalidateQueries({ queryKey: ['operacao-tpl-counts'] });
          invalidarAcoesDeOperacao(qc);
          return true;
        } catch (e) {
          toast.error((e as Error).message || 'Erro ao salvar');
          recarregar();
          return false;
        }
      })();
      gravando.current[chave] = vez;
      return vez;
    };
    timers.current[chave] = setTimeout(() => { void aGravar.current[chave]?.(); }, 600);
  };

  /**
   * Saiu do campo de texto vazio: volta o último texto que o banco aceitou
   * (o desta sessão, ou o que veio do banco). Espera a gravação que já saiu,
   * para voltar o texto dela e não um anterior. A linha nova, que nunca teve
   * texto, fica vazia: não há o que voltar.
   */
  const voltarTextoSeVazio = async (t: OperacaoTemplate) => {
    if (t.what_to_do.trim()) return;
    await gravando.current[`${t.id}:what_to_do`];
    const volta = textoGravado.current[t.id] ?? templatesServidor.find((x) => x.id === t.id)?.what_to_do ?? '';
    if (!volta.trim()) return;
    setTemplates((prev) => prev.map((x) => (x.id === t.id && !x.what_to_do.trim() ? { ...x, what_to_do: volta } : x)));
    toast.error(SEM_DESCRICAO);
  };

  /** Grava já o que esperava a folga. Devolve se o campo ficou gravado. */
  const gravarJa = (id: string, campo: 'what_to_do' | 'days_to_delivery'): Promise<boolean> => {
    const chave = `${id}:${campo}`;
    clearTimeout(timers.current[chave]);
    const esperando = aGravar.current[chave];
    return esperando ? esperando() : gravando.current[chave] ?? Promise.resolve(true);
  };

  /**
   * O cadeado vale também para as operações que JÁ existem.
   *
   * Antes só a operação nova nascia travada; nas abertas, a ação seguia solta
   * com o valor antigo. Trava que não alcança o que já existe é intenção, não
   * trava.
   */
  const alternarTrava = (t: OperacaoTemplate, patch: { editable?: boolean; hideable?: boolean }) => {
    const editable = patch.editable ?? t.editable;
    const hideable = patch.hideable ?? t.hideable;
    setTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, editable, hideable } : x)));
    rodar(async () => {
      await updateTemplate(t.id, { editable, hideable });
      recarregar();
      const n = await propagarTravaDaOperacao(tipoAtivo, t.bloco, t.what_to_do, editable, hideable);
      if (n > 0) {
        qc.invalidateQueries({ queryKey: ['operacao-acoes'] });
        qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
        // Nomeia a AÇÃO e conta OPERAÇÕES: é a mesma ação, uma em cada
        // operação aberta — não são N ações diferentes sendo travadas.
        const oQue = patch.editable !== undefined
          ? (editable ? 'liberada para edição' : 'travada')
          : (hideable ? 'liberada para ocultar' : 'marcada como obrigatória');
        toast.success(
          `"${t.what_to_do}" ficou ${oQue} também nas ${n} ${n === 1 ? 'operação' : 'operações'} que já existem.`,
        );
      }
    });
  };

  const alternarEditavel = (t: OperacaoTemplate, valor: boolean) => alternarTrava(t, { editable: valor });

  // "Pode ocultar?": com isto desligado, o buffet não tira esta ação do
  // checklist — é ação que o método considera obrigatória.
  const alternarOcultavel = (t: OperacaoTemplate, valor: boolean) => alternarTrava(t, { hideable: valor });

  /**
   * A linha nova nasce vazia, com o prazo da última da etapa, e entra no lugar
   * dela pelo prazo (na prática, o fim da etapa: o prazo é o da última, e a
   * vaga pelo prazo vem depois dela, esteja a etapa em ordem de entrega ou
   * não). Quem a leva ao lugar certo é o prazo que o admin digita
   * depois (levarPeloPrazo). Antes ela recebia o maior número do tipo mais um:
   * ficava no fim da etapa com um número depois das outras etapas, e a
   * operação criada do tipo copia o número como está. Agora a vaga é aberta
   * dentro da etapa (encaixarAcaoNova), pela fila da ordem, sem a propagação
   * da ordem. Etapa nova vai para o fim do tipo. A linha vazia não desce: ela
   * chega às operações que já existem quando ganhar texto (ver `mudar`).
   *
   * `origem`: o "Duplicar" da linha (ver src/lib/duplicar-acao.ts). A cópia
   * passa pela mesma vaga e pela mesma fila, só que logo abaixo da original
   * (seja qual for a seta do cabeçalho) e com o prazo, o cadeado e o texto
   * dela, com "(cópia)". Devolve se gravou.
   */
  const adicionarAcao = async (bloco: string, origem?: OperacaoTemplate): Promise<boolean> => {
    const tipo = tipoAtivo;
    const doBloco = [...templates].sort((a, b) => a.sort_order - b.sort_order).filter((x) => x.bloco === bloco);
    const daOrigem = origem ? doBloco.findIndex((x) => x.id === origem.id) : -1;
    // A original saiu da lista (excluída enquanto o clique esperava): não há abaixo de quem pôr a cópia.
    if (origem && daOrigem < 0) return false;
    const dias = origem
      ? origem.days_to_delivery
      : doBloco.length ? doBloco[doBloco.length - 1].days_to_delivery : null;
    const vaga = encaixarAcaoNova(templates, (x) => x.bloco, bloco, origem
      ? daOrigem + 1
      : posicaoDaAcaoNova(doBloco.map((x) => x.days_to_delivery), dias, escolheuOutraOrdem(ordemDoBloco[chaveDaSeta(bloco)])));
    // Os textos da etapa inteira, e não só os que a busca deixa à mostra: a
    // cópia não pode repetir o texto de uma linha escondida pela busca.
    const conteudo = origem
      ? {
        what_to_do: textoDaCopia(origem.what_to_do, doBloco.map((x) => x.what_to_do)),
        editable: origem.editable,
        hideable: origem.hideable,
      }
      : { what_to_do: '' };
    return gravarOrdem(
      vaga.updates.length ? { updates: vaga.updates, nova: vaga.nova } : null,
      origem ? 'Erro ao duplicar a ação' : 'Erro ao adicionar a ação',
      undefined,
      { inserir: () => addTemplate({ tipo_key: tipo, bloco, ...conteudo, days_to_delivery: dias, sort_order: vaga.sort_order }) },
    );
  };

  // As linhas que estão sendo duplicadas: o botão delas fica desligado até a
  // cópia gravar. A ref barra o segundo clique na hora, antes de a tela
  // redesenhar; sem isso, duas cópias saíam com o mesmo "(cópia)".
  const duplicandoAgora = useRef(new Set<string>());
  const [duplicando, setDuplicando] = useState<ReadonlySet<string>>(() => new Set());
  const marcarDuplicando = (id: string, sim: boolean) => {
    if (sim) duplicandoAgora.current.add(id); else duplicandoAgora.current.delete(id);
    setDuplicando(new Set(duplicandoAgora.current));
  };

  /**
   * "Duplicar" da linha. A cópia já nasce com texto, então o banco a leva às
   * operações deste tipo que já existem logo ao gravar, como a linha nova
   * quando ganha texto (ver `mudar`): as ações das operações ficam velhas.
   */
  const duplicarAcao = async (t: OperacaoTemplate) => {
    if (!podeDuplicar(t.what_to_do) || duplicandoAgora.current.has(t.id)) return;
    marcarDuplicando(t.id, true);
    try {
      if (await adicionarAcao(t.bloco, t)) {
        invalidarAcoesDeOperacao(qc);
        toast.success('Ação duplicada. Chega também às operações deste tipo que já existem.');
      }
    } finally {
      marcarDuplicando(t.id, false);
    }
  };

  const criarEtapa = async (nome: string) => {
    if (templates.some((t) => normalizar(t.bloco) === normalizar(nome))) {
      toast.error('Já existe uma etapa com esse nome neste tipo');
      return;
    }
    await adicionarAcao(nome);
  };

  // ── Ordem do pacote do tipo ──
  // A fila grava um clique por vez, na ordem dos cliques, e leva a ordem às
  // operações uma vez só, no fim da rajada (ver criarFilaDaOrdem).
  const [enfileirarOrdem] = useState<FilaDaOrdem>(() => criarFilaDaOrdem());

  // A leitura do banco feita depois de agora traz a ordem certa: a ordem
  // guardada em `ordemNaFila` pode sair quando ela chegar. Com `daVez`, só se
  // a guardada ainda é a daquele clique: um clique mais novo, ainda na fila,
  // não pode perder a dele para a releitura do anterior.
  const conferirOrdem = (tipo: string, daVez?: (typeof ordemNaFila.current)[string]) => {
    const naFila = ordemNaFila.current[tipo];
    if (naFila && (daVez === undefined || naFila === daVez)) naFila.conferirDepoisDe = Date.now();
  };

  const levarOrdemDoTipo = (tipo: string, daVez?: (typeof ordemNaFila.current)[string]) => async () => {
    // A tela já mostra a ordem nova; a releitura confere com o banco uma vez,
    // no fim, para não desfazer na tela um clique que ainda está na fila.
    if (daVez) conferirOrdem(tipo, daVez);
    qc.invalidateQueries({ queryKey: ['operacao-templates', tipo] });
    try {
      const n = await propagarOrdemTipoOperacao(tipo);
      invalidarAcoesDeOperacao(qc);
      toast.success(
        n > 0
          ? `Ordem salva e aplicada em ${n} ${n === 1 ? 'operação' : 'operações'}.`
          : 'Ordem salva. Nenhuma operação existente segue este tipo.',
        { id: AVISO_DA_ORDEM },
      );
    } catch (e) {
      toast.error(
        `A ordem foi salva no modelo, mas não chegou às operações que já existem. ${(e as Error)?.message ?? ''}`.trim(),
        { id: AVISO_DA_ORDEM },
      );
    }
  };

  /**
   * Mostra a ordem nova na hora e põe a gravação na fila. `calc` nulo: nada a
   * gravar, só propagar.
   *
   * Se a gravação falhar, a fila chama o desfazer: a tela volta à ordem de
   * antes do clique (só a ordem; texto que ainda espera a folga de `mudar`
   * fica) e `voltarSeta` devolve a seta. A releitura sozinha não bastava: o
   * banco devolve o mesmo que o cache já tinha, o React Query mantém a mesma
   * lista, e a cópia local seguia mostrando a ordem que não entrou.
   *
   * Devolve se gravou (ver ExtraDaOrdem).
   */
  const gravarOrdem = (
    calc: CalcDaOrdem,
    erro: string,
    voltarSeta?: () => void,
    extra: ExtraDaOrdem = {},
  ): Promise<boolean> => new Promise((terminou) => {
    const tipo = tipoAtivo;
    const antes = new Map(templates.map((x) => [x.id, x.sort_order]));
    if (calc) {
      void qc.cancelQueries({ queryKey: ['operacao-templates', tipo] });
      ordemNaFila.current[tipo] = { ordem: new Map(calc.nova) };
      setTemplates((prev) => aplicarOrdem(prev, calc.nova));
    }
    const daVez = ordemNaFila.current[tipo];
    const descer = !extra.inserir && !extra.semDescer;
    // Se chegou a vez desta gravação. A que a fila descarta (outra do mesmo
    // tipo falhou antes) só passa pelo desfazer.
    let rodou = false;
    void enfileirarOrdem(async () => {
      rodou = true;
      // O aviso do prazo que não gravou é de quem gravava o prazo.
      if (extra.depoisDe && !(await extra.depoisDe)) return false;
      try {
        if (calc) await salvarOrdemDosTemplates(calc.updates);
        if (extra.inserir) {
          const nova = await extra.inserir();
          // A linha nova aparece já no lugar dela.
          if (tipoNaTela.current === tipo) {
            setTemplates((prev) => aplicarOrdem([...prev.filter((x) => x.id !== nova.id), nova], SEM_MUDANCA));
          }
        }
        if (!descer) {
          // Sem propagação nesta gravação, quem libera a ordem guardada para a
          // releitura (que também atualiza a contagem do tipo) é daqui.
          if (calc) conferirOrdem(tipo, daVez);
          qc.invalidateQueries({ queryKey: ['operacao-templates', tipo] });
          qc.invalidateQueries({ queryKey: ['operacao-tpl-counts'] });
        }
        terminou(true);
        return true;
      } catch (e) {
        // A releitura confere com o banco: com várias linhas, parte da
        // gravação pode ter entrado.
        qc.invalidateQueries({ queryKey: ['operacao-templates', tipo] });
        toast.error((e as Error).message || erro);
        return false;
      }
    }, `tipo|${tipo}`, descer ? levarOrdemDoTipo(tipo, daVez) : null, () => {
      if (calc) {
        ordemNaFila.current[tipo] = { ordem: antes };
        conferirOrdem(tipo);
        // Se o admin já está em outro tipo, a lista local é a dele: a ordem
        // guardada acima volta quando ele voltar a este tipo.
        setTemplates((prev) => (prev.some((x) => x.tipo_key !== tipo) ? prev : aplicarOrdem(prev, antes)));
      }
      voltarSeta?.();
      // O único aviso era o erro da gravação anterior: a linha nova sumia calada.
      if (!rodou && extra.inserir) toast.error(ACAO_NOVA_DESCARTADA);
      terminou(false);
    });
  });

  /**
   * Saiu do campo de prazo (nunca enquanto digita): a ação vai para o lugar do
   * prazo novo no tipo, contado sobre a etapa com o prazo de quando o campo
   * ganhou o foco, esteja ela toda em ordem de entrega ou não. Fica onde está
   * quando já cabe ali ou quando a seta do cabeçalho está em outra coluna
   * (moverPeloPrazo). A ordem só grava depois do prazo, e não grava se ele
   * não entrar.
   *
   * A sequência do tipo não é propagada às operações abertas: quem leva o
   * prazo novo é o banco, só onde o buffet não mexeu no prazo, e lá a ação vai
   * ao lugar do prazo pelos prazos da própria operação.
   */
  const levarPeloPrazo = (id: string) => {
    if (!(id in prazoAoEntrar.current)) return;
    const prazoAntes = prazoAoEntrar.current[id];
    delete prazoAoEntrar.current[id];
    const gravouPrazo = gravarJa(id, 'days_to_delivery');
    const linha = templates.find((x) => x.id === id);
    if (!linha || linha.days_to_delivery === prazoAntes) return;
    const doBloco = [...templates].sort((a, b) => a.sort_order - b.sort_order)
      .filter((x) => x.bloco === linha.bloco)
      .map((x) => (x.id === id ? { ...x, days_to_delivery: prazoAntes } : x));
    const ids = moverPeloPrazo(doBloco, id, linha.days_to_delivery, escolheuOutraOrdem(ordemDoBloco[chaveDaSeta(linha.bloco)]));
    if (!ids) return;
    void gravarOrdem(
      reordenarNoBloco(templates, (x) => x.bloco, linha.bloco, ids),
      'Erro ao levar a ação ao lugar do prazo',
      undefined,
      { depoisDe: gravouPrazo, semDescer: true },
    );
  };

  const mover = (bloco: string, dir: -1 | 1) => {
    const calc = calcularMoverBloco(templates, bloco, dir);
    if (!calc) return;
    gravarOrdem(calc, 'Erro ao mover a etapa');
  };

  // A seta de cada bloco: a última coluna clicada nele. A chave leva o tipo
  // para a seta não passar de um tipo para outro com o mesmo nome de etapa.
  const [ordemDoBloco, setOrdemDoBloco] = useState<Record<string, OrdenacaoDoBloco>>({});
  const chaveDaSeta = (bloco: string) => `${tipoAtivo}|${bloco}`;
  const seta = (bloco: string, colunaId: string) => {
    const o = ordemDoBloco[chaveDaSeta(bloco)];
    return o?.colunaId === colunaId ? o.direcao : null;
  };

  /**
   * Clique no cabeçalho: ordena o bloco INTEIRO por esta coluna (não só o que
   * a busca deixou à mostra) e grava como a ordem do tipo. É uma foto: a ordem
   * não se refaz sozinha quando um prazo muda depois.
   */
  const ordenarBloco = (bloco: string, colunaId: string) => {
    const chave = chaveDaSeta(bloco);
    const setaAntes = ordemDoBloco[chave];
    const direcao = proximaDirecao(setaAntes ?? null, colunaId);
    setOrdemDoBloco((m) => ({ ...m, [chave]: { colunaId, direcao } }));
    // Gravação recusada: a seta volta a ser a de antes, senão o próximo clique
    // nesta coluna sairia na direção contrária à que o admin queria.
    const voltarSeta = () => setOrdemDoBloco((m) => {
      const n = { ...m };
      if (setaAntes) n[chave] = setaAntes; else delete n[chave];
      return n;
    });
    const doBloco = [...templates].sort((a, b) => a.sort_order - b.sort_order).filter((t) => t.bloco === bloco);
    const ids = ordenarAcoesDoModelo(doBloco, colunaId, direcao).map((t) => t.id);
    gravarOrdem(reordenarNoBloco(templates, (t) => t.bloco, bloco, ids), 'Erro ao ordenar a etapa', voltarSeta);
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/operacoes" replace />;

  const tipoObj = tipos.find((x) => x.key === tipoAtivo) ?? null;
  // O "evento" das operações é o TIPO: a coluna criada aqui vale para toda
  // operação desse tipo, nos blocos escolhidos.
  const eventoDaColuna: EventoDaColuna = {
    // `ordemBlocos`, e não `blocos`: este último passa pela BUSCA da tela, e o
    // diálogo acharia que os blocos escondidos por ela não existem mais.
    modulo: 'operacao', tipoKey: tipoAtivo, nome: tipoObj?.label ?? tipoAtivo, blocos: ordemBlocos,
  };
  const colunasNoBloco = (bloco: string) =>
    colunasDaEtapa(colunasCatalogo, 'operacao', bloco, { tipoKey: tipoAtivo })
      .filter((c) => !c.sistema && colunaDeUmEvento(c));

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa>
        {/* Tipo de evento em foco + o que se pode fazer com ele */}
        <div className="flex flex-wrap items-center gap-2">
          {/* O "i" fica colado no seletor do tipo: é ele que diz de qual pacote
              a tela está falando. */}
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            <div className="w-full sm:w-64">
              <TipoPicker tipos={tipos} value={tipoAtivo} onChange={setTipoSel} podeCriar />
            </div>
            <InfoDica rotulo="Sobre este pacote de ações">
              <p>Este pacote é montado automaticamente quando alguém cria uma operação deste tipo.</p>
              <p className="mt-2">
                Ao sair do campo de prazo, a ação vai para o lugar pelo prazo (o que vence antes no topo), inclusive a
                ação nova, que nasce no fim da etapa. Vale mesmo numa etapa arrumada de outro jeito. Só a etapa com a
                seta do cabeçalho em outra coluna, ou na entrega ao contrário, fica como está. A seta vale até recarregar
                a página ou sair desta tela.
              </p>
              <p className="mt-2">O que muda aqui chega também às operações deste tipo que já existem:</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li>
                  a ação nova entra em cada operação no lugar do prazo dela, assim que ganha texto (no fim da etapa que
                  o buffet ordenou por outra coluna);
                </li>
                <li>texto, prazo e nome da etapa mudam onde o buffet não mexeu. Onde ele mudou, fica o dele;</li>
                <li>
                  a ação excluída some onde ainda está pendente e o buffet não mexeu no texto, no prazo, na nota nem no
                  responsável. Nas outras ela fica;
                </li>
                <li>
                  a ordem das etapas é sempre a do tipo. A ordem que você dá às ações de uma etapa desce também, menos
                  onde o buffet ordenou a etapa do jeito dele. A ação nova e o prazo mudado vão para o lugar do prazo
                  mesmo ali, menos onde ele ordenou por outra coluna;
                </li>
                <li>as travas de editar e ocultar valem para todas.</li>
              </ul>
              <p className="mt-2">
                A operação que já passou e não tem mais nada pendente não recebe ação nova nem mudança de texto, prazo,
                etapa ou ordem.
              </p>
            </InfoDica>
          </div>

          {tipoObj && (
            <>
              {/* Cor do tipo: pinta o card na lista de Operações e as etiquetas */}
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    title={`Cor do tipo "${tipoObj.label}"`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                  >
                    <span className="h-3.5 w-3.5 rounded-full ring-1 ring-border" style={{ backgroundColor: tipoObj.color || COR_TIPO_PADRAO }} />
                    <Palette className="h-3.5 w-3.5" /> Cor
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="pointer-events-auto w-56">
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">Cor de “{tipoObj.label}”</p>
                  <div className="mb-3 grid grid-cols-5 gap-2">
                    {CORES_SUGERIDAS.map((c) => (
                      <button
                        key={c} type="button" title={c}
                        onClick={() => rodar(async () => { await updateTipo(tipoObj.key, { color: c }); recarregarTipos(); })}
                        className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110 ${
                          (tipoObj.color || '').toLowerCase() === c.toLowerCase() ? 'ring-2 ring-foreground' : 'ring-1 ring-border'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Outra:
                    <input
                      type="color" value={tipoObj.color || COR_TIPO_PADRAO}
                      onChange={(e) => rodar(async () => { await updateTipo(tipoObj.key, { color: e.target.value }); recarregarTipos(); })}
                      className="h-7 w-12 cursor-pointer rounded border border-border bg-transparent"
                    />
                  </label>
                </PopoverContent>
              </Popover>

              <button
                onClick={() => rodar(async () => { await updateTipo(tipoObj.key, { active: !tipoObj.active }); recarregarTipos(); },
                  tipoObj.active ? 'Tipo desativado (some do dropdown do usuário)' : 'Tipo reativado')}
                title={tipoObj.active ? 'Esconder do dropdown do usuário' : 'Voltar a mostrar para o usuário'}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
              >
                {tipoObj.active ? <><EyeOff className="h-3.5 w-3.5" /> Desativar</> : <><Eye className="h-3.5 w-3.5" /> Ativar</>}
              </button>

              {/* Um botão só: antes havia a lixeira E o texto "Excluir tipo",
                  a mesma ação duas vezes, gastando duas caixas da barra. */}
              <button
                onClick={() => setExcluirTipoAberto(true)}
                title={`Excluir o tipo "${tipoObj.label}" e todo o padrão dele`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Excluir tipo</span>
              </button>

              {!tipoObj.active && (
                <span className="rounded-full bg-muted px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                  Desativado · não aparece para o usuário
                </span>
              )}
            </>
          )}
        </div>
      </BarraFixa>

      {/* Os tipos de degustação saíram do seletor acima: esta linha diz onde
          o checklist deles mora, para o admin não procurar em vão. */}
      {temDegustacao && (
        <p className="mb-4 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted-foreground">
          O checklist das degustações se edita em Ações padrão do Calendário (Relacionamento), na tela
          <Link to="/gerenciar-eventos" className="font-semibold text-primary hover:underline">
            Editar ações de vendas
          </Link>
        </p>
      )}

      {tipoObj && (
        <div className="animate-fade-in space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* `flex-1` no lugar de `w-full`: a busca divide a linha com o
                botão em vez de empurrá-lo para uma faixa só dele. */}
            <CampoBusca
              value={busca} onChange={setBusca}
              placeholder="Buscar etapa ou ação…"
              className="min-w-0 flex-1 sm:max-w-sm"
            />
            {busca.trim() !== '' && (
              <span className="hidden text-xs text-muted-foreground lg:inline">
                {visiveis.length} de {templates.length} {templates.length === 1 ? 'ação' : 'ações'}
              </span>
            )}
            <Button onClick={() => setNovaEtapaAberta(true)} title="Nova etapa" className="shrink-0 px-2.5 sm:ml-auto sm:px-4">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Novo</span>
            </Button>
          </div>

          {blocos.length === 0 && (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              {busca.trim()
                ? 'Nenhuma ação encontrada para essa busca.'
                : 'Este pacote está vazio. Crie a primeira etapa com o botão "Nova etapa". É esta sequência que o usuário recebe pré-montada ao criar uma operação deste tipo.'}
            </p>
          )}

          {/* Blocos por etapa — o mesmo formato que o usuário vê na operação */}
          {blocos.map(([bloco, itens]) => (
            <div key={bloco} className="glass overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2.5">
                <input
                  defaultValue={bloco} maxLength={80}
                  onBlur={(e) => {
                    const novo = e.target.value.trim();
                    if (novo && novo !== bloco) rodar(async () => {
                      await renameBloco(tipoAtivo, bloco, novo);
                      // O banco renomeia a etapa nas operações onde ela ainda tem o nome antigo.
                      invalidarAcoesDeOperacao(qc);
                      // As colunas deste tipo marcadas no bloco passam a valer no nome novo.
                      await renomearEtapaNasColunasDoEvento({ tipoKey: tipoAtivo }, bloco, novo);
                      qc.invalidateQueries({ queryKey: ['acao-colunas'] });
                      recarregar();
                    });
                  }}
                  title="Renomear etapa"
                  className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
                />
                <div className="flex shrink-0 items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() => mover(bloco, -1)}
                      disabled={ordemBlocos.indexOf(bloco) <= 0}
                      title="Mover etapa para cima"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => mover(bloco, 1)}
                      disabled={ordemBlocos.indexOf(bloco) === ordemBlocos.length - 1}
                      title="Mover etapa para baixo"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    onClick={() => adicionarAcao(bloco)}
                    className="inline-flex items-center gap-1 rounded p-1 sm:p-0 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
                  >
                    <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Adicionar ação</span>
                  </button>
                  <button
                    onClick={() => setColunaDlg({ bloco, coluna: null })}
                    title="Nova coluna personalizada neste tipo de evento"
                    className="inline-flex items-center gap-1 rounded p-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80 sm:p-0"
                  >
                    <Columns3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Nova coluna</span>
                  </button>
                  <button
                    onClick={() => setExcluirEtapa(bloco)}
                    title="Excluir etapa inteira"
                    className="p-1 text-destructive/60 transition-colors hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {colunasNoBloco(bloco).length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/20 px-4 py-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">Colunas:</span>
                  {colunasNoBloco(bloco).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setColunaDlg({ bloco, coluna: c })}
                      title={c.todas_etapas ? 'Vale em todos os blocos deste tipo. Clique para editar.' : 'Clique para editar'}
                      className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11.5px] font-medium text-primary transition-colors hover:bg-primary/15"
                    >
                      <Columns3 className="h-3 w-3" />{c.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full min-w-[340px] text-[13px] sm:min-w-[680px] sm:text-sm">
                  <thead>
                    {/* Cada cabeçalho ordena ESTE bloco e grava como a ordem do
                        tipo, que desce para as operações que já existem. A seta
                        é a do último clique neste bloco. */}
                    <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <ThArrastavel id="what_to_do" arrastar={SEM_ARRASTAR} className="px-2 py-2 font-semibold sm:px-4"
                        onOrdenar={() => ordenarBloco(bloco, 'what_to_do')} ordenacao={seta(bloco, 'what_to_do')}>
                        O que fazer
                      </ThArrastavel>
                      <ThArrastavel id="dias" arrastar={SEM_ARRASTAR}
                        className={`${SETA_SO_ATIVA_NO_CELULAR} w-[52px] px-1 py-2 text-center text-[10px] font-semibold sm:w-24 sm:px-4 sm:text-[11px]`}
                        onOrdenar={() => ordenarBloco(bloco, 'dias')} ordenacao={seta(bloco, 'dias')}>
                        <span title="Quantos dias antes do evento esta ação deve estar pronta. Ordenar pela entrega põe primeiro o que vence antes.">Entrega</span>
                      </ThArrastavel>
                      {/* Duas permissões do usuário sobre a ação do método:
                          mexer no texto e tirar do checklist. */}
                      <ThArrastavel id="editable" arrastar={SEM_ARRASTAR}
                        className={`${SETA_SO_ATIVA_NO_CELULAR} w-[48px] px-1 py-2 text-center text-[10px] font-semibold sm:w-24 sm:px-4 sm:text-[11px]`}
                        onOrdenar={() => ordenarBloco(bloco, 'editable')} ordenacao={seta(bloco, 'editable')}>
                        Editar
                      </ThArrastavel>
                      <ThArrastavel id="hideable" arrastar={SEM_ARRASTAR}
                        className={`${SETA_SO_ATIVA_NO_CELULAR} w-[52px] px-1 py-2 text-center text-[10px] font-semibold sm:w-24 sm:px-4 sm:text-[11px]`}
                        onOrdenar={() => ordenarBloco(bloco, 'hideable')} ordenacao={seta(bloco, 'hideable')}>
                        Ocultar
                      </ThArrastavel>
                      {/* Duplicar e excluir: dois ícones lado a lado. */}
                      <th className="w-16 px-0 py-2 text-right sm:w-24 sm:px-4" />
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((t) => (
                      <tr key={t.id} className="border-b border-border/60 last:border-0 hover:bg-primary/[0.03]">
                        <td className="px-2 py-1 sm:px-4 sm:py-1.5">
                          <input
                            value={t.what_to_do} maxLength={200}
                            onChange={(e) => mudar(t, 'what_to_do', e.target.value)}
                            onBlur={() => { void voltarTextoSeVazio(t); }}
                            placeholder="Insira a ação padrão…"
                            className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground placeholder:text-muted-foreground/40 transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none"
                          />
                        </td>
                        <td className="px-1 py-1 text-center sm:px-4 sm:py-1.5">
                          <input
                            type="number" min={0} value={t.days_to_delivery ?? ''}
                            onFocus={() => { prazoAoEntrar.current[t.id] = t.days_to_delivery; }}
                            onChange={(e) => mudar(t, 'days_to_delivery', e.target.value === '' ? null : Number(e.target.value))}
                            onBlur={() => levarPeloPrazo(t.id)}
                            className="w-11 rounded-md border border-transparent bg-transparent px-0.5 py-1 text-center text-[13px] text-foreground transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none sm:w-16 sm:px-1 sm:text-sm"
                          />
                        </td>
                        <td className="px-1 py-1 text-center sm:px-4 sm:py-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-1.5" title={t.editable ? 'O buffet pode editar o texto desta ação' : 'Texto travado pelo método'}>
                            <Switch checked={t.editable} onCheckedChange={(v) => alternarEditavel(t, v)} className="scale-75 data-[state=checked]:bg-success sm:scale-90" />
                            {t.editable
                              ? <LockOpen className="hidden h-3.5 w-3.5 text-success sm:block" />
                              : <Lock className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />}
                          </label>
                        </td>
                        {/* "Ocultar" é SUBORDINADO a "Editar": ação travada não
                            sai do checklist, então o interruptor fica desligado
                            e sem clique. */}
                        <td className="px-1 py-1 text-center sm:px-4 sm:py-1.5">
                          <label className={`inline-flex items-center gap-1.5 ${t.editable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
                            title={!t.editable ? 'Ação travada: o buffet não pode ocultar' : t.hideable ? 'O buffet pode ocultar esta ação' : 'Ação obrigatória: o buffet não pode ocultar'}>
                            <Switch checked={t.editable && t.hideable} disabled={!t.editable}
                              onCheckedChange={(v) => alternarOcultavel(t, v)} className="scale-75 data-[state=checked]:bg-success sm:scale-90" />
                            {t.editable && t.hideable
                              ? <LockOpen className="hidden h-3.5 w-3.5 text-success sm:block" />
                              : <Lock className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />}
                          </label>
                        </td>
                        <td className="px-0 py-1 text-right sm:px-4 sm:py-1.5">
                          <div className="flex items-center justify-end">
                            {/* A linha sem texto não tem o que duplicar (ver duplicar-acao.ts). */}
                            {podeDuplicar(t.what_to_do) && (
                              <BotaoDuplicarAcao onClick={() => { void duplicarAcao(t); }} disabled={duplicando.has(t.id)} />
                            )}
                            <button onClick={() => setExcluirTpl(t)} title="Excluir ação padrão"
                              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      <InputDialog
        open={novaEtapaAberta} onOpenChange={setNovaEtapaAberta}
        title="Nova etapa"
        placeholder='Ex.: "Comercial", "Pré-produção", "Dia do evento"'
        onConfirm={criarEtapa}
      />
      {tipoAtivo && (
        <ColunasPersonalizadasDialog
          aberto={!!colunaDlg}
          onFechar={() => setColunaDlg(null)}
          evento={eventoDaColuna}
          blocoInicial={colunaDlg?.bloco ?? null}
          colunaInicial={colunaDlg?.coluna ?? null}
        />
      )}
      <ConfirmDialog
        open={excluirTipoAberto} onOpenChange={setExcluirTipoAberto}
        title="Excluir tipo de evento"
        description={`"${tipoObj?.label ?? ''}" e todo o padrão dele serão excluídos. Se houver operações desse tipo, a exclusão é bloqueada. Nesse caso, desative.`}
        confirmLabel="Excluir"
        onConfirm={() => rodar(async () => { await deleteTipo(tipoObj!.key); setTipoSel(''); recarregarTipos(); }, 'Tipo excluído')}
      />
      <ConfirmDialog
        open={!!excluirEtapa} onOpenChange={(o) => { if (!o) setExcluirEtapa(null); }}
        title="Excluir etapa"
        description={textoExcluirEtapa(etapaNaConfirmacao ?? '')}
        confirmLabel="Excluir"
        destrutiva
        onConfirm={() => rodar(async () => {
          await deleteBloco(tipoAtivo, excluirEtapa!);
          setExcluirEtapa(null);
          recarregar();
          invalidarAcoesDeOperacao(qc);
        }, 'Etapa excluída')}
      />
      <ConfirmDialog
        open={!!excluirTpl} onOpenChange={(o) => { if (!o) setExcluirTpl(null); }}
        title="Excluir ação padrão"
        description={textoExcluirAcao(tplNaConfirmacao?.what_to_do ?? '')}
        confirmLabel="Excluir"
        destrutiva
        onConfirm={() => rodar(async () => {
          await deleteTemplate(excluirTpl!.id);
          setExcluirTpl(null);
          recarregar();
          invalidarAcoesDeOperacao(qc);
        })}
      />
    </div>
  );
}
