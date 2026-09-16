// Gera supabase/functions/_shared/modelos-de-fabrica.ts a partir de
// supabase/emails/*.html e da moldura dos comunicados (supabase/emails/moldura).
//
// Por que existe: a Edge Function não lê arquivo do repositório em tempo de
// execução (ela é publicada só com a pasta supabase/functions), e o HTML de
// fábrica precisa estar lá para o modelo que nunca foi salvo na tela. A cópia é
// gerada, nunca escrita à mão, e src/test/email-envio.test.ts falha se ela
// ficar diferente dos arquivos.
//
// Uso: node scripts/gerar-modelos-de-fabrica.mjs
//
// O assunto sai da linha "Assunto:" do comentário do topo de cada arquivo. A
// quebra de linha vai sempre LF, como o git guarda e como a tela compara.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

// chave em calendario.email_modelos → arquivo e nome de fábrica
export const MODELOS = [
  { chave: 'ampliado', arquivo: 'acesso-ampliado.html', nome: 'Acesso ampliado' },
  { chave: 'convite', arquivo: 'convite-boas-vindas.html', nome: 'Boas-vindas (novo cliente)' },
  { chave: 'link_de_acesso', arquivo: 'link-de-acesso.html', nome: 'Link de acesso (outros casos)' },
  { chave: 'recuperar', arquivo: 'recuperar-senha.html', nome: 'Recuperar senha' },
  { chave: 'troca_email', arquivo: 'troca-de-email.html', nome: 'Troca de e-mail' },
];

export function gerar() {
  const linhas = MODELOS.map(({ chave, arquivo, nome }) => {
    const html = readFileSync(join(raiz, 'supabase', 'emails', arquivo), 'utf8').replace(/\r\n/g, '\n');
    const assunto = html.match(/^\s*Assunto:\s*(.+?)\s*$/m)?.[1];
    if (!assunto) throw new Error(`Sem linha "Assunto:" em ${arquivo}`);
    return `  ${JSON.stringify(chave)}: {\n` +
      `    arquivo: ${JSON.stringify(arquivo)},\n` +
      `    nome: ${JSON.stringify(nome)},\n` +
      `    assunto: ${JSON.stringify(assunto)},\n` +
      `    html: ${JSON.stringify(html)},\n` +
      '  },\n';
  });
  return '// GERADO por scripts/gerar-modelos-de-fabrica.mjs a partir de supabase/emails/*.html.\n' +
    '// Não edite à mão: mude o arquivo .html e rode `node scripts/gerar-modelos-de-fabrica.mjs`.\n' +
    '// src/test/email-envio.test.ts confere que esta cópia é igual aos arquivos.\n' +
    '\n' +
    'export interface ModeloDeFabrica {\n' +
    '  arquivo: string;\n' +
    '  nome: string;\n' +
    '  assunto: string;\n' +
    '  html: string;\n' +
    '}\n' +
    '\n' +
    'export const MODELOS_DE_FABRICA: Record<string, ModeloDeFabrica> = {\n' +
    linhas.join('') +
    '};\n' +
    '\n' +
    '// A moldura dos comunicados do envio para um grupo (supabase/emails/moldura).\n' +
    '// Não é modelo de Configurações, E-mails: o texto de cada comunicado vem do banco.\n' +
    `export const MOLDURA_DO_COMUNICADO = ${JSON.stringify(lerMoldura())};\n`;
}

// Numa subpasta para não virar modelo de fábrica (o teste lê só o primeiro nível).
export function lerMoldura() {
  return readFileSync(join(raiz, 'supabase', 'emails', 'moldura', 'comunicado.html'), 'utf8').replace(/\r\n/g, '\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const destino = join(raiz, 'supabase', 'functions', '_shared', 'modelos-de-fabrica.ts');
  writeFileSync(destino, gerar());
  console.log(`Gerado ${destino}`);
}
