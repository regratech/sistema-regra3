// O envio de e-mail pelo sistema, conferido sem rede e sem mandar nada.
//
// O que se prova aqui:
//   . a lógica pura da Edge Function é a mesma do módulo (teste de espelho);
//   . o link nunca fica no corpo guardado, e o endereço de volta não perde a
//     origem no caminho;
//   . cada pedido do Auth vai para o modelo e para o endereço certos (a troca
//     de e-mail tem os nomes invertidos);
//   . a assinatura recusa corpo mexido, segredo errado e pedido velho;
//   . a cópia de fábrica das Edge Functions é igual aos arquivos .html, e a
//     migração conhece as mesmas origens e os mesmos modelos.
import { readFileSync, readdirSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  MARCADOR_CODIGO, MARCADOR_LINK, ORIGENS_DE_EMAIL, ORIGENS_PELO_LINK, ROTULO_DA_ORIGEM,
  assinaturaDoGanchoConfere, contaSemSenha, destinatariosDoGancho, ehDoSite, escaparHtml,
  linkDaTelaDeSenha, linkDeVerificacao, linkDoGancho, mascarar, modeloDoTipo, montarCorpos,
  nomeDoUsuario, origemDoGancho, origemDoRedirect, preencher, validarEndereco,
} from '@/lib/email-envio';
import { MODELOS_DE_FABRICA } from '../../supabase/functions/_shared/modelos-de-fabrica';
// O próprio gerador: o teste compara a cópia com o que ele produziria agora.
import { gerar } from '../../scripts/gerar-modelos-de-fabrica.mjs';

const RAIZ = process.cwd();
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n');

const APP = 'https://regramais.regra3.com.br';
const SUPA = 'https://gfdabsaqhsupikvpcbge.supabase.co';
const HASH = '7d5b7b1964cf5d388340a7f04f1dbb5eeb6c7b52ef8270e1737a58d0';

describe('espelho entre src/lib/email-envio.ts e supabase/functions/_shared/email.ts', () => {
  const INICIO = 'ESPELHO-EMAIL-INICIO';
  const FIM = 'ESPELHO-EMAIL-FIM';

  function blocoEspelhado(texto: string, arquivo: string): string {
    const i = texto.indexOf(INICIO);
    const j = texto.lastIndexOf(FIM);
    expect(i, `marca de início em ${arquivo}`).toBeGreaterThan(-1);
    expect(j, `marca de fim em ${arquivo}`).toBeGreaterThan(i);
    return texto.slice(i + INICIO.length, j);
  }

  it('o bloco é igual, caractere por caractere', () => {
    const doModulo = blocoEspelhado(ler('src/lib/email-envio.ts'), 'src/lib/email-envio.ts');
    const daFuncao = blocoEspelhado(ler('supabase/functions/_shared/email.ts'), '_shared/email.ts');
    expect(daFuncao).toBe(doModulo);
    // Piso: sem ele, dois blocos vazios passariam por iguais.
    expect(doModulo.length).toBeGreaterThan(8000);
  });
});

// Revisão de 15/09/2026: casos conferidos no DNS de verdade (só o domínio saiu).
describe('validarEndereco: digitação sem travar domínio de verdade', () => {
  it('provedor de outro país não é erro de digitação do .com.br', () => {
    // Todos com MX da Microsoft ou do Yahoo. Antes viravam "você quis dizer .com.br?".
    for (const d of ['yahoo.com.ar', 'hotmail.com.ar', 'outlook.com.ar', 'hotmail.com.tr', 'outlook.com.gr',
      'hotmail.com.bo', 'hotmail.com.mx', 'yahoo.com.mx', 'outlook.com.au']) {
      const v = validarEndereco(`maria.silva@${d}`);
      expect(v.ok, `${d}: ${v.ok ? '' : v.mensagem}`).toBe(true);
    }
  });

  it('domínio de empresa a uma letra de um provedor passa', () => {
    for (const d of ['cloud.com', 'wahoo.com', 'cloud.com.br', 'alunos.cim.escola.com.br', 'cim.org.br']) {
      const v = validarEndereco(`maria.silva@${d}`);
      expect(v.ok, `${d}: ${v.ok ? '' : v.mensagem}`).toBe(true);
    }
  });

  it('provedor sem .com.br com erro de digitação e .br no fim sugere o certo', () => {
    // gmai.com.br tem MX de terceiro: o link de senha iria para um desconhecido.
    for (const [errado, certo] of [['gmai.com.br', 'gmail.com'], ['gmial.com.br', 'gmail.com'], ['gmil.com.br', 'gmail.com'],
      ['iclod.com.br', 'icloud.com'], ['gmail.com.br', 'gmail.com']] as const) {
      const v = validarEndereco(`maria.silva@${errado}`);
      expect(v.ok, errado).toBe(false);
      if (!v.ok) expect(v.sugestao, errado).toBe(`maria.silva@${certo}`);
    }
    expect(validarEndereco('maria.silva@email.com.br').ok).toBe(true);
    expect(validarEndereco('maria.silva@ymail.com.br').ok).toBe(true);
  });

  it('terminação ".com" mal digitada continua pega no fim e antes do país', () => {
    for (const [errado, certo] of [['buffet.con.br', 'buffet.com.br'], ['buffet.cmo', 'buffet.com'], ['hotmail.con', 'hotmail.com']] as const) {
      const v = validarEndereco(`maria.silva@${errado}`);
      expect(v.ok, errado).toBe(false);
      if (!v.ok) expect(v.sugestao, errado).toBe(`maria.silva@${certo}`);
    }
  });
});

