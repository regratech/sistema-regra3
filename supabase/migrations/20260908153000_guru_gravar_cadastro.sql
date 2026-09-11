-- Grava a data de inscrição de um lote inteiro de contatos numa chamada só.
--
-- São ~2.000 contatos. Um UPDATE por contato seriam 2.000 idas ao banco de
-- dentro da Edge Function, que tem orçamento de segundos: o lote inteiro em um
-- comando é o que faz a importação caber numa chamada.
--
-- O contato casa por duas chaves porque a base tem as duas: quem veio do Guru
-- com id próprio, e quem foi identificado só pelo e-mail (`comprador_id` no
-- formato `email:fulano@...`) quando a venda não trouxe o id do contato.
--
-- E quando casa mais de uma vez, vale a data MAIS ANTIGA. A mesma pessoa tem
-- dois contatos no Guru em 30 casos aqui (recadastro), e um `update ... from`
-- com dois candidatos escolhe qualquer um: na primeira versão, 31 clientes
-- ficaram com data de inscrição DEPOIS da própria primeira compra. Inscrição é
-- quando a pessoa apareceu pela primeira vez, então é o mínimo — e o `least`
-- contra o valor já gravado faz reimportar convergir em vez de oscilar.
create or replace function calendario.guru_gravar_cadastro(p_dados jsonb)
returns integer
language sql
security definer
set search_path to 'calendario', 'public'
as $$
  with permitido as (
    -- Quem chama é o importador (service_role, sem auth.uid()). Um admin
    -- logado também pode; qualquer outro não atualiza nada.
    select auth.uid() is null or calendario.has_role(auth.uid(), 'admin') as ok
  ), d as (
    select x->>'id' as id,
           lower(btrim(coalesce(x->>'email', ''))) as email,
           (x->>'em')::timestamptz as em
      from jsonb_array_elements(coalesce(p_dados, '[]'::jsonb)) x
     where (select ok from permitido)
  ), casado as (
    select c.comprador_id,
           least(min(d.em), min(c.cadastro_guru)) as em
      from calendario.guru_compradores c
      join d on (c.comprador_id = d.id
                 or (d.email <> '' and lower(btrim(c.email)) = d.email))
     where d.em is not null
     group by c.comprador_id
  ), aplicado as (
    update calendario.guru_compradores c
       set cadastro_guru = casado.em,
           atualizado_em = now()
      from casado
     where casado.comprador_id = c.comprador_id
       -- Sem reescrever o que já está igual: mantém `atualizado_em` honesto.
       and c.cadastro_guru is distinct from casado.em
    returning 1
  )
  select count(*)::int from aplicado;
$$;

revoke execute on function calendario.guru_gravar_cadastro(jsonb) from public, anon;
grant  execute on function calendario.guru_gravar_cadastro(jsonb) to authenticated, service_role;
