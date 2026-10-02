// O telefone como chave única do cliente (pedido do dono em 28/09/2026: "o
// telefone tem que ser chave única").
//
// O que este teste guarda:
//   1. chaveDoTelefone dá, caso a caso, o mesmo resultado de
//      public.telefone_chave no banco (a lista de casos é o contrato das duas);
//   2. o campo não dobra mais o DDI: quem digita ou cola o número já com o 55
//      sai com +55 uma vez só (a Aline estava gravada como +555511...);
//   3. o valor que já está gravado dobrado aparece certo no campo.
import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import TelefoneInput from '@/components/TelefoneInput';
import {
  chaveDoTelefone, formatarTelefone, linkWhatsapp, montarTelefone, partesDoTelefone,
  telefoneE164, telefoneValido,
} from '@/lib/telefone';

describe('chaveDoTelefone: o mesmo resultado de public.telefone_chave', () => {
  const casos: Array<[string | null, string | null]> = [
    ['(11) 98765-0001', '5511987650001'],
    ['11987650001', '5511987650001'],
    ['+5511987650001', '5511987650001'],
    ['+55 (11) 98765-0001', '5511987650001'],
    ['+555511987650001', '5511987650001'],
    ['+55555511987650001', '5511987650001'],
    ['5511987650001', '5511987650001'],
    // DDD 55 (Rio Grande do Sul): começa igual ao DDI e nunca é cortado.
    ['(55) 99876-5432', '5555998765432'],
    ['+5555998765432', '5555998765432'],
    ['(31) 3295-1717', '553132951717'],
    ['+14155550123', '14155550123'],
    ['', null],
    [null, null],
    ['   ', null],
    ['abc', null],
  ];

  it.each(casos)('%j vira %j', (entrada, chave) => {
    expect(chaveDoTelefone(entrada)).toBe(chave);
  });

  it('undefined também não tem chave', () => {
    expect(chaveDoTelefone(undefined)).toBeNull();
  });

  it('o antigo e o novo do mesmo número dão a mesma chave', () => {
    expect(chaveDoTelefone('(11) 98255-7719')).toBe(chaveDoTelefone('+5511982557719'));
  });
});

describe('montarTelefone: o DDI não dobra', () => {
  it('número digitado já com o 55, com Brasil escolhido', () => {
    expect(montarTelefone('BR', '5511984491012')).toBe('+5511984491012');
  });

  it('número colado com "+55" e máscara', () => {
    expect(montarTelefone('BR', '+55 11 98449-1012')).toBe('+5511984491012');
  });

  it('o 55 repetido mais de uma vez também sai', () => {
    expect(montarTelefone('BR', '+555511984491012')).toBe('+5511984491012');
    expect(montarTelefone('BR', '555511984491012')).toBe('+5511984491012');
  });

  it('o DDD 55 fica', () => {
    expect(montarTelefone('BR', '55998765432')).toBe('+5555998765432');
    expect(montarTelefone('BR', '(55) 3222-1234')).toBe('+555532221234');
  });

  it('número comum continua igual', () => {
    expect(montarTelefone('BR', '(11) 98449-1012')).toBe('+5511984491012');
    expect(montarTelefone('BR', '')).toBe('');
  });

  it('colado com o "+" de outro país, o país do número vale', () => {
    expect(montarTelefone('BR', '+1 415 555 0123')).toBe('+14155550123');
  });

  it('outro país com o DDI digitado junto', () => {
    expect(montarTelefone('PT', '351912345678')).toBe('+351912345678');
  });
});

