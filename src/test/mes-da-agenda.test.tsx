// O Mês da agenda comercial.
//
// O que se prova aqui, sem banco:
//   1. a grade começa na segunda, como a Semana, e completa as semanas com os
//      dias dos meses vizinhos;
//   2. cada compromisso cai no dia de BRASÍLIA (o relógio da máquina está em
//      Tóquio: se alguma conta passasse pelo fuso do navegador, mudaria de dia);
//   3. a grade tem a altura que sobra da janela, e o dia que não cabe mostra
//      "+N mais", que abre a lista inteira;
//   4. clicar abre o compromisso, o vazio do dia marca às 10h, e as setas, o
//      Hoje e a escolha do mês trocam o mês;
//   5. o resumo conta só os dias do mês, não os vizinhos;
//   6. no celular, bolinhas no mês e o dia tocado embaixo; o Hoje volta para
//      hoje e trocar de mês não leva o dia tocado junto;
//   7. a degustação coletiva é uma linha só (na conta de quantos cabem, no
//      "+N" e na bolinha do celular), e o resumo conta os clientes dela.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import MesDaAgenda from '@/components/crm/MesDaAgenda';
import { instanteDeBrasilia, type Compromisso, type Degustacao, type EventoDaOperacao } from '@/lib/agenda';

const comp = (p: Partial<Compromisso> & { id: string; inicio: string }): Compromisso => ({
  empresa_id: 'emp-1', fim: p.inicio, tipo: 'follow_up', meio: 'whatsapp', motivo: null, local: null,
  lead_id: 'lead-1', cliente_id: 'cli-1', fornecedor_id: null, responsavel_usuario_id: 'u-carla',
  participantes_usuario_ids: [], pessoas_cliente: null, quem_decide: null, decisor_vem: null,
  restricoes: [], cozinha_precisa: false, cozinha_o_que: null, cozinha_pessoas: null, pacote: null,
  degustacao_id: null, origem: 'equipe', status: 'confirmado', confirmado_em: null,
  confirmado_por: null, resultado: null, classificacao: null, baixa_em: null, baixa_por: null,
  anterior_id: null, proximo_id: null, follow_up_seq: null, rascunho: null, sequencia: 0,
  cancelado_em: null, criado_por: null, criado_em: '2026-09-20T12:00:00Z',
  atualizado_em: '2026-09-20T12:00:00Z', cliente: { nome: 'Juliana' }, fornecedor: null,
  lead: { titulo: '1 aninho da filha da Juliana', etapa_funil: 'qualificado' },
  ...p,
});

const evento = (p: Partial<EventoDaOperacao> & { id: string; nome: string; data: string }): EventoDaOperacao => ({
  empresa_id: 'emp-1', tipo_key: null, lead_id: null, hora_inicio: null, ...p,
});

/** A degustação como a view crm_degustacao_com_vagas devolve. */
const degustacao = (p: Partial<Degustacao> & { id: string; inicio: string }): Degustacao => ({
  empresa_id: 'emp-1', tipo: 'degustacao_coletiva', fim: new Date(new Date(p.inicio).getTime() + 2 * 3600_000).toISOString(),
  meio: 'presencial_buffet', local: null, responsavel_usuario_id: 'u-carla', participantes_usuario_ids: [], vagas: 8,
  status: 'ativa', cancelado_em: null, observacoes: null, sequencia: 0, operacao_id: null, criado_por: null,
  criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-20T12:00:00Z', inscritos: 0, confirmados: 0, pedidos: 0,
  ...p,
});

const nomeDoUsuario = (id: string | null) => (id === 'u-carla' ? 'Carla Souza' : '');

// Setembro de 2026: o dia 1 é uma terça. "Hoje" é domingo, 27/09.
const SETEMBRO = '2026-09-01';

let fusoOriginal: string | undefined;
beforeAll(() => {
  fusoOriginal = process.env.TZ;
  process.env.TZ = 'Asia/Tokyo';
});
afterAll(() => {
  if (fusoOriginal === undefined) delete process.env.TZ;
  else process.env.TZ = fusoOriginal;
});

const janela = (largura: number, altura: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: largura });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: altura });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-27T15:00:00Z'));
  janela(1280, 800);
});
afterEach(() => {
  vi.useRealTimers();
  janela(1024, 768);
});

