// A validação antes de enviar, conferida sem rede e sem mandar nada.
//
// Pedido do dono (15/09/2026): evitar ao máximo e-mail que volta. O que se prova:
//   . o endereço recusado sem rede (formato, domínio reservado ou de teste,
//     digitação com a sugestão do certo), sem travar provedor de verdade que
//     fica a uma letra de outro (ymail.com, mail.com, uol.com.br);
//   . a leitura do DNS: não existe, MX nulo, sem MX e sem A bloqueiam; falha
//     de consulta deixa passar; só o domínio sai para fora; cache;
//   . a migração e as funções dizem a mesma coisa que o módulo (chaves com tela,
//     motivos do aviãozinho, frases de devolução, ordem das checagens);
//   . a assinatura do webhook do Resend (Svix, segredo whsec_).
import { readdirSync, readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  MENSAGEM_DO_MOTIVO, MOTIVOS_DO_AVIAOZINHO, PREFIXO_DE_BLOQUEIO, assinaturaDoGanchoConfere,
  dominioDoEmail, motivosQueTravam, regraDeAcessoVale, validarEndereco,
} from '@/lib/email-envio';
import { FUNCIONALIDADES } from '@/lib/permissoes';
import {
  dominioRecebeEmail, interpretarRespostas, limparCacheDeDominios, type RespostaDns,
} from '../../supabase/functions/_shared/dns-email';

const RAIZ = process.cwd();
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n');
const APP = 'https://regramais.regra3.com.br';

describe('validarEndereco: aceita', () => {
  it('endereços comuns, brasileiros e de fora, com + e subdomínio', () => {
    const bons = [
      'maria.silva@gmail.com', 'joao_pereira@hotmail.com', 'contato@buffetalegria.com.br',
      'financeiro+notas@empresa.com.br', 'ana@outlook.com.br', 'pedro@hotmail.com.br',
      'carla@yahoo.com.br', 'lu@icloud.com', 'eventos@mail.cozinha.rio', 'x@sub.dominio.net.br',
      'o\'neil@example.co.uk', 'first.last@company.io', 'rh@prefeitura.sp.gov.br',
      'maria@ymail.com', 'jose@mail.com', 'bia@email.com', 'teo@me.com', 'rafa@msn.com',
      'gil@live.com', 'dani@bol.com.br', 'caio@uol.com.br', 'nina@terra.com.br',
      'leo@rocketmail.com', 'marcos@xn--caf-dma.com.br', 'studio@empresa.digital',
      'mariasilva123@gmail.com', 'maria.s.i.l.v.a+buffet@gmail.com',
    ];
    for (const e of bons) {
      const v = validarEndereco(e);
      expect(v.ok, `${e}: ${v.ok ? '' : v.mensagem}`).toBe(true);
    }
  });

  it('normaliza maiúscula e espaço nas pontas, e diz o domínio', () => {
    expect(validarEndereco('  Maria.Silva@GMAIL.com ')).toEqual({ ok: true, email: 'maria.silva@gmail.com', dominio: 'gmail.com' });
    expect(dominioDoEmail(' Ana@Buffet.COM.br')).toBe('buffet.com.br');
    expect(dominioDoEmail('sem-arroba')).toBe('');
  });

  it('gm.com passa com aviso (é da General Motors, mas quase sempre era gmail.com)', () => {
    const v = validarEndereco('maria@gm.com');
    expect(v.ok).toBe(true);
    expect(v.ok && v.aviso).toContain('gm.com');
    expect(v.sugestao).toBe('maria@gmail.com');
  });
});

