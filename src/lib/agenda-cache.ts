import type { QueryClient } from '@tanstack/react-query';

/**
 * O que gravar um compromisso ou uma degustação mexe: a agenda e as vagas
 * (tudo dentro de ['crm', 'compromissos']), os negócios que andam no funil
 * (confirmar, faltar ou cancelar a degustação) e a operação da degustação,
 * que nasce ao criar ou confirmar, muda de data ao remarcar e sai ao cancelar.
 */
export function invalidarDaAgenda(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['crm', 'compromissos'] });
  qc.invalidateQueries({ queryKey: ['crm', 'leads'] });
  qc.invalidateQueries({ queryKey: ['operacoes'] });
  qc.invalidateQueries({ queryKey: ['operacao'] });
  qc.invalidateQueries({ queryKey: ['operacao-acoes'] });
  qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
}