describe('preencher', () => {
  it('aceita a variável com e sem espaço, várias vezes', () => {
    const html = '<a href="{{ .ConfirmationURL }}">x</a> {{.ConfirmationURL}} {{  .Nome  }}';
    expect(preencher(html, { ConfirmationURL: 'https://a/b?x=1&y=2', Nome: 'Maria' }))
      .toBe('<a href="https://a/b?x=1&y=2">x</a> https://a/b?x=1&y=2 Maria');
  });

  it('não interpreta $& nem $1 do valor e deixa variável sem valor como está', () => {
    expect(preencher('{{ .Token }} {{ .Outra }}', { Token: '$&$1' })).toBe('$&$1 {{ .Outra }}');
    expect(preencher('{{ .constructor }} {{ .toString }}', {})).toBe('{{ .constructor }} {{ .toString }}');
  });

  it('variável que chega dentro de um valor não é trocada (nome é editado pela própria pessoa)', () => {
    const nome = '{{ .ConfirmationURL }} {{.Token}}';
    // Nome antes do link na ordem das chaves: com trocas em sequência, o link entrava.
    expect(preencher('Olá {{ .Nome }}: {{ .ConfirmationURL }}', { Nome: nome, ConfirmationURL: 'https://link', Token: '305805' }))
      .toBe(`Olá ${nome}: https://link`);
    const { enviar, registrar } = montarCorpos(
      '<p>{{ .Nome }}</p><a href="{{ .ConfirmationURL }}">x</a>',
      { Nome: nome, ConfirmationURL: `${APP}/redefinir-senha?token_hash=${HASH}&type=recovery`, Token: '305805' },
      { ConfirmationURL: MARCADOR_LINK, Token: MARCADOR_CODIGO },
    );
    expect(enviar.split(HASH).length - 1).toBe(1);
    expect(enviar).not.toContain('305805');
    expect(registrar).toBe(`<p>${nome}</p><a href="${MARCADOR_LINK}">x</a>`);
  });
});

describe('escaparHtml', () => {
  it('neutraliza nome com marcação', () => {
    expect(escaparHtml('<a href="x">Maria & Cia</a>')).toBe('&lt;a href=&quot;x&quot;&gt;Maria &amp; Cia&lt;/a&gt;');
  });
});