const mes = (props: Partial<Parameters<typeof MesDaAgenda>[0]> = {}) => {
  const onAbrir = vi.fn();
  const onAbrirDegustacao = vi.fn();
  const onNovo = vi.fn();
  const onMudarMes = vi.fn();
  render(
    <MesDaAgenda
      compromissos={[]}
      degustacoes={[]}
      eventos={[]}
      mes={SETEMBRO}
      onMudarMes={onMudarMes}
      onAbrir={onAbrir}
      onAbrirDegustacao={onAbrirDegustacao}
      onNovo={onNovo}
      nomeDoUsuario={nomeDoUsuario}
      meuUsuarioId="u-carla"
      {...props}
    />,
  );
  return { onAbrir, onAbrirDegustacao, onNovo, onMudarMes };
};

const dia = (nome: string) => screen.getByRole('region', { name: nome });

describe('MesDaAgenda: a grade', () => {
  it('começa na segunda 31/08 e vai até o domingo 04/10: cinco semanas', () => {
    mes();
    const dias = screen.getAllByRole('region');
    expect(dias).toHaveLength(35);
    expect(dias[0]).toHaveAccessibleName('seg 31/08');
    expect(dias[34]).toHaveAccessibleName('dom 04/10');
    expect(screen.getByRole('button', { name: /Setembro 2026/ })).toBeInTheDocument();
  });

  it('a grade tem a altura que sobra da janela, sem passar do pé', () => {
    mes();
    const grade = dia('seg 31/08').closest('[style]') as HTMLElement;
    // Janela de 800, grade no topo (o jsdom mede tudo em zero) e o respiro de 24.
    expect(grade.style.height).toBe('776px');
    expect(grade.style.gridTemplateRows).toContain('repeat(5');
  });

  it('janela baixa não esmaga a grade: ela para onde ainda cabe uma linha por dia', () => {
    janela(1280, 300);
    mes();
    const grade = dia('seg 31/08').closest('[style]') as HTMLElement;
    // Cabeçalho 34 + borda 2 + 5 semanas de (26 + 20 + 4 + 1).
    expect(grade.style.height).toBe('291px');
    expect(dia('qua 16/09')).toBeInTheDocument();
  });

  it('mês de seis semanas tem piso maior, para a sexta semana caber também', () => {
    janela(1280, 300);
    // Agosto de 2026 começa num sábado: seis semanas.
    mes({ mes: '2026-08-01' });
    const grade = dia('seg 27/07').closest('[style]') as HTMLElement;
    expect(grade.style.height).toBe(`${34 + 2 + 6 * 51}px`);
    expect(grade.style.gridTemplateRows).toContain('repeat(6');
  });

  it('23h30 de terça em Brasília fica na terça, mesmo já sendo quarta em UTC', () => {
    mes({ compromissos: [comp({ id: 'tarde', inicio: '2026-09-30T02:30:00+00:00' })] });
    expect(within(dia('ter 29/09')).getByText('23h30')).toBeInTheDocument();
    expect(within(dia('qua 30/09')).queryByText('23h30')).toBeNull();
  });

  it('a linha mostra hora, tipo e com quem; o evento da Operação vem em cinza no topo', () => {
    mes({
      compromissos: [comp({ id: 'deg', tipo: 'degustacao_individual', meio: 'presencial_buffet', inicio: '2026-09-15T17:00:00Z' })],
      eventos: [evento({ id: 'ev', nome: 'Casamento Ana e Leo', data: '2026-09-15', hora_inicio: '19:00:00' })],
    });
    const terca = dia('ter 15/09');
    expect(within(terca).getByText('Evento: Casamento Ana e Leo · 19h')).toBeInTheDocument();
    const linha = terca.querySelector('[data-compromisso="deg"]') as HTMLElement;
    expect(linha).toHaveTextContent('14h');
    expect(linha).toHaveTextContent('Degustação');
    expect(linha).toHaveTextContent('· Juliana');
    // O resto (responsável, status) vai no title, que é o que o mouse mostra.
    expect(linha.title).toContain('Carla');
    expect(linha.title).toContain('Confirmado');
  });
});

