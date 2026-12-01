import { describe, expect, it } from 'vitest';
import { emailInvalido, filtrarPorTexto, formatarDecimal, formatarTelefone, juntarLista, plural, primeiraMaiuscula, formatarHorario, horarioInvalido } from './formato';

describe('e-mail', () => {
  const MOTIVO = 'Digite um e-mail válido, como nome@email.com';

  it('aceita o e-mail com nome, "@" e domínio, e o campo vazio', () => {
    expect(emailInvalido('nome@email.com')).toBeNull();
    expect(emailInvalido('ana.souza+festa@buffet.com.br')).toBeNull();
    expect(emailInvalido('  nome@email.com  ')).toBeNull();
    expect(emailInvalido('')).toBeNull();
    expect(emailInvalido('   ')).toBeNull();
  });

  it('recusa, com o motivo, o texto sem "@", sem nome, sem domínio, com espaço ou com dois "@"', () => {
    for (const texto of ['nomeemail.com', 'nome@', '@email.com', 'nome email.com', 'nome @email.com', 'nome@email', 'nome@email.', 'nome@@email.com', 'a@b@c.com']) {
      expect(emailInvalido(texto), texto).toBe(MOTIVO);
    }
  });
});

describe('telefone', () => {
  it('formata o celular (11 números) e o fixo (10 números), com o DDD', () => {
    expect(formatarTelefone('11999999999')).toBe('(11) 99999-9999');
    expect(formatarTelefone('1933334444')).toBe('(19) 3333-4444');
  });

  it('tira letras e outros caracteres, e corta o que passa de 11 números', () => {
    expect(formatarTelefone('11abc987654321999')).toBe('(11) 98765-4321');
    expect(formatarTelefone('(11) 98765-4321')).toBe('(11) 98765-4321');
    expect(formatarTelefone('+55 11 98765-4321')).toBe('(55) 11987-6543');
    expect(formatarTelefone('abc')).toBe('');
    expect(formatarTelefone('')).toBe('');
  });

  it('formata enquanto a pessoa digita, número a número', () => {
    expect(formatarTelefone('1')).toBe('(1');
    expect(formatarTelefone('11')).toBe('(11');
    expect(formatarTelefone('119')).toBe('(11) 9');
    expect(formatarTelefone('119876')).toBe('(11) 9876');
    expect(formatarTelefone('1198765')).toBe('(11) 9876-5');
    expect(formatarTelefone('1198765432')).toBe('(11) 9876-5432');
    expect(formatarTelefone('11987654321')).toBe('(11) 98765-4321');
  });

  it('formatar de novo o que já está formatado não muda nada', () => {
    for (const texto of ['(11', '(11) 9876', '(11) 9876-5432', '(11) 98765-4321']) {
      expect(formatarTelefone(texto)).toBe(texto);
    }
  });
});

describe('formatos da tela', () => {
  it('escreve números com as casas pedidas', () => {
    expect(formatarDecimal(61.17)).toBe('61,17');
    expect(formatarDecimal(1000)).toBe('1.000,00');
    expect(formatarDecimal(3, 0)).toBe('3');
  });

  it('junta listas e flexiona palavras', () => {
    expect(juntarLista([])).toBe('');
    expect(juntarLista(['leite'])).toBe('leite');
    expect(juntarLista(['leite', 'chá', 'parmesão'])).toBe('leite, chá e parmesão');
    expect(plural(1, 'convidado', 'convidados')).toBe('1 convidado');
    expect(plural(1200, 'convidado', 'convidados')).toBe('1.200 convidados');
  });

  it('põe só a primeira letra em maiúscula', () => {
    expect(primeiraMaiuscula('molho da massa')).toBe('Molho da massa');
    expect(primeiraMaiuscula('+ toppings (molho de salada)')).toBe('+ toppings (molho de salada)');
  });

  it('busca sem diferenciar acentos e maiúsculas, com todas as palavras', () => {
    const nomes = ['Mousseline de mandioquinha', 'Purê de banana da terra', 'Farofa de banana da terra'];
    expect(filtrarPorTexto(nomes, 'PURE', (nome) => nome)).toEqual(['Purê de banana da terra']);
    expect(filtrarPorTexto(nomes, 'banana farofa', (nome) => nome)).toEqual(['Farofa de banana da terra']);
    expect(filtrarPorTexto(nomes, '  ', (nome) => nome)).toEqual(nomes);
  });
});

describe('horário digitado', () => {
  it('formatarHorario põe os dois pontos sozinho, tira as letras e corta em 4 números', () => {
    expect(formatarHorario('')).toBe('');
    expect(formatarHorario('1')).toBe('1');
    expect(formatarHorario('12')).toBe('12');
    expect(formatarHorario('123')).toBe('12:3');
    expect(formatarHorario('1234')).toBe('12:34');
    expect(formatarHorario('12 34')).toBe('12:34');
    expect(formatarHorario('12h34min')).toBe('12:34');
    expect(formatarHorario('123456')).toBe('12:34');
    expect(formatarHorario('12:34')).toBe('12:34');
    expect(formatarHorario('abc')).toBe('');
    // Apagando o último número de "12:3", sobra só a hora
    expect(formatarHorario('12:')).toBe('12');
  });

  it('horarioInvalido aceita de 00:00 a 23:59 e o vazio; recusa o incompleto e o que não existe', () => {
    for (const bom of ['', '00:00', '09:05', '19:30', '23:59']) expect(horarioInvalido(bom)).toBeNull();
    for (const ruim of ['1', '12', '12:3', '24:00', '25:10', '12:60', '19h30']) expect(horarioInvalido(ruim)).toBe('Digite um horário válido, como 19:30');
    for (const ruim of ['12:6', '25:00', '1930', '7:30', '19:30:00', '19h às 23h']) expect(horarioInvalido(ruim), ruim).toBe('Digite um horário válido, como 19:30');
  });
});