describe('corpo guardado sem credencial', () => {
  const link = `${APP}/redefinir-senha?tipo=convite&origem=convite_usuario&token_hash=${HASH}&type=invite`;
  const html = '<a href="{{ .ConfirmationURL }}">Criar</a><span>{{ .ConfirmationURL }}</span><b>{{ .Token }}</b>{{ .Nome }}';

  it('o corpo enviado tem o link e o código; o guardado tem só os marcadores', () => {
    const { enviar, registrar } = montarCorpos(
      html,
      { ConfirmationURL: link, Token: '305805', Nome: 'Maria' },
      { ConfirmationURL: MARCADOR_LINK, Token: MARCADOR_CODIGO },
    );
    expect(enviar).toContain(link);
    expect(enviar).toContain('305805');
    expect(registrar).not.toContain(HASH);
    expect(registrar).not.toContain('305805');
    expect(registrar).toContain(MARCADOR_LINK);
    expect(registrar).toContain(MARCADOR_CODIGO);
    expect(registrar).toContain('Maria');
  });

  it('mascarar pega o link colado à mão, com &amp; e codificado', () => {
    const colado = `<p>${link.replace(/&/g, '&amp;')}</p><p>${encodeURIComponent(link)}</p><p>${link}</p>`;
    const limpo = mascarar(colado, [{ valor: link, marcador: MARCADOR_LINK }]);
    expect(limpo).not.toContain(HASH);
    expect(limpo.split(MARCADOR_LINK).length - 1).toBe(3);
  });

  it('o link inteiro some antes do pedaço dele, e valor curto não troca nada', () => {
    const limpo = mascarar(`x ${link} y ${HASH} z 12345`, [
      { valor: HASH, marcador: '[hash]' },
      { valor: link, marcador: MARCADOR_LINK },
      { valor: '12345', marcador: '[curto]' },
    ]);
    expect(limpo).toBe(`x ${MARCADOR_LINK} y [hash] z 12345`);
  });

  it('link real do /auth/v1/verify some do corpo guardado, cru e com &amp;', () => {
    // O formato que o gancho monta para troca de e-mail, link de entrada e
    // outro site: `&` de verdade e o endereço de volta codificado dentro.
    const verify = linkDeVerificacao(SUPA, HASH, 'recovery', `${APP}/redefinir-senha?tipo=convite&origem=esqueci_senha`);
    expect(verify).toContain('&type=recovery&redirect_to=');
    const modelo = '<a href="{{ .ConfirmationURL }}">Redefinir</a><p>Ou copie: {{.ConfirmationURL}}</p>'
      + `<p>${verify.replace(/&/g, '&amp;')}</p><p>${verify}</p><p>Código: {{ .Token }}</p>`;
    const { enviar, registrar } = montarCorpos(
      modelo,
      { ConfirmationURL: verify, Token: '305805' },
      { ConfirmationURL: MARCADOR_LINK, Token: MARCADOR_CODIGO },
    );
    expect(enviar).toContain(`href="${verify}"`);
    expect(enviar).toContain('305805');
    for (const vazamento of [HASH, 'token=', 'type=recovery', 'redirect_to', 'auth/v1/verify', '305805']) {
      expect(registrar, vazamento).not.toContain(vazamento);
    }
    expect(registrar.split(MARCADOR_LINK).length - 1).toBe(4);
    expect(registrar).toContain(`Código: ${MARCADOR_CODIGO}`);
  });

  it('link da tela com token_hash (convite do gancho) some do corpo guardado, cru e com &amp;', () => {
    const tela = linkDoGancho({
      tipo: 'invite', tokenHash: HASH, redirectTo: `${APP}/redefinir-senha?tipo=convite&origem=convite_usuario`,
      appUrl: APP, supabaseUrl: SUPA, convite: true,
    });
    const modelo = `<a href="{{ .ConfirmationURL }}">Criar</a><p>${tela.replace(/&/g, '&amp;')}</p>`;
    const { registrar } = montarCorpos(modelo, { ConfirmationURL: tela }, { ConfirmationURL: MARCADOR_LINK });
    expect(registrar).not.toContain(HASH);
    expect(registrar).not.toContain('token_hash');
    expect(registrar.split(MARCADOR_LINK).length - 1).toBe(2);
  });

  it('link que não é credencial (login do ampliado) fica visível', () => {
    const { registrar } = montarCorpos('<a href="{{ .ConfirmationURL }}">', { ConfirmationURL: `${APP}/login` }, {});
    expect(registrar).toContain(`${APP}/login`);
  });
});

describe('modeloDoTipo', () => {
  it('cada pedido do Auth tem o seu modelo', () => {
    expect(modeloDoTipo('invite')).toEqual({ modelo: 'convite', link: 'convite' });
    expect(modeloDoTipo('recovery')).toEqual({ modelo: 'recuperar', link: 'recuperacao' });
    expect(modeloDoTipo('email_change')).toEqual({ modelo: 'troca_email', link: 'troca_email' });
    expect(modeloDoTipo('magiclink')).toEqual({ modelo: 'link_de_acesso', link: 'login' });
    expect(modeloDoTipo('signup')).toEqual({ modelo: 'link_de_acesso', link: 'confirmacao' });
    expect(modeloDoTipo('reauthentication')).toEqual({ modelo: 'link_de_acesso', link: 'codigo' });
  });

  it('recuperação de conta que nunca teve senha usa o convite (regra do aviãozinho)', () => {
    expect(modeloDoTipo('recovery', true)).toEqual({ modelo: 'convite', link: 'convite' });
    expect(contaSemSenha({ user_metadata: { precisa_definir_senha: true } })).toBe(true);
    expect(contaSemSenha({ user_metadata: { precisa_definir_senha: 'true' } })).toBe(false);
    expect(contaSemSenha({})).toBe(false);
  });

  it('avisos e tipos desconhecidos não têm modelo (o gancho responde ok e registra ignorado)', () => {
    for (const t of ['password_changed_notification', 'email_changed_notification',
      'identity_linked_notification', 'mfa_factor_enrolled_notification', 'tipo_que_ainda_nao_existe', '']) {
      expect(modeloDoTipo(t)).toBeNull();
    }
  });

  it('nome vem do metadata do sistema, com as grafias de outros apps de reserva', () => {
    expect(nomeDoUsuario({ user_metadata: { nome: ' Maria ' } })).toBe('Maria');
    expect(nomeDoUsuario({ user_metadata: { full_name: 'João' } })).toBe('João');
    expect(nomeDoUsuario({ user_metadata: null })).toBe('');
  });
});

