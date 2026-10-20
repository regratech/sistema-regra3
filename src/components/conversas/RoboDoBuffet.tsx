// "Robô do buffet": quem o buffet é para o robô e o que ele sabe responder.
//
// Mora na tela de Conversas (botão no cabeçalho, ao lado de "WhatsApp do
// buffet") e só quem administra as conversas abre: o banco confere de novo em
// cada RPC. Duas abas:
//   1. Quem é o buffet: nome, história, jeito de falar e o que o buffet faz.
//      O robô se apresenta e responde com isso, e só com o do próprio buffet.
//   2. O que ele sabe: perguntas e respostas. As sugestões da equipe esperam
//      aprovação aqui; só o aprovado vale para o robô.
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bot, Check, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { cn } from '@/lib/utils';
import {
  GRUPOS_DO_PERFIL, LIMITE_DE_RESPOSTAS, LIMITE_PERGUNTA, LIMITE_RESPOSTA, ROTULO_ORIGEM,
  apagarConhecimento, buscarPerfilDoRobo, campoAcimaDoLimite, chavesRobo, decidirConhecimento,
  filtrarConhecimento, listarConhecimento, mensagemDoErroRobo, perfilMudou, perfilVazio,
  problemaNaResposta, salvarConhecimento, salvarPerfilDoRobo, separarConhecimento,
  type CampoDoPerfil, type Conhecimento, type PerfilDoRobo,
} from '@/lib/robo';

/** O contador de letras aparece quando o texto chega perto do limite. */
function Contador({ atual, limite }: { atual: number; limite: number }) {
  if (atual < limite * 0.8) return null;
  return (
    <span className={cn('text-[11.5px] tabular-nums', atual > limite ? 'text-destructive' : 'text-muted-foreground')}>
      {atual}/{limite}
    </span>
  );
}

function CampoDeTexto({
  campo, valor, onMudar,
}: {
  campo: CampoDoPerfil;
  valor: string;
  onMudar: (v: string) => void;
}) {
  const id = `robo-${campo.chave}`;
  // Nenhum campo do perfil é obrigatório, mas o que passa do limite trava o
  // Salvar: a borda vermelha mostra qual é (pedido da dona, 16/10/2026).
  const acima = valor.trim().length > campo.limite;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="flex items-center gap-1.5 text-[13px]">
          {campo.rotulo}
          <InfoDica compacto rotulo={`Sobre ${campo.rotulo.toLowerCase()}`}>{campo.dica}</InfoDica>
        </Label>
        <Contador atual={valor.trim().length} limite={campo.limite} />
      </div>
      {campo.linhas > 1 ? (
        <Textarea
          id={id}
          rows={campo.linhas}
          value={valor}
          placeholder={campo.exemplo}
          onChange={(e) => onMudar(e.target.value)}
          aria-invalid={acima || undefined}
          className={cn('resize-y text-[13.5px]', acima && 'border-destructive')}
        />
      ) : (
        <Input id={id} value={valor} placeholder={campo.exemplo} onChange={(e) => onMudar(e.target.value)}
          aria-invalid={acima || undefined} className={cn(acima && 'border-destructive')} />
      )}
    </div>
  );
}

// ── Aba 1: quem é o buffet ──────────────────────────────────────────────────

