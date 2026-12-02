# Biblioteca da Regra 3 para os buffets — desenho

Data: 30/11/2026. Bloco "Cadastro de itens", passo 5 (ver `2026-11-23-cadastro-de-itens-desenho`, seção 5.2 e 6).
Worktree `C:\dev\regramais-acervo`, ramo `biblioteca-para-os-buffets`.

## 1. O que é e por quê

Cada buffet monta o **próprio cadastro** (itens comprados, fichas técnicas e preparos, acervo de materiais) copiando da
**Biblioteca da Regra 3** o que quiser. Quando a Regra 3 corrige um registro que o buffet copiou, o buffet **é avisado e
escolhe**: "Trazer a mudança" ou "Manter o meu". É o "Nossos modelos" do Meu Buffet, com o visual do Festa Salva.

**Por que agora (do usuário, 30/11/2026):** deixar a biblioteca **pronta antes**; os buffets entram depois. Não há buffet
usando o cadastro ainda, então o que importa é chegar sem defeito no dia em que o primeiro buffet entrar, não publicar
rápido.

**Fatos (banco, 30/11/2026):** 5 empresas; **nenhum** buffet tem item, ficha ou material próprio. A biblioteca tem 269
itens (`cad_item`), 342 fichas (`cad_ficha`, pratos e preparos) e 121 materiais (`cad_acervo`). As três tabelas já têm
`versao` (sobe sozinha na biblioteca quando muda um campo copiável; na ficha, também quando muda um componente) e
`origem_id` / `origem_versao` nas cópias. Nada no app lê ainda o cadastro do buffet: desde 26/11 os Cardápios usam a
base do próprio gerador (seção 9 do desenho do cadastro).

## 2. Metas, não-metas, anti-metas

**Metas**
- O buffet vê a Biblioteca da Regra 3 (itens, fichas, preparos, materiais) e copia um, vários ou todos de um tipo.
- Copiar uma ficha traz junto os itens e os preparos que ela usa (e os preparos dos preparos). O que o buffet já copiou
  antes (mesma origem) é **reaproveitado**, nunca duplicado.
- O buffet vê o que a Regra 3 atualizou depois da cópia: na tela Início, como etiqueta/filtro nas listas e no painel,
  com o **antes → depois**.
- "Trazer a mudança" e "Manter o meu", por registro.
- A tela **Início** ("Itens do buffet") com os cartões e o aviso de atualizações.

**Não-metas**
- Trocar o menu (Produtos/Receitas → "Itens e preços") e os redirecionamentos: fica para o passo do menu.
- Ligar as fichas aos Cardápios.
- O buffet mandar correção para a Regra 3; o preço do buffet voltar como pesquisa regional.
- Trazer a mudança campo a campo (é o registro inteiro, com as exceções da seção 5.4).
- Desfazer uma cópia em lote (o buffet exclui o que não quer, um por um, como hoje).

**Anti-metas**
- Uma cópia pela metade: ficha copiada sem algum item ou preparo dela, ou apontando para um item da biblioteca.
- Duplicar no buffet um item que ele já copiou.
- "Trazer a mudança" apagar o preço que o buffet digitou, os fornecedores dele ou as observações dele.
- O buffet editar a biblioteca, ver o cadastro de outro buffet, ou a cópia de um buffet aparecer para outro.
- A foto do material do buffet quebrar porque a Regra 3 trocou a foto da biblioteca.
- Qualquer mudança no Festa Salva/Encomendas, nos Cardápios, ou no que o `regramais-original` usa.

## 3. Restrições

- Os de sempre do bloco: banco só acrescenta (funções novas; nenhuma coluna existente muda de sentido), migrações com
  `do $pre$`, `lock_timeout`, ROLLBACK e aplicação à mão pelo usuário; nada publicado sem o ok dele; telas claras, só
  tokens de `src/index.css`, `FiltroDropdown`, InfoDica, título no cabeçalho.
- RLS de hoje fica como está: o buffet lê a biblioteca (`empresa_id` nulo, com a funcionalidade `produtos`) e escreve só
  no dele; o admin escreve na biblioteca. As operações novas rodam **com a permissão de quem chama** (sem `security
  definer`), para a RLS continuar sendo a porta.
- Para testar como buffet antes de algum buffet existir: um buffet de teste (empresa + usuário não admin) criado pelo
  usuário, ou o teste no banco numa transação desfeita, simulando o usuário do buffet.

## 4. Caminhos considerados

1. **Cópia pelo navegador, registro por registro.** Simples de escrever, mas uma ficha com 12 itens e 2 preparos são
   dezenas de gravações; se a conexão cair no meio, fica uma ficha pela metade (anti-meta) e o reaproveitamento por
   origem corre risco de duplicar com dois cliques seguidos.
