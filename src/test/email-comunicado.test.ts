// O comunicado do envio para um grupo de acesso, conferido sem rede.
//
// O que se prova aqui:
//   . as regras da tela barram o que o banco recusaria (variável desconhecida,
//     link de acesso, texto vazio ou longo demais);
//   . o texto do admin chega escapado e em parágrafos, e `$&`/`$$` não viram
//     outra coisa no encaixe (o encaixe é por split/join);
//   . nome e e-mail entram escapados, e o comentário da moldura não é preenchido;
//   . a moldura segue as regras de escrita e a cópia gerada para a Edge Function
//     é igual ao arquivo.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  BOTAO_DO_COMUNICADO, montarComunicado, montarCorpos, preencher, textoDoComunicadoEmHtml,
  validarComunicado, valoresDoComunicado,
} from '@/lib/email-envio';
import { MOLDURA_DO_COMUNICADO } from '../../supabase/functions/_shared/modelos-de-fabrica';
import { lerMoldura } from '../../scripts/gerar-modelos-de-fabrica.mjs';

const RAIZ = process.cwd();
const MOLDURA = readFileSync(join(RAIZ, 'supabase', 'emails', 'moldura', 'comunicado.html'), 'utf8').replace(/\r\n/g, '\n');
const SITE = 'https://regramais.regra3.com.br';
const ok = { nome: 'Aviso de setembro', assunto: 'Novidade para {{ .PrimeiroNome }}', texto: 'Olá, {{ .Nome }}.' };

describe('validarComunicado', () => {
  it('aceita as quatro variáveis, com ou sem espaço', () => {
    expect(validarComunicado(ok)).toEqual([]);
    expect(validarComunicado({ ...ok, texto: '{{.Email}} {{ .SiteURL }}/login {{ .PrimeiroNome}}' })).toEqual([]);
  });

  it('pede nome, assunto e texto e respeita os limites da tabela', () => {
    expect(validarComunicado({ nome: '  ', assunto: '', texto: '\n' })).toEqual([
      'Dê um nome ao comunicado.', 'Escreva o assunto do e-mail.', 'Escreva o texto do e-mail.',
    ]);
    const erros = validarComunicado({ nome: 'x'.repeat(81), assunto: 'a'.repeat(151), texto: 't'.repeat(10001) });
    expect(erros).toEqual([
      'O nome passa de 80 caracteres.', 'O assunto passa de 150 caracteres.', 'O texto passa de 10000 caracteres.',
    ]);
    expect(validarComunicado({ nome: 'x'.repeat(80), assunto: 'a'.repeat(150), texto: 't'.repeat(10000) })).toEqual([]);
  });

  it('recusa variável de credencial e variável que não existe', () => {
    expect(validarComunicado({ ...ok, texto: 'Crie a senha: {{ .ConfirmationURL }}' }))
      .toEqual(['Comunicado não pode levar link de acesso nem código: tire {{ .ConfirmationURL }} do texto.']);
    expect(validarComunicado({ ...ok, assunto: 'Código {{ .Token }}' }))
      .toEqual(['Comunicado não pode levar link de acesso nem código: tire {{ .Token }} do assunto.']);
    expect(validarComunicado({ ...ok, texto: 'Oi {{ .Sobrenome }}' }))
      .toEqual(['A variável {{ .Sobrenome }} do texto não existe. Use {{ .Nome }}, {{ .PrimeiroNome }}, {{ .Email }} ou {{ .SiteURL }}.']);
  });

  it('recusa chaves soltas, que sairiam cruas no e-mail de todo mundo', () => {
    expect(validarComunicado({ ...ok, texto: 'Oi {{ nome }}' }))
      .toEqual(['O texto tem chaves {{ que não formam uma variável. Escreva como {{ .Nome }}.']);
  });

  it('recusa link com código de acesso colado no texto', () => {
    const texto = `Entre: ${SITE}/redefinir-senha?token_hash=7d5b7b1964cf5d388340a7f04f1dbb5e&type=recovery`;
    expect(validarComunicado({ ...ok, texto }))
      .toEqual(['O texto tem um link com código de acesso. Comunicado não leva credencial: tire o link.']);
  });

  it('as frases seguem as regras de escrita', () => {
    const todas = [
      ...validarComunicado({ nome: '', assunto: '', texto: '' }),
      ...validarComunicado({ nome: 'x'.repeat(81), assunto: '{{ .Token }} {{ x', texto: 'token=abcdefghijklmnopqrstuvwxyz {{ .Foo }}' }),
    ];
    for (const frase of todas) {
      expect(frase).not.toContain('—');
      expect(frase).not.toMatch(/, e /);
    }
  });
});