describe('validarEndereco: recusa', () => {
  const recusado = (email: string, motivo: string) => {
    const v = validarEndereco(email);
    expect(v.ok, email).toBe(false);
    if (!v.ok) expect(v.motivo, `${email}: ${v.mensagem}`).toBe(motivo);
    return v;
  };

  it('vazio, sem @, dois @, espaço no meio, ponto sobrando', () => {
    recusado('', 'vazio');
    recusado('   ', 'vazio');
    recusado('maria.gmail.com', 'formato');
    recusado('maria@@gmail.com', 'formato');
    recusado('a@b@gmail.com', 'formato');
    expect(recusado('mariasilva @gmail.com', 'formato').sugestao).toBe('mariasilva@gmail.com');
    recusado('.maria@gmail.com', 'formato');
    recusado('maria.@gmail.com', 'formato');
    recusado('ma..ria@gmail.com', 'formato');
    recusado('@gmail.com', 'formato');
    recusado('maria@', 'formato');
    recusado('maria(buffet)@gmail.com', 'formato');
    recusado('maria,silva@gmail.com', 'formato');
  });

  it('domínio com vírgula, ponto repetido ou no fim sugere o certo', () => {
    expect(recusado('mariasilva@gmail,com', 'formato').sugestao).toBe('mariasilva@gmail.com');
    expect(recusado('mariasilva@gmail..com', 'formato').sugestao).toBe('mariasilva@gmail.com');
    expect(recusado('mariasilva@gmail.com.', 'formato').sugestao).toBe('mariasilva@gmail.com');
    expect(recusado('mariasilva@gmailcom', 'dominio_sem_ponto').sugestao).toBe('mariasilva@gmail.com');
    recusado('maria@localhost', 'dominio_reservado');
    recusado('maria@intranet', 'dominio_sem_ponto');
    recusado('maria@-buffet.com', 'formato');
    recusado('maria@buffet.c0m', 'formato');
  });

  it('caractere invisível copiado de planilha e acento', () => {
    // Montados pelo código do caractere para o arquivo não ter nada invisível.
    const [ZW, NBSP, SHY, BEL] = [0x200b, 0xa0, 0xad, 0x7].map((c) => String.fromCharCode(c));
    expect(recusado('mariasilva' + ZW + '@gmail.com', 'caractere_invisivel').sugestao).toBe('mariasilva@gmail.com');
    recusado('maria@gmail' + NBSP + '.com', 'caractere_invisivel');
    recusado('ma' + SHY + 'ria@gmail.com', 'caractere_invisivel');
    recusado('maria' + BEL + '@gmail.com', 'caractere_invisivel');
    expect(recusado('joão.conceição@hotmail.com', 'acento').sugestao).toBe('joao.conceicao@hotmail.com');
    recusado('maria@café.com.br', 'acento');
  });

  it('longo demais e IP no lugar do domínio', () => {
    recusado(`${'a'.repeat(65)}@buffet.com.br`, 'muito_longo');
    recusado(`maria@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.${'e'.repeat(63)}.com`, 'muito_longo');
    recusado('maria@192.168.0.1', 'ip_no_dominio');
    recusado('maria@[10.0.0.1]', 'ip_no_dominio');
  });

  it('domínio reservado (os três endereços de hoje das contas de teste) e de teste', () => {
    expect(recusado('admin@regra3.local', 'dominio_reservado').ok).toBe(false);
    recusado('marina@teste.local', 'dominio_reservado');
    recusado('a@maquina.localhost', 'dominio_reservado');
    recusado('a@x.test', 'dominio_reservado');
    recusado('a@x.example', 'dominio_reservado');
    recusado('a@x.invalid', 'dominio_reservado');
    recusado('a@servidor.internal', 'dominio_reservado');
    recusado('a@casa.home.arpa', 'dominio_reservado');
    recusado('a@example.com', 'dominio_de_teste');
    recusado('a@example.org', 'dominio_de_teste');
    recusado('a@test.com', 'dominio_de_teste');
    recusado('fulano@teste.com', 'dominio_de_teste');
    recusado('fulano@teste.com.br', 'dominio_de_teste');
  });

  it('endereço de exemplo nos provedores grandes (a conta existe e é de outra pessoa)', () => {
    recusado('teste@gmail.com', 'endereco_de_exemplo');
    recusado('test@hotmail.com', 'endereco_de_exemplo');
    recusado('email@email.com', 'endereco_de_exemplo');
    recusado('seuemail@outlook.com', 'endereco_de_exemplo');
    recusado('exemplo+1@yahoo.com.br', 'endereco_de_exemplo');
    // Em domínio de empresa não é exemplo: "contato", "teste" podem ser caixas reais.
    expect(validarEndereco('teste@buffetalegria.com.br').ok).toBe(true);
  });

  it('formato que o Gmail não aceita volta na certa', () => {
    recusado('maria_silva@gmail.com', 'formato_do_provedor');
    recusado('maria-silva@gmail.com', 'formato_do_provedor');
    recusado('ana@gmail.com', 'formato_do_provedor');
    recusado('a.n.a.b@gmail.com', 'formato_do_provedor');
    recusado(`${'m'.repeat(31)}@gmail.com`, 'formato_do_provedor');
    expect(validarEndereco('anabia@gmail.com').ok).toBe(true);
    expect(validarEndereco('ana.bia+x_y@gmail.com').ok).toBe(true);
  });

  it('erro de digitação nos provedores comuns, com a sugestão do certo', () => {
    const casos: Array<[string, string]> = [
      ['gmial.com', 'gmail.com'], ['gmail.con', 'gmail.com'], ['gmai.com', 'gmail.com'],
      ['gmal.com', 'gmail.com'], ['gamil.com', 'gmail.com'], ['gmaill.com', 'gmail.com'],
      ['gmail.co', 'gmail.com'], ['gmail.cm', 'gmail.com'], ['gnail.com', 'gmail.com'],
      ['gmsil.com', 'gmail.com'], ['vmail.com', 'gmail.com'], ['hmail.com', 'gmail.com'],
      ['gmail.com.br', 'gmail.com'], ['gmail.combr', 'gmail.com'], ['gamail.com', 'gmail.com'],
      ['hotmial.com', 'hotmail.com'], ['hotmal.com', 'hotmail.com'], ['hotmai.com', 'hotmail.com'],
      ['hotmsil.com', 'hotmail.com'], ['hotmail.con', 'hotmail.com'], ['hoail.com', 'hotmail.com'],
      ['hotmail.con.br', 'hotmail.com.br'], ['hotmai.com.br', 'hotmail.com.br'],
      ['outlok.com', 'outlook.com'], ['outloo.com', 'outlook.com'], ['outlook.con', 'outlook.com'],
      ['yahoo.con.br', 'yahoo.com.br'], ['yaoo.com.br', 'yahoo.com.br'], ['uahoo.com.br', 'yahoo.com.br'],
      ['yhaoo.com', 'yahoo.com'], ['iclod.com', 'icloud.com'], ['icloud.com.br', 'icloud.com'],
      ['live.com.br', 'live.com'], ['bol.com', 'bol.com.br'],
      ['buffetalegria.con.br', 'buffetalegria.com.br'], ['empresa.cmo', 'empresa.com'],
    ];
    for (const [errado, certo] of casos) {
      const v = validarEndereco(`maria.silva@${errado}`);
      expect(v.ok, errado).toBe(false);
      if (!v.ok) {
        expect(v.motivo, errado).toBe('digitacao');
        expect(v.sugestao, errado).toBe(`maria.silva@${certo}`);
        expect(v.mensagem).toContain(`maria.silva@${certo}`);
      }
    }
  });

  it('provedor de verdade a uma letra de outro não é erro de digitação', () => {
    for (const d of ['ymail.com', 'mail.com', 'email.com', 'me.com', 'msn.com', 'live.com', 'bol.com.br',
      'uol.com.br', 'terra.com.br', 'hotmail.com.br', 'outlook.com.br', 'rocketmail.com', 'aol.com', 'gmx.com']) {
      expect(validarEndereco(`maria.silva@${d}`).ok, d).toBe(true);
    }
  });
});

