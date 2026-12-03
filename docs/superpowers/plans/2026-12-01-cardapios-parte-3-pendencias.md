# Cardápios — parte 3: o que ficou para depois

Da revisão final da parte 3 (dezembro de 2026). Nada disto impede o uso; entra no plano da parte 4 ou numa limpeza.

## Fotos

- **Foto ainda subindo quando a pessoa sai do passo ou clica em "Baixar PDF".** A foto termina de subir, mas não entra no
  cardápio, e nenhum aviso aparece (`src/cardapios/telas/proposta/campos.tsx`, no `enviar.mutate`). O certo é segurar a saída
  e o PDF até a foto chegar, ou avisar que ela não entrou.
- **O link de cada foto vale 2 horas.** Com o editor aberto por mais tempo que isso, as fotos podem deixar de aparecer na prévia
  até a pessoa recarregar a página. Falta pedir os links de novo antes de vencerem.
- **Impressão sem as fotos e sem aviso.** Se o pedido dos links falha ao abrir a impressão, a folha sai com buracos no lugar das
  fotos. Falta avisar e oferecer "tentar de novo" antes de abrir a janela de imprimir.
- **As fotos de cardápios apagados de vez continuam guardadas no Supabase.** Falta uma limpeza que tire só as que nenhum
  cardápio usa (a cópia de um cardápio usa as mesmas fotos do original).

## Carga dos dados do gerador (parte 4)

- **A carga não pode passar por cima do que já foi criado na "Regra 3" antes dela**, nem nas configurações (`cardapio_config`:
  formatos, itens, pastas, buffet, serviços, adicionais e paletas) nem nos cardápios.
- Hoje o `carga.sql` pula o que já existe (`on conflict do nothing`). Não apaga nada, mas tem o outro lado: se alguém já salvou,
  por exemplo, o Meu buffet da Regra 3, o do gerador fica de fora **sem aviso**. Antes de rodar, conferir o que já existe na
  Regra 3 e decidir, uma a uma, o que fica e o que se junta.

## Botão Voltar do navegador

Limites conhecidos do aviso de saída, descritos no topo de `src/cardapios/componentes/aviso-de-saida.tsx`:

- cardápio aberto direto numa aba nova (sem página antes): ao sair pelo Voltar, vai para a lista depois de meio segundo, e fica
  uma entrada a mais no histórico;
- depois de sair pelo Voltar, o Avançar precisa de um toque a mais;
- voltar várias páginas de uma vez (segurando o botão Voltar) não é segurado pelo aviso;
- cardápio que já existia, aberto direto numa aba nova e editado: um Voltar não faz nada;
- sair de um passo da proposta por um link ou pela troca de buffet deixa uma entrada repetida do passo 1.
