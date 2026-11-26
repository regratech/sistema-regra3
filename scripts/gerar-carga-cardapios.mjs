// Converte a pasta `dados/` do gerador de cardápios num arquivo SQL de carga e numa pasta de fotos.
//
// Uso:  node scripts/gerar-carga-cardapios.mjs <pasta-dados-do-gerador> <pasta-de-saida>
//
// Escreve em <pasta-de-saida>:  carga.sql  e  fotos/ (cópia de dados/uploads/*).
// Só LÊ a pasta do gerador. Não fala com banco nenhum: quem roda o SQL é o usuário, à mão.
//
// Determinístico: a mesma entrada dá sempre a mesma saída, byte a byte (nada de hora de agora no texto, os arquivos
// entram em ordem alfabética e as chaves das linhas saem de um hash dos nomes).
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , DADOS, SAIDA] = process.argv;
if (!DADOS || !SAIDA) {
  console.error('Uso: node scripts/gerar-carga-cardapios.mjs <pasta-dados-do-gerador> <pasta-de-saida>');
  process.exit(1);
}

// Iguais às de src/cardapios/servidor/repositorios.ts e à migração.
const CHAVE_DA_LIXEIRA = /^[A-Za-z0-9_-]{1,120}$/;
const HORA_NO_NOME = /-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/;
const ARQUIVO_DE_FOTO = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const CONFIGURACOES = ['formatos', 'itens', 'pastas', 'buffet', 'servicos', 'adicionais', 'paletas'];
const DELIMITADOR = '$cardapio$';

/** Nomes dos arquivos de uma pasta, em ordem alfabética, sem as subpastas. Pasta que não existe = nenhum. */
function arquivosDe(pasta) {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
}

/** Texto do arquivo como está (sem o BOM, que o JSON não admite), conferido como JSON. */
function lerJsonLiteral(caminho) {
  const texto = readFileSync(caminho, 'utf8').replace(/^﻿/, '');
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch {
    throw new Error(`${caminho} não é um JSON válido`);
  }
  if (texto.includes(DELIMITADOR)) throw new Error(`${caminho} contém ${DELIMITADOR}, que o carregador usa como delimitador`);
  return { texto, dados };
}

