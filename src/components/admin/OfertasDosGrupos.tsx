// Configurações, Grupos de acesso, Ofertas: todas as ofertas vendidas, com a
// validade em dias e o grupo de acesso de cada uma, editáveis na própria linha.
// A data inicial chegou a existir e saiu no mesmo dia, a pedido do dono; no
// lugar dela a lista ordena pelas datas de venda que já existem.
//
// VALIDADE EM DIAS (pedido 9 do dono, 06/10/2026). As plataformas não informam
// o prazo da oferta (nem o Guru nem a Kirvano, pesquisado em 15/09/2026), então
// ele é digitado aqui. De 15/09 a 06/10/2026 era uma DATA que cortava o acesso
// de todo mundo no mesmo dia; agora é a validade em dias contada da COMPRA de
// cada pessoa, e o dia da compra é o primeiro: com 30 dias, quem comprou em
// 01/10 tem acesso até o fim do dia 30/10 e quem comprou em 02/10, até 31/10.
// Vazio é sem prazo. A conta é do banco (migração 20261006230000); a tela só
// mostra o exemplo de quem comprar hoje (`ultimoDiaDeAcesso`).
//
// GRAVA NA HORA (pedido do dono em 16/09/2026: "ao colocar a data já deve
// valer"). Digitar a validade (ao sair do campo ou no Enter) ou escolher o
// grupo grava sem botão Salvar. Antes de gravar, o banco calcula a prévia com
// a mesma fórmula da gravação; se alguém que tem acesso HOJE perderia ou teria
// o acesso encurtado, ou se a validade nova deixa sem acesso quem já comprou,
// abre a confirmação com os números (`pedeConfirmacao`). Todo o resto grava
// direto, e o aviso de "salvo" traz o Desfazer. Nenhum recado nasce em cima da
// tabela: aviso e confirmação flutuam, e a lista fica parada enquanto se edita.
//
// A lista junta as VENDAS com as ofertas cadastradas que ainda não venderam
// (guru_ofertas_do_catalogo, migração 20261005200000). Pedido do dono em
// 05/10/2026: escolher o grupo e o prazo ANTES de abrir as vendas. As do Guru
// chegam pela busca na API (Edge Function guru-ofertas, sozinha de tempos em
// tempos e no botão Atualizar ofertas); as do Kirvano, que não tem API de
// ofertas, entram com a primeira venda (o botão "Adicionar oferta do Kirvano"
// saiu a pedido do dono em 07/10/2026). A oferta sem
// venda criada há pouco ganha o selo "Nova" e vai para o topo. Gravar grupo ou
// validade numa oferta sem venda é a mesma gravação de sempre: a linha já
// existe em guru_ofertas.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp, ExternalLink, Loader2,
  Trash2, Users,
} from 'lucide-react';
import CampoBusca from '@/components/CampoBusca';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import Selecao from '@/components/Selecao';
import BotaoAtualizarOfertas from '@/components/admin/BotaoAtualizarOfertas';
import GrupoPicker from '@/components/admin/GrupoPicker';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { listarGrupos, type GrupoAcesso } from '@/lib/permissoes';
import {
  erroDaOfertaKirvano, listarCompradoresDaPrevia, listarOfertasDoCatalogo, nomeDaOrigem, OPCOES_ORIGEM, processarVendasParadas,
  removerOfertaKirvano, salvarOferta, type CompradorDaPrevia, type OfertaDoCatalogo, type PreviaDaOferta,
} from '@/lib/guru-admin';
import {
  AVISO_GRUPO_SEM_PRAZO, DIAS_DE_OFERTA_NOVA, compradoresCortados, grupoLiberaAlgo, grupoSemPrazo, cortaQuemComprou, diaEmSP, diaNaTela, ehOfertaNova,
  hojeEmSP, lerDiasDeValidade, ordenarOfertas, pedeConfirmacao, semNenhumaVenda, textoDosDias, ultimoDiaDeAcesso,
  type OrdemDasOfertas,
} from '@/lib/ofertas';

const POR_PAGINA = 50;
const SEM_OFERTAS: OfertaDoCatalogo[] = [];
const SEM_GRUPOS: GrupoAcesso[] = [];
const CHAVE_CATALOGO = ['guru-ofertas-catalogo'];

/** O que a linha grava. */
export interface CamposDaOferta {
  group_id: string | null;
  /** Validade em dias contada da compra de cada pessoa; null = sem prazo. */
  duracao_dias: number | null;
}

const camposGravados = (o: OfertaDoCatalogo): CamposDaOferta => ({
  group_id: o.group_id ?? null,
  duracao_dias: o.duracao_dias ?? null,
});

const iguais = (a: CamposDaOferta, b: CamposDaOferta) =>
  a.group_id === b.group_id && a.duracao_dias === b.duracao_dias;

