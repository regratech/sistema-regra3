// O histórico do negócio: a aba do dossiê no diálogo do negócio.
//
// Pedido do dono (29/09/2026): "seria tipo um SDR". Tudo o que acontece na
// negociação fica aqui, do mais recente, com data, hora, quem fez e o cargo de
// quem fez: a troca de etapa, de valor e de dados, a proposta enviada, a
// agenda e o contato que alguém da equipe registrou.
//
// Em cima, o registro (só para quem edita): anotação, contato ou proposta
// enviada. Ele grava sozinho, fora do Salvar do diálogo, e o rascunho
// sobrevive a fechar o negócio. O resto quem escreve é o banco, pelos
// gatilhos de public.lead_evento: a tela não consegue forjar autor, cargo,
// origem nem tipo automático.
//
// Embaixo, a linha do tempo por dia, sempre no fuso de Brasília. O que mudou
// na mesma transação e pela mesma pessoa (a falta e a etapa que voltou por
// causa dela) vira um cartão só.
//
// Arquivos (pedido do dono, 29/09/2026: "opção de subir algum documento ou
// algo assim"): o documento é um quarto tipo de registro, com o tipo
// (contrato, comprovante, foto, outro) e pelo menos um arquivo, e os outros
// três podem levar arquivo junto. A tela sobe os arquivos para o bucket
// privado primeiro e só então grava o evento com dados.anexos; se a gravação
// falhar, o que subiu é apagado. Na linha do tempo cada arquivo é um chip que
// abre numa aba nova, pela URL assinada.
//
// A etapa atual (pedido do dono, 29/09/2026: "Quero que apareça quando ele
// troca de status e quem trocou"): no topo da aba, antes de tudo, a etapa em
// que o negócio está, desde quando e quem trocou. Sem ela, a troca sumia no
// meio das propostas e das anotações. E a aba fica ao vivo
// (useHistoricoAoVivo): a troca feita por outra pessoa, pela IA ou em outra
// aba aparece sem fechar e abrir.
import {
  useEffect, useId, useMemo, useRef, useState, type ComponentType, type DragEvent, type KeyboardEvent, type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowRight, Ban, Bot, Calculator, CalendarClock, Camera, Check, CircleDollarSign, CirclePlus, CircleX, Clock,
  File as IconeArquivo, FilePenLine, FileText, FileUp, Handshake, History, Image as IconeFoto, Mail, MapPin,
  MessageCircle, Paperclip, PencilLine, Phone, Receipt, RotateCcw, Send, StickyNote, Trophy, Undo2, UserX, Users,
  UtensilsCrossed, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import InfoDica from '@/components/InfoDica';
import CampoData from '@/components/CampoData';
import CampoHora from '@/components/CampoHora';
import CampoDinheiro from '@/components/CampoDinheiro';
import { AreaTexto, Campo } from './Campos';
import { useHistoricoDoLead } from '@/hooks/use-crm';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useHistoricoAoVivo } from '@/hooks/use-historico-ao-vivo';
import { apagarAnexoOrfao, enviarAnexoDoHistorico, registrarNoHistorico, urlDoDocumento } from '@/lib/crm-store';
import { AbaBloqueada, abrirEmNovaAba } from '@/lib/abrir-arquivo';
import { horaCompleta } from '@/lib/hora';
import { cn } from '@/lib/utils';
import {
  CANAIS_CONTATO, CANAIS_PROPOSTA_ENVIO, ETAPAS_FUNIL, MAXIMO_DE_ANEXOS, MIMES_ANEXO, TAMANHO_MAXIMO_ANEXO,
  TIPOS_DOCUMENTO_HISTORICO, TIPOS_INTERACAO, anexosDoEvento, ehFoto, formatBRL, formatData, formatTamanho,
  mimeDoAnexo, rotuloDaEtapa, sentidoDoPasso,
  type AnexoDoHistorico, type EtapaFunil, type EventoDoNegocio, type TipoEventoNegocio,
} from '@/lib/crm';
import {
  CLASSIFICACOES, diaFalado, hojeEmBrasilia, horaFalada, instanteDeBrasilia, partesDeBrasilia, rotuloTipo,
} from '@/lib/agenda';

type Icone = ComponentType<{ className?: string }>;

// ── Cores e ícones ────────────────────────────────────────────────────────
// Só a paleta R3. O verde do lucro fica de fora: ele é do dinheiro que
// entrou, e aqui nada entrou ainda.

const TONS = {
  primary: 'bg-primary/10 text-primary',
  success: 'bg-success/10 text-success',
  petrol: 'bg-petrol/10 text-petrol',
  destructive: 'bg-destructive/10 text-destructive',
  muted: 'bg-muted text-muted-foreground',
} as const;
type Tom = keyof typeof TONS;

/** Na linha de dentro de um cartão agrupado o ícone vai sem o disco: só a cor. */
const COR_DO_TOM: Record<Tom, string> = {
  primary: 'text-primary',
  success: 'text-success',
  petrol: 'text-petrol',
  destructive: 'text-destructive',
  muted: 'text-muted-foreground',
};

// A leitura da degustação com as mesmas cores da agenda (AgendaDoNegocio):
// quente é boa notícia, então é terracota e não o vermelho do erro.
const COR_CLASSIFICACAO: Record<string, string> = {
  quente: 'bg-terracota/10 text-terracota',
  morno: 'bg-primary/10 text-primary',
  frio: 'bg-petrol/10 text-petrol',
};

const ICONE_DO_CANAL: Record<string, Icone> = {
  ligacao: Phone,
  whatsapp: MessageCircle,
  email: Mail,
  reuniao: Users,
  visita: MapPin,
  presencial: Handshake,
  outro: Send,
};

// ── Leitura dos dados ─────────────────────────────────────────────────────

const textoDe = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

function numeroDe(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

const comMaiuscula = (t: string) => t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1);
const comMinuscula = (t: string) => t.charAt(0).toLocaleLowerCase('pt-BR') + t.slice(1);

const instante = (iso: string) => new Date(iso).getTime();

/** "sáb 03/10 14h" em Brasília, com o ano quando não é o deste ano. */
function quando(iso: unknown, hoje: string): string {
  if (typeof iso !== 'string' || Number.isNaN(instante(iso))) return '';
  const { data, hora } = partesDeBrasilia(iso);
  return `${diaComAno(data, hoje)} ${horaFalada(hora)}`;
}

/** "hoje", "ontem", "qua 23/09"; de outro ano, "qua 23/09/2025". */
function diaComAno(data: string, hoje: string): string {
  const dia = diaFalado(data, hoje);
  const perto = dia === 'hoje' || dia === 'amanhã' || dia === 'ontem';
  return !perto && data.slice(0, 4) !== hoje.slice(0, 4) ? `${dia}/${data.slice(0, 4)}` : dia;
}

/** A tabela ainda não existe: a migração do histórico não foi aplicada neste banco. */
function historicoDesligado(e: unknown): boolean {
  const erro = e as { code?: string; message?: string } | null;
  if (erro?.code === 'PGRST205' || erro?.code === '42P01') return true;
  const msg = erro?.message ?? '';
  return msg.includes('lead_evento') && /does not exist|schema cache|não existe/i.test(msg);
}

const MSG_DESLIGADO = 'O histórico ainda não está ligado neste banco.';

// ── O que cada evento diz ─────────────────────────────────────────────────

/** Os campos do negócio que o banco acompanha, na ordem em que aparecem no cartão. */
const CAMPOS: Record<string, { rotulo: string; definido: string; apagado: string }> = {
  valor_estimado: { rotulo: 'Valor', definido: 'Valor definido', apagado: 'Valor apagado' },
  data_desejada: { rotulo: 'Data do evento', definido: 'Data do evento definida', apagado: 'Data do evento apagada' },
  pax_estimado: { rotulo: 'Convidados', definido: 'Convidados definidos', apagado: 'Convidados apagados' },
  responsavel_usuario_id: { rotulo: 'Responsável', definido: 'Responsável definido', apagado: 'Negócio ficou sem responsável' },
  titulo: { rotulo: 'Título', definido: 'Título definido', apagado: 'Título apagado' },
  tipo_evento: { rotulo: 'Tipo de evento', definido: 'Tipo de evento definido', apagado: 'Tipo de evento apagado' },
  local_evento: { rotulo: 'Local', definido: 'Local definido', apagado: 'Local apagado' },
};
const ORDEM_DOS_CAMPOS = [...Object.keys(CAMPOS), 'observacoes'];

/** Como o valor de um campo aparece: dinheiro, data pura (sem fuso), número ou texto. */
function valorDoCampo(subtipo: string | null, v: unknown): string | null {
  switch (subtipo) {
    case 'valor_estimado': {
      const n = numeroDe(v);
      return n == null ? null : formatBRL(n);
    }
    case 'data_desejada':
      // Data pura (aaaa-mm-dd): formatData só reordena, não passa por fuso.
      return textoDe(v) ? formatData(textoDe(v)) : null;
    case 'pax_estimado': {
      const n = numeroDe(v);
      return n == null ? null : n.toLocaleString('pt-BR');
    }
    case 'responsavel_usuario_id': {
      if (!v || typeof v !== 'object') return textoDe(v);
      const r = v as { id?: string | null; nome?: string | null };
      if (!r.id && !textoDe(r.nome)) return null;
      return textoDe(r.nome) ?? 'Pessoa sem nome';
    }
    default:
      return textoDe(v);
  }
}

