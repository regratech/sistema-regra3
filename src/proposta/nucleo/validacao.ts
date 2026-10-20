/*
 * Trazido do gerador de cardápios em 16/10/2026 (src/core/validacao.ts), sem mudanças: os testes dos adicionais
 * conferem as mensagens em português.
 */
import { z } from 'zod';

const NOMES_DOS_TIPOS: Record<string, string> = {
  string: 'texto',
  number: 'número',
  integer: 'número inteiro',
  boolean: 'sim ou não',
  object: 'objeto',
  array: 'lista',
  date: 'data',
  null: 'vazio',
};

/** Mensagens de validação em português, para a API e para os comandos (seção 11). */
export const mensagensEmPortugues: z.ZodErrorMap = (issue, contexto) => {
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      if (issue.received === 'undefined') return { message: 'campo obrigatório' };
      return { message: `esperava ${NOMES_DOS_TIPOS[issue.expected] ?? issue.expected}` };
    case z.ZodIssueCode.too_small:
      if (issue.type === 'string') {
        return { message: Number(issue.minimum) === 1 ? 'não pode ficar vazio' : `precisa ter pelo menos ${issue.minimum} caracteres` };
      }
      if (issue.type === 'array') return { message: `precisa ter pelo menos ${issue.minimum} item(ns)` };
      return { message: `precisa ser ${issue.inclusive ? 'maior ou igual a' : 'maior que'} ${issue.minimum}` };
    case z.ZodIssueCode.too_big:
      if (issue.type === 'string') return { message: `pode ter no máximo ${issue.maximum} caracteres` };
      if (issue.type === 'array') return { message: `pode ter no máximo ${issue.maximum} item(ns)` };
      return { message: `precisa ser ${issue.inclusive ? 'menor ou igual a' : 'menor que'} ${issue.maximum}` };
    case z.ZodIssueCode.invalid_enum_value:
      return { message: `valor inválido (use ${issue.options.join(', ')})` };
    case z.ZodIssueCode.invalid_literal:
      return { message: `valor inválido (esperava ${JSON.stringify(issue.expected)})` };
    case z.ZodIssueCode.invalid_union_discriminator:
      return { message: `tipo inválido (use ${issue.options.map(String).join(', ')})` };
    case z.ZodIssueCode.unrecognized_keys:
      return { message: `campo desconhecido: ${issue.keys.join(', ')}` };
    case z.ZodIssueCode.not_finite:
      return { message: 'número inválido' };
    default:
      return { message: contexto.defaultError };
  }
};

/** Resume os problemas ("campo: mensagem"), no máximo `maximo` deles. */
export function resumirProblemas(erro: z.ZodError, maximo = 3): string {
  const partes = erro.issues.slice(0, maximo).map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message));
  const resto = erro.issues.length - maximo;
  return resto > 0 ? `${partes.join('; ')} (e mais ${resto})` : partes.join('; ');
}

export type Validacao<T> = { ok: true; dados: T } | { ok: false; erro: string };

/** Valida com mensagens em português. */
export function validar<T extends z.ZodTypeAny>(esquema: T, dados: unknown): Validacao<z.output<T>> {
  const resultado = esquema.safeParse(dados, { errorMap: mensagensEmPortugues });
  return resultado.success ? { ok: true, dados: resultado.data } : { ok: false, erro: resumirProblemas(resultado.error) };
}
