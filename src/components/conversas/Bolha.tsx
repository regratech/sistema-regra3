// Uma mensagem da conversa, no desenho do Chatwoot.
//
// O cliente fica à esquerda, em cinza claro. Tudo que sai do número do buffet
// fica à direita, na cor da marca (o robô um tom mais forte), com quem mandou
// no pé do balão, ao lado da hora: "Pelo celular" (a equipe respondeu no
// aparelho), o nome da pessoa (respondeu pelo Regra+), "Robô". Quando o robô
// e a resposta pelo painel chegarem, a bolha já sabe mostrá-los.
//
// Mensagem apagada continua guardada: a bolha diz "Mensagem apagada" e deixa o
// texto riscado e apagado embaixo, para a equipe saber o que o cliente tirou.
//
// Mensagem editada mostra o texto novo e "Editada" (o de antes aparece ao
// passar o mouse). Quando o texto novo não chegou (editada_sem_texto), fica o
// texto que havia com o selo "Editada no celular".
import type { ComponentType } from 'react';
import { format } from 'date-fns';
import {
  AlertCircle, Ban, BarChart3, Bot, Check, CheckCheck, Clock, Contact, Headset, MapPin, Smartphone, Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import InfoDica from '@/components/InfoDica';
import {
  ROTULO_DO_TIPO, rotuloDoAutor, type Mensagem, type StatusDeEnvio,
} from '@/lib/conversas';
import MidiaDaMensagem from '@/components/conversas/MidiaDaMensagem';

const TIQUES: Record<StatusDeEnvio, { icone: ComponentType<{ className?: string }>; rotulo: string; cor: string }> = {
  pendente: { icone: Clock, rotulo: 'Enviando', cor: 'text-muted-foreground' },
  servidor: { icone: Check, rotulo: 'Enviada', cor: 'text-muted-foreground' },
  entregue: { icone: CheckCheck, rotulo: 'Entregue', cor: 'text-muted-foreground' },
  lida: { icone: CheckCheck, rotulo: 'Lida', cor: 'text-petrol' },
  erro: { icone: AlertCircle, rotulo: 'Não enviada', cor: 'text-destructive' },
};

/** O que o WhatsApp manda sem texto: localização, contato, enquete. */
const ICONE_DO_TIPO: Partial<Record<Mensagem['tipo'], ComponentType<{ className?: string }>>> = {
  localizacao: MapPin,
  contato: Contact,
  enquete: BarChart3,
};

/** O ícone pequeno ao lado de quem mandou, no pé do balão. */
const ICONE_DO_AUTOR: Partial<Record<Mensagem['autor'], ComponentType<{ className?: string }>>> = {
  equipe_celular: Smartphone,
  equipe_painel: Headset,
  robo: Bot,
  automacao: Zap,
};

const TEM_ARQUIVO = new Set<Mensagem['tipo']>(['audio', 'imagem', 'documento', 'video', 'figurinha']);

function Conteudo({ m }: { m: Mensagem }) {
  const texto = m.texto?.trim() ? m.texto : null;

  if (TEM_ARQUIVO.has(m.tipo)) {
    return (
      <div className="space-y-1.5">
        <MidiaDaMensagem mensagem={m} />
        {/* Legenda da foto ou do documento. */}
        {texto && <p className="whitespace-pre-wrap break-words">{texto}</p>}
      </div>
    );
  }

  const Icone = ICONE_DO_TIPO[m.tipo];
  if (Icone) {
    return (
      <p className="flex items-start gap-1.5 whitespace-pre-wrap break-words">
        <Icone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <span>{texto ?? ROTULO_DO_TIPO[m.tipo]}</span>
      </p>
    );
  }

  if (m.tipo === 'outro' && !texto) {
    return <p className="text-[12.5px] italic text-muted-foreground">Mensagem que o Regra+ ainda não mostra. Veja no celular</p>;
  }

  return <p className="whitespace-pre-wrap break-words">{texto ?? ''}</p>;
}

export default function Bolha({
  mensagem: m, citada, nomeDe,
}: {
  mensagem: Mensagem;
  /** A mensagem que esta responde, quando ela está entre as carregadas. */
  citada?: Mensagem | null;
  /** Nome de quem respondeu pelo Regra+ (autor_usuario_id). */
  nomeDe?: (usuarioId: string) => string | null | undefined;
}) {
  // Aviso do sistema (número conectado, conversa assumida): no meio, sem bolha.
  if (m.autor === 'sistema') {
    return (
      <div className="my-1 flex justify-center" data-autor="sistema">
        <span className="rounded-full bg-muted px-3 py-1 text-center text-[11.5px] text-muted-foreground">
          {m.texto}
        </span>
      </div>
    );
  }

  const daDireita = m.autor !== 'cliente';
  const doRobo = m.autor === 'robo' || m.autor === 'automacao';
  const rotulo = rotuloDoAutor(m, nomeDe);
  const IconeDoAutor = ICONE_DO_AUTOR[m.autor];
  const apagada = !!m.apagada_em;
  const reacoes = Object.entries(m.reacoes ?? {}).filter(([, emoji]) => !!emoji);
  const tique = m.de_mim && m.status_envio ? TIQUES[m.status_envio] : null;
  const hora = format(new Date(m.enviada_em), 'HH:mm');

  return (
    <div className={cn('flex', daDireita ? 'justify-end' : 'justify-start')} data-autor={m.autor}>
      <div className={cn('flex min-w-0 max-w-[85%] flex-col md:max-w-[75%]', daDireita ? 'items-end' : 'items-start')}>
        <div
          className={cn(
            'min-w-[88px] max-w-full rounded-2xl px-3 py-1.5 text-[13.5px] leading-normal text-foreground [overflow-wrap:anywhere]',
            !daDireita && 'rounded-bl-md bg-muted',
            daDireita && !doRobo && 'rounded-br-md border border-primary/25 bg-primary/10',
            doRobo && 'rounded-br-md border border-primary/35 bg-primary/20',
          )}
        >
          {citada && !apagada && (
            <p className="mb-1 line-clamp-2 rounded-md border-l-2 border-primary/60 bg-background/70 px-2 py-1 text-[12px] text-muted-foreground">
              {citada.texto?.trim() || ROTULO_DO_TIPO[citada.tipo]}
            </p>
          )}

          {apagada ? (
            <>
              <p className="flex items-center gap-1.5 text-[12.5px] italic text-muted-foreground">
                <Ban className="h-3.5 w-3.5 shrink-0" />
                Mensagem apagada
              </p>
              {m.texto?.trim() && (
                <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground/70 line-through">{m.texto}</p>
              )}
            </>
          ) : (
            <Conteudo m={m} />
          )}

          {/* O pé do balão: quem mandou, a edição, a hora e os tiques. */}
          <p className="mt-0.5 flex flex-wrap items-center justify-end gap-x-1 text-[10.5px] leading-4 text-muted-foreground">
            {rotulo && (
              <>
                <span className="inline-flex min-w-0 items-center gap-0.5 font-semibold">
                  {IconeDoAutor && <IconeDoAutor className="h-3 w-3 shrink-0" />}
                  {rotulo}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            {/* Editada pelo celular e o texto novo não chegou (o WhatsApp manda
                a edição cifrada e o servidor não conseguiu abrir): a bolha
                fica com o texto que havia e avisa que ele pode estar velho. */}
            {m.editada_sem_texto && !apagada ? (
              <>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-warning/10 py-px pl-1.5 pr-0.5 font-medium text-warning">
                  Editada no celular
                  <InfoDica compacto rotulo="Sobre esta edição">
                    O WhatsApp não mandou o texto novo desta edição. Veja no celular.
                  </InfoDica>
                </span>
                <span aria-hidden="true">·</span>
              </>
            ) : m.editada_em && !apagada && (
              // O texto de antes da edição fica guardado: aparece ao passar o mouse.
              <span title={m.texto_original?.trim() ? `Antes da edição: ${m.texto_original}` : undefined}>Editada ·</span>
            )}
            <time dateTime={m.enviada_em}>{hora}</time>
            {tique && (
              <span title={tique.rotulo} aria-label={tique.rotulo} className={cn('inline-flex', tique.cor)}>
                <tique.icone className="h-3.5 w-3.5" />
              </span>
            )}
          </p>
        </div>

        {/* Reações do cliente e da equipe, pequenas, embaixo da bolha. */}
        {reacoes.length > 0 && (
          <div className="-mt-1.5 flex gap-1 px-2" aria-label="Reações">
            {reacoes.map(([quem, emoji]) => (
              <span
                key={quem}
                title={quem === 'cliente' ? 'Reação do cliente' : 'Reação da equipe'}
                className="rounded-full border border-border bg-background px-1.5 text-[12px] leading-5 shadow-sm"
              >
                {emoji}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