describe('textoDoComunicadoEmHtml', () => {
  it('escapa, separa parágrafos pela linha em branco e quebra a linha simples', () => {
    const html = textoDoComunicadoEmHtml('Olá <b>{{ .Nome }}</b>,\r\nlinha 2\r\n\r\n\r\n  "Fim" & tchau  ');
    const ps = html.split('\n');
    expect(ps).toHaveLength(2);
    expect(ps[0]).toMatch(/^<p style="[^"]+">Olá &lt;b&gt;\{\{ \.Nome \}\}&lt;\/b&gt;,<br>linha 2<\/p>$/);
    expect(ps[1]).toMatch(/>&quot;Fim&quot; &amp; tchau<\/p>$/);
  });

  it('texto vazio não gera parágrafo', () => {
    expect(textoDoComunicadoEmHtml('  \n\n ')).toBe('');
  });
});

describe('montarComunicado', () => {
  it('encaixa título, corpo e botão e deixa as variáveis para depois', () => {
    const html = montarComunicado(MOLDURA, { assunto: 'Aviso <importante>', texto: 'Oi {{ .PrimeiroNome }}', comBotao: true });
    expect(html).not.toContain('<!--TITULO-->');
    expect(html).not.toContain('<!--CORPO-->');
    expect(html).not.toContain('<!--BOTAO-->');
    expect(html).toContain('Aviso &lt;importante&gt;');
    expect(html).toContain('Oi {{ .PrimeiroNome }}');
    expect(html).toContain(BOTAO_DO_COMUNICADO);
    expect(html).toContain('<a href="{{ .SiteURL }}/login"');
  });

  it('sem botão não sobra link de entrar', () => {
    const html = montarComunicado(MOLDURA, { assunto: 'A', texto: 'B', comBotao: false });
    expect(html).not.toContain('Entrar no sistema');
    expect(html).not.toContain('/login');
    expect(html).toContain('mailto:suporte@regra3.com.br');
  });

  it('$& e $$ no texto do admin saem como foram escritos', () => {
    const html = montarComunicado(MOLDURA, { assunto: 'Promo $$ $&', texto: 'Custa R$ 10 $& $$ $1', comBotao: false });
    expect(html).toContain('Promo $$ $&amp;');
    expect(html).toContain('Custa R$ 10 $&amp; $$ $1');
  });

  it('preenchido para uma pessoa: nome escapado, comentário da moldura intacto, sem variável sobrando', () => {
    const html = montarComunicado(MOLDURA, { assunto: 'Oi {{ .PrimeiroNome }}', texto: '{{ .Nome }} ({{ .Email }})', comBotao: true });
    const valores = valoresDoComunicado({ nome: '  Ana <script>  Souza ', email: 'ana@buffet.com.br', siteUrl: `${SITE}/` });
    const { enviar, registrar } = montarCorpos(html, valores, {});
    expect(enviar).toBe(registrar);
    expect(enviar).toContain('Ana &lt;script&gt; Souza (ana@buffet.com.br)');
    expect(enviar).toContain(`<a href="${SITE}/login"`);
    expect(enviar).not.toMatch(/\{\{\s*\./);
    expect(preencher('Oi {{ .PrimeiroNome }}', valores)).toBe('Oi Ana');
  });
});

describe('valoresDoComunicado', () => {
  it('sem nome vira "cliente" e o endereço do site perde a barra final', () => {
    expect(valoresDoComunicado({ nome: null, email: 'x@y.com', siteUrl: `${SITE}//` })).toEqual({
      Nome: 'cliente', PrimeiroNome: 'cliente', Email: 'x@y.com', SiteURL: SITE,
    });
  });

  it('o nome que traz variável não vira variável', () => {
    const valores = valoresDoComunicado({ nome: '{{ .Email }}', email: 'x@y.com', siteUrl: SITE });
    expect(preencher('{{ .Nome }}', valores)).toBe('{{ .Email }}');
  });
});

describe('moldura', () => {
  it('segue as regras de escrita, tem a linha de suporte e os três encaixes', () => {
    expect(MOLDURA).not.toContain('—');
    expect(MOLDURA).toContain('Precisa de ajuda? Fale com a nossa equipe pelo e-mail');
    expect(MOLDURA).toContain('mailto:suporte@regra3.com.br');
    for (const encaixe of ['<!--TITULO-->', '<!--CORPO-->', '<!--BOTAO-->']) {
      expect(MOLDURA.split(encaixe)).toHaveLength(2);
    }
    // O comentário do topo não pode ter variável: seria preenchido com os dados da pessoa.
    expect(MOLDURA).not.toMatch(/\{\{/);
  });

  it('a cópia da Edge Function é igual ao arquivo', () => {
    expect(MOLDURA_DO_COMUNICADO).toBe(MOLDURA);
    expect(lerMoldura()).toBe(MOLDURA);
  });
});
