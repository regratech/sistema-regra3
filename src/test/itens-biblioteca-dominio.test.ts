// Biblioteca da Regra 3: quem está atrás da biblioteca e o "antes → depois" de cada tipo.
import { describe, it, expect } from 'vitest';
import {
  PREFIXO_DA_FOTO_COPIADA, contarAtualizados, custoDoAcervoEhDoBuffet, custoEhDoBuffet, diferencasDaFicha, diferencasDoAcervo, diferencasDoItem,
  dependenciasQueVemJunto, estaAtualizadoNaRegra3, fotoMudouNaRegra3, fotoVeioDaRegra3, mudancaDosComponentes, nomeDaFotoCopiada,
  textoDaCopia, textoDasDependencias, textoDasFotosQueFalharam, textoDosEscolhidos, type Versionado,
} from '@/itens/dominio/biblioteca';
import type { ItemComprado } from '@/itens/dominio/itens';
import type { ItemDeAcervo } from '@/itens/dominio/acervo';
import type { ComponenteDaFicha, FichaTecnica } from '@/itens/dominio/fichas';

const v = (id: string, versao: number, origem_id: string | null = null, origem_versao: number | null = null): Versionado => ({
  id, versao, origem_id, origem_versao,
});

const item = (p: Partial<ItemComprado>): ItemComprado => ({
  id: 'i', empresa_id: 'buffet', tipo: 'alimento', codigo: null, nome: 'Arroz', categoria: 'Grãos', subcategoria: null,
  unidade: 'kg', fc: 1, tipo_embalagem: 'pacote', preco_embalagem: 8, quantidade_embalagem: 5, preco_base_fonte: null,
  preco_base_data: null, marca: null, codigo_barras: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: '2026-11-30T00:00:00Z', atualizado_em: '2026-11-30T00:00:00Z',
  ...p,
});

const material = (p: Partial<ItemDeAcervo>): ItemDeAcervo => ({
  id: 'a', empresa_id: 'buffet', nome: 'Prato', subcategoria: 'Pratos', preco_compra: 10, fator_locacao_pct: 15,
  cor: null, material: null, medidas: null, diametro_cm: null, volume_l: null, quantidade: null, foto_caminho: null,
  preco_base_fonte: null, preco_base_data: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: '2026-11-30T00:00:00Z', atualizado_em: '2026-11-30T00:00:00Z',
  ...p,
});

const ficha = (p: Partial<FichaTecnica>): FichaTecnica => ({
  id: 'f', empresa_id: 'buffet', tipo: 'preparo', nome: 'Molho', categoria: 'Molhos', descricao: null,
  rendimento_quantidade: 1, rendimento_unidade: 'kg', porcao_quantidade: null, fator_correcao: 1, passos: [],
  observacoes: null, estimada: false, ativo: true, custo_informado: null,
  versao: 1, origem_id: null, origem_versao: null, criado_em: '2026-11-30T00:00:00Z', atualizado_em: '2026-11-30T00:00:00Z',
  ...p,
});

describe('quem está atrás da biblioteca', () => {
  const biblioteca = new Map([['b1', v('b1', 2)], ['b2', v('b2', 1)]]);
  it('versão da cópia menor que a da biblioteca: atualizado', () => {
    expect(estaAtualizadoNaRegra3(v('m', 1, 'b1', 1), biblioteca)).toBe(true);
  });
  it('versão igual: não', () => {
    expect(estaAtualizadoNaRegra3(v('m', 1, 'b2', 1), biblioteca)).toBe(false);
  });
  it('sem origem, ou origem fora do mapa: não', () => {
    expect(estaAtualizadoNaRegra3(v('m', 1), biblioteca)).toBe(false);
    expect(estaAtualizadoNaRegra3(v('m', 1, 'sumiu', 1), biblioteca)).toBe(false);
  });
  it('origem_versao nula (cópia antiga) conta como atrás', () => {
    expect(estaAtualizadoNaRegra3(v('m', 1, 'b2', null), biblioteca)).toBe(true);
  });
  it('conta só os atualizados', () => {
    expect(contarAtualizados([v('x', 1, 'b1', 1), v('y', 1, 'b2', 1), v('z', 1)], biblioteca)).toBe(1);
  });
});