describe('frases e regras puras', () => {
  it('toda frase segue as regras de escrita e escapa da tradução do criar-usuario', () => {
    for (const [codigo, frase] of Object.entries(MENSAGEM_DO_MOTIVO)) {
      expect(frase, codigo).not.toContain('—');
      expect(frase, codigo).toMatch(/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/);
      expect(frase.toLowerCase(), codigo).not.toMatch(/limit|rate|email|redirect|already/);
      expect(frase, codigo).not.toMatch(/, e /);
    }
    expect(PREFIXO_DE_BLOQUEIO.toLowerCase()).not.toMatch(/limit|rate|email|redirect/);
  });

  it('as frases dinâmicas também escapam da tradução', () => {
    for (const e of ['maria@gmial.com', 'a@regra3.local', 'x@teste.com', 'maria_x@gmail.com', 'joão@x.com.br']) {
      const v = validarEndereco(e);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.mensagem.replace(e, '').replace(/\S+@\S+/g, '').toLowerCase(), e).not.toMatch(/limit|rate|email|redirect/);
    }
  });

  it('a regra de acesso da conta só vale para o próprio site ou sem endereço de volta', () => {
    expect(regraDeAcessoVale('', APP)).toBe(true);
    expect(regraDeAcessoVale(`${APP}/redefinir-senha?origem=esqueci_senha`, APP)).toBe(true);
    expect(regraDeAcessoVale('https://precificacao.exemplo.com.br/nova-senha', APP)).toBe(false);
    expect(regraDeAcessoVale('https://regramais.regra3.com.br.golpe.com/x', APP)).toBe(false);
  });

  it('o "recuperar" pedido pelo nome não trava por falta de acesso novo; motivo desconhecido some', () => {
    const todos = [...MOTIVOS_DO_AVIAOZINHO, 'inventado'];
    expect(motivosQueTravam('automatico', todos)).toEqual([...MOTIVOS_DO_AVIAOZINHO]);
    expect(motivosQueTravam('recuperar', todos)).not.toContain('sem_acesso_novo');
    expect(motivosQueTravam('automatico', [])).toEqual([]);
  });
});

