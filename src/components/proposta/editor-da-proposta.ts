// O que os campos do editor da proposta repartem (16/10/2026): o contexto do
// editor, o id de cada campo (o clique na prévia acha o campo por ele), a
// leitura do código de cor e o aviso dos adicionais que o modelo não mostra.
// Mora fora dos componentes para a recarga rápida do Vite funcionar neles.
import { createContext } from 'react';
import type { DadosProposta, ModeloDeProposta } from '@/proposta/nucleo';

/** O que todo campo do editor precisa saber: o buffet (pasta das fotos), os endereços das fotos e se pode mexer. */
export interface ContextoDoEditor {
  empresaId: string | null;
  urlDaFoto: (arquivo: string) => string;
  podeEditar: boolean;
}

export const EditorDaProposta = createContext<ContextoDoEditor>({ empresaId: null, urlDaFoto: (a) => a, podeEditar: false });

/** Id, no editor, do campo que mostra um texto ou foto das páginas (o `data-campo` das páginas). */
export const idDoCampo = (campo: string): string => `campo-${campo}`;

/** Código HEX digitado, com ou sem "#", de 6 ou de 3 dígitos; null quando não é um código. */
export function lerHex(texto: string): string | null {
  const digitos = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(texto.trim())?.[1].toLowerCase();
  if (digitos === undefined) return null;
  return `#${digitos.length === 3 ? [...digitos].map((d) => d + d).join('') : digitos}`;
}

/** Adicionais que o modelo não mostra (só um aviso, sem página extra); null quando todos aparecem. */
export function avisoDosAdicionais(modelo: ModeloDeProposta, dados: DadosProposta): string | null {
  const cabem = modelo.manifesto.adicionaisQueCabem;
  const adicionais = dados.adicionais?.itens ?? [];
  if (cabem === null || adicionais.length <= cabem) return null;
  const fora = adicionais.slice(cabem).map((a) => a.titulo);
  const nomes = fora.join(', ');
  const um = fora.length === 1;
  return cabem === 0
    ? `O ${modelo.manifesto.nome} não tem página de adicionais: ${nomes} ${um ? 'não aparece' : 'não aparecem'} na proposta.`
    : `O ${modelo.manifesto.nome} mostra ${cabem === 1 ? '1 adicional' : `${cabem} adicionais`}: ${nomes} ${um ? 'fica' : 'ficam'} de fora.`;
}
