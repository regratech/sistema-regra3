# Cardápios (cópia do gerador de cardápios)

Origem: `C:\Users\regra\Downloads\gerador-cardapios`, commit `50dcc97`. Regra: **só muda import e caminho de arquivo**.

- `nucleo/` vem de `src/core/` (código e `*.test.ts`).
- `catalogo/` vem de `dados/catalogo/*.json`.
- `testes/` vem de `testes/` (só os de núcleo; sem os de tela). `dourado-linha-a-linha.test.ts` não veio: fica só no
  gerador, que é de onde o catálogo é atualizado. Em `apoio.ts`, `indiceReal` usa o catálogo gravado em vez de
  reimportar as planilhas (marcado com `MUDANÇA NO REGRA+`). `nucleo-puro.test.ts` roda em ambiente node.
- `modelos/comum/paletas.ts` vem de `src/templates/comum/paletas.ts`.

O núcleo é compilado por `tsconfig.cardapios.json` (strict, ES2022), como no gerador.
