import { describe, expect, it } from 'vitest';
import {
  configuracaoPublica,
  errosDoContatoPublico,
  errosDoModoDaVitrine,
  itensDoRodape,
  lerContatoPublico,
  lerLinksDoRodape,
  MAXIMO_DE_LINKS_DO_RODAPE,
  MAXIMO_DO_NOME_DO_LINK,
  MENSAGEM_ENDERECO_DO_LINK,
  MENSAGEM_NOME_DO_LINK,
  MENSAGENS_DO_CONTATO,
  modoDaVitrineDe,
} from '@/encomendas/dominio/vitrine-publica';

describe('rodapé da loja: os contatos públicos', () => {
  it('limpa o que a dona digitou: o @ e o link do Instagram viram o perfil, o telefone ganha a máscara; Facebook, TikTok e Site somem (06/11/2026)', () => {
    const { contato, erros } = lerContatoPublico({
      telefone: '11987654321',
      email: '  Contato@MeuBuffet.com.br ',
      endereco: 'Rua das Flores,   123\nSão Paulo',
      instagram: '@regra3',
      facebook: 'https://www.facebook.com/regra3buffet/',
      tiktok: 'https://www.tiktok.com/@regra3?lang=pt',
      site: 'meubuffet.com.br/',
    } as never);
    expect(erros).toEqual({});
    expect(contato).toEqual({
      telefone: '(11) 98765-4321',
      email: 'contato@meubuffet.com.br',
      endereco: 'Rua das Flores, 123\nSão Paulo',
      instagram: 'regra3',
    });
  });

  it('os links próprios (até 3): o nome e o endereço, com o https:// quando falta; linha vazia sai; os erros por linha', () => {
    const lido = lerLinksDoRodape([
      { nome: '  Cardápio de Natal ', endereco: 'meubuffet.com.br/natal' },
      { nome: '', endereco: '' },
      { nome: 'Blog', endereco: 'http://blog.meubuffet.com.br' },
    ]);
    expect(lido.links).toEqual([
      { nome: 'Cardápio de Natal', endereco: 'https://meubuffet.com.br/natal' },
      { nome: 'Blog', endereco: 'http://blog.meubuffet.com.br' },
    ]);
    expect(lido.erros.every((e) => !e.nome && !e.endereco)).toBe(true);
    expect(lido.invalido).toBe(false);
    const ruins = lerLinksDoRodape([
      { nome: '', endereco: 'meubuffet.com.br' },
      { nome: 'Site', endereco: 'javascript:alert(1)' },
      { nome: 'Outro', endereco: 'buffet' },
    ]);
    expect(ruins.links).toEqual([]);
    expect(ruins.erros).toEqual([{ nome: MENSAGEM_NOME_DO_LINK }, { endereco: MENSAGEM_ENDERECO_DO_LINK }, { endereco: MENSAGEM_ENDERECO_DO_LINK }]);
    // mais de 3, nome comprido ou formato estranho: o servidor recusa
    const link = { nome: 'A', endereco: 'a.com.br' };
    expect(lerLinksDoRodape([link, link, link, link]).invalido).toBe(true);
    expect(lerLinksDoRodape([{ nome: 'x'.repeat(MAXIMO_DO_NOME_DO_LINK + 1), endereco: 'a.com.br' }]).invalido).toBe(true);
    expect(lerLinksDoRodape('a.com.br').invalido).toBe(true);
    expect(MAXIMO_DE_LINKS_DO_RODAPE).toBe(3);
  });

  it.each([
    ['regra3', 'regra3'],
    ['@regra3', 'regra3'],
    ['instagram.com/regra3', 'regra3'],
    ['https://www.instagram.com/regra3/?hl=pt', 'regra3'],
    ['@meu.buffet_sp', 'meu.buffet_sp'],
  ])('Instagram "%s" vira o perfil "%s"', (digitado, perfil) => {
    expect(lerContatoPublico({ instagram: digitado }).contato.instagram).toBe(perfil);
  });

  it('recusa formatos errados com a mensagem de cada campo; vazio não é erro', () => {
    const { contato, erros } = lerContatoPublico({
      telefone: '1234',
      email: 'sem-arroba.com',
      instagram: 'https://www.facebook.com/regra3',
      endereco: '',
    });
    expect(contato).toEqual({});
    expect(erros).toEqual({
      telefone: MENSAGENS_DO_CONTATO.telefone,
      email: MENSAGENS_DO_CONTATO.email,
      instagram: MENSAGENS_DO_CONTATO.instagram,
    });
    expect(lerContatoPublico({ endereco: 'x'.repeat(301) }).erros.endereco).toBe(MENSAGENS_DO_CONTATO.endereco);
  });

  it('o servidor recusa campos desconhecidos e valores inválidos; Facebook, TikTok e Site guardados antes não travam a gravação', () => {
    expect(errosDoContatoPublico(undefined)).toEqual([]);
    expect(errosDoContatoPublico({ instagram: '@regra3' })).toEqual([]);
    expect(errosDoContatoPublico({ instagram: '@regra3', facebook: 'regra3', tiktok: 'regra3', site: 'https://regra3.com.br' })).toEqual([]);
    expect(errosDoContatoPublico({ links: [{ nome: 'Blog', endereco: 'blog.com.br' }] })).toEqual([]);
    expect(errosDoContatoPublico({ links: [{ nome: 'Blog', endereco: 'ftp://blog.com.br' }] })).toEqual([MENSAGEM_ENDERECO_DO_LINK]);
    const link = { nome: 'A', endereco: 'a.com.br' };
    expect(errosDoContatoPublico({ links: [link, link, link, link] })).toEqual(['Contatos da loja inválidos.']);
    expect(errosDoContatoPublico({ chavePix: 'x' })).toEqual(['Contatos da loja inválidos.']);
    expect(errosDoContatoPublico('texto')).toEqual(['Contatos da loja inválidos.']);
    expect(errosDoContatoPublico({ email: 'ruim' })).toEqual([MENSAGENS_DO_CONTATO.email]);
  });

  it('os itens do rodapé: só os preenchidos, na ordem, com os links montados (o Instagram e os links próprios em outra aba)', () => {
    const itens = itensDoRodape(
      { instagram: 'regra3', telefone: '(11) 3333-4444', email: 'oi@buffet.com', links: [{ nome: 'Cardápio', endereco: 'https://meubuffet.com.br/cardapio' }] },
      '11987654321',
    );
    expect(itens.map((i) => i.tipo)).toEqual(['whatsapp', 'telefone', 'email', 'instagram', 'link']);
    expect(itens.find((i) => i.tipo === 'instagram')).toMatchObject({ texto: '@regra3', href: 'https://instagram.com/regra3', externo: true });
    expect(itens.find((i) => i.tipo === 'telefone')).toMatchObject({ href: 'tel:+551133334444' });
    expect(itens.find((i) => i.tipo === 'telefone')!.externo).toBeUndefined();
    expect(itens.find((i) => i.tipo === 'email')).toMatchObject({ href: 'mailto:oi@buffet.com' });
    expect(itens.find((i) => i.tipo === 'link')).toMatchObject({ rotulo: 'Cardápio', texto: 'Cardápio', href: 'https://meubuffet.com.br/cardapio', externo: true });
    expect(itens.find((i) => i.tipo === 'whatsapp')).toMatchObject({ texto: '(11) 98765-4321', externo: true });
    // Facebook, TikTok e Site guardados antes não aparecem
    expect(itensDoRodape({ tiktok: 'regra3', facebook: 'regra3', site: 'https://regra3.com.br' } as never)).toEqual([]);
    expect(itensDoRodape(undefined, '')).toEqual([]);
    // sem endereço no contato público, vale o de retirada (em uma linha, com o mesmo link do mapa); com ele, o do contato
    expect(itensDoRodape({}, '', 'Rua A, 1\n  Centro\n')).toMatchObject([{ tipo: 'endereco', texto: 'Rua A, 1, Centro', href: 'https://www.google.com/maps/search/?api=1&query=Rua%20A%2C%201%2C%20Centro', externo: true }]);
    expect(itensDoRodape({ endereco: 'Rua B, 2' }, '', 'Rua A, 1')).toMatchObject([{ tipo: 'endereco', texto: 'Rua B, 2' }]);
    expect(itensDoRodape({}, '', '  ')).toEqual([]);
    // um valor guardado estragado não vira link
    expect(itensDoRodape({ links: [{ nome: 'X', endereco: 'javascript:alert(1)' }] })).toEqual([]);
  });
});