/** uuid derivado do texto (sha1, com os bits de versão 5 e de variante), igual em toda execução. */
function uuidDoTexto(texto) {
  const h = createHash('sha1').update(texto).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

const texto = (s) => `'${String(s).replace(/'/g, "''")}'`;
const json = (t) => `${DELIMITADOR}${t}${DELIMITADOR}`;

function linhaDeDocumento(chave, cardapioId, conteudo, lixeira) {
  return (
    'insert into public.cardapio_documento (chave, empresa_id, cardapio_id, doc, publicado, na_lixeira_em)\n' +
    `values (${texto(chave)}, null, ${texto(cardapioId)}, ${json(conteudo)}, false, ${lixeira});`
  );
}

// ---------------------------------------------------------------- Cardápios (vivos e da lixeira)

const documentos = [];
const pastaCardapios = join(DADOS, 'cardapios');
for (const nome of arquivosDe(pastaCardapios).filter((n) => n.endsWith('.json'))) {
  const { texto: t, dados } = lerJsonLiteral(join(pastaCardapios, nome));
  if (typeof dados?.id !== 'string') throw new Error(`${nome}: o cardápio não tem id`);
  documentos.push({ viva: true, sql: linhaDeDocumento(uuidDoTexto(`documento:${dados.id}`), dados.id, t, 'null') });
}
const pastaLixeira = join(pastaCardapios, '.arquivados');
for (const nome of arquivosDe(pastaLixeira).filter((n) => n.endsWith('.json'))) {
  const chave = nome.slice(0, -'.json'.length);
  if (!CHAVE_DA_LIXEIRA.test(chave)) continue; // o gerador também ignora o que não segue o nome da lixeira
  const { texto: t, dados } = lerJsonLiteral(join(pastaLixeira, nome));
  if (typeof dados?.id !== 'string') throw new Error(`${nome}: o cardápio não tem id`);
  const hora = HORA_NO_NOME.exec(chave);
  const apagadoEm = hora ? `${hora[1]}T${hora[2]}:${hora[3]}:${hora[4]}.${hora[5]}Z` : null;
  documentos.push({
    viva: false,
    sql: linhaDeDocumento(uuidDoTexto(`lixeira:${chave}`), dados.id, t, apagadoEm ? texto(apagadoEm) : 'now()'),
  });
}

// ---------------------------------------------------------------- Configurações e fotos

const configuracoes = [];
for (const chave of CONFIGURACOES) {
  const caminho = join(DADOS, `${chave}.json`);
  if (!existsSync(caminho)) continue;
  const { texto: t } = lerJsonLiteral(caminho);
  configuracoes.push(
    'insert into public.cardapio_config (empresa_id, chave, doc)\n' + `values (null, ${texto(chave)}, ${json(t)});`,
  );
}

const fotos = arquivosDe(join(DADOS, 'uploads')).filter((n) => !n.startsWith('.'));
for (const nome of fotos) {
  if (!ARQUIVO_DE_FOTO.test(nome)) throw new Error(`uploads/${nome}: nome de foto que a tabela cardapio_foto recusa`);
}

// ---------------------------------------------------------------- Saída

const vivos = documentos.filter((d) => d.viva);
const lixeira = documentos.filter((d) => !d.viva);
const partes = [
  '-- Carga dos dados do gerador de cardápios (empresa_id nulo = Regra 3). GERADO por scripts/gerar-carga-cardapios.mjs.',
  '--',
  '-- ATENÇÃO: rodar só no dia da troca (parte 4), depois de parar de usar o gerador.',
  '--',
  '-- Ordem:',
  '--   1) rode este carga.sql (as linhas de cardapio_foto precisam existir ANTES das fotos);',
  '--   2) envie os arquivos da pasta fotos/ para o bucket `cardapios`, com os mesmos nomes.',
  '--',
  '-- Reexecutável: on conflict do nothing em tudo. Nada vai publicado (publicado = false): o admin escolhe depois',
  '-- quais prontos os buffets veem.',
  '--',
  '-- Conferência (esperado depois de rodar):',
  `--   cardapio_documento (empresa_id nulo): ${documentos.length} linhas (${vivos.length} vivas, ${lixeira.length} na lixeira)`,
  `--   cardapio_config    (empresa_id nulo): ${configuracoes.length} linhas`,
  `--   cardapio_foto      (empresa_id nulo): ${fotos.length} linhas`,
  '--   select (select count(*) from public.cardapio_documento where empresa_id is null) as documentos,',
  '--          (select count(*) from public.cardapio_config where empresa_id is null) as configuracoes,',
  '--          (select count(*) from public.cardapio_foto where empresa_id is null) as fotos;',
  '',
  'begin;',
  '',
  ...documentos.map((d) => `${d.sql.replace(/;$/, '')}\n${d.viva ? 'on conflict do nothing;' : 'on conflict (chave) do nothing;'}\n`),
  ...configuracoes.map((c) => `${c.replace(/;$/, '')}\non conflict (empresa_id, chave) do nothing;\n`),
  ...fotos.map(
    (f) => `insert into public.cardapio_foto (arquivo, empresa_id)\nvalues (${texto(f)}, null)\non conflict (arquivo) do nothing;\n`,
  ),
  'commit;',
  '',
];

mkdirSync(join(SAIDA, 'fotos'), { recursive: true });
writeFileSync(join(SAIDA, 'carga.sql'), partes.join('\n'), 'utf8');
for (const nome of fotos) copyFileSync(join(DADOS, 'uploads', nome), join(SAIDA, 'fotos', nome));

console.log(
  `carga.sql: ${documentos.length} documentos (${lixeira.length} na lixeira), ${configuracoes.length} configurações, ${fotos.length} fotos`,
);
