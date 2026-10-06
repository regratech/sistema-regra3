// Configurações, Grupos de acesso, Ofertas: todas as ofertas vendidas, com o
// vencimento, os dias até vencer e o grupo de acesso de cada uma, editáveis na
// própria linha. A data inicial chegou a existir e saiu no mesmo dia, a pedido
// do dono; no lugar dela a lista ordena pelas datas de venda que já existem.
//
// PEDIDO DO DONO (15/09/2026). As datas não vêm das plataformas (nem o Guru nem
// a Kirvano têm data de oferta, pesquisado no mesmo dia), então são digitadas
// aqui. E o VENCIMENTO CORTA O ACESSO: todo mundo que comprou a oferta tem
// acesso até o fim do dia do vencimento, não importa quando comprou.
//
// GRAVA NA HORA (pedido do dono em 16/09/2026: "ao colocar a data já deve
// valer"). Escolher a data ou o grupo grava sem botão Salvar. Antes de gravar, o
// banco calcula a prévia com a mesma fórmula da gravação; se alguém que tem
// acesso HOJE perderia ou teria o acesso encurtado, ou se a data escolhida já
// passou, abre a confirmação com os números (`pedeConfirmacao`). Todo o resto
// grava direto, e o aviso de "salvo" traz o Desfazer. Nenhum recado nasce em
// cima da tabela: aviso e confirmação flutuam, e a lista fica parada enquanto
// se edita. A regra e a gravação estão na migração 20260915210000.
//
// A lista junta as VENDAS com as ofertas cadastradas que ainda não venderam
// (guru_ofertas_do_catalogo, migração 20261005200000). Pedido do dono em
// 05/10/2026: escolher o grupo e o vencimento ANTES de abrir as vendas. As do
// Guru chegam pela busca na API (Edge Function guru-ofertas, sozinha de tempos
// em tempos e no botão Atualizar ofertas); as do Kirvano, que não tem API de
// ofertas, pelo link do checkout (Adicionar oferta do Kirvano). A oferta sem
// venda criada há pouco ganha o selo "Nova" e vai para o topo. Gravar grupo ou
// vencimento numa oferta sem venda é a mesma gravação de sempre: a linha já
// existe em guru_ofertas.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import {
  AlertTriangle, Ban, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp, Clock, ExternalLink, Loader2,
  Plus, Trash2,
} from 'lucide-react';
import CampoBusca from '@/components/CampoBusca';
import CampoData from '@/components/CampoData';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica from '@/components/InfoDica';
import Selecao from '@/components/Selecao';
import BotaoAtualizarOfertas from '@/components/admin/BotaoAtualizarOfertas';
import GrupoPicker from '@/components/admin/GrupoPicker';
import OfertaKirvanoDialog from '@/components/admin/OfertaKirvanoDialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { listarGrupos, type GrupoAcesso } from '@/lib/permissoes';
import {
  erroDaOfertaKirvano, listarOfertasDoCatalogo, nomeDaOrigem, OPCOES_ORIGEM, processarVendasParadas,
  removerOfertaKirvano, salvarOferta, type OfertaDoCatalogo, type PreviaDaOferta,
} from '@/lib/guru-admin';
import {
  DIAS_DE_AVISO, DIAS_DE_OFERTA_NOVA, DIAS_DE_OFERTA_RECENTE, diaEmSP, diaNaTela, diasParaVencer, ehOfertaNova, hojeEmSP, ordenarOfertas,
  pedeConfirmacao, semNenhumaVenda, situacaoDaOferta, vendeuDepoisDoVencimento, type OrdemDasOfertas,
} from '@/lib/ofertas';

const POR_PAGINA = 50;
const SEM_OFERTAS: OfertaDoCatalogo[] = [];
const SEM_GRUPOS: GrupoAcesso[] = [];
const CHAVE_CATALOGO = ['guru-ofertas-catalogo'];

/** O que a linha grava. */
export interface CamposDaOferta {
  group_id: string | null;
  data_vencimento: string | null;
}

const camposGravados = (o: OfertaDoCatalogo): CamposDaOferta => ({
  group_id: o.group_id ?? null,
  data_vencimento: o.data_vencimento ?? null,
});

const iguais = (a: CamposDaOferta, b: CamposDaOferta) =>
  a.group_id === b.group_id && a.data_vencimento === b.data_vencimento;

const nomeDaOferta = (o: OfertaDoCatalogo) =>
  (o.nome || o.produto_nome || o.oferta_id).replace(/\s+/g, ' ').trim();

const diaCurto = (iso: string | null | undefined) => {
  if (!iso) return '';
  try { return format(parseISO(iso), 'dd/MM/yy'); } catch { return ''; }
};

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Frase do banco com ponto final, para não emendar na frase seguinte. */
const comPonto = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

const mensagemDoErro = (e: unknown) => {
  const erro = e as { code?: string; message?: string } | null;
  if (erro?.code === 'PGRST202') {
    return 'A gravação de ofertas ainda não está disponível: falta aplicar no banco a atualização das ofertas.';
  }
  return `Não foi possível gravar a oferta${erro?.message ? `: ${comPonto(erro.message)}` : '.'}`;
};

/** A ordem da lista: a coluna e se está no sentido contrário ao natural. */
interface Ordem {
  campo: OrdemDasOfertas;
  invertida: boolean;
}

// As três ordens do título "Oferta". Nas vendidas, as datas são as de VENDA: a
// primeira venda paga é o melhor retrato de quando a oferta começou a valer.
// Na sem venda vale a data de criação (Guru) ou de entrada aqui (Kirvano) e a
// nova vai para o topo em "Lançadas por último" (ordenarOfertas).
const ORDENS_DA_OFERTA: Array<{ value: OrdemDasOfertas; label: string; rotuloCurto: string }> = [
  { value: 'lancamento', label: 'Lançadas por último', rotuloCurto: 'Lançadas' },
  { value: 'ultima_venda', label: 'Vendidas por último', rotuloCurto: 'Vendidas' },
  { value: 'nome', label: 'Nome de A a Z', rotuloCurto: 'Nome' },
];

