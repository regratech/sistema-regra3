// CEP na frente de todo endereço (pedido do dono em 23/09/2026).
//
// Duas peças guardadas aqui:
//   LocalInput  o "Local do evento" (negócio e operação) ganhou um CEP ANTES
//               do texto. Ele COMPLETA a linha, sem apagar o nome do espaço,
//               e não duplica quando o mesmo CEP é digitado de novo.
//   CampoCep    o campo de CEP dos cadastros. Depois de uma falha de rede, o
//               MESMO CEP tem de poder ser tentado outra vez.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LocalInput from '@/components/LocalInput';
import { CampoCep } from '@/components/crm/Campos';

const cep = vi.hoisted(() => ({ buscar: vi.fn() }));
vi.mock('@/lib/cep', () => ({ buscarCep: cep.buscar }));

const ENDERECO = { logradouro: 'Rua Conceição', bairro: 'Centro', cidade: 'Campinas', uf: 'SP' };

beforeEach(() => {
  vi.clearAllMocks();
  cep.buscar.mockResolvedValue(ENDERECO);
});

const digitarCep = (valor: string) =>
  fireEvent.change(screen.getByLabelText('CEP do local do evento'), { target: { value: valor } });

describe('LocalInput: o CEP vem na frente do local', () => {
  it('campo vazio: o CEP monta o endereço inteiro', async () => {
    const onChange = vi.fn();
    render(<LocalInput value="" onChange={onChange} />);
    digitarCep('13015-100');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0]).toBe('Rua Conceição, Centro, Campinas/SP, 13015-100');
  });

  it('com o nome do espaço escrito, o endereço entra DEPOIS dele', async () => {
    const onChange = vi.fn();
    render(<LocalInput value="Chácara do tio" onChange={onChange} />);
    digitarCep('13015100');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0])
      .toBe('Chácara do tio, Rua Conceição, Centro, Campinas/SP, 13015-100');
  });

  const digitarNumero = (valor: string) =>
    fireEvent.change(screen.getByLabelText('Número do local do evento'), { target: { value: valor } });

  it('achado o CEP, o cursor vai para o número, e o número entra logo depois da rua', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<LocalInput value="Chácara do tio" onChange={onChange} />);
    digitarCep('13015-100');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(document.activeElement).toBe(screen.getByLabelText('Número do local do evento'));

    // O pai devolve o texto montado, como faz o formulário de verdade.
    rerender(<LocalInput value={onChange.mock.calls.at(-1)?.[0]} onChange={onChange} />);
    digitarNumero('250');
    expect(onChange.mock.calls.at(-1)?.[0])
      .toBe('Chácara do tio, Rua Conceição, 250, Centro, Campinas/SP, 13015-100');
  });

  it('número digitado antes do CEP entra quando o CEP chega', async () => {
    const onChange = vi.fn();
    render(<LocalInput value="" onChange={onChange} />);
    digitarNumero('12A');
    expect(onChange).not.toHaveBeenCalled();
    digitarCep('13015-100');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0]).toBe('Rua Conceição, 12A, Centro, Campinas/SP, 13015-100');
  });

  it('CEP sem rua não leva número solto no endereço', async () => {
    cep.buscar.mockResolvedValue({ logradouro: '', bairro: '', cidade: 'Buritama', uf: 'SP' });
    const onChange = vi.fn();
    render(<LocalInput value="" onChange={onChange} />);
    digitarNumero('5');
    digitarCep('16300-000');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0]).toBe('Buritama/SP, 16300-000');
  });

  it('não busca antes dos oito dígitos', () => {
    render(<LocalInput value="" onChange={vi.fn()} />);
    digitarCep('1301');
    expect(cep.buscar).not.toHaveBeenCalled();
  });

  it('endereço que já está na linha não entra duas vezes', async () => {
    const onChange = vi.fn();
    render(
      <LocalInput value="Chácara do tio, Rua Conceição, Centro, Campinas/SP, 13015-100" onChange={onChange} />,
    );
    digitarCep('13015-100');
    await waitFor(() => expect(cep.buscar).toHaveBeenCalled());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('corrigir o CEP TROCA o endereço, não empilha dois', async () => {
    const { rerender } = render(<LocalInput value="Chácara do tio" onChange={vi.fn()} />);
    digitarCep('13015-100');
    await waitFor(() => expect(cep.buscar).toHaveBeenCalledTimes(1));

    // O pai devolve o texto montado, como faz o formulário de verdade.
    const onChange = vi.fn();
    rerender(
      <LocalInput value="Chácara do tio, Rua Conceição, Centro, Campinas/SP, 13015-100" onChange={onChange} />,
    );
    cep.buscar.mockResolvedValue({ logradouro: 'Rua Barão', bairro: 'Cambuí', cidade: 'Campinas', uf: 'SP' });
    digitarCep('13025-000');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0])
      .toBe('Chácara do tio, Rua Barão, Cambuí, Campinas/SP, 13025-000');
  });

  it('o nome do espaço digitado DURANTE a busca não é apagado', async () => {
    let liberar: (v: unknown) => void = () => {};
    cep.buscar.mockReturnValue(new Promise((r) => { liberar = r; }));
    const onChange = vi.fn();
    const { rerender } = render(<LocalInput value="" onChange={onChange} />);
    digitarCep('13015-100');
    // Enquanto o CEP carrega, a pessoa escreve o nome do espaço.
    rerender(<LocalInput value="Chácara do tio" onChange={onChange} />);
    liberar(ENDERECO);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0])
      .toBe('Chácara do tio, Rua Conceição, Centro, Campinas/SP, 13015-100');
  });

  it('CEP geral de cidade (sem rua) acrescenta a cidade, em vez de não fazer nada', async () => {
    cep.buscar.mockResolvedValue({ logradouro: '', bairro: '', cidade: 'Buritama', uf: 'SP' });
    const onChange = vi.fn();
    render(<LocalInput value="Chácara do tio" onChange={onChange} />);
    digitarCep('16300-000');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0]).toBe('Chácara do tio, Buritama/SP, 16300-000');
  });

  it('endereço que não cabe avisa, em vez de cortar o CEP pela metade', async () => {
    cep.buscar.mockResolvedValue({
      logradouro: 'Avenida Presidente Juscelino Kubitschek de Oliveira',
      bairro: 'Jardim Santa Genebra II (Barão Geraldo)', cidade: 'Campinas', uf: 'SP',
    });
    const onChange = vi.fn();
    render(<LocalInput value="Espaço de Eventos Recanto das Águas Claras Ltda" onChange={onChange} />);
    digitarCep('13084-970');
    expect(await screen.findByText(/não cabe junto do nome do espaço/)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('o mesmo CEP volta a preencher depois de a linha ser limpa', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<LocalInput value="" onChange={onChange} />);
    digitarCep('13015-100');
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));

    rerender(<LocalInput value="" onChange={onChange} />);
    digitarCep('13015-10');
    digitarCep('13015-100');
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(onChange.mock.calls.at(-1)?.[0]).toBe('Rua Conceição, Centro, Campinas/SP, 13015-100');
  });

  it('CEP que não existe avisa e não mexe no que está escrito', async () => {
    cep.buscar.mockResolvedValue(null);
    const onChange = vi.fn();
    render(<LocalInput value="Chácara do tio" onChange={onChange} />);
    digitarCep('99999-999');
    expect(await screen.findByText('CEP não encontrado')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('falhou a rede: o mesmo CEP pode ser tentado de novo', async () => {
    cep.buscar.mockRejectedValueOnce(new Error('sem rede'));
    const onChange = vi.fn();
    render(<LocalInput value="" onChange={onChange} />);
    digitarCep('13015-100');
    expect(await screen.findByText('Não foi possível consultar o CEP agora')).toBeInTheDocument();

    // Redigitar o mesmo CEP (apagar um dígito e pôr de volta) tem de buscar.
    digitarCep('13015-10');
    digitarCep('13015-100');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(cep.buscar).toHaveBeenCalledTimes(2);
  });

  it('o texto do local continua livre', () => {
    const onChange = vi.fn();
    render(<LocalInput value="" onChange={onChange} />);
    fireEvent.change(screen.getByPlaceholderText(/Casa da Dona Marta/), { target: { value: 'Sítio da vó' } });
    expect(onChange).toHaveBeenCalledWith('Sítio da vó');
  });
});

describe('CampoCep: o campo dos cadastros', () => {
  const montar = (aoPreencher = vi.fn()) => {
    const onEndereco = vi.fn();
    render(<CampoCep value="" onChange={vi.fn()} onEndereco={onEndereco} aoPreencher={aoPreencher} />);
    return { onEndereco, aoPreencher };
  };
  const digitar = (v: string) =>
    fireEvent.change(screen.getByPlaceholderText('00000-000'), { target: { value: v } });

  it('nos oito dígitos entrega o endereço e pede o foco do número', async () => {
    const { onEndereco, aoPreencher } = montar();
    digitar('13015-100');
    await waitFor(() => expect(onEndereco).toHaveBeenCalledWith(ENDERECO));
    expect(aoPreencher).toHaveBeenCalled();
  });

  it('depois de uma falha, o mesmo CEP tenta de novo', async () => {
    cep.buscar.mockRejectedValueOnce(new Error('sem rede'));
    const { onEndereco } = montar();
    digitar('13015-100');
    expect(await screen.findByText('Não foi possível consultar o CEP agora')).toBeInTheDocument();

    digitar('13015-10');
    digitar('13015-100');
    await waitFor(() => expect(onEndereco).toHaveBeenCalledWith(ENDERECO));
    expect(cep.buscar).toHaveBeenCalledTimes(2);
  });
});