describe('origem', () => {
  it('lê só as origens que passam pelo gancho; o resto vira "outro"', () => {
    expect(origemDoRedirect(`${APP}/redefinir-senha?origem=esqueci_senha`)).toBe('esqueci_senha');
    expect(origemDoRedirect(`${APP}/redefinir-senha?tipo=convite&origem=convite_usuario`)).toBe('convite_usuario');
    expect(origemDoRedirect(`${APP}/redefinir-senha?origem=reenvio_envelope`)).toBe('reenvio_envelope');
    expect(origemDoRedirect(`${APP}/redefinir-senha?origem=meus_dados`)).toBe('meus_dados');
    // Declarar o que só o servidor grava não cola.
    expect(origemDoRedirect(`${APP}/redefinir-senha?origem=aviaozinho`)).toBe('outro');
    expect(origemDoRedirect(`${APP}/redefinir-senha?origem=painel_supabase`)).toBe('outro');
    expect(origemDoRedirect(`${APP}/redefinir-senha?origem=<script>`)).toBe('outro');
    expect(origemDoRedirect(`${APP}/redefinir-senha`)).toBeNull();
    expect(origemDoRedirect('não é url')).toBeNull();
    expect(origemDoRedirect('')).toBeNull();
  });

  it('sem origem declarada, decide pelo tipo e pelo endereço', () => {
    expect(origemDoGancho('recovery', '', APP)).toBe('painel_supabase');
    expect(origemDoGancho('invite', APP, APP)).toBe('painel_supabase');
    expect(origemDoGancho('magiclink', `${APP}/`, APP)).toBe('painel_supabase');
    expect(origemDoGancho('recovery', `${APP}/redefinir-senha`, APP)).toBe('outro');
    expect(origemDoGancho('email_change', `${APP}/meus-dados`, APP)).toBe('troca_email');
    expect(origemDoGancho('recovery', 'https://precificacao.exemplo.com.br/', APP)).toBe('outro');
    expect(origemDoGancho('signup', '', APP)).toBe('outro');
    expect(origemDoGancho('recovery', `${APP}/redefinir-senha?origem=esqueci_senha`, APP)).toBe('esqueci_senha');
  });

  it('toda origem tem rótulo, e as do link são um pedaço da lista', () => {
    for (const o of ORIGENS_DE_EMAIL) expect(ROTULO_DA_ORIGEM[o]).toBeTruthy();
    for (const o of ORIGENS_PELO_LINK) expect(ORIGENS_DE_EMAIL).toContain(o);
    expect(Object.values(ROTULO_DA_ORIGEM).join(' ')).not.toContain('—');
  });

  it('ehDoSite compara esquema, host e porta', () => {
    expect(ehDoSite(`${APP}/x?y=1`, APP)).toBe(true);
    expect(ehDoSite('http://regramais.regra3.com.br/x', APP)).toBe(false);
    expect(ehDoSite('https://regramais.regra3.com.br.golpe.com/x', APP)).toBe(false);
  });
});