// O seletor do celular, onde não há cabeçalho: as mesmas ordens dos títulos,
// com o sentido no nome. O valor junta a coluna e o sentido. O rótulo curto é
// o que cabe no botão em meia tela; a lista aberta mostra o nome inteiro.
const OPCOES_ORDEM = [
  ...ORDENS_DA_OFERTA,
  { value: 'vencimento', label: 'Vencimento mais próximo', rotuloCurto: 'Vence antes' },
  { value: 'vencimento:invertida', label: 'Vencimento mais distante', rotuloCurto: 'Vence depois' },
  { value: 'grupo', label: 'Grupo de A a Z', rotuloCurto: 'Grupo A a Z' },
  { value: 'grupo:invertida', label: 'Grupo de Z a A', rotuloCurto: 'Grupo Z a A' },
];
const valorDaOrdem = (o: Ordem) => (o.invertida ? `${o.campo}:invertida` : o.campo);
const ordemDoValor = (v: string): Ordem => {
  const [campo, sentido] = v.split(':');
  return { campo: campo as OrdemDasOfertas, invertida: sentido === 'invertida' };
};

/**
 * Título de coluna que ordena no clique; o segundo clique inverte. O `uppercase`
 * vai no botão porque o reset do Tailwind tira a caixa alta herdada dele, e o
 * título ficava diferente dos outros.
 */
function TituloQueOrdena({
  rotulo, ativo, invertida, onClick, title, className,
}: {
  rotulo: string;
  ativo: boolean;
  invertida: boolean;
  onClick: () => void;
  title: string;
  className?: string;
}) {
  const Seta = !ativo ? ChevronsUpDown : invertida ? ChevronDown : ChevronUp;
  return (
    <button type="button" onClick={onClick} title={title}
      className={cn('inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-foreground',
        ativo && 'text-foreground', className)}>
      {rotulo}
      <Seta className={cn('h-3 w-3 shrink-0', ativo ? 'opacity-100' : 'opacity-35')} />
    </button>
  );
}

/**
 * Um recado da linha em forma de ícone. A frase vai no `title` (mouse) e no
 * popover (clique e toque), e é o nome do botão para leitor de tela.
 */
function Sinal({
  icone: Icone, cor, children,
}: {
  icone: React.ComponentType<{ className?: string }>;
  cor: string;
  children: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={children} title={children}
          className={cn('inline-flex h-4 w-4 items-center justify-center rounded-full transition-opacity hover:opacity-80',
            'focus:outline-none focus:ring-2 focus:ring-primary/30', cor)}>
          <Icone className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start"
        className="pointer-events-auto w-72 max-w-[calc(100vw-2rem)] p-3 text-[12.5px] leading-relaxed text-foreground">
        {children}
      </PopoverContent>
    </Popover>
  );
}

const OPCOES_SITUACAO = [
  { value: 'sem_grupo', label: 'Sem grupo' },
  { value: 'sem_vencimento', label: 'Sem vencimento' },
  { value: 'vence_em_breve', label: `Vence em até ${DIAS_DE_AVISO} dias` },
  { value: 'vencida', label: 'Vencida' },
  { value: 'vendeu_depois', label: 'Vendeu depois de vencer' },
  { value: 'sem_vendas', label: 'Sem vendas' },
];

// Colunas do `lg` para cima: oferta, vencimento, dias, grupo e o sinal de
// "gravando". Até lá, cartão com os campos um embaixo do outro: com a barra
// lateral só no `lg`, entre 768 e ~900px a coluna do nome ficava com 12px e
// quebrava letra a letra. 176px cabem o campo de data inteiro ("30/09/2026" com
// o ícone e a seta) e 136px o título "Dias até vencer" com a seta, numa linha.
const COLUNAS = 'lg:grid-cols-[minmax(0,1fr)_176px_136px_220px_16px]';

/** Uma mudança esperando a confirmação: a oferta como estava, o novo e a prévia. */
interface Pendente {
  oferta: OfertaDoCatalogo;
  campos: CamposDaOferta;
  previa: PreviaDaOferta;
}

