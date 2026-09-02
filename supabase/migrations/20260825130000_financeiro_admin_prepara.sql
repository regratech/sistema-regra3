-- Financeiro: o admin também precisa preparar o buffet que está olhando.
--
-- `minha_empresa_financeiro()` resolve pela SESSÃO — provisiona a empresa do
-- próprio usuário e semeia o catálogo do método. O admin do Regra 3 não passa
-- por ali: ele escolhe um buffet no seletor e cai direto na empresa do aluno,
-- que pode nunca ter aberto o Financeiro e por isso não ter categoria nenhuma.
-- Sem esta função, a tela abriria vazia para o admin e o dropdown de custos não
-- teria a lista da planilha.
--
-- Escrita: só admin. Devolve o empresa_id preparado, ou null se o chamador não
-- for admin (a tela trata como "sem acesso a este buffet").
create or replace function public.fin_preparar_buffet(p_empresa_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not private.e_admin() then
    return null;
  end if;
  if not exists (select 1 from public.empresa where id = p_empresa_id) then
    return null;
  end if;
  perform public.fin_seed_empresa(p_empresa_id);
  return p_empresa_id;
end;
$$;

grant execute on function public.fin_preparar_buffet(uuid) to authenticated;
revoke execute on function public.fin_preparar_buffet(uuid) from anon;