describe('MesDaAgenda: o que não cabe no dia', () => {
  const quatro = ['12:00', '13:00', '14:00', '15:00'].map((h, i) =>
    comp({ id: `c${i}`, inicio: `2026-09-16T${h}:00Z`, cliente: { nome: `Cliente ${i}` } }));

  it('janela baixa: cabem dois, então um aparece e o "+3 mais" leva o resto', () => {
    // 520 de janela: a grade fica com 496, cada semana com uns 92 e cabem 2 linhas.
    janela(1280, 520);
    mes({ compromissos: quatro });
    const quarta = dia('qua 16/09');
    expect(quarta.querySelectorAll('[data-compromisso]')).toHaveLength(1);
    expect(within(quarta).getByRole('button', { name: /^Ver os 4 de qua 16\/09$/ })).toHaveTextContent('+3 mais');
  });

  it('o "+N mais" abre a lista inteira do dia e clicar num deles abre o compromisso', () => {
    janela(1280, 520);
    const { onAbrir, onNovo } = mes({ compromissos: quatro });
    fireEvent.click(screen.getByRole('button', { name: /^Ver os 4 de qua 16\/09$/ }));
    const lista = screen.getByRole('dialog');
    expect(within(lista).getByText('qua 16/09')).toBeInTheDocument();
    for (let i = 0; i < 4; i += 1) expect(within(lista).getByText(`Cliente ${i}`)).toBeInTheDocument();
    fireEvent.click(within(lista).getByText('Cliente 3'));
    expect(onAbrir).toHaveBeenCalledWith(expect.objectContaining({ id: 'c3' }));

    fireEvent.click(screen.getByRole('button', { name: /^Ver os 4 de qua 16\/09$/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Novo compromisso/ }));
    expect(onNovo).toHaveBeenCalledWith('2026-09-16', '10:00');
  });

  it('janela alta: os quatro cabem e não há "+N"', () => {
    janela(1280, 1000);
    mes({ compromissos: quatro });
    const quarta = dia('qua 16/09');
    expect(quarta.querySelectorAll('[data-compromisso]')).toHaveLength(4);
    expect(within(quarta).queryByText(/mais$/)).toBeNull();
  });
});

describe('MesDaAgenda: cliques, navegação e resumo', () => {
  it('clicar no compromisso abre; clicar no vazio do dia marca às 10h', () => {
    const { onAbrir, onNovo } = mes({ compromissos: [comp({ id: 'a', inicio: '2026-09-10T13:00:00Z' })] });
    fireEvent.click(dia('qui 10/09').querySelector('[data-compromisso="a"]') as HTMLElement);
    expect(onAbrir).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    fireEvent.click(screen.getByRole('button', { name: 'Novo compromisso em sex 11/09' }));
    expect(onNovo).toHaveBeenCalledWith('2026-09-11', '10:00');
  });

  it('sem onNovo, o vazio do dia não vira botão', () => {
    mes({ onNovo: undefined });
    expect(screen.queryByRole('button', { name: /^Novo compromisso em/ })).toBeNull();
  });

  it('setas trocam o mês, Hoje volta para o mês de hoje e dá para escolher o mês', () => {
    const { onMudarMes } = mes({ mes: '2026-11-01' });
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    expect(onMudarMes).toHaveBeenLastCalledWith('2026-10-01');
    fireEvent.click(screen.getByRole('button', { name: 'Mês seguinte' }));
    expect(onMudarMes).toHaveBeenLastCalledWith('2026-12-01');
    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }));
    expect(onMudarMes).toHaveBeenLastCalledWith('2026-09-01');

    fireEvent.click(screen.getByRole('button', { name: /Escolher o mês/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Ano seguinte' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mar' }));
    expect(onMudarMes).toHaveBeenLastCalledWith('2027-03-01');
  });

  it('dezembro para janeiro vira o ano', () => {
    const { onMudarMes } = mes({ mes: '2026-12-01' });
    fireEvent.click(screen.getByRole('button', { name: 'Mês seguinte' }));
    expect(onMudarMes).toHaveBeenLastCalledWith('2027-01-01');
  });

  it('o resumo conta só os dias do mês, não os vizinhos que completam a grade', () => {
    mes({
      compromissos: [
        comp({ id: 'set1', inicio: '2026-09-10T13:00:00Z' }),
        comp({ id: 'set2', inicio: '2026-09-11T13:00:00Z', status: 'solicitado' }),
        // 02/10 aparece na grade, mas é de outubro.
        comp({ id: 'out', inicio: '2026-10-02T13:00:00Z' }),
      ],
    });
    // Com o texto escrito (também no celular) e a cor do status da Lista.
    expect(screen.getByTitle('1 confirmado')).toHaveTextContent('1 confirmado');
    expect(screen.getByTitle('1 confirmado')).toHaveClass('bg-petrol/10');
    expect(screen.getByTitle('1 a confirmar')).toHaveClass('bg-warning/10');
    // O vizinho aparece na grade mesmo assim.
    expect(dia('sex 02/10').querySelector('[data-compromisso="out"]')).not.toBeNull();
  });

  it('o aviso de carregando fica na navegação, sem empurrar a grade', () => {
    mes({ carregando: true });
    expect(screen.getByText('Carregando o mês…')).toBeInTheDocument();
  });
});