describe('DNS: a decisão', () => {
  const ok = (status: number, registros: Array<[number, string]> = []): RespostaDns =>
    ({ ok: true, status, registros: registros.map(([tipo, dado]) => ({ tipo, dado })) });
  const falha: RespostaDns = { ok: false };

  it('não existe, MX nulo, MX para localhost, sem MX e sem A: não recebe', () => {
    expect(interpretarRespostas(ok(3), ok(3), ok(3))).toEqual({ situacao: 'nao_recebe', motivo: 'nao_existe' });
    expect(interpretarRespostas(ok(0, [[15, '0 .']]), ok(0, [[1, '172.217.28.165']]), ok(0)))
      .toEqual({ situacao: 'nao_recebe', motivo: 'mx_nulo' });
    expect(interpretarRespostas(ok(0, [[15, '0 localhost.']]), ok(0), ok(0)))
      .toEqual({ situacao: 'nao_recebe', motivo: 'mx_nulo' });
    expect(interpretarRespostas(ok(0), ok(0), ok(0))).toEqual({ situacao: 'nao_recebe', motivo: 'sem_mx_nem_a' });
    expect(interpretarRespostas(falha, ok(3), ok(3))).toEqual({ situacao: 'nao_recebe', motivo: 'nao_existe' });
  });

  it('MX de verdade, CNAME antes do MX, ou só A: recebe', () => {
    expect(interpretarRespostas(ok(0, [[15, '10 mx1.hostinger.com.']]), falha, falha)).toEqual({ situacao: 'recebe' });
    expect(interpretarRespostas(ok(0, [[5, 'alias.x.com.'], [15, '5 mx.x.com.']]), falha, falha)).toEqual({ situacao: 'recebe' });
    expect(interpretarRespostas(ok(0, [[15, '0 .'], [15, '10 mx.x.com.']]), ok(0), ok(0))).toEqual({ situacao: 'recebe' });
    expect(interpretarRespostas(ok(0), ok(0, [[1, '1.2.3.4']]), falha)).toEqual({ situacao: 'recebe' });
    expect(interpretarRespostas(ok(0), falha, ok(0, [[28, '::1']]))).toEqual({ situacao: 'recebe' });
  });

  it('falha ou resposta estranha: indeterminado (não bloqueia)', () => {
    expect(interpretarRespostas(falha, falha, falha).situacao).toBe('indeterminado');
    expect(interpretarRespostas(ok(2), ok(2), ok(2)).situacao).toBe('indeterminado');
    expect(interpretarRespostas(ok(0), falha, ok(0)).situacao).toBe('indeterminado');
    expect(interpretarRespostas(ok(3), ok(0, [[1, '1.2.3.4']]), ok(3)).situacao).toBe('indeterminado');
    expect(interpretarRespostas(ok(5), ok(5), ok(5)).situacao).toBe('indeterminado');
  });
});

