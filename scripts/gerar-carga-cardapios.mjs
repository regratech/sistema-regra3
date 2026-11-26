// Converte a pasta `dados/` do gerador de cardápios num arquivo SQL de carga e numa pasta de fotos.
//
// Uso:  node scripts/gerar-carga-cardapios.mjs <pasta-dados-do-gerador> <pasta-de-saida>
//
// Escreve em <pasta-de-saida>:  carga.sql  e  fotos/ (cópia de dados/uploads/*).
// Só LÊ a pasta do gerador. Não fala com banco nenhum: quem roda o SQL é o usuário, à mão.
//
// Um arquivo ruim (JSON quebrado, sem id, que o banco recusaria...) não derruba a carga: fica de fora e é listado em
// "PROBLEMAS" no topo do carga.sql e no console. Só falha de verdade (a pasta dados/ não existe) sai com código != 0.
//
// Determinístico: a mesma entrada dá sempre a mesma saída, byte a byte (nada de hora de agora no texto, os arquivos
// entram em ordem alfabética e as chaves das linhas saem de um hash dos nomes).
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';

const [, , DADOS, SAIDA] = process.argv;
if (!DADOS || !SAIDA) {
  console.error('Uso: node scripts/gerar-carga-cardapios.mjs <pasta-dados-do-gerador> <pasta-de-saida>');
  process.exit(1);
}
if (!existsSync(DADOS)) {
  console.error(`A pasta ${DADOS} não existe`);
  process.exit(1);
}

// A saída apaga a própria pasta fotos/ antes de copiar: nunca pode ser a pasta do gerador, nem conter ela, nem ficar
// dentro dela (apagaria os dados de verdade).
const estaDentro = (pai, filho) => {
  const rel = relative(pai, filho);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};
if (estaDentro(resolve(SAIDA, 'fotos'), resolve(DADOS)) || estaDentro(resolve(DADOS), resolve(SAIDA))) {
  console.error(
    `A pasta de saída (${SAIDA}) não pode ser a pasta de dados do gerador (${DADOS}), conter ela nem ficar dentro dela: ` +
      'o script apaga <saída>/fotos antes de copiar as fotos. Escolha outra pasta de saída.',
  );
  process.exit(1);
}

// Iguais às de src/cardapios/servidor/repositorios.ts e à migração.
const CHAVE_DA_LIXEIRA = /^[A-Za-z0-9_-]{1,120}$/;
const HORA_NO_NOME = /-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/;
const ARQUIVO_DE_FOTO = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const CONFIGURACOES = ['formatos', 'itens', 'pastas', 'buffet', 'servicos', 'adicionais', 'paletas'];
const DELIMITADOR = '$cardapio$';
// Escape de nulo (barra, u, 0000) com número ímpar de barras: JSON válido que o jsonb recusa.
const NULO_ESCAPADO = /(?<!\\)(\\\\)*\\u0000/i;

/** Arquivos que não entram: { arquivo, motivo }. */
const problemas = [];

/** Nomes dos arquivos de uma pasta, em ordem alfabética, sem as subpastas. Pasta que não existe = nenhum. */
function arquivosDe(pasta) {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
}

/**
 * Texto do arquivo como está (sem o BOM, que o JSON não admite), conferido como a migração confere (um objeto que o
 * jsonb aceita). Devolve null e anota o problema quando o arquivo não serve.
 */
function lerJsonLiteral(caminho, rotulo, exigeId = false) {
  const problema = (motivo) => {
    problemas.push({ arquivo: rotulo, motivo });
    return null;
  };
  const texto = readFileSync(caminho, 'utf8').replace(/^﻿/, '');
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch {
    return problema('não é um JSON válido');
  }
  if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) return problema('o JSON não é um objeto');
  if (exigeId && typeof dados.id !== 'string') return problema('o cardápio não tem id');
  if (texto.includes(DELIMITADOR)) return problema(`contém ${DELIMITADOR}, o delimitador da carga`);
  if (NULO_ESCAPADO.test(texto)) return problema('contém o escape de nulo (u0000), que o banco recusa');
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
    `values (${texto(chave)}, null, ${texto(cardapioId)}, ${json(conteudo)}, false, ${lixeira})`
  );
}

// ---------------------------------------------------------------- Cardápios (vivos e da lixeira)

