// Configurações, E-mails, Enviados: a lista de bloqueio e o botão de liberar.
//
// PEDIDO DO DONO (15/09/2026): evitar ao máximo e-mail que volta. Endereço que
// voltou (devolução definitiva), que marcou a mensagem como spam, que o Resend já
// suprimia ou que um admin bloqueou não recebe mais nada do sistema, por nenhum
// caminho, até alguém liberar aqui. O Resend grátis pode pausar a conta com
// devolução acima de 4%: com 100 envios, 4 devoluções no mesmo dia bastam.
//
// LIBERAR TEM CONFIRMAÇÃO E RESSALVA. Liberar um endereço que continua errado
// faz a próxima mensagem voltar, contar contra a reputação do envio e o endereço
// entrar na lista de novo. E o Resend guarda a PRÓPRIA lista de supressão, que
// não expira: liberar só aqui não faz a mensagem sair, e o recado da RPC diz
// isso ao admin.
//
// Fica em diálogo aberto a partir da subaba Enviados, e não numa terceira
// subaba: é consulta de vez em quando, e a pergunta que leva a ela ("por que não
// chegou?") nasce olhando a lista de envios.
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import CampoBusca from '@/components/CampoBusca';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  BLOQUEIOS_POR_PAGINA, CHAVE_EMAIL_BLOQUEIOS, CHAVE_EMAIL_ENVIOS, MOTIVOS_DO_RESEND,
  dataHoraDeBrasilia, liberarEndereco, listarBloqueios, mensagemDeErroDoBloqueio, rotuloDoMotivoDaLista,
  textoDaLiberacao,
  type EnderecoBloqueado, type MostrarBloqueios,
} from '@/lib/email-auditoria';

/** Quanto a busca espera a pessoa parar de digitar antes de ir ao banco. */
const ESPERA_DA_BUSCA_MS = 300;

/**
 * O botão Liberar com a confirmação. Serve ao detalhe de um envio e à lista de
 * bloqueio: nos dois lugares a pergunta e a ressalva são as mesmas.
 */
