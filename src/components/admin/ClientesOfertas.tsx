// Configurações → Clientes: quem comprou o quê, com o contato ao lado.
//
// UMA LINHA POR OFERTA APROVADA. O mesmo cliente aparece quantas vezes comprou
// — é essa a pergunta que a tela responde ("quem tem direito a quê"), diferente
// da lista de clientes do Guru, que é uma linha por pessoa com o resumo.
//
// Só o que foi pago: tentativa recusada não dá direito a nada.
//
// Paginado e ordenado NO BANCO. São 2.330 linhas aprovadas e a API REST do
// Supabase corta em 1000 por padrão sem avisar — ordenar no navegador ordenaria
// só a página visível.
import { useState } from 'react';
import { useQuery, keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp, ChevronDown, Send } from 'lucide-react';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/ConfirmDialog';
import CampoBusca from '@/components/CampoBusca';
import BotaoBuscarVendas from '@/components/admin/BotaoBuscarVendas';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { formatarTelefone } from '@/lib/telefone';
import {
  listarClientesOfertas, enviarEmailPara,
  type ClienteOferta, type OrdemClienteOferta,
} from '@/lib/guru-admin';

const POR_PAGINA = 50;
// Envio desligado até o dono aprovar o modelo "Acesso ampliado": hoje ele é
// uma cópia do convite ("Criar minha senha") e o e-mail sairia de verdade para
// um comprador real. Para religar, basta trocar para true.
const ENVIO_LIBERADO = false;

const dia = (iso: string | null) => {
  if (!iso) return '—';
  try { return format(parseISO(iso), 'dd/MM/yy'); } catch { return '—'; }
};

const CABECALHO =
  'border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground';

/** Cabeçalho que ordena. A seta some quando a coluna não é a ativa, mas o
 *  espaço dela fica: sem isso a largura da coluna dança a cada clique. */
function Th({
  campo, atual, asc, onOrdenar, children, className = '',
}: {
  campo?: OrdemClienteOferta;
  atual?: OrdemClienteOferta;
  asc?: boolean;
  onOrdenar?: (campo: OrdemClienteOferta) => void;
  children: React.ReactNode;
  className?: string;
}) {
  if (!campo || !onOrdenar) return <th className={`px-2 py-2.5 sm:px-3 ${className}`}>{children}</th>;
  const ativa = atual === campo;
  const Seta = !ativa ? ChevronsUpDown : asc ? ChevronUp : ChevronDown;
  return (
    <th className={`px-2 py-2.5 sm:px-3 ${className}`}>
      <button
        type="button"
        onClick={() => onOrdenar(campo)}
        title={`Ordenar por ${String(children)}`}
        className={`flex items-center gap-1 rounded transition-colors hover:text-foreground ${
          ativa ? 'text-foreground' : ''
        }`}
      >
        {children}
        <Seta className={`h-3 w-3 shrink-0 ${ativa ? 'opacity-100' : 'opacity-35'}`} />
      </button>
    </th>
  );
}

/**
 * Filtro que mora no PRÓPRIO cabeçalho da coluna.
 *
 * Fica aqui, e não no `FiltroDropdown` da barra de cima, por dois motivos: o
 * filtro pertence à coluna que ele filtra (menos um controle solto para
 * procurar), e são três opções fixas — o campo de busca que o dropdown padrão
 * traz no topo só faria sentido numa lista comprida, como a de produtos.
 */
