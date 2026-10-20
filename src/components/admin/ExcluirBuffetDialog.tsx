// Excluir um buffet: a confirmação com a frase que muda a cada abertura.
//
// Pedido do dono (07/10/2026): "se ele optar por excluir coloca uma segurança
// que pergunte se tem certeza, mostre a lista de membros que serão excluídos
// juntos e ele tem que digitar uma frase que sempre muda". Decisão dele: o
// buffet fica bloqueado na hora e tudo é apagado de vez em 30 dias, sozinho;
// até lá o admin desfaz em "Em exclusão".
//
// A frase é gerada UMA vez por abertura (fechar e abrir gera outra) e não dá
// para colar nem arrastar: é para ler e digitar. O servidor confere de novo
// (admin, buffet do admin, a própria conta e o número de WhatsApp).
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  diaEmTexto, fraseConfere, gerarFraseDeExclusao, invalidarSituacaoDoBuffet, previaDaExclusao,
  MOTIVO_PROTEGIDO_ADMIN, MOTIVO_PROTEGIDO_VOCE, MOTIVO_TEM_WHATSAPP,
  type MembroQueSai, type PreviaExclusao,
} from '@/lib/buffet-situacao';
import { mudarSituacaoDoBuffet } from '@/lib/supabase-store';

const TRINTA_DIAS_MS = 30 * 86_400_000;

interface Props {
  /** Aberto quando não é nulo. */
  ownerId: string | null;
  nome: string;
  onFechar: () => void;
  onExcluido: (apagarEm: string | null) => void;
}

const quantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "3 eventos, 1 ação, 2 operações, 15 clientes e 20 negócios" */
function oQueVaiJunto(c: PreviaExclusao['contagens']): string {
  const partes = [
    quantos(c.eventos, 'evento', 'eventos'),
    quantos(c.acoes, 'ação', 'ações'),
    quantos(c.operacoes, 'operação', 'operações'),
    quantos(c.clientes, 'cliente', 'clientes'),
  ];
  return `${partes.join(', ')} e ${quantos(c.negocios, 'negócio', 'negócios')}`;
}

function SeloDoMembro({ m }: { m: MembroQueSai }) {
  const [texto, tom] = m.em_outro_buffet
    ? ['Continua em outro buffet', 'bg-petrol/10 text-petrol']
    : m.tem_login
      ? ['Com login', 'bg-destructive/10 text-destructive']
      : ['Sem login', 'bg-muted text-muted-foreground'];
  return (
    <span className={cn('shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-semibold', tom)}>
      {texto}
    </span>
  );
}

