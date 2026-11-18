import { describe, expect, it } from 'vitest';
import { atribuicaoLida, perguntaVeiculo, rotuloDaAtribuicao, usaVeiculo } from '@/encomendas/dominio/atribuicao';
import { entregadoresLidos, errosDoEntregador, temErros, type Entregador } from '@/encomendas/dominio/entregadores';
import type { ContaDaEquipe } from '@/encomendas/dominio/usuarios';
import { veiculosDoTipo, type Veiculo } from '@/encomendas/dominio/veiculos';

const conta = (id: string, perfil: ContaDaEquipe['perfil'] = 'entregador', ativo = true): ContaDaEquipe => ({
  id,
  nome: `Pessoa ${id}`,
  contato: '(11) 91234-5678',
  login: `${id}@equipe.com`,
  perfil,
  ativo,
  criadoEm: '2026-10-01T10:00:00.000Z',
});

describe('cadastro dos entregadores', () => {
  it('as regras: nome, pelo menos um telefone com DDD, da loja ou particular; o acesso segue as regras da conta', () => {
    const certo = { nome: 'Lia', telefones: ['(11) 95555-4444', ''], vinculo: 'particular' as const };
    expect(temErros(errosDoEntregador(certo, []))).toBe(false);
    expect(errosDoEntregador({ ...certo, nome: ' ', telefones: [''] }, [])).toMatchObject({ nome: 'Informe o nome.', telefones: 'Informe pelo menos um telefone com DDD.' });
    expect(errosDoEntregador({ ...certo, telefones: ['(11) 9555', '(11) 95555-4444'] }, []).porTelefone).toEqual(['Telefone com DDD.', undefined]);
    expect(errosDoEntregador({ ...certo, tipoDeVeiculo: 'bicicleta' }, []).tipoDeVeiculo).toBe('Escolha moto ou carro.');
    // acesso: login sem repetir e senha na primeira vez; depois, em branco continua
    expect(errosDoEntregador({ ...certo, login: 'a@equipe.com', senha: 'segredo1' }, [conta('a')]).login).toBe('Já existe um acesso com esse e-mail.');
    expect(errosDoEntregador({ ...certo, login: 'lia@equipe.com' }, []).senha).toBe('Use pelo menos 6 caracteres.');
    expect(temErros(errosDoEntregador({ ...certo, login: 'a@equipe.com' }, [conta('a')], 'a'))).toBe(false);
    expect(errosDoEntregador({ ...certo, login: '' }, [conta('a')], 'a').login).toMatch(/desative o entregador/);
  });

  it('a conta de entregador sem cadastro vira um entregador com o id da conta; a ligada a um cadastro não repete; a da cozinha não entra', () => {
    const guardado: Entregador = { id: 'e1', nome: 'Paulo', telefones: ['(11) 95555-4444'], vinculo: 'buffet', tipoDeVeiculo: 'moto', ativo: true, contaId: 'c1', criadoEm: '' };
    const lidos = entregadoresLidos([guardado], [conta('c1'), conta('c2', 'entregador', false), conta('c3', 'cozinha')]);
    expect(lidos.map((e) => [e.id, e.login, e.ativo])).toEqual([
      ['e1', 'c1@equipe.com', true],
      ['c2', 'c2@equipe.com', false],
    ]);
    expect(lidos[1]).toMatchObject({ contaId: 'c2', vinculo: 'particular', telefones: ['(11) 91234-5678'] });
  });
});

describe('atribuição: duas modalidades, e as de antes lidas no formato de hoje', () => {
  const veiculos: Veiculo[] = [
    { id: 'v1', tipo: 'moto', nome: 'CG', placa: 'ABC1D23', motorista: '', whatsappMotorista: '' },
    { id: 'v2', tipo: 'carro', nome: 'Fiorino', placa: '', motorista: '', whatsappMotorista: '' },
    { id: 'v3', nome: 'Kombi', placa: '', motorista: '', whatsappMotorista: '' },
  ];
  const entregadores = [{ id: 'e1', nome: 'Paulo', ativo: true }];

  it('o carro e a moto do buffet viram Entregador particular com o tipo; a de hoje fica igual', () => {
    expect(atribuicaoLida({ modalidade: 'carro' })).toEqual({ modalidade: 'entregador', tipoDeVeiculo: 'carro' });
    expect(atribuicaoLida({ modalidade: 'aplicativo', aplicativo: 'Uber' })).toEqual({ modalidade: 'aplicativo', aplicativo: 'Uber' });
    expect(atribuicaoLida(undefined)).toBeUndefined();
  });

  it('o texto de quem leva: entregador, tipo e veículo; serviço de entrega com o nome e as observações', () => {
    expect(rotuloDaAtribuicao({ atribuicao: { modalidade: 'entregador', entregadorId: 'e1', tipoDeVeiculo: 'moto' }, veiculoId: 'v1' }, veiculos, entregadores)).toBe(
      'Entregador particular · Paulo · Moto · CG · ABC1D23',
    );
    expect(rotuloDaAtribuicao({ atribuicao: { modalidade: 'moto' }, veiculoId: 'v1' }, veiculos, entregadores)).toBe('Entregador particular · Moto · CG · ABC1D23');
    expect(rotuloDaAtribuicao({ atribuicao: { modalidade: 'entregador', entregadorId: 'sumiu' } }, veiculos, entregadores)).toBe('Entregador particular · Entregador removido');
    expect(rotuloDaAtribuicao({ atribuicao: { modalidade: 'aplicativo', aplicativo: '99', observacoes: 'Código 1' } }, veiculos, entregadores)).toBe('Serviço de entrega · 99 · Código 1');
    expect(rotuloDaAtribuicao({ veiculoId: 'v1' }, veiculos, entregadores)).toBeNull();
  });

  it('o veículo: o cartão mostra sem atribuição e no Entregador particular; "Em transporte" só pergunta como antes', () => {
    expect(usaVeiculo(undefined)).toBe(true);
    expect(usaVeiculo({ modalidade: 'entregador', entregadorId: 'e1' })).toBe(true);
    expect(usaVeiculo({ modalidade: 'aplicativo', aplicativo: 'Uber' })).toBe(false);
    expect(perguntaVeiculo(undefined)).toBe(true);
    expect(perguntaVeiculo({ modalidade: 'carro' })).toBe(true);
    expect(perguntaVeiculo({ modalidade: 'entregador', entregadorId: 'e1', tipoDeVeiculo: 'moto' })).toBe(false);
    // o veículo sem tipo não serve para nenhum até ganhar o tipo (sem adivinhar)
    expect(veiculosDoTipo(veiculos, 'moto').map((v) => v.id)).toEqual(['v1']);
    expect(veiculosDoTipo(veiculos, 'carro').map((v) => v.id)).toEqual(['v2']);
    // sem tipo escolhido (o pedido de antes), todos, como antes
    expect(veiculosDoTipo(veiculos, undefined)).toHaveLength(3);
  });
});