describe('MesDaAgenda: no celular', () => {
  it('bolinhas no mês; abre em hoje e tocar num dia mostra a lista dele', () => {
    janela(375, 700);
    const { onNovo } = mes({ compromissos: [comp({ id: 'ter', inicio: '2026-09-30T02:30:00+00:00' })] });
    // Hoje (27/09) está neste mês: abre nele.
    expect(screen.getByRole('region', { name: 'dom 27/09' })).toHaveTextContent('Nada marcado neste dia');

    fireEvent.click(screen.getByRole('button', { name: /^ter 29\/09, 1 item$/ }));
    expect(within(dia('ter 29/09')).getByText('23h30')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Novo compromisso' }));
    expect(onNovo).toHaveBeenCalledWith('2026-09-29', '10:00');
  });

  /** O mês de verdade, com o estado do mês como a tela guarda. */
  function MesComEstado({ inicial = SETEMBRO }: { inicial?: string }) {
    const [m, setM] = useState(inicial);
    return (
      <MesDaAgenda
        compromissos={[]}
        degustacoes={[]}
        eventos={[]}
        mes={m}
        onMudarMes={setM}
        onAbrir={() => {}}
        onAbrirDegustacao={() => {}}
        onNovo={() => {}}
        nomeDoUsuario={nomeDoUsuario}
        meuUsuarioId="u-carla"
      />
    );
  }
  const diaMostrado = () => screen.getAllByRole('region').at(-1)!.getAttribute('aria-label');

  it('o Hoje volta para o dia de hoje, mesmo sem mudar de mês', () => {
    janela(375, 700);
    render(<MesComEstado />);
    fireEvent.click(screen.getByRole('button', { name: /^qui 10\/09/ }));
    expect(diaMostrado()).toBe('qui 10/09');
    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }));
    expect(diaMostrado()).toBe('dom 27/09');
  });

  it('trocar de mês não leva o dia tocado junto, nem quando ele aparece em cinza no outro mês', () => {
    janela(375, 700);
    render(<MesComEstado />);
    // 29/09 também está na grade de outubro (que começa na segunda 28/09).
    fireEvent.click(screen.getByRole('button', { name: /^ter 29\/09/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mês seguinte' }));
    expect(screen.getByRole('button', { name: /Outubro 2026/ })).toBeInTheDocument();
    expect(diaMostrado()).toBe('qui 01/10');
  });

  it('tocar num dia cinza do mês vizinho vai para aquele mês, já no dia', () => {
    janela(375, 700);
    render(<MesComEstado />);
    fireEvent.click(screen.getByRole('button', { name: /^sex 02\/10/ }));
    expect(screen.getByRole('button', { name: /Outubro 2026/ })).toBeInTheDocument();
    expect(diaMostrado()).toBe('sex 02/10');
  });
});

describe('MesDaAgenda: a degustação coletiva', () => {
  // Quarta, 30/09, 14h em Brasília: depois de "hoje" (27/09).
  const INICIO = instanteDeBrasilia('2026-09-30', '14:00');
  const coletiva = degustacao({ id: 'deg-1', inicio: INICIO, inscritos: 3, confirmados: 2, pedidos: 1 });
  const clientes = ['Ana Clara', 'Beto Lima', 'Caio Reis'].map((nome, i) => comp({
    id: `cli-${i}`, tipo: 'degustacao_coletiva', meio: 'presencial_buffet', degustacao_id: 'deg-1', inicio: INICIO,
    status: i === 2 ? 'solicitado' : 'confirmado', cliente: { nome },
  }));

  it('três clientes numa linha só, com "3 de 8", que abre a degustação', () => {
    const { onAbrir, onAbrirDegustacao } = mes({ compromissos: clientes, degustacoes: [coletiva] });
    const quarta = dia('qua 30/09');
    expect(quarta.querySelectorAll('[data-degustacao]')).toHaveLength(1);
    expect(quarta.querySelectorAll('[data-compromisso]')).toHaveLength(0);
    const linha = quarta.querySelector('[data-degustacao="deg-1"]') as HTMLElement;
    expect(linha).toHaveTextContent('14h');
    expect(linha).toHaveTextContent('Coletiva');
    expect(linha).toHaveTextContent('· 3 de 8');
    // Da altura de um compromisso, para a conta de quantos cabem continuar valendo.
    expect(linha.className).toContain('h-[20px]');
    // O resto vai no title.
    expect(linha.title).toContain('1 a confirmar');
    expect(linha.title).toContain('Carla');

    fireEvent.click(linha);
    expect(onAbrirDegustacao).toHaveBeenCalledWith(coletiva);
    expect(onAbrir).not.toHaveBeenCalled();
  });

  it('a coletiva sem cliente aparece também', () => {
    mes({ degustacoes: [degustacao({ id: 'vazia', inicio: instanteDeBrasilia('2026-09-29', '15:00'), vagas: 4 })] });
    expect(dia('ter 29/09').querySelector('[data-degustacao="vazia"]')).toHaveTextContent('0 de 4');
  });

  it('a que já passou conta quem teve baixa uma vez só e, sem ninguém esperando, esmaece', () => {
    // inscritos já traz quem veio ou faltou: somar os clientes com baixa por cima dava "4 de 8".
    const antes = instanteDeBrasilia('2026-09-26', '14:00');
    const baixados = ['realizado', 'nao_compareceu'].map((status, i) => comp({
      id: `b${i}`, tipo: 'degustacao_coletiva', degustacao_id: 'deg-velha', inicio: antes,
      status: status as Compromisso['status'],
    }));
    mes({
      compromissos: baixados,
      degustacoes: [degustacao({ id: 'deg-velha', inicio: antes, inscritos: 2, confirmados: 0, pedidos: 0 })],
    });
    const linha = dia('sáb 26/09').querySelector('[data-degustacao="deg-velha"]') as HTMLElement;
    expect(linha).toHaveTextContent('· 2 de 8');
    expect(linha).not.toHaveTextContent('4 de 8');
    expect(linha.title).toContain('2 de 8 vagas');
    expect(linha.className).toContain('opacity-50');
  });

  it('a que já passou com cliente esperando baixa continua acesa', () => {
    const antes = instanteDeBrasilia('2026-09-26', '14:00');
    mes({
      compromissos: [comp({ id: 'b0', tipo: 'degustacao_coletiva', degustacao_id: 'deg-velha', inicio: antes })],
      degustacoes: [degustacao({ id: 'deg-velha', inicio: antes, inscritos: 2, confirmados: 1, pedidos: 0 })],
    });
    const linha = dia('sáb 26/09').querySelector('[data-degustacao="deg-velha"]') as HTMLElement;
    expect(linha).toHaveTextContent('· 2 de 8');
    expect(linha.className).not.toContain('opacity-50');
  });

  it('no dia que não cabe, a coletiva vale uma linha e vai para o "+N mais"', () => {
    // Cabem 2: a coletiva e mais dois compromissos são três itens, e não cinco.
    janela(1280, 520);
    const cedo = ['12:00', '13:00'].map((h, i) => comp({ id: `c${i}`, inicio: `2026-09-30T${h}:00Z`, cliente: { nome: `Cliente ${i}` } }));
    const { onAbrirDegustacao } = mes({ compromissos: [...cedo, ...clientes], degustacoes: [coletiva] });
    const mais = within(dia('qua 30/09')).getByRole('button', { name: /^Ver os 3 de qua 30\/09$/ });
    expect(mais).toHaveTextContent('+2 mais');

    fireEvent.click(mais);
    const lista = screen.getByRole('dialog');
    const bloco = within(lista).getByRole('button', { name: /Degustação coletiva/ });
    expect(bloco).toHaveTextContent('3 de 8');
    expect(within(lista).queryByText('Ana Clara')).toBeNull();
    fireEvent.click(bloco);
    expect(onAbrirDegustacao).toHaveBeenCalledWith(coletiva);
    // Abrir a degustação fecha a lista do dia.
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('o resumo do mês conta os clientes da coletiva, cada um pelo status', () => {
    mes({ compromissos: clientes, degustacoes: [coletiva] });
    expect(screen.getByTitle('2 confirmados')).toBeInTheDocument();
    expect(screen.getByTitle('1 a confirmar')).toBeInTheDocument();
  });

  it('no celular, a coletiva é uma bolinha só e o dia mostra o bloco dela', () => {
    janela(375, 700);
    const { onAbrirDegustacao } = mes({ compromissos: clientes, degustacoes: [coletiva] });
    const botao = screen.getByRole('button', { name: /^qua 30\/09, 1 item$/ });
    expect(botao.querySelectorAll('.rounded-full.bg-primary\\/55')).toHaveLength(1);

    fireEvent.click(botao);
    const bloco = within(dia('qua 30/09')).getByRole('button', { name: /Degustação coletiva/ });
    expect(bloco).toHaveTextContent('· 3 de 8');
    fireEvent.click(bloco);
    expect(onAbrirDegustacao).toHaveBeenCalledWith(coletiva);
  });
});
