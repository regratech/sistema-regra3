// A coluna da direita da caixa de entrada, como o painel de contato do
// Chatwoot, enxuta para caber o máximo: no topo, quem é (foto pequena, nome,
// telefone com copiar e os selos); embaixo, em seções que abrem e fecham, o
// que o Regra+ já sabe do contato: o cadastro no CRM, os negócios dele e os
// dados da conversa. A foto abre o cartão do contato.
//
// Só lê. Responder, assumir e devolver ao robô ficam para a próxima etapa da
// central (o Regra+ ainda é o espelho do WhatsApp). Nenhuma consulta nova: a
// conversa e as mensagens são as mesmas da conversa aberta (o React Query
// junta), o cadastro e os negócios são as leituras da ficha do cliente.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ExternalLink, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AvatarDoContato from '@/components/conversas/AvatarDoContato';
import CartaoDoContato from '@/components/conversas/CartaoDoContato';
import {
  Copiar, Dado, GRADE, Secao, SeloCliente, SeloDoEstado, SeloNumeroAnterior,
} from '@/components/conversas/PecasDoContato';
import { useClienteDaConversa } from '@/hooks/use-cliente-da-conversa';
import { useConversa, useMensagensDaConversa } from '@/hooks/use-conversa-aberta';
import {
  ETAPAS_FUNIL, ORIGENS, STATUS_CLIENTE, formatData, labelDe, rotuloDaEtapa, type Lead,
} from '@/lib/crm';
import {
  ROTULO_DO_ESTADO, chavesConversas, diaEHora, doNumeroAnterior, nomeDaConversa, nomesDaEquipe, telefoneNaTela,
} from '@/lib/conversas';
import { cn } from '@/lib/utils';

const BOTAO_ICONE =
  'inline-flex shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

/** Um negócio do cliente: o evento, a etapa do funil, a data e os convidados. */
function Negocio({ negocio: n, destaConversa }: { negocio: Lead; destaConversa: boolean }) {
  const titulo = n.titulo?.trim() || n.tipo_evento?.nome || n.tipo_evento_outro?.trim() || 'Negócio';
  const etapa = ETAPAS_FUNIL.find((e) => e.value === n.etapa_funil);
  const detalhes = [
    n.data_desejada ? formatData(n.data_desejada) : '',
    n.pax_estimado ? `${n.pax_estimado} convidados` : '',
  ].filter(Boolean).join(' · ');
  return (
    <li className={cn('rounded-lg border px-2 py-1.5', destaConversa ? 'border-primary/40 bg-primary/5' : 'border-border')}>
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-foreground" title={titulo}>{titulo}</span>
        {destaConversa && <span className="shrink-0 text-[10.5px] font-semibold text-primary">Desta conversa</span>}
      </div>
      <p className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
        <span className={cn('h-2 w-2 shrink-0 rounded-full', etapa?.cor ?? 'bg-muted-foreground/45')} aria-hidden="true" />
        <span className="truncate">{rotuloDaEtapa(n.etapa_funil)}</span>
        {detalhes && <span className="shrink-0 tabular-nums">· {detalhes}</span>}
      </p>
    </li>
  );
}