describe('DNS: a consulta', () => {
  beforeEach(() => limparCacheDeDominios());

  type Roteiro = (url: URL) => Response | Promise<Response>;
  const falso = (roteiro: Roteiro) => {
    const urls: string[] = [];
    const buscar = (async (entrada: RequestInfo | URL) => {
      const url = new URL(String(entrada));
      urls.push(url.toString());
      return roteiro(url);
    }) as typeof fetch;
    return { buscar, urls };
  };
  const json = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/dns-json' } });
  const tipoPedido = (url: URL) => url.searchParams.get('type');

  it('só o domínio vai para fora, e as três perguntas vão juntas', async () => {
    const { buscar, urls } = falso(() => json({ Status: 3, TC: false }));
    const r = await dominioRecebeEmail('gmial.com.br', { tempoMs: 1_000, buscar });
    expect(r).toEqual({ situacao: 'nao_recebe', motivo: 'nao_existe', emCache: false });
    expect(urls).toHaveLength(3);
    for (const u of urls) {
      expect(u.startsWith('https://cloudflare-dns.com/dns-query?name=gmial.com.br&type=')).toBe(true);
      expect(u).not.toContain('@');
    }
    expect(urls.map((u) => new URL(u).searchParams.get('type')).sort()).toEqual(['A', 'AAAA', 'MX']);
  });

  it('MX nulo do gmail.com.br bloqueia mesmo com registro A', async () => {
    const { buscar } = falso((url) => (tipoPedido(url) === 'MX'
      ? json({ Status: 0, Answer: [{ name: 'gmail.com.br', type: 15, TTL: 300, data: '0 .' }] })
      : tipoPedido(url) === 'A'
        ? json({ Status: 0, Answer: [{ type: 1, data: '172.217.28.165' }] })
        : json({ Status: 0 })));
    expect(await dominioRecebeEmail('gmail.com.br', { tempoMs: 1_000, buscar }))
      .toEqual({ situacao: 'nao_recebe', motivo: 'mx_nulo', emCache: false });
  });

  it('Cloudflare fora do ar: tenta o Google; os dois fora: deixa passar e não guarda', async () => {
    const primeiro = falso((url) => (url.hostname === 'cloudflare-dns.com'
      ? json({}, 500)
      : json({ Status: 0, Answer: [{ type: 15, data: '10 mx.buffet.com.br.' }] })));
    expect(await dominioRecebeEmail('buffet.com.br', { tempoMs: 1_500, buscar: primeiro.buscar }))
      .toEqual({ situacao: 'recebe', emCache: false });
    expect(primeiro.urls.some((u) => u.startsWith('https://dns.google/resolve?name=buffet.com.br&type='))).toBe(true);

    const fora = falso(() => { throw new TypeError('rede'); });
    expect((await dominioRecebeEmail('outro.com.br', { tempoMs: 1_500, buscar: fora.buscar })).situacao).toBe('indeterminado');
    const segunda = falso(() => json({ Status: 0, Answer: [{ type: 15, data: '10 mx.outro.com.br.' }] }));
    await dominioRecebeEmail('outro.com.br', { tempoMs: 1_500, buscar: segunda.buscar });
    expect(segunda.urls.length).toBeGreaterThan(0);
  });

  it('resposta truncada, SERVFAIL e JSON torto: indeterminado', async () => {
    for (const corpo of [{ Status: 0, TC: true, Answer: [{ type: 15, data: '0 .' }] }, { Status: 2 }, { nada: 1 }]) {
      limparCacheDeDominios();
      const { buscar } = falso(() => json(corpo));
      expect((await dominioRecebeEmail('x.com.br', { tempoMs: 1_000, buscar })).situacao, JSON.stringify(corpo)).toBe('indeterminado');
    }
    const { buscar } = falso(() => new Response('<html>', { status: 200 }));
    expect((await dominioRecebeEmail('y.com.br', { tempoMs: 1_000, buscar })).situacao).toBe('indeterminado');
  });

  it('tempo esgotado não bloqueia', async () => {
    const { buscar } = falso((url) => new Promise<Response>((_, rejeitar) => {
      void url;
      setTimeout(() => rejeitar(new DOMException('tempo', 'TimeoutError')), 400);
    }));
    const inicio = Date.now();
    expect((await dominioRecebeEmail('lento.com.br', { tempoMs: 300, buscar })).situacao).toBe('indeterminado');
    expect(Date.now() - inicio).toBeLessThan(1_500);
  });

  it('o resultado fica em cache: recebe por 24 h, não recebe por 1 h', async () => {
    let agora = 1_000_000;
    const relogio = () => agora;
    const recebe = falso(() => json({ Status: 0, Answer: [{ type: 15, data: '10 mx.a.com.' }] }));
    await dominioRecebeEmail('a.com', { tempoMs: 1_000, buscar: recebe.buscar, agora: relogio });
    agora += 23 * 60 * 60 * 1000;
    expect(await dominioRecebeEmail('a.com', { tempoMs: 1_000, buscar: recebe.buscar, agora: relogio }))
      .toEqual({ situacao: 'recebe', emCache: true });
    expect(recebe.urls).toHaveLength(3);

    const naoRecebe = falso(() => json({ Status: 3 }));
    await dominioRecebeEmail('b.com', { tempoMs: 1_000, buscar: naoRecebe.buscar, agora: relogio });
    agora += 61 * 60 * 1000;
    expect((await dominioRecebeEmail('b.com', { tempoMs: 1_000, buscar: naoRecebe.buscar, agora: relogio })).emCache).toBe(false);
    expect(naoRecebe.urls).toHaveLength(6);
  });

  it('nome que não é domínio nem vai para a consulta', async () => {
    const { buscar, urls } = falso(() => json({ Status: 3 }));
    expect((await dominioRecebeEmail('maria@gmail.com', { tempoMs: 1_000, buscar })).situacao).toBe('indeterminado');
    expect((await dominioRecebeEmail('semponto', { tempoMs: 1_000, buscar })).situacao).toBe('indeterminado');
    expect(urls).toHaveLength(0);
  });
});

