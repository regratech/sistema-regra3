// Os cabeçalhos que ordenam: ThArrastavel, ThOrd e os dois botões novos.
//
// Desde 06/10/2026 ordenar e arrastar são coisas separadas no ThArrastavel: o
// buffet ordena as linhas da etapa dele pelo cabeçalho (onOrdenar), mas a
// ordem das COLUNAS continua só do admin (arrastar.ativo). Quem já usava o
// cabeçalho do jeito antigo não pode perceber diferença.
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ThArrastavel, { type ArrastarColuna } from '@/components/ThArrastavel';
import ThOrd, { BotaoOrdemPadrao } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';

const arrastar = (ativo: boolean): ArrastarColuna => ({
  arrastada: null, sobre: null, setArrastada: vi.fn(), setSobre: vi.fn(), soltar: vi.fn(), ativo,
});

const emTabela = (th: ReactNode) => render(<table><thead><tr>{th}</tr></thead></table>);

describe('ThArrastavel', () => {
  it('sem arrastar e com onOrdenar: um cabeçalho clicável, que não arrasta', () => {
    const onOrdenar = vi.fn();
    const { container } = emTabela(
      <ThArrastavel id="data" arrastar={arrastar(false)} onOrdenar={onOrdenar} className="px-4">Entrega</ThArrastavel>,
    );
    const th = screen.getByRole('columnheader', { name: /Entrega/ });
    expect(th).not.toHaveAttribute('draggable');
    expect(th.className).toContain('cursor-pointer');
    expect(th.className).toContain('px-4');
    expect(th).toHaveAttribute('aria-sort', 'none');
    // Sem ordem nesta coluna: a seta dupla, apagada.
    expect(container.querySelector('.lucide-arrow-up-down')).toBeInTheDocument();
    expect(container.querySelector('.lucide-grip-vertical')).toBeNull();

    fireEvent.click(th);
    expect(onOrdenar).toHaveBeenCalledTimes(1);
    // Pelo teclado também.
    fireEvent.keyDown(th, { key: 'Enter' });
    expect(onOrdenar).toHaveBeenCalledTimes(2);
  });

  it('a seta mostra a direção da coluna que está mandando', () => {
    const { container, rerender } = emTabela(
      <ThArrastavel id="data" arrastar={arrastar(false)} onOrdenar={vi.fn()} ordenacao="asc">Entrega</ThArrastavel>,
    );
    expect(container.querySelector('.lucide-arrow-up')).toBeInTheDocument();
    expect(screen.getByRole('columnheader')).toHaveAttribute('aria-sort', 'ascending');
    rerender(
      <table><thead><tr>
        <ThArrastavel id="data" arrastar={arrastar(false)} onOrdenar={vi.fn()} ordenacao="desc">Entrega</ThArrastavel>
      </tr></thead></table>,
    );
    expect(container.querySelector('.lucide-arrow-down')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-up-down')).toBeNull();
  });

  it('sem arrastar e sem onOrdenar: o cabeçalho de sempre, parado', () => {
    const { container } = emTabela(<ThArrastavel id="data" arrastar={arrastar(false)}>Entrega</ThArrastavel>);
    const th = screen.getByRole('columnheader', { name: 'Entrega' });
    expect(th).not.toHaveAttribute('draggable');
    expect(th).not.toHaveAttribute('tabindex');
    expect(th.className).not.toContain('cursor-pointer');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('com o arrastar ligado (admin) continua como antes: arrasta e clica para ordenar', () => {
    const onOrdenar = vi.fn();
    const { container } = emTabela(
      <ThArrastavel id="data" arrastar={arrastar(true)} onOrdenar={onOrdenar}>Entrega</ThArrastavel>,
    );
    const th = screen.getByRole('columnheader', { name: /Entrega/ });
    expect(th).toHaveAttribute('draggable', 'true');
    expect(container.querySelector('.lucide-grip-vertical')).toBeInTheDocument();
    fireEvent.click(th);
    expect(onOrdenar).toHaveBeenCalledTimes(1);
  });

  it('admin: a seta aparece em toda coluna que ordena, não só na que manda', () => {
    const { container, rerender } = emTabela(
      <ThArrastavel id="data" arrastar={arrastar(true)} onOrdenar={vi.fn()}>Entrega</ThArrastavel>,
    );
    expect(container.querySelector('.lucide-arrow-up-down')).toBeInTheDocument();
    expect(screen.getByRole('columnheader')).toHaveAttribute('aria-sort', 'none');
    rerender(
      <table><thead><tr>
        <ThArrastavel id="data" arrastar={arrastar(true)} onOrdenar={vi.fn()} ordenacao="desc">Entrega</ThArrastavel>
      </tr></thead></table>,
    );
    expect(container.querySelector('.lucide-arrow-down')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-up-down')).toBeNull();
    // Sem onOrdenar o admin só arrasta: nenhuma seta.
    rerender(
      <table><thead><tr>
        <ThArrastavel id="data" arrastar={arrastar(true)}>Entrega</ThArrastavel>
      </tr></thead></table>,
    );
    expect(container.querySelector('[class*="lucide-arrow"]')).toBeNull();
  });
});

describe('ThOrd', () => {
  it('sem dicas: o tooltip diz crescente ou decrescente', () => {
    const { rerender } = emTabela(
      <ThOrd campo="nome" label="Nome" ordem={{ campo: 'cidade', asc: true }} onOrdenar={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: /Nome/ })).toHaveAttribute('title', 'Ordenar: crescente');
    rerender(
      <table><thead><tr>
        <ThOrd campo="nome" label="Nome" ordem={{ campo: 'nome', asc: true }} onOrdenar={vi.fn()} />
      </tr></thead></table>,
    );
    expect(screen.getByRole('button', { name: /Nome/ })).toHaveAttribute('title', 'Ordenar: decrescente');
  });

  it('com dicas, as dicas de sempre', () => {
    emTabela(
      <ThOrd
        campo="valor" label="Valor" ordem={{ campo: 'valor', asc: true }} onOrdenar={vi.fn()}
        dicas={{ valor: ['menor primeiro', 'maior primeiro'] }}
      />,
    );
    expect(screen.getByRole('button', { name: /Valor/ })).toHaveAttribute('title', 'Ordenar: maior primeiro');
  });
});

describe('BotaoOrdemPadrao', () => {
  it('só aparece quando existe a ordem do usuário, e o clique volta ao padrão', () => {
    const onClick = vi.fn();
    const { rerender } = render(<BotaoOrdemPadrao visivel={false} onClick={onClick} />);
    expect(screen.queryByTitle('Voltar à ordem padrão')).toBeNull();
    rerender(<BotaoOrdemPadrao visivel onClick={onClick} />);
    fireEvent.click(screen.getByTitle('Voltar à ordem padrão'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('OrdenarPorMenu', () => {
  const colunas = [
    { id: 'what_to_do', label: 'O que fazer' },
    { id: 'data', label: 'Entrega' },
    { id: 'status', label: 'Status' },
  ];

  it('abre a lista das colunas e escolher uma ordena por ela', () => {
    const onOrdenar = vi.fn();
    render(<OrdenarPorMenu colunas={colunas} ordenacao={null} onOrdenar={onOrdenar} />);
    // Pelo teclado: o jsdom não tem PointerEvent, que é por onde o Radix abre.
    fireEvent.keyDown(screen.getByTitle('Ordenar'), { key: 'Enter' });
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['O que fazer', 'Entrega', 'Status']);
    fireEvent.click(screen.getByRole('menuitem', { name: /Entrega/ }));
    expect(onOrdenar).toHaveBeenCalledWith('data');
  });

  it('a coluna ativa mostra a seta da direção', () => {
    render(<OrdenarPorMenu colunas={colunas} ordenacao={{ colunaId: 'status', direcao: 'desc' }} onOrdenar={vi.fn()} />);
    fireEvent.keyDown(screen.getByTitle('Ordenar'), { key: 'Enter' });
    const ativa = screen.getByRole('menuitem', { name: /Status/ });
    expect(ativa).toHaveAttribute('aria-current', 'true');
    expect(ativa.querySelector('.lucide-arrow-down')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Entrega/ }).querySelector('svg')).toBeNull();
  });
});

describe('ThArrastavel: a lixeira da coluna', () => {
  it('sem onExcluir não há lixeira', () => {
    emTabela(<ThArrastavel id="data" arrastar={arrastar(true)} onOrdenar={vi.fn()}>Entrega</ThArrastavel>);
    expect(screen.queryByLabelText('Excluir esta coluna')).toBeNull();
  });

  it.each([
    ['arrastável (admin)', true],
    ['só clicável', false],
  ])('cabeçalho %s: a lixeira exclui sem ordenar', (_nome, ativo) => {
    const onOrdenar = vi.fn();
    const onExcluir = vi.fn();
    emTabela(
      <ThArrastavel id="col" arrastar={arrastar(ativo)} onOrdenar={onOrdenar} onExcluir={onExcluir}>Teste colun</ThArrastavel>,
    );
    const lixeira = screen.getByLabelText('Excluir esta coluna');
    expect(lixeira).toHaveAttribute('draggable', 'false');
    fireEvent.click(lixeira);
    expect(onExcluir).toHaveBeenCalledTimes(1);
    expect(onOrdenar).not.toHaveBeenCalled();
    // O resto do cabeçalho continua ordenando.
    fireEvent.click(screen.getByRole('columnheader', { name: /Teste colun/ }));
    expect(onOrdenar).toHaveBeenCalledTimes(1);
  });

  it('cabeçalho sem ordenar também mostra a lixeira', () => {
    const onExcluir = vi.fn();
    emTabela(<ThArrastavel id="col" arrastar={arrastar(false)} onExcluir={onExcluir}>Teste colun</ThArrastavel>);
    fireEvent.click(screen.getByLabelText('Excluir esta coluna'));
    expect(onExcluir).toHaveBeenCalledTimes(1);
  });
});
