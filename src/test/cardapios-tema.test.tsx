import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Cabecalho } from '@/cardapios/componentes/pagina';
import { HeaderActionsProvider, useHeaderActions } from '@/contexts/HeaderActionsContext';
import tailwindConfig from '../../tailwind.config';

const raiz = path.resolve(__dirname, '../..');
const ler = (arquivo: string) => readFileSync(path.join(raiz, arquivo), 'utf8');

/** O valor que a variável tem no bloco do seletor, ou null. */
function variavel(css: string, seletor: string, nome: string): string | null {
  const bloco = css.split(seletor)[1]?.split('}')[0] ?? '';
  return new RegExp(`${nome}: *([^;]+);`).exec(bloco)?.[1].trim() ?? null;
}

describe('tema dos Cardápios', () => {
  const tema = ler('src/cardapios/tema-cardapios.css');
  const indice = ler('src/index.css');

  it('dentro de .tema-cardapios o destaque suave (bg-accent) é outro que o do resto do Regra+', () => {
    const fora = variavel(indice, ':root {', '--accent');
    const dentro = variavel(tema, '.tema-cardapios {', '--accent');
    expect(fora).toBe('36 72% 49%');
    expect(dentro).not.toBeNull();
    expect(dentro).not.toBe(fora);
    expect(variavel(tema, '.tema-cardapios {', '--accent-foreground')).not.toBe(variavel(indice, ':root {', '--accent-foreground'));
    expect(variavel(tema, '.tema-cardapios {', '--success')).toBe('var(--lucro)');
  });

  it('o index.css carrega o tema e define as três cores novas sem mexer nas que existem', () => {
    expect(indice).toContain("cardapios/tema-cardapios.css");
    expect(variavel(indice, ':root {', '--fraca')).not.toBeNull();
    expect(variavel(indice, ':root {', '--primary-forte')).not.toBeNull();
    expect(variavel(indice, ':root {', '--success-suave')).not.toBeNull();
    expect(variavel(indice, ':root {', '--primary')).toBe('36 72% 49%');
    expect(variavel(indice, ':root {', '--success')).toBe('36 72% 47%');
  });

  it('o tailwind conhece fraca, primary.forte e success.suave', () => {
    const cores = (tailwindConfig.theme?.extend as { colors: Record<string, unknown> }).colors;
    expect(cores.fraca).toBe('hsl(var(--fraca))');
    expect(cores.primary).toMatchObject({ forte: 'hsl(var(--primary-forte))' });
    expect(cores.success).toMatchObject({ suave: 'hsl(var(--success-suave))' });
  });

  it('as classes do gerador existem no tema', () => {
    for (const classe of ['campo-editavel', 'campo-caixa', 'cartao', 'sobretitulo', 'numeros', 'grade-itens', 'rotulo-celula', 'no-meio', 'amostra-de-cor', 'so-para-ver']) {
      expect(tema).toContain(`.tema-cardapios) .${classe}`);
    }
  });
});

function AcoesDoCabecalho() {
  return <div data-testid="acoes-do-cabecalho">{useHeaderActions()}</div>;
}

describe('Cabecalho dos Cardápios', () => {
  it('não desenha título (h1): o texto vira uma InfoDica e a ação vai para o cabeçalho do app', async () => {
    render(
      <HeaderActionsProvider>
        <AcoesDoCabecalho />
        <Cabecalho titulo="Cardápios" texto="Explicação da tela" acao={<button>Novo cardápio</button>} />
      </HeaderActionsProvider>,
    );
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.queryByText('Cardápios')).toBeNull();
    expect(screen.queryByText('Explicação da tela')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Sobre Cardápios/ }));
    expect(await screen.findByText('Explicação da tela')).toBeInTheDocument();
    expect(screen.getByTestId('acoes-do-cabecalho')).toContainElement(screen.getByRole('button', { name: 'Novo cardápio' }));
  });
});
