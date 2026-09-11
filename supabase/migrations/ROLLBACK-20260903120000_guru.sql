-- ════════════════════════════════════════════════════════════════════════════
-- ROLLBACK da 20260903120000_guru.sql
-- ════════════════════════════════════════════════════════════════════════════
-- NÃO é uma migration: é o desfazer, para rodar à mão se a de cima causar
-- problema. Por isso o nome não segue o padrão de timestamp — o CLI ignora
-- arquivos que não começam com data.
--
-- Desfaz na ordem inversa. As tabelas do Guru caem inteiras (nenhuma delas
-- existia antes, e na fase 1 elas só têm dado que o próprio Guru colocou); o
-- que exige cuidado são as três mudanças em tabela viva.
--
-- ⚠ ANTES DE RODAR: se já houve venda processada, `guru_direitos` e
--   `guru_base_manual` guardam a única memória de quem recebeu acesso por
--   compra. Exporte antes:
--     select * from calendario.guru_direitos;
--     select * from calendario.guru_base_manual;
--     select * from calendario.guru_eventos;
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. Devolver o acesso ao estado anterior ────────────────────────────────
-- O grupo padrão volta para "Todos". Isso RESTAURA o comportamento antigo:
-- quem não tem vínculo volta a enxergar as 10 funcionalidades. Em dois passos,
-- pelo mesmo motivo da ida: `access_groups_um_padrao` é verificado linha a
-- linha.
update calendario.access_groups set is_default = false where is_default and slug <> 'todos';
update calendario.access_groups set is_default = true  where slug = 'todos' and not is_default;

-- Quem o Guru tiver movido para "nenhum" volta para a base manual que estava
-- congelada. Rodar ANTES de derrubar guru_base_manual.
update calendario.user_access_groups uag
   set group_id = b.group_id, updated_at = now()
  from calendario.guru_base_manual b
 where b.user_id = uag.user_id
   and b.group_id is not null
   and b.group_id <> uag.group_id;

-- ── 2. Reabrir profiles ─────────────────────────────────────────────────────
grant update, insert, delete on calendario.profiles to authenticated;
drop index if exists calendario.uniq_profiles_email;

-- ── 3. Funções ──────────────────────────────────────────────────────────────
drop function if exists calendario.guru_aplicar_grupo(uuid);
drop function if exists calendario.guru_snapshot_base(uuid);
drop function if exists calendario.guru_user_por_email(text);
drop function if exists calendario.guru_avancar_objeto(text, text, text, timestamptz, text, uuid, text);

-- ── 4. Tabelas ──────────────────────────────────────────────────────────────
-- Ordem: as que têm FK para as outras primeiro. `cascade` resolve o resto.
drop table if exists calendario.guru_envio_email cascade;
drop table if exists calendario.guru_pendencias  cascade;
drop table if exists calendario.guru_direitos    cascade;
drop table if exists calendario.guru_ofertas     cascade;
drop table if exists calendario.guru_produtos    cascade;
drop table if exists calendario.guru_objeto      cascade;
drop table if exists calendario.guru_eventos     cascade;
drop table if exists calendario.guru_base_manual cascade;
drop table if exists calendario.guru_conta       cascade;
drop table if exists calendario.guru_config      cascade;
drop table if exists calendario.guru_status      cascade;

-- ── 5. A coluna de prioridade ───────────────────────────────────────────────
-- Por último: guru_aplicar_grupo a lia, e ela já caiu.
alter table calendario.access_groups drop column if exists prioridade;

-- Confira o resultado ANTES de confirmar:
--   select slug, name, is_default from calendario.access_groups order by sort_order;
--   select count(*) from calendario.user_access_groups;   -- esperado: 23
--   select to_regclass('calendario.guru_eventos');        -- esperado: null
commit;
