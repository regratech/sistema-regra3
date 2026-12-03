// Parte 2, Task 5 — o que o gerador não testava com o servidor em memória da parte 1: recarregar a página no meio de um
// passo abre o cardápio no mesmo passo, com o que foi salvo; e o passo Finalizar (parte 3) abre sem travar o resto.
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirApp, passoAberto, prepararApi } from '../testes-apoio/telas-apoio';

const botoesDoRodape = () =>
  within(screen.getByRole('contentinfo'))
    .getAllByRole('button')
    .map((botao) => botao.textContent?.trim());

describe('abrir o cardápio de novo (recarregar a página)', () => {
  it('salvo no passo 3, abre de novo no passo 3 com o formato que foi salvo', async () => {
    const api = prepararApi([cardapioDeTeste([ALMOCO_TIPO_2[0], { tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1', nome: 'Festa' })]);
    const primeira = abrirApp('/cardapios/cardapio-1');
    await passoAberto('2. Serviços');
    await primeira.usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    await passoAberto('3. Formato');
    await primeira.usuario.click(await screen.findByRole('button', { name: 'Tipo 2' }));
    expect(screen.getByRole('button', { name: 'Tipo 2' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(api.cardapios.get('cardapio-1')).toMatchObject({ etapa: 3, tipoId: 'almoco-jantar-tipo-2' }), { timeout: 3_000 });
    await waitFor(() => expect(screen.getAllByRole('status')[0]).toHaveTextContent(/^Salvo$/));

    // Recarregar: a tela some e volta a abrir, só com o que está no servidor
    primeira.unmount();
    abrirApp('/cardapios/cardapio-1');
    await passoAberto('3. Formato');
    expect(await screen.findByRole('button', { name: 'Tipo 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(api.cardapios.get('cardapio-1')).toMatchObject({ etapa: 3, tipoId: 'almoco-jantar-tipo-2' });
  }, 30_000);
});

// MUDANÇA NO REGRA+: no passo 6 já há o Finalizar de verdade (parte 3, Task 1); o antigo aviso saiu.
describe('passo 6 (Finalizar)', () => {
  // TEXTO NOVO: teste do Regra+ (o gerador não tinha esta conferência pelo servidor em memória)
  it('avançar até o 6 salva e mostra o Finalizar (sem modelo escolhido, manda escolher o modelo e não tem botão Concluir)', async () => {
    const api = prepararApi([cardapioDeTeste([...ALMOCO_TIPO_2, { tipo: 'irParaEtapa', etapa: 5 }], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await passoAberto('5. Planilha');
    expect(botoesDoRodape()).toEqual(['Voltar', 'Continuar']);
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    await passoAberto('6. Finalizar');
    expect(screen.queryByText('O passo Finalizar chega na próxima etapa.')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Escolher o modelo' })).toBeInTheDocument();
    expect(botoesDoRodape()).toEqual(['Voltar']);
    await waitFor(() => expect(api.cardapios.get('cardapio-1')?.etapa).toBe(6), { timeout: 3_000 });

    await usuario.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Voltar' }));
    await passoAberto('5. Planilha');
  }, 30_000);
});
