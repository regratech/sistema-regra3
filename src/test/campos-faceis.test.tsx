// Os campos mais fáceis do negócio (pedidos do dono, 28/09/2026): escolher o
// horário numa lista, seções que abrem e fecham, e caixa de texto que começa
// com uma linha só.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import CampoHora from '@/components/CampoHora';
import { AreaTexto, Secao } from '@/components/crm/Campos';

function Hora({ inicial = '', aoMudar }: { inicial?: string; aoMudar?: (v: string) => void }) {
  const [v, setV] = useState(inicial);
  return <CampoHora value={v} onChange={(x) => { setV(x); aoMudar?.(x); }} />;
}

describe('CampoHora: escolher na lista', () => {
  it('clicar no campo abre os horários de meia em meia hora', () => {
    render(<Hora />);
    fireEvent.click(screen.getByPlaceholderText('Ex.: 19:30'));
    const lista = screen.getByRole('listbox', { name: 'Horários' });
    const opcoes = within(lista).getAllByRole('option');
    expect(opcoes).toHaveLength(48);
    expect(opcoes[0]).toHaveTextContent('00:00');
    expect(opcoes[39]).toHaveTextContent('19:30');
  });

  it('escolher um horário preenche o campo e fecha a lista', () => {
    const aoMudar = vi.fn();
    render(<Hora aoMudar={aoMudar} />);
    fireEvent.click(screen.getByPlaceholderText('Ex.: 19:30'));
    fireEvent.click(screen.getByRole('option', { name: '20:30' }));
    expect(aoMudar).toHaveBeenLastCalledWith('20:30');
    expect(screen.getByPlaceholderText('Ex.: 19:30')).toHaveValue('20:30');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('o que se digita filtra a lista, e o horário escrito aparece marcado', () => {
    render(<Hora />);
    const campo = screen.getByPlaceholderText('Ex.: 19:30');
    fireEvent.click(campo);
    fireEvent.change(campo, { target: { value: '19' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['19:00', '19:30']);
    fireEvent.change(campo, { target: { value: '19:30' } });
    expect(screen.getByRole('option', { name: '19:30' })).toHaveAttribute('aria-selected', 'true');
  });

  it('digitar continua valendo, com a máscara de sempre', () => {
    const aoMudar = vi.fn();
    render(<Hora aoMudar={aoMudar} />);
    fireEvent.change(screen.getByPlaceholderText('Ex.: 19:30'), { target: { value: '2145' } });
    expect(aoMudar).toHaveBeenLastCalledWith('21:45');
  });
});

describe('Secao recolhível', () => {
  it('o título abre e fecha o bloco, e diz se está aberto', () => {
    render(<Secao recolhivel titulo="Gastronomia" aberta={false}><p>Restrições alimentares</p></Secao>);
    const titulo = screen.getByRole('button', { name: 'Gastronomia' });
    expect(titulo).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Restrições alimentares')).not.toBeInTheDocument();
    fireEvent.click(titulo);
    expect(titulo).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Restrições alimentares')).toBeInTheDocument();
  });

  it('com manterMontado, recolher só esconde: o que foi digitado continua lá', () => {
    render(
      <Secao recolhivel manterMontado titulo="Equipe do evento">
        <input aria-label="Nome do colaborador" defaultValue="" />
      </Secao>,
    );
    const titulo = screen.getByRole('button', { name: 'Equipe do evento' });
    fireEvent.change(screen.getByLabelText('Nome do colaborador'), { target: { value: 'Rui' } });
    fireEvent.click(titulo);
    expect(titulo).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Nome do colaborador', { selector: 'input' })).not.toBeVisible();
    fireEvent.click(titulo);
    expect(screen.getByLabelText('Nome do colaborador')).toHaveValue('Rui');
  });

  it('sem recolhivel continua como sempre foi: título e conteúdo à vista', () => {
    render(<Secao titulo="O local"><p>Estrutura do local</p></Secao>);
    expect(screen.queryByRole('button', { name: 'O local' })).not.toBeInTheDocument();
    expect(screen.getByText('Estrutura do local')).toBeInTheDocument();
  });
});

describe('AreaTexto', () => {
  it('começa com uma linha só e não tem a alça de redimensionar', () => {
    render(<AreaTexto aria-label="Briefing" defaultValue="" />);
    const caixa = screen.getByLabelText('Briefing');
    expect(caixa).toHaveAttribute('rows', '1');
    expect(caixa).toHaveClass('resize-none');
    expect(caixa.className).not.toMatch(/min-h-\[68px\]/);
  });

  it('cresce com o texto até o limite e depois rola por dentro', () => {
    render(<AreaTexto aria-label="Briefing" defaultValue="" />);
    const caixa = screen.getByLabelText('Briefing') as HTMLTextAreaElement;
    // O jsdom não mede texto: a altura do conteúdo vem daqui.
    Object.defineProperty(caixa, 'scrollHeight', { configurable: true, value: 96 });
    fireEvent.input(caixa, { target: { value: 'linha 1\nlinha 2\nlinha 3' } });
    expect(caixa.style.height).toBe('96px');
    expect(caixa.style.overflowY).toBe('hidden');
    Object.defineProperty(caixa, 'scrollHeight', { configurable: true, value: 900 });
    fireEvent.input(caixa, { target: { value: 'muito texto' } });
    expect(caixa.style.height).toBe('320px');
    expect(caixa.style.overflowY).toBe('auto');
  });
});