describe('o que mudou no item', () => {
  it('lista só o que mudou', () => {
    const d = diferencasDoItem(item({ nome: 'Arroz' }), item({ nome: 'Arroz agulhinha' }));
    expect(d).toEqual([{ campo: 'nome', rotulo: 'Nome', antes: 'Arroz', depois: 'Arroz agulhinha', grupo: 'geral' }]);
    expect(diferencasDoItem(item({}), item({}))).toEqual([]);
  });
  it('nunca observações nem ativo', () => {
    expect(diferencasDoItem(item({ observacoes: 'a', ativo: true }), item({ observacoes: 'b', ativo: false }))).toEqual([]);
  });
  it('preço, embalagem e unidade são do grupo custo, em pt-BR', () => {
    const d = diferencasDoItem(
      item({ preco_embalagem: 8, quantidade_embalagem: 5, unidade: 'kg' }),
      item({ preco_embalagem: 9.5, quantidade_embalagem: 395, unidade: 'g' }),
    );
    const por = Object.fromEntries(d.map((x) => [x.campo, x]));
    expect(por.preco_embalagem).toMatchObject({ rotulo: 'Preço da embalagem', antes: 'R$ 8,00', depois: 'R$ 9,50', grupo: 'custo' });
    expect(por.quantidade_embalagem).toMatchObject({ rotulo: 'Embalagem', antes: '5 kg', depois: '395 g', grupo: 'custo' });
    expect(por.unidade).toMatchObject({ rotulo: 'Unidade', antes: 'kg', depois: 'g', grupo: 'custo' });
  });
  it('vazio vira traço', () => {
    const d = diferencasDoItem(item({ marca: null }), item({ marca: 'Tio João' }));
    expect(d).toEqual([{ campo: 'marca', rotulo: 'Marca', antes: '—', depois: 'Tio João', grupo: 'geral' }]);
  });
});

describe('o que mudou no material', () => {
  it('nunca quantidade, fator de locação nem observações', () => {
    expect(diferencasDoAcervo(
      material({ quantidade: 1, fator_locacao_pct: 10, observacoes: 'a' }),
      material({ quantidade: 9, fator_locacao_pct: 20, observacoes: 'b' }),
    )).toEqual([]);
  });
  it('preço de compra é custo', () => {
    expect(diferencasDoAcervo(material({ preco_compra: 10 }), material({ preco_compra: 12.5 }))).toEqual([
      { campo: 'preco_compra', rotulo: 'Preço de compra', antes: 'R$ 10,00', depois: 'R$ 12,50', grupo: 'custo' },
    ]);
  });
  it('medidas físicas com unidade', () => {
    const d = diferencasDoAcervo(material({ diametro_cm: 20 }), material({ diametro_cm: 27, volume_l: 1.5 }));
    expect(d.map((x) => [x.campo, x.antes, x.depois])).toEqual([['diametro_cm', '20 cm', '27 cm'], ['volume_l', '—', '1,5 L']]);
  });
  it('foto: só aparece quando a do buffet veio da Regra 3 e a biblioteca trocou', () => {
    const lib = material({ foto_caminho: 'regra3/def.webp' });
    expect(diferencasDoAcervo(material({ foto_caminho: 'emp1/r3-abc.webp' }), lib).map((x) => x.grupo)).toEqual(['foto']);
    // foto que o buffet subiu: nunca
    expect(diferencasDoAcervo(material({ foto_caminho: 'emp1/xyz.jpg' }), lib)).toEqual([]);
    // mesma foto: nada
    expect(diferencasDoAcervo(material({ foto_caminho: 'emp1/r3-def.webp' }), lib)).toEqual([]);
  });
  it('foto: biblioteca tem e o buffet não; biblioteca tirou e a do buffet veio dela', () => {
    expect(diferencasDoAcervo(material({ foto_caminho: null }), material({ foto_caminho: 'regra3/a.webp' }))).toHaveLength(1);
    const tirou = diferencasDoAcervo(material({ foto_caminho: 'emp1/r3-a.webp' }), material({ foto_caminho: null }));
    expect(tirou).toEqual([{ campo: 'foto_caminho', rotulo: 'Foto', antes: 'Foto da Regra 3', depois: 'Sem foto', grupo: 'foto' }]);
    expect(diferencasDoAcervo(material({ foto_caminho: 'emp1/meu.jpg' }), material({ foto_caminho: null }))).toEqual([]);
  });
});

