// A faixa de abas do cadastro de itens: as 7 partes no topo das telas, com a
// atual marcada. Tudo aqui é TEXTO NOVO.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AbasDoCadastro } from '@/itens/telas/abas-do-cadastro';

const PARTES: [string, string][] = [
  ['Início', '/itens'],
  ['Alimentos', '/itens/alimentos'],
  ['Bebidas', '/itens/bebidas'],
  ['Suprimentos', '/itens/suprimentos'],
  ['Acervo', '/itens/acervo'],
  ['Preparos', '/itens/preparos'],
  ['Fichas', '/itens/fichas'],
];

const abrir = (rota: string) => render(<MemoryRouter initialEntries={[rota]}><AbasDoCadastro /></MemoryRouter>);
const atual = () => {
  const nav = screen.getByRole('navigation', { name: 'Partes do cadastro' });
  return within(nav).queryAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent);
};

describe('AbasDoCadastro', () => {
  it('mostra as 7 partes, na ordem, com os endereços certos', () => {
    abrir('/itens');
    const nav = screen.getByRole('navigation', { name: 'Partes do cadastro' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual(PARTES);
  });

  it.each([
    ['/itens', 'Início'],
    ['/itens/alimentos', 'Alimentos'],
    ['/itens/bebidas', 'Bebidas'],
    ['/itens/suprimentos', 'Suprimentos'],
    ['/itens/acervo', 'Acervo'],
    ['/itens/preparos', 'Preparos'],
    ['/itens/fichas', 'Fichas'],
    ['/itens/fichas/abc', 'Fichas'],
  ])('em %s marca só %s', (rota, parte) => {
    abrir(rota);
    expect(atual()).toEqual([parte]);
  });

  it('marcar força a parte marcada (preparo aberto em /itens/fichas/abc marca Preparos)', () => {
    render(<MemoryRouter initialEntries={['/itens/fichas/abc']}><AbasDoCadastro marcar="/itens/preparos" /></MemoryRouter>);
    expect(atual()).toEqual(['Preparos']);
  });

  it('na Biblioteca nenhuma parte fica marcada', () => {
    abrir('/itens/biblioteca');
    expect(atual()).toEqual([]);
  });
});

describe('a faixa está nas telas do cadastro', () => {
  it.each(['InicioDosItensPage', 'ItensCompradosPage', 'FichasPage', 'FichaPage', 'AcervoPage', 'BibliotecaPage'])(
    '%s usa a faixa', (pagina) => {
      const fonte = readFileSync(join(process.cwd(), `src/pages/itens/${pagina}.tsx`), 'utf8');
      expect(fonte).toContain("from '@/itens/telas/abas-do-cadastro'");
      expect(fonte).toContain('<AbasDoCadastro');
    });
});