describe('modo da loja: lista ou cartões', () => {
  it('sem nada guardado (ou com algo estranho), a lista de sempre nos dois', () => {
    expect(modoDaVitrineDe(undefined)).toEqual({ computador: 'lista', celular: 'lista' });
    expect(modoDaVitrineDe({ computador: 'cartoes', celular: 'mosaico' })).toEqual({ computador: 'cartoes', celular: 'lista' });
  });

  it('o servidor só grava lista ou cartões para as duas telas', () => {
    expect(errosDoModoDaVitrine(undefined)).toEqual([]);
    expect(errosDoModoDaVitrine({ computador: 'cartoes', celular: 'lista' })).toEqual([]);
    expect(errosDoModoDaVitrine({ computador: 'cartoes' })).toHaveLength(1);
    expect(errosDoModoDaVitrine({ computador: 'cartoes', celular: 'lista', outro: 1 })).toHaveLength(1);
    expect(errosDoModoDaVitrine('cartoes')).toHaveLength(1);
  });
});

describe('a configuração pública', () => {
  it('só sai o que é público: os campos conhecidos, os contatos válidos e o modo; nada interno', () => {
    const guardada = {
      chavePix: 'pix@buffet.com',
      whatsapp: '(11) 98765-4321',
      nomeDoBuffet: 'Regra 3',
      enderecoRetirada: 'Rua A, 1',
      retirada: { logradouro: 'Rua A' },
      horarioDeRetirada: { dias: [] },
      contatoPublico: { instagram: 'regra3', site: 'https://regra3.com.br', segredo: 'x', links: [{ nome: 'Blog', endereco: 'javascript:alert(1)' }] },
      modoDaVitrine: { computador: 'cartoes', celular: 'lista' },
      tokenDoMapa: 'segredo',
      contatoDoResponsavel: { telefones: ['(11) 90000-0000'] },
    };
    const publica = configuracaoPublica(guardada);
    expect(Object.keys(publica).sort()).toEqual(
      ['chavePix', 'contatoPublico', 'enderecoRetirada', 'horarioDeRetirada', 'modoDaVitrine', 'nomeDoBuffet', 'retirada', 'whatsapp'].sort(),
    );
    expect(publica.contatoPublico).toEqual({ instagram: 'regra3' });
    expect(JSON.stringify(publica)).not.toMatch(/segredo|90000/);
  });
});