export default function OfertasDosGrupos() {
  const qc = useQueryClient();
  const hoje = hojeEmSP();

  // Sempre fresco ao abrir: o diálogo de grupo e esta tabela gravam as mesmas
  // ofertas, e uma lista velha aqui mostraria o grupo de antes.
  const { data: catalogo = SEM_OFERTAS, isLoading, isError, error, errorUpdatedAt } = useQuery({
    queryKey: CHAVE_CATALOGO,
    queryFn: listarOfertasDoCatalogo,
    refetchOnMount: 'always',
  });
  const { data: grupos = SEM_GRUPOS } = useQuery({ queryKey: ['access-groups'], queryFn: listarGrupos });

  const [busca, setBusca] = useState('');
  const [origem, setOrigem] = useState<string[]>([]);
  const [grupoFiltro, setGrupoFiltro] = useState<string[]>([]);
  const [situacao, setSituacao] = useState<string[]>([]);
  const [pagina, setPagina] = useState(0);
  const [ordem, setOrdem] = useState<Ordem>({ campo: 'lancamento', invertida: false });
  /**
   * O que a linha mostra enquanto grava ou espera a confirmação. Sai quando a
   * gravação termina (a lista já tem o novo) ou quando ela falha ou é cancelada
   * (a linha volta ao gravado).
   */
  const [emCurso, setEmCurso] = useState<Record<string, CamposDaOferta>>({});
  // O mesmo, síncrono: dois cliques seguidos na mesma linha não podem abrir
  // duas gravações antes de o estado acima atualizar.
  const ocupadas = useRef(new Set<string>());
  /** A gravação em curso de cada linha, para o Desfazer esperar por ela. */
  const operacoes = useRef(new Map<string, Promise<void>>());
  const [confirmar, setConfirmar] = useState<Pendente | null>(null);
  // Síncrono também: duas prévias que voltam quase juntas não podem abrir duas
  // confirmações (a segunda tomava o lugar da primeira e a linha dela ficava
  // presa em "gravando").
  const confirmacaoAberta = useRef<string | null>(null);
  const [gravandoConfirmada, setGravandoConfirmada] = useState(false);
  /**
   * A lista fica PARADA enquanto se edita: sem isto, com o filtro "Sem
   * vencimento" ou a ordem por vencimento, a linha recém-gravada sumia ou
   * pulava e o clique seguinte caía na oferta de baixo. Mexer em filtro, busca
   * ou ordem solta a lista.
   */
  const [congelada, setCongelada] = useState<string[] | null>(null);
  const [kirvanoAberto, setKirvanoAberto] = useState(false);
  /** A oferta do Kirvano esperando a confirmação para sair da lista. */
  const [remover, setRemover] = useState<OfertaDoCatalogo | null>(null);
  const [removendo, setRemovendo] = useState(false);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  // Releitura que falha com a lista na tela: avisa por cima, sem empurrar nada.
  useEffect(() => {
    if (errorUpdatedAt && catalogo.length) toast.error('Não foi possível atualizar a lista de ofertas.');
    // Só quando um erro novo chega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorUpdatedAt]);

  const nomeDoGrupo = (id: string | null) =>
    id ? grupos.find((g) => g.id === id)?.name ?? (grupos.length ? 'grupo removido' : '') : '';

  const filtrada = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return ordenarOfertas(catalogo.filter((o) => {
      if (termo && !`${o.nome ?? ''} ${o.produto_nome ?? ''} ${o.oferta_id}`.toLowerCase().includes(termo)) return false;
      if (origem.length && !origem.includes(o.origem ?? '')) return false;
      if (grupoFiltro.length && !grupoFiltro.includes(o.group_id ?? 'sem')) return false;
      if (situacao.length) {
        const s = situacaoDaOferta(o.data_vencimento, hoje);
        const bate = situacao.some((f) =>
          (f === 'sem_grupo' && !o.group_id)
          || (f === 'vendeu_depois' && vendeuDepoisDoVencimento(o.data_vencimento, o.ultima_venda_paga))
          || (f === 'sem_vendas' && semNenhumaVenda(o))
          || f === s);
        if (!bate) return false;
      }
      return true;
    }), ordem.campo, hoje, {
      invertida: ordem.invertida,
      nomeDoGrupo: (id) => grupos.find((g) => g.id === id)?.name ?? '',
    });
  }, [catalogo, busca, origem, grupoFiltro, situacao, hoje, ordem, grupos]);

  const visiveis = useMemo(() => {
    if (!congelada) return filtrada;
    const porId = new Map(catalogo.map((o) => [o.oferta_id, o]));
    return congelada.map((id) => porId.get(id)).filter((o): o is OfertaDoCatalogo => !!o);
  }, [congelada, filtrada, catalogo]);

  const ultima = Math.max(0, Math.ceil(visiveis.length / POR_PAGINA) - 1);
  const paginaAtual = Math.min(pagina, ultima);
  const linhas = visiveis.slice(paginaAtual * POR_PAGINA, (paginaAtual + 1) * POR_PAGINA);

  const soltar = (id: string) => {
    ocupadas.current.delete(id);
    setEmCurso((m) => { const resto = { ...m }; delete resto[id]; return resto; });
  };

  const fecharConfirmacao = (id: string) => {
    if (confirmacaoAberta.current === id) confirmacaoAberta.current = null;
    setConfirmar((atual) => (atual?.oferta.oferta_id === id ? null : atual));
  };

  /** A oferta como está na lista agora (o Desfazer parte dela, não da antiga). */
  const ofertaAtual = (id: string) =>
    qc.getQueryData<OfertaDoCatalogo[]>(CHAVE_CATALOGO)?.find((x) => x.oferta_id === id);

  /** Grava de verdade e avisa, com o Desfazer. Lança se o banco recusar. */
  const gravar = async (o: OfertaDoCatalogo, campos: CamposDaOferta) => {
    const id = o.oferta_id;
    const antes = camposGravados(o);
    let r: PreviaDaOferta;
    try {
      r = await salvarOferta(id, campos, false);
    } catch (e) {
      // A resposta pode ter se perdido DEPOIS de o banco gravar: relê a lista
      // para a linha não ficar mostrando o valor velho.
      qc.invalidateQueries({ queryKey: CHAVE_CATALOGO });
      throw e;
    }
    // A linha mostra o gravado na hora, sem esperar a lista inteira voltar.
    qc.setQueryData<OfertaDoCatalogo[]>(CHAVE_CATALOGO, (lista) =>
      (lista ?? []).map((x) => (x.oferta_id === id ? { ...x, ...campos } : x)));
    soltar(id);

    const frases: string[] = [];
    if (campos.data_vencimento !== antes.data_vencimento) {
      frases.push(campos.data_vencimento
        ? `Vencimento salvo: ${diaNaTela(campos.data_vencimento)}.`
        : 'Vencimento removido.');
    }
    if (campos.group_id !== antes.group_id) {
      frases.push(campos.group_id
        ? `Grupo salvo: ${nomeDoGrupo(campos.group_id) || 'grupo escolhido'}.`
        : 'Grupo removido.');
    }
    const recalculadas = r.resultado?.contas_sincronizadas ?? 0;
    if (recalculadas === 1) frases.push('1 conta teve o acesso recalculado.');
    else if (recalculadas > 1) frases.push(`${recalculadas} contas tiveram o acesso recalculado.`);
    const reenfileiradas = r.reenfileiradas ?? 0;
    if (reenfileiradas === 1) frases.push('1 venda parada voltou para a fila.');
    else if (reenfileiradas > 1) frases.push(`${reenfileiradas} vendas paradas voltaram para a fila.`);
    const mudou = (Object.keys(antes) as Array<keyof CamposDaOferta>).filter((k) => campos[k] !== antes[k]);
    const nome = nomeDaOferta(o);
    toast.success(frases.join(' '), {
      description: nome,
      action: { label: 'Desfazer', onClick: () => { void desfazer(id, mudou, antes, campos, nome); } },
    });

    // A venda que voltou para a fila só anda quando o processador roda. Não há
    // rotina periódica: sem este empurrão ela esperaria a próxima venda chegar.
    // Não trava a linha (o lote pode levar alguns segundos) e a gravação já
    // valeu, então a falha aqui é só um aviso.
    if (reenfileiradas > 0) {
      void processarVendasParadas().then((p) => {
        if (p.ok) {
          // O lote cria contas e dá grupos: as listas de usuários e de
          // clientes precisam reler. A de Configurações, Usuários (contas e
          // equipes) também: a AdminPage continua montada ao trocar de aba e
          // não relê no foco, então a conta nova só apareceria recarregando.
          qc.invalidateQueries({ queryKey: ['user-access-groups'] });
          qc.invalidateQueries({ queryKey: ['guru-clientes-ofertas'] });
          qc.invalidateQueries({ queryKey: ['admin-owners'] });
          qc.invalidateQueries({ queryKey: ['admin-all-members'] });
          return;
        }
        // Não promete liberar: a venda volta a ser conferida, e só é liberada
        // se a oferta dela tiver grupo e estiver no prazo.
        toast.warning(
          `Não foi possível processar agora: ${reenfileiradas === 1 ? 'a venda desta oferta será conferida' : 'as vendas desta oferta serão conferidas'} de novo quando chegar a próxima venda.`,
          { description: p.erro },
        );
      });
    }

    // Tudo o que mostra oferta, grupo ou acesso precisa reler.
    qc.invalidateQueries({ queryKey: CHAVE_CATALOGO });
    qc.invalidateQueries({ queryKey: ['user-access-groups'] });
    qc.invalidateQueries({ queryKey: ['acesso'] });
  };

  /**
   * Volta os campos que uma gravação mudou, e SÓ os que ainda estão como ela
   * deixou: um Desfazer de um aviso antigo não apaga o que foi feito depois.
   */
  const desfazer = async (
    id: string, mudou: Array<keyof CamposDaOferta>, antes: CamposDaOferta, depois: CamposDaOferta, nome: string,
  ) => {
    if (!montado.current) {
      toast.info('Para desfazer, abra de novo Grupos de acesso, Ofertas e mude a oferta por lá.', { description: nome });
      return;
    }
    // Uma gravação da mesma linha em curso: espera ela terminar.
    await operacoes.current.get(id);
    const atual = ofertaAtual(id);
    if (!atual) return;
    if (ocupadas.current.has(id)) {
      toast.info('Espere a mudança desta oferta terminar para desfazer.', { description: nome });
      return;
    }
    const agora = camposGravados(atual);
    const volta = { ...agora };
    const voltam = mudou.filter((k) => agora[k] === depois[k]);
    if (!voltam.length) {
      toast.info('Nada para desfazer: a oferta mudou de novo depois disso.', { description: nome });
      return;
    }
    voltam.forEach((k) => { volta[k] = antes[k]; });
    await aplicarRef.current(atual, volta);
  };

  /**
   * A mudança de uma linha: prévia no banco e, se ninguém perde acesso, grava
   * na hora. Se alguém perde, abre a confirmação com os números.
   */
  const aplicar = (o: OfertaDoCatalogo, campos: CamposDaOferta): Promise<void> => {
    const id = o.oferta_id;
    const esperado = camposGravados(o);
    if (iguais(campos, esperado) || ocupadas.current.has(id)) return Promise.resolve();
    ocupadas.current.add(id);
    setEmCurso((m) => ({ ...m, [id]: campos }));
    const idsVisiveis = visiveis.map((x) => x.oferta_id);
    setCongelada((atual) => atual ?? idsVisiveis);
    const nome = nomeDaOferta(o);

    const operacao = (async () => {
      try {
        const previa = await salvarOferta(id, campos, true);
        // A prévia compara com o que está NO BANCO. Se ela vê uma mudança que a
        // tela não pediu, a linha estava velha (outra tela gravou a oferta):
        // gravar agora desfaria aquilo em silêncio.
        if (previa.muda_grupo !== (campos.group_id !== esperado.group_id)
            || previa.muda_vencimento !== (campos.data_vencimento !== esperado.data_vencimento)) {
          soltar(id);
          qc.invalidateQueries({ queryKey: CHAVE_CATALOGO });
          toast.warning('Esta oferta tinha mudado em outra tela. A lista foi atualizada: confira e faça a mudança de novo.',
            { description: nome });
          return;
        }
        if (pedeConfirmacao(previa)) {
          if (!montado.current) {
            soltar(id);
            toast.warning('A mudança não foi gravada: ela precisava de confirmação e a tela foi fechada.', { description: nome });
            return;
          }
          if (confirmacaoAberta.current) {
            soltar(id);
            toast.warning('Outra mudança está esperando confirmação. Termine aquela e faça esta de novo.', { description: nome });
            return;
          }
          confirmacaoAberta.current = id;
          setConfirmar({ oferta: o, campos, previa });
          return;
        }
        await gravar(o, campos);
      } catch (e) {
        toast.error(mensagemDoErro(e), { description: nome });
        soltar(id);
      }
    })();
    operacoes.current.set(id, operacao);
    void operacao.finally(() => {
      if (operacoes.current.get(id) === operacao) operacoes.current.delete(id);
    });
    return operacao;
  };
  // O Desfazer mora num aviso que vive mais que esta renderização: ele chama
  // sempre a versão mais nova, com a lista e os filtros de agora.
  const aplicarRef = useRef(aplicar);
  aplicarRef.current = aplicar;

  const cancelarConfirmacao = () => {
    if (!confirmar || gravandoConfirmada) return;
    const id = confirmar.oferta.oferta_id;
    soltar(id);
    fecharConfirmacao(id);
  };

  const gravarConfirmada = async () => {
    const alvo = confirmar;
    if (!alvo || gravandoConfirmada) return;
    const id = alvo.oferta.oferta_id;
    setGravandoConfirmada(true);
    try {
      await gravar(alvo.oferta, alvo.campos);
      fecharConfirmacao(id);
    } catch (e) {
      // A caixa continua aberta: dá para tentar de novo ou cancelar.
      toast.error(mensagemDoErro(e), { description: nomeDaOferta(alvo.oferta) });
    } finally {
      setGravandoConfirmada(false);
    }
  };

  /**
   * Tira da lista a oferta do Kirvano adicionada pelo link e ainda sem venda.
   * O banco confere de novo (só a de fonte 'manual', sem venda e sem direito) e
   * apaga a linha, com o grupo e o vencimento dela. A caixa fica aberta com
   * "Removendo…" até o banco responder.
   */
  const confirmarRemocao = async () => {
    const alvo = remover;
    if (!alvo || removendo) return;
    const nome = nomeDaOferta(alvo);
    setRemovendo(true);
    try {
      await removerOfertaKirvano(alvo.oferta_id);
      // A linha sai na hora, sem esperar a lista inteira voltar.
      qc.setQueryData<OfertaDoCatalogo[]>(CHAVE_CATALOGO, (lista) =>
        (lista ?? []).filter((x) => x.oferta_id !== alvo.oferta_id));
      toast.success('Oferta removida.', { description: nome });
      qc.invalidateQueries({ queryKey: CHAVE_CATALOGO });
      if (montado.current) setRemover(null);
    } catch (e) {
      toast.error(erroDaOfertaKirvano(e, 'remover'), { description: nome });
    } finally {
      if (montado.current) setRemovendo(false);
    }
  };

  /**
   * Oferta nova chegou (Atualizar ofertas ou Adicionar oferta do Kirvano):
   * solta a lista parada durante a edição e volta para a primeira página, onde
   * a nova fica (no topo de "Lançadas por último"). Sem isso a lista parada
   * escondia a oferta que o aviso acabava de anunciar.
   */
  const soltarLista = () => { setCongelada(null); setPagina(0); };

  // Mexer em filtro, busca ou ordem solta a lista parada durante a edição.
  const filtrar =(set: (v: string[]) => void) => (v: string[]) => { set(v); setPagina(0); setCongelada(null); };
  const mudarOrdem = (nova: Ordem) => { setOrdem(nova); setPagina(0); setCongelada(null); };
  /** Clique num título: a mesma coluna inverte, outra coluna começa no sentido natural. */
  const ordenarPor = (campo: OrdemDasOfertas) =>
    mudarOrdem({ campo, invertida: ordem.campo === campo ? !ordem.invertida : false });
  const ordemDaOferta = ORDENS_DA_OFERTA.some((o) => o.value === ordem.campo);

  return (
    <div className="flex flex-col gap-3">
      {/* Celular: busca na linha dela e os filtros embaixo, dois por linha. */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <CampoBusca
          value={busca}
          onChange={(v) => { setBusca(v); setPagina(0); setCongelada(null); }}
          placeholder="Buscar oferta ou produto..."
          className="col-span-2 sm:w-72"
        />
        <FiltroDropdown
          opcoes={OPCOES_ORIGEM}
          valores={origem}
          onChange={filtrar((v) => setOrigem(v.slice(-1)))}
          rotuloTodos="Origem"
          title="Filtrar pela plataforma da oferta"
          className="sm:w-32"
        />
        <FiltroDropdown
          opcoes={[{ value: 'sem', label: 'Sem grupo' }, ...grupos.map((g) => ({ value: g.id, label: g.name }))]}
          valores={grupoFiltro}
          onChange={filtrar(setGrupoFiltro)}
          multi
          rotuloTodos="Todos os grupos"
          rotuloTodosCurto="Grupos"
          title="Filtrar pelo grupo de acesso da oferta"
          className="sm:w-48"
        />
        <FiltroDropdown
          opcoes={OPCOES_SITUACAO}
          valores={situacao}
          onChange={filtrar(setSituacao)}
          multi
          rotuloTodos="Todas as situações"
          rotuloTodosCurto="Situação"
          title="Filtrar pelo vencimento, pelo grupo e pelas vendas"
          className="sm:w-52"
        />
        {/* Só no celular: do lg para cima quem ordena são os títulos das
            colunas (pedido do dono em 16/09/2026), e um seletor a mais seria
            uma segunda forma de fazer a mesma coisa. */}
        <Selecao
          value={valorDaOrdem(ordem)}
          onChange={(v) => mudarOrdem(ordemDoValor(v))}
          options={OPCOES_ORDEM}
          title="Ordenar as ofertas"
          curtoNoCelular
          className="min-w-0 text-sm font-medium sm:w-56 lg:hidden"
        />
        <span className="col-span-2 flex items-center gap-1.5 whitespace-nowrap text-[12.5px] tabular-nums text-muted-foreground sm:ml-auto">
          {visiveis.length.toLocaleString('pt-BR')} de {catalogo.length.toLocaleString('pt-BR')} ofertas
          <InfoDica compacto rotulo="Como funciona o vencimento das ofertas">
            As plataformas não informam o vencimento da oferta, então ele é definido aqui. O vencimento vale
            para todo mundo que comprou a oferta, não importa quando comprou: o acesso que ela dá vale até o fim
            desse dia e acaba depois dele. Sem vencimento, o acesso não vence. Quem também tem o grupo por prazo manual continua com ele.
            Escolher a data ou o grupo já grava. Quem já tem acesso por essa oferta tem o prazo recalculado
            e as vendas que estavam paradas por falta de grupo ou por vencimento voltam para a fila e são
            processadas em seguida. Se alguém que tem acesso
            hoje fosse perder o acesso ou ficar com ele mais curto, ou se a data escolhida já passou, o sistema
            mostra quantas pessoas são afetadas e pede confirmação antes. Nenhum e-mail é enviado. Lançadas por último ordena pela primeira venda paga
            de cada oferta. Na oferta sem vendas vale a data de criação ou da última alteração no Guru (no Kirvano,
            a data em que ela foi adicionada).
          </InfoDica>
        </span>
        {/* No celular, um botão em cada coluna; do sm para cima, na mesma
            linha, depois do contador. Os dois soltam a lista parada durante a
            edição: a oferta que acabou de entrar precisa aparecer. */}
        <BotaoAtualizarOfertas onAtualizou={soltarLista} />
        <div className="flex min-w-0 items-center gap-1.5">
          <Button
            variant="outline" size="sm"
            onClick={() => setKirvanoAberto(true)}
            title="Cole o link do checkout do Kirvano para a oferta aparecer aqui antes da primeira venda."
            aria-label="Adicionar oferta do Kirvano"
            className="h-10 min-w-0 flex-1 gap-2 sm:flex-none"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Adicionar oferta do Kirvano</span>
            <span className="truncate sm:hidden">Oferta do Kirvano</span>
          </Button>
          {/* De onde vêm as ofertas fica junto dos dois botões que as trazem;
              o vencimento fica no contador. O corte das antigas é do banco: a
              frase só repete o número dele. */}
          <InfoDica compacto rotulo="Como as ofertas entram na lista">
            As ofertas do Guru aparecem aqui assim que são criadas, antes da primeira venda: o sistema busca as
            novas a cada 10 minutos e o botão Atualizar ofertas busca na hora. O Kirvano não tem essa
            busca: use Adicionar oferta do Kirvano e cole o link do checkout. Oferta sem vendas criada nos
            últimos {DIAS_DE_OFERTA_NOVA} dias (ou alterada no Guru nesse prazo) fica no topo com o selo Nova.
            Oferta sem vendas desativada no Guru, ou que não foi criada nem alterada no Guru nos
            últimos {DIAS_DE_OFERTA_RECENTE} dias, sai da lista, a não ser que já tenha grupo ou vencimento.
          </InfoDica>
        </div>
      </div>

      {isLoading && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {/* Só sem lista: com a lista na tela, o erro de uma releitura vira aviso
          flutuante (efeito acima) e não empurra a tabela. */}
      {isError && !catalogo.length && (
        <p className="py-6 text-sm text-destructive">
          {(error as Error)?.message || 'Não foi possível carregar as ofertas.'}
        </p>
      )}
      {!isLoading && !isError && !visiveis.length && (
        <p className="py-6 text-sm text-muted-foreground">
          {catalogo.length ? 'Nenhuma oferta com esse filtro.' : 'Nenhuma oferta ainda.'}
        </p>
      )}

      {!!linhas.length && (
        <div className="rounded-xl border border-border">
          {/* Cabeçalho só do `lg` para cima. Antes disso cada oferta vira um
              cartão com os campos rotulados, sem rolagem para o lado. */}
          <div className={cn('hidden items-center gap-3 whitespace-nowrap border-b border-border bg-muted/50 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground lg:grid', COLUNAS)}>
            {/* "Oferta" tem três ordens (lançamento, venda e nome): abre menu. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" title="Ordenar pela oferta"
                  className={cn('inline-flex items-center gap-1 justify-self-start uppercase tracking-wider transition-colors hover:text-foreground',
                    ordemDaOferta && 'text-foreground')}>
                  Oferta
                  <ChevronDown className={cn('h-3 w-3 shrink-0', ordemDaOferta ? 'opacity-100' : 'opacity-35')} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-[190px]">
                {ORDENS_DA_OFERTA.map((o) => (
                  <DropdownMenuCheckboxItem key={o.value} checked={ordem.campo === o.value}
                    onCheckedChange={() => mudarOrdem({ campo: o.value, invertida: false })}>
                    {o.label}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <TituloQueOrdena rotulo="Vencimento" title="Ordenar pelo vencimento" className="justify-self-start"
              ativo={ordem.campo === 'vencimento'} invertida={ordem.invertida} onClick={() => ordenarPor('vencimento')} />
            {/* Os dias saem da mesma data: ordenar por eles é ordenar pelo vencimento. */}
            <TituloQueOrdena rotulo="Dias até vencer" title="Ordenar pelos dias até vencer" className="justify-self-center"
              ativo={ordem.campo === 'vencimento'} invertida={ordem.invertida} onClick={() => ordenarPor('vencimento')} />
            <TituloQueOrdena rotulo="Grupo de acesso" title="Ordenar pelo grupo de acesso" className="justify-self-start"
              ativo={ordem.campo === 'grupo'} invertida={ordem.invertida} onClick={() => ordenarPor('grupo')} />
            <span />
          </div>
          {linhas.map((o) => {
            const ocupada = !!emCurso[o.oferta_id];
            const c = emCurso[o.oferta_id] ?? camposGravados(o);
            const sit = situacaoDaOferta(c.data_vencimento, hoje);
            const faltam = diasParaVencer(c.data_vencimento, hoje);
            const vendeuDepois = vendeuDepoisDoVencimento(c.data_vencimento, o.ultima_venda_paga);
            const nome = nomeDaOferta(o);
            const produto = (o.produto_nome ?? '').replace(/\s+/g, ' ').trim();
            const pagas = o.vendas_pagas ?? o.vendas;
            const primeira = diaCurto(o.primeira_venda_paga);
            const ultimaVenda = diaCurto(o.ultima_venda_paga);
            const semVenda = semNenhumaVenda(o);
            // Sem linha em guru_vendas, mas com compra de outro jeito: quase
            // sempre vendida como item de outra compra (order bump do Kirvano),
            // às vezes só um direito ou uma venda parada. Tem comprador
            // esperando, não é "sem vendas". Só o banco novo manda 0 vendas.
            const soComoItem = !semVenda && o.vendas === 0;
            const comoItem = (o.vendas_como_item ?? 0) > 0;
            const nova = ehOfertaNova(o, hoje);
            const criada = diaCurto(o.criada_na_plataforma);
            const adicionada = diaCurto(o.adicionada_em);
            // Plataforma, vendas e quando vendeu: a linha de detalhe, sempre na
            // mesma ordem. O produto, quando é outro nome, fica numa linha dele.
            // Na oferta que ainda não vendeu, no lugar das vendas: quando nasceu,
            // o preço e se o Guru a desativou (ela só fica na lista desativada
            // quando já tem grupo ou vencimento).
            const detalhe = semVenda || soComoItem
              ? [
                o.origem ? nomeDaOrigem(o.origem) : null,
                semVenda ? 'sem vendas' : comoItem ? 'vendida como order bump' : 'com compra recebida',
                criada ? `criada em ${criada}` : adicionada ? `adicionada em ${adicionada}` : null,
                o.valor != null ? reais(o.valor) : null,
                o.ativa === false ? 'desativada no Guru' : null,
              ].filter(Boolean).join(' · ')
              : [
                o.origem ? nomeDaOrigem(o.origem) : null,
                `${pagas.toLocaleString('pt-BR')} ${pagas === 1 ? 'venda paga' : 'vendas pagas'}`,
                primeira && ultimaVenda
                  ? (primeira === ultimaVenda ? `vendeu em ${primeira}` : `vendeu de ${primeira} a ${ultimaVenda}`)
                  : null,
              ].filter(Boolean).join(' · ');
            const checkout = o.checkout_url?.startsWith('https://') ? o.checkout_url : null;
            // Só a oferta do Kirvano que entrou pelo link e nunca vendeu: as
            // outras voltariam na próxima busca ou têm comprador.
            const podeRemover = o.fonte === 'manual' && semVenda;
            const botaoRemover = (
              <button type="button" onClick={() => setRemover(o)}
                aria-label={`Remover ${nome}`} title="Remover esta oferta da lista"
                className="-m-2 inline-flex h-8 w-8 items-center justify-center rounded text-muted-foreground transition-colors hover:text-destructive focus:outline-none focus:ring-2 focus:ring-primary/30 lg:m-0 lg:h-4 lg:w-4">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            );
            // O nome fica SOZINHO no `p[title]`; o selo vai num irmão, na mesma
            // linha. Sem selo, o nome fica direto no bloco, como sempre foi.
            const linhaDoNome = <p className={cn('text-[13.5px] font-medium leading-snug text-foreground', nova && 'min-w-0')} title={nome}>{nome}</p>;
            const diasNaTela = faltam == null || faltam < 0 ? '' : faltam === 0 ? 'Hoje' : faltam.toLocaleString('pt-BR');
            const corDosDias = sit === 'vence_em_breve' ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-foreground';
            const girando = <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-label={`Gravando ${nome}`} />;
            // Celular: rótulo à esquerda e campo à direita, em vez de rótulo em
            // cima de campo pela metade. Do lg para cima, cada campo na coluna.
            const campoComRotulo = 'grid min-w-0 grid-cols-[84px_minmax(0,1fr)] items-center gap-2 lg:block';
            const rotulo = 'text-[11px] font-semibold uppercase tracking-wider text-muted-foreground lg:hidden';
            return (
              <div key={o.oferta_id}
                aria-busy={ocupada || undefined}
                className={cn(
                  'grid grid-cols-1 gap-2 border-b border-border/60 px-3 py-3 last:border-0 lg:items-center lg:gap-x-3 lg:py-2.5',
                  COLUNAS,
                  ocupada && 'bg-primary/[0.04]',
                )}>
                <div className="flex min-w-0 items-start gap-2">
                  {/* Os recados da linha viraram só o ícone, à esquerda do nome
                      (pedido do dono em 16/09/2026): a frase aparece no clique e
                      ao passar o mouse. A coluna tem largura fixa mesmo vazia,
                      para os nomes ficarem alinhados de uma linha para a outra. */}
                  <div className="flex w-4 shrink-0 flex-col items-center gap-1 pt-0.5">
                    {sit === 'vencida' && (
                      <Sinal icone={Ban} cor="text-destructive">
                        {`Vencida em ${diaNaTela(c.data_vencimento)}: quem comprou esta oferta não tem acesso por ela.`}
                      </Sinal>
                    )}
                    {sit === 'vence_em_breve' && faltam != null && (
                      <Sinal icone={Clock} cor="text-amber-600 dark:text-amber-400">
                        {faltam === 0 ? 'Vence hoje, no fim do dia.' : faltam === 1 ? 'Vence amanhã.' : `Vence em ${faltam} dias.`}
                      </Sinal>
                    )}
                    {vendeuDepois && (
                      <Sinal icone={AlertTriangle} cor="text-amber-600 dark:text-amber-400">
                        {`Vendeu depois do vencimento: quem pagou depois de ${diaNaTela(c.data_vencimento)} não tem acesso.`}
                      </Sinal>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {nova ? (
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        {linhaDoNome}
                        <span title={`Oferta sem vendas criada ou alterada nos últimos ${DIAS_DE_OFERTA_NOVA} dias`}
                          className="inline-flex rounded bg-petrol/10 px-1.5 py-px text-[10.5px] font-semibold text-petrol">
                          Nova
                        </span>
                      </div>
                    ) : linhaDoNome}
                    {produto && produto !== nome && (
                      <p className="text-[12px] leading-snug text-muted-foreground">{produto}</p>
                    )}
                    <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground/80">
                      {detalhe}
                      {checkout && (
                        <a href={checkout} target="_blank" rel="noopener noreferrer" title="Abrir o checkout"
                          aria-label={`Abrir o checkout de ${nome}`}
                          className="ml-1 inline-flex align-middle text-muted-foreground transition-colors hover:text-foreground">
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </p>
                  </div>
                  {/* No celular o sinal de gravando (ou a lixeira) fica ao lado
                      do nome; do lg para cima, na última coluna. */}
                  {ocupada
                    ? <span className="lg:hidden">{girando}</span>
                    : podeRemover && <span className="lg:hidden">{botaoRemover}</span>}
                </div>

                <div className={campoComRotulo}>
                  <span className={rotulo}>Vencimento</span>
                  <div className="flex min-w-0 items-center gap-2">
                    <CampoData
                      valor={c.data_vencimento ?? ''}
                      onChange={(v) => { void aplicar(o, { ...camposGravados(o), data_vencimento: v || null }); }}
                      title={`Vencimento de ${nome}`}
                      placeholder="Sem data"
                      compacto={false}
                      fecharAoEscolher
                      disabled={ocupada}
                      className={cn('min-w-0 flex-1 lg:w-full', sit === 'vencida' && '!border-destructive/60')}
                    />
                    {/* No celular os dias ficam colados na data: a coluna deles
                        só existe do lg para cima. */}
                    {diasNaTela && (
                      <span className={cn('shrink-0 whitespace-nowrap text-[12.5px] tabular-nums lg:hidden', corDosDias)}>
                        {faltam === 0 ? 'vence hoje' : `${diasNaTela} ${faltam === 1 ? 'dia' : 'dias'}`}
                      </span>
                    )}
                  </div>
                </div>

                {/* No dia do vencimento ainda vale: "Hoje". Depois, a linha já
                    diz que venceu; aqui fica vazio para não repetir. */}
                <span className={cn('hidden h-9 items-center justify-center text-[13.5px] tabular-nums lg:flex', corDosDias)}>
                  {diasNaTela}
                </span>

                <div className={campoComRotulo}>
                  <span className={rotulo}>Grupo</span>
                  <GrupoPicker
                    grupos={grupos}
                    value={c.group_id ?? ''}
                    onChange={(id) => { void aplicar(o, { ...camposGravados(o), group_id: id || null }); }}
                    placeholder="Sem grupo"
                    rotuloSemGrupo="Sem grupo"
                    ariaLabel={`Grupo de acesso de ${nome}`}
                    disabled={ocupada}
                    className="h-9"
                  />
                </div>

                <div className="hidden items-center justify-center lg:flex">
                  {ocupada ? girando : podeRemover ? botaoRemover : null}
                </div>

              </div>
            );
          })}
        </div>
      )}

      {visiveis.length > POR_PAGINA && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[12px] tabular-nums text-muted-foreground">
            {paginaAtual * POR_PAGINA + 1} a {Math.min((paginaAtual + 1) * POR_PAGINA, visiveis.length)} de {visiveis.length.toLocaleString('pt-BR')}
          </span>
          <div className="flex gap-1">
            <button type="button" disabled={paginaAtual === 0} onClick={() => setPagina(paginaAtual - 1)}
              title="Página anterior"
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" disabled={paginaAtual >= ultima} onClick={() => setPagina(paginaAtual + 1)}
              title="Próxima página"
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Só para a mudança que tira ou encurta o acesso de quem tem hoje. */}
      <ConfirmDialog
        open={!!confirmar}
        onOpenChange={(aberto) => { if (!aberto) cancelarConfirmacao(); }}
        title="Confirmar mudança na oferta"
        description={confirmar ? nomeDaOferta(confirmar.oferta) : ''}
        confirmLabel={gravandoConfirmada ? 'Gravando…' : 'Confirmar'}
        destrutiva
        confirmDisabled={gravandoConfirmada}
        // A caixa fica aberta com "Gravando…" até a gravação terminar: o
        // recálculo de uma oferta com muitas contas leva alguns segundos.
        fecharAoConfirmar={false}
        onConfirm={gravarConfirmada}
      >
        {confirmar && (
          <PreviaDaMudanca
            previa={confirmar.previa}
            campos={confirmar.campos}
            gravado={camposGravados(confirmar.oferta)}
            nomeDoGrupo={nomeDoGrupo}
            hoje={hoje}
          />
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={!!remover}
        onOpenChange={(aberto) => { if (!aberto && !removendo) setRemover(null); }}
        title="Remover oferta do Kirvano"
        description={remover ? nomeDaOferta(remover) : ''}
        confirmLabel={removendo ? 'Removendo…' : 'Remover'}
        destrutiva
        confirmDisabled={removendo}
        fecharAoConfirmar={false}
        onConfirm={() => { void confirmarRemocao(); }}
      >
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          A oferta sai da lista e o grupo e o vencimento escolhidos para ela são apagados. Se alguém comprar por ela
          depois, ela volta sozinha.
        </p>
      </ConfirmDialog>

      <OfertaKirvanoDialog open={kirvanoAberto} onOpenChange={setKirvanoAberto} onAdicionou={soltarLista} />
    </div>
  );
}

/**
 * O miolo da confirmação: o que muda e para quantas pessoas. Os números vêm do
 * banco (guru_oferta_salvar em modo simulação), nunca da conta da tela.
 */
function PreviaDaMudanca({
  previa, campos, gravado, nomeDoGrupo, hoje,
}: {
  previa: PreviaDaOferta;
  campos: CamposDaOferta;
  gravado: CamposDaOferta;
  nomeDoGrupo: (id: string | null) => string;
  hoje: string;
}) {
  const pessoas = (n: number) => (n === 1 ? '1 pessoa' : `${n.toLocaleString('pt-BR')} pessoas`);
  const contas = (n: number) => (n === 1 ? '1 conta' : `${n.toLocaleString('pt-BR')} contas`);
  const mudancas: string[] = [];
  if (campos.group_id !== gravado.group_id) {
    mudancas.push(`Grupo de acesso: ${nomeDoGrupo(gravado.group_id) || 'sem grupo'} para ${nomeDoGrupo(campos.group_id) || 'sem grupo'}.`);
  }
  if (campos.data_vencimento !== gravado.data_vencimento) {
    mudancas.push(`Vencimento: ${diaNaTela(gravado.data_vencimento) || 'sem data'} para ${diaNaTela(campos.data_vencimento) || 'sem data'}.`);
  }
  const faltam = previa.muda_vencimento && !previa.ja_vencida ? diasParaVencer(previa.data_vencimento, hoje) : null;

  return (
    <div className="space-y-3 text-[13px] leading-relaxed [overflow-wrap:anywhere]">
      <ul className="space-y-0.5 text-foreground">
        {mudancas.map((m) => <li key={m}>{m}</li>)}
      </ul>

      {/* Vermelho só quando ESTA mudança põe a data no passado. */}
      {previa.muda_vencimento && previa.ja_vencida && previa.compradores > 0 && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-[12.5px] text-destructive">
          <p className="flex items-center gap-1.5 font-semibold">
            <Ban className="h-4 w-4 shrink-0" />
            O vencimento já passou
          </p>
          <p className="mt-1">
            {pessoas(previa.compradores_sem_acesso_pela_data)} que {previa.compradores_sem_acesso_pela_data === 1 ? 'comprou' : 'compraram'} esta
            oferta {previa.compradores_sem_acesso_pela_data === 1 ? 'fica' : 'ficam'} sem acesso por ela.
            {previa.contas_perdem_agora > 0 && ` ${contas(previa.contas_perdem_agora)} ${previa.contas_perdem_agora === 1 ? 'perde' : 'perdem'} o acesso agora.`}
          </p>
        </div>
      )}

      <div className="space-y-1 text-[12.5px] text-muted-foreground">
        <p>
          {previa.compradores === 0
            ? 'Ninguém comprou esta oferta com pagamento confirmado.'
            : `${pessoas(previa.compradores)} ${previa.compradores === 1 ? 'comprou' : 'compraram'} esta oferta com pagamento confirmado.`}
        </p>
        {!previa.muda_vencimento && previa.ja_vencida && (
          <p>O vencimento já tinha passado: quem comprou continua sem acesso por esta oferta.</p>
        )}
        {previa.vence_em && !previa.ja_vencida && (
          <p>O acesso de quem comprou vale até o fim do dia {diaNaTela(previa.data_vencimento)}.</p>
        )}
        {faltam != null && faltam <= DIAS_DE_AVISO && previa.compradores > 0 && (
          <p className="font-medium text-amber-700 dark:text-amber-400">
            {faltam === 0
              ? 'O vencimento é hoje: quem comprou perde o acesso depois da meia-noite.'
              : `O vencimento é daqui a ${faltam === 1 ? '1 dia' : `${faltam} dias`}: confira a data antes de confirmar.`}
          </p>
        )}
        {/* Desde a decisão do dono de 16/09/2026 o prazo em dias (da oferta ou
            do produto) não conta mais: sem data, a oferta não tem prazo. */}
        {!previa.data_vencimento && (
          <p>Sem vencimento, o acesso não vence.</p>
        )}
        {previa.contas_perdem_agora > 0 && !(previa.muda_vencimento && previa.ja_vencida) && (
          <p className="font-medium text-amber-700 dark:text-amber-400">
            {contas(previa.contas_perdem_agora)} {previa.contas_perdem_agora === 1 ? 'perde' : 'perdem'} agora o grupo que esta oferta dava.
          </p>
        )}
        {previa.contas_encurtam > 0 && (
          <p className="font-medium text-amber-700 dark:text-amber-400">
            {contas(previa.contas_encurtam)} {previa.contas_encurtam === 1 ? 'passa' : 'passam'} a ter o acesso encerrado mais cedo
            {previa.primeiro_corte_em ? `, a primeira em ${diaNaTela(diaEmSP(previa.primeiro_corte_em))}` : ''}.
          </p>
        )}
        {previa.contas_voltam > 0 && (
          <p className="font-medium text-amber-700 dark:text-amber-400">
            {contas(previa.contas_voltam)} {previa.contas_voltam === 1 ? 'volta' : 'voltam'} a ter acesso por esta oferta.
          </p>
        )}
        {previa.vendas_depois_do_vencimento > 0 && (
          <p className="text-amber-700 dark:text-amber-400">
            {previa.vendas_depois_do_vencimento === 1
              ? '1 venda paga foi feita depois do vencimento: quem pagou não terá acesso por esta oferta.'
              : `${previa.vendas_depois_do_vencimento.toLocaleString('pt-BR')} vendas pagas foram feitas depois do vencimento: quem pagou não terá acesso por esta oferta.`}
          </p>
        )}
        <p>
          {previa.contas_com_acesso_hoje === 0
            ? 'Hoje nenhuma conta tem acesso por esta oferta. A regra vale para quem for liberado depois.'
            : `${contas(previa.contas_com_acesso_hoje)} ${previa.contas_com_acesso_hoje === 1 ? 'tem' : 'têm'} acesso por esta oferta hoje e ${previa.contas_com_acesso_hoje === 1 ? 'terá' : 'terão'} o prazo recalculado.`}
        </p>
        <p>Nenhum e-mail é enviado.</p>
      </div>
    </div>
  );
}