/** Quem vem primeiro no cartão: o que a pessoa fez vem antes do que o sistema fez por causa disso. */
const ORDEM_DO_TIPO: Record<TipoEventoNegocio, number> = {
  compromisso: 0, proposta: 1, orcamento: 1, documento: 2, contato: 3, nota: 4, interacao: 5, etapa: 6, campo: 7,
};

function peso(e: EventoDoNegocio): number {
  const campo = e.tipo === 'campo' ? Math.max(0, ORDEM_DOS_CAMPOS.indexOf(e.subtipo ?? '')) : 0;
  return (e.origem === 'automatico' ? 100 : 0) + (ORDEM_DO_TIPO[e.tipo] ?? 9) * 10 + campo;
}

/** "follow up feito", mas "degustação feita": só o follow up é masculino na lista de tipos. */
const TIPOS_MASCULINOS = ['follow_up'];

interface Descricao {
  titulo: ReactNode;
  /** Ao lado do título, discreto: a diferença do valor, a leitura da degustação. */
  extra?: ReactNode;
  /** Uma linha de apoio embaixo do título (o motivo da perda, o valor de antes). */
  detalhe?: ReactNode;
  /** O que alguém escreveu: vai numa caixa, que é o conteúdo do registro. */
  texto?: string | null;
  icone: Icone;
  tom: Tom;
}

function NomeDaEtapa({ etapa }: { etapa: string | null }) {
  const cor = ETAPAS_FUNIL.find((x) => x.value === etapa)?.cor ?? 'bg-muted-foreground/45';
  return (
    <span className="whitespace-nowrap">
      <span aria-hidden className={cn('mr-1 inline-block h-2 w-2 rounded-full align-[1px]', cor)} />
      {rotuloDaEtapa(etapa)}
    </span>
  );
}

/** "Rótulo: antes → depois", o antes apagado para o olho ir ao que ficou. */
function Mudanca({ rotulo, de, para }: { rotulo: string; de: ReactNode; para: ReactNode }) {
  return (
    <>
      {rotulo}: <span className="font-normal text-muted-foreground">{de}</span>
      <span className="font-normal text-muted-foreground">{' → '}</span>
      {para}
    </>
  );
}

function descrever(e: EventoDoNegocio, hoje: string): Descricao {
  const d = (e.dados ?? {}) as Record<string, unknown>;
  switch (e.tipo) {
    case 'etapa': {
      const de = textoDe(d.de) as EtapaFunil | null;
      const para = textoDe(d.para) as EtapaFunil | null;
      if (!de) return { titulo: <>Negócio criado em <NomeDaEtapa etapa={para} /></>, icone: CirclePlus, tom: 'primary' };
      if (para === 'perdido') {
        const motivo = textoDe(d.motivo_perda);
        return {
          titulo: 'Marcado como perdido',
          detalhe: motivo ? `Motivo: ${motivo}` : undefined,
          icone: CircleX,
          tom: 'destructive',
        };
      }
      if (de === 'perdido') return { titulo: <>Reaberto em <NomeDaEtapa etapa={para} /></>, icone: RotateCcw, tom: 'primary' };
      const titulo = <Mudanca rotulo="Etapa" de={<NomeDaEtapa etapa={de} />} para={<NomeDaEtapa etapa={para} />} />;
      if (para === 'fechado') return { titulo, icone: Trophy, tom: 'success' };
      const volta = !!para && sentidoDoPasso(de, para) === 'voltar';
      return { titulo, icone: volta ? Undo2 : ArrowRight, tom: volta ? 'muted' : 'primary' };
    }

    case 'campo': {
      const sub = e.subtipo ?? '';
      if (sub === 'observacoes') {
        const novo = textoDe(d.para);
        return {
          titulo: novo ? 'Observações do negócio alteradas' : 'Observações do negócio apagadas',
          texto: novo,
          icone: PencilLine,
          tom: 'muted',
        };
      }
      const nomes = CAMPOS[sub] ?? { rotulo: 'Dado', definido: 'Dado definido', apagado: 'Dado apagado' };
      const de = valorDoCampo(sub, d.de);
      const para = valorDoCampo(sub, d.para);
      const ehValor = sub === 'valor_estimado';
      const aparencia = ehValor ? { icone: CircleDollarSign, tom: 'primary' as Tom } : { icone: PencilLine, tom: 'muted' as Tom };
      if (!para) return { titulo: nomes.apagado, detalhe: de ? `Era ${de}` : undefined, ...aparencia };
      if (!de) return { titulo: <>{nomes.definido}: {para}</>, ...aparencia };
      let extra: ReactNode;
      if (ehValor) {
        const dif = (numeroDe(d.para) ?? 0) - (numeroDe(d.de) ?? 0);
        // A diferença em texto discreto, sem cor: subir o valor não é dinheiro que entrou.
        if (dif) extra = `${dif > 0 ? '+' : '−'}${formatBRL(Math.abs(dif))}`;
      }
      return { titulo: <Mudanca rotulo={nomes.rotulo} de={de} para={para} />, extra, ...aparencia };
    }

    case 'nota':
      return { titulo: 'Anotação', texto: e.texto, icone: StickyNote, tom: 'muted' };

    case 'contato': {
      const canal = CANAIS_CONTATO.find((c) => c.value === e.subtipo);
      return {
        titulo: canal?.label ?? 'Contato',
        texto: e.texto,
        icone: e.origem === 'ia' ? Bot : ICONE_DO_CANAL[e.subtipo ?? ''] ?? MessageCircle,
        tom: 'petrol',
      };
    }

    case 'proposta': {
      // "Enviada por em mãos" não existe: cada canal com a frase dele.
      const base = {
        whatsapp: 'Proposta enviada por WhatsApp',
        email: 'Proposta enviada por e-mail',
        presencial: 'Proposta entregue em mãos',
      }[e.subtipo ?? ''] ?? 'Proposta enviada';
      const valor = numeroDe(d.valor);
      return {
        titulo: valor != null ? `${base} · ${formatBRL(valor)}` : base,
        texto: e.texto,
        icone: Send,
        tom: 'primary',
      };
    }

    case 'orcamento': {
      // Salvo na Precificação: simulação ou proposta, com o PDF do resultado.
      const valor = numeroDe(d.valor);
      const porConvidado = numeroDe(d.por_convidado);
      const convidados = numeroDe(d.convidados);
      const versao = numeroDe(d.versao);
      const base = e.subtipo === 'proposta' ? 'Proposta de orçamento' : 'Simulação de orçamento';
      return {
        titulo: valor != null ? `${base} · ${formatBRL(valor)}` : base,
        detalhe: [
          versao != null ? `Versão ${versao}` : null,
          convidados != null ? `${convidados} convidados` : null,
          porConvidado != null ? `${formatBRL(porConvidado)} por convidado` : null,
        ].filter(Boolean).join(' · ') || undefined,
        texto: e.texto,
        icone: Calculator,
        tom: 'primary',
      };
    }

    case 'compromisso': {
      const tipo = textoDe(d.tipo);
      const nome = rotuloTipo(tipo) || 'Compromisso';
      const meio = comMinuscula(nome);
      const em = quando(d.inicio, hoje);
      const para = em ? ` para ${em}` : '';
      const de = em ? ` de ${em}` : '';
      switch (e.subtipo) {
        case 'pedido':
          return { titulo: `Pedido de ${meio}${para}`, icone: CalendarClock, tom: 'petrol' };
        case 'confirmado':
          return { titulo: `Confirmou ${meio}${de}`, icone: CalendarClock, tom: 'petrol' };
        case 'remarcado': {
          const antes = quando(d.de_inicio, hoje);
          return {
            titulo: antes && em ? <Mudanca rotulo={`Remarcou ${meio}`} de={antes} para={em} /> : `Remarcou ${meio}${para}`,
            icone: CalendarClock,
            tom: 'petrol',
          };
        }
        case 'realizado': {
          const leitura = CLASSIFICACOES.find((c) => c.value === d.classificacao);
          // Sem tipo conhecido o nome vira "Compromisso", que também é masculino.
          const masculino = nome === 'Compromisso' || TIPOS_MASCULINOS.includes(tipo ?? '');
          return {
            titulo: `${nome} ${masculino ? 'feito' : 'feita'}`,
            extra: leitura ? <Selo className={COR_CLASSIFICACAO[leitura.value]}>{leitura.label}</Selo> : undefined,
            texto: e.texto,
            icone: Check,
            tom: 'success',
          };
        }
        case 'nao_compareceu':
          return { titulo: `Não compareceu: ${meio}${de}`, icone: UserX, tom: 'destructive' };
        case 'cancelado':
          return { titulo: `Cancelou ${meio}${de}`, icone: Ban, tom: 'muted' };
        default:
          return { titulo: `Marcou ${meio}${para}`, icone: CalendarClock, tom: 'petrol' };
      }
    }

    case 'interacao': {
      const rotulo = TIPOS_INTERACAO.find((t) => t.value === e.subtipo)?.label ?? 'Interação';
      const sub = e.subtipo ?? '';
      const aparencia: { icone: Icone; tom: Tom } = e.origem === 'ia' ? { icone: Bot, tom: 'petrol' }
        : sub === 'nota' ? { icone: StickyNote, tom: 'muted' }
          : sub === 'proposta' ? { icone: Send, tom: 'primary' }
            : sub === 'degustacao' ? { icone: UtensilsCrossed, tom: 'petrol' }
              : { icone: ICONE_DO_CANAL[sub] ?? MessageCircle, tom: 'petrol' };
      return { titulo: rotulo, texto: e.texto, ...aparencia };
    }

    case 'documento': {
      // "Contrato: documento anexado". O "Outro" não vai no título: "Outro:
      // documento anexado" não diz nada que "Documento anexado" não diga.
      const n = anexosDoEvento(e).length;
      const oQue = n > 1 ? `${n} documentos anexados` : 'documento anexado';
      const tipo = TIPOS_DOCUMENTO_HISTORICO.find((t) => t.value === e.subtipo && t.value !== 'outro');
      return {
        titulo: tipo ? `${tipo.label}: ${oQue}` : comMaiuscula(oQue),
        texto: e.texto,
        icone: FileText,
        tom: 'petrol',
      };
    }

    default:
      return { titulo: 'Atualização', texto: e.texto, icone: History, tom: 'muted' };
  }
}

