// Confirmação de excluir cliente.
//
// Abre conferindo no banco o que está ligado ao cliente (crm_cliente_exclusao).
// Com negócio, contrato, NPS, indicação, operação ou lançamento no Financeiro,
// a caixa diz o que está no caminho e não oferece o botão de excluir. Sem nada
// disso, avisa que não tem volta e lista o que sai junto.
//
// Feita sobre o Dialog, no desenho do ConfirmDialog (o porquê está lá): fecha
// clicando fora, o Cancelar recebe o foco e a ação vermelha fica à direita. Não
// usa o próprio ConfirmDialog porque o conteúdo muda depois de abrir e, quando
// há bloqueio, o botão de excluir nem existe.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Ban, CircleCheck, Loader2, Lock, Trash2, WifiOff } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import { cn } from '@/lib/utils';
import { excluirCliente, oQueSaiComOCliente } from '@/lib/crm-store';
import { invalidarCliente } from '@/lib/cadastro-sync';
import { frasesDoBloqueio, itensQueVaoJunto } from '@/lib/cliente-exclusao';
import type { Cliente } from '@/lib/crm';

export default function ExcluirClienteDialog({
  cliente, onFechar, onExcluido,
}: {
  /** O cliente a excluir. `null` = caixa fechada. */
  cliente: Pick<Cliente, 'id' | 'nome'> | null;
  onFechar: () => void;
  /** Depois de excluir (a ficha do cliente usa para voltar à lista). */
  onExcluido?: () => void;
}) {
  const qc = useQueryClient();
  const [excluindo, setExcluindo] = useState(false);
  const id = cliente?.id;

  // Lida de novo a cada abertura: o que segura a exclusão muda o tempo todo
  // (um negócio criado agora, uma operação apagada agora).
  const consulta = useQuery({
    queryKey: ['crm', 'cliente-exclusao', id],
    enabled: !!id,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: () => oQueSaiComOCliente(id!),
  });

  const info = consulta.data;
  const nome = info?.nome || cliente?.nome || 'o cliente';
  const bloqueios = info ? frasesDoBloqueio({ ...info, nome }) : [];
  const vaoJunto = itensQueVaoJunto(info?.vai_junto);
  const livre = !!info && info.pode_excluir && bloqueios.length === 0;

  const fechar = () => { if (!excluindo) onFechar(); };

  async function excluir() {
    if (!id || !livre) return;
    setExcluindo(true);
    try {
      await excluirCliente(id);
      toast.success('Cliente excluído.');
      onExcluido?.();
      onFechar();
      // Tudo que mostra o cliente ou o que era dele (lista, ficha, contatos,
      // interações, documentos e a agenda), pelo helper central. Negócio,
      // operação e financeiro não mudam: com qualquer um deles a exclusão nem
      // acontece.
      invalidarCliente(qc, id);
    } catch (e) {
      // O banco confere de novo na hora: se alguém ligou um negócio ao cliente
      // com a caixa aberta, a recusa chega aqui e a caixa passa a mostrar o bloqueio.
      toast.error('Não foi possível excluir', { description: (e as Error).message });
      consulta.refetch();
    } finally {
      setExcluindo(false);
    }
  }

  /*
    O desenho (28/09/2026, "o aviso está horrível"): o nome do cliente é o
    destaque, com um selo que diz a situação (conferindo, sem conexão, sem
    permissão, bloqueado, pode excluir) e uma frase curta. O que segura ou o
    que sai junto vem numa caixa logo abaixo, e os botões no rodapé.

    Sem o "glass-strong": com o fundo translúcido, o cabeçalho e o rodapé
    (opacos) deixavam uma faixa cinza entre eles quando não havia nada no
    meio. Aqui a caixa inteira tem o mesmo fundo.
  */
  type Situacao = { icone: typeof Trash2; tom: string; frase: string; girar?: boolean };
  let situacao: Situacao;
  if (consulta.isLoading) {
    situacao = { icone: Loader2, girar: true, tom: 'bg-muted text-muted-foreground', frase: 'Conferindo o que está ligado a este cliente…' };
  } else if (consulta.isError || !info) {
    situacao = { icone: WifiOff, tom: 'bg-warning/10 text-warning', frase: 'Não deu para conferir o que está ligado a este cliente. Confira a conexão e tente de novo.' };
  } else if (!info.pode_excluir) {
    situacao = { icone: Lock, tom: 'bg-muted text-muted-foreground', frase: 'Só o dono e o admin da equipe excluem cliente.' };
  } else if (bloqueios.length > 0) {
    situacao = { icone: Ban, tom: 'bg-warning/10 text-warning', frase: 'Ainda não dá para excluir.' };
  } else {
    situacao = { icone: AlertTriangle, tom: 'bg-destructive/10 text-destructive', frase: 'A exclusão não tem volta.' };
  }
  const Icone = situacao.icone;

  return (
    <Dialog open={!!cliente} onOpenChange={(v) => { if (!v) fechar(); }}>
      <DialogContent className="overflow-y-auto bg-background sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5">
            Excluir cliente
            <InfoDica rotulo="Quando dá para excluir um cliente">
              O cliente só sai do sistema sem negócio, contrato, NPS, indicação feita por ele,
              operação ou lançamento no Financeiro: é a história de venda do buffet. Contatos,
              documentos, histórico e compromissos da agenda são dele e saem junto.
            </InfoDica>
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-start gap-3.5 py-1">
          <span className={cn('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full', situacao.tom)}>
            <Icone className={cn('h-5 w-5', situacao.girar && 'animate-spin')} />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-[15px] font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{nome}</p>
            <DialogDescription className="mt-0.5 text-[13.5px] leading-relaxed">{situacao.frase}</DialogDescription>
          </div>
        </div>

        {info?.pode_excluir && bloqueios.length > 0 && (
          <ul className="space-y-2 rounded-xl border border-warning/25 bg-warning/[0.06] px-3.5 py-3 text-[13px] leading-relaxed text-foreground">
            {bloqueios.map((b) => (
              <li key={b} className="flex gap-2">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
                <span className="[overflow-wrap:anywhere]">{b}</span>
              </li>
            ))}
          </ul>
        )}

        {livre && (
          <div className="rounded-xl border border-border bg-muted/30 px-3.5 py-3 text-[13px]">
            {vaoJunto.length > 0 ? (
              <>
                <p className="font-medium text-foreground">Sai junto</p>
                <ul className="mt-1.5 space-y-1 text-muted-foreground">
                  {vaoJunto.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="flex items-center gap-2 text-muted-foreground">
                <CircleCheck className="h-4 w-4 shrink-0 text-success" />
                Nada mais está ligado a este cliente.
              </p>
            )}
          </div>
        )}

        <DialogFooter className="flex-row gap-2">
          <Button variant="outline" autoFocus className="flex-1 sm:flex-none" onClick={fechar} disabled={excluindo}>
            {livre ? 'Cancelar' : 'Fechar'}
          </Button>
          {consulta.isError && (
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => consulta.refetch()}>
              Tentar de novo
            </Button>
          )}
          {livre && (
            <Button variant="destructive" className="flex-1 gap-1.5 sm:flex-none" onClick={excluir} disabled={excluindo}>
              <Trash2 className="h-4 w-4" />
              {excluindo ? 'Excluindo…' : 'Excluir'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