describe('partesDoTelefone: o que está gravado aparece certo', () => {
  it('o valor gravado com o DDI dobrado mostra o número nacional', () => {
    expect(partesDoTelefone('+555511984491012')).toEqual({ pais: 'BR', nacional: '11984491012' });
    expect(formatarTelefone('+555511984491012')).toBe('(11) 98449-1012');
    expect(telefoneValido('+555511984491012')).toBe(true);
    expect(linkWhatsapp('+555511984491012')).toBe('https://wa.me/5511984491012');
  });

  it('o cadastro antigo com o 55 na frente, sem "+"', () => {
    expect(partesDoTelefone('5511987650001')).toEqual({ pais: 'BR', nacional: '11987650001' });
  });

  it('DDD 55 gravado não perde o DDD', () => {
    expect(partesDoTelefone('+5555998765432')).toEqual({ pais: 'BR', nacional: '55998765432' });
    expect(partesDoTelefone('(55) 99876-5432')).toEqual({ pais: 'BR', nacional: '55998765432' });
  });

  it('número pela metade, enquanto se digita, não carrega o DDI para dentro', () => {
    expect(partesDoTelefone('+551')).toEqual({ pais: 'BR', nacional: '1' });
    expect(partesDoTelefone('+555')).toEqual({ pais: 'BR', nacional: '5' });
  });

  it('o país preferido decide o DDI de mais de um país', () => {
    expect(partesDoTelefone('+1415', 'CA')).toEqual({ pais: 'CA', nacional: '415' });
    expect(partesDoTelefone('+1415').pais).toBe('US');
  });

  it('telefoneE164 reescreve o antigo e conserta o dobrado', () => {
    expect(telefoneE164('(11) 98255-7719')).toBe('+5511982557719');
    expect(telefoneE164('+555511984491012')).toBe('+5511984491012');
    expect(telefoneE164('+14155550123')).toBe('+14155550123');
    expect(telefoneE164('')).toBe('');
    expect(telefoneE164(null)).toBe('');
  });
});

/** O campo de verdade, com o valor subindo para o estado como na tela. */
function Campo({ inicial = '' }: { inicial?: string }) {
  const [valor, setValor] = useState(inicial);
  return (
    <>
      <TelefoneInput value={valor} onChange={setValor} rotulo="WhatsApp" />
      <output data-testid="gravado">{valor}</output>
    </>
  );
}

/** Digita tecla por tecla, como a pessoa: cada tecla parte do que a tela mostra. */
function digitar(campo: HTMLInputElement, texto: string) {
  for (const tecla of texto) {
    fireEvent.change(campo, { target: { value: campo.value + tecla } });
  }
}

describe('TelefoneInput', () => {
  it('digitado tecla por tecla sai com +55 uma vez só', () => {
    render(<Campo />);
    const campo = screen.getByLabelText('WhatsApp') as HTMLInputElement;
    digitar(campo, '11984491012');
    expect(screen.getByTestId('gravado').textContent).toBe('+5511984491012');
    expect(campo.value).toBe('(11) 98449-1012');
  });

  it('digitado já com o 55 na frente, também', () => {
    render(<Campo />);
    const campo = screen.getByLabelText('WhatsApp') as HTMLInputElement;
    digitar(campo, '5511984491012');
    expect(screen.getByTestId('gravado').textContent).toBe('+5511984491012');
    expect(campo.value).toBe('(11) 98449-1012');
  });

  it('DDD 55 digitado tecla por tecla fica com o DDD', () => {
    render(<Campo />);
    const campo = screen.getByLabelText('WhatsApp') as HTMLInputElement;
    digitar(campo, '55998765432');
    expect(screen.getByTestId('gravado').textContent).toBe('+5555998765432');
    expect(campo.value).toBe('(55) 99876-5432');
  });

  it('colado com "+55" e máscara', () => {
    render(<Campo />);
    const campo = screen.getByLabelText('WhatsApp') as HTMLInputElement;
    fireEvent.change(campo, { target: { value: '+55 11 98449-1012' } });
    expect(screen.getByTestId('gravado').textContent).toBe('+5511984491012');
  });

  it('abre o cadastro da Aline, gravado com o DDI dobrado, com o número certo', () => {
    render(<Campo inicial="+555511984491012" />);
    expect((screen.getByLabelText('WhatsApp') as HTMLInputElement).value).toBe('(11) 98449-1012');
    expect(screen.getByRole('combobox', { name: /Brasil/ })).toBeInTheDocument();
  });
});
