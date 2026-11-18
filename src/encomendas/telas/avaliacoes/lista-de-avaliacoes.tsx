import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Loader2, MessageSquare, Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { chamarRepositorio, chavesDasEncomendas, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { MAXIMO_DA_RESPOSTA, mediaDaLoja, mediaEmTexto, textoDasAvaliacoes, type AvaliacaoNoAdm } from '@/encomendas/dominio/avaliacoes';
import { numeroDoPedido } from '@/encomendas/dominio/pedidos';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { dataCurta } from '../pedidos/formato';
import { enderecoDoPedido, motivoDaFalha } from '../pedidos/regras';
import { Estrelas, RespostaDaLoja } from './estrelas';

/**
 * Todas as avaliações da loja, da mais nova para a mais antiga, com o pedido e o nome completo do cliente. A administração
 * responde em público ("Resposta da loja") e esconde ou mostra cada uma: a escondida sai da vitrine e da média. O papel de
 * leitura só vê.
 */
export function ListaDeAvaliacoes() {
  const lista = useQuery({ queryKey: chavesDasEncomendas.avaliacoes, queryFn: () => chamarRepositorio<AvaliacaoNoAdm[]>('avaliacoes', 'listar') });

  if (lista.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />;
  if (lista.isError) return <Alerta>Não foi possível carregar as avaliações.</Alerta>;
  const todas = lista.data ?? [];
  const visiveis = todas.filter((a) => !a.avaliacao.escondida);
  // a mesma média da vitrine: com a nota inicial da loja (4), que não entra na quantidade (13/11/2026)
  const media = mediaDaLoja(visiveis.map((a) => a.avaliacao.nota));

  return (
    <>
      {visiveis.length > 0 && (
        <p className="mb-4 inline-flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Estrelas nota={media} />
          <span className="font-semibold tabular-nums text-foreground">{mediaEmTexto(media)}</span>
          <span className="tabular-nums">· {textoDasAvaliacoes(visiveis.length)} na vitrine</span>
        </p>
      )}
      {todas.length === 0 ? (
        <div className="rounded-lg border border-dashed border-input px-6 py-14 text-center">
          <Star className="mx-auto h-8 w-8 text-muted-foreground/50" aria-hidden />
          <p className="mt-3 text-lg font-semibold">Nenhuma avaliação ainda.</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {todas.map((a) => (
            <li key={a.pedidoId}>
              <CartaoNoAdm item={a} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function CartaoNoAdm({ item }: { item: AvaliacaoNoAdm }) {
  const consultas = useQueryClient();
  // sem o papel (ainda chegando) ou de leitura: nada que grava
  const podeMexer = usePapelNasEncomendas() === 'adm';
  const a = item.avaliacao;
  const [respondendo, setRespondendo] = useState(false);
  const [texto, setTexto] = useState(a.resposta?.texto ?? '');
  const depois = () => void consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
  const responder = useMutation({
    mutationFn: () => chamarRepositorio<void>('avaliacoes', 'responder', item.pedidoId, texto),
    onSuccess: () => {
      setRespondendo(false);
      depois();
    },
  });
  const esconder = useMutation({ mutationFn: () => chamarRepositorio<void>('avaliacoes', 'esconder', item.pedidoId, !a.escondida), onSuccess: depois });
  const falha = responder.error ?? esconder.error;
  const erro = falha ? motivoDaFalha(falha) : '';

  return (
    <article aria-label={`Avaliação do pedido ${numeroDoPedido(item.numero)}`} className={cn('grid gap-3 rounded-lg border bg-card p-4 shadow-sm sm:p-5', a.escondida && 'bg-muted/50')}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <Link to={enderecoDoPedido(item.pedidoId)} className="text-[17px] font-semibold tabular-nums hover:underline">
              {numeroDoPedido(item.numero)}
            </Link>
            <span className="break-words font-medium">{item.cliente}</span>
            <span className="text-[13px] tabular-nums text-muted-foreground">{dataCurta(a.em)}</span>
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Estrelas nota={a.nota} />
            {a.escondida && <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Escondida</span>}
          </div>
        </div>
        {podeMexer && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setRespondendo((r) => !r)} disabled={responder.isPending}>
              <MessageSquare className="mr-1.5 h-4 w-4" aria-hidden />
              Responder
            </Button>
            <Button variant="outline" size="sm" onClick={() => esconder.mutate()} disabled={esconder.isPending}>
              {a.escondida ? <Eye className="mr-1.5 h-4 w-4" aria-hidden /> : <EyeOff className="mr-1.5 h-4 w-4" aria-hidden />}
              {a.escondida ? 'Mostrar' : 'Esconder'}
            </Button>
          </div>
        )}
      </div>
      {a.comentario && <p className="whitespace-pre-line break-words text-sm">{a.comentario}</p>}
      {a.resposta && !respondendo && <RespostaDaLoja texto={a.resposta.texto} />}
      {podeMexer && respondendo && (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!responder.isPending) responder.mutate();
          }}
        >
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor={`resposta-${item.pedidoId}`}>Resposta da loja</Label>
            <span className="text-[12px] tabular-nums text-muted-foreground" aria-hidden>
              {`${texto.length}/${MAXIMO_DA_RESPOSTA}`}
            </span>
          </div>
          <textarea
            id={`resposta-${item.pedidoId}`}
            rows={3}
            maxLength={MAXIMO_DA_RESPOSTA}
            className="min-h-[5rem] w-full resize-y rounded-md border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={texto}
            disabled={responder.isPending}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setTexto(a.resposta?.texto ?? '');
                setRespondendo(false);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={responder.isPending}>
              {responder.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </form>
      )}
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
    </article>
  );
}