describe('o que mudou na ficha', () => {
  it('campos da ficha, sem observações nem ativo', () => {
    const d = diferencasDaFicha(
      ficha({ nome: 'Molho', rendimento_quantidade: 1, passos: ['a'], observacoes: 'x', ativo: true, estimada: false }),
      ficha({ nome: 'Molho branco', rendimento_quantidade: 2, passos: ['a', 'b'], observacoes: 'y', ativo: false, estimada: true }),
    );
    expect(d.map((x) => x.campo)).toEqual(['nome', 'rendimento_quantidade', 'passos', 'estimada']);
    expect(d.find((x) => x.campo === 'estimada')).toMatchObject({ antes: 'não', depois: 'sim' });
    expect(d.every((x) => x.grupo === 'geral')).toBe(true);
  });
});

describe('os componentes da ficha', () => {
  const c = (
    id: string, item_id: string | null, preparo_id: string | null, quantidade: number, unidade: ComponenteDaFicha['unidade'] = 'kg',
  ): ComponenteDaFicha => ({ id, ficha_id: 'f', ordem: 1, item_id, preparo_id, quantidade, unidade });
  const nomes: Record<string, string> = { m1: 'Farinha', m2: 'Leite', m3: 'Ovo', b1: 'Farinha', b2: 'Leite', b3: 'Ovo', b4: 'Manteiga' };
  // a linha do buffet aponta para a cópia (m*); a origem da cópia é a da biblioteca (b*)
  const nomeDe = (x: ComponenteDaFicha) => nomes[x.item_id ?? x.preparo_id ?? ''] ?? '?';
  const origemDe = (x: ComponenteDaFicha) => (x.item_id ?? x.preparo_id)?.replace('m', 'b') ?? null;

  it('compara pela origem: entra, sai, muda', () => {
    const meus = [c('1', 'm1', null, 1), c('2', 'm2', null, 2), c('3', 'm3', null, 3)];
    const bib = [c('4', 'b1', null, 1), c('5', 'b2', null, 5), c('6', 'b4', null, 1)];
    expect(mudancaDosComponentes(meus, bib, nomeDe, origemDe)).toEqual({ entram: ['Manteiga'], saem: ['Ovo'], mudam: ['Leite'] });
  });
  it('mudar só a unidade também é mudança', () => {
    expect(mudancaDosComponentes([c('1', 'm1', null, 1, 'kg')], [c('2', 'b1', null, 1, 'g')], nomeDe, origemDe).mudam).toEqual(['Farinha']);
  });
  it('igual: nada', () => {
    expect(mudancaDosComponentes([c('1', 'm1', null, 1)], [c('2', 'b1', null, 1)], nomeDe, origemDe)).toEqual({ entram: [], saem: [], mudam: [] });
  });
  it('linha do buffet sem origem sai', () => {
    const r = mudancaDosComponentes([c('1', 'zz', null, 1)], [], () => 'Meu', () => null);
    expect(r.saem).toEqual(['Meu']);
  });
});

