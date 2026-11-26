import { describe, expect, it } from 'vitest';
import { comNomeDaLojaEmMinusculas, ehORegra3NaTela, NOMES_DO_SISTEMA, nomeDaLojaDoNome, nomeDaLojaNoCaminho, nomeDoBuffetParaMostrar, prefixoDaLoja, semPrefixoDaLoja } from '@/encomendas/dominio/endereco-da-loja';

describe('o nome da loja no caminho', () => {
  it('o primeiro pedaço do caminho é o nome da loja, em minúsculas', () => {
    expect(nomeDaLojaNoCaminho('/fulano/finalizar')).toBe('fulano');
    expect(nomeDaLojaNoCaminho('/Fulano')).toBe('fulano');
    expect(nomeDaLojaNoCaminho('/fulano')).toBe('fulano');
  });

  it('páginas do sistema, a raiz e nomes fora da regra não são loja', () => {
    expect(nomeDaLojaNoCaminho('/adm/pedidos')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/entrar')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/api/versao')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/a')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/logo-regra3-claro.png')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/-fulano')).toBeUndefined();
    for (const nome of NOMES_DO_SISTEMA) expect(nomeDaLojaNoCaminho(`/${nome}`)).toBeUndefined();
  });

  it('o prefixo e o caminho sem o prefixo', () => {
    expect(prefixoDaLoja('/fulano/adm')).toBe('/fulano');
    expect(prefixoDaLoja('/adm')).toBe('');
    expect(prefixoDaLoja('/')).toBe('');
    expect(semPrefixoDaLoja('/fulano/adm')).toBe('/adm');
    expect(semPrefixoDaLoja('/fulano')).toBe('/');
    expect(semPrefixoDaLoja('/fulano/')).toBe('/');
    expect(semPrefixoDaLoja('/adm')).toBe('/adm');
  });
});

describe('o nome da loja escrito com maiúsculas', () => {
  it('/Fulano vira /fulano (o resto do caminho fica como está); o caminho já certo e o do Regra 3 não mudam', () => {
    expect(comNomeDaLojaEmMinusculas('/Fulano')).toBe('/fulano');
    expect(comNomeDaLojaEmMinusculas('/FULANO/Meus-Pedidos')).toBe('/fulano/Meus-Pedidos');
    expect(comNomeDaLojaEmMinusculas('/fulano/finalizar')).toBe('/fulano/finalizar');
    expect(comNomeDaLojaEmMinusculas('/Adm')).toBe('/Adm');
    expect(comNomeDaLojaEmMinusculas('/')).toBe('/');
  });
});

describe('páginas da loja que não são nome de buffet', () => {
  it('/sacola e /perfil não são loja e ficam reservados no sistema', () => {
    expect(nomeDaLojaNoCaminho('/sacola')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/perfil')).toBeUndefined();
    expect(NOMES_DO_SISTEMA).toEqual(expect.arrayContaining(['sacola', 'perfil']));
  });
});

describe('o nome do buffet que a loja mostra', () => {
  it('o nome cadastrado vence', () => {
    expect(nomeDoBuffetParaMostrar('  Buffet da Dona ', '/fulano')).toBe('Buffet da Dona');
  });

  it('sem nome cadastrado, o nome do endereço com espaços no lugar dos hífens e iniciais maiúsculas', () => {
    expect(nomeDoBuffetParaMostrar('', '/meu-buffet-legal/sacola')).toBe('Meu Buffet Legal');
    expect(nomeDoBuffetParaMostrar(undefined, '/fulano')).toBe('Fulano');
  });

  it('sem nome cadastrado e fora de uma loja com barra: Regra 3', () => {
    expect(nomeDoBuffetParaMostrar(undefined, '/')).toBe('Regra 3');
    expect(nomeDoBuffetParaMostrar('', '/finalizar')).toBe('Regra 3');
    expect(nomeDoBuffetParaMostrar('', '/sacola')).toBe('Regra 3');
  });

  it('sem nome cadastrado em /regra3: Regra 3 (04/11/2026: o Regra 3 abre com barra)', () => {
    expect(nomeDoBuffetParaMostrar(undefined, '/regra3')).toBe('Regra 3');
    expect(nomeDoBuffetParaMostrar(' ', '/regra3/sacola')).toBe('Regra 3');
  });
});

describe('nomeDaLojaDoNome (04/11/2026: o endereço sai do nome do buffet)', () => {
  it('sem acentos, minúsculas, hífen no lugar de espaços e símbolos, no máximo 40 letras', () => {
    expect(nomeDaLojaDoNome('Buffet da Maria & Cia')).toBe('buffet-da-maria-cia');
    expect(nomeDaLojaDoNome('  Confeitaria São João!  ')).toBe('confeitaria-sao-joao');
    expect(nomeDaLojaDoNome('')).toBe('');
    expect(nomeDaLojaDoNome('a'.repeat(39) + ' b c')).toBe('a'.repeat(39));
  });
});

describe('páginas legais da raiz', () => {
  it('/privacidade e /termos não são loja e ficam reservados no sistema', () => {
    expect(nomeDaLojaNoCaminho('/privacidade')).toBeUndefined();
    expect(nomeDaLojaNoCaminho('/termos')).toBeUndefined();
    expect(NOMES_DO_SISTEMA).toEqual(expect.arrayContaining(['privacidade', 'termos']));
  });
});

describe('o Regra 3 na tela (sem logo próprio, 05/11/2026)', () => {
  it('é o Regra 3 em /regra3 e no endereço principal fora da raiz; nunca em outra loja nem dentro de outro buffet', () => {
    expect(ehORegra3NaTela({ caminho: '/regra3/adm', raiz: false, dentroDoBuffet: false })).toBe(true);
    expect(ehORegra3NaTela({ caminho: '/', raiz: false, dentroDoBuffet: false })).toBe(true);
    expect(ehORegra3NaTela({ caminho: '/adm/pedidos', raiz: true, dentroDoBuffet: false })).toBe(false);
    expect(ehORegra3NaTela({ caminho: '/fulano/adm', raiz: false, dentroDoBuffet: false })).toBe(false);
    expect(ehORegra3NaTela({ caminho: '/regra3/adm', raiz: false, dentroDoBuffet: true })).toBe(false);
  });

  it('o nome para mostrar: "Regra 3" só no Regra 3; fora dele, sem nome e sem loja no caminho, nada', () => {
    expect(nomeDoBuffetParaMostrar(undefined, '/adm/pedidos', false)).toBe('');
    expect(nomeDoBuffetParaMostrar(undefined, '/buffet-da-bia/', false)).toBe('Buffet Da Bia');
    expect(nomeDoBuffetParaMostrar(undefined, '/regra3/', true)).toBe('Regra 3');
  });
});