// ── A linha do tempo ──────────────────────────────────────────────────────

interface Grupo {
  dia: string;
  /** O primeiro é o principal: o ícone do disco e a autoria são dele. */
  eventos: EventoDoNegocio[];
}

const mesmoAutor = (a: EventoDoNegocio, b: EventoDoNegocio) =>
  a.autor_usuario_id === b.autor_usuario_id && a.autor_nome === b.autor_nome;

/**
 * Do mais recente, e o que empata no instante (o que mudou na mesma
 * transação tem o mesmo now()) sai pela ordem de importância.
 */
function ordenar(lista: EventoDoNegocio[]): EventoDoNegocio[] {
  return [...lista].sort((a, b) =>
    instante(b.ocorrida_em) - instante(a.ocorrida_em)
    || instante(b.criado_em) - instante(a.criado_em)
    || (b.transacao ?? 0) - (a.transacao ?? 0)
    || peso(a) - peso(b)
    || a.id.localeCompare(b.id));
}

// ── A etapa atual ─────────────────────────────────────────────────────────

const paraDaTroca = (e: EventoDoNegocio) => textoDe((e.dados ?? {}).para);

/** A troca de etapa que diz para onde o negócio foi. */
const ehTrocaDeEtapa = (e: EventoDoNegocio) => e.tipo === 'etapa' && !!paraDaTroca(e);

/**
 * A etapa gravada no negócio e a troca no histórico saem da mesma transação,
 * com o mesmo now(). A folga só cobre o arredondamento do caminho.
 */
const FOLGA_DA_ETAPA_MS = 1000;

export interface EtapaAtual {
  etapa: EtapaFunil;
  /** A troca que levou o negócio a ela: é quem traz o quando e o quem. Sem ela, só a etapa. */
  evento: EventoDoNegocio | null;
}

/** O mesmo instante, gravado junto, na mesma transação: a ordem do tempo não separa. */
const noMesmoMomento = (a: EventoDoNegocio, b: EventoDoNegocio) =>
  instante(a.ocorrida_em) === instante(b.ocorrida_em)
  && instante(a.criado_em) === instante(b.criado_em)
  && (a.transacao ?? null) === (b.transacao ?? null);

/**
 * A troca que deixou o negócio onde ele está. Duas trocas na mesma transação
 * têm o mesmo now(): a falta leva para Qualificado e o compromisso novo leva
 * de volta para Degustação ou visita. A ordem da linha do tempo põe em cima a
 * da pessoa, que é a de passagem. No empate vale a que chega à etapa gravada;
 * sem ela, a do fim da corrente: a troca para uma etapa de onde nenhuma outra
 * do empate saiu. Se nada disso separa, fica a primeira.
 */
function trocaQueVale(trocas: EventoDoNegocio[], etapaAtual?: EtapaFunil | null): EventoDoNegocio | undefined {
  const [primeira] = trocas;
  const empate = primeira ? trocas.filter((t) => noMesmoMomento(t, primeira)) : [];
  if (empate.length < 2) return primeira;
  const naGravada = etapaAtual ? empate.find((t) => paraDaTroca(t) === etapaAtual) : undefined;
  if (naGravada) return naGravada;
  const saidas = new Set(empate.map((t) => textoDe((t.dados ?? {}).de)));
  const fins = empate.filter((t) => !saidas.has(paraDaTroca(t)));
  return fins.length === 1 ? fins[0] : primeira;
}

/**
 * A etapa em que o negócio está, para a faixa do topo da aba.
 *
 * Vale a troca mais recente do histórico (na ordem da linha do tempo, com o
 * empate da mesma transação resolvido em trocaQueVale), que traz quem trocou
 * e quando. A etapa gravada no negócio só manda quando é de outra etapa e
 * mais nova que essa troca (mais de 1 s): o histórico ainda não trouxe a
 * troca nova. A faixa mostra a etapa sem o "desde" e sem o "quem", que seriam
 * da troca de antes. Sem nenhuma troca no histórico, vale a etapa gravada
 * sozinha; sem as duas, não há faixa.
 */
// eslint-disable-next-line react-refresh/only-export-components -- função pura, com teste próprio
export function etapaAtualDoHistorico(
  eventos: EventoDoNegocio[],
  etapaAtual?: EtapaFunil | null,
  etapaDesde?: string | null,
): EtapaAtual | null {
  const troca = trocaQueVale(ordenar(eventos.filter(ehTrocaDeEtapa)), etapaAtual);
  if (!troca) return etapaAtual ? { etapa: etapaAtual, evento: null } : null;
  const para = paraDaTroca(troca) as EtapaFunil;
  const desde = etapaDesde ? instante(etapaDesde) : Number.NaN;
  const historicoAtrasado = !!etapaAtual && etapaAtual !== para && Number.isFinite(desde)
    && desde - instante(troca.ocorrida_em) > FOLGA_DA_ETAPA_MS;
  return historicoAtrasado ? { etapa: etapaAtual, evento: null } : { etapa: para, evento: troca };
}

/** Seguidos, da mesma transação e da mesma pessoa, no mesmo dia: um cartão só. */
function agrupar(lista: EventoDoNegocio[]): Grupo[] {
  const grupos: Grupo[] = [];
  for (const e of lista) {
    const dia = partesDeBrasilia(e.ocorrida_em).data;
    const ultimo = grupos[grupos.length - 1];
    const cabeca = ultimo?.eventos[0];
    if (cabeca && e.transacao != null && cabeca.transacao === e.transacao && ultimo.dia === dia && mesmoAutor(cabeca, e)) {
      ultimo.eventos.push(e);
    } else {
      grupos.push({ dia, eventos: [e] });
    }
  }
  for (const g of grupos) g.eventos.sort((a, b) => peso(a) - peso(b));
  return grupos;
}

type Filtro = 'tudo' | 'conversas' | 'etapas' | 'dados' | 'agenda' | 'propostas' | 'documentos';

const dosTipos = (...tipos: TipoEventoNegocio[]) => (e: EventoDoNegocio) => tipos.includes(e.tipo);

const FILTROS: { value: Filtro; label: string; passa: (e: EventoDoNegocio) => boolean }[] = [
  { value: 'tudo',       label: 'Tudo',                 passa: () => true },
  { value: 'conversas',  label: 'Anotações e contatos', passa: dosTipos('nota', 'contato', 'interacao') },
  { value: 'etapas',     label: 'Etapas',               passa: dosTipos('etapa') },
  { value: 'dados',      label: 'Valores e dados',      passa: dosTipos('campo') },
  { value: 'agenda',     label: 'Agenda',               passa: dosTipos('compromisso') },
  { value: 'propostas',  label: 'Propostas',            passa: dosTipos('proposta', 'orcamento') },
  // O documento e tudo o que levou arquivo junto: a proposta com o PDF, a
  // anotação com a foto do salão.
  { value: 'documentos', label: 'Documentos',           passa: (e) => e.tipo === 'documento' || anexosDoEvento(e).length > 0 },
];

const passaNoFiltro = (filtro: Filtro, e: EventoDoNegocio) => FILTROS.find((f) => f.value === filtro)?.passa(e) ?? true;

function DicaDoHistorico() {
  return (
    <InfoDica rotulo="Sobre o histórico">
      <p>
        Tudo o que acontece neste negócio fica aqui, com data, hora e quem fez. O que é registrado não se edita nem se
        apaga. Os arquivos anexados também não se apagam.
      </p>
      <p className="mt-2">Mudanças de valor e de dados aparecem a partir de 29/09/2026: antes disso o sistema não guardava.</p>
    </InfoDica>
  );
}

