// O valor padrão de uma coluna, editado na aba Ações padrão (CampoPadrao).
//
// O que é digitado só grava quando o foco sai: cada gravação recarrega o
// pacote, e gravar por tecla seria uma ida ao banco por letra. O que é um
// clique só (sim/não, lista, data) grava na hora. Sair do campo sem mudar nada
// não grava.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CampoPadrao from '@/components/CampoPadrao';
import type { ColunaPersonalizada } from '@/lib/colunas-store';

const coluna = (tipo: ColunaPersonalizada['tipo']): ColunaPersonalizada => ({
  id: 'c1', label: 'Resultado / próximo passo', tipo, opcoes: [], escopo: 'campanha', etapas: [],
  sort_order: 80, active: true, sistema: false, chave: null, suggested_event_id: null,
  operacao_tipo_key: null, pacote_categoria: 'relacionamento', pacote_subcategoria: 'Degustação individual',
  evento_id: null, todas_etapas: true,
});

describe('CampoPadrao', () => {
  it('texto: digitar não grava; sair do campo grava uma vez só', () => {
    const onSalvar = vi.fn();
    render(<CampoPadrao coluna={coluna('texto')} valor={undefined} onSalvar={onSalvar} />);
    const campo = screen.getByRole('textbox');
    fireEvent.change(campo, { target: { value: 'Fechar na semana' } });
    fireEvent.change(campo, { target: { value: 'Fechar na semana que vem' } });
    expect(onSalvar).not.toHaveBeenCalled();
    fireEvent.blur(campo);
    expect(onSalvar).toHaveBeenCalledTimes(1);
    expect(onSalvar).toHaveBeenCalledWith('Fechar na semana que vem');
  });

  it('texto: sair sem mudar não grava', () => {
    const onSalvar = vi.fn();
    render(<CampoPadrao coluna={coluna('texto')} valor="Ligar" onSalvar={onSalvar} />);
    fireEvent.blur(screen.getByRole('textbox'));
    expect(onSalvar).not.toHaveBeenCalled();
  });

  it('texto: apagar tudo grava vazio (nulo), que tira o padrão', () => {
    const onSalvar = vi.fn();
    render(<CampoPadrao coluna={coluna('texto')} valor="Ligar" onSalvar={onSalvar} />);
    const campo = screen.getByRole('textbox');
    fireEvent.change(campo, { target: { value: '' } });
    fireEvent.blur(campo);
    expect(onSalvar).toHaveBeenCalledWith(null);
  });

  it('número: grava no blur, como número', () => {
    const onSalvar = vi.fn();
    render(<CampoPadrao coluna={coluna('numero')} valor={undefined} onSalvar={onSalvar} />);
    const campo = screen.getByRole('spinbutton');
    fireEvent.change(campo, { target: { value: '3' } });
    expect(onSalvar).not.toHaveBeenCalled();
    fireEvent.blur(campo);
    expect(onSalvar).toHaveBeenCalledWith(3);
  });

  it('sim/não: um clique grava na hora', () => {
    const onSalvar = vi.fn();
    render(<CampoPadrao coluna={coluna('sim_nao')} valor={undefined} onSalvar={onSalvar} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onSalvar).toHaveBeenCalledWith(true);
  });

  it('o valor novo que chega do banco aparece no campo', () => {
    const { rerender } = render(<CampoPadrao coluna={coluna('texto')} valor="Ligar" onSalvar={vi.fn()} />);
    rerender(<CampoPadrao coluna={coluna('texto')} valor="Mandar proposta" onSalvar={vi.fn()} />);
    expect(screen.getByRole('textbox')).toHaveValue('Mandar proposta');
  });
});
