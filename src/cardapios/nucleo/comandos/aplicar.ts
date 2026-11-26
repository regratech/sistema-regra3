import { cardapioSchema, type Cardapio } from '../modelo';
import { validar } from '../validacao';
import * as custos from './custos';
import * as estrutura from './estrutura';
import * as itens from './itens';
import * as proposta from './proposta';
import * as servicos from './servicos';
import { ErroComando, type Comando, type ContextoComando, type ResultadoComando } from './tipos';

function executar(cardapio: Cardapio, comando: Comando, contexto: ContextoComando, avisos: string[]): void {
  switch (comando.tipo) {
    case 'renomearCardapio':
      return estrutura.renomearCardapio(cardapio, comando.nome);
    case 'definirConvidados':
      return estrutura.definirConvidados(cardapio, comando.convidados);
    case 'irParaEtapa':
      return estrutura.irParaEtapa(cardapio, comando.etapa);
    case 'escolherServico':
      return estrutura.escolherServico(cardapio, comando.servicoId, contexto, avisos);
    case 'escolherTipo':
      return estrutura.escolherTipo(cardapio, comando.tipoId, contexto, avisos);
    case 'escolherFormatoProprio':
      return estrutura.escolherFormatoProprio(cardapio, comando.formato, contexto, avisos);
    case 'usarServico':
      return servicos.usarServico(cardapio, comando, avisos);
    case 'escolherFormatoDoServico':
      return servicos.escolherFormatoDoServico(cardapio, comando.servicoId, comando.formato, contexto, avisos);
    case 'escolherTipoDoServico':
      return servicos.escolherTipoDoServico(cardapio, comando.servicoId, comando.tipoId, contexto, avisos);
    case 'definirSecoesLivres':
      return estrutura.definirSecoesLivres(cardapio, comando.blocosIds, contexto, avisos);
    case 'adicionarSecao':
      return estrutura.adicionarSecao(cardapio, comando.blocoId, contexto);
    case 'adicionarCategoria':
      return estrutura.adicionarCategoria(cardapio, comando, contexto);
    case 'definirQuantidadeDaParte':
      return estrutura.definirQuantidadeDaParte(cardapio, comando.secaoId, comando.quantidade);
    case 'definirPaginaPropria':
      return proposta.definirPaginaPropria(cardapio, comando.momentoId, comando.propria, contexto);
    case 'definirPaginaDaParte':
      return proposta.definirPaginaDaParte(cardapio, comando.secaoId, comando.novaPagina, contexto, avisos);
    case 'removerSecao':
      return estrutura.removerSecao(cardapio, comando.secaoId);
    case 'moverSecao':
      return estrutura.moverSecao(cardapio, comando.secaoId, comando.direcao, contexto);
    case 'renomearSecao':
      return estrutura.renomearSecao(cardapio, comando.secaoId, comando.titulo);
    case 'marcarAdicional':
      return estrutura.marcarAdicional(cardapio, comando.secaoId, comando.adicional);
    case 'adicionarItem':
      return estrutura.adicionarItem(cardapio, comando.secaoId, comando.produtoId, contexto);
    case 'adicionarIdeia':
      return estrutura.adicionarIdeia(cardapio, comando, contexto);
    case 'adicionarItemProprio':
      return estrutura.adicionarItemProprio(cardapio, comando.secaoId, comando.item, contexto);
    case 'removerItem':
      return estrutura.removerItem(cardapio, comando.itemId);
    case 'substituirItem':
      return estrutura.substituirItem(cardapio, comando.itemId, comando.produtoId, contexto);
    case 'moverItem':
      return estrutura.moverItem(cardapio, comando.itemId, comando.direcao);
    case 'definirReferencia':
      return estrutura.definirReferencia(cardapio, comando.itemId, comando.produtoId, contexto);
    case 'definirSubgrupo':
      return estrutura.definirSubgrupo(cardapio, comando.itemId, comando.subgrupoId, contexto);
    case 'ajustarItem':
      return itens.ajustarItem(cardapio, comando, contexto);
    case 'ajustarTotalItem':
      return itens.ajustarTotalItem(cardapio, comando.itemId, comando.total, contexto);
    case 'restaurarItem':
      return itens.restaurarItem(cardapio, comando.itemId, comando.campo);
    case 'adicionarLinhaEquipe':
      return custos.adicionarLinhaEquipe(cardapio, contexto);
    case 'ajustarLinhaEquipe':
      return custos.ajustarLinhaEquipe(cardapio, comando, contexto);
    case 'removerLinhaEquipe':
      return custos.removerLinhaEquipe(cardapio, comando.linhaId);
    case 'adicionarOutroCusto':
      return custos.adicionarOutroCusto(cardapio, contexto);
    case 'ajustarOutroCusto':
      return custos.ajustarOutroCusto(cardapio, comando);
    case 'removerOutroCusto':
      return custos.removerOutroCusto(cardapio, comando.linhaId);
    case 'definirPercentual':
      return custos.definirPercentual(cardapio, comando.campo, comando.valor);
    case 'definirPrecoFinal':
      return custos.definirPrecoFinal(cardapio, comando, contexto, avisos);
    case 'definirEvento':
      return proposta.definirEvento(cardapio, comando.campo, comando.valor);
    case 'escolherTemplate':
      return proposta.escolherTemplate(cardapio, comando.templateId, comando.buffet);
    case 'ligarPagina':
      return proposta.ligarPagina(cardapio, comando.pagina, comando.ligada);
    case 'definirMomento':
      return proposta.definirMomento(cardapio, comando.momentoId, comando.campo, comando.valor, contexto);
    case 'definirFotoMomento':
      return proposta.definirFotoMomento(cardapio, comando.momentoId, comando.posicao, comando.arquivo, contexto);
    case 'definirLegendaFoto':
      return proposta.definirLegendaFoto(cardapio, comando.momentoId, comando.posicao, comando.legenda, contexto);
    case 'moverSecaoParaMomento':
      return proposta.moverSecaoParaMomento(cardapio, comando.secaoId, comando.momentoId, contexto);
    case 'definirTextoProposta':
      return proposta.definirTextoProposta(cardapio, comando.chave, comando.valor);
    case 'definirFotoProposta':
      return proposta.definirFotoProposta(cardapio, comando.espaco, comando.arquivo);
    case 'definirCorProposta':
      return proposta.definirCorProposta(cardapio, comando.papel, comando.cor);
    case 'trocarCoresProposta':
      return proposta.trocarCoresProposta(cardapio, comando.cores);
    case 'definirSelos':
      return proposta.definirSelos(cardapio, comando.itemId, comando.selos);
    case 'definirAdicionalProposta':
      return proposta.definirAdicionalProposta(cardapio, comando.secaoId, comando);
    case 'escolherAdicional':
      return proposta.escolherAdicional(cardapio, comando.adicional, comando.usar);
    case 'concluir':
      return proposta.concluir(cardapio);
    default: {
      const desconhecido: never = comando;
      throw new ErroComando(`Comando desconhecido: ${(desconhecido as { tipo: string }).tipo}`);
    }
  }
}

/**
 * Aplica um comando (seção 7): devolve um cardápio novo (o recebido não muda), validado pelo esquema,
 * com os avisos para a tela; ou a mensagem de erro, sem alterar nada.
 */
export function aplicarComando(cardapio: Cardapio, comando: Comando, contexto: ContextoComando): ResultadoComando {
  const novo = structuredClone(cardapio);
  const avisos: string[] = [];
  try {
    executar(novo, comando, contexto, avisos);
  } catch (erro) {
    if (erro instanceof ErroComando) return { ok: false, erro: erro.message };
    throw erro;
  }
  novo.atualizadoEm = contexto.agora;
  const validado = validar(cardapioSchema, novo);
  if (!validado.ok) return { ok: false, erro: `Valor inválido: ${validado.erro}` };
  return { ok: true, cardapio: validado.dados, avisos };
}
