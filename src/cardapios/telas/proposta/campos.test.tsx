import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ligarUrls, prepararImagens } from '@/cardapios/dados/api'; // MUDANÇA NO REGRA+
import { CampoDeFoto, type CampoDeFotoProps } from './campos';

function mostrar(props: Partial<CampoDeFotoProps>) {
  const aoMudar = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CampoDeFoto campo="foto.capa" rotulo="Foto da capa" arquivo={null} aoMudar={aoMudar} {...props} />
    </QueryClientProvider>,
  );
  return { aoMudar };
}

describe('CampoDeFoto com a foto do próprio modelo', () => {
  it('sem foto enviada e sem foto do modelo: o quadro vazio pede para enviar', () => {
    mostrar({});
    expect(screen.getByLabelText('Enviar foto: Foto da capa')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Foto da capa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument();
  });

  it('sem foto enviada, a miniatura é a foto do modelo: dá para trocar, e não há o que remover', () => {
    mostrar({ padrao: '/modelo/capa.jpg' });
    expect(screen.getByRole('img', { name: 'Foto da capa' })).toHaveAttribute('src', '/modelo/capa.jpg');
    expect(screen.getByLabelText('Trocar foto: Foto da capa')).toBeInTheDocument();
    expect(screen.queryByLabelText('Enviar foto: Foto da capa')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument();
  });

  it('com foto enviada, ela fica no lugar da do modelo, e "Remover foto" tira só a enviada', async () => {
    // MUDANÇA NO REGRA+: a url da foto enviada vem de `prepararImagens` (o bucket é privado), não mais de /api/uploads direto
    ligarUrls(async (arquivos) => new Map(arquivos.map((arquivo) => [arquivo, `/api/uploads/${encodeURIComponent(arquivo)}`])));
    await prepararImagens(['minha capa.jpg']);
    const { aoMudar } = mostrar({ arquivo: 'minha capa.jpg', padrao: '/modelo/capa.jpg' });
    expect(screen.getByRole('img', { name: 'Foto da capa' })).toHaveAttribute('src', '/api/uploads/minha%20capa.jpg');
    expect(screen.getByLabelText('Trocar foto: Foto da capa')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Remover foto' }));
    expect(aoMudar).toHaveBeenCalledWith(null);
  });
});
