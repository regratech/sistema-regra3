-- Comprador do Kirvano e do Guru com o mesmo e-mail viram UMA pessoa.
--
-- Decisão do dono em 14/09/2026: "junta pelo e-mail". Até aqui a chave de
-- guru_compradores era o id de contato do Guru (UUID) e, para quem não tem id
-- de contato, 'email:<e-mail minúsculo>'. Todo comprador do Kirvano cai no
-- segundo caso (o webhook normaliza o payload sem contact.id), então quem
-- comprou nas duas plataformas aparecia DUAS vezes na lista de clientes, com o
-- mesmo e-mail, e cada linha contava só metade das compras.
--
-- O DESENHO, e o porquê de cada regra:
--
-- 1. Só linha com chave 'email:' é fundida em outra. Linha com id de contato
--    do Guru NUNCA é apagada nem perde venda: o guru-importar varre o Guru e
--    faz upsert pelo id de contato, então recriaria a linha apagada e
--    devolveria as vendas para ela na rodada seguinte. Fundir para o lado
--    contrário seria trabalho desfeito toda noite.
--
-- 2. Os 146 e-mails que se repetem ENTRE contatos do próprio Guru (recadastro)
--    ficam como estão. Pelo motivo do item 1 eles não podem ser fundidos entre
--    si, e isso é outro assunto.
--
-- 3. A linha canônica de um e-mail é a do contato do Guru; havendo mais de
--    uma, a de criado_em mais antigo, com desempate por comprador_id. Tem que
--    ser determinística e estável: se a escolha oscilasse entre dois contatos,
--    cada rodada moveria as vendas de um lado para o outro. criado_em só é
--    gravado na criação da linha (os upserts não o mandam) e contato do Guru
--    nunca é apagado, então o mais antigo continua o mais antigo. Sem contato
--    do Guru, a canônica é a própria 'email:<e-mail>', e aí não há o que
--    fundir.
--
-- 4. Na fusão, a canônica só GANHA o que não tem. Nome, telefone e doc_hash do
--    Guru vêm da API e são melhores que os do Kirvano (que nem manda telefone
--    nem documento), então nada que ela já tem é sobrescrito. cadastro_guru
--    fica com o mais antigo dos dois, pela mesma regra de guru_gravar_cadastro:
--    inscrição é quando a pessoa apareceu pela primeira vez.
--
-- 5. user_id diferente e não nulo nos dois lados é conflito, não decisão
--    automática: fica o da canônica e o caso volta no retorno para um humano
--    olhar. Escolher em silêncio poderia amarrar a compra à conta errada.
--
-- O QUE FOI CONFERIDO E NÃO PRECISA MUDAR (pg_proc em 14/09/2026):
--
--   guru_gravar_cadastro casa por id OU por e-mail. Sem a linha 'email:', a
--   data cai no contato do Guru pelo e-mail, que é o que se quer.
--
--   guru_resumir_compradores só recalcula quem tem venda. A linha fundida é
--   apagada, e a canônica é recalculada aqui mesmo depois da fusão.
--
--   guru_clientes_ofertas, guru_listar_vendas e guru_listar_compradores leem
--   por junção venda e comprador, sem assumir formato de chave. guru_numeros,
--   guru_resumo_produtos e guru_opcoes_vendas não olham comprador_id.
--
--   guru_vendas.comprador_id é a ÚNICA chave estrangeira para
--   guru_compradores, com ON DELETE CASCADE. Por isso as vendas são movidas
--   ANTES do delete: na ordem contrária o cascade apagaria as vendas junto.
--
--   Gatilho venda_escalada_paga em guru_vendas (AFTER INSERT OR UPDATE, avisa
--   o n8n). Mover venda é UPDATE e o dispararia para venda paga de "escalada"
--   com menos de um dia. Em 14/09/2026 ele estava DESLIGADO (tgenabled = 'D') e
--   a única venda juntável hoje é de outro produto. Se for religado, vale
--   saber que a fusão de uma venda do dia repete o aviso.
--
-- As duas funções são só do servidor (processador e importador, com
-- service_role). Não vão para authenticated: a primeira responde "quem é o
-- comprador deste e-mail" e a segunda apaga linha.

