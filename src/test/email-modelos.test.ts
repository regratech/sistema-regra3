// O registro de modelos da tela (src/lib/emails.ts) com os dois modelos que
// nasceram com o gancho de envio do Auth.
//
// A tela e as Edge Functions leem o HTML de fábrica por caminhos diferentes (o
// `?raw` do Vite e a cópia gerada em _shared/modelos-de-fabrica.ts). Este teste
// segura o lado da tela: todo modelo que o gerador conhece tem de estar aqui, e
// toda variável usada num arquivo de fábrica tem de aparecer na lista de
// variáveis daquele modelo, senão o admin edita sem saber o que ela é.
import { describe, it, expect, vi } from 'vitest';
// A lista de modelos do próprio gerador da cópia das Edge Functions.
import { MODELOS } from '../../scripts/gerar-modelos-de-fabrica.mjs';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));

const {
  HTML_DE_FABRICA, VARIAVEIS, variaveisDoModelo, comExemplos, foiEditado, nuncaSalvo,
} = await import('@/lib/emails');

const normalizar = (token: string) => token.replace(/\s+/g, '');

describe('modelos de fábrica na tela', () => {
  it('tem os mesmos modelos que o gerador das Edge Functions, sempre com LF', () => {
    const chaves = (MODELOS as Array<{ chave: string }>).map((m) => m.chave).sort();
    expect(Object.keys(HTML_DE_FABRICA).sort()).toEqual(chaves);
    expect(chaves).toEqual(expect.arrayContaining(['troca_email', 'link_de_acesso']));
    for (const html of Object.values(HTML_DE_FABRICA)) {
      expect(html.length).toBeGreaterThan(500);
      expect(html).not.toContain('\r');
    }
  });

  it('toda variável usada no HTML de fábrica está listada para aquele modelo', () => {
    for (const [chave, html] of Object.entries(HTML_DE_FABRICA)) {
      const usadas = new Set((html.match(/\{\{\s*\.\w+\s*\}\}/g) ?? []).map(normalizar));
      const listadas = new Set(variaveisDoModelo(chave).map((v) => normalizar(v.token)));
      for (const u of usadas) expect(listadas, `${u} em ${chave}`).toContain(u);
    }
  });

  it('código e e-mail novo só aparecem onde o envio preenche', () => {
    const tokens = (chave: string) => variaveisDoModelo(chave).map((v) => v.token);
    expect(tokens('troca_email')).toEqual(expect.arrayContaining(['{{ .NewEmail }}', '{{ .Token }}', '{{ .Email }}']));
    expect(tokens('link_de_acesso')).toContain('{{ .Token }}');
    expect(tokens('link_de_acesso')).not.toContain('{{ .NewEmail }}');
    // O aviãozinho manda convite sem código de uso único.
    expect(tokens('convite')).not.toContain('{{ .Token }}');
    expect(tokens('convite')).toEqual(expect.arrayContaining(['{{ .ConfirmationURL }}', '{{ .Nome }}', '{{ .SiteURL }}']));
    for (const v of VARIAVEIS) expect(v.descricao).not.toMatch(/—/);
  });

  it('a prévia preenche todas as variáveis, com ou sem espaço nas chaves', () => {
    expect(comExemplos('{{.Nome}} {{ .Token }} {{ .NewEmail }} {{ .SiteURL }}'))
      .toBe('Maria Silva 305805 maria.nova@buffetexemplo.com.br https://regramais.regra3.com.br');
    for (const html of Object.values(HTML_DE_FABRICA)) {
      expect(comExemplos(html)).not.toMatch(/\{\{\s*\.\w+\s*\}\}/);
    }
  });

  it('editado compara com o de fábrica; nunca salvo é só o banco vazio', () => {
    const base = { chave: 'troca_email', nome: 'Troca de e-mail', descricao: '', assunto: 'x', atualizado_em: '' };
    expect(nuncaSalvo({ ...base, html: '' })).toBe(true);
    expect(foiEditado({ ...base, html: '' })).toBe(false);
    expect(foiEditado({ ...base, html: HTML_DE_FABRICA.troca_email })).toBe(false);
    expect(foiEditado({ ...base, html: `${HTML_DE_FABRICA.troca_email}<p>a mais</p>` })).toBe(true);
  });
});
