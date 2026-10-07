// "Atualizar ofertas", em Configurações, Grupos de acesso, Ofertas.
//
// Pedido do dono (05/10/2026): oferta nova do Guru aparece na lista ANTES da
// primeira venda, para ele escolher o grupo e o vencimento antes de abrir as
// vendas. A Edge Function guru-ofertas busca as ofertas na API do Guru sozinha,
// de 10 em 10 minutos (pg_cron); este botão faz a mesma busca na hora, para
// quem acabou de criar a oferta no Guru e não quer esperar.
//
// Só o GURU é buscado: o Kirvano não tem API de ofertas e a oferta dele entra
// com a primeira venda (o "Adicionar oferta do Kirvano" saiu em 07/10/2026). Por isso o
// aviso sempre começa por "Guru:" e o `title` diz isso.
//
// Quando a busca do agendador falha (token do Guru vencido, Guru fora do ar),
// ninguém está olhando: o triângulo ao lado do botão é o único lugar onde o
// dono fica sabendo. Ele some quando uma busca depois da falha dá certo.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { atualizarOfertas, avisoDasOfertas, lerEstadoDasOfertas } from '@/lib/guru-admin';

const CHAVE_ESTADO = ['guru-ofertas-sincronizacao'];
// O mesmo aviso do começo ao fim: o "Buscando..." vira o resultado no lugar.
const ID_DO_AVISO = 'guru-ofertas-atualizar';

/** Frase com ponto final, para não emendar na frase seguinte. */
const comPonto = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** Data e hora de um instante gravado, ou '' se não der para ler. */
const quando = (iso: string, molde: string) => {
  try { return format(parseISO(iso), molde); } catch { return ''; }
};

const instante = (iso: string | null | undefined) => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
};

export default function BotaoAtualizarOfertas({
  className, onAtualizou,
}: {
  className?: string;
  /**
   * A busca deu certo e a lista vai ser relida. A tabela usa para soltar a
   * lista parada durante a edição: sem isso a oferta que acabou de chegar
   * não aparecia, mesmo com o aviso dizendo o nome dela.
   */
  onAtualizou?: () => void;
}) {
  const qc = useQueryClient();
  const [rodando, setRodando] = useState(false);

  // Banco sem a tabela de estado (antes da migração): vem null e o aviso de
  // falha simplesmente não aparece.
  const { data: estado = null } = useQuery({
    queryKey: CHAVE_ESTADO,
    queryFn: lerEstadoDasOfertas,
    retry: false,
    staleTime: 60_000,
  });

  const atualizar = async () => {
    if (rodando) return;
    setRodando(true);
    // A busca segura a resposta de 35 a 50 s (até 2 minutos no pior caso): sem
    // um aviso, o dono acharia que travou e sairia da tela.
    toast.loading('Buscando as ofertas no Guru. Pode levar até 2 minutos.', { id: ID_DO_AVISO });
    try {
      const r = await atualizarOfertas();
      const a = avisoDasOfertas(r);
      toast[a.tipo](a.titulo, { id: ID_DO_AVISO, ...(a.descricao ? { description: a.descricao } : {}) });
      // Mesmo a falha grava o estado (o aviso do triângulo), então ele sempre relê.
      qc.invalidateQueries({ queryKey: CHAVE_ESTADO });
      if (r.ok) {
        onAtualizou?.();
        qc.invalidateQueries({ queryKey: ['guru-ofertas-catalogo'] });
      }
    } finally {
      setRodando(false);
    }
  };

  const erroEm = instante(estado?.ultimo_erro_em);
  const okEm = instante(estado?.ultima_em);
  // A falha só conta se for mais nova que a última busca que deu certo.
  const falhou = erroEm != null && (okEm == null || erroEm > okEm);
  const dataDaFalha = falhou && estado?.ultimo_erro_em ? quando(estado.ultimo_erro_em, "dd/MM/yyyy 'às' HH:mm") : '';
  const fraseDaFalha = falhou
    ? `A última atualização das ofertas do Guru falhou${dataDaFalha ? ` em ${dataDaFalha}` : ''}${
      estado?.ultimo_erro ? `: ${comPonto(estado.ultimo_erro)}` : '.'}`
    : '';

  const ultima = estado?.ultima_em ? quando(estado.ultima_em, "dd/MM 'às' HH:mm") : '';
  const titulo = 'Busca no Guru as ofertas novas, mesmo as que ainda não venderam. O Kirvano não tem essa busca: a oferta dele entra com a primeira venda.'
    + (ultima ? ` Última atualização: ${ultima}.` : '');

  return (
    <div className={cn('flex min-w-0 items-center gap-1.5', className)}>
      {falhou && (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" aria-label="A última atualização das ofertas falhou" title={fraseDaFalha}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-warning transition-opacity hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-primary/30">
              <AlertTriangle className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end"
            className="pointer-events-auto w-72 max-w-[calc(100vw-2rem)] p-3 text-[12.5px] leading-relaxed text-foreground">
            {fraseDaFalha}
          </PopoverContent>
        </Popover>
      )}
      <Button
        variant="outline" size="sm"
        onClick={() => { void atualizar(); }}
        disabled={rodando}
        aria-label={rodando ? 'Atualizando ofertas' : 'Atualizar ofertas'}
        title={titulo}
        className="h-10 min-w-0 flex-1 gap-2 sm:flex-none"
      >
        <RefreshCw className={cn('h-4 w-4 shrink-0', rodando && 'animate-spin')} />
        {rodando ? (
          <span className="truncate">Atualizando…</span>
        ) : (
          <>
            <span className="hidden sm:inline">Atualizar ofertas</span>
            <span className="truncate sm:hidden">Atualizar</span>
          </>
        )}
      </Button>
    </div>
  );
}
