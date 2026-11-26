# Cardápios — parte 1: pendências e decisões

Tiradas do registro da execução (26/11/2026) antes de apagá-lo. Entram nos planos das partes 2 a 4.

## Decisões tomadas durante a execução

- T2 separa `server/repositorios.ts` em dois: `src/cardapios/servidor/repositorios.ts` (só tipos e funções puras usadas pelo app, como extensaoDaImagem e regex de chave — cópia literal desses trechos) e `repositorios-arquivo.ts` (as implementações com node:fs, só para testes) — sem isso o build do navegador puxa node:fs — custo se errado: só organização de arquivos.
- `testes/apoio.ts` (indiceReal) passa a montar o índice a partir do catálogo copiado (src/cardapios/catalogo, que é a saída do importador) em vez de reimportar as planilhas — os testes dourados conferem núcleo+catálogo, que é o que o Regra+ usa; `dourado-linha-a-linha` (que confere o importador contra a planilha) fica só no gerador, que continua sendo de onde o catálogo é atualizado — sem importador/exceljs/7 MB no Regra+ — custo se errado: a conferência do importador contra a planilha só roda no gerador.
- autorizado guard `typeof Element !== 'undefined'` (ou equivalente) em src/test/setup.ts para os testes com `@vitest-environment node` — custo: nenhum para os testes jsdom.
- project references — `tsconfig.cardapios.json` vira composite (declarações em pasta ignorada) e contém SÓ o código copiado e puro (src/cardapios/nucleo, testes, servidor, modelos); o código de cola do Regra+ (src/cardapios/dados, telas e o resto) fica no projeto do app, que referencia o dos cardápios e consome os .d.ts strict; typecheck = `tsc -b tsconfig.cardapios.json` + o do app — sem isso o typecheck quebra na Task 2 — custo se errado: rearranjo de tsconfig.
- foto da Regra 3 só é lida se referenciada por um pronto publicado, vivo (fora da lixeira), uso 'base'; quando um buffet copia um pronto da Regra 3 (parte 2), as fotos são copiadas para o dono do buffet — custo se errado: uma cópia antiga perde a foto se o admin despublicar antes da parte 2.
- novo hook useCardapiosEscopo() — buffet: o de Produtos; admin: dono = crm.empresaAlvo (null = Regra 3 quando nenhum buffet escolhido / "Ver todos"), pronto = base.pronto && crm.escopoPronto (sem exigir alvo), mesmo seletor; ServidorDosCardapios usa esse hook e se embrulha em ComEscopoDoAdmin — custo se errado: só o caminho do admin.
- pular o arquivo problemático e listá-lo num bloco "-- PROBLEMAS (não carregados)" no topo do carga.sql + no console, com o aviso "confira antes de rodar" — cumpre o Review Focus sem perder em silêncio (anti-meta de não perder nada); colisão com $cardapio$ também vira problema listado — custo se errado: um documento fica de fora até alguém corrigir o arquivo.

## Para as partes 2 e 3 (da revisão final)

- erros do Supabase viram 500 genérico "veja o terminal" — mapear para TEXTO NOVO antes de qualquer tela
- leitor sem pode_editar_crm recebe 409/404 enganoso — esconder edição pela mesma regra
- "Todos os buffets" no seletor = Regra 3 — trocar o rótulo
- URLs assinadas de 2 h vencem — refazer prepararImagens
- testar no navegador real (Chrome e Firefox) upload, FormData via app.request, chunks do catálogo e crypto.randomUUID logo na 1ª rota
- um ServidorDosCardapios só montado
- rota com feature produtos
- pronto que pisca desmonta o editor.

## Pequenos acertos deixados para depois

- (Task 1) tsconfig.cardapios sem jsx (os modelos .tsx da parte 3 vão precisar)
- (Task 1) setup.ts com if de uma linha seguido de bloco multilinha (legibilidade)
- (Task 1) sonda-de-tipos só lê tipos de interface, não exercita z.infer (o uso real nas Tasks 2/5 substitui a sonda)
- (Task 2) api.test depende da ordem (sem desligarServidor) — falha com --sequence.shuffle
- (Task 2) ErroApi com status ≠ 0 não testado pela api
- (Task 2) upload devolve url '/api/uploads/…'; telas precisam chamar prepararImagens após enviar e antes de desenhar (senão img src='')
- (Task 2) LEIA-ME sem linha em branco antes da lista
- (Task 3) guarda de '$' sozinho só pega 'as $' no fim da linha
- (Task 4) na_lixeira_em pela hora do navegador
- (Task 4) fidelidade do fake (eq null, collation, erro por item em createSignedUrls)
- (Task 4) erros do Supabase lançados como objeto (500 genérico)
- (Task 4) cópia de pronto da Regra 3 referencia fotos da Regra 3 → GET /uploads 404; telas usam resolverUrlsDasFotos (ou a cópia das fotos já decidida)
- (Task 5) texto de erro pode virar "undefined" se erro não tiver .message
- (Task 5) sem teste de que só ['cardapios'] sai do cache e de "ver todos"
- (Task 5) pronto que pisca recria repositórios do mesmo dono (perde o mapa de versões)
- (Task 6) rm de SAIDA/fotos sem guarda contra SAIDA/fotos ser ou conter DADOS
- (Task 6) \ud800 (surrogate sozinho) passa e o jsonb recusa
- (Task 6) duplicado de id cai em silêncio no on conflict; DADOS que é arquivo dá carga vazia sem erro