function FiltroDaColuna({
  rotulo, opcoes, valor, onChange, className = '',
}: {
  rotulo: string;
  opcoes: Array<{ value: string; label: string }>;
  valor: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  const marcada = opcoes.find((o) => o.value === valor);
  return (
    <th className={`px-2 py-2.5 sm:px-3 ${className}`}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title={marcada ? `Filtrando: ${marcada.label}` : `Filtrar por ${rotulo}`}
            className={cn(
              'flex items-center gap-1 rounded transition-colors hover:text-foreground',
              marcada && 'text-foreground',
            )}
          >
            {/* Só o nome da coluna, sem ": Sim". O sufixo alargava o cabeçalho
                de 87 para 119px quando o filtro ligava — ou seja, FILTRAR
                piorava o transbordo. O estado se anuncia pela cor, pela seta e
                pelo `title`; os valores estão nas próprias linhas. */}
            {rotulo}
            <ChevronDown className={cn('h-3 w-3 shrink-0', marcada ? 'opacity-100' : 'opacity-35')} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[130px]">
          {/* "Todos" primeiro: lista vazia quer dizer "mostra tudo" em todas as
              telas do sistema. */}
          <DropdownMenuCheckboxItem checked={!valor} onCheckedChange={() => onChange('')}>
            Todos
          </DropdownMenuCheckboxItem>
          {opcoes.map((o) => (
            <DropdownMenuCheckboxItem
              key={o.value}
              checked={valor === o.value}
              onCheckedChange={() => onChange(o.value)}
            >
              {o.label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </th>
  );
}

export default function ClientesOfertas() {
  const [busca, setBusca] = useState('');
  const [conta, setConta] = useState<'' | 'sim' | 'nao'>('');
  const [pagina, setPagina] = useState(0);
  const [campo, setCampo] = useState<OrdemClienteOferta>('compra');
  const [asc, setAsc] = useState<boolean | undefined>(undefined);
  /**
   * Quem está para receber e-mail, esperando confirmação.
   *
   * Com confirmação de propósito: é cliente real do outro lado, e um clique
   * errado numa lista de 2.331 linhas não tem desfazer.
   */
  const [enviarPara, setEnviarPara] = useState<ClienteOferta | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const qc = useQueryClient();

  const confirmarEnvio = async () => {
    const alvo = enviarPara;
    setEnviarPara(null);
    if (!ENVIO_LIBERADO || !alvo?.email) return;
    setEnviando(alvo.email);
    try {
      const r = await enviarEmailPara(alvo.email, alvo.nome ?? '', 'ampliado');
      if (!r.ok) {
        toast.error(r.erro ?? 'Não foi possível enviar', { description: r.recado });
        return;
      }
      await qc.invalidateQueries({ queryKey: ['guru-clientes-ofertas'] });
      toast.success(`Acesso ampliado enviado para ${alvo.email}.`);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao enviar');
    } finally {
      setEnviando(null);
    }
  };

  const filtro = { busca, conta };

  const { data, isLoading } = useQuery({
    queryKey: ['guru-clientes-ofertas', filtro, campo, asc, pagina],
    queryFn: () => listarClientesOfertas(filtro, pagina, campo, asc),
    placeholderData: keepPreviousData,
  });

  const linhas = data?.linhas ?? [];
  const total = data?.total ?? 0;
  const ultima = Math.max(0, Math.ceil(total / POR_PAGINA) - 1);

  const ordenar = (novo: OrdemClienteOferta) => {
    if (novo === campo) setAsc((a) => !a);
    else { setCampo(novo); setAsc(undefined); }
    setPagina(0);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* O contador é indivisível (`shrink-0 whitespace-nowrap`): sem isso ele
          era o primeiro a ser espremido quando faltava espaço, e colado na
          borda direita era o primeiro a ser cortado. */}
      <div className="flex flex-wrap items-center gap-2">
        <CampoBusca
          value={busca}
          onChange={(v) => { setBusca(v); setPagina(0); }}
          placeholder="Buscar por nome, e-mail, telefone, produto ou oferta..."
          className="min-w-[220px] flex-1 sm:max-w-96"
        />
        <BotaoBuscarVendas />
        {!!total && (
          // `ml-auto` empurra para a direita; `shrink-0 whitespace-nowrap`
          // garante que ele não é espremido nem quebrado ao chegar lá — sem os
          // dois, colado na borda, era o primeiro a ser cortado.
          <span className="ml-auto shrink-0 whitespace-nowrap text-[12.5px] tabular-nums text-muted-foreground">
            {total.toLocaleString('pt-BR')} {total === 1 ? 'compra aprovada' : 'compras aprovadas'}
          </span>
        )}
      </div>

      {isLoading && !linhas.length && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && !linhas.length && (
        <p className="py-6 text-sm text-muted-foreground">
          {busca || conta ? 'Ninguém com esse filtro.' : 'Nenhuma compra aprovada ainda.'}
        </p>
      )}

      {/* `table-fixed` + largura em % no próprio `<th>`: a tabela passa a valer
          exatamente a largura do pai em qualquer tela, e a rolagem lateral
          deixa de existir por construção. Com a largura vindo do conteúdo, ela
          pedia ~1140px e o container nunca dá mais que 1138 — numa janela de
          1100 sobram 975, e a última coluna saía da tela.

          Largura no `<th>` e não em `<colgroup>` porque aqui as colunas somem
          por breakpoint: o `<col>` não some junto com o `hidden` da célula e o
          mapeamento coluna→célula desanda. */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className={CABECALHO}>
              <Th campo="compra" atual={campo} asc={asc} onOrdenar={ordenar}
                className="hidden w-[12%] whitespace-nowrap md:table-cell xl:w-[10%]">Compra</Th>
              <Th campo="inscricao" atual={campo} asc={asc} onOrdenar={ordenar}
                className="hidden w-[12%] whitespace-nowrap md:table-cell xl:w-[10%]">Inscrição</Th>
              <Th campo="nome" atual={campo} asc={asc} onOrdenar={ordenar}
                className="w-[40%] md:w-[24%] xl:w-[13%]">Nome</Th>
              <Th className="hidden w-[15%] xl:table-cell">E-mail</Th>
              <Th className="hidden w-[14%] whitespace-nowrap md:table-cell xl:w-[11%]">Telefone</Th>
              <Th campo="produto" atual={campo} asc={asc} onOrdenar={ordenar}
                className="w-[40%] md:w-[24%] xl:w-[16%]">Produto</Th>
              <Th campo="oferta" atual={campo} asc={asc} onOrdenar={ordenar}
                className="hidden w-[12%] xl:table-cell">Oferta</Th>
              <FiltroDaColuna
                rotulo="Regra+"
                opcoes={[{ value: 'sim', label: 'Sim' }, { value: 'nao', label: 'Não' }]}
                valor={conta}
                onChange={(v) => { setConta(v as '' | 'sim' | 'nao'); setPagina(0); }}
                className="w-[12%] whitespace-nowrap md:w-[10%] xl:w-[8%]"
              />
              {/* 14% no celular: com 10% o rótulo "Enviar" mais a seta de
                  ordenação não cabiam na célula e escapavam pela direita — a
                  única coisa que ainda saía da tela nesta tabela. */}
              <Th campo="email" atual={campo} asc={asc} onOrdenar={ordenar}
                className="w-[14%] whitespace-nowrap md:w-[8%] xl:w-[7%]">Enviar</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              // A chave é a transação: o mesmo cliente repete de propósito, uma
              // linha por oferta comprada.
              <tr key={l.transacao_id}
                className="border-b border-border/60 transition-colors last:border-0 hover:bg-primary/[0.03]">
                {/* A data da COMPRA é a que sempre existe, e é por ela que a
                    lista abre ordenada — "quem comprou por último" é a pergunta
                    do dia. A inscrição pode estar vazia: ela vem do cadastro do
                    contato no Guru, que é outra chamada. */}
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 align-top tabular-nums text-foreground md:table-cell">
                  {dia(l.comprada_em)}
                </td>
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 align-top tabular-nums text-muted-foreground md:table-cell">
                  {dia(l.cadastro_guru)}
                </td>
                <td className="px-2 py-2.5 sm:px-3 align-top">
                  <span className="block truncate font-medium text-foreground" title={l.nome ?? ''}>
                    {l.nome || '—'}
                  </span>
                  {/* O e-mail volta para debaixo do nome quando a coluna dele
                      sai — mesmo arranjo da lista de clientes do Guru. */}
                  <span className="block truncate text-[11.5px] text-muted-foreground xl:hidden"
                    title={l.email ?? ''}>
                    {l.email || '—'}
                  </span>
                  {/* No celular, data da compra e telefone viram a terceira
                      linha do cartão. Juntos na MESMA linha para não virar
                      quatro — e é a data da compra, não a de inscrição, porque
                      essa sempre existe. */}
                  <span className="block truncate text-[11.5px] tabular-nums text-muted-foreground md:hidden">
                    {dia(l.comprada_em)} · {formatarTelefone(l.telefone) || '—'}
                  </span>
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 align-top text-muted-foreground xl:table-cell">
                  <span className="block truncate" title={l.email ?? ''}>{l.email || '—'}</span>
                </td>
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 align-top tabular-nums text-muted-foreground md:table-cell">
                  {formatarTelefone(l.telefone) || '—'}
                </td>
                <td className="px-2 py-2.5 sm:px-3 align-top">
                  {/* Duas linhas porque o que distingue um produto do outro mora
                      no FIM da string — o ano, o lote, o BLACK. Os campeões de
                      venda compartilham os primeiros ~40 caracteres, e cortar
                      numa linha imprimia a mesma frase em dezenas de linhas
                      seguidas. Altura fixa para a lista continuar sendo grade. */}
                  <span className="line-clamp-2 h-[30px] break-words text-[12.5px] leading-[15px] text-foreground"
                    title={l.produto_nome ?? ''}>
                    {l.produto_nome || '—'}
                  </span>
                  <span className="block truncate text-[11.5px] text-muted-foreground xl:hidden"
                    title={l.oferta_nome ?? ''}>
                    {l.oferta_nome || '—'}
                  </span>
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 align-top text-muted-foreground xl:table-cell">
                  <span className="line-clamp-2 h-[30px] break-words text-[12px] leading-[15px]"
                    title={l.oferta_nome ?? ''}>
                    {l.oferta_nome || '—'}
                  </span>
                </td>
                <td className="px-2 py-2.5 sm:px-3 align-top">
                  {/* Conta no Regra+. Hoje é "não" para todo mundo: a importação
                      é só de dado, e promover comprador a usuário é ação
                      explícita e posterior. */}
                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    l.tem_conta
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-muted text-muted-foreground'
                  }`}>
                    {l.tem_conta ? 'Sim' : 'Não'}
                  </span>
                </td>
                {/* Verde = esta pessoa já recebeu e-mail nosso; cinza = nunca.
                    O estado vem de `guru_envio_email`, casado pelo e-mail — e
                    não pelo id de usuário, que é nulo para quem ainda não tem
                    conta, ou seja, para todo mundo hoje. */}
                <td className="px-2 py-2.5 sm:px-3 align-top">
                  <button
                    type="button"
                    onClick={() => setEnviarPara(l)}
                    disabled={!ENVIO_LIBERADO || !l.email || enviando === l.email}
                    title={!ENVIO_LIBERADO
                      ? 'Envio desligado até o modelo "Acesso ampliado" ser aprovado'
                      : l.email_enviado_em
                        ? `Já enviado em ${dia(l.email_enviado_em)}. Clique para enviar de novo.`
                        : 'Enviar o e-mail de acesso ampliado'}
                    className={`rounded-md p-1.5 transition-colors disabled:opacity-40 ${
                      l.email_enviado_em
                        ? 'text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400'
                        : 'text-muted-foreground hover:bg-primary/10 hover:text-primary'
                    }`}
                  >
                    <Send className={`h-4 w-4 ${enviando === l.email ? 'animate-pulse' : ''}`} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > POR_PAGINA && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[12px] tabular-nums text-muted-foreground">
            {pagina * POR_PAGINA + 1}–{Math.min((pagina + 1) * POR_PAGINA, total)} de {total.toLocaleString('pt-BR')}
          </span>
          <div className="flex gap-1">
            <button type="button" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" disabled={pagina >= ultima} onClick={() => setPagina(pagina + 1)}
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* O nome e o e-mail no texto de propósito: quem confirma precisa ver
          para QUEM vai, não só que "vai enviar um e-mail". */}
      <ConfirmDialog
        open={!!enviarPara}
        onOpenChange={(o) => { if (!o) setEnviarPara(null); }}
        title="Enviar e-mail de acesso ampliado"
        description={
          `${enviarPara?.nome || 'Este cliente'} vai receber o e-mail "Acesso ampliado" em `
          + `${enviarPara?.email ?? ''}`
          + (enviarPara?.email_enviado_em
            ? `. Atenção: ele já recebeu um e-mail nosso em ${dia(enviarPara.email_enviado_em)}.`
            : '.')
        }
        confirmLabel="Enviar agora"
        onConfirm={confirmarEnvio}
      />
    </div>
  );
}