describe('links', () => {
  const redirect = `${APP}/redefinir-senha?tipo=convite&origem=convite_usuario`;

  it('o /auth/v1/verify leva o endereço de volta inteiro, com a query', () => {
    const url = new URL(linkDeVerificacao(`${SUPA}/`, HASH, 'invite', redirect));
    expect(url.origin + url.pathname).toBe(`${SUPA}/auth/v1/verify`);
    expect(url.searchParams.get('token')).toBe(HASH);
    expect(url.searchParams.get('type')).toBe('invite');
    // O `&origem=` não pode virar parâmetro do /verify.
    expect(url.searchParams.get('origem')).toBeNull();
    expect(url.searchParams.get('redirect_to')).toBe(redirect);
  });

  it('convite do site vai direto para a tela, protegido contra prévia', () => {
    const url = new URL(linkDoGancho({
      tipo: 'invite', tokenHash: HASH, redirectTo: redirect, appUrl: APP, supabaseUrl: SUPA, convite: true,
    }));
    expect(url.origin + url.pathname).toBe(`${APP}/redefinir-senha`);
    expect(url.searchParams.get('token_hash')).toBe(HASH);
    expect(url.searchParams.get('type')).toBe('invite');
    expect(url.searchParams.get('tipo')).toBe('convite');
    expect(url.searchParams.get('origem')).toBe('convite_usuario');
  });

  it('recuperação de conta sem senha ganha tipo=convite; recuperação comum não', () => {
    const semSenha = new URL(linkDoGancho({
      tipo: 'recovery', tokenHash: HASH, redirectTo: `${APP}/redefinir-senha?origem=esqueci_senha`,
      appUrl: APP, supabaseUrl: SUPA, convite: true,
    }));
    expect(semSenha.searchParams.get('type')).toBe('recovery');
    expect(semSenha.searchParams.get('tipo')).toBe('convite');
    expect(semSenha.searchParams.get('origem')).toBe('esqueci_senha');

    const comum = new URL(linkDoGancho({
      tipo: 'recovery', tokenHash: HASH, redirectTo: `${APP}/redefinir-senha?origem=esqueci_senha`,
      appUrl: APP, supabaseUrl: SUPA, convite: false,
    }));
    expect(comum.searchParams.get('tipo')).toBeNull();
  });

  it('parâmetro de credencial no endereço de volta não é copiado para o link', () => {
    const url = new URL(linkDaTelaDeSenha(APP, HASH, 'recovery',
      `${APP}/redefinir-senha?token_hash=falso&type=invite&code=x&origem=meus_dados`, false));
    expect(url.searchParams.getAll('token_hash')).toEqual([HASH]);
    expect(url.searchParams.getAll('type')).toEqual(['recovery']);
    expect(url.searchParams.get('code')).toBeNull();
    expect(url.searchParams.get('origem')).toBe('meus_dados');
  });

  it('do endereço de volta só passam tipo e origem (o /recover é público)', () => {
    // Quem pede a recuperação escolhe o endereço de volta. Um `?error_code=`
    // ali fazia a tela dizer "link expirado" num link bom.
    const url = new URL(linkDaTelaDeSenha(APP, HASH, 'recovery',
      `${APP}/redefinir-senha?error=x&error_code=otp_expired&error_description=y&access_token=a`
      + '&refresh_token=b&code=c&next=https%3A%2F%2Fgolpe.com&origem=esqueci_senha&tipo=convite', false));
    expect([...url.searchParams.keys()].sort()).toEqual(['origem', 'tipo', 'token_hash', 'type']);
    expect(url.searchParams.get('token_hash')).toBe(HASH);
  });

  it('pedido do painel (sem endereço de volta) também vai para a tela', () => {
    const url = new URL(linkDoGancho({
      tipo: 'recovery', tokenHash: HASH, redirectTo: '', appUrl: APP, supabaseUrl: SUPA, convite: false,
    }));
    expect(url.origin + url.pathname).toBe(`${APP}/redefinir-senha`);
  });

  it('outro site, PKCE, troca de e-mail e link de entrada vão pelo /auth/v1/verify', () => {
    const outro = 'https://precificacao.exemplo.com.br/nova-senha?x=1';
    const casos = [
      { tipo: 'recovery', tokenHash: HASH, redirectTo: outro, esperado: outro },
      { tipo: 'recovery', tokenHash: `pkce_${HASH}`, redirectTo: redirect, esperado: redirect },
      { tipo: 'email_change', tokenHash: HASH, redirectTo: `${APP}/meus-dados`, esperado: `${APP}/meus-dados` },
      { tipo: 'magiclink', tokenHash: HASH, redirectTo: '', esperado: APP },
    ];
    for (const c of casos) {
      const url = new URL(linkDoGancho({ ...c, appUrl: `${APP}/`, supabaseUrl: SUPA, convite: false }));
      expect(url.pathname, c.tipo).toBe('/auth/v1/verify');
      expect(url.searchParams.get('type')).toBe(c.tipo);
      expect(url.searchParams.get('token')).toBe(c.tokenHash);
      expect(url.searchParams.get('redirect_to')).toBe(c.esperado);
    }
  });

  it('pedido só de código não tem link: o botão leva ao site', () => {
    expect(linkDoGancho({
      tipo: 'reauthentication', tokenHash: '', redirectTo: '', appUrl: `${APP}/`, supabaseUrl: SUPA, convite: false,
    })).toBe(APP);
  });
});