function AbaPerfil({ empresa }: { empresa: string }) {
  const qc = useQueryClient();
  const perfilQ = useQuery({ queryKey: chavesRobo.perfil(empresa), queryFn: buscarPerfilDoRobo });
  const gravado = perfilQ.data ?? null;
  const [tela, setTela] = useState<PerfilDoRobo>(perfilVazio);

  // O que veio do banco entra na tela só enquanto a pessoa não mexeu: a nova
  // busca de fundo não apaga o que ela está escrevendo.
  const [mexeu, setMexeu] = useState(false);
  useEffect(() => {
    if (gravado && !mexeu) setTela(gravado);
  }, [gravado, mexeu]);

  const mudar = <K extends keyof PerfilDoRobo>(chave: K, valor: PerfilDoRobo[K]) => {
    setMexeu(true);
    setTela((t) => ({ ...t, [chave]: valor }));
  };

  const salvar = useMutation({
    mutationFn: () => salvarPerfilDoRobo(tela),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: chavesRobo.perfil(empresa) });
      setMexeu(false);
      toast.success('Perfil do robô salvo');
    },
    onError: (e) => toast.error(mensagemDoErroRobo(e)),
  });

  if (perfilQ.isLoading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }
  if (perfilQ.isError && !gravado) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p className="text-[13.5px] text-muted-foreground">{mensagemDoErroRobo(perfilQ.error, 'Não foi possível carregar o perfil.')}</p>
        <Button variant="outline" onClick={() => void perfilQ.refetch()}>Tentar de novo</Button>
      </div>
    );
  }

  const mudou = !!gravado && perfilMudou(gravado, tela);
  const acima = campoAcimaDoLimite(tela);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-1 pb-4 pt-2">
        {GRUPOS_DO_PERFIL.map((grupo) => (
          <section key={grupo.titulo} className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-foreground">
              {grupo.titulo}
              <InfoDica rotulo={`Sobre ${grupo.titulo.toLowerCase()}`}>{grupo.dica}</InfoDica>
            </h3>
            {grupo.campos.map((campo) => (
              <CampoDeTexto
                key={campo.chave}
                campo={campo}
                valor={tela[campo.chave] ?? ''}
                onMudar={(v) => mudar(campo.chave, v)}
              />
            ))}
            {grupo.titulo === 'Jeito de falar' && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <Label htmlFor="robo-emoji" className="text-[13px]">Usar emojis nas mensagens</Label>
                <Switch id="robo-emoji" checked={tela.usa_emoji} onCheckedChange={(v) => mudar('usa_emoji', v)} />
              </div>
            )}
          </section>
        ))}
      </div>
      <div className="flex items-center justify-end gap-3 border-t border-border pt-3">
        {acima && <p className="mr-auto text-[12.5px] text-destructive">{acima.rotulo}: texto acima do limite</p>}
        <Button onClick={() => salvar.mutate()} disabled={!mudou || !!acima || salvar.isPending}>
          {salvar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Salvar
        </Button>
      </div>
    </div>
  );
}

// ── Aba 2: o que ele sabe ───────────────────────────────────────────────────

interface Rascunho { id: string | null; pergunta: string; resposta: string }

function EditorDeResposta({
  rascunho, onMudar, onCancelar, onSalvar, salvando,
}: {
  rascunho: Rascunho;
  onMudar: (r: Rascunho) => void;
  onCancelar: () => void;
  onSalvar: () => void;
  salvando: boolean;
}) {
  const problema = problemaNaResposta(rascunho.pergunta, rascunho.resposta);
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido (as mesmas regras de
  // problemaNaResposta, campo a campo).
  const faltaPergunta = rascunho.pergunta.trim().length < 3 || rascunho.pergunta.trim().length > LIMITE_PERGUNTA;
  const faltaResposta = !rascunho.resposta.trim() || rascunho.resposta.trim().length > LIMITE_RESPOSTA;
  return (
    <div className="space-y-3 rounded-lg border border-primary/40 bg-muted/30 p-3">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="robo-pergunta" className="text-[13px]">Quando o cliente perguntar *</Label>
          <Contador atual={rascunho.pergunta.trim().length} limite={LIMITE_PERGUNTA} />
        </div>
        <Input
          id="robo-pergunta"
          autoFocus
          value={rascunho.pergunta}
          placeholder="Aceita animal de estimação?"
          onChange={(e) => onMudar({ ...rascunho, pergunta: e.target.value })}
          aria-invalid={faltaPergunta || undefined}
          className={cn(faltaPergunta && 'border-destructive')}
        />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="robo-resposta" className="text-[13px]">O robô responde *</Label>
          <Contador atual={rascunho.resposta.trim().length} limite={LIMITE_RESPOSTA} />
        </div>
        <Textarea
          id="robo-resposta"
          rows={3}
          value={rascunho.resposta}
          placeholder="Aceitamos pets na área do jardim, com o tutor responsável."
          onChange={(e) => onMudar({ ...rascunho, resposta: e.target.value })}
          aria-invalid={faltaResposta || undefined}
          className={cn('resize-y text-[13.5px]', faltaResposta && 'border-destructive')}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancelar} disabled={salvando}>Cancelar</Button>
        <Button
          onClick={onSalvar}
          disabled={!!problema || salvando}
          title={!salvando && problema ? (faltaPergunta || faltaResposta ? 'Preencha os campos com borda vermelha' : problema) : undefined}
        >
          {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
          Salvar
        </Button>
      </div>
    </div>
  );
}

function PerguntaEResposta({ k }: { k: Conhecimento }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-[13.5px] font-medium text-foreground">{k.pergunta}</p>
      <p className="whitespace-pre-line text-[13px] text-muted-foreground">{k.resposta}</p>
    </div>
  );
}

