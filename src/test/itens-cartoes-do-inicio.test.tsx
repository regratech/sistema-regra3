// Os cartões da Início do cadastro de itens e a setinha que volta das telas deles (02/12/2026).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Apple } from 'lucide-react';
import { resumoDasCategorias } from '@/itens/dominio/resumo-das-categorias';
import { CartaoDaBiblioteca, CartaoDoTipo, type ContagemDoCartao } from '@/itens/telas/cartao-do-cadastro';
import { VoltarAoCadastro } from '@/itens/telas/voltar-ao-cadastro';

describe('resumoDasCategorias', () => {
  it('da maior para a menor, e no empate pela ordem alfabética', () => {
    expect(resumoDasCategorias(['Secos', 'Carnes', 'Carnes', 'Aves'])).toBe('Carnes, Aves, Secos');
  });
  it('com mais de três, mostra três e quantas sobraram', () => {
    expect(resumoDasCategorias(['A', 'A', 'A', 'B', 'B', 'C', 'C', 'D', 'E'])).toBe('A, B, C e mais 2');
  });
  it('uma, duas e nenhuma categoria (espaços não contam)', () => {
    expect(resumoDasCategorias(['Vinhos', ' Vinhos '])).toBe('Vinhos');
    expect(resumoDasCategorias(['Vinhos', 'Sucos'])).toBe('Sucos, Vinhos');
    expect(resumoDasCategorias(['', '  '])).toBeNull();
    expect(resumoDasCategorias([])).toBeNull();
  });
});

const abrir = (c: Partial<ContagemDoCartao>, mostrarCopiar = true) => render(
  <MemoryRouter>
    <CartaoDoTipo
      tom="compra"
      mostrarCopiar={mostrarCopiar}
      cartao={{
        tipo: 'alimento', titulo: 'Alimentos', rota: '/itens/alimentos', icone: Apple,
        contagem: { total: 0, semPreco: 0, estimadas: 0, atualizados: 0, categorias: null, ...c },
      }}
    />
  </MemoryRouter>,
);

describe('o cartão', () => {
  it('mostra o que há dentro e a contagem; o link é só o nome', () => {
    abrir({ total: 12, categorias: 'Carnes, Aves e Secos', semPreco: 2 });
    expect(screen.getByRole('link', { name: 'Alimentos' })).toHaveAttribute('href', '/itens/alimentos');
    expect(screen.getByText('Carnes, Aves e Secos')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('2 sem preço')).toBeInTheDocument();
    expect(screen.queryByText('Tudo em dia')).not.toBeInTheDocument();
  });
  it('sem pendência nenhuma, "Tudo em dia"', () => {
    abrir({ total: 3, categorias: 'Secos' });
    expect(screen.getByText('Tudo em dia')).toBeInTheDocument();
  });
  it('vazio: diz que não há nada e oferece copiar; quem não copia só vê que está vazio', () => {
    const { unmount } = abrir({});
    expect(screen.getByText('Nada cadastrado ainda')).toBeInTheDocument();
    expect(screen.queryByText('Tudo em dia')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Copiar da biblioteca/ })).toBeInTheDocument();
    unmount();
    abrir({}, false);
    expect(screen.getByText('Nada cadastrado ainda')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Copiar da biblioteca/ })).not.toBeInTheDocument();
  });
  it('a Biblioteca diz o que tem para copiar', () => {
    render(<MemoryRouter><CartaoDaBiblioteca oQueTem="269 itens, 342 fichas e 121 materiais para copiar" /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Biblioteca da Regra 3' })).toHaveAttribute('href', '/itens/biblioteca');
    expect(screen.getByText('269 itens, 342 fichas e 121 materiais para copiar')).toBeInTheDocument();
  });
});

describe('a setinha de voltar', () => {
  it('leva para a Início do cadastro', () => {
    render(<MemoryRouter><VoltarAoCadastro /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Voltar para o cadastro de itens' })).toHaveAttribute('href', '/itens');
  });
  it.each(['ItensCompradosPage', 'FichasPage', 'AcervoPage', 'BibliotecaPage'])('está na barra de %s', (pagina) => {
    const fonte = readFileSync(join(process.cwd(), `src/pages/itens/${pagina}.tsx`), 'utf8');
    const barra = fonte.slice(fonte.indexOf('<BarraFixa'), fonte.indexOf('</BarraFixa>'));
    expect(barra).toContain('<VoltarAoCadastro />');
  });
  it('a Início não tem setinha, e a faixa de abas não existe mais', () => {
    expect(readFileSync(join(process.cwd(), 'src/pages/itens/InicioDosItensPage.tsx'), 'utf8')).not.toContain('VoltarAoCadastro');
    expect(existsSync(join(process.cwd(), 'src/itens/telas/abas-do-cadastro.tsx'))).toBe(false);
  });
});