describe('assinatura do webhook do Resend (Svix)', () => {
  const chave = Buffer.from('segredo-do-resend-com-32-bytes!!').toString('base64');
  const SEGREDO = `whsec_${chave}`;
  const corpo = JSON.stringify({ type: 'email.bounced', data: { email_id: 'e1', to: ['a@x.com'], bounce: { type: 'Permanent' } } });
  const agora = 1_789_000_000;
  const assinar = (id: string, ts: number, texto: string) =>
    createHmac('sha256', Buffer.from(chave, 'base64')).update(`${id}.${ts}.${texto}`).digest('base64');

  it('aceita a assinatura do painel (whsec_ sem v1,) e recusa corpo mexido e segredo errado', async () => {
    const cab = { id: 'msg_2x', timestamp: String(agora), assinatura: `v1,${assinar('msg_2x', agora, corpo)}` };
    expect(await assinaturaDoGanchoConfere(SEGREDO, cab, corpo, agora)).toBe(true);
    expect(await assinaturaDoGanchoConfere(SEGREDO, cab, corpo.replace('Permanent', 'Transient'), agora)).toBe(false);
    expect(await assinaturaDoGanchoConfere(`whsec_${Buffer.from('outro').toString('base64')}`, cab, corpo, agora)).toBe(false);
    expect(await assinaturaDoGanchoConfere(SEGREDO, { ...cab, timestamp: String(agora - 600) }, corpo, agora)).toBe(false);
  });

  it('várias assinaturas separadas por espaço, como o Svix manda', async () => {
    const cab = { id: 'msg_3', timestamp: String(agora), assinatura: `v1,bm9wZQ== v1,${assinar('msg_3', agora, corpo)}` };
    expect(await assinaturaDoGanchoConfere(SEGREDO, cab, corpo, agora)).toBe(true);
  });
});