-- ── 1. Quem é o comprador deste e-mail ────────────────────────────────────
-- Devolve a canônica que JÁ existe (regra do item 3), ou null se ninguém tem o
-- e-mail. É o que o processador consulta antes de gravar uma venda sem id de
-- contato: se a pessoa já existe pelo Guru, a venda do Kirvano entra direto
-- nela, e a lista nem chega a ter a linha duplicada.
create or replace function calendario.guru_comprador_por_email(p_email text)
returns text
language sql
stable
security definer
set search_path to 'calendario', 'public'
as $$
  with e as (
    select nullif(lower(btrim(p_email)), '') as v
     where auth.uid() is null or calendario.has_role(auth.uid(), 'admin')
  )
  select c.comprador_id
    from calendario.guru_compradores c, e
   where e.v is not null
     and (
       -- Contato do Guru: casa pelo e-mail normalizado da linha.
       (c.comprador_id not like 'email:%' and c.email_norm = e.v)
       -- Linha 'email:': casa pela CHAVE, que já é o e-mail normalizado. Uma
       -- 'email:' de outro e-mail que por acaso tenha este na coluna email não
       -- é desta pessoa para efeito de chave.
       or c.comprador_id = 'email:' || e.v
     )
   order by (c.comprador_id like 'email:%'),  -- contato do Guru primeiro
            c.criado_em,
            c.comprador_id
   limit 1;
$$;

comment on function calendario.guru_comprador_por_email(text) is
  'Comprador canônico de um e-mail: contato do Guru mais antigo, senão a linha email:. Null se ninguém tem o e-mail.';

