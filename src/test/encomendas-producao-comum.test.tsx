// As peças comuns das telas de produção do Regra+ (Ordem de produção, Lista de compras e Cozinha): os mesmos casos das
// peças de origem (adm/tarefas-comum.tsx e adm/estoque-comum.tsx), com o erro do servidor como ErroDasEncomendas.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { Janela, ListaDeErros, RodapeDaJanela, AvisoDeSucesso } from '@/encomendas/telas/producao/janela';
import { textoDoNumero } from '@/encomendas/telas/producao/janela-texto';
import { ListaDaBaixa, SeloDaTarefa, TabelaDaConferencia, Vazio, Visoes } from '@/encomendas/telas/producao/tarefas-comum';
import { TABELA, mensagemDaRegra, quantidadeDaEtapa, quantidadeDoIngrediente, rotuloDasUnidades, rotuloDoPedido } from '@/encomendas/telas/producao/regras-da-producao';

afterEach(cleanup);

describe('mensagemDaRegra', () => {
  it.each([400, 401, 403, 404, 409])('devolve a mensagem do servidor para o erro %i, escrita como as telas', (status) => {
    expect(mensagemDaRegra(new ErroDasEncomendas('falta no estoque.', status), 'Padrão.')).toBe('Falta no estoque.');
  });
  it('mantém os nomes digitados', () => {
    expect(mensagemDaRegra(new ErroDasEncomendas('falta de LEITE.', 409), 'Padrão.', ['LEITE'])).toBe('Falta de LEITE.');
  });
  it.each([0, 500])('devolve a padrão para o erro %i e para o que não é do servidor', (status) => {
    expect(mensagemDaRegra(new ErroDasEncomendas('Qualquer.', status), 'Padrão.')).toBe('Padrão.');
  });
  it('devolve a padrão para um erro comum', () => {
    expect(mensagemDaRegra(new Error('x'), 'Padrão.')).toBe('Padrão.');
    expect(mensagemDaRegra(undefined, 'Padrão.')).toBe('Padrão.');
  });
});

describe('textos e números', () => {
  it('escreve as quantidades como a origem', () => {
    expect(quantidadeDaEtapa(233.33, 'g')).toBe('233,3 g');
    expect(quantidadeDaEtapa(2, 'und')).toBe('2 und');
    expect(rotuloDasUnidades(1)).toBe('1 unidade');
    expect(rotuloDasUnidades(3)).toBe('3 unidades');
    expect(rotuloDoPedido(5400)).toBe('Pedido #5400');
    expect(quantidadeDoIngrediente(1.5, 'kg')).toBe('1,5 kg');
    expect(textoDoNumero(12.5)).toBe('12,5');
    expect(textoDoNumero(undefined)).toBe('');
    expect(TABELA.tabela).toBe('w-full text-sm');
  });
});

describe('Visoes', () => {
  it('marca a visão escolhida e avisa a troca', () => {
    const aoMudar = vi.fn();
    render(<Visoes rotulo="Ver por" opcoes={[{ id: 'pedido', nome: 'Por Pedido' }, { id: 'item', nome: 'Por Item' }]} valor="item" aoMudar={aoMudar} />);
    expect(screen.getByRole('button', { name: 'Por Item' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Por Pedido' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Por Pedido' }));
    expect(aoMudar).toHaveBeenCalledWith('pedido');
  });
});

describe('peças simples', () => {
  it('mostra o selo, o vazio e a baixa do estoque', () => {
    render(
      <>
        <SeloDaTarefa estado="Em Andamento" />
        <Vazio>Nada por aqui.</Vazio>
        <ListaDaBaixa linhas={[{ alvo: 'insumo', alvoId: 'i1', nome: 'Leite', unidade: 'ml', necessario: 150, baixado: 100, faltou: 50 }]} />
      </>,
    );
    expect(screen.getByText('Nada por aqui.')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Baixa do estoque' }).textContent).toContain('Baixado: 100 ml');
    expect(screen.getByRole('list', { name: 'Baixa do estoque' }).textContent).toContain('Faltou: 50 ml');
  });
  it('a conferência sem linhas avisa que a etapa não usa estoque', () => {
    render(<TabelaDaConferencia conferencia={{ linhas: [] } as never} titulo="Conferência" />);
    expect(screen.getByText('Esta etapa não usa itens do estoque.')).toBeTruthy();
  });
});

describe('Janela', () => {
  it('fecha no Cancelar e mostra a lista de erros e o aviso', () => {
    const aoFechar = vi.fn();
    render(
      <Janela titulo="Registrar entrada" aoFechar={aoFechar}>
        <form>
          <ListaDeErros erros={['Falta o valor.', 'Falta a data.']} />
          <AvisoDeSucesso>Entrada Salva.</AvisoDeSucesso>
          <RodapeDaJanela aoCancelar={aoFechar} acao="Salvar" />
        </form>
      </Janela>,
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Registrar entrada')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Falta o valor.');
    expect(screen.getByRole('alert').textContent).toContain('Falta a data.');
    expect(screen.getByRole('status').textContent).toBe('Entrada Salva.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(aoFechar).toHaveBeenCalledTimes(1);
  });
  it('não deixa espaço no DialogContent nem margem negativa no cabeçalho (sem rolagem lateral; o rodapé cobre o conteúdo)', () => {
    render(
      <Janela titulo="Registrar entrada" aoFechar={() => undefined}>
        <form className="px-6">
          <RodapeDaJanela aoCancelar={() => undefined} acao="Salvar" />
        </form>
      </Janela>,
    );
    const dialogo = screen.getByRole('dialog');
    expect(dialogo.className).toMatch(/(^| )p-0( |$)/);
    expect(dialogo.className).toMatch(/sm:p-0/);
    expect(dialogo.className).toMatch(/overflow-y-auto/);
    expect(dialogo.className).toMatch(/overflow-x-hidden/);
    expect(dialogo.className).toContain('max-h-[calc(100dvh-1.5rem)]');
    const cabecalho = screen.getByText('Registrar entrada').parentElement as HTMLElement;
    expect(cabecalho.className).toMatch(/(^| )mx-0( |$)/);
    expect(cabecalho.className).toMatch(/sm:mx-0/);
    expect(cabecalho.className).toMatch(/sm:mt-0/);
    expect(cabecalho.className).toMatch(/sm:top-0/);
    const rodape = screen.getByRole('button', { name: 'Cancelar' }).parentElement as HTMLElement;
    expect(rodape.className).toMatch(/sticky bottom-0/);
    expect(rodape.className).toMatch(/-mx-6/);
  });
  it('sem erros, a lista não aparece', () => {
    render(<ListaDeErros erros={[]} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
