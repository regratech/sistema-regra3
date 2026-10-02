// O funil em lista (pedido do dono, 28/09/2026): a tabela ordena pelas
// colunas, a linha abre o negócio e a etapa troca pela própria linha.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import ListaDoFunil, { type ProximoDaLista } from '@/components/crm/ListaDoFunil';
import type { Lead } from '@/lib/crm';

const HOJE = new Date().toISOString();
const DIAS_ATRAS = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

function lead(p: Partial<Lead> & { id: string }): Lead {
  return {
    empresa_id: 'emp-1', cliente_id: 'cli-' + p.id, tipo_evento_id: null, etapa_funil: 'novo',
    titulo: null, data_desejada: null, pax_estimado: null, valor_estimado: null,
    responsavel_usuario_id: null, local_evento: null, observacoes: null, motivo_perda: null,
    motivo_perda_outro: null, tipo_evento_outro: null, ordem: 0,
    etapa_alterada_em: HOJE, criado_em: HOJE, atualizado_em: HOJE, cliente: null,
    ...p,
  };
}

const LEADS: Lead[] = [
  lead({ id: 'a', titulo: 'Casamento Ana', etapa_funil: 'negociacao', data_desejada: '2027-03-10', valor_estimado: 30000,
    cliente: { id: 'c1', nome: 'Ana Souza', telefone: null, origem: null } }),
  lead({ id: 'b', titulo: 'Festa Bruno', etapa_funil: 'novo', data_desejada: '2026-12-01', valor_estimado: 8000, pax_estimado: 80 }),
  lead({ id: 'c', titulo: 'Coquetel Clara', etapa_funil: 'novo', data_desejada: '2026-11-05', valor_estimado: null,
    etapa_alterada_em: DIAS_ATRAS(20) }),
  lead({ id: 'd', titulo: 'Bodas Dora', etapa_funil: 'fechado', data_desejada: '2027-01-20', valor_estimado: 50000 }),
];

function montar(extra: Partial<Parameters<typeof ListaDoFunil>[0]> = {}) {
  const onAbrir = vi.fn();
  const onMudarEtapa = vi.fn();
  render(
    <ListaDoFunil
      leads={LEADS}
      proximos={new Map<string, ProximoDaLista>()}
      buffetDe={() => null}
      diasAlerta={7}
      podeEditar
      onAbrir={onAbrir}
      onMudarEtapa={onMudarEtapa}
      {...extra}
    />,
  );
  return { onAbrir, onMudarEtapa };
}

/** Os títulos na ordem em que as linhas aparecem. */
const ordemNaTela = () =>
  screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByText(/Casamento|Festa|Coquetel|Bodas/)[0].textContent);

const cabecalho = (nome: string) => screen.getByRole('button', { name: new RegExp(`^${nome}`, 'i') });

