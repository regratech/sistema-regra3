// O repositório das Encomendas, chamado do Regra+: o mesmo protocolo da tela das
// Encomendas (POST /api/repositorio com { grupo, metodo, args }), mas autenticado
// pelo token do Regra+ (chamarEncomendas).
import { chamarEncomendas, useEntradaNasEncomendas } from './api';

interface RespostaDoRepositorio<T> {
  resultado?: T;
  vazio?: boolean;
  versao?: number;
}

export async function chamarRepositorio<T>(grupo: string, metodo: string, ...args: unknown[]): Promise<T> {
  // JSON troca `undefined` por `null` dentro de listas: argumentos opcionais vazios do fim não vão
  const enviados = [...args];
  while (enviados.length && enviados[enviados.length - 1] === undefined) enviados.pop();
  const corpo = await chamarEncomendas<RespostaDoRepositorio<T>>('/api/repositorio', {
    method: 'POST',
    body: JSON.stringify({ grupo, metodo, args: enviados }),
  });
  return (corpo.vazio ? undefined : corpo.resultado) as T;
}

/** As chaves de consulta das telas de pedidos. Todas começam por 'encomendas' (o vigia da versão invalida por aí). */
export const chavesDasEncomendas = {
  pedidos: ['encomendas', 'pedidos'] as const,
  pedido: (id: string) => ['encomendas', 'pedido', id] as const,
  configuracao: ['encomendas', 'configuracao'] as const,
  veiculos: ['encomendas', 'veiculos'] as const,
  entregadores: ['encomendas', 'entregadores'] as const,
  avaliacoes: ['encomendas', 'avaliacoes'] as const,
  notificacoes: (id: string) => ['encomendas', 'notificacoes', id] as const,
};

/** O papel da conta na loja: 'adm' mexe, 'leitura' só vê. Indefinido enquanto a entrada não chegou. */
export const usePapelNasEncomendas = (): 'adm' | 'leitura' | undefined => useEntradaNasEncomendas().data?.papel;
