-- Status de acesso da conta logada: só conta grupo que abre alguma tela.
-- O mesmo filtro vale para `grupos` e `expira_em` de meu_acesso() (fim do
-- arquivo), para o aviso de vencimento contar os mesmos grupos.
--
-- DECISÃO DO DONO (16/09/2026): "se acabou o prazo já era, o cara não tem mais
-- acesso ao sistema". O login já barra a conta vencida com esta função. Daqui em
-- diante o app também relê o status com a sessão aberta (ao voltar para a aba,
-- ao navegar e no instante do vencimento) e encerra a sessão da conta que
-- venceu, com o recado "Seu acesso ao sistema venceu em dd/mm/aaaa." no login.
--
-- O DEFEITO: `vigentes` contava QUALQUER vínculo vigente, inclusive a grupo sem
-- funcionalidade com tela (o "Nenhum"). Quem tinha o grupo de verdade vencido e
-- um "Nenhum" vigente recebia tem_acesso = true, entrava e caía em "Acesso não
-- liberado", sem data nenhuma. E divergia de email_acesso_da_conta
-- (20260915100000), que já exige funcionalidade com tela.
--
-- A REGRA, a mesma de email_acesso_da_conta:
--   . sem sessão: sem_sessao (o app não barra por uma resposta indefinida);
--   . admin: tem acesso;
--   . ok: algum vínculo vigente (data_fim nula ou futura), próprio ou do dono
--     da equipe quando é membro, a um grupo com tela
--     (access_groups.features && funcionalidades_com_tela());
--   . vencido: nenhum vigente e algum vínculo a grupo com tela com data_fim no
--     passado. `venceu_em` é o maior desses fins;
--   . senão sem_acesso.
--
-- SEM NOME DE GRUPO: o recado não mostra nome de grupo (pedido do dono; o nome é
-- interno da Regra 3). A chave `grupos` continua, só com as datas, porque a tela
-- no ar ainda a lê: sem `nome` ela já escreve "Seu acesso ao sistema venceu em".
--
-- Mesma assinatura, mesmo retorno, mesmo `security definer` e mesmos grants
-- (authenticated e service_role). funcionalidades_com_tela() não tem grant para
-- ninguém; funciona aqui porque esta função roda como o dono.
--
-- EFEITO HOJE (16/09/2026): nenhum. As 3 contas comuns têm vínculo manual e
-- vitalício a grupo com tela ("Organização 2026" e "Calendário teste"); o único
-- vínculo ao "Nenhum" é do admin, que passa antes pela regra do admin.
--
-- NÃO mexe em RLS (fica para depois, com teste nas contas reais).
create or replace function calendario.meu_status_de_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  with alvo as (select coalesce(calendario.meu_dono_id(), auth.uid()) as id),
  -- Os vínculos da conta (ou do dono) a grupo que abre alguma tela. Vínculo a
  -- grupo sem tela não dá acesso nem explica perda de acesso.
  com_tela as (
    select uag.data_fim
      from calendario.user_access_groups uag
      join calendario.access_groups ag on ag.id = uag.group_id
      cross join alvo a
     where uag.user_id = a.id
       and ag.features && calendario.funcionalidades_com_tela()
  ),
  vigentes as (
    select 1 from com_tela t where t.data_fim is null or t.data_fim > now()
  ),
  vencidos as (
    select t.data_fim from com_tela t where t.data_fim is not null and t.data_fim <= now()
  )
  select case
    when auth.uid() is null then jsonb_build_object('tem_acesso', false, 'motivo', 'sem_sessao')
    when calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      then jsonb_build_object('tem_acesso', true, 'motivo', 'admin')
    when exists (select 1 from vigentes)
      then jsonb_build_object('tem_acesso', true, 'motivo', 'ok')
    when exists (select 1 from vencidos)
      then jsonb_build_object(
        -- `max`, não `limit 1` sobre a CTE: a ordenação de uma CTE não é
        -- garantida quando ela é reusada, e mostrar a data errada num recado de
        -- vencimento é pior do que não mostrar data nenhuma.
        'tem_acesso', false, 'motivo', 'vencido',
        'venceu_em', (select max(v.data_fim) from vencidos v),
        'grupos', (select jsonb_agg(jsonb_build_object('venceu_em', v.data_fim)
                                    order by v.data_fim desc) from vencidos v))
    else jsonb_build_object('tem_acesso', false, 'motivo', 'sem_acesso')
  end;