/** "Quem comprar hoje tem acesso até 04/11/2026." Vazio sem validade. */
const exemploDeHoje = (dias: number | null, hoje: string) =>
  (dias == null ? '' : `Quem comprar hoje tem acesso até ${diaNaTela(ultimoDiaDeAcesso(hoje, dias))}.`);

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
// nova vai para o topo em "Lançadas por último" (ordenarOfertas). A lista
// abre em "Vendidas por último" (pedido do dono em 07/10/2026).
const ORDENS_DA_OFERTA: Array<{ value: OrdemDasOfertas; label: string; rotuloCurto: string }> = [
  { value: 'ultima_venda', label: 'Vendidas por último', rotuloCurto: 'Vendidas' },
  { value: 'lancamento', label: 'Lançadas por último', rotuloCurto: 'Lançadas' },
  { value: 'nome', label: 'Nome de A a Z', rotuloCurto: 'Nome' },
];

// O seletor do celular, onde não há cabeçalho: as mesmas ordens dos títulos,
// com o sentido no nome. O valor junta a coluna e o sentido. O rótulo curto é
// o que cabe no botão em meia tela; a lista aberta mostra o nome inteiro.
const OPCOES_ORDEM = [
  ...ORDENS_DA_OFERTA,
  // A chave 'vencimento' ficou do tempo da data: hoje ordena pela validade.
  { value: 'vencimento', label: 'Validade mais curta', rotuloCurto: 'Validade curta' },
  { value: 'vencimento:invertida', label: 'Validade mais longa', rotuloCurto: 'Validade longa' },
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
 * O campo da validade, em dias. Grava ao sair do campo ou no Enter, nunca a
 * cada tecla (cada gravação recalcula o acesso de quem comprou). Só aceita
 * dígitos; vazio é sem prazo. O Esc desfaz o que foi digitado.
 */
function CampoDias({
  valor, onConfirmar, nome, disabled, faltando, className,
}: {
  valor: number | null;
  onConfirmar: (dias: number | null) => void;
  nome: string;
  disabled?: boolean;
  /** Oferta com grupo e sem prazo (dado de antes da regra): o campo fica em vermelho. */
  faltando?: boolean;
  className?: string;
}) {
  // O texto só existe enquanto se digita; fora disso o campo mostra o gravado
  // (ou o que está gravando), e o Desfazer aparece nele sem nada a sincronizar.
  const [texto, setTexto] = useState<string | null>(null);
  // O Esc tira o foco sem gravar: o blur que vem dele não pode confirmar.
  const descartar = useRef(false);
  const mostrado = texto ?? (valor == null ? '' : String(valor));

  const confirmar = () => {
    const digitado = texto;
    setTexto(null);
    if (descartar.current) { descartar.current = false; return; }
    if (digitado == null) return;
    const lido = lerDiasDeValidade(digitado);
    if (lido.erro) {
      toast.error(lido.erro, { description: nome });
      return;
    }
    if (lido.dias !== valor) onConfirmar(lido.dias);
  };

  return (
    <div className={cn('relative', className)}>
      <input
        type="text"
        // Teclado numérico no celular, sem as setas e a roda do type=number.
        inputMode="numeric"
        pattern="[0-9]*"
        // Sem maxLength: o navegador cortaria o texto colado ANTES do filtro de
        // dígitos ("1.000" virava "1.00" e gravava 100 dias). O teto é de
        // lerDiasDeValidade, que avisa e não grava.
        aria-label={`Validade em dias de ${nome}`}
        title={faltando
          ? 'Esta oferta tem grupo e precisa de prazo: digite a validade em dias'
          : `Validade de ${nome}, em dias contados da compra`}
        aria-invalid={faltando || undefined}
        placeholder={faltando ? 'Falta o prazo' : 'Sem prazo'}
        value={mostrado}
        disabled={disabled}
        onChange={(e) => {
          const digitos = e.target.value.replace(/\D/g, '');
          // Letra sozinha não apaga o que estava: só apagar de propósito tira o prazo.
          if (e.target.value && !digitos) return;
          setTexto(digitos);
        }}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={confirmar}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            descartar.current = true;
            e.currentTarget.blur();
          }
        }}
        className={cn(
          'glass-input h-9 w-full rounded-lg pl-2 text-right text-[12.5px] font-medium tabular-nums text-foreground',
          'placeholder:font-normal placeholder:text-muted-foreground',
          'focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50',
          faltando && !mostrado && 'ring-1 ring-destructive/60 placeholder:text-destructive',
          mostrado ? 'pr-10' : 'pr-2',
        )}
      />
      {mostrado && (
        <span aria-hidden className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground">
          {mostrado === '1' ? 'dia' : 'dias'}
        </span>
      )}
    </div>
  );
}

