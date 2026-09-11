-- Realtime nas ações: a outra aba (ou o outro usuário) vê a mudança na hora.
--
-- O PROBLEMA: cada tela tem o seu cache. Depois da correção do "360", mudar o
-- status num lugar já marcava as telas irmãs como velhas — mas marcar só
-- resolve quem ABRE a tela depois. Quem já estava com ela aberta (outra aba do
-- mesmo usuário, ou o colega olhando o mesmo buffet) continuava vendo o valor
-- antigo até apertar F5. Era exatamente a reclamação: "atualização só aparece
-- em outra página se eu atualizar ela".
--
-- O Supabase manda esses avisos lendo o WAL, e só manda de tabela que esteja
-- na publicação `supabase_realtime`. A publicação existia, mas VAZIA — nenhuma
-- tabela dentro — então nenhum aviso saía. É isso que esta migração conserta.
--
-- SEGURANÇA: o Realtime aplica a MESMA RLS da consulta normal, linha a linha,
-- antes de entregar. As duas tabelas têm RLS ligada (5 políticas cada), então
-- ninguém passa a receber aviso de ação de outro buffet. Entrar na publicação
-- não afrouxa nada: só liga o carteiro.

-- REPLICA IDENTITY FULL: sem isso o WAL de um DELETE leva só a chave, e o
-- Realtime — que precisa da linha inteira para conferir a RLS — não consegue
-- decidir quem pode receber, e simplesmente não entrega. Resultado: excluir uma
-- ação não chegaria na outra aba. As duas tabelas são pequenas (1,8 MB e
-- 0,8 MB), então o WAL a mais é irrelevante perto de ter o aviso.
alter table calendario.actions replica identity full;
alter table calendario.operacao_acoes replica identity full;

-- `add table` dá erro se a tabela já estiver na publicação, e migração tem de
-- poder rodar duas vezes sem quebrar — daí o teste antes.
do $$
begin
  if not exists (
    select 1 from pg_publication_rel pr
    join pg_publication p on p.oid = pr.prpubid
    where p.pubname = 'supabase_realtime'
      and pr.prrelid = 'calendario.actions'::regclass
  ) then
    alter publication supabase_realtime add table calendario.actions;
  end if;

  if not exists (
    select 1 from pg_publication_rel pr
    join pg_publication p on p.oid = pr.prpubid
    where p.pubname = 'supabase_realtime'
      and pr.prrelid = 'calendario.operacao_acoes'::regclass
  ) then
    alter publication supabase_realtime add table calendario.operacao_acoes;
  end if;
end $$;
