import { beforeEach, describe, expect, it } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste, indiceGravado } from '@/cardapios/testes/catalogo-gravado';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { useLojaCardapio, type OpcoesDoComando } from './loja';

const estado = () => useLojaCardapio.getState();
const executar = (comando: Comando, opcoes?: OpcoesDoComando) => estado().executar(comando, indiceGravado(), opcoes);

describe('loja do cardápio aberto', () => {
  beforeEach(() => {
    estado().carregar(cardapioDeTeste(ALMOCO_TIPO_2));
  });

  it('junta num passo só do desfazer as alterações seguidas do mesmo campo', () => {
    for (const convidados of [1, 12, 120]) executar({ tipo: 'definirConvidados', convidados }, { grupo: 'convidados' });
    estado().encerrarGrupo();
    executar({ tipo: 'definirConvidados', convidados: 150 }, { grupo: 'convidados' });
    expect(estado().passado).toHaveLength(2);

    estado().desfazer();
    expect(estado().cardapio?.convidados).toBe(120);
    estado().desfazer();
    expect(estado().cardapio?.convidados).toBe(100);
    estado().refazer();
    expect(estado().cardapio?.convidados).toBe(120);
  });

  it('mudar de etapa não entra no desfazer, e desfazer mantém a etapa aberta', () => {
    executar({ tipo: 'definirConvidados', convidados: 80 });
    executar({ tipo: 'irParaEtapa', etapa: 4 }, { semHistorico: true });
    expect(estado().passado).toHaveLength(1);

    estado().desfazer();
    expect(estado().cardapio).toMatchObject({ convidados: 100, etapa: 4 });
    estado().refazer();
    expect(estado().cardapio).toMatchObject({ convidados: 80, etapa: 4 });
  });

  it('devolve o erro ao campo; o erro de uma ação vira mensagem da tela; nada muda', () => {
    const antes = estado().cardapio;
    expect(executar({ tipo: 'definirConvidados', convidados: 0 }, { grupo: 'convidados' })).toBe(
      'Informe o número de convidados (um número inteiro, a partir de 1)',
    );
    expect(estado().mensagem).toBeNull();

    const erro = executar({ tipo: 'removerSecao', secaoId: 'id-1' });
    expect(erro).toBe('As partes do formato não podem ser retiradas; troque o formato, se precisar');
    expect(estado().mensagem).toEqual({ tipo: 'erro', texto: erro });
    expect(estado().cardapio).toBe(antes);
    expect(estado().passado).toHaveLength(0);
  });

  it('mostra os avisos do comando até a próxima alteração', () => {
    executar({ tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' });
    executar({ tipo: 'escolherServico', servicoId: 'coffee-break' });
    expect(estado().mensagem).toEqual({ tipo: 'aviso', texto: 'As partes do cardápio anterior foram retiradas' });
    executar({ tipo: 'definirConvidados', convidados: 90 });
    expect(estado().mensagem).toBeNull();
  });

  it('uma alteração nova apaga o refazer', () => {
    executar({ tipo: 'definirConvidados', convidados: 80 });
    estado().desfazer();
    expect(estado().futuro).toHaveLength(1);
    executar({ tipo: 'definirConvidados', convidados: 90 });
    expect(estado().futuro).toHaveLength(0);
  });

  it('guarda os últimos 100 passos', () => {
    for (let convidados = 1; convidados <= 105; convidados += 1) executar({ tipo: 'definirConvidados', convidados });
    expect(estado().passado).toHaveLength(100);
    expect(estado().passado[0].convidados).toBe(5);
  });
});
