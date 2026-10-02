// Abrir arquivo numa aba nova também no iPhone (29/09/2026): a aba abre no
// toque, em branco, e só recebe o endereço quando a URL assinada chega.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbaBloqueada, abrirEmNovaAba } from '@/lib/abrir-arquivo';

const abaEmBranco = () => ({
  opener: {} as unknown,
  closed: false,
  location: { href: '' },
  close: vi.fn(),
  document: { title: '', body: { textContent: '' } },
});

afterEach(() => vi.restoreAllMocks());

describe('abrirEmNovaAba', () => {
  it('abre a aba antes de esperar a URL, corta o opener e aponta para o arquivo', async () => {
    const aba = abaEmBranco();
    const abrir = vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window);
    let entregar: (url: string) => void = () => {};
    const promessa = abrirEmNovaAba(() => new Promise<string>((r) => { entregar = r; }));
    // Ainda no toque: a aba já abriu, sem endereço.
    expect(abrir).toHaveBeenCalledWith('', '_blank');
    expect(aba.opener).toBeNull();
    expect(aba.document.body.textContent).toBe('Abrindo o arquivo…');
    entregar('https://assinada.test/arquivo.pdf');
    await promessa;
    expect(aba.location.href).toBe('https://assinada.test/arquivo.pdf');
  });

  it('se a URL falhar, fecha a aba em branco e devolve o erro', async () => {
    const aba = abaEmBranco();
    vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window);
    await expect(abrirEmNovaAba(() => Promise.reject(new Error('Object not found')))).rejects.toThrow('Object not found');
    expect(aba.close).toHaveBeenCalled();
  });

  it('sem aba (bloqueada de vez), devolve AbaBloqueada com a URL para um botão abrir', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const erro = await abrirEmNovaAba(() => Promise.resolve('https://assinada.test/x.pdf')).catch((e) => e);
    expect(erro).toBeInstanceOf(AbaBloqueada);
    expect((erro as AbaBloqueada).url).toBe('https://assinada.test/x.pdf');
  });

  it('a aba que a pessoa fechou antes de a URL chegar também conta como bloqueada', async () => {
    const aba = { ...abaEmBranco(), closed: true };
    vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window);
    await expect(abrirEmNovaAba(() => Promise.resolve('https://assinada.test/y.pdf'))).rejects.toBeInstanceOf(AbaBloqueada);
  });
});