2. **Cópia dentro do banco, numa operação só (escolhido).** Funções no banco recebem "copie estes registros da
   biblioteca para o meu buffet", resolvem as dependências da ficha, reaproveitam o que já existe pela origem e gravam
   tudo ou nada. O navegador só chama e mostra o resultado. Mesmo caminho para "Trazer a mudança".
3. **Base única com ajustes por buffet** (o buffet só guarda o que mudou). Contradiz a decisão "cópia por buffet"
   (23/11/2026) e complica cada leitura. Descartado.

## 5. O desenho

### 5.1 Copiar da biblioteca

- **Itens comprados e materiais:** a cópia leva todos os campos copiáveis (os que sobem a versão), `origem_id` = o da
  biblioteca e `origem_versao` = a versão dela; `ativo = true`; observações vazias; sem fornecedores; sem
  `legado_produto_id`.
- **Fichas:** a cópia leva os campos copiáveis, o passo a passo e os componentes. Cada componente que aponta para um item
  ou preparo da biblioteca passa a apontar para **a cópia do buffet**: a que ele já tem (mesma `origem_id`) ou uma nova,
  feita na mesma operação. Preparos dentro de preparos seguem a mesma regra até o fim. Componente que já aponta para o
  buffet não existe na biblioteca (a biblioteca só aponta para ela mesma).
- **Reaproveitar:** "já tenho" = existe no buffet um registro com `origem_id` igual. Se o buffet excluiu a cópia, copiar
  de novo cria outra.
- **Vários de uma vez:** a seleção pode ter itens, fichas e materiais; a operação devolve quantos copiou, quantos já
  existiam e quantos vieram junto (dependências).
- **Foto do material:** a linha é copiada sem foto; em seguida o navegador copia o arquivo da pasta `regra3/` para a
  pasta do buffet (o Storage permite: o buffet lê `regra3/` e escreve na dele) e grava o caminho novo. Se a cópia da foto
  falhar, o material fica sem foto e a tela avisa.
- **Dois cliques seguidos / duas abas:** o reaproveitamento é garantido no banco (trava pelo par buffet + origem), não só
  na tela.

### 5.2 O que conta como "atualizado na Regra 3"

Um registro do buffet está atualizado na Regra 3 quando `origem_id` aponta para um registro da biblioteca cuja `versao` é
**maior** que a `origem_versao` dele. Se a origem foi excluída da biblioteca (`origem_id` virou nulo), não há aviso.

### 5.3 Onde o aviso aparece

- **Início:** "A Regra 3 atualizou N itens que você copiou" no topo, com o atalho para a lista filtrada.
- **Listas:** etiqueta clicável "N atualizados na Regra 3" ao lado de "N sem preço"; na linha, uma marca discreta.
- **Painel do registro:** o bloco "A Regra 3 atualizou este item" com o **antes → depois** só dos campos que mudaram
  (comparando o valor do buffet com o atual da biblioteca) e os botões "Trazer a mudança" e "Manter o meu". Na ficha, os
  componentes e o passo a passo aparecem como um bloco ("os ingredientes mudaram": o que entra, o que sai, o que mudou de
  quantidade).

### 5.4 Trazer a mudança / Manter o meu

- **Trazer a mudança** copia os campos que mudaram e grava `origem_versao` = versão atual da biblioteca. **Nunca** traz:
  os fornecedores ligados, as observações, o `ativo` e, no Acervo, a quantidade e o fator de locação do buffet.
- **O custo é do buffet (decidido com o usuário, 30/11/2026):** "se o buffet colocou o custo dele, o que vale é sempre o
  do buffet; para ele apenas chega a opção de mudar, ele pode aceitar ou dispensar".
  - Item comprado: o **preço e a embalagem andam juntos** (`preco_embalagem`, `quantidade_embalagem`,
    `tipo_embalagem`; a `unidade` também, porque o preço é por embalagem naquela unidade). Se o buffet ainda está com o
    preço de base que veio da Regra 3, "Trazer a mudança" traz o preço e a embalagem novos com o resto. Se o buffet
    digitou o preço dele, o preço e a embalagem **ficam**, e o antes → depois mostra à parte "A Regra 3 tem outro
    custo: R$ 12,90 a caixa de 1 kg" com "Usar o da Regra 3" e "Dispensar". Usar troca o bloco inteiro (preço, embalagem
    e unidade) e o preço volta a ser de base; dispensar mantém o dele. O custo da ficha do buffet nunca muda escondido.
  - Material do Acervo: o mesmo para o preço de compra.
  - O preço da biblioteca conta sempre como **preço de base da Regra 3**, mesmo quando a biblioteca não guardou a fonte
    (o formulário do Acervo apaga a fonte quando o admin corrige o preço): a cópia grava a fonte "Regra 3" e a data, e
    a regra acima vale igual. Se a biblioteca ficar sem preço, o buffet com preço de base passa a "sem preço" ao trazer;
    o buffet com preço próprio fica com o dele.