describe('destinatariosDoGancho', () => {
  it('fora da troca de e-mail, um e-mail para a conta', () => {
    expect(destinatariosDoGancho(
      { email: ' Maria@Buffet.com ' },
      { email_action_type: 'invite', token: '123456', token_hash: HASH },
    )).toEqual([{ para: 'maria@buffet.com', tokenHash: HASH, token: '123456', papel: 'unico' }]);
  });

  it('troca segura ligada: dois e-mails, com os nomes invertidos da documentação', () => {
    const lista = destinatariosDoGancho(
      { email: 'atual@x.com', new_email: 'novo@x.com' },
      { email_action_type: 'email_change', token: '111111', token_hash: 'hash-do-novo',
        token_new: '222222', token_hash_new: 'hash-do-atual' },
    );
    expect(lista).toEqual([
      { para: 'atual@x.com', tokenHash: 'hash-do-atual', token: '111111', papel: 'atual' },
      { para: 'novo@x.com', tokenHash: 'hash-do-novo', token: '222222', papel: 'novo' },
    ]);
  });

  it('troca segura desligada: um e-mail só, para o endereço NOVO', () => {
    expect(destinatariosDoGancho(
      { email: 'atual@x.com', new_email: 'novo@x.com' },
      { email_action_type: 'email_change', token: '333333', token_hash: 'hash', token_new: '', token_hash_new: '' },
    )).toEqual([{ para: 'novo@x.com', tokenHash: 'hash', token: '333333', papel: 'novo' }]);
  });

  it('pedido sem a credencial não tem destinatário (o gancho falha em vez de mandar botão vazio)', () => {
    for (const tipo of ['invite', 'recovery', 'magiclink', 'signup']) {
      expect(destinatariosDoGancho({ email: 'a@x.com' }, { email_action_type: tipo, token: '123456', token_hash: '' }), tipo)
        .toEqual([]);
    }
    expect(destinatariosDoGancho({ email: 'a@x.com' }, { email_action_type: 'reauthentication', token: '' })).toEqual([]);
    expect(destinatariosDoGancho({ email: 'a@x.com' }, { email_action_type: 'reauthentication', token: '123456' }))
      .toEqual([{ para: 'a@x.com', tokenHash: '', token: '123456', papel: 'unico' }]);
  });

  it('troca segura com um dos dois endereços faltando manda só para quem tem', () => {
    expect(destinatariosDoGancho(
      { email: '', new_email: 'novo@x.com' },
      { email_action_type: 'email_change', token: '1', token_hash: 'hash-do-novo', token_new: '2', token_hash_new: 'hash-do-atual' },
    )).toEqual([{ para: 'novo@x.com', tokenHash: 'hash-do-novo', token: '2', papel: 'novo' }]);
  });

  it('sem endereço ou sem hash na troca, ninguém recebe', () => {
    expect(destinatariosDoGancho({ email: 'a@x.com' }, { email_action_type: 'email_change', token_hash: 'h' })).toEqual([]);
    expect(destinatariosDoGancho({}, { email_action_type: 'recovery', token_hash: 'h' })).toEqual([]);
  });
});

describe('assinatura do gancho', () => {
  const chave = Buffer.from('segredo-de-teste-com-32-bytes!!!').toString('base64');
  const SEGREDO = `v1,whsec_${chave}`;
  const corpo = JSON.stringify({ user: { email: 'a@x.com' }, email_data: { email_action_type: 'recovery' } });
  const agora = 1_789_000_000;
  const assinar = (b64: string, id: string, ts: number, texto: string) =>
    createHmac('sha256', Buffer.from(b64, 'base64')).update(`${id}.${ts}.${texto}`).digest('base64');
  const cabecalhos = (assinatura: string, ts = agora) =>
    ({ id: 'msg_1', timestamp: String(ts), assinatura });

  it('aceita a assinatura certa', async () => {
    const sig = `v1,${assinar(chave, 'msg_1', agora, corpo)}`;
    expect(await assinaturaDoGanchoConfere(SEGREDO, cabecalhos(sig), corpo, agora)).toBe(true);
  });

  it('recusa corpo mexido, segredo errado e cabeçalho faltando', async () => {
    const sig = `v1,${assinar(chave, 'msg_1', agora, corpo)}`;
    expect(await assinaturaDoGanchoConfere(SEGREDO, cabecalhos(sig), `${corpo} `, agora)).toBe(false);
    const outra = Buffer.from('outro-segredo-qualquer').toString('base64');
    expect(await assinaturaDoGanchoConfere(`v1,whsec_${outra}`, cabecalhos(sig), corpo, agora)).toBe(false);
    expect(await assinaturaDoGanchoConfere(SEGREDO, { ...cabecalhos(sig), id: null }, corpo, agora)).toBe(false);
    expect(await assinaturaDoGanchoConfere(SEGREDO, cabecalhos('v1,'), corpo, agora)).toBe(false);
  });

  it('recusa assinatura de outro id ou de outro horário (não dá para reaproveitar)', async () => {
    const sig = `v1,${assinar(chave, 'msg_1', agora, corpo)}`;
    expect(await assinaturaDoGanchoConfere(SEGREDO, { ...cabecalhos(sig), id: 'msg_2' }, corpo, agora)).toBe(false);
    expect(await assinaturaDoGanchoConfere(SEGREDO, cabecalhos(sig, agora + 1), corpo, agora)).toBe(false);
    expect(await assinaturaDoGanchoConfere(SEGREDO, { ...cabecalhos(sig), timestamp: `${agora}.0` }, corpo, agora)).toBe(false);
    expect(await assinaturaDoGanchoConfere('', cabecalhos(sig), corpo, agora)).toBe(false);
    expect(await assinaturaDoGanchoConfere('v1,whsec_', cabecalhos(sig), corpo, agora)).toBe(false);
  });

  it('recusa horário fora da tolerância de 5 minutos, para trás e para frente', async () => {
    const futuro = agora + 301;
    const sigFuturo = `v1,${assinar(chave, 'msg_1', futuro, corpo)}`;
    expect(await assinaturaDoGanchoConfere(SEGREDO, cabecalhos(sigFuturo, futuro), corpo, agora)).toBe(false);
    const ts = agora - 301;
    const sig = `v1,${assinar(chave, 'msg_1', ts, corpo)}`;
    expect(await assinaturaDoGanchoConfere(SEGREDO, cabecalhos(sig, ts), corpo, agora)).toBe(false);
    const dentro = agora - 299;
    const sig2 = `v1,${assinar(chave, 'msg_1', dentro, corpo)}`;
    expect(await assinaturaDoGanchoConfere(SEGREDO, cabecalhos(sig2, dentro), corpo, agora)).toBe(true);
  });

  it('troca de segredo sem parada: vários segredos com "|" e várias assinaturas no cabeçalho', async () => {
    const velha = Buffer.from('segredo-velho').toString('base64');
    const sigVelha = assinar(velha, 'msg_1', agora, corpo);
    const sigNova = assinar(chave, 'msg_1', agora, corpo);
    // O Auth assina com todos e junta com ", ".
    const cab = cabecalhos(`v1,${sigNova}, v1,${sigVelha}`);
    expect(await assinaturaDoGanchoConfere(`v1,whsec_${velha}`, cab, corpo, agora)).toBe(true);
    expect(await assinaturaDoGanchoConfere(`v1,whsec_${Buffer.from('x').toString('base64')}|${SEGREDO}`,
      cabecalhos(`v1,${sigNova}`), corpo, agora)).toBe(true);
  });
});