-- ── 2. Juntar as linhas 'email:' na canônica ──────────────────────────────
-- Com p_email: só aquele e-mail (é o que o processador chama depois de gravar
-- uma venda do Guru, para absorver uma linha antiga do Kirvano). Sem p_email:
-- todo e-mail que tem ao mesmo tempo linha 'email:' e contato do Guru (é o que
-- o importador chama no fim da rodada e o que esta migração roda uma vez).
--
-- Chamar de novo não faz nada: depois da fusão não sobra linha 'email:' com
-- contato do Guru ao lado. Por isso ela pode ser chamada a cada venda sem
-- medo, e só recalcula o resumo quando de fato fundiu alguma coisa.
--
-- Custo, medido em 14/09/2026 num ensaio com rollback sobre a base real: sem
-- nada a fundir, a varredura inteira leva uns 4 ms; forçando uma linha 'email:'
-- para cada um dos 1826 e-mails do Guru, 1826 fusões levaram uns 3 s. O
-- importador chama pelo PostgREST, onde o limite por comando é 8 s, então só um
-- acúmulo de milhares de linhas 'email:' com contato do Guru ao lado chegaria
-- perto disso, e o processador e a importação por planilha já gravam na
-- canônica justamente para esse acúmulo não existir.
create or replace function calendario.guru_unir_compradores_por_email(p_email text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'calendario', 'public'
as $$
declare
  v_email      text := nullif(lower(btrim(p_email)), '');
  v_alvo       text;
  v_canonica   text;
  v_can        record;
  v_fundida    record;
  v_n          integer;
  v_fundiu     boolean;
  v_emails     integer := 0;
  v_linhas     integer := 0;
  v_vendas     integer := 0;
  v_conflitos  jsonb   := '[]'::jsonb;
begin
  -- Mesmo portão das outras RPCs sobre guru_*: servidor (sem auth.uid()) ou
  -- admin. O grant já barra authenticated; a checagem aqui é a segunda tranca,
  -- para o dia em que alguém conceder sem ler o corpo.
  if auth.uid() is not null and not calendario.has_role(auth.uid(), 'admin') then
    return jsonb_build_object('emails', 0, 'linhas_fundidas', 0, 'vendas_movidas', 0,
                              'conflitos', 0, 'conflitos_detalhe', '[]'::jsonb);
  end if;

  -- Veio e-mail em branco: não é "todos", é nada. Tratar '' como null faria um
  -- chamador com e-mail vazio disparar a varredura inteira sem querer.
  if p_email is not null and v_email is null then
    return jsonb_build_object('emails', 0, 'linhas_fundidas', 0, 'vendas_movidas', 0,
                              'conflitos', 0, 'conflitos_detalhe', '[]'::jsonb);
  end if;

  for v_alvo in
    select v_email where v_email is not null
    union
    select distinct g.email_norm
      from calendario.guru_compradores g
     where v_email is null
       and g.comprador_id not like 'email:%'
       and coalesce(g.email_norm, '') <> ''
       and exists (select 1 from calendario.guru_compradores x
                    where x.comprador_id = 'email:' || g.email_norm)
    order by 1
  loop
    v_canonica := calendario.guru_comprador_por_email(v_alvo);

    -- Sem contato do Guru a canônica é a própria 'email:' (ou ninguém): não há
    -- em quem fundir.
    continue when v_canonica is null or v_canonica like 'email:%';

    -- Trava a canônica antes de mexer. Duas fusões do mesmo e-mail (processador
    -- e importador ao mesmo tempo) ficam em fila: a segunda espera e vê o estado
    -- já fundido.
    --
    -- É "for no key update" e não "for update" de propósito. A canônica nunca é
    -- apagada nem troca de chave, então não há por que barrar a checagem da
    -- chave estrangeira de quem grava venda nela (que pede "for key share"). Com
    -- "for update", uma venda do Kirvano sendo regravada pelo processador para a
    -- canônica neste instante travaria a linha da venda e esperaria a canônica,
    -- enquanto a fusão esperaria a linha da venda para movê-la: impasse
    -- (deadlock) e uma das duas cai com erro.
    perform 1 from calendario.guru_compradores
      where comprador_id = v_canonica for no key update;

    v_fundiu := false;

    for v_fundida in
      select c.*
        from calendario.guru_compradores c
       where c.comprador_id = 'email:' || v_alvo
       order by c.criado_em, c.comprador_id
         for update
    loop
      -- Relida a cada volta de propósito: se houvesse mais de uma linha, a
      -- segunda precisa enxergar o que a primeira já preencheu.
      select * into v_can from calendario.guru_compradores
       where comprador_id = v_canonica;

      if v_can.user_id is not null and v_fundida.user_id is not null
         and v_can.user_id <> v_fundida.user_id then
        v_conflitos := v_conflitos || jsonb_build_object(
          'email', v_alvo,
          'canonica', v_canonica,
          'fundida', v_fundida.comprador_id,
          'user_id_mantido', v_can.user_id,
          'user_id_descartado', v_fundida.user_id
        );
      end if;

      -- Vendas ANTES do delete: o ON DELETE CASCADE apagaria as vendas junto.
      update calendario.guru_vendas
         set comprador_id = v_canonica
       where comprador_id = v_fundida.comprador_id;
      get diagnostics v_n = row_count;
      v_vendas := v_vendas + v_n;

      -- Só o que está vazio na canônica. Texto em branco conta como vazio. O
      -- valor que ela já tem fica exatamente como está (sem nem um btrim), para
      -- a fusão não "mexer" em cadastro do Guru que não precisava.
      update calendario.guru_compradores c
         set nome          = coalesce(case when nullif(btrim(c.nome), '') is null
                                           then nullif(btrim(v_fundida.nome), '') end, c.nome),
             telefone      = coalesce(case when nullif(btrim(c.telefone), '') is null
                                           then nullif(btrim(v_fundida.telefone), '') end, c.telefone),
             doc_hash      = coalesce(c.doc_hash, v_fundida.doc_hash),
             user_id       = coalesce(c.user_id, v_fundida.user_id),
             -- least ignora nulo: fica o mais antigo dos que existem.
             cadastro_guru = least(c.cadastro_guru, v_fundida.cadastro_guru),
             atualizado_em = now()
       where c.comprador_id = v_canonica;

      delete from calendario.guru_compradores
       where comprador_id = v_fundida.comprador_id;

      v_linhas := v_linhas + 1;
      v_fundiu := true;
    end loop;

    if v_fundiu then
      v_emails := v_emails + 1;
      -- O resumo da canônica passa a contar as vendas que chegaram agora.
      perform calendario.guru_resumir_compradores(v_canonica);
    end if;
  end loop;

  return jsonb_build_object(
    'emails', v_emails,
    'linhas_fundidas', v_linhas,
    'vendas_movidas', v_vendas,
    'conflitos', jsonb_array_length(v_conflitos),
    'conflitos_detalhe', v_conflitos
  );
end;
$$;

comment on function calendario.guru_unir_compradores_por_email(text) is
  'Funde as linhas email: no contato do Guru com o mesmo e-mail. Sem argumento, varre todos. Chamar de novo não faz nada.';

-- ── 3. Fechar antes de conceder ───────────────────────────────────────────
-- `create function` concede execute a PUBLIC, e no Supabase os privilégios
-- padrão do schema concedem também a anon e authenticated. O schema calendario
-- é exposto no PostgREST: sem este revoke, qualquer pessoa com a chave anônima
-- descobriria quem comprou pelo e-mail e poderia apagar linha da lista.
revoke execute on function calendario.guru_comprador_por_email(text)        from public, anon, authenticated;
revoke execute on function calendario.guru_unir_compradores_por_email(text) from public, anon, authenticated;
grant  execute on function calendario.guru_comprador_por_email(text)        to service_role;
grant  execute on function calendario.guru_unir_compradores_por_email(text) to service_role;

-- ── 4. Juntar o que já existe ─────────────────────────────────────────────
-- Uma vez, na aplicação. Em 14/09/2026 era um e-mail só: o comprador de teste
-- do Kirvano ('email:regra3.cursos@gmail.com'), que também é contato do Guru.
select calendario.guru_unir_compradores_por_email(null);
