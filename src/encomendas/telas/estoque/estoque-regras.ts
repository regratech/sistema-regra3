import { ArrowDownToLine, Scale, Trash2, type LucideIcon } from 'lucide-react';
import { numeroBR } from '@/encomendas/dominio/dinheiro';
import type { TipoDeMovimentacao } from '@/encomendas/dominio/estoque';
import type { Unidade } from '@/encomendas/dominio/insumos';
import { mensagemDaRegra } from '../producao/regras-da-producao';

// As regras e os textos comuns das telas do estoque (Insumos, Preparos e o histórico) que não são componentes: os de
// adm/estoque-comum.tsx da origem. As janelas (`Janela`, `RodapeDaJanela`, `ListaDeErros`, `AvisoDeSucesso`) e o
// `textoDoNumero` já estão em ../producao/ (janela.tsx e janela-texto.ts).

export { semAcento } from '../embalagens/embalagens-regras';

/** "2,5 kg" (até três casas). */
export const quantidadeComUnidade = (quantidade: number, unidade: string) => `${numeroBR(quantidade, 3)} ${unidade}`;
/** "+2,5 kg" ou "−1 kg": o sinal diz se entrou ou saiu. */
export const quantidadeComSinal = (quantidade: number, unidade: string) => `${quantidade < 0 ? '−' : quantidade > 0 ? '+' : ''}${numeroBR(Math.abs(quantidade), 3)} ${unidade}`;

/** A mensagem de uma regra recusada (do servidor), escrita como as telas do estoque; senão, `padrao`. */
export const mensagemDoErro = (erro: unknown, padrao: string) => mensagemDaRegra(erro, padrao);

export const ROTULO_DO_TIPO: Record<TipoDeMovimentacao, string> = {
  compra: 'Entrada (compra)',
  producao: 'Produção',
  consumo: 'Consumo',
  perda: 'Perda',
  ajuste: 'Ajuste',
};
/** O nome do botão de cada lançamento. */
export const ROTULO_DA_ACAO: Record<TipoDeMovimentacao, string> = { compra: 'Entrada', producao: 'Produção', consumo: 'Consumo', perda: 'Perda', ajuste: 'Ajuste' };

/** De onde a movimentação veio, em palavras ("manual", "compra:<item>", "receita:<id>"); outra origem aparece como está. */
export function rotuloDaOrigem(origem: string): string {
  if (origem === 'manual') return 'Manual';
  if (origem.startsWith('compra:')) return 'Lista de compras';
  if (origem.startsWith('receita:')) return 'Receita';
  if (origem.startsWith('tarefa:')) return 'Tarefa de produção';
  if (origem.startsWith('producao-do-preparo:')) return 'Produção do preparo';
  if (origem === 'importacao') return 'Importação de planilha';
  if (origem === 'inventario') return 'Inventário';
  return origem;
}

export const dataEHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** O que tem saldo: um insumo ou um preparo pronto. */
export interface ItemDoEstoque {
  id: string;
  nome: string;
  unidade: Unidade;
  saldo: number;
}

/** Os lançamentos que a dona faz à mão no estoque (o consumo e a produção ficam para a cozinha). */
export const LANCAMENTOS_MANUAIS = ['compra', 'perda', 'ajuste'] as const;
export type LancamentoManual = (typeof LANCAMENTOS_MANUAIS)[number];

/**
 * A cara de cada lançamento: o ícone, o que ele faz com o saldo e o tom (Entrada no verde do "ok", Perda no vermelho
 * do erro, Ajuste no laranja da marca). Os tons são os tokens do Regra+, no claro e no escuro.
 */
export const ESTILO_DO_LANCAMENTO: Record<LancamentoManual, { Icone: LucideIcon; efeito: string; descricao: string; tom: string; botao: string }> = {
  compra: {
    Icone: ArrowDownToLine,
    efeito: 'Soma ao saldo',
    descricao: 'Recebimento ou compra: a quantidade que chegou soma ao saldo.',
    tom: 'border-success/30 bg-success/10 text-success',
    botao: 'hover:border-success/50 hover:bg-success/5 aria-[expanded=true]:border-success/60 aria-[expanded=true]:bg-success/10',
  },
  perda: {
    Icone: Trash2,
    efeito: 'Tira do saldo',
    descricao: 'Descarte, vencimento, deterioração ou outro motivo: a quantidade perdida sai do saldo, nunca mais que o saldo.',
    tom: 'border-destructive/30 bg-destructive/10 text-destructive',
    botao: 'hover:border-destructive/45 hover:bg-destructive/5 aria-[expanded=true]:border-destructive/55 aria-[expanded=true]:bg-destructive/10',
  },
  ajuste: {
    Icone: Scale,
    efeito: 'Corrige pela contagem',
    descricao: 'Digite a quantidade final contada no estoque: o saldo passa a ser esse número, e a diferença fica no histórico.',
    tom: 'border-transparent bg-accent text-accent-foreground',
    botao: 'hover:border-primary/50 hover:bg-primary/5 aria-[expanded=true]:border-primary/60 aria-[expanded=true]:bg-primary/10',
  },
};
