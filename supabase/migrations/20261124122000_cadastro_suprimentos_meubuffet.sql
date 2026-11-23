-- Cadastro de itens (passo 1): os suprimentos do Meu Buffet na biblioteca da Regra 3.
--
-- GERADO por scripts/gerar-carga-suprimentos.mjs a partir de
-- supabase/cargas/suprimentos-meubuffet.json. Não edite à mão: corrija o JSON e gere de novo.
--
-- Fonte: "Nossos modelos" > "Suprimentos – Meu Buffet", tirados em 2026-11-23.
-- São 13 itens, todos suprimentos da biblioteca (empresa_id nulo), com o preço da
-- embalagem e o tamanho dela como o Meu Buffet mostra. A categoria é a subcategoria de lá;
-- a subcategoria do item fica vazia, e suprimento não tem fator de correção (fc nulo).
-- A fonte e a data do preço ficam em preco_base_fonte e preco_base_data.
--
-- Ficaram de fora, por decisão do usuário (23/11/2026), porque o Meu Buffet não traz a
-- quantidade da embalagem deles: 4 itens (Detergente Neutro; Alcool gel; Álcool 70; Papel Toalha - Interfolha).
-- Entram numa carga futura, quando a quantidade for conferida.
--
-- Pode rodar de novo: só entra o nome que ainda não existe entre os suprimentos
-- da biblioteca (compara pelo nome sem espaços nas pontas e em minúsculas).
set local lock_timeout = '5s';

do $pre$
begin
  if to_regclass('public.cad_item') is null then
    raise exception 'Aplique antes: 20261124120000_cadastro_itens (public.cad_item)';
  end if;
end
$pre$;

with dados(nome, categoria, unidade, preco, embalagem, observacoes) as (values
('Rolo pano multiuso 600 unid.', 'Higiene', 'und', 79, 600, null),
('Rolo pano multiuso 60unid.', 'Higiene', 'und', 15.45, 60, null),
('Luva nitrílica preta com 100 unid.', 'Descartáveis', 'und', 21.99, 100, null),
('Luva nitrílica branca com 100 unid.', 'Descartáveis', 'und', 12.99, 100, null),
('Palito de bambu', 'Descartáveis', 'und', 29, 100, 'Quantidade deduzida do preço por unidade no Meu Buffet.'),
('Esponja de fibra sintética (fibraço)', 'Higiene', 'und', 2.3, 1, null),
('Esponja de louça', 'Higiene', 'und', 1.8, 1, null),
('Saco de lixo 100 lts', 'Higiene', 'und', 43, 100, 'Quantidade deduzida do preço por unidade no Meu Buffet.'),
('Bobina de Plástico filme 60mX800', 'Descartáveis', 'und', 21.28, 1, null),
('Bobina de saco descartável 25x35 com 500 unid.', 'Descartáveis', 'und', 22.97, 500, null),
('Papel manteiga 28cmX50m', 'Descartáveis', 'und', 20.9, 1, null),
('Papel alumínio 30cmX100m', 'Descartáveis', 'und', 52.79, 1, null),
('Pacote de touca de cabelo com 100 unid.', 'Descartáveis', 'und', 15.4, 100, null)
)
insert into public.cad_item
  (empresa_id, tipo, nome, categoria, subcategoria, unidade, fc,
   preco_embalagem, quantidade_embalagem, preco_base_fonte, preco_base_data, observacoes)
select null, 'suprimento', d.nome::text, d.categoria::text, null, d.unidade::text, null,
       d.preco::numeric, d.embalagem::numeric, 'Meu Buffet', '2026-11-23'::date, d.observacoes::text
  from dados d
 where not exists (
   select 1 from public.cad_item i
    where i.empresa_id is null and i.tipo = 'suprimento'
      and lower(btrim(i.nome)) = lower(btrim(d.nome))
 );

-- Conferência (rodar à mão)
-- select count(*) from public.cad_item where empresa_id is null and tipo = 'suprimento' and preco_base_fonte = 'Meu Buffet'; -- 13