describe('migração 20260915100000 e funções', () => {
  const migracao = ler('supabase/migrations/20260915100000_emails_validacao.sql');
  const hook = ler('supabase/functions/email-auth-hook/index.ts');
  const aviao = ler('supabase/functions/enviar-email/index.ts');
  const criar = ler('supabase/functions/criar-usuario/index.ts');
  const webhook = ler('supabase/functions/resend-webhook/index.ts');
  const posicao = (texto: string, trecho: string) => {
    const i = texto.indexOf(trecho);
    expect(i, trecho).toBeGreaterThan(-1);
    return i;
  };

  it('as chaves com tela do banco são as FUNCIONALIDADES com rota', () => {
    // Vale a definição da migração mais nova que redefine a função (a central
    // de conversas, 20260930200000, acrescentou 'conversas'). O ROLLBACK- fica
    // de fora: ele volta a lista antiga.
    const definicao = /function calendario\.funcionalidades_com_tela\(\)[\s\S]*?select array\[([^\]]*)\]/;
    const pasta = join(RAIZ, 'supabase/migrations');
    const ultima = readdirSync(pasta)
      .filter((f) => /^\d+_.*\.sql$/.test(f))
      .sort()
      .map((f) => ler(`supabase/migrations/${f}`))
      .filter((t) => definicao.test(t))
      .pop();
    expect(ultima).toBeDefined();
    const m = ultima!.match(definicao);
    expect(m).not.toBeNull();
    // 'encomendas' (20261117120000) é a chave do grupo de acesso das Encomendas;
    // fica de fora desta amarra até entrar em FUNCIONALIDADES (Task 7).
    const doBanco = [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).filter((k) => k !== 'encomendas').sort();
    expect(doBanco).toEqual(FUNCIONALIDADES.filter((f) => f.rota !== null).map((f) => f.key).sort());
  });

  it('os motivos da prévia são os do módulo, na mesma ordem, e cada um tem frase', () => {
    const corpo = migracao.slice(posicao(migracao, 'function calendario.guru_previa_acesso_interna'));
    const ordem = [...corpo.matchAll(/array_append\(v_motivos, '([a-z_]+)'\)/g)].map((x) => x[1]);
    expect(ordem).toEqual([...MOTIVOS_DO_AVIAOZINHO]);
    for (const m of MOTIVOS_DO_AVIAOZINHO) expect(MENSAGEM_DO_MOTIVO[m], m).toBeTruthy();
  });

  it('as frases de devolução do banco são as do módulo', () => {
    for (const efeito of ['devolucao', 'reclamacao', 'supressao'] as const) {
      expect(migracao).toContain(`when '${efeito}'`);
      expect(migracao).toContain(`then '${MENSAGEM_DO_MOTIVO[efeito]}'`);
    }
  });

  it('sem travessão, e o webhook é publicado sem verificação de JWT', () => {
    expect(migracao).not.toContain('—');
    expect(webhook).not.toContain('—');
    expect(ler('supabase/functions/_shared/dns-email.ts')).not.toContain('—');
    expect(ler('supabase/config.toml')).toMatch(/\[functions\.resend-webhook\]\s*\nverify_jwt = false/);
  });

  it('as funções de servidor só rodam com a service_role, as da tela só com login', () => {
    for (const f of ['email_acesso_da_conta(uuid)', 'guru_previa_acesso_interna(text)',
      'email_travar_aviaozinho(text, uuid)', 'email_destravar_aviaozinho(text)']) {
      expect(migracao, f).toContain(`revoke all on function calendario.${f} from public, anon, authenticated;`);
      expect(migracao, f).toContain(`grant execute on function calendario.${f} to service_role;`);
    }
    for (const f of ['email_liberar_endereco(text)', 'email_bloquear_endereco(text, text)',
      'email_listar_bloqueios(text, text, integer, integer)', 'guru_previa_acesso(text)', 'email_ver_envio(uuid)']) {
      expect(migracao, f).toContain(`revoke all on function calendario.${f} from public, anon, service_role;`);
      expect(migracao, f).toContain(`grant execute on function calendario.${f} to authenticated;`);
    }
    // As que mudam dado pela tela conferem o admin antes de tudo.
    for (const f of ['email_liberar_endereco', 'email_bloquear_endereco', 'email_listar_bloqueios']) {
      const corpo = migracao.slice(posicao(migracao, `function calendario.${f}(`));
      expect(corpo.indexOf("calendario.has_role(auth.uid(), 'admin'")).toBeLessThan(corpo.indexOf('v_email :=') === -1
        ? corpo.indexOf('v_mostrar not in') : corpo.indexOf('v_email :='));
    }
  });

  it('o gancho confere antes do provedor e responde {} calado na recuperação', () => {
    expect(posicao(hook, 'checarEnderecos(admin')).toBeLessThan(posicao(hook, 'await enviarPeloProvedor('));
    expect(posicao(hook, 'acessoDaConta(admin')).toBeLessThan(posicao(hook, 'await enviarPeloProvedor('));
    expect(hook).toMatch(/const TIPOS_QUE_CALAM = \["recovery", "magiclink"\];/);
    expect(hook).toContain('regraDeAcessoVale(redirectTo, appUrl)');
    expect(hook).toContain('erroParaOAuth(400, `${PREFIXO_DE_BLOQUEIO}');
  });

  it('o aviãozinho recusa antes de ler a conta, gerar link ou criar conta', () => {
    const link = posicao(aviao, 'await montarLink(');
    const conta = posicao(aviao, 'await lerConta(');
    for (const trecho of ['validarEndereco(para)', 'checarEnderecos(admin, [para]', 'lerPrevia(admin, para)', 'motivosQueTravam(pedido']) {
      expect(posicao(aviao, trecho), trecho).toBeLessThan(conta);
    }
    expect(posicao(aviao, 'await travar(admin')).toBeLessThan(link);
    expect(aviao).not.toContain('"guru_previa_acesso"');
  });

  it('o Novo usuário confere antes do convite', () => {
    const convite = posicao(criar, 'inviteUserByEmail(');
    expect(posicao(criar, 'validarEndereco(email)')).toBeLessThan(convite);
    expect(posicao(criar, 'checarEnderecos(admin, [email]')).toBeLessThan(convite);
    expect(criar).toContain('startsWith(PREFIXO_DE_BLOQUEIO)');
  });

  it('o webhook confere a assinatura antes do JSON e não põe endereço nem assunto no log', () => {
    expect(posicao(webhook, 'Deno.env.get("RESEND_WEBHOOK_SECRET")')).toBeLessThan(posicao(webhook, 'await lerCorpoLimitado(req'));
    expect(posicao(webhook, 'await assinaturaDoGanchoConfere(')).toBeLessThan(posicao(webhook, 'JSON.parse('));
    expect(webhook).toContain('svix-${nome}');
    const logs = webhook.split('\n').filter((l) => l.includes('console.'));
    expect(logs.length).toBeGreaterThan(2);
    for (const l of logs) expect(l, l).not.toMatch(/\b(destinos|dados|evento\.data|subject|detalhe|corpoCru)\b/);
    expect(webhook).not.toContain('api.resend.com');
  });
});

