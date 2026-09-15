// O modelo "Acesso ampliado" mora em dois lugares que precisam bater byte a byte.
//
// O arquivo supabase/emails/acesso-ampliado.html é o de fábrica (a tela compara
// com ele em `foiEditado`), e a migração 20260914180000 grava o MESMO HTML no
// banco. Se alguém mexer num e esquecer o outro, o modelo passa a aparecer como
// "editado pelo admin" sem ninguém ter editado nada, e o md5 da conferência da
// migração deixa de valer. Estes testes pegam isso antes de aplicar.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const raiz = path.resolve(__dirname, '../..');
const ler = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8').replace(/\r\n/g, '\n');

const html = ler('supabase/emails/acesso-ampliado.html');
const migracao = ler('supabase/migrations/20260914180000_aviaozinho_acesso_por_compras.sql');
const md5 = createHash('md5').update(html, 'utf8').digest('hex');

describe('modelo "Acesso ampliado"', () => {
  it('a migração grava exatamente o HTML do arquivo', () => {
    const m = migracao.match(/replace\(\$html\$([\s\S]*?)\$html\$, E'\\r', ''\)/);
    expect(m).not.toBeNull();
    expect(m![1]).toBe(html);
  });

  it('o md5 da conferência da migração é o do arquivo', () => {
    expect(migracao).toContain(`'${md5}'`);
  });

  it('segue as regras de escrita e não promete link de uso único', () => {
    expect(html).not.toContain('—');
    // Só o corpo: o comentário do topo explica justamente que NÃO é uso único.
    const corpo = html.slice(html.indexOf('-->') + 3);
    expect(corpo).not.toMatch(/uso único|tempo limitado|expirar/i);
  });

  it('tem o botão para entrar e a linha de suporte', () => {
    expect(html).toMatch(/<a href="\{\{ \.ConfirmationURL \}\}"[\s\S]*?Entrar no sistema/);
    expect(html).toContain('Precisa de ajuda? Fale com a nossa equipe pelo e-mail');
    expect(html).toContain('mailto:suporte@regra3.com.br');
  });
});
