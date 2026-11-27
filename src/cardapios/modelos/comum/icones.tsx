import {
  Armchair,
  Baby,
  BadgeCheck,
  Ban,
  Banknote,
  Beer,
  CakeSlice,
  CalendarDays,
  Camera,
  Car,
  Check,
  ChefHat,
  CircleDollarSign,
  Clock,
  Coffee,
  Cookie,
  CreditCard,
  FilePenLine,
  Flame,
  Flower2,
  Gift,
  GlassWater,
  HandPlatter,
  Handshake,
  Heart,
  Leaf,
  Mail,
  MapPin,
  Martini,
  MilkOff,
  Music,
  PartyPopper,
  Percent,
  Phone,
  Pizza,
  Receipt,
  Salad,
  Sandwich,
  ShieldCheck,
  Snowflake,
  Soup,
  Sparkles,
  Star,
  TriangleAlert,
  Truck,
  Users,
  UtensilsCrossed,
  Wallet,
  WheatOff,
  Wine,
  type LucideIcon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { CONDICOES_PADRAO } from '@/cardapios/nucleo/buffet';
import type { Selo } from '@/cardapios/nucleo/modelo';

/** Nomes dos selos como na legenda do Modelo 03. */
export const NOMES_DOS_SELOS: Record<Selo, string> = {
  veggie: 'Veggie',
  semGluten: 'Sem glúten',
  zeroLactose: 'Zero lactose',
  favorito: 'Favorito',
};

export const SELOS: readonly Selo[] = ['veggie', 'semGluten', 'zeroLactose', 'favorito'];

const ICONES_DOS_SELOS: Record<Selo, { Icone: LucideIcon; cheio: boolean }> = {
  veggie: { Icone: Leaf, cheio: true },
  semGluten: { Icone: WheatOff, cheio: false },
  zeroLactose: { Icone: MilkOff, cheio: false },
  favorito: { Icone: Star, cheio: true },
};

/** Ícone de um selo (folha, trigo riscado, garrafa riscada, estrela), no tamanho e na cor pedidos. */
export function IconeDoSelo(props: { selo: Selo; tamanho: string; cor?: string; style?: CSSProperties }) {
  const { Icone, cheio } = ICONES_DOS_SELOS[props.selo];
  return (
    <Icone
      aria-label={NOMES_DOS_SELOS[props.selo]}
      role="img"
      width={props.tamanho}
      height={props.tamanho}
      color={props.cor ?? 'currentColor'}
      fill={cheio ? (props.cor ?? 'currentColor') : 'none'}
      strokeWidth={cheio ? 1 : 2}
      style={{ display: 'inline-block', verticalAlign: 'baseline', ...props.style }}
    />
  );
}

/** Um ícone da biblioteca das condições. */
export interface IconeDaBiblioteca {
  id: string;
  nome: string;
  Icone: LucideIcon;
}

/**
 * Biblioteca de ícones das condições de "Sobre nós" (pedidos de 29/09/2026), por assunto. Tem todos os ícones que o
 * app já usava (os das 8 condições da Regra 3, os dos selos e o visto) e mais os de cada assunto. O `id` fica guardado
 * na proposta: não muda.
 */
export const BIBLIOTECA_DE_ICONES: readonly { grupo: string; icones: readonly IconeDaBiblioteca[] }[] = [
  {
    grupo: 'Já usados no app',
    icones: [
      { id: 'visto', nome: 'Visto', Icone: Check },
      { id: 'dinheiro', nome: 'Dinheiro', Icone: CircleDollarSign },
      { id: 'qualidade', nome: 'Qualidade', Icone: BadgeCheck },
      { id: 'garcom', nome: 'Garçom', Icone: HandPlatter },
      { id: 'crianca', nome: 'Criança', Icone: Baby },
      { id: 'atencao', nome: 'Atenção', Icone: TriangleAlert },
      { id: 'pessoas', nome: 'Pessoas', Icone: Users },
      { id: 'relogio', nome: 'Relógio', Icone: Clock },
      { id: 'contrato', nome: 'Contrato', Icone: FilePenLine },
      { id: 'veggie', nome: 'Veggie', Icone: Leaf },
      { id: 'sem-gluten', nome: 'Sem glúten', Icone: WheatOff },
      { id: 'zero-lactose', nome: 'Zero lactose', Icone: MilkOff },
      { id: 'estrela', nome: 'Estrela', Icone: Star },
      { id: 'camera', nome: 'Câmera', Icone: Camera },
    ],
  },
  {
    grupo: 'Evento',
    icones: [
      { id: 'calendario', nome: 'Calendário', Icone: CalendarDays },
      { id: 'local', nome: 'Local', Icone: MapPin },
      { id: 'festa', nome: 'Festa', Icone: PartyPopper },
      { id: 'brilho', nome: 'Brilho', Icone: Sparkles },
      { id: 'musica', nome: 'Música', Icone: Music },
      { id: 'flores', nome: 'Flores', Icone: Flower2 },
      { id: 'presente', nome: 'Presente', Icone: Gift },
      { id: 'coracao', nome: 'Coração', Icone: Heart },
    ],
  },
  {
    grupo: 'Comida e bebida',
    icones: [
      { id: 'talheres', nome: 'Talheres', Icone: UtensilsCrossed },
      { id: 'chef', nome: 'Chef', Icone: ChefHat },
      { id: 'salada', nome: 'Salada', Icone: Salad },
      { id: 'sopa', nome: 'Sopa', Icone: Soup },
      { id: 'sanduiche', nome: 'Sanduíche', Icone: Sandwich },
      { id: 'pizza', nome: 'Pizza', Icone: Pizza },
      { id: 'bolo', nome: 'Bolo', Icone: CakeSlice },
      { id: 'biscoito', nome: 'Biscoito', Icone: Cookie },
      { id: 'cafe', nome: 'Café', Icone: Coffee },
      { id: 'taca', nome: 'Taça', Icone: Wine },
      { id: 'drinque', nome: 'Drinque', Icone: Martini },
      { id: 'cerveja', nome: 'Cerveja', Icone: Beer },
      { id: 'copo', nome: 'Copo', Icone: GlassWater },
      { id: 'gelo', nome: 'Gelo', Icone: Snowflake },
      { id: 'fogo', nome: 'Fogo', Icone: Flame },
      { id: 'proibido', nome: 'Proibido', Icone: Ban },
    ],
  },
  {
    grupo: 'Serviço',
    icones: [
      { id: 'entrega', nome: 'Entrega', Icone: Truck },
      { id: 'carro', nome: 'Carro', Icone: Car },
      { id: 'mobiliario', nome: 'Mobiliário', Icone: Armchair },
      { id: 'garantia', nome: 'Garantia', Icone: ShieldCheck },
      { id: 'acordo', nome: 'Acordo', Icone: Handshake },
      { id: 'telefone', nome: 'Telefone', Icone: Phone },
      { id: 'email', nome: 'E-mail', Icone: Mail },
    ],
  },
  {
    grupo: 'Pagamento',
    icones: [
      { id: 'cartao', nome: 'Cartão', Icone: CreditCard },
      { id: 'notas', nome: 'Dinheiro em notas', Icone: Banknote },
      { id: 'carteira', nome: 'Carteira', Icone: Wallet },
      { id: 'recibo', nome: 'Recibo', Icone: Receipt },
      { id: 'desconto', nome: 'Desconto', Icone: Percent },
    ],
  },
];

const TODOS_OS_ICONES = new Map(BIBLIOTECA_DE_ICONES.flatMap((grupo) => grupo.icones).map((icone) => [icone.id, icone]));

/** O ícone de cada uma das 8 condições da Regra 3, na ordem delas (CONDICOES_PADRAO). */
const ICONES_DAS_CONDICOES: readonly string[] = ['dinheiro', 'qualidade', 'garcom', 'crianca', 'atencao', 'pessoas', 'relogio', 'contrato'];

/** O ícone que a condição tem sem ninguém escolher: o da condição da Regra 3 ou, nas da equipe, o visto. */
export const iconePadrao = (condicao: string): string => ICONES_DAS_CONDICOES[CONDICOES_PADRAO.indexOf(condicao)] ?? 'visto';

/** Texto da proposta que guarda o ícone escolhido de cada condição: uma linha "ícone|condição" por condição. */
export const CHAVE_DOS_ICONES = 'sobreNos.icones';

/** Os ícones escolhidos, por condição. */
export function iconesEscolhidos(texto: string | undefined): Map<string, string> {
  const escolhidos = new Map<string, string>();
  for (const linha of (texto ?? '').split('\n')) {
    const corte = linha.indexOf('|');
    if (corte > 0) escolhidos.set(linha.slice(corte + 1).trim(), linha.slice(0, corte).trim());
  }
  return escolhidos;
}

/** O texto que guarda os ícones escolhidos: só os das condições que existem e que não são o ícone de sempre delas. */
export function iconesEmTexto(escolhidos: ReadonlyMap<string, string>, condicoes: readonly string[]): string {
  return condicoes
    .flatMap((condicao) => {
      const icone = escolhidos.get(condicao);
      return icone !== undefined && icone !== iconePadrao(condicao) ? [`${icone}|${condicao}`] : [];
    })
    .join('\n');
}

/** O ícone da condição: o escolhido (`textos` são os textos da proposta) ou o de sempre dela. */
export function iconeDaCondicao(condicao: string, textos?: Record<string, string>): IconeDaBiblioteca {
  const escolhido = iconesEscolhidos(textos?.[CHAVE_DOS_ICONES]).get(condicao);
  return TODOS_OS_ICONES.get(escolhido ?? '') ?? TODOS_OS_ICONES.get(iconePadrao(condicao)) ?? { id: 'visto', nome: 'Visto', Icone: Check };
}

/** Ícone de uma condição de "Sobre nós", na proposta e no editor. */
export function IconeDaCondicao(props: { condicao: string; tamanho: string; cor?: string; espessura?: number; textos?: Record<string, string> }) {
  const { Icone } = iconeDaCondicao(props.condicao, props.textos);
  return <Icone aria-hidden width={props.tamanho} height={props.tamanho} color={props.cor ?? 'currentColor'} strokeWidth={props.espessura ?? 1.5} />;
}
