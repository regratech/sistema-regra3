// Gera a migração dos suprimentos do Meu Buffet a partir do JSON revisado.
//
// Uso:  node scripts/gerar-carga-suprimentos.mjs            grava a migração
//       node scripts/gerar-carga-suprimentos.mjs --stdout   só imprime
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
select count(*) from public.cad_item where empresa_id is null and tipo = 'suprimento' and preco_base_fonte = ${fonte}; -- ${n}
`;
}

const carga = JSON.parse(readFileSync(ENTRADA, 'utf8'));
const sql = gerar(carga);
if (process.argv.includes('--stdout')) process.stdout.write(sql);
else {
  writeFileSync(SAIDA, sql);
  console.log(`Gerado: ${SAIDA} (${carga.itens.length} itens)`);
}