describe('ListaDoFunil', () => {
  it('abre na ordem do funil, e na mesma etapa o evento mais próximo vem primeiro', () => {
    montar();
    expect(ordemNaTela()).toEqual(['Coquetel Clara', 'Festa Bruno', 'Casamento Ana', 'Bodas Dora']);
  });

  it('o cabeçalho ordena pela coluna e o segundo clique inverte', () => {
    montar();
    fireEvent.click(cabecalho('Valor'));
    // Sem valor vai para o fim nos dois sentidos.
    expect(ordemNaTela()).toEqual(['Festa Bruno', 'Casamento Ana', 'Bodas Dora', 'Coquetel Clara']);
    fireEvent.click(cabecalho('Valor'));
    expect(ordemNaTela()).toEqual(['Bodas Dora', 'Casamento Ana', 'Festa Bruno', 'Coquetel Clara']);
    fireEvent.click(cabecalho('Negócio'));
    expect(ordemNaTela()).toEqual(['Bodas Dora', 'Casamento Ana', 'Coquetel Clara', 'Festa Bruno']);
  });

  it('mostra cliente, data, convidados e valor do negócio', () => {
    montar();
    const linha = screen.getAllByRole('row').find((r) => r.textContent?.includes('Casamento Ana'))!;
    expect(within(linha).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(linha).getAllByText('10/03/2027').length).toBeGreaterThan(0);
    expect(within(linha).getAllByText('R$ 30.000,00').length).toBeGreaterThan(0);
    const bruno = screen.getAllByRole('row').find((r) => r.textContent?.includes('Festa Bruno'))!;
    expect(within(bruno).getByText('80 convidados')).toBeInTheDocument();
  });

  it('clicar na linha abre o negócio', () => {
    const { onAbrir } = montar();
    fireEvent.click(screen.getByText('Festa Bruno'));
    expect(onAbrir).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
  });

  it('a etapa troca pela linha, sem abrir o negócio, um passo por vez', () => {
    const { onAbrir, onMudarEtapa } = montar();
    const [gatilho] = screen.getAllByRole('button', { name: 'Etapa: Negociação. Trocar a etapa' });
    fireEvent.click(gatilho);
    expect(onAbrir).not.toHaveBeenCalled();
    fireEvent.keyDown(gatilho, { key: 'Enter' });
    const menu = screen.getByRole('menu');
    // Só a seguinte, as anteriores (a degustação é opcional) e o Perdido.
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Fechado', 'Degustação ou visita', 'Qualificado', 'Marcar como perdido',
    ]);
    expect(within(menu).getByText('Avançar para')).toBeInTheDocument();
    expect(within(menu).getByText('Voltar para')).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Novo lead' })).toBeNull();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Fechado' }));
    expect(onMudarEtapa).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 'fechado');
    expect(onAbrir).not.toHaveBeenCalled();
  });

  it('de Novo lead só vai para Cardápio e orçamento ou Perdido', () => {
    const { onMudarEtapa } = montar();
    const [gatilho] = screen.getAllByRole('button', { name: 'Etapa: Novo lead. Trocar a etapa' });
    fireEvent.keyDown(gatilho, { key: 'Enter' });
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Cardápio e orçamento', 'Marcar como perdido',
    ]);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Marcar como perdido' }));
    expect(onMudarEtapa).toHaveBeenCalledWith(expect.anything(), 'perdido');
  });

  it('o negócio perdido reabre onde estava quando foi perdido', () => {
    const perdido = lead({ id: 'p', titulo: 'Bodas Perdidas', etapa_funil: 'perdido' });
    const { onMudarEtapa } = montar({ leads: [perdido], voltas: new Map([['p', 'visita']]) });
    const [gatilho] = screen.getAllByRole('button', { name: 'Etapa: Perdido. Trocar a etapa' });
    fireEvent.keyDown(gatilho, { key: 'Enter' });
    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('Reabrir em')).toBeInTheDocument();
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Degustação ou visita']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Degustação ou visita' }));
    expect(onMudarEtapa).toHaveBeenCalledWith(expect.objectContaining({ id: 'p' }), 'visita');
  });

  it('quem só lê vê a etapa, mas não tem o menu para trocar', () => {
    montar({ podeEditar: false });
    expect(screen.queryAllByRole('button', { name: /Trocar a etapa/ })).toHaveLength(0);
    expect(screen.getAllByText('Negociação').length).toBeGreaterThan(0);
  });

  it('parado há mais dias que o alerta acende em terracota', () => {
    montar();
    const clara = screen.getAllByRole('row').find((r) => r.textContent?.includes('Coquetel Clara'))!;
    const [dias] = within(clara).getAllByTitle('Parado há 20 dia(s) nesta etapa');
    expect(dias).toHaveClass('text-warning');
    const bruno = screen.getAllByRole('row').find((r) => r.textContent?.includes('Festa Bruno'))!;
    expect(within(bruno).getAllByTitle('Parado há 0 dia(s) nesta etapa')[0]).not.toHaveClass('text-warning');
  });

  it('agenda: o próximo compromisso, o atrasado em destaque, e "Nada na agenda" sem destaque', () => {
    montar({
      proximos: new Map<string, ProximoDaLista>([
        ['a', { texto: 'Ligar amanhã 10:00', atrasado: false, inicio: '2026-09-29T13:00:00Z' }],
        ['b', { texto: 'Degustação 25/09', atrasado: true, inicio: '2026-09-25T20:00:00Z' }],
      ]),
    });
    const linha = (t: string) => screen.getAllByRole('row').find((r) => r.textContent?.includes(t))!;
    expect(within(linha('Casamento Ana')).getAllByText('Ligar amanhã 10:00').length).toBeGreaterThan(0);
    const atrasado = within(linha('Festa Bruno')).getAllByText(/Atrasado: Degustação 25\/09/)[0];
    expect(atrasado.closest('.text-destructive')).not.toBeNull();
    const nada = within(linha('Coquetel Clara')).getAllByText('Nada na agenda')[0];
    expect(nada).not.toHaveClass('text-destructive');
    // Negócio fechado não pede agenda.
    expect(within(linha('Bodas Dora')).queryByText('Nada na agenda')).not.toBeInTheDocument();
  });

  it('ordena pela agenda: o compromisso mais cedo primeiro, sem compromisso no fim', () => {
    montar({
      proximos: new Map<string, ProximoDaLista>([
        ['a', { texto: 'Ligar', atrasado: false, inicio: '2026-09-29T13:00:00Z' }],
        ['b', { texto: 'Degustação', atrasado: true, inicio: '2026-09-25T20:00:00Z' }],
      ]),
    });
    fireEvent.click(cabecalho('Agenda'));
    expect(ordemNaTela().slice(0, 2)).toEqual(['Festa Bruno', 'Casamento Ana']);
  });

  it('enquanto a agenda carrega, a coluna fica vazia em vez de dizer "Nada na agenda"', () => {
    montar({ proximos: undefined });
    expect(screen.queryByText('Nada na agenda')).not.toBeInTheDocument();
  });

  it('com mais de um buffet na tela, cada linha diz de qual buffet é', () => {
    montar({ buffetDe: () => 'Casa de Arte' });
    expect(screen.getAllByText('Casa de Arte')).toHaveLength(LEADS.length);
  });
});
