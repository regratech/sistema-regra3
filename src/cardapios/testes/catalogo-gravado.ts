/** Catálogo gravado em dados/catalogo (o mesmo que o app usa) e cardápios de exemplo montados com comandos. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { indexarCatalogo, type IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import type { Cardapio, Catalogo } from '@/cardapios/nucleo/modelo';
import { PARTES_DO_CATALOGO, validarCatalogo } from '@/cardapios/nucleo/validar-catalogo';
import { AGORA, aplicarTodos, contextoDeTeste } from './comandos-apoio';

const PASTA_DO_CATALOGO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../catalogo');
let catalogo: Catalogo | undefined;
let indice: IndiceCatalogo | undefined;

/** Catálogo gerado por `npm run importar`, validado como a API faz. */
export function catalogoGravado(): Catalogo {
  catalogo ??= validarCatalogo(
    Object.fromEntries(
      PARTES_DO_CATALOGO.map((parte) => [parte, JSON.parse(readFileSync(path.join(PASTA_DO_CATALOGO, `${parte}.json`), 'utf8'))]),
    ),
  );
  return catalogo;
}

export function indiceGravado(): IndiceCatalogo {
  indice ??= indexarCatalogo(catalogoGravado());
  return indice;
}

/** Almoço/Jantar Tipo 2 (partes "id-1" Entradas … "id-6" Toppings). */
export const ALMOCO_TIPO_2: readonly Comando[] = [
  { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
  { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
];

/** Cardápio (100 convidados, se nada for dito) com os comandos aplicados; partes e itens ganham ids "id-1", "id-2"… */
export function cardapioDeTeste(
  comandos: readonly Comando[],
  dados: { id?: string; nome?: string; convidados?: number | null } = {},
): Cardapio {
  const base = criarCardapio(
    {
      id: dados.id ?? 'cardapio-teste',
      nome: dados.nome ?? 'Almoço da empresa',
      agora: AGORA,
      convidados: dados.convidados === undefined ? 100 : dados.convidados,
    },
    indiceGravado().catalogo.regras,
  );
  return aplicarTodos(base, comandos, contextoDeTeste(indiceGravado()));
}
