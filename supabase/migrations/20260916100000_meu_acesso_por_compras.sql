-- ════════════════════════════════════════════════════════════════════════════
-- Meus dados, Meu acesso: os PRODUTOS que a pessoa comprou e até quando valem
-- ════════════════════════════════════════════════════════════════════════════
-- Pedido do dono em 16/09/2026: em "Meu acesso" aparece só o produto comprado e
-- o prazo. Antes a tela listava os GRUPOS de acesso ("Calendário teste"), que
-- são nome interno da Regra 3 e não dizem nada a quem comprou.
--
-- As tabelas de compras são só do admin (RLS), então a conta lê por esta
-- função, que olha apenas o próprio e-mail. A regra do grupo e do prazo é a
-- mesma da liberação, porque esta função só lê `guru_acessos_por_compras`.
-- Desde a decisão do dono de 16/09/2026 (migração 20260916120000, que muda só a
-- base, não esta função) a regra é: o grupo da oferta até o vencimento da
-- oferta. Sem vencimento não há prazo. Não depende mais de o produto estar
-- ligado, nem de grupo ou de dias no produto.
--
-- Entram:
--   compra   produto de compra paga que LIBERA acesso hoje, ou que já liberou e
--            venceu (para a pessoa entender por que perdeu a tela). Compra de
--            oferta sem grupo não entra: ela não dá acesso a nada e listar daria
--            a entender que dá.
--   manual   uma linha só para o acesso liberado à mão pela Regra 3 (cortesia,
--            aluno antigo), sem o nome do grupo.
--
-- Membro de equipe vê o acesso do dono, como na política de user_access_groups.

create or replace function calendario.meu_acesso_por_compras()
returns table (
  tipo    text,         -- 'compra' ou 'manual'
  nome    text,         -- o produto (nulo no manual)
  fim     timestamptz,  -- nulo = sem prazo
  vigente boolean       -- falso = já venceu
)
language plpgsql
stable
security definer
set search_path to 'calendario', 'public'
as $$
#variable_conflict use_column
declare
  v_conta uuid;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Entre no sistema para ver o seu acesso.' using errcode = '42501';
  end if;
  v_conta := coalesce(calendario.meu_dono_id(), auth.uid());
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_conta;

  -- Compras: uma linha por produto. Vigente se alguma compra dele libera hoje;
  -- o prazo é o maior entre as que liberam (sem prazo se alguma não tem). Se
  -- todas já venceram, o prazo é o do último vencimento.
  if v_email is not null and v_email <> '' then
    return query
    select 'compra'::text,
           a.produto_nome,
           case
             when bool_or(a.libera) then
               case when bool_or(a.libera and a.fim is null) then null
                    else max(a.fim) filter (where a.libera) end
             else max(a.fim) filter (where a.motivo = 'vencido')
           end,
           bool_or(a.libera)
      from calendario.guru_acessos_por_compras(v_email, v_conta) a
     where a.libera or a.motivo = 'vencido'
     group by a.produto_nome
     order by bool_or(a.libera) desc, a.produto_nome;
  end if;

  -- Manual: só os vínculos que valem hoje, numa linha.
  return query
  select 'manual'::text,
         null::text,
         case when bool_or(g.data_fim is null) then null else max(g.data_fim) end,
         true
    from calendario.user_access_groups g
   where g.user_id = v_conta
     and g.origem = 'manual'
     and (g.data_fim is null or g.data_fim > now())
  having count(*) > 0;
end;
$$;

comment on function calendario.meu_acesso_por_compras() is
  'Tela Meus dados. Os produtos comprados (e o acesso manual) da própria conta, com o prazo de cada um.';

revoke all on function calendario.meu_acesso_por_compras() from public, anon;
grant execute on function calendario.meu_acesso_por_compras() to authenticated;