function AbaConhecimento({ empresa }: { empresa: string }) {
  const qc = useQueryClient();
  const listaQ = useQuery({ queryKey: chavesRobo.conhecimento(empresa), queryFn: listarConhecimento });
  const { sugeridos, aprovados } = useMemo(() => separarConhecimento(listaQ.data ?? []), [listaQ.data]);

  const [busca, setBusca] = useState('');
  const visiveis = useMemo(() => filtrarConhecimento(aprovados, busca), [aprovados, busca]);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [apagando, setApagando] = useState<Conhecimento | null>(null);

  const atualizar = () => qc.invalidateQueries({ queryKey: chavesRobo.conhecimento(empresa) });

  const salvar = useMutation({
    mutationFn: (r: Rascunho) => salvarConhecimento(r.id, r.pergunta, r.resposta),
    onSuccess: async (_id, r) => {
      await atualizar();
      setRascunho(null);
      toast.success(r.id ? 'Resposta atualizada' : 'O robô aprendeu uma resposta nova');
    },
    onError: (e) => toast.error(mensagemDoErroRobo(e)),
  });

  const decidir = useMutation({
    mutationFn: ({ id, aprovar }: { id: string; aprovar: boolean }) => decidirConhecimento(id, aprovar),
    onSuccess: async (_v, { aprovar }) => {
      await atualizar();
      toast.success(aprovar ? 'Aprovada: o robô passa a usar esta resposta' : 'Sugestão recusada');
    },
    onError: (e) => toast.error(mensagemDoErroRobo(e)),
  });

  const apagar = useMutation({
    mutationFn: (id: string) => apagarConhecimento(id),
    onSuccess: async () => {
      await atualizar();
      setApagando(null);
      toast.success('Resposta apagada');
    },
    onError: (e) => toast.error(mensagemDoErroRobo(e)),
  });

  if (listaQ.isLoading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }
  if (listaQ.isError && !listaQ.data) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p className="text-[13.5px] text-muted-foreground">{mensagemDoErroRobo(listaQ.error, 'Não foi possível carregar as respostas.')}</p>
        <Button variant="outline" onClick={() => void listaQ.refetch()}>Tentar de novo</Button>
      </div>
    );
  }

  const noLimite = aprovados.length >= LIMITE_DE_RESPOSTAS;
  const ocupado = decidir.isPending || salvar.isPending;

  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-1 pb-4 pt-2">
      {sugeridos.length > 0 && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-foreground">
            Esperando aprovação ({sugeridos.length})
            <InfoDica rotulo="Sobre as sugestões">
              A equipe sugere o que o robô deveria saber, a partir das conversas. Nada daqui vale para o robô antes de você aprovar. Dá para corrigir o texto antes.
            </InfoDica>
          </h3>
          {sugeridos.map((k) => (
            rascunho?.id === k.id ? (
              <EditorDeResposta
                key={k.id}
                rascunho={rascunho}
                onMudar={setRascunho}
                onCancelar={() => setRascunho(null)}
                onSalvar={() => salvar.mutate(rascunho)}
                salvando={salvar.isPending}
              />
            ) : (
              <div key={k.id} className="space-y-3 rounded-lg border border-warning/50 bg-warning/5 p-3">
                <PerguntaEResposta k={k} />
                <p className="text-[12px] text-muted-foreground">{ROTULO_ORIGEM[k.origem]}</p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="ghost" size="sm" disabled={ocupado}
                    onClick={() => decidir.mutate({ id: k.id, aprovar: false })}
                  >
                    <X className="h-4 w-4" /> Recusar
                  </Button>
                  <Button
                    variant="outline" size="sm" disabled={ocupado}
                    onClick={() => setRascunho({ id: k.id, pergunta: k.pergunta, resposta: k.resposta })}
                  >
                    <Pencil className="h-4 w-4" /> Corrigir
                  </Button>
                  <Button
                    size="sm" disabled={ocupado || noLimite}
                    onClick={() => decidir.mutate({ id: k.id, aprovar: true })}
                  >
                    <Check className="h-4 w-4" /> Aprovar
                  </Button>
                </div>
              </div>
            )
          ))}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-foreground">
            O robô já sabe ({aprovados.length} de {LIMITE_DE_RESPOSTAS})
            <InfoDica rotulo="Sobre as respostas">
              Perguntas que os clientes costumam fazer e a resposta do buffet: estacionamento, o que está incluso, acessibilidade. O robô usa só as daqui e, quando não sabe, passa para a equipe.
            </InfoDica>
          </h3>
          {!rascunho && (
            <Button size="sm" disabled={noLimite} onClick={() => setRascunho({ id: null, pergunta: '', resposta: '' })}>
              <Plus className="h-4 w-4" /> Nova resposta
            </Button>
          )}
        </div>

        {rascunho && rascunho.id === null && (
          <EditorDeResposta
            rascunho={rascunho}
            onMudar={setRascunho}
            onCancelar={() => setRascunho(null)}
            onSalvar={() => salvar.mutate(rascunho)}
            salvando={salvar.isPending}
          />
        )}

        {aprovados.length > 5 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar pergunta ou resposta"
              aria-label="Buscar pergunta ou resposta"
              className="pl-8"
            />
          </div>
        )}

        {aprovados.length === 0 && !rascunho ? (
          <div className="flex flex-col items-center rounded-lg border border-dashed border-border px-6 py-8 text-center">
            <Bot className="mb-2 h-7 w-7 text-muted-foreground/50" />
            <p className="text-[13.5px] text-muted-foreground">O robô ainda não sabe nenhuma resposta do buffet</p>
          </div>
        ) : visiveis.length === 0 && busca.trim() ? (
          <p className="py-4 text-center text-[13px] text-muted-foreground">Nada encontrado</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {visiveis.map((k) => (
              <li key={k.id} className="p-3">
                {rascunho?.id === k.id ? (
                  <EditorDeResposta
                    rascunho={rascunho}
                    onMudar={setRascunho}
                    onCancelar={() => setRascunho(null)}
                    onSalvar={() => salvar.mutate(rascunho)}
                    salvando={salvar.isPending}
                  />
                ) : (
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1"><PerguntaEResposta k={k} /></div>
                    <Button
                      variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Editar resposta"
                      disabled={!!rascunho}
                      onClick={() => setRascunho({ id: k.id, pergunta: k.pergunta, resposta: k.resposta })}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                      aria-label="Apagar resposta"
                      onClick={() => setApagando(k)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!apagando}
        onOpenChange={(v) => { if (!v) setApagando(null); }}
        title="Apagar esta resposta?"
        description={apagando ? `O robô deixa de saber responder "${apagando.pergunta}".` : undefined}
        confirmLabel="Apagar"
        destrutiva
        onConfirm={() => { if (apagando) apagar.mutate(apagando.id); }}
      />
    </div>
  );
}

// ── A janela ────────────────────────────────────────────────────────────────

export default function RoboDoBuffet({
  aberto, onFechar, empresa,
}: {
  aberto: boolean;
  onFechar: () => void;
  empresa: string;
}) {
  const [aba, setAba] = useState<'perfil' | 'sabe'>('perfil');
  // A contagem das sugestões na aba vem do mesmo cache da lista.
  const listaQ = useQuery({
    queryKey: chavesRobo.conhecimento(empresa),
    queryFn: listarConhecimento,
    enabled: aberto,
  });
  const sugestoes = (listaQ.data ?? []).filter((k) => k.situacao === 'sugerido').length;

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <DialogContent className="glass-strong flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <TituloComDica dica="Quem o buffet é e o que o robô sabe responder no WhatsApp. Tudo aqui vale só para este buffet.">
            Robô do buffet
          </TituloComDica>
        </DialogHeader>
        <Tabs value={aba} onValueChange={(v) => setAba(v as 'perfil' | 'sabe')} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="perfil">Quem é o buffet</TabsTrigger>
            <TabsTrigger value="sabe">
              O que ele sabe
              {sugestoes > 0 && (
                <span className="ml-1.5 rounded-full bg-warning px-1.5 text-[11px] font-semibold text-warning-foreground">
                  {sugestoes}
                </span>
              )}
            </TabsTrigger>
          </TabsList>
          <TabsContent forceMount value="perfil" className="mt-2 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <AbaPerfil empresa={empresa} />
          </TabsContent>
          <TabsContent forceMount value="sabe" className="mt-2 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <AbaConhecimento empresa={empresa} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