describe('modelos de fábrica', () => {
  const arquivos = readdirSync(join(RAIZ, 'supabase', 'emails')).filter((f) => f.endsWith('.html')).sort();

  it('a cópia das Edge Functions é a saída atual do gerador (rode node scripts/gerar-modelos-de-fabrica.mjs)', () => {
    expect(ler('supabase/functions/_shared/modelos-de-fabrica.ts')).toBe(gerar());
  });

  it('cada arquivo .html tem a sua cópia, byte a byte com LF', () => {
    expect(Object.values(MODELOS_DE_FABRICA).map((m) => m.arquivo).sort()).toEqual(arquivos);
    for (const m of Object.values(MODELOS_DE_FABRICA)) {
      expect(m.html, m.arquivo).toBe(ler(`supabase/emails/${m.arquivo}`));
    }
  });

  it('a migração cria as chaves novas com o assunto do arquivo', () => {
    const migracao = ler('supabase/migrations/20260914190000_emails_pelo_sistema.sql');
    for (const chave of ['troca_email', 'link_de_acesso']) {
      const m = MODELOS_DE_FABRICA[chave];
      expect(m, chave).toBeTruthy();
      expect(migracao).toContain(`('${chave}', '${m.nome}',`);
      expect(migracao).toContain(`'${m.assunto}')`);
    }
    // O gancho escolhe modelos que existem na fábrica.
    for (const tipo of ['invite', 'recovery', 'email_change', 'magiclink', 'signup', 'reauthentication']) {
      expect(MODELOS_DE_FABRICA[modeloDoTipo(tipo)!.modelo], tipo).toBeTruthy();
    }
  });

  it('os modelos novos seguem as regras de escrita e têm a linha de suporte', () => {
    for (const arquivo of ['troca-de-email.html', 'link-de-acesso.html']) {
      const html = ler(`supabase/emails/${arquivo}`);
      expect(html, arquivo).not.toContain('—');
      expect(html).toContain('Precisa de ajuda? Fale com a nossa equipe pelo e-mail');
      expect(html).toContain('mailto:suporte@regra3.com.br');
      expect(html).toMatch(/<a href="\{\{ \.ConfirmationURL \}\}"/);
    }
    const troca = ler('supabase/emails/troca-de-email.html');
    expect(troca).toContain('{{ .Email }}');
    expect(troca).toContain('{{ .NewEmail }}');
    expect(ler('supabase/emails/link-de-acesso.html')).toContain('{{ .Token }}');
  });
});

