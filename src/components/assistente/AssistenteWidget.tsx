// Assistente de suporte — botão flutuante + painel lateral.
//
// Fica montado em todas as telas (via App.tsx), mas carregado sob demanda:
// quem nunca abre o assistente não paga o custo dele no bundle inicial.
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useUltimaConversa, useMensagens, useMeusTickets } from '@/hooks/use-assistente';
import { perguntar, abrirTicket, corpoDoChamado, type Mensagem } from '@/lib/assistente';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MessageCircleQuestion, Send, LifeBuoy } from 'lucide-react';

type Linha = Pick<Mensagem, 'id' | 'papel' | 'conteudo'>;

const SUGESTOES = [
  'Como eu crio uma campanha?',
  'Onde vejo o que está atrasado?',
  'Como adiciono alguém à minha equipe?',
];

const STATUS_LABEL: Record<string, string> = {
  aberto: 'Aberto',
  em_andamento: 'Em andamento',
  resolvido: 'Resolvido',
};

export default function AssistenteWidget() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const qc = useQueryClient();

  const [aberto, setAberto] = useState(false);
  const [conversaId, setConversaId] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [texto, setTexto] = useState('');
  const [parcial, setParcial] = useState('');   // resposta chegando token a token
  const [enviando, setEnviando] = useState(false);

  const [chamadoAberto, setChamadoAberto] = useState(false);
  const [assunto, setAssunto] = useState('');
  const [descricao, setDescricao] = useState('');
  const [salvandoChamado, setSalvandoChamado] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fimRef = useRef<HTMLDivElement | null>(null);

  const { data: ultima } = useUltimaConversa(aberto);
  const { data: historico } = useMensagens(aberto ? conversaId : null);
  const { data: tickets = [] } = useMeusTickets(aberto);

  // Reabre na última conversa em vez de começar do zero a cada visita.
  useEffect(() => {
    if (ultima && !conversaId) setConversaId(ultima);
  }, [ultima, conversaId]);

  useEffect(() => {
    if (historico) setLinhas(historico.map((m) => ({ id: m.id, papel: m.papel, conteudo: m.conteudo })));
  }, [historico]);

  // Só rola sozinho enquanto o painel está aberto — evita mexer no scroll da página.
  useEffect(() => {
    if (aberto) fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [linhas, parcial, aberto]);

  // Fechar o painel cancela a requisição em voo: sem isso a resposta continua
  // sendo baixada (e cobrada) para uma tela que ninguém está vendo.
  useEffect(() => {
    if (!aberto) abortRef.current?.abort();
  }, [aberto]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const enviar = async (pergunta: string) => {
    const limpa = pergunta.trim();
    if (!limpa || enviando) return;

    setTexto('');
    setParcial('');
    setEnviando(true);
    setLinhas((l) => [...l, { id: `local-${Date.now()}`, papel: 'user', conteudo: limpa }]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const { conversaId: id, texto: resposta } = await perguntar(
        { mensagem: limpa, conversaId, tela: pathname },
        (delta) => setParcial((p) => p + delta),
        ctrl.signal,
      );
      setConversaId(id);
      setLinhas((l) => [...l, { id: `local-${Date.now()}-r`, papel: 'assistant', conteudo: resposta }]);
      setParcial('');
      // A conversa mudou no banco; a próxima abertura do painel busca de novo.
      qc.invalidateQueries({ queryKey: ['assistente-mensagens', id] });
    } catch (e) {
      if (ctrl.signal.aborted) return;   // fechou o painel no meio: silêncio é o certo
      setParcial('');
      const msg = (e as Error).message || 'Não foi possível falar com o assistente.';
      toast.error(msg);
      setLinhas((l) => [...l, { id: `erro-${Date.now()}`, papel: 'assistant', conteudo: msg }]);
    } finally {
      setEnviando(false);
      abortRef.current = null;
    }
  };

  const enviarChamado = async () => {
    if (!user) return;
    if (!assunto.trim()) { toast.error('Informe o assunto'); return; }
    if (!descricao.trim()) { toast.error('Descreva a dúvida'); return; }

    setSalvandoChamado(true);
    try {
      await abrirTicket({
        userId: user.id,
        assunto: assunto.trim(),
        // O histórico vai anexado só quando existe conversa — o usuário vê no
        // aviso do diálogo que a conversa será enviada junto.
        mensagem: corpoDoChamado(descricao.trim(), linhas as Mensagem[]),
        conversaId,
      });
      toast.success('Chamado aberto. A equipe da Regra 3 responde por aqui.');
      setChamadoAberto(false);
      setAssunto('');
      setDescricao('');
      qc.invalidateQueries({ queryKey: ['meus-tickets'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao abrir o chamado');
    } finally {
      setSalvandoChamado(false);
    }
  };

  if (!user) return null;

  const vazio = linhas.length === 0 && !parcial;
  const fmt = (iso: string) => { try { return format(parseISO(iso), 'dd/MM/yyyy'); } catch { return '—'; } };

  return (
    <>
      {/* Botão flutuante */}
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label="Abrir o assistente de suporte"
        className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-primary/40"
      >
        <MessageCircleQuestion className="h-6 w-6" />
      </button>

      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border px-5 py-4 text-left">
            <SheetTitle className="flex items-center gap-2 text-base">
              <MessageCircleQuestion className="h-5 w-5 text-primary" /> Assistente Regra 3
            </SheetTitle>
            <SheetDescription className="text-xs">
              Tire dúvidas sobre o sistema e o método. Se ele não souber, você abre um chamado.
            </SheetDescription>
          </SheetHeader>

          <Tabs defaultValue="conversa" className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-5 mt-3 grid w-auto grid-cols-2">
              <TabsTrigger value="conversa">Conversa</TabsTrigger>
              <TabsTrigger value="chamados">
                Meus chamados{tickets.length > 0 ? ` (${tickets.length})` : ''}
              </TabsTrigger>
            </TabsList>

            {/* ── Conversa ── */}
            <TabsContent value="conversa" className="flex min-h-0 flex-1 flex-col gap-0 data-[state=inactive]:hidden">
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
                {vazio && (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Pergunte o que quiser sobre o sistema. Por exemplo:
                    </p>
                    {SUGESTOES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => enviar(s)}
                        className="block w-full rounded-lg border border-border px-3 py-2 text-left text-sm text-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.04]"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}

                {linhas.map((m) => (
                  <div key={m.id} className={m.papel === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                    <div
                      className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                        m.papel === 'user'
                          ? 'rounded-br-sm bg-primary text-primary-foreground'
                          : 'rounded-bl-sm bg-muted text-foreground'
                      }`}
                    >
                      {m.conteudo}
                    </div>
                  </div>
                ))}

                {parcial && (
                  <div className="flex justify-start">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-muted px-3.5 py-2 text-sm leading-relaxed text-foreground">
                      {parcial}
                    </div>
                  </div>
                )}

                {enviando && !parcial && (
                  <div className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    Pensando...
                  </div>
                )}

                <div ref={fimRef} />
              </div>

              <div className="border-t border-border px-5 py-3">
                <div className="flex items-end gap-2">
                  <Textarea
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(texto); }
                    }}
                    placeholder="Escreva sua dúvida..."
                    rows={1}
                    maxLength={2000}
                    className="max-h-32 min-h-[40px] resize-none py-2"
                  />
                  <Button size="icon" onClick={() => enviar(texto)} disabled={enviando || !texto.trim()}
                    aria-label="Enviar pergunta">
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
                <button
                  type="button"
                  onClick={() => setChamadoAberto(true)}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-primary"
                >
                  <LifeBuoy className="h-3.5 w-3.5" /> Falar com o suporte da Regra 3
                </button>
              </div>
            </TabsContent>

            {/* ── Chamados ── */}
            <TabsContent value="chamados" className="min-h-0 flex-1 overflow-y-auto px-5 py-4 data-[state=inactive]:hidden">
              {tickets.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Você ainda não abriu nenhum chamado.
                </p>
              ) : (
                <div className="space-y-3">
                  {tickets.map((t) => (
                    <div key={t.id} className="rounded-lg border border-border p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-foreground">{t.assunto}</p>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                          t.status === 'resolvido' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
                        }`}>
                          {STATUS_LABEL[t.status] ?? t.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">Aberto em {fmt(t.created_at)}</p>
                      {t.resposta && (
                        <div className="mt-2 rounded-md bg-muted/60 p-2.5">
                          <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Resposta da Regra 3
                          </p>
                          <p className="whitespace-pre-wrap text-sm text-foreground">{t.resposta}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </SheetContent>
      </Sheet>

      {/* Abertura de chamado */}
      <Dialog open={chamadoAberto} onOpenChange={setChamadoAberto}>
        <DialogContent className="glass-strong sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Falar com o suporte</DialogTitle>
            <DialogDescription>
              A equipe da Regra 3 responde pelo painel do assistente, na aba "Meus chamados".
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Assunto</label>
              <Input value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={200}
                placeholder="Ex.: não consigo criar campanha" autoFocus />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">O que aconteceu</label>
              <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={5}
                maxLength={4000} placeholder="Descreva a dúvida ou o problema com o máximo de detalhe." />
            </div>
            {linhas.length > 0 && (
              <p className="text-xs text-muted-foreground">
                A conversa com o assistente ({linhas.length} mensagens) será enviada junto para dar contexto.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setChamadoAberto(false)}>Cancelar</Button>
            <Button onClick={enviarChamado} disabled={salvandoChamado}>
              {salvandoChamado ? 'Enviando...' : 'Abrir chamado'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