export default function HistoricoDoNegocio({
  leadId, empresaId, valorDoNegocio, podeEditar, etapaAtual, etapaDesde,
}: {
  leadId: string;
  empresaId: string;
  /** O valor do negócio como está na tela: é o que a proposta enviada já traz preenchido. */
  valorDoNegocio: number | null;
  podeEditar: boolean;
  /** A etapa do negócio GRAVADO (não a do select da tela): é a da faixa do topo. */
  etapaAtual?: EtapaFunil | null;
  /** Desde quando ele está nela (etapa_alterada_em). */
  etapaDesde?: string | null;
}) {
  const { data, isLoading, isFetching, isError, error, refetch } = useHistoricoDoLead(leadId);
  useHistoricoAoVivo(leadId);
  const [filtro, setFiltro] = useState<Filtro>('tudo');
  const desligado = isError && historicoDesligado(error);
  const hoje = hojeEmBrasilia();

  const { atual, atrasado } = useMemo(() => {
    if (!data) return { atual: null, atrasado: false };
    const a = etapaAtualDoHistorico(data, etapaAtual, etapaDesde);
    // Há troca no histórico, mas a gravada no negócio é mais nova: falta a troca nova.
    return { atual: a, atrasado: !!a && !a.evento && data.some(ehTrocaDeEtapa) };
  }, [data, etapaAtual, etapaDesde]);

  // O histórico atrasado pede de novo UMA vez por troca: se a troca nova
  // ainda não estiver lá, a faixa fica só com a etapa, sem ficar buscando.
  // Com uma busca no ar (a da abertura da aba, que mostra o cache enquanto
  // isso, ou a do ao vivo), espera a volta dela, que pode já trazer a troca
  // nova: o refetch cancelaria essa busca para começar outra.
  const pediuDeNovo = useRef<string | null>(null);
  const assinaturaDoAtraso = atrasado ? `${leadId}|${etapaAtual}|${etapaDesde}` : null;
  useEffect(() => {
    if (!assinaturaDoAtraso || isFetching || pediuDeNovo.current === assinaturaDoAtraso) return;
    pediuDeNovo.current = assinaturaDoAtraso;
    void refetch?.();
  }, [assinaturaDoAtraso, isFetching, refetch]);

  const eventos = useMemo(() => ordenar(data ?? []), [data]);
  const contagem = useMemo(() => {
    const c = {} as Record<Filtro, number>;
    for (const f of FILTROS) c[f.value] = eventos.filter((e) => passaNoFiltro(f.value, e)).length;
    return c;
  }, [eventos]);
  const dias = useMemo(() => {
    const porDia: { dia: string; grupos: Grupo[] }[] = [];
    for (const g of agrupar(eventos.filter((e) => passaNoFiltro(filtro, e)))) {
      const atual = porDia[porDia.length - 1];
      if (atual?.dia === g.dia) atual.grupos.push(g);
      else porDia.push({ dia: g.dia, grupos: [g] });
    }
    return porDia;
  }, [eventos, filtro]);

  // Filtro sem nada fica de fora: sete chips para três deles terem zero era
  // ruído. Tudo e o escolhido ficam sempre.
  const filtrosVisiveis = FILTROS.filter((f) => f.value === 'tudo' || f.value === filtro || contagem[f.value] > 0);

  if (desligado) {
    return (
      <p role="status" className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">
        {MSG_DESLIGADO}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {/* Só com o histórico carregado: com erro, o quem e o quando podiam ser de antes. */}
      {atual && !isError && !isLoading && <FaixaDaEtapa atual={atual} hoje={hoje} />}

      {podeEditar && (
        <Registro
          // A chave zera o rascunho da tela ao trocar de negócio: cada um tem o seu.
          key={leadId}
          leadId={leadId}
          empresaId={empresaId}
          valorDoNegocio={valorDoNegocio}
        />
      )}

      {isError ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-4 py-8 text-center">
          <p className="text-[13px] text-muted-foreground">Não foi possível carregar o histórico deste negócio.</p>
          <Button type="button" variant="outline" className="h-11 sm:h-9" onClick={() => void refetch?.()}>
            Tentar de novo
          </Button>
        </div>
      ) : isLoading ? (
        <div className="flex min-h-[120px] items-center justify-center" role="status" aria-label="Carregando o histórico">
          <div className="h-5 w-5 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : !eventos.length ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-10 text-center">
          <History aria-hidden className="h-7 w-7 text-muted-foreground/50" />
          <p className="flex items-center gap-1 text-[13.5px] font-medium text-foreground">
            Nada registrado ainda
            {!podeEditar && <DicaDoHistorico />}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5">
            {/* No celular a faixa rola de lado em vez de empilhar três linhas de
                chips em cima da linha do tempo. */}
            <div
              role="group"
              aria-label="Filtrar o histórico"
              className="no-scrollbar -my-1.5 flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1.5 sm:flex-wrap"
            >
              {filtrosVisiveis.map((f) => (
                <ChipDeFiltro key={f.value} ativo={filtro === f.value} contagem={contagem[f.value]} onClick={() => setFiltro(f.value)}>
                  {f.label}
                </ChipDeFiltro>
              ))}
            </div>
            {!podeEditar && <DicaDoHistorico />}
          </div>

          {dias.length ? dias.map(({ dia, grupos }) => {
            const rotulo = comMaiuscula(diaComAno(dia, hoje));
            return (
              <section key={dia} aria-label={rotulo}>
                <h3 className="mb-2.5 flex items-center gap-3 text-[12px] font-semibold text-muted-foreground">
                  <span>{rotulo}</span>
                  <span aria-hidden className="h-px flex-1 bg-border/70" />
                </h3>
                <ol>
                  {grupos.map((g, i) => (
                    <ItemDaLinha key={g.eventos[0].id} grupo={g} hoje={hoje} ultimo={i === grupos.length - 1} />
                  ))}
                </ol>
              </section>
            );
          }) : (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
              Nada neste filtro
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ItemDaLinha({ grupo, hoje, ultimo }: { grupo: Grupo; hoje: string; ultimo: boolean }) {
  const [principal, ...demais] = grupo.eventos;
  const { icone: IconeDoDisco, tom } = descrever(principal, hoje);
  return (
    <li data-testid="item-do-historico" className={cn('relative flex gap-3', !ultimo && 'pb-5')}>
      {/* A linha que liga um disco ao próximo do mesmo dia. */}
      {!ultimo && <span aria-hidden className="absolute bottom-1 left-4 top-9 w-px -translate-x-1/2 bg-border" />}
      {/* O fundo opaco por baixo do tom: sem ele a linha aparecia através do disco. */}
      <span aria-hidden className="relative flex h-8 w-8 shrink-0 rounded-full bg-background">
        <span className={cn('flex h-full w-full items-center justify-center rounded-full', TONS[tom])}>
          <IconeDoDisco className="h-4 w-4" />
        </span>
      </span>
      <div className="min-w-0 flex-1 pt-1.5">
        <LinhaDoEvento e={principal} hoje={hoje} />
        {demais.map((e) => (
          <LinhaDoEvento key={e.id} e={e} hoje={hoje} secundaria origemDoCartao={principal.origem} />
        ))}
        <Autoria e={principal} />
      </div>
    </li>
  );
}

function LinhaDoEvento({
  e, hoje, secundaria = false, origemDoCartao,
}: {
  e: EventoDoNegocio;
  hoje: string;
  secundaria?: boolean;
  origemDoCartao?: EventoDoNegocio['origem'];
}) {
  const { titulo, extra, detalhe, texto, icone: Icone, tom } = descrever(e, hoje);
  const dados = (e.dados ?? {}) as Record<string, unknown>;
  const anexos = anexosDoEvento(e);
  const apagada = e.tipo === 'interacao' && !!dados.apagada_em;
  const apagadaPor = apagada ? textoDe(dados.apagada_por_nome) : null;
  // Dentro do cartão, a linha que o sistema fez sozinha leva o selo dela; a
  // autoria de baixo é da primeira.
  const seloProprio = secundaria && e.origem !== origemDoCartao;

  return (
    <div className={cn(secundaria && 'mt-2 flex gap-1.5')}>
      {secundaria && <Icone aria-hidden className={cn('mt-[3px] h-3.5 w-3.5 shrink-0', COR_DO_TOM[tom])} />}
      <div className="min-w-0 flex-1">
        <p
          data-testid="titulo-do-evento"
          className={cn(
            'text-[13.5px] font-medium leading-snug [overflow-wrap:anywhere]',
            apagada ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          {titulo}
          {typeof extra === 'string'
            ? <>{' '}<span className="ml-0.5 whitespace-nowrap text-[12px] font-medium tabular-nums text-muted-foreground">{extra}</span></>
            : extra}
          {seloProprio && <SeloDaOrigem origem={e.origem} />}
        </p>
        {detalhe && <p className="mt-0.5 text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">{detalhe}</p>}
        {texto && <TextoDoRegistro texto={texto} apagado={apagada} />}
        {anexos.length > 0 && (
          <ul aria-label="Arquivos" className="mt-1.5 flex flex-wrap gap-1.5">
            {anexos.map((a) => (
              <li key={a.caminho} className="min-w-0 max-w-full">
                <ChipDoAnexo anexo={a} />
              </li>
            ))}
          </ul>
        )}
        {apagada && (
          <p className="mt-1 text-[12px] text-muted-foreground">
            Apagada do cadastro do cliente{apagadaPor ? ` por ${apagadaPor}` : ''}
          </p>
        )}
      </div>
    </div>
  );
}

/** O que alguém escreveu, numa caixa. O texto longo abre e fecha. */
function TextoDoRegistro({ texto, apagado }: { texto: string; apagado: boolean }) {
  const [aberto, setAberto] = useState(false);
  const longo = texto.length > 360 || texto.split('\n').length > 6;
  return (
    <div className="mt-1.5 rounded-lg bg-muted/40 px-3 py-2">
      <p
        className={cn(
          'whitespace-pre-line text-[13px] leading-relaxed [overflow-wrap:anywhere]',
          apagado ? 'text-muted-foreground' : 'text-foreground/90',
          longo && !aberto && 'line-clamp-6',
        )}
      >
        {texto}
      </p>
      {longo && (
        <button
          type="button"
          onClick={() => setAberto((a) => !a)}
          className="-mb-1 inline-flex min-h-11 items-center text-[12.5px] font-medium text-primary hover:underline focus:outline-none focus-visible:underline sm:min-h-7"
        >
          {aberto ? 'Ver menos' : 'Ver tudo'}
        </button>
      )}
    </div>
  );
}

/**
 * Um arquivo do registro. O bucket é fechado: o clique pede uma URL assinada
 * (vale 5 minutos) e abre numa aba nova, já aberta no toque para o iPhone
 * deixar (abrirEmNovaAba). No celular, 44px de toque.
 */
function ChipDoAnexo({ anexo }: { anexo: AnexoDoHistorico }) {
  const [abrindo, setAbrindo] = useState(false);
  const IconeDoArquivo = ehFoto(anexo.mime) ? IconeFoto : FileText;

  async function abrir() {
    if (abrindo) return;
    setAbrindo(true);
    try {
      await abrirEmNovaAba(() => urlDoDocumento(anexo.caminho));
    } catch (e) {
      if (e instanceof AbaBloqueada) {
        // O botão do aviso é outro toque: nele o navegador deixa abrir.
        toast('O navegador bloqueou a aba nova', {
          action: { label: 'Abrir arquivo', onClick: () => window.open(e.url, '_blank', 'noopener') },
        });
        return;
      }
      toast.error('Não foi possível abrir o arquivo', { description: (e as { message?: string } | null)?.message });
    } finally {
      setAbrindo(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void abrir()}
      aria-label={`Abrir ${anexo.nome}`}
      title={anexo.nome}
      aria-busy={abrindo || undefined}
      className={cn(
        'group inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-left text-[12.5px] transition-colors sm:min-h-8',
        'hover:border-primary/40 hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
        abrindo && 'cursor-progress opacity-70',
      )}
    >
      <IconeDoArquivo aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
      <span className="min-w-0 truncate font-medium text-foreground sm:max-w-[260px]">{anexo.nome}</span>
      {/* O espaço não pesa no flex e o leitor de tela não junta o nome com o tamanho. */}
      {anexo.tamanho > 0 && (
        <>{' '}<span className="shrink-0 tabular-nums text-muted-foreground">{formatTamanho(anexo.tamanho)}</span></>
      )}
    </button>
  );
}

/**
 * Quem fez: "Patrícia Nogueira · Comercial". O assistente do WhatsApp e o
 * sistema vão sem cargo. É o mesmo na autoria do cartão e na faixa da etapa.
 */
function QuemFez({ e }: { e: EventoDoNegocio }) {
  const ia = e.origem === 'ia';
  const sistema = e.origem === 'sistema';
  const nome = ia ? 'Assistente do WhatsApp' : sistema ? 'Sistema' : textoDe(e.autor_nome) ?? 'Autor não registrado';
  const cargo = !ia && !sistema && textoDe(e.autor_nome) ? textoDe(e.autor_cargo) : null;
  return (
    <>
      <span className="font-medium text-foreground/75">{nome}</span>
      {cargo && ` · ${cargo}`}
    </>
  );
}

/** O selo de quando não foi a pessoa sozinha: a IA ou o automático. */
function SeloDaOrigem({ origem }: { origem: EventoDoNegocio['origem'] }) {
  if (origem === 'ia') return <Selo className="bg-petrol/10 text-petrol">IA</Selo>;
  if (origem === 'automatico') return <Selo className="bg-muted text-muted-foreground">Automático</Selo>;
  return null;
}

/** "Patrícia Nogueira · Comercial · 14:32", com o selo quando não foi a pessoa sozinha. */
function Autoria({ e }: { e: EventoDoNegocio }) {
  const { hora } = partesDeBrasilia(e.ocorrida_em);
  // Registrado bem depois de acontecer (a ligação de ontem anotada hoje): a
  // hora conta quando foi gravado, no toque.
  let registrado: string | undefined;
  if (Math.abs(instante(e.criado_em) - instante(e.ocorrida_em)) > 3_600_000) {
    const c = partesDeBrasilia(e.criado_em);
    registrado = `Registrado em ${formatData(c.data)} às ${c.hora}`;
  }
  return (
    <p data-testid="autoria" className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
      <QuemFez e={e} />
      {' · '}
      <time
        dateTime={e.ocorrida_em}
        title={registrado}
        className={cn('tabular-nums', registrado && 'cursor-help underline decoration-dotted underline-offset-2')}
      >
        {hora}
      </time>
      <SeloDaOrigem origem={e.origem} />
    </p>
  );
}

/**
 * A faixa do topo da aba: "Etapa atual Negociação" e, embaixo, "Desde hoje às
 * 19:02 · Patrícia Nogueira · Comercial". Não é clicável: as trocas de antes
 * estão na linha do tempo, no filtro Etapas.
 */
function FaixaDaEtapa({ atual, hoje }: { atual: EtapaAtual; hoje: string }) {
  const idDoRotulo = useId();
  const { etapa, evento } = atual;
  const perdido = etapa === 'perdido';
  const motivo = perdido && evento ? textoDe((evento.dados ?? {}).motivo_perda) : null;
  const quando = evento ? partesDeBrasilia(evento.ocorrida_em) : null;
  return (
    <section
      aria-labelledby={idDoRotulo}
      data-testid="etapa-atual"
      className="rounded-xl border border-border bg-card px-3 py-2.5 text-[13px]"
    >
      <p className="leading-5">
        <span id={idDoRotulo} className="text-muted-foreground">Etapa atual</span>{' '}
        <span className={cn('font-medium', perdido ? 'text-destructive' : 'text-foreground')}>
          <NomeDaEtapa etapa={etapa} />
        </span>
      </p>
      {evento && quando && (
        <p data-testid="etapa-atual-desde" className="mt-0.5 text-[12px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">
          Desde{' '}
          <time dateTime={evento.ocorrida_em} className="tabular-nums">
            {comMinuscula(diaComAno(quando.data, hoje))} às {quando.hora}
          </time>
          {' · '}
          <QuemFez e={evento} />
          <SeloDaOrigem origem={evento.origem} />
          {motivo && ` · Motivo: ${motivo}`}
        </p>
      )}
    </section>
  );
}

/** O selo vem com o espaço antes: o leitor de tela lê "14:32 IA", e não "14:32IA". */
function Selo({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <>
      {' '}
      <span className={cn('ml-0.5 inline-flex items-center whitespace-nowrap rounded-full px-1.5 align-[1px] text-[11px] font-semibold leading-4', className)}>
        {children}
      </span>
    </>
  );
}

function ChipDeFiltro({
  ativo, contagem, onClick, children,
}: {
  ativo: boolean;
  contagem: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        // 32px de desenho e 44px de toque: o `after` estica a área do dedo
        // sem engordar a faixa de chips.
        'relative inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12.5px] font-medium transition-colors',
        "after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] sm:after:hidden",
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
        ativo ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {/* O espaço não pesa no flex e faz o leitor de tela dizer "Etapas 2". */}
      {children}{' '}
      <span className={cn('text-[11.5px] tabular-nums', ativo ? 'text-primary/80' : 'text-muted-foreground/80')}>{contagem}</span>
    </button>
  );
}

// ── O registro ────────────────────────────────────────────────────────────

type TipoDoRegistro = 'nota' | 'contato' | 'proposta' | 'documento';

const TIPOS_DO_REGISTRO: { value: TipoDoRegistro; label: string; curto: string; icone: Icone; placeholder: string }[] = [
  { value: 'nota',      label: 'Anotação',         curto: 'Anotação',  icone: StickyNote, placeholder: 'O que aconteceu?' },
  { value: 'contato',   label: 'Contato',          curto: 'Contato',   icone: Phone,      placeholder: 'Como foi o contato?' },
  { value: 'proposta',  label: 'Proposta enviada', curto: 'Proposta',  icone: Send,       placeholder: 'O que foi enviado (opcional)' },
  { value: 'documento', label: 'Documento',        curto: 'Documento', icone: FileUp,     placeholder: 'Do que é o documento (opcional)' },
];

const ICONE_DO_TIPO_DE_DOCUMENTO: Record<string, Icone> = {
  contrato: FilePenLine,
  comprovante: Receipt,
  foto: Camera,
  outro: IconeArquivo,
};

/** O que o seletor de arquivos oferece. O ".heic" vai junto: no Windows a foto do iPhone não tem tipo e sumia da lista. */
const ACEITA = [...MIMES_ANEXO, '.heic'].join(',');

const mesmoArquivo = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** "Ficou de fora: contrato.docx"; com muitos, os três primeiros e quantos mais. */
function ficouDeFora(nomes: string[]): string {
  const mostra = nomes.slice(0, 3).join(', ');
  const resto = nomes.length > 3 ? ` e mais ${nomes.length - 3}` : '';
  return `${nomes.length > 1 ? 'Ficaram' : 'Ficou'} de fora: ${mostra}${resto}`;
}

const temArquivoArrastado = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

/**
 * O rascunho vai para o sessionStorage como JSON. Os arquivos escolhidos NÃO
 * entram nele: File não vira JSON. Quem fecha o negócio e volta reencontra o
 * tipo, o canal e o texto, mas escolhe o arquivo de novo.
 */
interface Rascunho {
  tipo: TipoDoRegistro;
  canal: string;
  /** O tipo do documento (contrato, comprovante...), que vai no subtipo. */
  tipoDoc: string;
  texto: string;
  /** O valor da proposta; enquanto ninguém mexe, vale o do negócio. */
  valor: number | null;
  valorMexido: boolean;
  outraData: boolean;
  data: string;
  hora: string;
}

const RASCUNHO_VAZIO: Rascunho = {
  tipo: 'nota', canal: '', tipoDoc: '', texto: '', valor: null, valorMexido: false, outraData: false, data: '', hora: '',
};

/** O rascunho guardado pode ser de outra versão da tela: o que não bate volta ao padrão. */
function normalizar(bruto: Partial<Rascunho> | null | undefined): Rascunho {
  const r = { ...RASCUNHO_VAZIO, ...(bruto && typeof bruto === 'object' ? bruto : {}) };
  if (!TIPOS_DO_REGISTRO.some((t) => t.value === r.tipo)) r.tipo = 'nota';
  if (typeof r.texto !== 'string') r.texto = '';
  if (typeof r.canal !== 'string') r.canal = '';
  if (typeof r.tipoDoc !== 'string') r.tipoDoc = '';
  return r;
}

const canaisDo = (tipo: TipoDoRegistro): { value: string; label: string }[] =>
  (tipo === 'contato' ? CANAIS_CONTATO : tipo === 'proposta' ? CANAIS_PROPOSTA_ENVIO : []);

const LIMITE_DO_TEXTO = 4000;
// As mesmas folgas do gatilho do banco: até 90 dias para trás e 5 minutos
// para a frente (o relógio do celular adiantado não pode barrar o agora).
const PASSADO_MAXIMO = 90 * 86_400_000;
const FUTURO_MAXIMO = 5 * 60_000;

const LINK = cn(
  'inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-[12.5px] font-medium text-primary transition-colors hover:underline sm:min-h-8',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:pointer-events-none disabled:opacity-50',
);

/** Setas mudam a escolha num grupo de rádios, como no controle nativo. */
function andarComSetas(e: KeyboardEvent<HTMLDivElement>, valores: string[], atual: string, escolher: (v: string) => void) {
  const passo = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!passo || !valores.length) return;
  e.preventDefault();
  const i = valores.indexOf(atual);
  const proximo = valores[(Math.max(i, passo > 0 ? -1 : 0) + passo + valores.length) % valores.length];
  escolher(proximo);
  e.currentTarget.querySelector<HTMLElement>(`[data-valor="${proximo}"]`)?.focus();
}

function Registro({
  leadId, empresaId, valorDoNegocio,
}: {
  leadId: string;
  empresaId: string;
  valorDoNegocio: number | null;
}) {
  const qc = useQueryClient();
  const idDaHora = useId();
  const chave = `crm.historico.rascunho.${leadId}`;
  const [bruto, setBruto] = useEstadoPersistente<Rascunho>(chave, RASCUNHO_VAZIO);
  const r = normalizar(bruto);
  const [salvando, setSalvando] = useState(false);
  const mudar = (p: Partial<Rascunho>) => setBruto((atual) => ({ ...normalizar(atual), ...p }));
  // Os arquivos ficam fora do rascunho (veja o Rascunho): só vivem enquanto a aba está aberta.
  const [arquivos, setArquivos] = useState<File[]>([]);
  /** Qual arquivo está subindo agora, para o botão dizer "Enviando 1 de 3…". */
  const [envio, setEnvio] = useState<{ atual: number; total: number } | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const secao = useRef<HTMLElement>(null);
  // O X some ao tirar o arquivo e o "Escolher arquivo" some ao escolher: o
  // foco ia junto para o começo da página. Aqui ele passa para o X ao lado
  // ou, sem nenhum, para onde se anexa. O número é a posição do que saiu.
  const focoDepois = useRef<number | 'anexar' | null>(null);
  useEffect(() => {
    const alvo = focoDepois.current;
    focoDepois.current = null;
    const el = secao.current;
    // Só quando o foco se perdeu: quem está em outro controle fica onde está.
    if (alvo == null || !el || (document.activeElement && document.activeElement !== document.body)) return;
    const xs = Array.from(el.querySelectorAll<HTMLElement>('[data-tirar]'));
    const destino = (typeof alvo === 'number' && xs.length ? xs[Math.min(alvo, xs.length - 1)] : null)
      ?? el.querySelector<HTMLElement>('[data-anexar]') ?? xs[0];
    destino?.focus();
  }, [arquivos]);

  const tipo = TIPOS_DO_REGISTRO.find((t) => t.value === r.tipo)!;
  const ehDocumento = r.tipo === 'documento';
  const canais = canaisDo(r.tipo);
  const valorBase = valorDoNegocio != null && Number.isFinite(valorDoNegocio) ? valorDoNegocio : null;
  const valorDaProposta = r.valorMexido ? r.valor : valorBase;

  const texto = r.texto.trim();
  const canalOk = r.tipo === 'nota' || ehDocumento || canais.some((c) => c.value === r.canal);
  const tipoDocOk = !ehDocumento || TIPOS_DOCUMENTO_HISTORICO.some((t) => t.value === r.tipoDoc);
  const arquivoOk = !ehDocumento || arquivos.length > 0;
  // O texto só é obrigatório na anotação e no contato: a proposta e o
  // documento já dizem o que são.
  const textoOk = texto.length <= LIMITE_DO_TEXTO && (r.tipo === 'proposta' || ehDocumento || texto.length > 0);
  const ocorrida = r.outraData && r.data && horaCompleta(r.hora) ? instanteDeBrasilia(r.data, r.hora) : null;
  const agora = Date.now();
  const problemaDoQuando = !r.outraData ? null
    : !ocorrida ? 'Escolha o dia e a hora'
      : instante(ocorrida) > agora + FUTURO_MAXIMO ? 'A data e a hora não podem ficar no futuro'
        : instante(ocorrida) < agora - PASSADO_MAXIMO ? 'Dá para registrar até 90 dias para trás'
          : null;
  const falta = !canalOk ? 'Escolha o canal'
    : !tipoDocOk ? 'Escolha o tipo do documento'
      : !arquivoOk ? 'Escolha o arquivo'
        : !textoOk ? (texto.length ? 'O texto passou de 4.000 caracteres' : 'Escreva o que aconteceu')
          : problemaDoQuando;
  const pronto = !falta;
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Registrar só libera preenchido. O que falta de verdade ganha
  // a borda e o aviso geral; a data fora do prazo e o texto longo demais
  // continuam dizendo o motivo no próprio botão.
  const faltaTexto = !textoOk;
  const faltaDia = r.outraData && !r.data;
  const faltaHora = r.outraData && (!horaCompleta(r.hora) || (!!ocorrida && !!problemaDoQuando));
  const faltaCampo = !canalOk || !tipoDocOk || !arquivoOk || (!textoOk && !texto.length) || (r.outraData && !ocorrida);
  const cheio = arquivos.length >= MAXIMO_DE_ANEXOS;

  function escolherTipo(v: string) {
    if (salvando) return;
    const novo = v as TipoDoRegistro;
    // WhatsApp e e-mail valem nos dois; o canal que não existe no outro sai.
    mudar({ tipo: novo, canal: canaisDo(novo).some((c) => c.value === r.canal) ? r.canal : '' });
  }

  function abrirOutraData() {
    const p = partesDeBrasilia(new Date());
    mudar({ outraData: true, data: r.data || p.data, hora: r.hora || p.hora });
  }

  /**
   * O que entra na lista, conferido na hora de escolher: o tipo, o tamanho e
   * quantos cabem. O que fica de fora vira um aviso por motivo, com os nomes.
   */
  function adicionarArquivos(lista: FileList | File[] | null | undefined) {
    const novos = Array.from(lista ?? []);
    if (!novos.length || salvando) return;
    const aceitos: File[] = [];
    const doTipoErrado: string[] = [];
    const grandes: string[] = [];
    const vazios: string[] = [];
    for (const f of novos) {
      if (!mimeDoAnexo(f)) doTipoErrado.push(f.name);
      else if (f.size > TAMANHO_MAXIMO_ANEXO) grandes.push(f.name);
      else if (f.size <= 0) vazios.push(f.name);
      // O mesmo arquivo escolhido duas vezes entra uma vez só.
      else if (![...arquivos, ...aceitos].some((a) => mesmoArquivo(a, f))) aceitos.push(f);
    }
    const cabem = Math.max(0, MAXIMO_DE_ANEXOS - arquivos.length);
    const sobrando = aceitos.slice(cabem).map((f) => f.name);
    const entram = aceitos.slice(0, cabem);

    if (doTipoErrado.length) {
      toast.error('Só dá para anexar PDF ou foto (JPG, PNG, WEBP ou HEIC)', { description: ficouDeFora(doTipoErrado) });
    }
    if (grandes.length) toast.error('Cada arquivo pode ter até 10 MB', { description: ficouDeFora(grandes) });
    if (vazios.length) {
      toast.error(vazios.length > 1 ? 'Os arquivos estão vazios' : 'O arquivo está vazio', { description: ficouDeFora(vazios) });
    }
    if (sobrando.length) {
      toast.error(`Dá para anexar até ${MAXIMO_DE_ANEXOS} arquivos por registro`, { description: ficouDeFora(sobrando) });
    }
    if (entram.length) setArquivos((atual) => [...atual, ...entram]);
  }

  function escolherArquivos() {
    if (salvando) return;
    if (cheio) {
      toast.error(`Dá para anexar até ${MAXIMO_DE_ANEXOS} arquivos por registro`);
      return;
    }
    entrada.current?.click();
  }

  function tirarArquivo(f: File) {
    focoDepois.current = arquivos.indexOf(f);
    setArquivos((atual) => atual.filter((a) => a !== f));
  }

  // Arrastar o arquivo para cima do registro também anexa (no computador).
  // O arrasto de arquivo é cancelado sempre, mesmo enviando: sem isso o
  // navegador abre o arquivo no lugar do sistema e o envio se perde. Enviando,
  // o cursor mostra que não dá e o soltar não acontece.
  function aoArrastarPorCima(e: DragEvent<HTMLElement>) {
    if (!temArquivoArrastado(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = salvando ? 'none' : 'copy';
    if (!salvando && !arrastando) setArrastando(true);
  }
  function aoSairDoArrasto(e: DragEvent<HTMLElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false);
  }
  function aoSoltar(e: DragEvent<HTMLElement>) {
    if (!temArquivoArrastado(e)) return;
    e.preventDefault();
    setArrastando(false);
    adicionarArquivos(e.dataTransfer.files);
  }

  async function registrar() {
    if (!pronto || salvando) return;
    setSalvando(true);
    // Os arquivos da vez: enquanto sobe, escolher e tirar ficam travados.
    const daVez = arquivos;
    const subidos: AnexoDoHistorico[] = [];
    let subindo: File | null = null;
    try {
      // Um por um, e o registro só depois: o gatilho do banco confere que
      // cada arquivo de dados.anexos já existe no storage.
      for (let i = 0; i < daVez.length; i++) {
        subindo = daVez[i];
        setEnvio({ atual: i + 1, total: daVez.length });
        subidos.push(await enviarAnexoDoHistorico(empresaId, leadId, subindo));
      }
      subindo = null;
      setEnvio(null);

      // Proposta de zero não existe: o campo vazio ou zerado vai como "sem valor".
      const dados: Record<string, unknown> = r.tipo === 'proposta'
        ? { valor: valorDaProposta != null && valorDaProposta > 0 ? valorDaProposta : null }
        : {};
      if (subidos.length) dados.anexos = subidos;
      const salvo = await registrarNoHistorico({
        empresa_id: empresaId,
        lead_id: leadId,
        tipo: r.tipo,
        subtipo: r.tipo === 'nota' ? null : ehDocumento ? r.tipoDoc : r.canal,
        texto: texto || null,
        dados,
        ...(ocorrida ? { ocorrida_em: ocorrida } : {}),
      });
      const limpo = { ...RASCUNHO_VAZIO, tipo: r.tipo };
      setBruto(limpo);
      setArquivos([]);
      // Quem fechou o diálogo antes da resposta não pode reencontrar o
      // rascunho já gravado (e gravar de novo): o guardado some junto.
      try { sessionStorage.setItem(chave, JSON.stringify(limpo)); } catch { /* sem storage, sem rascunho */ }
      // O banco sem a migração dos anexos (20260929130000) grava a anotação
      // e joga os arquivos fora sem erro. Aí eles ficariam soltos no storage,
      // sem registro que os mostre: saem agora, e a pessoa fica sabendo.
      const guardados = anexosDoEvento(salvo ?? { dados: {} }).length;
      if (subidos.length && guardados < subidos.length) {
        void Promise.all(subidos.map((a) => apagarAnexoOrfao(a.caminho)));
        toast.error('Registrado, mas sem os arquivos', { description: 'Este banco ainda não guarda arquivos no histórico.' });
      } else {
        toast.success('Registrado no histórico');
      }
      qc.invalidateQueries({ queryKey: ['crm', 'leads', 'historico', leadId] });
    } catch (e) {
      // O que subiu e não virou registro sai do storage agora, enquanto a
      // política ainda deixa (o arquivo não está em evento nenhum). Os
      // escolhidos continuam na tela para tentar de novo.
      void Promise.all(subidos.map((a) => apagarAnexoOrfao(a.caminho)));
      // O motivo vai na descrição, como nos outros registros do CRM: o título
      // fica sempre em português, e a mensagem do banco (a da trava do
      // gatilho, ou a do RLS em inglês) só explica embaixo.
      const motivo = (e as { message?: string } | null)?.message;
      if (subindo) {
        toast.error('Não foi possível enviar o arquivo', { description: [subindo.name, motivo].filter(Boolean).join(': ') });
      } else if (historicoDesligado(e)) toast.error(MSG_DESLIGADO);
      else toast.error('Não foi possível registrar', { description: motivo });
    } finally {
      setEnvio(null);
      setSalvando(false);
    }
  }

  const rotuloDoBotao = envio
    ? (envio.total > 1 ? `Enviando ${envio.atual} de ${envio.total}…` : 'Enviando…')
    : salvando ? 'Registrando…' : 'Registrar';

  return (
    <section
      ref={secao}
      aria-label="Registrar no histórico"
      onDragOver={aoArrastarPorCima}
      onDragLeave={aoSairDoArrasto}
      onDrop={aoSoltar}
      className={cn(
        'rounded-xl border bg-card transition-[border-color,box-shadow]',
        arrastando ? 'border-primary/60 ring-2 ring-primary/15' : 'border-border',
      )}
    >
      {/* Escondido: quem abre é o "Escolher arquivo" e o "Anexar arquivo". */}
      <input
        ref={entrada}
        type="file"
        multiple
        accept={ACEITA}
        tabIndex={-1}
        aria-hidden
        data-testid="entrada-de-arquivo"
        className="hidden"
        onChange={(e) => {
          focoDepois.current = 'anexar';
          adicionarArquivos(e.target.files);
          // Zerado, o mesmo arquivo pode ser escolhido de novo depois de tirado.
          e.target.value = '';
        }}
      />
      <div className="space-y-3 p-3 sm:p-3.5">
        {/* O título em cima e os quatro tipos embaixo: lado a lado não cabiam
            no diálogo de 720px com os nomes inteiros. */}
        <div className="flex flex-col gap-2.5">
          <h3 className="flex items-center gap-1 text-[13.5px] font-semibold text-foreground">
            Registrar no histórico
            <DicaDoHistorico />
          </h3>
          <div
            role="radiogroup"
            aria-label="O que registrar"
            onKeyDown={(e) => andarComSetas(e, TIPOS_DO_REGISTRO.map((t) => t.value), r.tipo, escolherTipo)}
            // No celular os quatro dividem a largura (cada um do tamanho do
            // nome, mais a sobra); no computador ficam do tamanho do nome.
            className="flex w-full gap-0.5 rounded-lg bg-muted/60 p-1 sm:w-auto sm:gap-1 sm:self-start"
          >
            {TIPOS_DO_REGISTRO.map((t) => {
              const ativo = r.tipo === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  // O nome inteiro para o leitor de tela; no celular cabe só o curto.
                  aria-label={t.label}
                  tabIndex={ativo ? 0 : -1}
                  data-valor={t.value}
                  disabled={salvando}
                  onClick={() => escolherTipo(t.value)}
                  className={cn(
                    'inline-flex h-11 min-w-0 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1 text-[12.5px] font-medium transition-colors',
                    'sm:h-8 sm:flex-none sm:px-3 sm:text-[13px]',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:pointer-events-none disabled:opacity-60',
                    ativo ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <t.icone className={cn('hidden h-3.5 w-3.5 shrink-0 sm:block', ativo ? 'text-primary' : 'text-muted-foreground')} />
                  <span className="truncate sm:hidden">{t.curto}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {(r.tipo === 'contato' || r.tipo === 'proposta') && (
          <div className={cn('grid gap-3', r.tipo === 'proposta' && 'sm:grid-cols-[minmax(0,1fr)_200px] sm:items-end')}>
            <EscolhaEmChips
              rotulo="Canal"
              opcoes={canais}
              valor={r.canal}
              onEscolher={(v) => mudar({ canal: v })}
              iconeDe={(v) => ICONE_DO_CANAL[v] ?? MessageCircle}
              travado={salvando}
              falta={!canalOk}
            />
            {r.tipo === 'proposta' && (
              <Campo label="Valor da proposta">
                <CampoDinheiro
                  disabled={salvando}
                  valor={valorDaProposta ?? 0}
                  onChange={(v) => mudar({ valor: v, valorMexido: true })}
                  onVaziar={() => mudar({ valor: null, valorMexido: true })}
                />
              </Campo>
            )}
          </div>
        )}

        {ehDocumento && (
          <div className="space-y-3">
            <EscolhaEmChips
              rotulo="Tipo do documento"
              opcoes={TIPOS_DOCUMENTO_HISTORICO}
              valor={r.tipoDoc}
              onEscolher={(v) => mudar({ tipoDoc: v })}
              iconeDe={(v) => ICONE_DO_TIPO_DE_DOCUMENTO[v] ?? IconeArquivo}
              travado={salvando}
              falta={!tipoDocOk}
            />
            <div className="space-y-1.5">
              <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
                Arquivo *
                <InfoDica rotulo="Sobre os arquivos">
                  PDF ou foto (JPG, PNG, WEBP ou HEIC), até 10 MB cada e até {MAXIMO_DE_ANEXOS} por registro. Depois de
                  registrado, o arquivo não se apaga.
                </InfoDica>
              </span>
              {arquivos.length ? (
                <div className="space-y-1">
                  <ArquivosEscolhidos arquivos={arquivos} onTirar={tirarArquivo} travado={salvando} />
                  {!cheio && (
                    <button type="button" data-anexar onClick={escolherArquivos} disabled={salvando} className={cn(LINK, '-ml-1')}>
                      <Paperclip aria-hidden className="h-3.5 w-3.5" /> Anexar outro
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  data-anexar
                  onClick={escolherArquivos}
                  disabled={salvando}
                  aria-label="Escolher arquivo"
                  className={cn(
                    'flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed px-3 py-2.5 text-center transition-colors sm:min-h-[72px]',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:pointer-events-none disabled:opacity-60',
                    arrastando ? 'border-primary bg-primary/5' : 'border-destructive bg-muted/20 hover:border-primary/50 hover:bg-primary/5',
                  )}
                >
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary">
                    <FileUp aria-hidden className="h-4 w-4" /> Escolher arquivo
                  </span>
                  <span className="hidden text-[12px] text-muted-foreground sm:block">ou arraste para cá</span>
                </button>
              )}
            </div>
          </div>
        )}

        <AreaTexto
          value={r.texto}
          onChange={(e) => mudar({ texto: e.target.value })}
          // Ctrl+Enter registra, para quem anota sem tirar a mão do teclado.
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void registrar(); }
          }}
          placeholder={tipo.placeholder}
          aria-label={tipo.placeholder}
          maxLength={LIMITE_DO_TEXTO}
          // Enquanto envia, o texto fica parado: o que se digitasse agora não
          // iria no registro e sumiria com a limpeza depois dele. Fica só de
          // leitura (e não desligado) para o foco e a seleção continuarem.
          readOnly={salvando}
          aria-invalid={faltaTexto || undefined}
          className={cn('min-h-11 sm:min-h-0', salvando && 'opacity-60', faltaTexto && '!border-destructive')}
        />

        {/* Na anotação, no contato e na proposta o arquivo é extra: entra pelo
            "Anexar arquivo" do rodapé e aparece aqui, embaixo do texto. */}
        {!ehDocumento && arquivos.length > 0 && (
          <ArquivosEscolhidos arquivos={arquivos} onTirar={tirarArquivo} travado={salvando} />
        )}

        {r.outraData && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Dia *" falta={faltaDia}>
                <CampoData
                  valor={r.data}
                  onChange={(v) => mudar({ data: v })}
                  compacto={false}
                  title="Dia do registro"
                  placeholder="Escolha o dia"
                  // O botão do dia não é combobox: a borda do Campo não chega nele.
                  className={cn('w-full', faltaDia && '!border-destructive')}
                  disabled={salvando}
                />
              </Campo>
              {/* O "i" fica fora do <label>: dentro dele, o botão da dica é que
                  seria o campo do rótulo (o primeiro controle de um label é o
                  dele), e a hora ficava sem nome para o leitor de tela. */}
              <div className={cn('flex flex-col gap-1', faltaHora && '[&_input.glass-input]:!border-destructive')}>
                <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
                  <label htmlFor={idDaHora}>Hora *</label>
                  <InfoDica rotulo="Sobre: Hora">Horário de Brasília.</InfoDica>
                </span>
                <CampoHora
                  id={idDaHora}
                  value={r.hora}
                  onChange={(v) => mudar({ hora: v })}
                  placeholder="Ex.: 14:30"
                  sugestao={r.hora || '12:00'}
                  disabled={salvando}
                />
              </div>
            </div>
            {ocorrida && problemaDoQuando && (
              <p role="alert" className="text-[12.5px] font-medium text-warning">{problemaDoQuando}</p>
            )}
          </div>
        )}
      </div>

      {/* No celular o Registrar desce para uma linha só dele, na largura
          toda: o quando e o anexar já ocupam a de cima. */}
      <div className="flex flex-col gap-1 border-t border-border/70 px-3 pb-3 pt-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-3.5 sm:py-1.5">
        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start sm:gap-3">
          {r.outraData ? (
            <button type="button" onClick={() => mudar({ outraData: false })} disabled={salvando} className={LINK}>
              <Clock aria-hidden className="h-3.5 w-3.5" /> Usar agora
            </button>
          ) : (
            <div className="flex min-w-0 items-center gap-1 text-[12.5px] text-muted-foreground">
              <Clock aria-hidden className="h-3.5 w-3.5 shrink-0" />
              <span>Agora</span>
              <span aria-hidden className="px-0.5">·</span>
              <button type="button" onClick={abrirOutraData} disabled={salvando} className={LINK}>Outra data e hora</button>
            </div>
          )}
          {!ehDocumento && (
            <button
              type="button"
              data-anexar
              onClick={escolherArquivos}
              disabled={salvando}
              aria-label="Anexar arquivo"
              className={cn(LINK, 'shrink-0')}
            >
              <Paperclip aria-hidden className="h-3.5 w-3.5" />
              <span className="sm:hidden">Anexar</span>
              <span className="hidden sm:inline">Anexar arquivo</span>
            </button>
          )}
        </div>
        <Button
          type="button"
          className="h-11 w-full shrink-0 sm:h-9 sm:w-auto"
          onClick={() => void registrar()}
          disabled={!pronto || salvando}
          title={salvando || !falta ? undefined : faltaCampo ? 'Preencha os campos com borda vermelha' : falta}
        >
          {rotuloDoBotao}
        </Button>
      </div>
    </section>
  );
}

/** Um grupo de chips de escolha única (o canal, o tipo do documento), com as setas do rádio nativo. */
function EscolhaEmChips({
  rotulo, opcoes, valor, onEscolher, iconeDe, travado = false, falta = false,
}: {
  rotulo: string;
  opcoes: { value: string; label: string }[];
  valor: string;
  onEscolher: (v: string) => void;
  iconeDe: (v: string) => Icone;
  /** Enquanto o registro é enviado, a escolha fica parada. */
  travado?: boolean;
  /** Nada escolhido ainda: as opções ganham a borda vermelha do obrigatório. */
  falta?: boolean;
}) {
  const escolhido = opcoes.some((o) => o.value === valor);
  return (
    <div className="space-y-1.5">
      {/* Toda escolha em chips daqui é obrigatória (o canal e o tipo do documento). */}
      <span className="block text-[12.5px] font-medium text-muted-foreground">{rotulo} *</span>
      <div
        role="radiogroup"
        aria-label={rotulo}
        aria-required
        aria-invalid={falta || undefined}
        onKeyDown={(e) => { if (!travado) andarComSetas(e, opcoes.map((o) => o.value), valor, onEscolher); }}
        className="flex flex-wrap gap-1.5"
      >
        {opcoes.map((o, i) => {
          const ativo = valor === o.value;
          const IconeDaOpcao = iconeDe(o.value);
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={ativo}
              // Sem escolha ainda, o Tab entra pelo primeiro.
              tabIndex={ativo || (!escolhido && i === 0) ? 0 : -1}
              data-valor={o.value}
              disabled={travado}
              onClick={() => onEscolher(o.value)}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors sm:min-h-9',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:pointer-events-none disabled:opacity-60',
                ativo ? 'border-primary bg-primary/10 text-primary'
                  : cn(falta ? 'border-destructive' : 'border-border', 'text-foreground hover:bg-muted'),
              )}
            >
              {ativo
                ? <Check aria-hidden className="h-3.5 w-3.5 shrink-0" />
                : <IconeDaOpcao aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Os arquivos escolhidos e ainda não enviados: nome, tamanho e o X para tirar. */
function ArquivosEscolhidos({
  arquivos, onTirar, travado,
}: {
  arquivos: File[];
  onTirar: (f: File) => void;
  travado: boolean;
}) {
  return (
    <ul aria-label="Arquivos escolhidos" className="flex flex-wrap gap-x-1.5 gap-y-2">
      {arquivos.map((f) => {
        const IconeDoArquivo = ehFoto(mimeDoAnexo(f)) ? IconeFoto : FileText;
        return (
          <li
            key={`${f.name}|${f.size}|${f.lastModified}`}
            className="inline-flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-full border border-border bg-muted/40 pl-2.5 pr-0.5 text-[12.5px]"
          >
            <IconeDoArquivo aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate font-medium text-foreground" title={f.name}>{f.name}</span>{' '}
            <span className="shrink-0 tabular-nums text-muted-foreground">{formatTamanho(f.size)}</span>
            <button
              type="button"
              data-tirar
              onClick={() => onTirar(f)}
              disabled={travado}
              aria-label={`Tirar ${f.name}`}
              className={cn(
                // 28px de desenho e 44px de toque no celular, como os chips do filtro.
                "relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors after:absolute after:-inset-2 after:content-[''] sm:after:hidden",
                'hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:pointer-events-none disabled:opacity-50',
              )}
            >
              <X aria-hidden className="h-3.5 w-3.5" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