describe('migração e funções', () => {
  const migracao = ler('supabase/migrations/20260914190000_emails_pelo_sistema.sql');
  const listaDoCheck = (nome: string) => {
    const m = migracao.match(new RegExp(`constraint ${nome} check \\(\\w+ in \\(([^)]*)\\)`));
    expect(m, nome).not.toBeNull();
    return [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort();
  };

  it('o CHECK de origem é a lista do módulo', () => {
    // Vale a migração mais nova que redefine o CHECK (a 20260915235000 pôs "grupo").
    const ultima = readdirSync(join(RAIZ, 'supabase', 'migrations'))
      .filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort()
      .map((f) => ler(`supabase/migrations/${f}`))
      .filter((sql) => /constraint email_envios_origem_valida check/.test(sql))
      .pop()!;
    const m = ultima.match(/constraint email_envios_origem_valida check \(\w+ in \(([^)]*)\)/);
    expect(m).not.toBeNull();
    expect([...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort()).toEqual([...ORIGENS_DE_EMAIL].sort());
  });

  it('o CHECK de link_tipo e de situação conhecem os valores do módulo', () => {
    expect(listaDoCheck('email_envios_link_tipo_valido')).toEqual(
      ['codigo', 'confirmacao', 'convite', 'login', 'nenhum', 'recuperacao', 'troca_email']);
    expect(listaDoCheck('email_envios_situacao_valida')).toEqual(['enviado', 'falhou', 'ignorado']);
    // A 20260915100000 troca o CHECK de situação: vale o dela.
    const validacao = ler('supabase/migrations/20260915100000_emails_validacao.sql');
    const m = validacao.match(/constraint email_envios_situacao_valida check \(\w+ in \(([^)]*)\)/);
    expect(m).not.toBeNull();
    expect([...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort())
      .toEqual(['bloqueado', 'devolvido', 'enviado', 'falhou', 'ignorado']);
  });

  it('a migração não tem travessão', () => {
    expect(migracao).not.toContain('—');
  });

  it('só o módulo compartilhado conhece o endereço do provedor', () => {
    const funcoes = readdirSync(join(RAIZ, 'supabase', 'functions'), { withFileTypes: true })
      .filter((d) => d.isDirectory());
    const comProvedor = funcoes.flatMap((d) =>
      readdirSync(join(RAIZ, 'supabase', 'functions', d.name))
        .filter((f) => f.endsWith('.ts'))
        .filter((f) => ler(`supabase/functions/${d.name}/${f}`).includes('api.resend.com'))
        .map((f) => `${d.name}/${f}`));
    expect(comProvedor).toEqual(['_shared/email.ts']);
  });

  it('o gancho é publicado sem verificação de JWT', () => {
    expect(ler('supabase/config.toml')).toMatch(/\[functions\.email-auth-hook\]\s*\nverify_jwt = false/);
  });

  it('o gancho confere segredo e assinatura antes de ler o JSON, e as esperas cabem nos 5 s do Auth', () => {
    const hook = ler('supabase/functions/email-auth-hook/index.ts');
    const pos = (trecho: string) => {
      const i = hook.indexOf(trecho);
      expect(i, trecho).toBeGreaterThan(-1);
      return i;
    };
    expect(pos('Deno.env.get("SEND_EMAIL_HOOK_SECRET")')).toBeLessThan(pos('await lerCorpoLimitado(req)'));
    expect(pos('await lerCorpoLimitado(req)')).toBeLessThan(pos('await assinaturaDoGanchoConfere('));
    expect(pos('await assinaturaDoGanchoConfere(')).toBeLessThan(pos('JSON.parse('));
    const numero = (nome: string) => {
      const m = hook.match(new RegExp(`const ${nome} = ([\\d_]+);`));
      expect(m, nome).not.toBeNull();
      return Number(m![1].replace(/_/g, ''));
    };
    const orcamento = numero('ORCAMENTO_MS');
    // 1 s de folga para a partida a frio e a rede, que o relógio da função não vê.
    expect(orcamento).toBeLessThanOrEqual(4_000);
    // Modelo e checagens correm juntos (Promise.all); depois do mais lento dos
    // dois (o DNS tem 0,1 s de margem no teto) sobram ao provedor pelo menos 2,5 s.
    expect(Math.max(numero('TEMPO_DO_MODELO_MS'), numero('TEMPO_DAS_CHECAGENS_MS') + 100) + 2_500)
      .toBeLessThanOrEqual(orcamento);
    // A espera da auditoria sai do que sobrou, nunca soma por cima.
    expect(hook).toMatch(/Math\.min\(ESPERA_DO_REGISTRO_MS, ORCAMENTO_MS - \(Date\.now\(\) - inicio\)\)/);
  });

  it('o gancho não põe credencial, corpo nem endereço no log', () => {
    const hook = ler('supabase/functions/email-auth-hook/index.ts');
    const logs = hook.split('\n').filter((l) => l.includes('console.'));
    expect(logs.length).toBeGreaterThan(3);
    for (const l of logs) {
      expect(l, l).not.toMatch(/\b(link|corpos|valores|dados|user|payload|corpoCru|d\.para|para)\b/);
    }
    expect(hook).not.toMatch(/ip_address\s*[)\]]/);
  });
});
