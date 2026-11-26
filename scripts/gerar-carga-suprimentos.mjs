// Gera a migração dos suprimentos do Meu Buffet a partir do JSON revisado.
//
// Uso:  node scripts/gerar-carga-suprimentos.mjs            grava a migração
//       node scripts/gerar-carga-suprimentos.mjs --stdout            só imprime a migração
//       node scripts/gerar-carga-suprimentos.mjs --stdout-rollback   só imprime o ROLLBACK
//
// Grava a migração e o ROLLBACK juntos, para os nomes dos dois nunca divergirem.
//
// Determinístico: a mesma entrada dá sempre o mesmo arquivo, byte a byte.
// A chave de busca repete a de src/itens/dominio/itens.ts (chaveDeBusca).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRADA = join(raiz, 'supabase/cargas/suprimentos-meubuffet.json');
const NOME = '20261124122000_cadastro_suprimentos_meubuffet.sql';
const SAIDA = join(raiz, 'supabase/migrations', NOME);
const SAIDA_ROLLBACK = join(raiz, 'supabase/migrations', `ROLLBACK-${NOME}`);

const SUBCATEGORIAS = ['Descartáveis', 'Escritório', 'Higiene', 'Limpeza'];
const UNIDADES = ['g', 'kg', 'ml', 'L', 'und'];

const chaveDeBusca = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const texto = (s) => (s === null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const numero = (n) => {
  if (n === null) return 'null';
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`Número inválido: ${n}`);
  return String(n);
};

function conferir(carga) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(carga.extraido_em)) throw new Error('extraido_em precisa ser AAAA-MM-DD');
  const vistas = new Set();
  for (const i of carga.itens) {
    if (!i.nome || !i.nome.trim()) throw new Error('Item sem nome');
    if (!SUBCATEGORIAS.includes(i.subcategoria)) throw new Error(`Subcategoria inválida em "${i.nome}"`);
    if (!UNIDADES.includes(i.unidade)) throw new Error(`Unidade inválida em "${i.nome}"`);
    if (!(i.quantidade_embalagem > 0)) throw new Error(`Quantidade da embalagem deve ser maior que zero em "${i.nome}"`);
    if (i.preco_embalagem !== null && !(i.preco_embalagem > 0)) throw new Error(`Preço inválido em "${i.nome}"`);
    const chave = chaveDeBusca(i.nome);
    if (vistas.has(chave)) throw new Error(`Nome repetido: "${i.nome}"`);
    vistas.add(chave);
  }
}

export function gerar(carga) {
  conferir(carga);
  const n = carga.itens.length;
  const fora = carga.fora_desta_carga?.itens ?? [];
  const linhas = carga.itens.map((i) =>
    `(${[texto(i.nome), texto(i.subcategoria), texto(i.unidade), numero(i.preco_embalagem), numero(i.quantidade_embalagem), texto(i.observacoes)].join(', ')})`,
  );
  const [data, fonte] = [texto(carga.extraido_em), texto(carga.fonte)];
  return `-- Cadastro de itens (passo 1): os suprimentos do ${carga.fonte} na biblioteca da Regra 3.
--
-- GERADO por scripts/gerar-carga-suprimentos.mjs a partir de
-- supabase/cargas/suprimentos-meubuffet.json. Não edite à mão: corrija o JSON e gere de novo.
--
-- Fonte: "Nossos modelos" > "Suprimentos – ${carga.fonte}", tirados em ${carga.extraido_em}.
-- São ${n} itens, todos suprimentos da biblioteca (empresa_id nulo), com o preço da
-- embalagem e o tamanho dela como o ${carga.fonte} mostra. A categoria é a subcategoria de lá;
-- a subcategoria do item fica vazia, e suprimento não tem fator de correção (fc nulo).
-- A fonte e a data do preço ficam em preco_base_fonte e preco_base_data.
--
-- Ficaram de fora, por decisão do usuário (23/11/2026), porque o ${carga.fonte} não traz a
-- quantidade da embalagem deles: ${fora.length} itens (${fora.join('; ')}).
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
${linhas.join(',\n')}
)
insert into public.cad_item
  (empresa_id, tipo, nome, categoria, subcategoria, unidade, fc,
   preco_embalagem, quantidade_embalagem, preco_base_fonte, preco_base_data, observacoes)
select null, 'suprimento', d.nome::text, d.categoria::text, null, d.unidade::text, null,
       d.preco::numeric, d.embalagem::numeric, ${fonte}, ${data}::date, d.observacoes::text
  from dados d
 where not exists (
   select 1 from public.cad_item i
    where i.empresa_id is null and i.tipo = 'suprimento'
      and lower(btrim(i.nome)) = lower(btrim(d.nome))
 );

-- Conferência (rodar à mão)
-- select count(*) from public.cad_item where empresa_id is null and tipo = 'suprimento' and preco_base_fonte = ${fonte}; -- ${n}
`;
}

/**
 * O desfazer apaga pelo NOME (os mesmos da carga), não pela fonte: depois que o
 * admin corrige o preço de um item, preco_base_fonte vira 'Regra 3' e a fonte
 * deixaria o item para trás.
 */
export function gerarRollback(carga) {
  conferir(carga);
  const nomes = carga.itens.map((i) => `(${texto(i.nome)})`).join(',\n');
  return `-- Desfaz ${NOME}: saem de cad_item os
-- suprimentos da biblioteca da Regra 3 que vieram do ${carga.fonte} (${carga.itens.length} itens).
-- As tabelas, os itens da base e os itens criados à mão com outro nome ficam.
--
-- GERADO por scripts/gerar-carga-suprimentos.mjs junto com a migração: os nomes
-- vêm do mesmo JSON. Não edite à mão.
--
-- APAGA DADO: todo suprimento da biblioteca com um destes nomes, inclusive o
-- que o admin corrigiu depois da carga (preço ou embalagem mudados, fonte do
-- preço já trocada) e um item criado à mão com o mesmo nome. Se já houve
-- correção, exporte antes (select na cad_item com os mesmos filtros do delete).
-- Cópias de buffet que apontam para esses itens (origem_id) ficam, com origem_id nulo.
-- Vínculos de fornecedor desses itens caem junto (on delete cascade).
set local lock_timeout = '5s';

delete from public.cad_item
 where empresa_id is null and tipo = 'suprimento'
   and lower(btrim(nome)) in (
     select lower(btrim(n.nome)) from (values
${nomes}
     ) as n(nome)
   );
`;
}

const carga = JSON.parse(readFileSync(ENTRADA, 'utf8'));
const sql = gerar(carga);
const desfazer = gerarRollback(carga);
if (process.argv.includes('--stdout')) process.stdout.write(sql);
else if (process.argv.includes('--stdout-rollback')) process.stdout.write(desfazer);
else {
  writeFileSync(SAIDA, sql);
  writeFileSync(SAIDA_ROLLBACK, desfazer);
  console.log(`Gerado: ${SAIDA} e ${SAIDA_ROLLBACK} (${carga.itens.length} itens)`);
}
