import { calcularCardapio } from '../calculo/cardapio';
import { margemParaPreco } from '../calculo/resumo';
import type { Cardapio, LinhaEquipe, OutroCusto } from '../modelo';
import { ErroComando, type CampoPercentual, type Comando, type ContextoComando } from './tipos';

function acharLinhaEquipe(cardapio: Cardapio, linhaId: string): LinhaEquipe {
  const linha = cardapio.equipe.find((l) => l.id === linhaId);
  if (!linha) throw new ErroComando('Linha da equipe não encontrada');
  return linha;
}

function acharOutroCusto(cardapio: Cardapio, linhaId: string): OutroCusto {
  const linha = cardapio.outrosCustos.find((l) => l.id === linhaId);
  if (!linha) throw new ErroComando('Custo não encontrado');
  return linha;
}

function naoNegativo(valor: number, mensagem: string): number {
  if (!Number.isFinite(valor) || valor < 0) throw new ErroComando(mensagem);
  return valor;
}

export function adicionarLinhaEquipe(cardapio: Cardapio, { novoId }: ContextoComando): void {
  cardapio.equipe.push({ id: novoId(), nome: '', quantidade: 1, diarias: 1, valorDiaria: 0 });
}

export function ajustarLinhaEquipe(
  cardapio: Cardapio,
  comando: Extract<Comando, { tipo: 'ajustarLinhaEquipe' }>,
  { indice }: ContextoComando,
): void {
  const linha = acharLinhaEquipe(cardapio, comando.linhaId);
  switch (comando.campo) {
    case 'nome':
      linha.nome = comando.valor;
      return;
    case 'quantidade': {
      if (comando.valor === null) {
        const regra = indice.catalogo.regras.equipe.find((r) => r.id === linha.regraId);
        if (regra?.quantidade.tipo !== 'porConvidados') throw new ErroComando('Esta função não tem quantidade automática');
        linha.quantidade = null;
        return;
      }
      if (!Number.isInteger(comando.valor) || comando.valor < 0) {
        throw new ErroComando('A quantidade da equipe precisa ser um número inteiro, a partir de 0');
      }
      linha.quantidade = comando.valor;
      return;
    }
    case 'diarias':
      linha.diarias = naoNegativo(comando.valor, 'As diárias não podem ficar abaixo de zero');
      return;
    case 'valorDiaria':
      linha.valorDiaria = naoNegativo(comando.valor, 'O valor não pode ficar abaixo de zero');
  }
}

export function removerLinhaEquipe(cardapio: Cardapio, linhaId: string): void {
  const linha = acharLinhaEquipe(cardapio, linhaId);
  cardapio.equipe = cardapio.equipe.filter((l) => l !== linha);
}

export function adicionarOutroCusto(cardapio: Cardapio, { novoId }: ContextoComando): void {
  cardapio.outrosCustos.push({ id: novoId(), nome: '', valor: 0, porConvidado: false, grupoResumo: 'outros' });
}

export function ajustarOutroCusto(cardapio: Cardapio, comando: Extract<Comando, { tipo: 'ajustarOutroCusto' }>): void {
  const linha = acharOutroCusto(cardapio, comando.linhaId);
  switch (comando.campo) {
    case 'nome':
      linha.nome = comando.valor;
      return;
    case 'valor':
      linha.valor = naoNegativo(comando.valor, 'O valor não pode ficar abaixo de zero');
      return;
    case 'porConvidado':
      linha.porConvidado = comando.valor;
  }
}

export function removerOutroCusto(cardapio: Cardapio, linhaId: string): void {
  const linha = acharOutroCusto(cardapio, linhaId);
  cardapio.outrosCustos = cardapio.outrosCustos.filter((l) => l !== linha);
}

const NOMES_PERCENTUAIS: Record<Exclude<CampoPercentual, 'margemPct'>, string> = {
  comissaoPct: 'A comissão',
  impostoPct: 'O imposto',
};

/** Limites da seção 11: comissão e imposto em [0, 100); margem < 100 (pode ser negativa). */
export function definirPercentual(cardapio: Cardapio, campo: CampoPercentual, valor: number): void {
  if (!Number.isFinite(valor)) throw new ErroComando('Percentual inválido');
  if (campo === 'margemPct') {
    if (valor >= 100) throw new ErroComando('A margem precisa ficar abaixo de 100%');
  } else if (valor < 0 || valor >= 100) {
    throw new ErroComando(`${NOMES_PERCENTUAIS[campo]} precisa ficar entre 0% e 100% (sem chegar a 100%)`);
  }
  cardapio.percentuais[campo] = valor;
}

/** Preço final digitado → margem = 1 − custo total ÷ (preço × (1 − comissão)) (seção 6.4). */
export function definirPrecoFinal(
  cardapio: Cardapio,
  comando: Extract<Comando, { tipo: 'definirPrecoFinal' }>,
  { indice }: ContextoComando,
  avisos: string[],
): void {
  const resultado = calcularCardapio(cardapio, indice);
  let preco: number;
  if ('total' in comando) {
    preco = comando.total;
  } else {
    if (resultado.convidados <= 0) throw new ErroComando('Informe o número de convidados antes do preço por convidado');
    preco = comando.porConvidado * resultado.convidados;
  }
  if (!Number.isFinite(preco) || preco <= 0) throw new ErroComando('Use um preço maior que zero');
  const margem = margemParaPreco(resultado.resumo.subtotal, preco, cardapio.percentuais.comissaoPct);
  if (margem === null) throw new ErroComando('Monte o cardápio antes de definir o preço');
  if (!(margem < 100)) throw new ErroComando('Preço alto demais para calcular a margem');
  // Abaixo do custo, a margem fica negativa; o aviso aparece no Resumo (vem do cálculo), não na mensagem da tela.
  cardapio.percentuais.margemPct = margem;
}
