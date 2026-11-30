// Gera a migração dos materiais do Meu Buffet (Acervo) a partir do JSON revisado.
//
// Uso:  node scripts/gerar-carga-acervo.mjs            grava a migração
//       node scripts/gerar-carga-acervo.mjs --stdout            só imprime a migração
//       node scripts/gerar-carga-acervo.mjs --stdout-rollback   só imprime o ROLLBACK
//
// Grava a migração e o ROLLBACK juntos, para os pares nome + subcategoria dos dois nunca divergirem.
//
// Determinístico: a mesma entrada dá sempre o mesmo arquivo, byte a byte.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRADA = join(raiz, 'supabase/cargas/acervo-meubuffet.json');
const NOME = '20261127121000_cadastro_acervo_meubuffet.sql';
const SAIDA = join(raiz, 'supabase/migrations', NOME);
const SAIDA_ROLLBACK = join(raiz, 'supabase/migrations', `ROLLBACK-${NOME}`);
const FATOR = 12;

const texto = (s) => (s === null || s === undefined ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const numero = (n) => {
  if (n === null) return 'null';
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`Número inválido: ${n}`);
  return String(n);
};
// Mesma comparação do banco: lower(btrim(nome)) e a subcategoria como veio.
const par = (i) => `${i.nome.trim().toLowerCase()}|${i.subcategoria}`;

function conferir(carga) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(carga.extraido_em)) throw new Error('extraido_em precisa ser AAAA-MM-DD');
  const vistos = new Set();
  for (const i of carga.itens) {
    if (!i.nome || !i.nome.trim()) throw new Error('Material sem nome');
    if (!i.subcategoria || !i.subcategoria.trim()) throw new Error(`Subcategoria vazia em "${i.nome}"`);
    if (i.preco_compra !== null && !(i.preco_compra > 0)) throw new Error(`Preço inválido em "${i.nome}"`);
    if (i.fator_locacao_pct !== FATOR) throw new Error(`Fator de locação diferente de ${FATOR} em "${i.nome}"`);
    if (i.volume_l !== null && !(i.volume_l > 0)) throw new Error(`Volume inválido em "${i.nome}"`);
    const chave = par(i);
    if (vistos.has(chave)) throw new Error(`Nome e subcategoria repetidos: "${i.nome}" (${i.subcategoria})`);
    vistos.add(chave);
  }
}

export function gerar(carga) {
  conferir(carga);
  const n = carga.itens.length;
  const semPreco = carga.itens.filter((i) => i.preco_compra === null).length;
  const linhas = carga.itens.map(
    (i) => `(${[texto(i.nome), texto(i.subcategoria), numero(i.preco_compra), numero(i.fator_locacao_pct), texto(i.medidas), numero(i.volume_l)].join(', ')})`,
  );
  const [data, fonte] = [texto(carga.extraido_em), texto(carga.fonte)];
  return `-- Cadastro de itens (passo 3): os materiais do Acervo do ${carga.fonte} na biblioteca da Regra 3.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez): ou entra tudo ou nada.
--
-- GERADO por scripts/gerar-carga-acervo.mjs a partir de
-- supabase/cargas/acervo-meubuffet.json. Não edite à mão: corrija o JSON e gere de novo.
--
-- Fonte: biblioteca "Acervo - ${carga.fonte}" (Nossos modelos), tirada em ${carga.extraido_em}.
-- São ${n} materiais, todos da biblioteca (empresa_id nulo), com o preço de compra e as
-- medidas como o ${carga.fonte} mostra. O fator de locação é ${FATOR}% em todos. ${semPreco} materiais
-- não têm preço lá e entram sem preço (preco_compra nulo, sem fonte nem data).
-- Cor, material, diâmetro, quantidade e foto ficam vazios.
-- A fonte e a data do preço ficam em preco_base_fonte e preco_base_data, só onde há preço.
--
-- Pode rodar de novo: só entra o par nome + subcategoria que ainda não existe entre os
-- materiais da biblioteca (compara o nome sem espaços nas pontas e em minúsculas).
-- O mesmo nome em subcategorias diferentes é outro material e entra nas duas.
set local lock_timeout = '5s';

do $pre$
begin
  if to_regclass('public.cad_acervo') is null then
    raise exception 'Aplique antes: 20261127120000_cadastro_acervo (public.cad_acervo)';
  end if;
end
$pre$;

with dados(nome, subcategoria, preco, fator, medidas, volume) as (values
${linhas.join(',\n')}
)
insert into public.cad_acervo
  (empresa_id, nome, subcategoria, preco_compra, fator_locacao_pct, medidas, volume_l,
   preco_base_fonte, preco_base_data)
select null, d.nome::text, d.subcategoria::text, d.preco::numeric, d.fator::numeric, d.medidas::text, d.volume::numeric,
       case when d.preco is null then null else ${fonte} end,
       case when d.preco is null then null else ${data}::date end
  from dados d
 where not exists (
   select 1 from public.cad_acervo i
    where i.empresa_id is null
      and lower(btrim(i.nome)) = lower(btrim(d.nome))
      and i.subcategoria = d.subcategoria
 );

-- Conferência (rodar à mão)
-- select count(*) from public.cad_acervo where empresa_id is null; -- ${n}
-- select count(*) from public.cad_acervo where empresa_id is null and preco_compra is null; -- ${semPreco}
-- select count(*) from public.cad_acervo where empresa_id is null and fator_locacao_pct <> ${FATOR}; -- 0
`;
}

/**
 * O desfazer apaga pelo par nome + subcategoria (os mesmos da carga), não pela
 * fonte: depois que o admin corrige o preço de um material, preco_base_fonte
 * muda e a fonte deixaria o material para trás.
 */
export function gerarRollback(carga) {
  conferir(carga);
  const pares = carga.itens.map((i) => `(${texto(i.nome)}, ${texto(i.subcategoria)})`).join(',\n');
  return `-- Desfaz ${NOME}: saem de cad_acervo os
-- materiais da biblioteca da Regra 3 que vieram do ${carga.fonte} (${carga.itens.length} materiais).
-- A tabela, o bucket e os materiais criados à mão com outro nome ou subcategoria ficam.
--
-- GERADO por scripts/gerar-carga-acervo.mjs junto com a migração: os pares nome +
-- subcategoria vêm do mesmo JSON. Não edite à mão.
--
-- Aplicar o arquivo inteiro numa transação só (no SQL Editor, de uma vez): ou desfaz tudo ou nada.
--
-- APAGA DADO: todo material da biblioteca com um destes pares nome + subcategoria,
-- inclusive o que o admin corrigiu depois da carga (preço ou fator mudados, foto
-- enviada) e um material criado à mão com o mesmo nome e subcategoria. Se já houve
-- correção, exporte antes (select na cad_acervo com os mesmos filtros do delete).
-- Fotos no bucket acervo-fotos (pasta regra3) não caem junto: apague-as à parte.
-- Cópias de buffet que apontam para esses materiais (origem_id) ficam, com origem_id nulo.
set local lock_timeout = '5s';

delete from public.cad_acervo
 where empresa_id is null
   and (lower(btrim(nome)), subcategoria) in (
     select lower(btrim(n.nome)), n.subcategoria from (values
${pares}
     ) as n(nome, subcategoria)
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
  console.log(`Gerado: ${SAIDA} e ${SAIDA_ROLLBACK} (${carga.itens.length} materiais)`);
}