const documentos = [];
const idsVivos = new Set();
const pastaCardapios = join(DADOS, 'cardapios');
for (const nome of arquivosDe(pastaCardapios).filter((n) => n.endsWith('.json'))) {
  const lido = lerJsonLiteral(join(pastaCardapios, nome), `cardapios/${nome}`, true);
  if (!lido) continue;
  if (idsVivos.has(lido.dados.id)) {
    // Dois arquivos vivos com o mesmo id: fica o primeiro (ordem alfabética do nome), o resto vira problema.
    problemas.push({ arquivo: `cardapios/${nome}`, motivo: `id repetido: ${lido.dados.id}` });
    continue;
  }
  idsVivos.add(lido.dados.id);
  documentos.push({
    viva: true,
    sql: linhaDeDocumento(uuidDoTexto(`documento:${lido.dados.id}`), lido.dados.id, lido.texto, 'null'),
  });
}
const pastaLixeira = join(pastaCardapios, '.arquivados');
for (const nome of arquivosDe(pastaLixeira).filter((n) => n.endsWith('.json'))) {
  const chave = nome.slice(0, -'.json'.length);
  if (!CHAVE_DA_LIXEIRA.test(chave)) continue; // o gerador também ignora o que não segue o nome da lixeira
  const lido = lerJsonLiteral(join(pastaLixeira, nome), `cardapios/.arquivados/${nome}`, true);
  if (!lido) continue;
  const hora = HORA_NO_NOME.exec(chave);
  const apagadoEm = hora ? `${hora[1]}T${hora[2]}:${hora[3]}:${hora[4]}.${hora[5]}Z` : null;
  documentos.push({
    viva: false,
    sql: linhaDeDocumento(uuidDoTexto(`lixeira:${chave}`), lido.dados.id, lido.texto, apagadoEm ? texto(apagadoEm) : 'now()'),
  });
}

// ---------------------------------------------------------------- Configurações e fotos

const configuracoes = [];
for (const chave of CONFIGURACOES) {
  const caminho = join(DADOS, `${chave}.json`);
  if (!existsSync(caminho)) continue;
  const lido = lerJsonLiteral(caminho, `${chave}.json`);
  if (!lido) continue;
  configuracoes.push(`insert into public.cardapio_config (empresa_id, chave, doc)\nvalues (null, ${texto(chave)}, ${json(lido.texto)})`);
}

const fotos = [];
for (const nome of arquivosDe(join(DADOS, 'uploads')).filter((n) => !n.startsWith('.'))) {
  if (ARQUIVO_DE_FOTO.test(nome)) fotos.push(nome);
  else problemas.push({ arquivo: `uploads/${nome}`, motivo: 'nome de foto que a tabela cardapio_foto recusa' });
}

// ---------------------------------------------------------------- Saída

const vivos = documentos.filter((d) => d.viva);
const lixeira = documentos.filter((d) => !d.viva);
const partes = [
  `-- PROBLEMAS (não carregados): ${problemas.length}`,
  // Só o nome e o motivo, nunca o conteúdo do arquivo.
  ...problemas.map((p) => `-- ${p.arquivo.replace(/[\r\n]+/g, ' ')}: ${p.motivo}`),
  ...(problemas.length ? ['-- Confira e corrija estes arquivos ANTES de rodar a carga; eles não entram.'] : []),
  '--',
  '-- Carga dos dados do gerador de cardápios (empresa_id nulo = Regra 3). GERADO por scripts/gerar-carga-cardapios.mjs.',
  '--',
  '-- ATENÇÃO: rodar só no dia da troca (parte 4), depois de parar de usar o gerador.',
  '--',
  '-- Ordem:',
  '--   1) rode este carga.sql (as linhas de cardapio_foto precisam existir ANTES das fotos);',
  '--   2) envie os arquivos da pasta fotos/ para o bucket `cardapios`, com os mesmos nomes.',
  '--',
  '-- Cardápio da lixeira sem data no nome do arquivo recebe now() na hora em que o SQL roda.',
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
  ...documentos.map((d) => `${d.sql}\n${d.viva ? 'on conflict do nothing;' : 'on conflict (chave) do nothing;'}\n`),
  ...configuracoes.map((c) => `${c}\non conflict (empresa_id, chave) do nothing;\n`),
  ...fotos.map(
    (f) => `insert into public.cardapio_foto (arquivo, empresa_id)\nvalues (${texto(f)}, null)\non conflict (arquivo) do nothing;\n`,
  ),
  'commit;',
  '',
];

rmSync(join(SAIDA, 'fotos'), { recursive: true, force: true }); // sobras de outra execução, só dentro da saída
mkdirSync(join(SAIDA, 'fotos'), { recursive: true });
writeFileSync(join(SAIDA, 'carga.sql'), partes.join('\n'), 'utf8');
for (const nome of fotos) copyFileSync(join(DADOS, 'uploads', nome), join(SAIDA, 'fotos', nome));

for (const p of problemas) console.error(`PROBLEMA: ${p.arquivo}: ${p.motivo}`);
console.log(
  `carga.sql: ${documentos.length} documentos (${lixeira.length} na lixeira), ${configuracoes.length} configurações, ${fotos.length} fotos, ${problemas.length} problemas`,
);