describe('o custo é do buffet?', () => {
  it('preço com fonte: não; sem preço: não; preço sem fonte: sim', () => {
    expect(custoEhDoBuffet({ preco_embalagem: 8, preco_base_fonte: 'Regra 3' })).toBe(false);
    expect(custoEhDoBuffet({ preco_embalagem: null, preco_base_fonte: null })).toBe(false);
    expect(custoEhDoBuffet({ preco_embalagem: 8, preco_base_fonte: null })).toBe(true);
  });
  it('igual ao banco: só o preço e a fonte contam, a embalagem não', () => {
    // O banco olha `preco_embalagem is null` e `preco_base_fonte is not null`; preço por unidade não entra.
    expect(custoEhDoBuffet({ preco_embalagem: 0, preco_base_fonte: null })).toBe(true);
    // Fonte vazia não é nula: para o banco o preço é de base.
    expect(custoEhDoBuffet({ preco_embalagem: 8, preco_base_fonte: '' })).toBe(false);
  });
  it('no acervo: preço de compra sem fonte é do buffet', () => {
    expect(custoDoAcervoEhDoBuffet({ preco_compra: 30, preco_base_fonte: null })).toBe(true);
    expect(custoDoAcervoEhDoBuffet({ preco_compra: 0, preco_base_fonte: null })).toBe(true);
    expect(custoDoAcervoEhDoBuffet({ preco_compra: 30, preco_base_fonte: 'Regra 3' })).toBe(false);
    expect(custoDoAcervoEhDoBuffet({ preco_compra: null, preco_base_fonte: null })).toBe(false);
  });
});

describe('a foto copiada da Regra 3', () => {
  it('o nome da cópia', () => {
    expect(PREFIXO_DA_FOTO_COPIADA).toBe('r3-');
    expect(nomeDaFotoCopiada('regra3/abc.webp', 'emp1')).toBe('emp1/r3-abc.webp');
  });
  it('veio da Regra 3: nula ou r3-', () => {
    expect(fotoVeioDaRegra3('emp1/r3-abc.webp')).toBe(true);
    expect(fotoVeioDaRegra3(null)).toBe(true);
    expect(fotoVeioDaRegra3('emp1/xyz.jpg')).toBe(false);
  });
  it('mudou na Regra 3', () => {
    expect(fotoMudouNaRegra3('emp1/r3-abc.webp', 'regra3/abc.webp')).toBe(false);
    expect(fotoMudouNaRegra3('emp1/r3-abc.webp', 'regra3/def.webp')).toBe(true);
    expect(fotoMudouNaRegra3(null, 'regra3/def.webp')).toBe(true);
    expect(fotoMudouNaRegra3('emp1/r3-abc.webp', null)).toBe(true);
    expect(fotoMudouNaRegra3(null, null)).toBe(false);
  });
});