- **Foto do material (decidido com o usuário, 30/11/2026):** a foto que o buffet subiu é dele e fica. "Trazer a mudança"
  só traz a foto nova se o buffet ainda está com a foto que veio da Regra 3 (a cópia guarda o nome do arquivo da
  biblioteca, para a comparação saber que é a mesma foto). Ao trazer, a foto nova é copiada para a pasta do buffet e a
  antiga (a cópia da Regra 3) sai.
- **Na ficha**, os componentes e o passo a passo vêm como um bloco, com a mesma troca para as cópias do buffet da seção
  5.1 (e cópia nova do que faltar). Os itens que o buffet já tem não mudam por causa disso: cada um tem o próprio aviso.
- **Copiar** segue as mesmas regras de dono: a quantidade do Acervo vem vazia (é quantas unidades o buffet tem).
- **Manter o meu** só grava `origem_versao` = versão atual. O aviso some até a próxima mudança.
- Vários de uma vez: "Trazer todas" e "Manter todas" na lista filtrada por "atualizados".

### 5.5 Telas

- **Biblioteca da Regra 3** (nova rota, fora do menu como as outras deste bloco): as mesmas listas e painéis, só leitura,
  com abas ou filtro por tipo (Alimentos, Bebidas, Suprimentos, Acervo, Preparos, Fichas). Em cada linha: "Copiar" ou
  "Já está no seu cadastro". Seleção de vários, "Selecionar todos" (respeitando busca e filtros) e "Copiar N".
  Ao copiar uma ficha, a confirmação diz o que vem junto ("e mais 9 itens e 1 preparo que ela usa").
- **Listas do buffet:** "Copiar da biblioteca" no cabeçalho; quando a lista está vazia, o atalho "Copiar da biblioteca →".
- **Início ("Itens do buffet"):** o aviso de atualizações; cartões em duas seções, "O que você compra" (Alimentos, Bebidas,
  Suprimentos) e "O que você tem e o que você prepara" (Acervo, Preparos, Fichas), cada um com contagem e pendências (sem
  preço, estimadas, atualizados); no fim, o cartão da Biblioteca da Regra 3.
- **O admin** (Regra 3) não vê "Copiar" nem avisos: para ele a biblioteca é o cadastro dele, como hoje.

### 5.6 Testar sem buffet de verdade

- Testes automáticos do domínio (quem está atualizado, o antes → depois, o que "Trazer" leva e o que não leva) e das
  telas.
- Teste das funções no banco real numa transação desfeita, simulando um usuário de buffet (copiar uma ficha com preparo
  dentro de preparo, copiar de novo sem duplicar, a Regra 3 mudar, trazer, manter, a RLS recusando escrever na
  biblioteca).
- Prévia das telas com dados de mentira.

## 6. Decidido com o usuário

- Cópia por buffet (23/11/2026); "avisa e ele escolhe" (23/11/2026); o buffet copia o que quiser (desenho de 23/11, 5.2).
- Deixar a biblioteca pronta antes; os buffets entram depois (30/11/2026).
- O custo que o buffet digitou vale sempre; a mudança de custo da Regra 3 só chega como opção de aceitar ou dispensar
  (30/11/2026).
- No Acervo, o fator de locação, a quantidade e a foto que o buffet subiu são dele e nunca são trocados (30/11/2026).

## 7. Escolhas nossas (o usuário pode mudar)

- A cópia acontece no banco, numa operação só (caminho 2).
- A tela Início entra neste passo.
- A foto do material é copiada para a pasta do buffet (independente da biblioteca).
- O menu continua como está; a troca fica para o passo do menu.
- "Trazer todas" / "Manter todas" em lote (o custo próprio do buffet continua de fora do lote: só um por um).
- O preço da biblioteca sem fonte conta como preço de base "Regra 3" na cópia.
- Preço, embalagem e unidade do item andam juntos (para o custo por unidade nunca mudar de sentido).

## 8. Deixado ao construtor

Nomes das funções, das rotas e dos arquivos; o formato do resultado da cópia; como achar as dependências da ficha (uma
consulta recursiva no banco); paginação da biblioteca; o desenho exato do antes → depois no celular; como a tela atualiza
as listas depois de copiar.
