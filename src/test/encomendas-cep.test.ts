import { describe, expect, it, vi } from 'vitest';
import { buscarCep } from '@/encomendas/dados/cep';

const resposta = (corpo: unknown, ok = true) => vi.fn().mockResolvedValue({ ok, json: async () => corpo });

describe('buscarCep (ViaCEP)', () => {
  it('pede ao ViaCEP só com os números e devolve endereço, bairro, cidade e UF', async () => {
    const f = resposta({ cep: '01001-000', logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' });
    expect(await buscarCep('01001-000', f)).toEqual({ logradouro: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' });
    expect(f).toHaveBeenCalledWith('https://viacep.com.br/ws/01001000/json/');
  });

  it('usa o fetch do navegador quando nenhum é passado', async () => {
    const f = resposta({ logradouro: 'Rua A', bairro: 'B', localidade: 'C', uf: 'RJ' });
    vi.stubGlobal('fetch', f);
    expect(await buscarCep('20000000')).toEqual({ logradouro: 'Rua A', bairro: 'B', cidade: 'C', uf: 'RJ' });
  });

  it('CEP inexistente, falha de rede, resposta ruim ou CEP incompleto: null', async () => {
    expect(await buscarCep('99999999', resposta({ erro: true }))).toBeNull();
    expect(await buscarCep('99999999', resposta({ erro: 'true' }))).toBeNull();
    expect(await buscarCep('01001000', vi.fn().mockRejectedValue(new TypeError('rede')))).toBeNull();
    expect(await buscarCep('01001000', resposta({}, false))).toBeNull();
    const f = resposta({});
    expect(await buscarCep('0100', f)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('UF desconhecida fica vazia', async () => {
    expect((await buscarCep('01001000', resposta({ logradouro: '', bairro: '', localidade: 'X', uf: 'ZZ' })))?.uf).toBe('');
  });
});
