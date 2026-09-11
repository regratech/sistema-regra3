-- Entre a limpeza de produção e a troca do catálogo, a conta da Marina Barbosa
-- entrou no sistema às 13:38 e o `seedIfEmpty` copiou para ela o catálogo
-- ANTIGO, de teste: Páscoa com data vencida (05/04/2026), "Black Friday 2027"
-- com data de 2026, e Natal e Black Friday carregando as ações "teste de
-- criação de cardapio" e "Etapa teste". Eram os "eventos de hoje, que são
-- testes", que o dono pediu para apagar.
--
-- Sem uso real (conferido: nenhum status mudado, nenhuma nota, nenhum
-- responsável, nada criado à mão, campanhas desligadas). Mesmo assim o filtro
-- pula qualquer evento que tenha sinal de uso, por segurança. As ações caem
-- junto pela FK em cascata. A conta fica com zero campanhas e o `seedIfEmpty`
-- copia o catálogo NOVO no próximo acesso.
delete from calendario.events e
using auth.users u
where u.id = e.user_id
  and u.email = 'marinabarbosa.ntnbx@teste.local'
  and (e.name, e.event_date) in (
    ('Páscoa',            date '2026-04-05'),
    ('Black Friday 2027', date '2026-11-27'),
    ('Natal',             date '2026-12-24'))
  and not exists (
    select 1 from calendario.actions a
    where a.event_id = e.id
      and (a.status <> 'Pendente' or coalesce(a.notes,'') <> ''
           or coalesce(a.responsible,'') <> '' or a.is_user_created));
