/**
 * Modo Claro e Modo Escuro (pedido da dona de 16/10/2026): "quando troca o conjunto de cores no modo escuro, não pode
 * ficar estranho e tem que manter o contraste". Confere, nos DOIS temas, todo conjunto pronto e conjuntos próprios de
 * cores extremas (quase branca, quase preta, saturadas), contra as cores fixas da vitrine (`CORES_FIXAS`; na origem, lidas
 * do `index.css` de lá, onde ficou também o teste das cores que só existem nele):
 * texto sobre os fundos ≥ 4,5:1, texto do botão principal ≥ 4,5:1, links e destaque como texto ≥ 4,5:1 e o destaque como
 * elemento de tela (anel de foco, borda ativa) ≥ 3:1.
 */
import { describe, expect, it, vi } from 'vitest';
import { CONJUNTOS_DE_CORES, CONTRASTE_MINIMO, contraste, CORES_FIXAS, cssDoConjunto, derivarCores, type ConjuntoDeCores, type Hsl } from '@/encomendas/dominio/identidade-visual';

// O logo e a capa usam o endereço da loja da entrada (dados/midias.ts), que importa o cliente do Supabase.
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

/** WCAG 1.4.11: contorno de controles e indicadores (foco, borda do escolhido). */
const MINIMO_DE_ELEMENTO = 3;

/** Os pares de um conjunto num tema: [uso, texto, fundo, mínimo]. */
function pares(conjunto: ConjuntoDeCores, tema: 'claro' | 'escuro'): [string, Hsl, Hsl, number][] {
  const c = conjunto[tema];
  const f = CORES_FIXAS[tema];
  const fundos = [
    ['Página', f.fundo],
    ['Folha', f.folha],
    ['Fundo Suave', f.suave],
  ] as const;
  return [
    ['Texto do botão principal', c.sobreDestaque, c.destaque, CONTRASTE_MINIMO],
    ['Texto do botão principal com o mouse em cima', c.sobreDestaque, c.destaqueForte, CONTRASTE_MINIMO],
    ['Texto do botão vermelho', c.sobreDestaque, f.erro, CONTRASTE_MINIMO],
    ['Texto do selo', c.destaqueForte, c.destaqueSuave, CONTRASTE_MINIMO],
    // a cor de destaque como texto aparece sobre a página e as folhas (sobre o fundo suave, o texto é o destaque forte)
    ['Destaque como Texto sobre a Página', c.destaque, f.fundo, CONTRASTE_MINIMO],
    ['Destaque como Texto sobre a Folha', c.destaque, f.folha, CONTRASTE_MINIMO],
    ['Texto Comum sobre o Selo', f.tinta, c.destaqueSuave, CONTRASTE_MINIMO],
    ...fundos.flatMap(([onde, fundo]): [string, Hsl, Hsl, number][] => [
      [`Link sobre ${onde}`, c.destaqueForte, fundo, CONTRASTE_MINIMO],
      [`Anel de Foco e Borda Ativa sobre ${onde}`, c.destaque, fundo, MINIMO_DE_ELEMENTO],
    ]),
  ];
}

const CORES_PROPRIAS = [
  ['Quase Branca', '#fdfdfd'],
  ['Amarelo Puro', '#ffff00'],
  ['Creme Claro', '#f5e6c8'],
  ['Quase Preta', '#050505'],
  ['Azul Marinho', '#000080'],
  ['Vermelho Puro', '#ff0000'],
  ['Verde Puro', '#00ff00'],
  ['Roxo Saturado', '#7f00ff'],
  ['Rosa', '#b03060'],
] as const;

const conjuntos: [string, ConjuntoDeCores][] = [
  ...CONJUNTOS_DE_CORES.map((c): [string, ConjuntoDeCores] => [`Pronto: ${c.nome}`, c]),
  ...CORES_PROPRIAS.map(([nome, cor]): [string, ConjuntoDeCores] => [`Próprio: ${nome} (${cor})`, { id: cor, nome, ...derivarCores(cor) }]),
];

describe('contraste nos dois temas (WCAG AA)', () => {
  it.each(conjuntos)('%s: passa no Modo Claro e no Modo Escuro', (_nome, conjunto) => {
    for (const tema of ['claro', 'escuro'] as const) {
      for (const [uso, texto, fundo, minimo] of pares(conjunto, tema)) {
        expect(contraste(texto, fundo), `${tema}: ${uso} (${texto} sobre ${fundo})`).toBeGreaterThanOrEqual(minimo);
      }
    }
  });

  it('no Modo Escuro, o conjunto próprio continua com a mesma cor (o matiz não muda), só mais clara', () => {
    for (const [, cor] of CORES_PROPRIAS) {
      const { claro, escuro } = derivarCores(cor);
      expect(escuro.destaque.split(' ')[0], cor).toBe(claro.destaque.split(' ')[0]);
    }
  });

  it('o CSS de cada conjunto troca para as cores do escuro só com a classe do Modo Escuro (nunca pelo tema do aparelho)', () => {
    for (const [, conjunto] of conjuntos) {
      const gerado = cssDoConjunto(conjunto);
      expect(gerado).not.toContain('prefers-color-scheme');
      expect(gerado).toContain(`:root:root.dark{--destaque:${conjunto.escuro.destaque};`);
    }
  });
});