describe('o que vem junto ao copiar uma ficha', () => {
  let seq = 0;
  const linha = (ficha_id: string, p: Partial<ComponenteDaFicha>): ComponenteDaFicha => ({
    id: `c${++seq}`, ficha_id, ordem: seq, item_id: null, preparo_id: null, quantidade: 1, unidade: 'kg', ...p,
  });
  // Risoto usa arroz, leite e o caldo; o caldo usa cebola e o tempero; o tempero usa sal e cebola.
  const fichas = new Map<string, FichaTecnica>([
    ['risoto', ficha({ id: 'risoto', empresa_id: null, tipo: 'prato', nome: 'Risoto' })],
    ['caldo', ficha({ id: 'caldo', empresa_id: null, nome: 'Caldo' })],
    ['tempero', ficha({ id: 'tempero', empresa_id: null, nome: 'Tempero' })],
    ['bolo', ficha({ id: 'bolo', empresa_id: null, tipo: 'prato', nome: 'Bolo' })],
  ]);
  const componentes: ComponenteDaFicha[] = [
    linha('risoto', { item_id: 'arroz' }),
    linha('risoto', { item_id: 'leite' }),
    linha('risoto', { preparo_id: 'caldo' }),
    linha('caldo', { item_id: 'cebola' }),
    linha('caldo', { preparo_id: 'tempero' }),
    linha('tempero', { item_id: 'sal' }),
    linha('tempero', { item_id: 'cebola' }),
    linha('bolo', { item_id: 'leite' }),
    linha('bolo', { item_id: 'farinha' }),
  ];
  const nada = new Set<string>();

  it('desce pelos preparos dentro de preparos e conta cada um uma vez', () => {
    expect(dependenciasQueVemJunto(['risoto'], componentes, fichas, nada, nada)).toEqual({ itens: 4, preparos: 2 });
  });

  it('o que o buffet já tem não conta; o preparo que ele já tem não traz o que está dentro', () => {
    const origens = new Set(['arroz', 'caldo']);
    expect(dependenciasQueVemJunto(['risoto'], componentes, fichas, origens, nada)).toEqual({ itens: 1, preparos: 0 });
  });

  it('o que já está selecionado não conta (mas o que ele usa, sim)', () => {
    const selecionados = new Set(['risoto', 'leite', 'caldo']);
    expect(dependenciasQueVemJunto(['risoto', 'caldo'], componentes, fichas, nada, selecionados))
      .toEqual({ itens: 3, preparos: 1 });
  });

  it('duas fichas que usam o mesmo item contam o item uma vez', () => {
    expect(dependenciasQueVemJunto(['risoto', 'bolo'], componentes, fichas, nada, nada)).toEqual({ itens: 5, preparos: 2 });
  });

  it('termina com ciclo (preparo que usa ele mesmo)', () => {
    const comCiclo = [...componentes, linha('tempero', { preparo_id: 'caldo' })];
    expect(dependenciasQueVemJunto(['risoto'], comCiclo, fichas, nada, nada)).toEqual({ itens: 4, preparos: 2 });
  });

  it('preparo que não está na biblioteca não conta', () => {
    const solto = [linha('bolo2', { preparo_id: 'sumiu' }), linha('bolo2', { item_id: 'ovo' })];
    expect(dependenciasQueVemJunto(['bolo2'], solto, fichas, nada, nada)).toEqual({ itens: 1, preparos: 0 });
  });
});

describe('os textos da cópia', () => {
  it('o que vem junto', () => {
    expect(textoDasDependencias({ itens: 9, preparos: 1 })).toBe('9 itens e 1 preparo');
    expect(textoDasDependencias({ itens: 1, preparos: 0 })).toBe('1 item');
    expect(textoDasDependencias({ itens: 0, preparos: 2 })).toBe('2 preparos');
    expect(textoDasDependencias({ itens: 0, preparos: 0 })).toBe('');
  });

  it('o resultado', () => {
    expect(textoDaCopia({ copiados: 2, ja_tinha: 0, junto: 0 })).toBe('Copiados: 2');
    expect(textoDaCopia({ copiados: 3, ja_tinha: 0, junto: 2 })).toBe('Copiados: 3 (2 que vieram junto)');
    expect(textoDaCopia({ copiados: 2, ja_tinha: 0, junto: 1 })).toBe('Copiados: 2 (1 que veio junto)');
    expect(textoDaCopia({ copiados: 1, ja_tinha: 2, junto: 0 })).toBe('Copiados: 1 · 2 já estavam no seu cadastro');
    expect(textoDaCopia({ copiados: 4, ja_tinha: 1, junto: 3 }))
      .toBe('Copiados: 4 (3 que vieram junto) · 1 já estava no seu cadastro');
  });

  it('as fotos que não vieram', () => {
    expect(textoDasFotosQueFalharam(1)).toBe('1 foto não veio; dá para enviar pelo material.');
    expect(textoDasFotosQueFalharam(3)).toBe('3 fotos não vieram; dá para enviar pelo material.');
  });
});

describe('os escolhidos, por tipo', () => {
  it('na ordem das listas, com singular e plural', () => {
    expect(textoDosEscolhidos({ alimento: 3, prato: 1, acervo: 2 })).toBe('3 alimentos, 2 materiais, 1 ficha');
    expect(textoDosEscolhidos({ bebida: 1, suprimento: 2, preparo: 1 })).toBe('1 bebida, 2 suprimentos, 1 preparo');
    expect(textoDosEscolhidos({ alimento: 1, acervo: 1, preparo: 2, prato: 2 })).toBe('1 alimento, 1 material, 2 preparos, 2 fichas');
    expect(textoDosEscolhidos({})).toBe('');
  });
});
