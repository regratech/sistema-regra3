# Abas do menu: ligar e desligar — desenho curto

Data: 01/12/2026. Aprovado pelo usuário em 01/12/2026 ("pode fazer"). Substitui a ideia de trocar o menu de uma vez.

## Por quê (do usuário)

"Não vamos criar um menu novo: vamos deixar uma função de colocar as abas inativas até o adm do Regra mudar, assim elas
vão sumindo do menu mas podem aparecer de volta a qualquer momento. Se eu sumo com uma aba do adm, consecutivamente ela
some para os clientes também." A troca do cadastro (Produtos/Receitas → telas novas) vira uma decisão do admin,
reversível, sem publicar código.

## Decidido com o usuário (01/12/2026)

- O admin da Regra 3 liga e desliga as abas do menu. **Desligada, a aba some do menu de todos, inclusive do admin.**
- Para ligar de volta: **Configurações → Abas do menu** (tela só do admin).

## O desenho

- **Tela "Abas do menu"** (`/admin/menu`, aba nova da AdminPage, item novo no grupo Configurações do admin): todas as
  abas do menu, agrupadas como no menu, cada uma com um interruptor e "desligada desde dd/mm/aaaa" quando desligada.
- **Desligar** tira a aba do menu lateral e do menu do celular para todo mundo na hora (no próximo carregamento do menu;
  o do próprio admin, na hora). Grupo com todas as abas desligadas some.
- **Só o menu:** o endereço continua abrindo para quem tem acesso (atalhos de dentro de outras telas não quebram, como o
  orçamento da Precificação aberto em Operações). O acesso continua sendo o do grupo de acesso de cada buffet.
- **Não desligáveis:** as abas de Configurações do admin (Usuários, Grupos de acesso, Clientes, E-mails, Encomendas e Abas
  do menu) e a Configurações do buffet. Assim o admin nunca se tranca fora.
- **Abas novas chegam desligadas:** no grupo "Produtos e preços" entram Início (`/itens`, ativa só no endereço exato),
  Alimentos, Bebidas, Suprimentos, Acervo de materiais, Preparos e Fichas técnicas — **desligadas de padrão**. Produtos,
  Receitas e Precificação continuam ligadas. Todas com a chave `produtos`.
- **Guardar:** tabela `public.menu_aba (href text primary key, ligada boolean not null, atualizado_em, atualizado_por)`.
  Só linhas para o que o admin mudou; sem linha, vale o padrão do código (`ligadaDePadrao`). Leitura para
  `authenticated`, escrita só `private.e_admin()`.

## Escolhas nossas

- A lista de abas sai do `Sidebar.tsx` para um arquivo próprio, usado pelo menu e pela tela Abas do menu (uma fonte só).
- Erro ao ler a tabela: o menu usa os padrões do código (não some nada que é ligado de padrão).
- A Biblioteca da Regra 3 não entra no menu (fica pelo cartão da Início e pelo "Copiar da biblioteca").

## Fora

Renomear grupos pelo admin; reordenar abas; desligar por buffet; bloquear o endereço de uma aba desligada; Cardápios no
menu (parte 4 dos Cardápios).

## Anti-metas

Um buffet ganhar ou perder acesso por causa disto; o admin conseguir se trancar fora; uma aba ligada sumir por erro de
rede; a Precificação, os orçamentos ou as Encomendas mudarem.
