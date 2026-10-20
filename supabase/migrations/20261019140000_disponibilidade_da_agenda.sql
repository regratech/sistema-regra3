-- Disponibilidade da agenda de cada pessoa da equipe (19/10/2026). Pedido da
-- dona: "coloca uma opção de ligar agenda, porque vamos pedir para o agente
-- verificar a agenda dos nossos funcionários que estão disponíveis; ele vai
-- olhar a agenda e sugerir uma data e horário baseado no tempo livre. Tanto o
-- próprio usuário como o admin vão habilitar se a agenda dele está
-- disponível" e "cada usuário tem a sua disponibilidade; horários que ele não
-- tem disponível ficam trancados em cinza, como no Teams".
--
--   * crm_disponibilidade: uma linha por pessoa da equipe (public.usuario):
--     agenda_ligada (o agente pode marcar reunião com ela), os horários livres
--     para reunião por dia da semana (vários períodos no dia: 09:00 a 12:00 e
--     14:00 a 18:00), a duração da reunião e a folga entre uma e outra.
--   * crm_horarios_livres(empresa, de, até, duração, pessoas): os horários
--     livres de quem ligou a agenda, tirando o que já está marcado
--     (compromisso pedido ou confirmado, degustação ativa) e o que já passou.
--     É o que o agente lê para sugerir data e hora.
--
-- Quem mexe: a própria pessoa, o gestor do buffet (dono ou gerente) e o admin
-- da Regra 3. Todo mundo do buffet lê (a agenda mostra o cinza de cada um).
set local lock_timeout = '5s';

create table if not exists public.crm_disponibilidade (
  usuario_id     uuid primary key references public.usuario(id) on delete cascade,
  empresa_id     uuid not null references public.empresa(id) on delete cascade,
  agenda_ligada  boolean not null default false,
  -- [{ "dia": 1, "inicio": "09:00", "fim": "12:00" }, ...]; dia 0 = domingo.
  horarios       jsonb not null default '[]'::jsonb,
  duracao_min    integer not null default 60,
  intervalo_min  integer not null default 0,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references public.usuario(id) on delete set null,
  constraint crm_disponibilidade_horarios check (jsonb_typeof(horarios) = 'array' and jsonb_array_length(horarios) <= 70),
  constraint crm_disponibilidade_duracao check (duracao_min between 15 and 480),
  constraint crm_disponibilidade_intervalo check (intervalo_min between 0 and 240)
);

create index if not exists idx_crm_disponibilidade_empresa on public.crm_disponibilidade (empresa_id);

comment on table public.crm_disponibilidade is
  'Disponibilidade de cada pessoa da equipe para reunião: agenda ligada para o agente, períodos livres por dia da semana, duração e folga.';

