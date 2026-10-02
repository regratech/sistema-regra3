// Ligar ao meu celular: o link de assinatura da agenda comercial.
//
// Só de ida. A pessoa gera um link secreto e assina na agenda do iPhone, do
// Google ou do Outlook; a agenda do celular busca de tempos em tempos os
// compromissos em que ela é responsável ou participa (Edge Function
// agenda-feed). Nada volta do celular para o Regra+.
//
// O link aparece UMA VEZ, logo depois de gerado: o banco guarda só o hash do
// token. Fechou a janela, não há como mostrar de novo; para outro aparelho,
// gera-se outro link (e o anterior para de funcionar).
//
// Não depende de podeEditar: o link não grava nada no CRM e só mostra o que a
// pessoa já vê na tela, então quem só lê também pode levar a própria agenda
// para o celular (a Agenda mostra o item para todos pelo mesmo motivo).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, Loader2, Mail, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Abas, inputCls } from './Campos';
import { cn } from '@/lib/utils';
import {
  DETALHES_DO_LINK, desligarLink, gerarLink, linkGoogleAssinar, linkOutlookAssinar,
  linkOutlookTrabalhoAssinar, linkWebcal, rotuloDaSituacao, rotuloDoModo, situacaoDoLink,
  type DetalheDoLink,
} from '@/lib/agenda-celular';

const CHAVE = ['crm', 'agenda-celular'] as const;

type Aba = 'iphone' | 'google' | 'outlook';

const ABAS: { value: Aba; label: string }[] = [
  { value: 'iphone', label: 'iPhone' },
  { value: 'google', label: 'Android e Google' },
  { value: 'outlook', label: 'Outlook' },
];

/** A aba que abre primeiro: a do aparelho em que a pessoa está. */
function abaDoAparelho(): Aba {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPhone|iPad|iPod|Macintosh/i.test(ua)) return 'iphone';
  if (/Windows/i.test(ua)) return 'outlook';
  return 'google';
}

const botaoGrande =
  'inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-[13.5px] font-semibold transition-colors';