$fn$;

comment on function calendario.meu_status_de_acesso() is
  'Chamada pelo app no login e com a sessão aberta. Distingue "venceu em tal data" de "nunca teve", contando só grupo com tela (a mesma regra de email_acesso_da_conta). Sem nome de grupo.';

revoke execute on function calendario.meu_status_de_acesso() from public, anon;
grant  execute on function calendario.meu_status_de_acesso() to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- meu_acesso(): `grupos` e `expira_em` só com grupo que abre alguma tela
-- ═══════════════════════════════════════════════════════════════════════════
-- O aviso de vencimento do app compara `expira_em` com o fim de cada grupo em
-- `grupos` para dizer "parte do seu acesso vence, o restante continua valendo".
-- Um grupo sem tela vigente (o "Nenhum") contava como "o restante", mas pela
-- regra de cima ele não segura a sessão: no vencimento a conta sai por inteiro.
-- Com o mesmo filtro de meu_status_de_acesso, o aviso e o encerramento contam
-- os mesmos grupos. Pelo mesmo motivo `expira_em` ignora o fim de grupo sem
-- tela, que não tira tela nenhuma quando chega.
--
-- Todo o resto fica igual à definição no banco em 16/09/2026: o admin,
-- `funcionalidades` (a união de minhas_funcionalidades(), que já é o que
-- libera cada tela) e `grupo_id`, `grupo` e `slug`, escolhidos entre todos os
-- vínculos vigentes como antes. Mesma assinatura, `security definer` e grants
-- (só authenticated).
--
-- EFEITO HOJE (16/09/2026): nenhum. O admin sai pela regra do admin e as 3
-- contas comuns só têm vínculo vitalício a grupo com tela.
create or replace function calendario.meu_acesso()
returns jsonb
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $fn$
  select case
    when auth.uid() is null then null
    when calendario.has_role(auth.uid(), 'admin'::calendario.app_role)
      then jsonb_build_object('admin', true, 'grupo', 'Administrador', 'slug', 'admin',
                              'funcionalidades', to_jsonb(array[]::text[]),
                              'grupos', '[]'::jsonb, 'expira_em', null)
    else (
      with vigentes as (
        select ag.id, ag.name, ag.slug, ag.features, ag.sort_order, uag.data_fim
          from calendario.user_access_groups uag
          join calendario.access_groups ag on ag.id = uag.group_id
         where uag.user_id = coalesce(calendario.meu_dono_id(), auth.uid())
           and (uag.data_fim is null or uag.data_fim > now())
      ),
      -- Decisão do dono de 16/09/2026: só conta o grupo que abre alguma tela.
      com_tela as (
        select v.*
          from vigentes v
         where v.features && calendario.funcionalidades_com_tela()
      )
      select jsonb_build_object(
        'admin', false,
        'funcionalidades', to_jsonb(calendario.minhas_funcionalidades()),
        'grupos', coalesce((select jsonb_agg(jsonb_build_object(
                              'id', t.id, 'nome', t.name, 'slug', t.slug, 'expira_em', t.data_fim)
                              order by cardinality(t.features) desc, t.sort_order)
                             from com_tela t), '[]'::jsonb),
        'expira_em', (select min(t.data_fim) from com_tela t where t.data_fim is not null),
        'grupo_id', (select id   from vigentes order by cardinality(features) desc, sort_order limit 1),
        'grupo',    (select name from vigentes order by cardinality(features) desc, sort_order limit 1),
        'slug',     (select slug from vigentes order by cardinality(features) desc, sort_order limit 1)
      )
    )
  end;
$fn$;

comment on function calendario.meu_acesso() is
  'Chamada pelo app a cada tela. Funcionalidades da conta (ou do dono da equipe); grupos e expira_em só com grupo que abre alguma tela, a mesma regra de meu_status_de_acesso.';

-- Os mesmos grants de hoje (conferido no banco em 16/09/2026): só authenticated.
revoke execute on function calendario.meu_acesso() from public, anon, service_role;
grant  execute on function calendario.meu_acesso() to authenticated;
