-- Venda da Kirvano sem oferta: o PRODUTO faz as vezes de oferta.
--
-- Decisão do dono em 15/09/2026: a Kirvano nem sempre manda offer_id, e a venda
-- sem oferta ficava de fora de tudo que é por oferta (tabela de Ofertas,
-- vencimento, grupo da oferta). Agora o id da oferta é o id do produto
-- ('kirvano:<id do produto>') e o nome é o do produto.
--
-- O kirvano-webhook passa a gravar assim nas vendas novas (código pronto, deploy
-- só quando o dono mandar). Esta migração acerta o que JÁ chegou: em 15/09/2026,
-- uma venda paga (Mesas & Receitas, kirvano:XJN9ML47) e o evento dela, em revisão.

-- 1. A venda.
update calendario.guru_vendas v
   set oferta_id   = v.produto_id,
       oferta_nome = coalesce(nullif(btrim(v.oferta_nome), ''), v.produto_nome)
 where v.origem = 'kirvano'
   and v.oferta_id is null
   and v.produto_id is not null;

-- 2. O evento: a coluna e o payload normalizado, que é o que o guru-processador
--    lê ao reprocessar (product.offer.id e items[].offer).
update calendario.guru_eventos e
   set oferta_id = e.produto_id,
       payload = case
         when jsonb_typeof(e.payload -> 'product' -> 'offer') = 'object'
              and (e.payload -> 'product' -> 'offer' ->> 'id') is null
           then jsonb_set(e.payload, '{product,offer,id}', to_jsonb(e.produto_id))
         else e.payload
       end
 where e.origem = 'kirvano'
   and e.oferta_id is null
   and e.produto_id is not null;

-- Os order bumps do payload: item sem oferta leva o próprio produto.
update calendario.guru_eventos e
   set payload = jsonb_set(e.payload, '{items}', (
         select coalesce(jsonb_agg(
                  case when it ? 'offer' and (it ->> 'offer') is null and (it ->> 'internal_id') is not null
                       then jsonb_set(it, '{offer}', it -> 'internal_id')
                       else it end), '[]'::jsonb)
           from jsonb_array_elements(e.payload -> 'items') it))
 where e.origem = 'kirvano'
   and jsonb_typeof(e.payload -> 'items') = 'array'
   and exists (select 1 from jsonb_array_elements(e.payload -> 'items') it
                where it ? 'offer' and (it ->> 'offer') is null);
