-- Escolher as OFERTAS que dão um grupo de acesso, pelo lado do grupo.
--
-- O de-para já existia pelo lado do produto (aba Guru → Produtos). Pelo lado do
-- grupo é a pergunta que o admin faz ao criar um grupo novo: "quem entra aqui?"
-- — e a resposta é uma lista de ofertas.
--
-- Vale lembrar a precedência do provisionamento: a oferta manda, o produto é a
-- rede (`guru-processador`: `of?.group_id ?? prod?.group_id`). Marcar a oferta
-- aqui, portanto, ganha do que estiver no produto.

-- ── O catálogo de ofertas para o seletor ──────────────────────────────────
--
-- Sai das VENDAS, e não de `guru_ofertas`: essa tabela só se preenche quando um
-- webhook chega, e hoje está vazia — o histórico foi importado direto para
-- `guru_vendas`. São 349 ofertas distintas, todas com produto já no catálogo.
--
-- Ordem decrescente por última venda: a oferta que acabou de vender é a que se
-- está mapeando; a de 2023 raramente.
create or replace function calendario.guru_ofertas_do_catalogo()
returns table (
  oferta_id text, nome text, produto_id text, produto_nome text,
  vendas bigint, ultima_venda timestamptz, group_id uuid
)
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  with das_vendas as (
    select v.oferta_id,
           -- O nome mais recente vence: oferta renomeada no Guru não fica com
           -- o rótulo antigo aqui.
           (array_agg(v.oferta_nome order by v.criada_em desc nulls last))[1] as nome,
           (array_agg(v.produto_id  order by v.criada_em desc nulls last))[1] as produto_id,
           (array_agg(v.produto_nome order by v.criada_em desc nulls last))[1] as produto_nome,
           count(*) as vendas,
           max(v.criada_em) as ultima_venda
      from calendario.guru_vendas v
     where v.oferta_id is not null
       and calendario.has_role(auth.uid(), 'admin')
     group by v.oferta_id
  )
  select d.oferta_id, d.nome, d.produto_id, d.produto_nome,
         d.vendas, d.ultima_venda, o.group_id
    from das_vendas d
    left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id
   order by d.ultima_venda desc nulls last, d.nome;
$$;

revoke execute on function calendario.guru_ofertas_do_catalogo() from public, anon;
grant  execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;

-- ── Gravar a lista de ofertas de um grupo ─────────────────────────────────
--
-- Em uma chamada só, e como SUBSTITUIÇÃO: o que saiu da lista perde o vínculo.
-- Fazer isso em dois passos pela tela deixaria a janela entre eles com o grupo
-- errado valendo para uma venda que chegasse no meio.
create or replace function calendario.guru_ofertas_do_grupo_definir(
  p_group_id uuid,
  p_ofertas jsonb default '[]'::jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_total integer;
begin
  if not (auth.uid() is null or calendario.has_role(auth.uid(), 'admin')) then
    raise exception 'apenas administradores podem mapear ofertas';
  end if;

  -- 1. As escolhidas entram (ou passam a apontar para este grupo). A oferta
  --    nasce aqui com o produto e o nome que as vendas conhecem.
  insert into calendario.guru_ofertas (oferta_id, produto_id, nome, group_id, visto_em, atualizado_em)
  select x->>'id', x->>'produto_id', x->>'nome', p_group_id, now(), now()
    from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
   where coalesce(x->>'id', '') <> ''
  on conflict (oferta_id) do update
     set group_id = excluded.group_id,
         nome = coalesce(excluded.nome, calendario.guru_ofertas.nome),
         produto_id = coalesce(excluded.produto_id, calendario.guru_ofertas.produto_id),
         atualizado_em = now();

  -- 2. As que saíram da lista perdem o vínculo — mas a linha fica, porque ela
  --    guarda prazo e produto que não têm por que sumir.
  update calendario.guru_ofertas
     set group_id = null, atualizado_em = now()
   where group_id = p_group_id
     and oferta_id not in (
       select x->>'id' from jsonb_array_elements(coalesce(p_ofertas, '[]'::jsonb)) x
        where coalesce(x->>'id', '') <> ''
     );

  select count(*) into v_total from calendario.guru_ofertas where group_id = p_group_id;
  return v_total;
end;
$$;

revoke execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) from public, anon;
grant  execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) to authenticated, service_role;
