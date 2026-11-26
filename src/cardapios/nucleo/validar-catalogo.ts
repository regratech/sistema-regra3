import { verificarReferencias } from './catalogo';
import { catalogoSchema, type Catalogo, type Origem } from './modelo';

/** Partes do catálogo: um arquivo JSON por parte, em dados/catalogo/. */
export const PARTES_DO_CATALOGO = ['servicos', 'tipos', 'ligacoes', 'blocos', 'produtos', 'regras', 'ideias', 'ligacoesGuia'] as const;

/** Arquivo e linha (ou página) do item mais interno do caminho que tem `origem`. */
function ondeEsta(dados: Record<string, unknown>, caminho: PropertyKey[]): string {
  let atual: unknown = dados;
  let origem: Origem | undefined;
  for (const chave of caminho) {
    if (atual === null || typeof atual !== 'object') break;
    atual = (atual as Record<PropertyKey, unknown>)[chave];
    const candidata = (atual as { origem?: Origem } | null | undefined)?.origem;
    if (candidata && typeof candidata === 'object') origem = candidata;
  }
  if (!origem) return '';
  const linha = origem.linha ? `, linha ${origem.linha}` : '';
  const pagina = origem.pagina ? `, página ${origem.pagina}` : '';
  return ` (${origem.arquivo}${linha}${pagina})`;
}

/**
 * Valida o catálogo com os esquemas e as referências (usado pelo importador e pela API).
 * A mensagem de erro indica arquivo e linha de origem.
 */
export function validarCatalogo(dados: Record<string, unknown>): Catalogo {
  const validado = catalogoSchema.safeParse(dados);
  if (!validado.success) {
    const detalhes = validado.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}${ondeEsta(dados, issue.path)}`);
    throw new Error(`Catálogo inválido:\n- ${detalhes.join('\n- ')}`);
  }
  const problemas = verificarReferencias(validado.data);
  if (problemas.length > 0) throw new Error(`Catálogo inconsistente:\n- ${problemas.join('\n- ')}`);
  return validado.data;
}
