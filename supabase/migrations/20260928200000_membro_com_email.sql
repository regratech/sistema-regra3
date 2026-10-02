-- Membro de Minha equipe sempre com e-mail.
--
-- O e-mail é o login do membro e o endereço da recuperação de senha: sem ele
-- ninguém consegue criar o acesso da pessoa (pedido do dono, 28/09/2026). A
-- tela já exige; aqui a regra vale para todo caminho (painel do Admin, Edge
-- Functions).
--
-- Membro novo nasce com e-mail, e quem tem e-mail não fica sem. Se algum dia
-- aparecer membro antigo sem e-mail, ele continua podendo mudar de nome, cargo
-- e papel: a lista mostra "Falta o e-mail" e a ficha só salva com ele. Um
-- e-mail só por equipe.
set local lock_timeout = '5s';

-- Quem está sem e-mail hoje são as pessoas de demonstração e a Aline, de teste
-- (28/09/2026). Pedido do dono: e-mail fictício, no domínio do próprio Regra 3
-- ("patricia.nogueira@demo.regra3.com.br"), para nada chegar a um estranho se
-- algum dia sair e-mail para eles.
update calendario.members
   set email = translate(lower(btrim(name)),
                         'áàâãäéèêëíìîïóòôõöúùûüç ',
                         'aaaaaeeeeiiiiooooouuuuc.') || '@demo.regra3.com.br'
 where nullif(btrim(coalesce(email, '')), '') is null;

create or replace function calendario.membro_exige_email()
returns trigger
language plpgsql
set search_path to ''
as $fn$
begin
  -- Gravado como o sistema grava e-mail: minúsculo e sem espaço nas pontas.
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  if new.email is null then
    if tg_op = 'INSERT' then
      raise exception 'Informe o e-mail do membro' using errcode = 'check_violation';
    end if;
    if old.email is not null then
      raise exception 'O e-mail do membro não pode ficar vazio' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if new.email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'O e-mail % não está no formato de e-mail', new.email using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke execute on function calendario.membro_exige_email() from public, anon, authenticated;

drop trigger if exists trg_membro_exige_email on calendario.members;
create trigger trg_membro_exige_email
  before insert or update of email on calendario.members
  for each row execute function calendario.membro_exige_email();

create unique index if not exists uq_members_email_por_dono
  on calendario.members (owner_id, lower(btrim(email)))
  where email is not null;