export default function PainelDoContato({
  empresa, conversaId, podeVerCliente, telefoneAtual = null, roboLigado = false, onFechar, onFotoFalhou, agora,
}: {
  empresa: string;
  conversaId: string;
  /** O cadastro e os negócios só para quem abre o CRM (funcionalidade crm). */
  podeVerCliente: boolean;
  /** Os dígitos do número conectado agora (a conversa de outro número ganha o selo). */
  telefoneAtual?: string | null;
  /** Com o robô ligado, o painel diz com quem está a conversa. */
  roboLigado?: boolean;
  /** Celular: volta para a conversa. Tablet: fecha o painel por cima. */
  onFechar: () => void;
  onFotoFalhou?: (conversaId: string) => void;
  /** Relógio das datas (os testes fixam). */
  agora?: Date;
}) {
  const conversaQ = useConversa(empresa, conversaId);
  const mensagensQ = useMensagensDaConversa(empresa, conversaId);
  const conversa = conversaQ.data ?? null;
  const crm = useClienteDaConversa(empresa, conversa?.cliente_id, podeVerCliente);
  // Nome de quem assumiu: a mesma leitura dos nomes das bolhas, só se precisar.
  const { data: nomes } = useQuery({
    queryKey: chavesConversas.nomes(empresa),
    enabled: !!conversa?.assumida_por,
    queryFn: nomesDaEquipe,
  });
  // Um cartão por vez; clicar de novo na foto fecha.
  const [ancora, setAncora] = useState<HTMLElement | null>(null);

  const voltar = (
    <button
      type="button"
      onClick={onFechar}
      aria-label="Voltar para a conversa"
      title="Voltar para a conversa"
      className={cn(BOTAO_ICONE, '-ml-1.5 h-10 w-7 md:hidden')}
    >
      <ChevronLeft className="h-5 w-5" />
    </button>
  );

  if (!conversa) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-center gap-2.5 border-b border-border px-3 py-2">
          {voltar}
          <span className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-muted" />
          <div className="flex-1 space-y-1.5">
            {conversaQ.isError ? (
              <p className="text-[12.5px] text-muted-foreground">Contato indisponível agora</p>
            ) : (
              <>
                <div className="h-3.5 w-32 animate-pulse rounded bg-muted" />
                <div className="h-3 w-24 animate-pulse rounded bg-muted" />
              </>
            )}
          </div>
        </header>
      </div>
    );
  }

  const nome = nomeDaConversa(conversa);
  const telefone = telefoneNaTela(conversa.telefone);
  const anterior = doNumeroAnterior(conversa, telefoneAtual);
  const carregadas = (mensagensQ.data?.pages ?? []).reduce((total, pagina) => total + pagina.length, 0);
  const { cliente, negocios } = crm;
  const origem = cliente
    ? (cliente.origem === 'outro' && cliente.origem_outro?.trim()) || labelDe(ORIGENS, cliente.origem)
    : '';
  const cidade = cliente ? [cliente.cidade, cliente.uf].filter(Boolean).join(' / ') : '';
  const quemAssumiu = conversa.assumida_por ? nomes?.[conversa.assumida_por] || 'Alguém da equipe' : '';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-border px-3 pb-2 pt-2">
        <div className="flex items-start gap-2.5">
          {voltar}
          <button
            type="button"
            onClick={(e) => {
              const alvo = e.currentTarget;
              setAncora((atual) => (atual === alvo ? null : alvo));
            }}
            aria-haspopup="dialog"
            aria-expanded={!!ancora}
            aria-label={`Cartão de ${nome}`}
            title={`Cartão de ${nome}`}
            className="shrink-0 rounded-full transition-shadow hover:ring-2 hover:ring-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1"
          >
            <AvatarDoContato
              conversa={conversa}
              tamanho="painel"
              onFotoFalhou={onFotoFalhou ? () => onFotoFalhou(conversa.id) : undefined}
            />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-bold leading-tight text-foreground" title={nome}>{nome}</p>
            {telefone ? (
              <p className="flex items-center gap-0.5 text-[12px] tabular-nums text-muted-foreground">
                <span className="truncate tabular-nums">{telefone}</span>
                <Copiar texto={telefone} />
              </p>
            ) : conversa.lid ? (
              <p className="text-[12px] text-muted-foreground">Número oculto pelo WhatsApp</p>
            ) : null}
          </div>
          {/* Tablet: fecha o painel por cima. Na tela larga quem fecha é o botão do cabeçalho da conversa. */}
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar dados do contato"
            title="Fechar dados do contato"
            className={cn(BOTAO_ICONE, '-mr-1 hidden h-7 w-7 md:inline-flex xl:hidden')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {(conversa.cliente_id || anterior || roboLigado) && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {conversa.cliente_id && <SeloCliente />}
            {anterior && <SeloNumeroAnterior />}
            {roboLigado && <SeloDoEstado estado={conversa.estado} />}
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <Secao titulo="Cliente no CRM">
          {!conversa.cliente_id ? (
            <p className="text-[12.5px] text-muted-foreground">Ainda não está ligado a um cliente do buffet.</p>
          ) : !crm.ligado ? (
            <p className="text-[12.5px] text-muted-foreground">Já é cliente do buffet.</p>
          ) : crm.carregando ? (
            <div className="space-y-1.5" aria-busy="true">
              <div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
              <div className="h-3 w-2/5 animate-pulse rounded bg-muted" />
            </div>
          ) : crm.erro ? (
            <p className="text-[12.5px] text-muted-foreground">Não foi possível carregar o cadastro agora.</p>
          ) : !cliente ? (
            <p className="text-[12.5px] text-muted-foreground">Cadastro não encontrado.</p>
          ) : (
            <>
              <dl className={GRADE}>
                <Dado rotulo="Nome"><span className="truncate" title={cliente.nome}>{cliente.nome}</span></Dado>
                <Dado rotulo="Situação">{labelDe(STATUS_CLIENTE, cliente.status) || '—'}</Dado>
                {cliente.email && (
                  <Dado rotulo="E-mail"><span className="truncate" title={cliente.email}>{cliente.email}</span></Dado>
                )}
                {cidade && <Dado rotulo="Cidade"><span className="truncate">{cidade}</span></Dado>}
                {origem && <Dado rotulo="Origem"><span className="truncate">{origem}</span></Dado>}
                <Dado rotulo="Cliente desde">{formatData(cliente.criado_em)}</Dado>
              </dl>
              <div className="mt-2 flex justify-end">
                <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-[12px]">
                  <Link to={`/cadastros/clientes/${conversa.cliente_id}`}>
                    Abrir cadastro
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </Button>
              </div>
            </>
          )}
        </Secao>

        {crm.ligado && cliente && (
          <Secao titulo="Negócios" contagem={negocios.length}>
            {crm.erroNegocios ? (
              <p className="text-[12.5px] text-muted-foreground">Não foi possível carregar os negócios agora.</p>
            ) : negocios.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">Nenhum negócio no funil.</p>
            ) : (
              <ul className="space-y-1.5">
                {negocios.map((n) => (
                  <Negocio key={n.id} negocio={n} destaConversa={n.id === conversa.lead_id} />
                ))}
              </ul>
            )}
          </Secao>
        )}

        <Secao titulo="Conversa">
          <dl className={GRADE}>
            {roboLigado && <Dado rotulo="Com quem">{ROTULO_DO_ESTADO[conversa.estado]}</Dado>}
            {quemAssumiu && (
              <Dado rotulo="Assumida por">
                <span className="truncate">
                  {quemAssumiu}
                  {conversa.assumida_em ? ` · ${diaEHora(conversa.assumida_em, agora)}` : ''}
                </span>
              </Dado>
            )}
            <Dado rotulo="Mensagens" className="tabular-nums">
              {mensagensQ.isLoading ? '…' : `${carregadas}${mensagensQ.hasNextPage ? '+' : ''}`}
            </Dado>
            <Dado rotulo="Cliente escreveu">
              {conversa.ultima_do_cliente_em ? diaEHora(conversa.ultima_do_cliente_em, agora) : 'Ainda não'}
            </Dado>
            <Dado rotulo="Equipe respondeu">
              {conversa.ultima_da_equipe_em ? diaEHora(conversa.ultima_da_equipe_em, agora) : 'Ainda não'}
            </Dado>
            {conversa.telefone_do_buffet && (
              <Dado rotulo="Número do buffet">
                <span className="truncate tabular-nums">
                  {telefoneNaTela(conversa.telefone_do_buffet)}
                  {anterior ? ' · anterior' : ''}
                </span>
              </Dado>
            )}
            <Dado rotulo="No Regra+ desde">{formatData(conversa.criado_em)}</Dado>
            {conversa.existia_antes && <Dado rotulo="Antes do Regra+">Já existia no celular</Dado>}
          </dl>
        </Secao>
      </div>

      {ancora && (
        <CartaoDoContato
          conversa={conversa}
          empresa={empresa}
          ancora={ancora}
          podeVerCliente={podeVerCliente}
          telefoneAtual={telefoneAtual}
          onFechar={() => setAncora(null)}
          agora={agora}
        />
      )}
    </div>
  );
}
