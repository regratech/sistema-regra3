# Cardápios (cópia do gerador de cardápios)

Origem: `C:\Users\regra\Downloads\gerador-cardapios`, commit `50dcc97`. Regra: **só muda import e caminho de arquivo**.

- `nucleo/` vem de `src/core/` (código e `*.test.ts`).
- `catalogo/` vem de `dados/catalogo/*.json`.
- `testes/` vem de `testes/` (só os de núcleo; sem os de tela). `dourado-linha-a-linha.test.ts` não veio: fica só no
  gerador, que é de onde o catálogo é atualizado. Em `apoio.ts`, `indiceReal` usa o catálogo gravado em vez de
  reimportar as planilhas (marcado com `MUDANÇA NO REGRA+`). `nucleo-puro.test.ts` roda em ambiente node.
- `modelos/comum/paletas.ts` vem de `src/templates/comum/paletas.ts`.

O núcleo é compilado por `tsconfig.cardapios.json` (strict, ES2022), como no gerador.
- `servidor/` vem de `server/` (Task 2): `app.ts` sem o `app.use('*', …)` "só este computador" e os testes dele.
  `server/repositorios.ts` foi separado em `repositorios.ts` (tipos, `ArquivoInvalido`, conferências de nome e de
  imagem: roda no navegador) e `repositorios-arquivo.ts` (com node:fs, mais `server/arquivos.ts`: **só testes**).
- `dados/api.ts` vem de `src/lib/api.ts`: fala com o app ligado (`ligarServidor`) em vez de `fetch`, e as urls das
  imagens vêm de `ligarUrls`/`prepararImagens`. As mudanças estão marcadas com `MUDANÇA NO REGRA+`.