/**
 * O prazo pedido ao escolher grupo numa oferta sem prazo (ver grupoSemPrazo).
 * O campo já abre com o cursor; Enter salva, Esc ou clique fora cancela sem
 * gravar nada.
 */
function PrazoDoGrupoDialog({
  alvo, hoje, onCancelar, onSalvar,
}: {
  alvo: { oferta: string; grupo: string } | null;
  hoje: string;
  onCancelar: () => void;
  onSalvar: (dias: number) => void;
}) {
  const [texto, setTexto] = useState('');
  const campo = useRef<HTMLInputElement>(null);
  // Cada abertura começa vazia e com o cursor no campo. O foco vai depois de
  // um tique: o seletor de grupo, ao fechar, devolve o foco ao botão dele.
  const aberto = !!alvo;
  useEffect(() => {
    if (!aberto) return;
    setTexto('');
    const t = setTimeout(() => campo.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [aberto]);
  const lido = lerDiasDeValidade(texto);
  const salvar = () => { if (lido.dias != null) onSalvar(lido.dias); };
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido.
  const faltaDias = lido.dias == null;

  return (
    <Dialog open={!!alvo} onOpenChange={(aberto) => { if (!aberto) onCancelar(); }}>
      <DialogContent className="glass-strong sm:max-w-md"
        onOpenAutoFocus={(e) => { e.preventDefault(); campo.current?.focus(); }}>
        <DialogHeader>
          <TituloComDica dica="Oferta com grupo precisa de prazo. O acesso vale esse número de dias a partir da compra de cada pessoa, contando o dia da compra. Grupo e prazo são salvos juntos.">
            Prazo para o grupo {alvo?.grupo}
          </TituloComDica>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{alvo?.oferta}</p>
        </DialogHeader>
        <label className="flex items-center gap-2">
          <input
            ref={campo}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label="Validade em dias"
            placeholder="Ex.: 30"
            value={texto}
            onChange={(e) => setTexto(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); salvar(); } }}
            aria-invalid={faltaDias || undefined}
            className={cn(
              'glass-input h-10 w-28 rounded-lg px-3 text-right text-sm font-medium tabular-nums text-foreground placeholder:font-normal placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30',
              faltaDias && '!border-destructive',
            )}
          />
          <span className="text-sm text-muted-foreground">dias contados da compra</span>
        </label>
        {(lido.erro || lido.dias != null) && (
          <p className={cn('text-[12.5px] leading-relaxed', lido.erro ? 'text-destructive' : 'text-muted-foreground')}>
            {lido.erro ?? exemploDeHoje(lido.dias, hoje)}
          </p>
        )}
        <DialogFooter className="flex-row gap-2">
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={onCancelar}>Cancelar</Button>
          <Button className="flex-1 sm:flex-none" disabled={faltaDias} onClick={salvar}
            title={faltaDias ? 'Preencha os campos com borda vermelha' : undefined}>
            Salvar grupo e prazo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const OPCOES_SITUACAO = [
  { value: 'sem_grupo', label: 'Sem grupo' },
  { value: 'sem_prazo', label: 'Sem prazo' },
  { value: 'com_prazo', label: 'Com prazo' },
  { value: 'sem_vendas', label: 'Sem vendas' },
];

// Colunas do `lg` para cima: oferta, validade, grupo e o sinal de "gravando".
// Até lá, cartão com os campos um embaixo do outro: com a barra lateral só no
// `lg`, entre 768 e ~900px a coluna do nome ficava com 12px e quebrava letra a
// letra. 168px cabem o título "Validade (dias)" com a seta e o "i", numa linha.
const COLUNAS = 'lg:grid-cols-[minmax(0,1fr)_168px_220px_16px]';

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
  const [ordem, setOrdem] = useState<Ordem>({ campo: 'ultima_venda', invertida: false });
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
   * A lista fica PARADA enquanto se edita: sem isto, com o filtro "Sem prazo"
   * ou a ordem pela validade, a linha recém-gravada sumia ou pulava e o clique
   * seguinte caía na oferta de baixo. Mexer em filtro, busca ou ordem solta a
   * lista.
   */
  const [congelada, setCongelada] = useState<string[] | null>(null);
  /** A oferta do Kirvano esperando a confirmação para sair da lista. */
  const [remover, setRemover] = useState<OfertaDoCatalogo | null>(null);
  const [removendo, setRemovendo] = useState(false);
  /**
   * O grupo escolhido numa oferta sem prazo: espera a validade, que é
   * obrigatória com grupo (ver grupoSemPrazo). Grupo e prazo gravam juntos;
   * cancelar não grava nada.
   */
  const [pedirPrazo, setPedirPrazo] = useState<{ oferta: OfertaDoCatalogo; groupId: string } | null>(null);
  /** A oferta do "Ver quem tem acesso" aberto. */
  const [verAcesso, setVerAcesso] = useState<OfertaDoCatalogo | null>(null);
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
  /** Oferta num grupo que libera alguma tela e sem prazo; o "Nenhum" (sem telas) não pede prazo. */
  const faltaPrazo = (campos: { group_id: string | null; duracao_dias: number | null }) =>
    grupoSemPrazo(campos, (id) => grupoLiberaAlgo(grupos, id));

  // A lista de quem comprou na confirmação. Fica aqui, e não no miolo dela,
  // para o Confirmar esperar a lista que o dono pediu para ver antes de decidir
  // (só a primeira leitura: se ela falhar, o miolo mostra o número e libera).
  const diasDaConfirmacao = confirmar?.campos.duracao_dias ?? null;
  const listaDaConfirmacao = useQuery({
    queryKey: ['oferta-compradores-previa', confirmar?.previa.oferta_id ?? '', diasDaConfirmacao],
    queryFn: () => listarCompradoresDaPrevia(confirmar!.previa.oferta_id, diasDaConfirmacao),
    enabled: !!confirmar && confirmar.previa.compradores > 0,
    staleTime: 0,
    retry: false,
  });

  const filtrada = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return ordenarOfertas(catalogo.filter((o) => {
      if (termo && !`${o.nome ?? ''} ${o.produto_nome ?? ''} ${o.oferta_id}`.toLowerCase().includes(termo)) return false;
      if (origem.length && !origem.includes(o.origem ?? '')) return false;
      if (grupoFiltro.length && !grupoFiltro.includes(o.group_id ?? 'sem')) return false;
      if (situacao.length) {
        const bate = situacao.some((f) =>
          (f === 'sem_grupo' && !o.group_id)
          || (f === 'sem_prazo' && o.duracao_dias == null)
          || (f === 'com_prazo' && o.duracao_dias != null)
          || (f === 'sem_vendas' && semNenhumaVenda(o)));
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
    if (campos.duracao_dias !== antes.duracao_dias) {
      frases.push(campos.duracao_dias != null
        ? `Validade salva: ${textoDosDias(campos.duracao_dias)}. ${exemploDeHoje(campos.duracao_dias, hoje)}`
        : 'Validade removida: o acesso por esta oferta não vence.');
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
    const voltam = mudou.filter((k) => agora[k] === depois[k]);
    if (!voltam.length) {
      toast.info('Nada para desfazer: a oferta mudou de novo depois disso.', { description: nome });
      return;
    }
    const volta: CamposDaOferta = {
      group_id: voltam.includes('group_id') ? antes.group_id : agora.group_id,
      duracao_dias: voltam.includes('duracao_dias') ? antes.duracao_dias : agora.duracao_dias,
    };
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
    // A rede de baixo: o campo e o seletor já não pedem isso, mas o Desfazer
    // pode (tirar o prazo que acabou de entrar numa oferta antiga com grupo).
    if (faltaPrazo(campos)) {
      toast.error(AVISO_GRUPO_SEM_PRAZO, { description: nomeDaOferta(o) });
      return Promise.resolve();
    }
    ocupadas.current.add(id);
    setEmCurso((m) => ({ ...m, [id]: campos }));
    const idsVisiveis = visiveis.map((x) => x.oferta_id);
    setCongelada((atual) => atual ?? idsVisiveis);
    const nome = nomeDaOferta(o);

    const operacao = (async () => {
      try {
        const previa = await salvarOferta(id, campos, true);
        // A prévia compara com o que está NO BANCO. Se ela vê uma mudança que a
        // tela não pediu, ou outra validade gravada, a linha estava velha (outra
        // tela gravou a oferta): gravar agora desfaria aquilo em silêncio.
        if (previa.muda_grupo !== (campos.group_id !== esperado.group_id)
            || previa.muda_validade !== (campos.duracao_dias !== esperado.duracao_dias)
            || (previa.duracao_dias_antes !== undefined && previa.duracao_dias_antes !== esperado.duracao_dias)) {
          soltar(id);
          qc.invalidateQueries({ queryKey: CHAVE_CATALOGO });
          toast.warning('Esta oferta tinha mudado em outra tela. A lista foi atualizada: confira e faça a mudança de novo.',
            { description: nome });
          return;
        }
        if (pedeConfirmacao(previa, esperado.duracao_dias)) {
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
   * apaga a linha, com o grupo e a validade dela. A caixa fica aberta com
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
   * Oferta nova chegou (Atualizar ofertas):
   * solta a lista parada durante a edição e volta para a primeira página (em
   * "Lançadas por último" a nova fica no topo). Sem isso a lista parada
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
          title="Filtrar pela validade, pelo grupo e pelas vendas"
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
          <InfoDica compacto rotulo="Como funciona a validade das ofertas">
            As plataformas não informam o prazo da oferta, então ele é definido aqui, em dias. A validade conta
            a partir da compra de cada pessoa e o dia da compra é o primeiro: com 30 dias, quem comprou em 01/10
            tem acesso até o fim do dia 30/10 e quem comprou em 02/10, até o fim do dia 31/10. Quem comprou mais
            de uma vez fica com o prazo mais longo. Sem validade, o acesso não vence. Quem também tem o grupo por
            prazo manual continua com ele. Digitar a validade ou escolher o grupo já grava. Quem já tem acesso
            por essa oferta tem o prazo recalculado pela data da própria compra e as vendas que estavam paradas
            por falta de grupo ou pelo prazo voltam para a fila e são processadas em seguida. Se alguém que tem
            acesso hoje fosse perder o acesso ou ficar com ele mais curto, se a validade nova deixar sem acesso
            quem já comprou ou se uma conta que está sem o grupo apesar da compra fosse ter o grupo de volta, o
            sistema mostra quantas pessoas são afetadas e pede confirmação antes. Nenhum
            e-mail é enviado. Lançadas por último ordena pela primeira venda paga de cada oferta. Na oferta sem
            vendas vale a data de criação no Guru (no Kirvano, a data em que ela foi adicionada).
          </InfoDica>
        </span>
        {/* Do sm para cima, na mesma linha, depois do contador. Solta a lista
            parada durante a edição: a oferta que acabou de entrar precisa
            aparecer. O "Adicionar oferta do Kirvano" saiu a pedido do dono
            (07/10/2026): a oferta do Kirvano entra na lista com a primeira
            venda. */}
        <BotaoAtualizarOfertas onAtualizou={soltarLista} />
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
            {/* A chave 'vencimento' ficou do tempo da data: ordena pela validade. */}
            <span className="inline-flex items-center gap-1 justify-self-start">
              <TituloQueOrdena rotulo="Validade (dias)" title="Ordenar pela validade"
                ativo={ordem.campo === 'vencimento'} invertida={ordem.invertida} onClick={() => ordenarPor('vencimento')} />
              <InfoDica compacto rotulo="O que é a validade">
                Quantos dias o acesso vale, contados a partir da compra de cada pessoa. O dia da compra é o
                primeiro: com 30 dias, quem comprou em 01/10 tem acesso até o fim do dia 30/10. Vazio é sem prazo.
              </InfoDica>
            </span>
            <TituloQueOrdena rotulo="Grupo de acesso" title="Ordenar pelo grupo de acesso" className="justify-self-start"
              ativo={ordem.campo === 'grupo'} invertida={ordem.invertida} onClick={() => ordenarPor('grupo')} />
            <span />
          </div>
          {linhas.map((o) => {
            const ocupada = !!emCurso[o.oferta_id];
            const c = emCurso[o.oferta_id] ?? camposGravados(o);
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
            // quando já tem grupo ou validade).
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
                  {/* Os recados de vencida, vence em breve e vendeu depois do
                      vencimento saíram com a data da oferta (06/10/2026): com a
                      validade contada da compra de cada pessoa, a oferta em si
                      não vence. */}
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {nova ? (
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        {linhaDoNome}
                        <span title={`Oferta sem vendas criada nos últimos ${DIAS_DE_OFERTA_NOVA} dias`}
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
                      {pagas > 0 && (
                        <button type="button" onClick={() => setVerAcesso(o)}
                          aria-label={`Ver quem tem acesso por ${nome}`}
                          className="ml-1.5 inline-flex items-center gap-1 align-middle font-medium text-primary transition-colors hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30">
                          <Users className="h-3 w-3" /> Ver quem tem acesso
                        </button>
                      )}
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
                  <span className={rotulo}>Validade</span>
                  <CampoDias
                    valor={c.duracao_dias}
                    onConfirmar={(dias) => { void aplicar(o, { ...camposGravados(o), duracao_dias: dias }); }}
                    nome={nome}
                    disabled={ocupada}
                    faltando={!ocupada && faltaPrazo(c)}
                    className="min-w-0"
                  />
                </div>

                <div className={campoComRotulo}>
                  <span className={rotulo}>Grupo</span>
                  <GrupoPicker
                    grupos={grupos}
                    value={c.group_id ?? ''}
                    onChange={(id) => {
                      const campos = { ...camposGravados(o), group_id: id || null };
                      // Grupo numa oferta sem prazo: o prazo vem antes de gravar.
                      if (faltaPrazo(campos)) {
                        setPedirPrazo({ oferta: o, groupId: campos.group_id! });
                        return;
                      }
                      void aplicar(o, campos);
                    }}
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

      {/* Só para a mudança que tira ou encurta o acesso de quem tem hoje, que
          corta quem comprou ou que devolve o grupo tirado de uma conta. */}
      <ConfirmDialog
        open={!!confirmar}
        onOpenChange={(aberto) => { if (!aberto) cancelarConfirmacao(); }}
        title="Confirmar mudança na oferta"
        description={confirmar ? nomeDaOferta(confirmar.oferta) : ''}
        confirmLabel={gravandoConfirmada ? 'Gravando…' : 'Confirmar'}
        destrutiva
        confirmDisabled={gravandoConfirmada || listaDaConfirmacao.isLoading}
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
            liberaAlgo={!!confirmar.campos.group_id && grupoLiberaAlgo(grupos, confirmar.campos.group_id)}
            lista={listaDaConfirmacao.data}
            carregando={listaDaConfirmacao.isLoading}
            falhou={listaDaConfirmacao.isError}
          />
        )}
      </ConfirmDialog>

      <QuemTemAcessoDialog oferta={verAcesso} grupos={grupos} onFechar={() => setVerAcesso(null)} />

      {/* Grupo escolhido numa oferta sem prazo: o prazo é obrigatório com
          grupo, e os dois gravam juntos. */}
      <PrazoDoGrupoDialog
        alvo={pedirPrazo && {
          oferta: nomeDaOferta(pedirPrazo.oferta),
          grupo: nomeDoGrupo(pedirPrazo.groupId) || 'escolhido',
        }}
        hoje={hoje}
        onCancelar={() => setPedirPrazo(null)}
        onSalvar={(dias) => {
          const alvo = pedirPrazo;
          if (!alvo) return;
          setPedirPrazo(null);
          void aplicar(alvo.oferta, { group_id: alvo.groupId, duracao_dias: dias });
        }}
      />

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
          A oferta sai da lista e o grupo e a validade escolhidos para ela são apagados. Se alguém comprar por ela
          depois, ela volta sozinha.
        </p>
      </ConfirmDialog>

    </div>
  );
}

/**
 * O miolo da confirmação. Pedido do dono de 07/10/2026: "texto bem menor e, em
 * vez de texto, a prévia dos clientes que terão acesso e até quando, deixando
 * as datas dos que passaram em branco". Então: o que muda em uma ou duas
 * linhas, a lista de quem comprou (data da compra e até quando fica o acesso
 * pela validade nova) e, só quando houver, uma linha curta para cada efeito.
 *
 * A lista vem do banco (guru_oferta_compradores_previa), uma linha por pessoa
 * como o banco libera, e é lida pela tela de cima para o Confirmar esperar por
 * ela; se a leitura falhar, fica o número de compradores. Sem grupo, ou com um
 * grupo que não libera tela nenhuma (o "Nenhum"), ninguém tem acesso pela
 * oferta: o "Acesso até" fica em branco para todos.
 */
function PreviaDaMudanca({
  previa, campos, gravado, nomeDoGrupo, liberaAlgo, lista, carregando, falhou,
}: {
  previa: PreviaDaOferta;
  campos: CamposDaOferta;
  gravado: CamposDaOferta;
  nomeDoGrupo: (id: string | null) => string;
  /** O grupo da mudança existe e libera alguma tela. */
  liberaAlgo: boolean;
  lista: CompradorDaPrevia[] | undefined;
  carregando: boolean;
  falhou: boolean;
}) {
  const pessoas = (n: number) => (n === 1 ? '1 pessoa' : `${n.toLocaleString('pt-BR')} pessoas`);
  const contas = (n: number) => (n === 1 ? '1 conta' : `${n.toLocaleString('pt-BR')} contas`);
  const mudaGrupo = campos.group_id !== gravado.group_id;
  const mudancas: string[] = [];
  if (mudaGrupo) {
    mudancas.push(`Grupo: ${nomeDoGrupo(gravado.group_id) || 'sem grupo'} para ${nomeDoGrupo(campos.group_id) || 'sem grupo'}`);
  }
  if (campos.duracao_dias !== gravado.duracao_dias) {
    mudancas.push(`Validade: ${textoDosDias(gravado.duracao_dias)} para ${textoDosDias(campos.duracao_dias)}`);
  }

  // Vermelho só quando ESTA mudança encurta a validade (ou põe a primeira) e
  // isso deixa sem acesso quem já comprou: a mesma regra de pedeConfirmacao.
  // Com a lista na mão, conta por pessoa quem estava no prazo e sai dele
  // (vale_antes e não vale); sem ela, o número do banco.
  const encurta = liberaAlgo && cortaQuemComprou(previa, gravado.duracao_dias);
  const cortados = !encurta ? 0
    : lista?.length ? lista.filter((c) => c.vale_antes && !c.vale).length
      : compradoresCortados(previa);
  const semVinculo = previa.contas_voltam_sem_vinculo ?? 0;
  // As sem vínculo também entram em contas_voltam (o banco conta as duas): a
  // linha verde fica só com as outras, para a mesma conta não aparecer duas vezes.
  const voltam = Math.max(0, previa.contas_voltam - semVinculo);
  // Trocar de um grupo para outro que libera algo não deixa a conta sem acesso:
  // ela sai do grupo de antes. Sem grupo (ou com o "Nenhum"), perde o acesso.
  const trocaDeGrupo = mudaGrupo && liberaAlgo && !!gravado.group_id;
  const efeitos: Array<{ texto: string; cor: string }> = [];
  if (!liberaAlgo) {
    efeitos.push({
      texto: campos.group_id
        ? `O grupo ${nomeDoGrupo(campos.group_id)} não libera nenhuma tela: ninguém tem acesso por esta oferta.`
        : 'Sem grupo, ninguém tem acesso por esta oferta.',
      cor: 'text-muted-foreground',
    });
  }
  if (cortados > 0) {
    efeitos.push({ texto: `${pessoas(cortados)} ${cortados === 1 ? 'fica' : 'ficam'} sem acesso: o prazo já acabou.`, cor: 'text-destructive' });
  }
  const perdem = previa.contas_perdem_agora;
  if (perdem > 0) {
    efeitos.push(trocaDeGrupo
      ? { texto: `${contas(perdem)} ${perdem === 1 ? 'sai' : 'saem'} do grupo ${nomeDoGrupo(gravado.group_id)} agora.`, cor: 'text-warning' }
      : { texto: `${contas(perdem)} ${perdem === 1 ? 'perde' : 'perdem'} o acesso agora.`, cor: 'text-destructive' });
  }
  if (previa.contas_encurtam > 0) {
    efeitos.push({ texto: `${contas(previa.contas_encurtam)} ${previa.contas_encurtam === 1 ? 'passa' : 'passam'} a vencer mais cedo.`, cor: 'text-warning' });
  }
  if (semVinculo > 0) {
    efeitos.push({ texto: `${contas(semVinculo)} sem o grupo hoje ${semVinculo === 1 ? 'volta' : 'voltam'} a ter acesso.`, cor: 'text-warning' });
  }
  if (voltam > 0) {
    efeitos.push({ texto: `${contas(voltam)} ${voltam === 1 ? 'volta' : 'voltam'} a ter acesso.`, cor: 'text-success' });
  }

  return (
    <div className="space-y-4 text-[13px] leading-relaxed [overflow-wrap:anywhere]">
      <ul className="space-y-0.5 text-foreground">
        {mudancas.map((m) => <li key={m}>{m}</li>)}
      </ul>

      {previa.compradores === 0 ? (
        <p className="text-[12.5px] text-muted-foreground">Ninguém comprou esta oferta ainda.</p>
      ) : carregando ? (
        <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando quem comprou…
        </p>
      ) : falhou || !lista?.length ? (
        <p className="text-[12.5px] text-muted-foreground">
          {pessoas(previa.compradores)} {previa.compradores === 1 ? 'comprou' : 'compraram'} esta oferta.
        </p>
      ) : (
        <TabelaDeCompradores lista={lista} liberaAlgo={liberaAlgo} />
      )}

      {efeitos.length > 0 && (
        <ul className="space-y-0.5 text-[12.5px] font-medium">
          {efeitos.map((e) => <li key={e.texto} className={e.cor}>{e.texto}</li>)}
        </ul>
      )}
    </div>
  );
}

/**
 * A lista de quem comprou uma oferta: o nome (e o e-mail), a data da compra e
 * até quando fica o acesso. Em branco para quem já passou do prazo e para todo
 * mundo quando a oferta não libera nada (sem grupo ou com o "Nenhum"), a pedido
 * do dono (07/10/2026). Usada na confirmação da mudança e no "Ver quem tem
 * acesso" da linha.
 */
function TabelaDeCompradores({ lista, liberaAlgo }: { lista: CompradorDaPrevia[]; liberaAlgo: boolean }) {
  /** "Acesso até" de uma pessoa: em branco fora do prazo ou sem acesso pela oferta. */
  const acessoAte = (c: CompradorDaPrevia) =>
    (!liberaAlgo || !c.vale ? '' : c.fim ? diaNaTela(diaEmSP(c.fim)) : 'Sem prazo');
  return (
    <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
      {/* table-fixed: com a largura automática o nome ou o e-mail longo
          esticava a coluna e empurrava as datas para fora no celular. As
          datas têm largura fixa para o cabeçalho caber numa linha só. */}
      <table className="w-full table-fixed text-[12.5px]" aria-label="Quem comprou e até quando tem acesso">
        <colgroup>
          <col />
          <col className="w-[5.5rem] sm:w-[6.5rem]" />
          <col className="w-[5.5rem] sm:w-[6.5rem]" />
        </colgroup>
        <thead className="sticky top-0 z-10 bg-muted text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="whitespace-nowrap px-3 py-2 text-left font-semibold">Cliente</th>
            <th className="whitespace-nowrap px-2 py-2 text-right font-semibold sm:px-3">Compra</th>
            <th className="whitespace-nowrap px-2 py-2 text-right font-semibold sm:px-3">Acesso até</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {lista.map((c) => (
            <tr key={c.chave} className={liberaAlgo && c.vale ? 'text-foreground' : 'text-muted-foreground'}>
              <td className="min-w-0 px-3 py-2.5 align-middle" title={[c.nome, c.email].filter(Boolean).join(' · ')}>
                <span className="block truncate font-medium leading-snug">{c.nome || c.email || 'Sem nome'}</span>
                {c.nome && c.email && (
                  <span className="mt-0.5 block truncate text-[11.5px] leading-snug text-muted-foreground">{c.email}</span>
                )}
              </td>
              <td className="whitespace-nowrap px-2 py-2.5 text-right align-middle tabular-nums sm:px-3">
                {c.compra_em ? diaNaTela(diaEmSP(c.compra_em)) : ''}
              </td>
              {/* Quem já passou do prazo fica em branco, a pedido do dono. */}
              <td className="whitespace-nowrap px-2 py-2.5 text-right align-middle tabular-nums sm:px-3">{acessoAte(c)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * "Ver quem tem acesso" de uma oferta (pedido do dono de 07/10/2026): a lista
 * de quem comprou com a validade e o grupo GRAVADOS agora, a mesma da
 * confirmação (guru_oferta_compradores_previa, uma linha por pessoa, direito
 * retirado não vale). Em cima, quantos têm acesso hoje e quantos já passaram do
 * prazo. Só lê.
 */
function QuemTemAcessoDialog({
  oferta, grupos, onFechar,
}: {
  oferta: OfertaDoCatalogo | null;
  grupos: GrupoAcesso[];
  onFechar: () => void;
}) {
  const dias = oferta?.duracao_dias ?? null;
  const { data: lista, isLoading, isError } = useQuery({
    queryKey: ['oferta-compradores-previa', oferta?.oferta_id ?? '', dias],
    queryFn: () => listarCompradoresDaPrevia(oferta!.oferta_id, dias),
    enabled: !!oferta,
    staleTime: 0,
    retry: false,
  });
  const grupo = oferta?.group_id ? grupos.find((g) => g.id === oferta.group_id) : undefined;
  const liberaAlgo = !!oferta?.group_id && grupoLiberaAlgo(grupos, oferta.group_id);
  const comAcesso = liberaAlgo ? (lista ?? []).filter((c) => c.vale).length : 0;
  const semAcesso = (lista ?? []).length - comAcesso;
  const pessoas = (n: number) => (n === 1 ? '1 pessoa' : `${n.toLocaleString('pt-BR')} pessoas`);
  const resumo = !liberaAlgo
    ? (oferta?.group_id
      ? `O grupo ${grupo?.name ?? 'desta oferta'} não libera nenhuma tela: ninguém tem acesso por esta oferta.`
      : 'Sem grupo, ninguém tem acesso por esta oferta.')
    : [
      `${pessoas(comAcesso)} com acesso hoje`,
      semAcesso > 0 ? `${semAcesso.toLocaleString('pt-BR')} sem acesso` : null,
    ].filter(Boolean).join(', ') + '.';

  return (
    <Dialog open={!!oferta} onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <TituloComDica dica="Quem comprou esta oferta com pagamento confirmado, uma linha por pessoa. O acesso vale a validade da oferta contada da compra de cada um; em branco, o prazo já acabou ou o acesso foi revogado por reembolso.">
            Quem tem acesso
          </TituloComDica>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{oferta ? nomeDaOferta(oferta) : ''}</p>
        </DialogHeader>
        <div className="space-y-3 text-[13px] leading-relaxed">
          {/* Sem grupo, a linha do resumo já diz tudo. */}
          {oferta?.group_id && (
            <p className="text-foreground">
              {grupo?.name ?? 'Grupo removido'}, {textoDosDias(dias)}{dias != null ? ' contados da compra' : ''}
            </p>
          )}
          {isLoading ? (
            <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando quem comprou…
            </p>
          ) : isError ? (
            <p className="text-[12.5px] text-destructive">Não foi possível carregar a lista. Tente de novo.</p>
          ) : !lista?.length ? (
            <p className="text-[12.5px] text-muted-foreground">Ninguém comprou esta oferta com pagamento confirmado.</p>
          ) : (
            <>
              <p className={cn('text-[12.5px] font-medium', liberaAlgo ? 'text-foreground' : 'text-muted-foreground')}>{resumo}</p>
              <TabelaDeCompradores lista={lista} liberaAlgo={liberaAlgo} />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

