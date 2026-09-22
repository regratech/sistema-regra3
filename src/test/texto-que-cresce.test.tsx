// O "O que fazer" da aba Ações padrão: quebra em linhas em vez de cortar, mas
// continua sendo uma linha de dado. Enter confirma, quebra de linha colada vira
// espaço e sair sem mudar não grava.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import TextoQueCresce from '@/components/TextoQueCresce';

describe('TextoQueCresce', () => {
  it('mostra o texto inteiro num campo de várias linhas', () => {
    render(<TextoQueCresce valor="Briefing do cliente preenchido" onSalvar={vi.fn()} />);
    const campo = screen.getByRole('textbox');
    expect(campo.tagName).toBe('TEXTAREA');
    expect(campo).toHaveValue('Briefing do cliente preenchido');
  });

  it('grava ao sair do campo, sem espaço sobrando', () => {
    const onSalvar = vi.fn();
    render(<TextoQueCresce valor="Ligar" onSalvar={onSalvar} />);
    const campo = screen.getByRole('textbox');
    fireEvent.change(campo, { target: { value: '  Ligar para o casal  ' } });
    fireEvent.blur(campo);
    expect(onSalvar).toHaveBeenCalledWith('Ligar para o casal');
  });

  it('Enter não pula linha: confirma e sai do campo', () => {
    render(<TextoQueCresce valor="Ligar" onSalvar={vi.fn()} />);
    const campo = screen.getByRole('textbox');
    campo.focus();
    const evento = fireEvent.keyDown(campo, { key: 'Enter' });
    expect(evento).toBe(false); // preventDefault: nenhuma quebra de linha entra
    expect(document.activeElement).not.toBe(campo);
  });

  it('quebra de linha colada vira espaço', () => {
    const onSalvar = vi.fn();
    render(<TextoQueCresce valor="Ligar" onSalvar={onSalvar} />);
    const campo = screen.getByRole('textbox');
    fireEvent.change(campo, { target: { value: 'Ligar\n para o casal' } });
    fireEvent.blur(campo);
    expect(onSalvar).toHaveBeenCalledWith('Ligar para o casal');
  });

  it('sair sem mudar, ou apagando tudo, não grava', () => {
    const onSalvar = vi.fn();
    render(<TextoQueCresce valor="Ligar" onSalvar={onSalvar} />);
    const campo = screen.getByRole('textbox');
    fireEvent.blur(campo);
    fireEvent.change(campo, { target: { value: '   ' } });
    fireEvent.blur(campo);
    expect(onSalvar).not.toHaveBeenCalled();
  });
});
