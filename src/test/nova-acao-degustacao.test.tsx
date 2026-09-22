// Formulário de nova ação num evento de degustação.
//
// Dois ajustes que vieram com os pacotes de degustação (22/09/2026):
//   1. "Resultado / próximo passo" é opcional: ninguém sabe o resultado de uma
//      ação que ainda não aconteceu. As outras colunas seguem obrigatórias.
//   2. Entrega depois do evento vira prazo NEGATIVO (o pós da degustação). Antes
//      o prazo era preso em 0 e a ação pulava para o dia do evento quando a
//      data dele mudava.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import NovaAcaoDialog from '@/components/NovaAcaoDialog';
import type { ColunaPersonalizada } from '@/lib/colunas-store';

const col = (p: Partial<ColunaPersonalizada>): ColunaPersonalizada => ({
  id: p.id ?? 'x', label: p.label ?? 'x', tipo: p.tipo ?? 'texto', opcoes: [], escopo: 'ambos', etapas: [],
  sort_order: 0, active: true, sistema: false, chave: null, suggested_event_id: null, operacao_tipo_key: null,
  pacote_categoria: null, pacote_subcategoria: null, evento_id: null, todas_etapas: true, ...p,
});

const O_QUE_FAZER = col({ id: 'n1', label: 'O que fazer', tipo: 'sistema', sistema: true, chave: 'what_to_do' });
const DIAS = col({ id: 'n2', label: 'Entrega', tipo: 'sistema', sistema: true, chave: 'dias' });
const DATA = col({ id: 'n3', label: 'Data de entrega', tipo: 'sistema', sistema: true, chave: 'data' });
const RESULTADO = col({
  id: 'r', label: 'Resultado / próximo passo', obrigatoria: false,
  pacote_categoria: 'relacionamento', pacote_subcategoria: 'Degustação individual',
});
const OBSERVACAO = col({ id: 'o', label: 'Observação do buffet' });

const abrir = (colunas: ColunaPersonalizada[], onAdicionar = vi.fn().mockResolvedValue(undefined)) => {
  render(
    <NovaAcaoDialog aberto onFechar={vi.fn()} bloco="Pós-degustação" colunas={colunas}
      dataDoEvento="2026-10-10" responsaveis={[]} onAdicionar={onAdicionar} />,
  );
  return onAdicionar;
};

describe('Nova ação na degustação', () => {
  it('adiciona sem o Resultado, que aparece marcado como opcional', async () => {
    const onAdicionar = abrir([O_QUE_FAZER, DIAS, RESULTADO]);
    expect(screen.getByText('(opcional)')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Ex.: Fotografar o cardápio finalizado'), { target: { value: 'Ligar para o casal' } });
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '-2' } });
    const botao = screen.getByRole('button', { name: 'Adicionar' });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    await waitFor(() => expect(onAdicionar).toHaveBeenCalledTimes(1));
    expect(onAdicionar.mock.calls[0][0]).toMatchObject({
      what_to_do: 'Ligar para o casal', days_to_delivery: -2, delivery_date: '2026-10-12', campos_extras: {},
    });
  });

  it('coluna sem a marca continua exigida', () => {
    abrir([O_QUE_FAZER, OBSERVACAO]);
    fireEvent.change(screen.getByPlaceholderText('Ex.: Fotografar o cardápio finalizado'), { target: { value: 'Ligar' } });
    expect(screen.getByRole('button', { name: 'Adicionar' })).toBeDisabled();
    expect(screen.getByText(/Falta preencher/)).toHaveTextContent('Observação do buffet');
  });

  it('entrega escolhida depois do evento vira prazo negativo, não zero', () => {
    abrir([O_QUE_FAZER, DIAS, DATA]);
    const data = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(data, { target: { value: '2026-10-15' } });
    expect(screen.getByPlaceholderText('30')).toHaveValue(-5);
  });

  it('prazo negativo digitado leva a data para depois do evento', () => {
    abrir([O_QUE_FAZER, DIAS, DATA]);
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '-1' } });
    expect(document.querySelector('input[type="date"]')).toHaveValue('2026-10-11');
  });
});