export function BotaoLiberarEndereco({
  email, motivo, className, compacto = false,
}: {
  email: string;
  motivo?: string | null;
  className?: string;
  /** Botão pequeno, para dentro de uma linha da lista. */
  compacto?: boolean;
}) {
  const qc = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);
  const [liberando, setLiberando] = useState(false);

  const liberar = async () => {
    setLiberando(true);
    try {
      const r = await liberarEndereco(email);
      // O recado do banco vai sempre para a tela: quando o endereço veio do
      // Resend, é ele que avisa de remover lá também. Por isso fica mais tempo.
      if (r.liberado) {
        // O recado simples ("Endereço liberado.") só repetiria o título.
        const recado = r.recado.trim();
        toast.success('Endereço liberado', {
          description: recado && recado !== 'Endereço liberado.' ? recado : undefined,
          duration: MOTIVOS_DO_RESEND.includes(motivo ?? '') ? 15_000 : undefined,
        });
      } else {
        toast.info(r.recado || 'Este endereço não estava na lista de bloqueio.');
      }
    } catch (e) {
      toast.error(mensagemDeErroDoBloqueio(e));
    } finally {
      setLiberando(false);
      qc.invalidateQueries({ queryKey: CHAVE_EMAIL_BLOQUEIOS });
      qc.invalidateQueries({ queryKey: CHAVE_EMAIL_ENVIOS });
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={compacto ? 'sm' : 'default'}
        disabled={liberando}
        onClick={() => setConfirmando(true)}
        title={`Tirar ${email} da lista de bloqueio`}
        className={cn(compacto && 'h-8 px-2.5 text-[12.5px]', className)}
      >
        {liberando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Liberar
      </Button>
      <ConfirmDialog
        open={confirmando}
        onOpenChange={setConfirmando}
        title="Liberar este endereço?"
        description={textoDaLiberacao(email, motivo)}
        confirmLabel="Liberar"
        onConfirm={liberar}
      />
    </>
  );
}

/** Uma linha da lista: o endereço, por que entrou, desde quando e o que fazer. */
function LinhaDoBloqueio({ b }: { b: EnderecoBloqueado }) {
  const quem = b.origem === 'admin'
    ? (b.criado_por_nome ? `por ${b.criado_por_nome}` : 'por um administrador')
    : 'pelo Resend';
  return (
    <li className="flex flex-col gap-2 border-b border-border/60 px-3 py-2.5 last:border-0 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-0.5">
        <p className="break-all text-[13px] font-medium text-foreground">{b.email}</p>
        <p className="text-[11.5px] text-muted-foreground">
          {rotuloDoMotivoDaLista(b.motivo)} · {dataHoraDeBrasilia(b.criado_em)} · {quem}
          {b.ocorrencias > 1 && ` · ${b.ocorrencias} vezes`}
        </p>
        {b.detalhe && (
          <p className="line-clamp-2 break-words text-[11.5px] text-muted-foreground" title={b.detalhe}>{b.detalhe}</p>
        )}
        {b.liberado_em && (
          <p className="text-[11.5px] text-emerald-700 dark:text-emerald-400">
            Liberado em {dataHoraDeBrasilia(b.liberado_em)}{b.liberado_por_nome ? ` por ${b.liberado_por_nome}` : ''}.
          </p>
        )}
      </div>
      {!b.liberado_em && <BotaoLiberarEndereco email={b.email} motivo={b.motivo} compacto className="self-start" />}
    </li>
  );
}

/**
 * A lista de bloqueio, em diálogo. Paginada e filtrada no banco, como a lista
 * de envios: a tabela só cresce, e a página filtrada no navegador esconderia
 * o que não coube nela.
 */
export function ListaDeBloqueio({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  // Vazio = todos. Abre nos bloqueados agora, que é a pergunta de quem chega.
  const [mostrar, setMostrar] = useState<'' | Exclude<MostrarBloqueios, 'todos'>>('ativos');
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [pagina, setPagina] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setBuscaAplicada(busca), ESPERA_DA_BUSCA_MS);
    return () => clearTimeout(t);
  }, [busca]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: [...CHAVE_EMAIL_BLOQUEIOS, mostrar, buscaAplicada, pagina],
    queryFn: () => listarBloqueios(mostrar || 'todos', buscaAplicada, pagina),
    enabled: open,
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
  });

  const linhas = data?.linhas ?? [];
  const total = data?.total ?? 0;
  const ultima = Math.max(0, Math.ceil(total / BLOQUEIOS_POR_PAGINA) - 1);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="glass-strong flex max-h-[90dvh] flex-col sm:max-w-2xl"
        onOpenAutoFocus={(ev) => ev.preventDefault()}
      >
        <DialogHeader>
          <TituloComDica
            className="pr-6"
            dica={
              <>
                Endereços que não recebem mensagens do sistema, por nenhum caminho: a mensagem anterior
                voltou, foi marcada como spam, o Resend já suprimia o endereço ou um administrador bloqueou.
                Quem entra aqui pelo Resend também fica na lista de supressão dele, que se limpa na página
                Suppressions do painel do Resend.
              </>
            }
          >
            Lista de bloqueio
          </TituloComDica>
        </DialogHeader>

        {/* Dois controles por linha no celular; lado a lado do `sm` para cima. */}
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
          <CampoBusca
            value={busca}
            onChange={(v) => { setBusca(v); setPagina(0); }}
            placeholder="Buscar endereço..."
            title="Buscar pelo endereço"
            className="col-span-2 sm:flex-1"
          />
          <FiltroDropdown
            opcoes={[
              // "Bloqueados agora" virava "Bloqueados a..." no celular, com o
              // filtro em meia linha. O "agora" fica no título e no recado vazio.
              { value: 'ativos', label: 'Bloqueados' },
              { value: 'liberados', label: 'Já liberados' },
            ]}
            valores={mostrar ? [mostrar] : []}
            onChange={(v) => { setMostrar((v.slice(-1)[0] ?? '') as '' | 'ativos' | 'liberados'); setPagina(0); }}
            rotuloTodos="Todos os endereços"
            rotuloTodosCurto="Todos"
            title="Mostrar os bloqueados agora, os já liberados ou todos"
            className="sm:w-48"
          />
          {!!total && (
            <span className="self-center whitespace-nowrap text-right text-[12.5px] tabular-nums text-muted-foreground">
              {total.toLocaleString('pt-BR')} {total === 1 ? 'endereço' : 'endereços'}
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {isError && (
            <p className="rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[13px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
              {mensagemDeErroDoBloqueio(error)}
            </p>
          )}
          {isLoading && !linhas.length && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
          {!isLoading && !isError && !linhas.length && (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Ban className="h-4 w-4 shrink-0" />
              {buscaAplicada.trim()
                ? 'Nenhum endereço com essa busca.'
                : mostrar === 'ativos'
                  ? 'Nenhum endereço bloqueado agora.'
                  : mostrar === 'liberados'
                    ? 'Nenhum endereço foi liberado ainda.'
                    : 'A lista de bloqueio está vazia.'}
            </p>
          )}
          {!!linhas.length && (
            <ul className="rounded-xl border border-border">
              {linhas.map((b) => <LinhaDoBloqueio key={b.id} b={b} />)}
            </ul>
          )}
        </div>

        {total > BLOQUEIOS_POR_PAGINA && (
          <div className="flex shrink-0 items-center justify-between gap-2">
            <span className="text-[12px] tabular-nums text-muted-foreground">
              {pagina * BLOQUEIOS_POR_PAGINA + 1} a {Math.min((pagina + 1) * BLOQUEIOS_POR_PAGINA, total)} de {total.toLocaleString('pt-BR')}
            </span>
            <div className="flex gap-1">
              <button type="button" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}
                title="Página anterior"
                className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" disabled={pagina >= ultima} onClick={() => setPagina(pagina + 1)}
                title="Próxima página"
                className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