-- O buffet é sempre o da pessoa, e cada período é um horário de verdade
-- ("09:00" < "12:00", dia de 0 a 6): o que chega torto não entra.
create or replace function private.crm_disponibilidade_conferir()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  _p jsonb;
begin
  select u.empresa_id into new.empresa_id from public.usuario u where u.id = new.usuario_id;
  if new.empresa_id is null then
    raise exception 'Pessoa da equipe não encontrada' using errcode = 'foreign_key_violation';
  end if;
  for _p in select * from jsonb_array_elements(new.horarios) loop
    if jsonb_typeof(_p) <> 'object'
       or coalesce((_p ->> 'dia')::int, -1) not between 0 and 6
       or coalesce(_p ->> 'inicio', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(_p ->> 'fim', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$'
       or (_p ->> 'inicio') >= (_p ->> 'fim') then
      raise exception 'Horário inválido na disponibilidade: %', _p using errcode = 'check_violation';
    end if;
  end loop;
  new.atualizado_em := now();
  select u.id into new.atualizado_por from public.usuario u where u.auth_user_id = auth.uid() limit 1;
  return new;
end;
$fn$;

drop trigger if exists crm_disponibilidade_conferir on public.crm_disponibilidade;
create trigger crm_disponibilidade_conferir before insert or update on public.crm_disponibilidade
  for each row execute function private.crm_disponibilidade_conferir();

alter table public.crm_disponibilidade enable row level security;
revoke all on public.crm_disponibilidade from anon;
grant select, insert, update, delete on public.crm_disponibilidade to authenticated;

drop policy if exists crm_disponibilidade_leitura on public.crm_disponibilidade;
create policy crm_disponibilidade_leitura on public.crm_disponibilidade for select to authenticated
  using (empresa_id = private.current_empresa_id() or private.e_admin());

-- Escreve a própria pessoa, o gestor do buffet dela ou o admin.
drop policy if exists crm_disponibilidade_escrita on public.crm_disponibilidade;
create policy crm_disponibilidade_escrita on public.crm_disponibilidade for all to authenticated
  using (
    private.e_admin()
    or exists (select 1 from public.usuario u where u.id = crm_disponibilidade.usuario_id and u.auth_user_id = auth.uid())
    or (private.e_gestor_crm() and empresa_id = private.current_empresa_id())
  )
  with check (
    private.e_admin()
    or exists (select 1 from public.usuario u where u.id = crm_disponibilidade.usuario_id and u.auth_user_id = auth.uid())
    or (private.e_gestor_crm() and empresa_id = private.current_empresa_id())
  );

-- ── Os horários livres (o que o agente lê) ──────────────────────────────────
create or replace function public.crm_horarios_livres(
  p_empresa uuid,
  p_de date,
  p_ate date,
  p_duracao_min integer default null,
  p_usuarios uuid[] default null
)
returns table (usuario_id uuid, nome text, inicio timestamptz, fim timestamptz)
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
begin
  -- Só do próprio buffet; o admin e o serviço (o agente) leem de qualquer um.
  if not (coalesce(auth.role(), '') = 'service_role' or private.e_admin() or private.current_empresa_id() = p_empresa) then
    raise exception 'Sem acesso à agenda deste buffet' using errcode = 'insufficient_privilege';
  end if;
  if p_ate < p_de or p_ate - p_de > 62 then
    raise exception 'Peça no máximo 62 dias de uma vez' using errcode = 'invalid_parameter_value';
  end if;

  return query
  with pessoas as (
    select d.usuario_id, u.nome, d.horarios,
           coalesce(p_duracao_min, d.duracao_min) as duracao, d.intervalo_min
      from public.crm_disponibilidade d
      join public.usuario u on u.id = d.usuario_id and coalesce(u.ativo, true)
     where d.empresa_id = p_empresa and d.agenda_ligada
       and (p_usuarios is null or d.usuario_id = any (p_usuarios))
  ),
  periodos as (
    -- Cada período livre em cada dia pedido, no horário de Brasília.
    select p.usuario_id, p.nome, p.duracao, p.intervalo_min,
           ((dia::date + (h ->> 'inicio')::time) at time zone 'America/Sao_Paulo') as abre,
           ((dia::date + case when h ->> 'fim' = '24:00' then interval '24 hours' else (h ->> 'fim')::time::interval end)
              at time zone 'America/Sao_Paulo') as fecha
      from pessoas p
      cross join generate_series(p_de, p_ate, interval '1 day') as dia
      cross join jsonb_array_elements(p.horarios) as h
     where (h ->> 'dia')::int = extract(dow from dia)::int
  ),
  vagas as (
    select pe.usuario_id, pe.nome, s as inicio, s + make_interval(mins => pe.duracao) as fim
      from periodos pe
      cross join generate_series(pe.abre, pe.fecha - make_interval(mins => pe.duracao),
                                 make_interval(mins => pe.duracao + pe.intervalo_min)) as s
  )
  select v.usuario_id, v.nome, v.inicio, v.fim
    from vagas v
   where v.inicio > now()
     -- Fora o que já está marcado com a pessoa (responsável ou participante).
     and not exists (
       select 1 from public.crm_compromisso c
        where c.empresa_id = p_empresa and c.status in ('solicitado', 'confirmado')
          and (c.responsavel_usuario_id = v.usuario_id or v.usuario_id = any (coalesce(c.participantes_usuario_ids, '{}')))
          and c.inicio < v.fim and coalesce(c.fim, c.inicio + interval '1 hour') > v.inicio)
     and not exists (
       select 1 from public.crm_degustacao g
        where g.empresa_id = p_empresa and g.status = 'ativa'
          and (g.responsavel_usuario_id = v.usuario_id or v.usuario_id = any (coalesce(g.participantes_usuario_ids, '{}')))
          and g.inicio < v.fim and coalesce(g.fim, g.inicio + interval '1 hour') > v.inicio)
   order by v.inicio, v.nome;
end;
$fn$;

revoke execute on function public.crm_horarios_livres(uuid, date, date, integer, uuid[]) from public, anon;
grant execute on function public.crm_horarios_livres(uuid, date, date, integer, uuid[]) to authenticated, service_role;

notify pgrst, 'reload schema';