export default function ExcluirBuffetDialog({ ownerId, nome, onFechar, onExcluido }: Props) {
  // O último buffet aberto continua desenhado enquanto a caixa some (a
  // animação de saída roda com `ownerId` já nulo).
  const ultimo = useRef<{ ownerId: string; nome: string } | null>(null);
  if (ownerId) ultimo.current = { ownerId, nome };
  // Cada abertura conta uma: é a chave do conteúdo, que nasce de novo e
  // sorteia outra frase mesmo que o mesmo buffet seja reaberto.
  const aberturas = useRef(0);
  const estavaAberto = useRef(false);
  if (!!ownerId && !estavaAberto.current) aberturas.current += 1;
  estavaAberto.current = !!ownerId;
  const alvo = ultimo.current;

  return (
    <Dialog open={!!ownerId} onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogContent className="glass-strong max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {alvo && (
          <Conteudo
            key={aberturas.current}
            ownerId={alvo.ownerId}
            nome={alvo.nome}
            aberto={!!ownerId}
            onFechar={onFechar}
            onExcluido={onExcluido}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({
  ownerId, nome, aberto, onFechar, onExcluido,
}: { ownerId: string; nome: string; aberto: boolean; onFechar: () => void; onExcluido: (apagarEm: string | null) => void }) {
  const qc = useQueryClient();
  const [frase] = useState(() => gerarFraseDeExclusao(nome || null));
  const [digitada, setDigitada] = useState('');
  const [enviando, setEnviando] = useState(false);
  const nomeNaTela = nome || 'este buffet';
  const diaDoFim = diaEmTexto(new Date(Date.now() + TRINTA_DIAS_MS).toISOString());

  const previa = useQuery({
    queryKey: ['admin-buffet-previa-exclusao', ownerId],
    enabled: aberto,
    queryFn: () => previaDaExclusao(ownerId),
    // A prévia é a foto de agora: cada abertura busca de novo.
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const p = previa.data;

  const motivoDoBloqueio = !p ? null
    : p.protegido
      ? (p.motivo_protecao === 'voce_mesmo' ? MOTIVO_PROTEGIDO_VOCE : MOTIVO_PROTEGIDO_ADMIN)
      : p.tem_whatsapp ? MOTIVO_TEM_WHATSAPP : null;
  const confere = fraseConfere(digitada, frase);
  const podeExcluir = !!p && !motivoDoBloqueio && confere && !enviando;

  const excluir = async () => {
    if (!podeExcluir) return;
    setEnviando(true);
    try {
      const r = await mudarSituacaoDoBuffet(ownerId, 'excluir');
      const dia = diaEmTexto(r.apagar_em);
      toast.success(dia ? `${nomeNaTela} vai ser apagado em ${dia}.` : `${nomeNaTela} vai ser apagado em 30 dias.`, {
        description: 'Até lá dá para desfazer em Em exclusão.',
      });
      if (r.aviso) toast.warning(r.aviso);
      onExcluido(r.apagar_em);
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível excluir o buffet. Tente de novo.');
    } finally {
      setEnviando(false);
      // Também no erro: a lista da tela podia estar velha.
      invalidarSituacaoDoBuffet(qc, ownerId);
    }
  };

  return (
    <>
      <DialogHeader>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0 space-y-1">
            <DialogTitle>Excluir o buffet?</DialogTitle>
            <DialogDescription className="leading-relaxed [overflow-wrap:anywhere]">
              Tem certeza que quer excluir {nomeNaTela}? O buffet fica bloqueado agora e tudo é apagado de vez
              em {diaDoFim}. Até lá dá para desfazer em Em exclusão.
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>

      {previa.isPending && aberto ? (
        <div className="flex items-center justify-center py-6" aria-busy="true">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : previa.isError ? (
        <p className="text-[13px] text-destructive" role="alert">
          {(previa.error as Error)?.message || 'Não foi possível carregar o que sai junto.'}
        </p>
      ) : p ? (
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-[12.5px] font-semibold text-foreground">Saem junto ({p.membros.length})</p>
            {p.membros.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">Nenhum membro na equipe.</p>
            ) : (
              <ul className="max-h-48 overflow-y-auto rounded-lg border border-border" aria-label="Membros que saem junto">
                {p.membros.map((m) => (
                  <li key={m.member_id}
                    className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2 last:border-0">
                    <span className="min-w-0 text-[13px] text-foreground [overflow-wrap:anywhere]">
                      {m.nome}{m.email ? ` · ${m.email}` : ''}
                    </span>
                    <SeloDoMembro m={m} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-[12.5px] text-muted-foreground">Vão junto: {oQueVaiJunto(p.contagens)}.</p>
          {motivoDoBloqueio && (
            <p className="text-[12.5px] font-medium text-warning" role="alert">{motivoDoBloqueio}</p>
          )}
        </div>
      ) : null}

      <div>
        <label htmlFor="frase-de-exclusao" className="mb-1 block text-xs font-medium text-muted-foreground">
          Para confirmar, digite: <span className="select-none font-mono text-foreground">{frase}</span>
        </label>
        <Input
          id="frase-de-exclusao"
          value={digitada}
          onChange={(e) => setDigitada(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          // A frase é para ler e digitar: colar ou arrastar não entra.
          onPaste={(e) => e.preventDefault()}
          onDrop={(e) => e.preventDefault()}
          onKeyDown={(e) => { if (e.key === 'Enter') void excluir(); }}
          disabled={enviando}
          // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
          // abertura; o Excluir já só acende com a frase certa.
          aria-invalid={!confere || undefined}
          className={cn(!confere && 'border-destructive')}
        />
      </div>

      <DialogFooter className="flex-row gap-2">
        <Button variant="outline" autoFocus className="flex-1 sm:flex-none" onClick={onFechar}>Cancelar</Button>
        <Button variant="destructive" className="flex-1 sm:flex-none" disabled={!podeExcluir} onClick={() => void excluir()}
          title={!confere && !enviando ? 'Preencha os campos com borda vermelha' : undefined}>
          {enviando ? 'Excluindo…' : 'Excluir buffet'}
        </Button>
      </DialogFooter>
    </>
  );
}