export default function LigarCelularDialog({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const qc = useQueryClient();
  const situacao = useQuery({ queryKey: CHAVE, queryFn: situacaoDoLink, enabled: aberto, retry: false });
  const [url, setUrl] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<DetalheDoLink>('reservado');
  const [followUps, setFollowUps] = useState(true);
  const [aba, setAba] = useState<Aba>(abaDoAparelho);
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState<null | 'outro' | 'desligar'>(null);
  const campo = useRef<HTMLInputElement>(null);

  // O link só vive enquanto a janela está aberta.
  useEffect(() => {
    if (!aberto) { setUrl(null); setConfirmar(null); }
  }, [aberto]);

  // Gerar outro parte do que o link atual já usa.
  const s = situacao.data;
  useEffect(() => {
    if (s?.ligado) {
      setDetalhe(s.detalhe ?? 'reservado');
      setFollowUps(s.incluir_follow_up ?? true);
    }
  }, [s?.ligado, s?.detalhe, s?.incluir_follow_up]);

  async function gerar() {
    setOcupado(true);
    try {
      const novo = await gerarLink(detalhe, followUps);
      setUrl(novo);
      await qc.invalidateQueries({ queryKey: CHAVE });
      toast.success('Link gerado', { description: 'Copie agora: ele só aparece esta vez.' });
    } catch (e) {
      toast.error('Não foi possível gerar o link', { description: (e as Error).message });
    } finally {
      setOcupado(false);
    }
  }

  async function desligar() {
    setOcupado(true);
    try {
      await desligarLink();
      setUrl(null);
      await qc.invalidateQueries({ queryKey: CHAVE });
      toast.success('Agenda desligada do celular', {
        description: 'Na próxima atualização a agenda assinada fica vazia.',
      });
    } catch (e) {
      toast.error('Não foi possível desligar', { description: (e as Error).message });
    } finally {
      setOcupado(false);
    }
  }

  async function copiar(): Promise<boolean> {
    if (!url) return false;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copiado');
      return true;
    } catch {
      // Sem permissão de área de transferência (http, navegador antigo): o link
      // fica selecionado para a pessoa copiar na mão.
      campo.current?.focus();
      campo.current?.select();
      toast.message('O link está selecionado', { description: 'Copie com Ctrl+C ou segurando o dedo sobre ele.' });
      return false;
    }
  }

  // Logo depois de gerar, a situação ainda está sendo relida: o link na mão já basta.
  const ligado = !!s?.ligado || !!url;

  return (
    <>
      <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <TituloComDica
              className="pr-6"
              dica={
                <>
                  Os compromissos em que você é responsável ou participa aparecem sozinhos na agenda do seu
                  celular, de 30 dias atrás até seis meses à frente. É só de ida: mudar ou apagar lá não muda
                  nada no Regra+. Os dados escolhidos vão para a agenda do Google, da Apple ou da Microsoft que
                  você usar e passam a seguir as regras de privacidade dessa empresa. Quem tiver o link vê a sua
                  agenda: não mande para ninguém.
                </>
              }
            >
              Ligar ao meu celular
            </TituloComDica>
          </DialogHeader>

          {situacao.isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Carregando" />
            </div>
          ) : situacao.isError ? (
            <div className="space-y-3 py-4 text-center">
              <p className="text-[13.5px] text-foreground">Não foi possível ver a situação do link.</p>
              <p className="text-[12.5px] text-muted-foreground">{(situacao.error as Error)?.message}</p>
              <Button variant="outline" className="h-11" onClick={() => situacao.refetch()}>Tentar de novo</Button>
            </div>
          ) : (
            <div className="space-y-4">
              {s?.ligado && (
                <div className="rounded-lg border border-border px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-foreground">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden />
                    <span className="min-w-0">{rotuloDaSituacao(s)}</span>
                    <InfoDica rotulo="Sobre: quando o celular atualiza">
                      O celular atualiza sozinho de tempos em tempos: iPhone e Mac mais ou menos de hora em hora,
                      Outlook e Google de algumas horas a um dia. Mudança de última hora se confere no Regra+.
                      O link só aparece na hora em que é gerado: para assinar em outro aparelho, gere outro.
                    </InfoDica>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-muted-foreground">{rotuloDoModo(s)}</p>
                </div>
              )}

              {!ligado && (
                <EscolhaDoLink
                  detalhe={detalhe}
                  onDetalhe={setDetalhe}
                  followUps={followUps}
                  onFollowUps={setFollowUps}
                />
              )}

              {url && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[12.5px] font-medium text-muted-foreground">Seu link</span>
                    <div className="flex gap-2">
                      <input
                        ref={campo}
                        readOnly
                        value={url}
                        aria-label="Seu link"
                        onFocus={(e) => e.currentTarget.select()}
                        className={cn(inputCls, 'min-w-0 flex-1 font-mono text-[12px]')}
                      />
                      <Button type="button" variant="outline" className="h-11 shrink-0 gap-1.5" onClick={copiar}>
                        <Copy className="h-4 w-4" /> Copiar
                      </Button>
                    </div>
                    <p className="rounded-lg bg-warning/5 px-3 py-2 text-[12.5px] text-warning">
                      Copie agora: o link só aparece esta vez. Se perder, gere outro.
                    </p>
                  </div>

                  <Abas abas={ABAS} ativa={aba} onChange={setAba} />

                  {aba === 'iphone' && (
                    <div className="space-y-2.5">
                      <a href={linkWebcal(url)} className={cn(botaoGrande, 'bg-primary text-primary-foreground hover:bg-primary/90')}>
                        <Smartphone className="h-4 w-4" /> Assinar no iPhone ou no Mac
                      </a>
                      <Passos
                        dica={
                          <>
                            Gerou o link no computador? No iPhone, vá em Ajustes, Calendário, Contas, Adicionar
                            conta, Outra, Adicionar calendário assinado e cole o link.
                          </>
                        }
                      >
                        <li>No iPhone, toque no botão acima.</li>
                        <li>Toque em Assinar e depois em OK.</li>
                      </Passos>
                    </div>
                  )}

                  {aba === 'google' && (
                    <div className="space-y-2.5">
                      <a
                        href={linkGoogleAssinar}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => { void copiar(); }}
                        className={cn(botaoGrande, 'bg-primary text-primary-foreground hover:bg-primary/90')}
                      >
                        <ExternalLink className="h-4 w-4" /> Copiar e abrir o Google Agenda
                      </a>
                      <Passos
                        dica={
                          <>
                            A página de adicionar por URL só abre no navegador do computador, ou no celular com o
                            navegador em modo computador: o aplicativo do Google Agenda não tem essa opção. O Google
                            atualiza quando quer, de algumas horas a um dia. Se a agenda não aparecer no Android,
                            abra o aplicativo, entre em Configurações e ligue a sincronização dela.
                          </>
                        }
                      >
                        <li>No navegador do computador, cole o link em URL da agenda.</li>
                        <li>Clique em Adicionar agenda.</li>
                        <li>No Android, ela aparece sozinha no aplicativo do Google Agenda.</li>
                      </Passos>
                    </div>
                  )}

                  {aba === 'outlook' && (
                    <div className="space-y-2.5">
                      <a
                        href={linkOutlookAssinar(url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(botaoGrande, 'bg-primary text-primary-foreground hover:bg-primary/90')}
                      >
                        <Mail className="h-4 w-4" /> Abrir no Outlook
                      </a>
                      <a
                        href={linkOutlookTrabalhoAssinar(url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(botaoGrande, 'border border-border text-foreground hover:bg-muted')}
                      >
                        Conta de trabalho ou escola
                      </a>
                      <Passos
                        dica={
                          <>
                            O Outlook atualiza de algumas horas a um dia. Depois de adicionada na web, a agenda
                            aparece também no aplicativo do Outlook no celular.
                          </>
                        }
                      >
                        <li>Entre na sua conta da Microsoft.</li>
                        <li>Confira o nome da agenda e clique em Importar.</li>
                      </Passos>
                    </div>
                  )}
                </div>
              )}

            </div>
          )}

          {!situacao.isLoading && !situacao.isError && (
            <DialogFooter className="flex-row gap-2">
              {ligado ? (
                <>
                  <Button
                    variant="ghost"
                    className="h-11 flex-1 text-destructive hover:text-destructive sm:flex-none"
                    disabled={ocupado}
                    onClick={() => setConfirmar('desligar')}
                  >
                    Desligar
                  </Button>
                  <Button
                    variant="outline"
                    className="h-11 flex-1 sm:flex-none"
                    disabled={ocupado}
                    onClick={() => {
                      // Parte do que o link atual usa; mudar aqui só vale para o novo.
                      setDetalhe(s?.detalhe ?? 'reservado');
                      setFollowUps(s?.incluir_follow_up ?? true);
                      setConfirmar('outro');
                    }}
                  >
                    Gerar outro link
                  </Button>
                </>
              ) : (
                <Button className="h-11 w-full gap-2 sm:w-auto" disabled={ocupado} onClick={gerar}>
                  {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
                  Gerar link
                </Button>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmar === 'outro'}
        onOpenChange={(v) => !v && setConfirmar(null)}
        title="Gerar outro link?"
        description="O link atual para de funcionar agora. Os aparelhos que assinaram com ele deixam de receber os compromissos até você assinar o novo."
        confirmLabel="Gerar outro link"
        onConfirm={gerar}
      >
        <EscolhaDoLink detalhe={detalhe} onDetalhe={setDetalhe} followUps={followUps} onFollowUps={setFollowUps} />
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmar === 'desligar'}
        onOpenChange={(v) => !v && setConfirmar(null)}
        title="Desligar a agenda do celular?"
        description={'O link para de funcionar e a agenda assinada fica vazia na próxima atualização do celular.\n\nOs compromissos continuam no Regra+.'}
        confirmLabel="Desligar"
        destrutiva
        onConfirm={desligar}
      />
    </>
  );
}

/** O detalhe que vai para a agenda e os follow ups: valem para o link todo. */
function EscolhaDoLink({
  detalhe, onDetalhe, followUps, onFollowUps,
}: {
  detalhe: DetalheDoLink;
  onDetalhe: (d: DetalheDoLink) => void;
  followUps: boolean;
  onFollowUps: (v: boolean) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span id="agenda-celular-detalhe" className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
          O que aparece em cada compromisso
          <InfoDica rotulo="Sobre: o que aparece">
            No primeiro, a agenda mostra só o tipo e o primeiro nome com a inicial, sem telefone e sem local. No
            segundo, o nome inteiro, o telefone e o local do cliente passam a ficar também na agenda do Google, da
            Apple ou da Microsoft. Valores, restrições e observações nunca vão.
          </InfoDica>
        </span>
        <div role="radiogroup" aria-labelledby="agenda-celular-detalhe" className="grid gap-2">
          {DETALHES_DO_LINK.map((d) => {
            const marcado = detalhe === d.value;
            return (
              <button
                key={d.value}
                type="button"
                role="radio"
                aria-checked={marcado}
                onClick={() => onDetalhe(d.value)}
                className={cn(
                  'flex min-h-[44px] items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors',
                  marcado ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 h-4 w-4 shrink-0 rounded-full border-2',
                    marcado ? 'border-primary bg-primary shadow-[inset_0_0_0_2px_hsl(var(--background))]' : 'border-muted-foreground/40',
                  )}
                />
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-medium text-foreground">{d.label}</span>
                  <span className="block text-[12px] text-muted-foreground">{d.exemplo}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
        <span className="flex items-center gap-1 text-[13.5px] text-foreground">
          Incluir os follow ups
          <InfoDica rotulo="Sobre: follow ups">
            Os retornos por ligação, WhatsApp ou e-mail. Desligado, a agenda do celular leva só degustações,
            visitas, reuniões, entregas e prospecções.
          </InfoDica>
        </span>
        <Switch checked={followUps} onCheckedChange={onFollowUps} aria-label="Incluir os follow ups" />
      </div>
    </div>
  );
}

/** Os passos de uma aba, curtos, com o detalhe no "i". */
function Passos({ children, dica }: { children: ReactNode; dica: ReactNode }) {
  return (
    <div className="flex items-start gap-1.5">
      <ol className="min-w-0 flex-1 list-decimal space-y-0.5 pl-5 text-[12.5px] text-muted-foreground">
        {children}
      </ol>
      <InfoDica rotulo="Mais detalhes">{dica}</InfoDica>
    </div>
  );
}
