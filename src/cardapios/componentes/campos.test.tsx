import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CampoNumero, type CampoNumeroProps } from './campo-numero';
import { CampoTexto } from './campo-texto';
import { CartaoDeEscolha } from './cartao-de-escolha';

/** Campo de número ligado a um estado, como na tela; `recusar` simula um comando que não aceita o valor. */
function NumeroComEstado(props: Partial<CampoNumeroProps> & { inicial: number | null; recusar?: (valor: number) => string | null }) {
  const { inicial, recusar, ...resto } = props;
  const [valor, setValor] = useState(inicial);
  return (
    <CampoNumero
      rotulo="Valor"
      {...resto}
      valor={valor}
      aoMudar={(novo) => {
        props.aoMudar?.(novo);
        const erro = recusar?.(novo) ?? null;
        if (erro === null) setValor(novo);
        return erro;
      }}
    />
  );
}

describe('CampoNumero', () => {
  it('aplica o número em formato brasileiro enquanto é digitado; Enter encerra a edição', async () => {
    const usuario = userEvent.setup();
    const aoMudar = vi.fn(() => null);
    const aoTerminar = vi.fn();
    render(<NumeroComEstado inicial={10} aoMudar={aoMudar} aoTerminar={aoTerminar} />);

    const campo = screen.getByRole('textbox', { name: 'Valor' });
    expect(campo).toHaveValue('10');
    await usuario.clear(campo);
    await usuario.type(campo, '1.000,5');
    expect(aoMudar).toHaveBeenLastCalledWith(1000.5);
    expect(aoMudar).toHaveBeenCalledWith(1);
    expect(campo).toHaveAttribute('aria-invalid', 'false');

    await usuario.keyboard('{Enter}');
    expect(campo).not.toHaveFocus();
    expect(aoTerminar).toHaveBeenCalledTimes(1);
    expect(campo).toHaveValue('1.000,5');
  });

  it('apagar tecla por tecla e sair com o campo vazio volta ao valor de quando o campo foi aberto', async () => {
    const usuario = userEvent.setup();
    const aoMudar = vi.fn((_valor: number) => null);
    render(<NumeroComEstado inicial={100} aoMudar={aoMudar} />);

    const campo = screen.getByRole('textbox', { name: 'Valor' });
    await usuario.click(campo);
    await usuario.keyboard('{End}{Backspace}{Backspace}{Backspace}');
    expect(aoMudar.mock.calls.map(([valor]) => valor)).toEqual([10, 1]);
    await usuario.tab();
    expect(aoMudar).toHaveBeenLastCalledWith(100);
    expect(campo).toHaveValue('100');
  });

  it('sem valor ao abrir, sair com o campo vazio volta ao automático', async () => {
    const usuario = userEvent.setup();
    const aoRestaurar = vi.fn();
    render(<NumeroComEstado inicial={null} manual aoRestaurar={aoRestaurar} />);

    const campo = screen.getByRole('textbox', { name: 'Valor' });
    await usuario.type(campo, '12');
    await usuario.clear(campo);
    await usuario.tab();
    expect(aoRestaurar).toHaveBeenCalledTimes(1);
  });

  it('automático ao abrir: mexer e sair com o campo vazio volta ao automático, não a um número digitado', async () => {
    const usuario = userEvent.setup();
    /** Como a quantidade: 3 automático; digitar torna o valor digitado e "voltar" apaga o digitado. */
    function Automatico() {
      const [digitado, setDigitado] = useState<number | null>(null);
      return (
        <CampoNumero
          rotulo="Quantidade"
          valor={digitado ?? 3}
          manual={digitado !== null}
          aoRestaurar={() => setDigitado(null)}
          aoMudar={(novo) => {
            setDigitado(novo);
            return null;
          }}
        />
      );
    }
    render(<Automatico />);

    const campo = screen.getByRole('textbox', { name: 'Quantidade' });
    await usuario.clear(campo);
    await usuario.type(campo, '5');
    expect(campo).toHaveClass('text-primary-forte');
    await usuario.clear(campo);
    await usuario.tab();
    expect(campo).toHaveValue('3');
    expect(campo).not.toHaveClass('text-primary-forte');

    // Digitar o mesmo número e apagar também volta ao automático.
    await usuario.clear(campo);
    await usuario.type(campo, '3');
    await usuario.clear(campo);
    await usuario.tab();
    expect(campo).not.toHaveClass('text-primary-forte');
  });

  it('marca o texto inválido e volta ao valor de quando o campo foi aberto', async () => {
    const usuario = userEvent.setup();
    render(<NumeroComEstado inicial={10} />);

    const campo = screen.getByRole('textbox', { name: 'Valor' });
    await usuario.clear(campo);
    // "1" e "12" são aceitos no caminho; "12a" não
    await usuario.type(campo, '12a');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Número inválido');

    await usuario.tab();
    expect(campo).toHaveValue('10');
    expect(campo).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mostra a mensagem do valor recusado e aceita só inteiros quando pedido', async () => {
    const usuario = userEvent.setup();
    render(<NumeroComEstado inicial={3} inteiro recusar={(valor) => (valor < 1 ? 'Use pelo menos 1' : null)} />);

    const campo = screen.getByRole('textbox', { name: 'Valor' });
    await usuario.clear(campo);
    await usuario.type(campo, '0');
    expect(screen.getByRole('alert')).toHaveTextContent('Use pelo menos 1');
    await usuario.clear(campo);
    await usuario.type(campo, '2,5');
    expect(screen.getByRole('alert')).toHaveTextContent('Use um número inteiro');
    // o "2" digitado antes da vírgula tinha sido aceito, mas o campo saiu com um número inválido: volta o 3
    await usuario.tab();
    expect(campo).toHaveValue('3');
  });

  it('o motivo do valor recusado aparece embaixo do campo e some ao sair dele', async () => {
    const usuario = userEvent.setup();
    render(<NumeroComEstado inicial={3} recusar={(valor) => (valor < 1 ? 'Use pelo menos 1' : null)} />);

    const campo = screen.getByRole('textbox', { name: 'Valor' });
    await usuario.clear(campo);
    await usuario.type(campo, '0');
    const motivo = screen.getByRole('alert');
    expect(motivo).toHaveTextContent('Use pelo menos 1');
    expect(motivo).not.toHaveClass('sr-only');
    // logo depois da linha do campo
    expect(motivo.previousElementSibling).toContainElement(campo);

    await usuario.tab();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('moeda mostra 2 casas; valor digitado fica destacado e tem o botão de voltar ao cálculo', async () => {
    const usuario = userEvent.setup();
    const aoRestaurar = vi.fn();
    const { rerender } = render(<CampoNumero rotulo="Preço" moeda prefixo="R$" valor={3} aoMudar={() => null} />);
    expect(screen.getByRole('textbox', { name: 'Preço' })).toHaveValue('3,00');
    expect(screen.getByText('R$')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    rerender(<CampoNumero rotulo="Preço" moeda valor={61.17} manual aoRestaurar={aoRestaurar} aoMudar={() => null} />);
    expect(screen.getByRole('textbox', { name: 'Preço' })).toHaveValue('61,17');
    expect(screen.getByRole('textbox', { name: 'Preço' })).toHaveClass('text-primary-forte');
    await usuario.click(screen.getByRole('button', { name: 'Preço: voltar ao cálculo automático' }));
    expect(aoRestaurar).toHaveBeenCalledTimes(1);
  });

  it('sem valor mostra a dica do campo', () => {
    render(<CampoNumero rotulo="Peso" valor={null} vazio="Informe" aoMudar={() => null} />);
    expect(screen.getByRole('textbox', { name: 'Peso' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Peso' })).toHaveAttribute('placeholder', 'Informe');
  });
});

describe('CampoTexto', () => {
  function TextoComEstado() {
    const [valor, setValor] = useState('Almoço');
    return (
      <CampoTexto
        rotulo="Nome"
        valor={valor}
        aoMudar={(novo) => {
          if (novo.trim() === '') return 'Dê um nome';
          setValor(novo);
          return null;
        }}
      />
    );
  }

  it('apagar letra por letra e sair com o texto recusado volta ao texto de quando o campo foi aberto', async () => {
    const usuario = userEvent.setup();
    render(<TextoComEstado />);

    const campo = screen.getByRole('textbox', { name: 'Nome' });
    await usuario.click(campo);
    // "Almoç" … "A" são aceitos no caminho; o vazio não
    await usuario.keyboard(`{End}${'{Backspace}'.repeat(6)}`);
    expect(screen.getByRole('alert')).toHaveTextContent('Dê um nome');
    await usuario.tab();
    expect(campo).toHaveValue('Almoço');
  });

  it('automático ao abrir: texto recusado ao sair volta ao automático', async () => {
    const usuario = userEvent.setup();
    function Unidade() {
      const [digitada, setDigitada] = useState<string | null>(null);
      return (
        <CampoTexto
          rotulo="Unidade"
          valor={digitada ?? 'kg'}
          manual={digitada !== null}
          aoRestaurar={() => setDigitada(null)}
          aoMudar={(novo) => {
            if (novo.trim() === '') return 'Informe a unidade';
            setDigitada(novo);
            return null;
          }}
        />
      );
    }
    render(<Unidade />);

    const campo = screen.getByRole('textbox', { name: 'Unidade' });
    await usuario.type(campo, 's');
    expect(campo).toHaveClass('text-primary-forte');
    await usuario.clear(campo);
    await usuario.tab();
    expect(campo).toHaveValue('kg');
    expect(campo).not.toHaveClass('text-primary-forte');
  });

  it('aplica o texto; recusado, volta ao de quando o campo foi aberto', async () => {
    const usuario = userEvent.setup();
    render(<TextoComEstado />);

    const campo = screen.getByRole('textbox', { name: 'Nome' });
    await usuario.clear(campo);
    expect(screen.getByRole('alert')).toHaveTextContent('Dê um nome');
    await usuario.tab();
    expect(campo).toHaveValue('Almoço');

    await usuario.type(campo, ' da empresa');
    await usuario.tab();
    expect(campo).toHaveValue('Almoço da empresa');
  });

  it('texto digitado em campo automático fica destacado e pode voltar ao automático', async () => {
    const usuario = userEvent.setup();
    const aoRestaurar = vi.fn();
    const { rerender } = render(<CampoTexto rotulo="Unidade" valor="kg" aoMudar={() => null} aoRestaurar={aoRestaurar} />);
    expect(screen.getByRole('textbox', { name: 'Unidade' })).not.toHaveClass('text-primary-forte');
    expect(screen.queryByRole('button', { name: 'Unidade: voltar ao automático' })).not.toBeInTheDocument();

    rerender(<CampoTexto rotulo="Unidade" valor="bandeja" aoMudar={() => null} manual aoRestaurar={aoRestaurar} />);
    expect(screen.getByRole('textbox', { name: 'Unidade' })).toHaveClass('text-primary-forte');
    await usuario.click(screen.getByRole('button', { name: 'Unidade: voltar ao automático' }));
    expect(aoRestaurar).toHaveBeenCalledTimes(1);
  });

  it('o motivo do texto recusado aparece embaixo do campo e some ao sair dele', async () => {
    const usuario = userEvent.setup();
    render(<TextoComEstado />);

    const campo = screen.getByRole('textbox', { name: 'Nome' });
    await usuario.clear(campo);
    const motivo = screen.getByRole('alert');
    expect(motivo).toHaveTextContent('Dê um nome');
    expect(motivo).not.toHaveClass('sr-only');
    // logo depois do campo
    expect(motivo.previousElementSibling).toBe(campo);

    await usuario.tab();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('CartaoDeEscolha', () => {
  it('é um botão com o estado de escolhido e a marca visível', async () => {
    const usuario = userEvent.setup();
    const aoEscolher = vi.fn();
    const { rerender } = render(
      <CartaoDeEscolha titulo="Tipo 2" selecionado={false} aoEscolher={aoEscolher}>
        <span>2 entradas</span>
      </CartaoDeEscolha>,
    );
    const botao = screen.getByRole('button', { name: 'Tipo 2' });
    expect(botao).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Selecionado')).not.toBeInTheDocument();
    await usuario.click(botao);
    expect(aoEscolher).toHaveBeenCalledTimes(1);

    rerender(
      <CartaoDeEscolha titulo="Tipo 2" selecionado marca="Incluída" aoEscolher={aoEscolher}>
        <span>2 entradas</span>
      </CartaoDeEscolha>,
    );
    expect(screen.getByRole('button', { name: 'Tipo 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Incluída')).toBeInTheDocument();
  });
});