// Decisão do dono de 16/09/2026: a aba Plataformas saiu e o acesso vem só da
// oferta (grupo e vencimento). As frases que o servidor grava na auditoria e
// devolve para a tela não podem mais mandar ligar produto nem ir a Plataformas.
describe('sem a aba Plataformas', () => {
  // Só o que vira texto visível: comentário pode contar a história.
  const semComentarios = (texto: string) => texto.split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .map((l) => l.replace(/\s\/\/\s.*$/, ''))
    .join('\n');

  it('a frase do sem_grupo fala da oferta e aponta para Grupos de acesso, Ofertas', () => {
    const frase = MENSAGEM_DO_MOTIVO.sem_grupo;
    expect(frase).toContain('Configurações, Grupos de acesso, Ofertas');
    expect(frase).toContain('vencimento');
    expect(frase).not.toMatch(/produto|plataformas|ligu|ligad/i);
  });

  it('nenhuma frase do módulo nem do aviãozinho manda para Plataformas ou fala em produto ligado', () => {
    for (const [codigo, frase] of Object.entries(MENSAGEM_DO_MOTIVO)) {
      expect(frase, codigo).not.toMatch(/plataformas|produto.{0,20}ligad|ligue o/i);
    }
    const aviao = semComentarios(ler('supabase/functions/enviar-email/index.ts'));
    expect(aviao).not.toMatch(/Plataformas/);
    expect(aviao).not.toContain('Nenhum produto');
    expect(aviao).toContain('Configurações, Grupos de acesso, Ofertas');
  });
});
