import { formatarNumero } from '../numeros';

/** Avisos do cálculo: informam, nunca bloqueiam (seções 5.7 e 6.2 do design). */
export type Aviso =
  | { tipo: 'convidadosNaoInformados' }
  /** nome vazio = a própria parte; senão, o bloco ou subgrupo da regra "escolher N". */
  | { tipo: 'escolha'; nome: string; esperado: number; escolhidos: number }
  | { tipo: 'alvoGramas'; nome: string; alvo: number; atual: number }
  | { tipo: 'faltantes'; itens: string[] }
  | { tipo: 'semPreco'; itemId: string; nome: string }
  | { tipo: 'quantidadePendente'; itemId: string; nome: string }
  /** Item do Guia sem produto enquanto a ficha digitada não tem peso ou preço. */
  | { tipo: 'fichaIncompleta'; itemId: string; nome: string; faltando: ('peso' | 'preco')[] }
  | { tipo: 'produtoInexistente'; itemId: string; produtoId: string }
  | { tipo: 'ideiaInexistente'; itemId: string; ideiaId: string }
  | { tipo: 'origemInexistente'; secaoId: string }
  | { tipo: 'regraInexistente'; linhaId: string }
  | { tipo: 'precoAbaixoDoCusto' };

const comMaiuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);

function juntar(itens: string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

const CAMPOS_DA_FICHA: Record<'peso' | 'preco', string> = { peso: 'o peso da porção', preco: 'o preço' };

/** Texto do aviso para a tela, em linguagem simples. */
export function textoAviso(aviso: Aviso): string {
  switch (aviso.tipo) {
    case 'convidadosNaoInformados':
      return 'Informe o número de convidados';
    case 'escolha': {
      const onde = aviso.nome ? ` em ${aviso.nome}` : '';
      if (aviso.escolhidos < aviso.esperado) return `Falta escolher ${aviso.esperado - aviso.escolhidos}${onde}`;
      return `${aviso.escolhidos - aviso.esperado} a mais que o previsto${onde} (previsto: ${aviso.esperado})`;
    }
    case 'alvoGramas':
      return `${aviso.nome}: ${formatarNumero(aviso.atual)} g por pessoa (previsto: ${formatarNumero(aviso.alvo)} g)`;
    case 'faltantes':
      return aviso.itens.length === 1
        ? `${comMaiuscula(aviso.itens[0])}: não está cadastrado na base`
        : `${comMaiuscula(juntar(aviso.itens))}: não estão cadastrados na base`;
    case 'semPreco':
      return `${aviso.nome}: sem preço na base`;
    case 'quantidadePendente':
      return `${aviso.nome}: informe a quantidade`;
    case 'fichaIncompleta':
      return `${aviso.nome}: informe ${juntar(aviso.faltando.map((campo) => CAMPOS_DA_FICHA[campo]))}`;
    case 'produtoInexistente':
      return `O produto ${aviso.produtoId} não está mais na base`;
    case 'ideiaInexistente':
      return `A ideia ${aviso.ideiaId} não está mais no Guia`;
    case 'origemInexistente':
      return 'Esta parte não existe mais na base';
    case 'regraInexistente':
      return 'A regra automática desta linha da equipe não foi encontrada';
    case 'precoAbaixoDoCusto':
      return 'O preço está abaixo do custo';
  }
}
