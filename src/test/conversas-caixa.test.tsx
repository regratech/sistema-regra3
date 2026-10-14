// A caixa de entrada no desenho do Chatwoot (14/10/2026): as contas puras das
// abas e da linha, e a linha da lista.
//
// O que este teste guarda:
//   1. as abas são os filtros de sempre ("Todas" primeiro; as do robô só com
//      ele ligado);
//   2. o número de cada aba sai só do que já está carregado: exato com a lista
//      completa, "pelo menos" (N+) pela metade, sem número quando não dá para
//      saber, e a lista em dia de outra aba vale mais que a conta pela "Todas";
//   3. o ícone de quem mandou a última mensagem só aparece com certeza
//      (cliente, equipe; robô só com ele ligado e atendendo);
//   4. a linha aberta ganha a barra na cor da marca;
//   5. o dia e a hora do painel ("Hoje, 14:32").
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, db: () => ({}), cal: () => ({}) }));

import ListaDeConversas from '@/components/conversas/ListaDeConversas';
import {
  abasDaLista, contagemDasAbas, diaEHora, quemMandouAUltima,
  type ConversaComLeitura, type NumeroWhatsApp,
} from '@/lib/conversas';

const AGORA = new Date(2026, 8, 30, 16, 0);
const em = (dia: number, hora: number, min = 0) => new Date(2026, 8, dia, hora, min).toISOString();

function conversa(p: Partial<ConversaComLeitura> & { id: string }): ConversaComLeitura {
  return {
    empresa_id: 'emp-1', numero_id: 'num-1', jid: `${p.id}@s.whatsapp.net`,
    telefone: null, lid: null, nome_contato: null, cliente_id: null, lead_id: null, estado: 'equipe',
    assumida_por: null, assumida_em: null, ultima_mensagem_em: em(30, 10), ultima_mensagem_previa: 'Oi',
    ultima_do_cliente_em: null, ultima_da_equipe_em: null, existia_antes: false, ignorada: false,
    criado_em: em(1, 10), lida_ate: null,
    ...p,
  };
}

// Duas não lidas (o cliente escreveu depois da leitura), uma com o robô e uma esperando a equipe.
const LISTA: ConversaComLeitura[] = [
  conversa({ id: 'a', estado: 'robo', ultima_do_cliente_em: em(30, 10), lida_ate: null }),
  conversa({ id: 'b', estado: 'aguardando_equipe', ultima_do_cliente_em: em(30, 9), lida_ate: em(30, 8) }),
  conversa({ id: 'c', estado: 'equipe', ultima_do_cliente_em: em(29, 9), lida_ate: em(30, 8) }),
];

describe('abasDaLista', () => {
  it('"Todas" e "Não lidas"; as do estado só com o robô ligado', () => {
    expect(abasDaLista(false)).toEqual(['todas', 'nao_lidas']);
    expect(abasDaLista(true)).toEqual(['todas', 'nao_lidas', 'aguardando_equipe', 'robo', 'equipe']);
  });
});

describe('contagemDasAbas', () => {
  it('lista "Todas" completa: o número exato de cada aba', () => {
    expect(contagemDasAbas('todas', { conversas: LISTA, temMais: false })).toEqual({
      todas: '3', nao_lidas: '2', aguardando_equipe: '1', robo: '1', equipe: '1',
    });
  });

  it('pela metade: "pelo menos" (N+), e zero fica sem número', () => {
    const soDoRobo = [LISTA[0]];
    expect(contagemDasAbas('todas', { conversas: soDoRobo, temMais: true })).toEqual({
      todas: '1+', nao_lidas: '1+', robo: '1+',
    });
  });

  it('na aba aberta conta as linhas dela; as outras, sem lista nenhuma, ficam sem número', () => {
    expect(contagemDasAbas('robo', { conversas: [LISTA[0]], temMais: false })).toEqual({ robo: '1' });
  });

  it('a lista em dia de outra aba vale mais que a conta pela "Todas"', () => {
    const naoLidasDoBanco = [LISTA[0], LISTA[1], conversa({ id: 'd', ultima_do_cliente_em: em(20, 9) })];
    const contagem = contagemDasAbas(
      'todas', { conversas: LISTA, temMais: true }, { nao_lidas: { conversas: naoLidasDoBanco, temMais: false } },
    );
    expect(contagem.nao_lidas).toBe('3');
    expect(contagem.todas).toBe('3+');
  });

  it('mais que 99 vira "99+"', () => {
    const muitas = Array.from({ length: 120 }, (_, i) => conversa({ id: `x${i}` }));
    expect(contagemDasAbas('todas', { conversas: muitas, temMais: false }).todas).toBe('99+');
  });
});

describe('quemMandouAUltima', () => {
  it('a hora da última é a do cliente: cliente; é a da equipe: equipe', () => {
    expect(quemMandouAUltima(
      { ultima_mensagem_em: em(30, 10), ultima_do_cliente_em: em(30, 10), ultima_da_equipe_em: em(30, 9), estado: 'equipe' },
      false,
    )).toBe('cliente');
    expect(quemMandouAUltima(
      { ultima_mensagem_em: em(30, 10), ultima_do_cliente_em: em(30, 9), ultima_da_equipe_em: em(30, 10), estado: 'equipe' },
      false,
    )).toBe('equipe');
  });

  it('o mesmo instante em outro formato ainda é o mesmo', () => {
    expect(quemMandouAUltima(
      { ultima_mensagem_em: '2026-09-30T13:00:00+00:00', ultima_do_cliente_em: '2026-09-30T13:00:00.000Z', ultima_da_equipe_em: null, estado: 'equipe' },
      false,
    )).toBe('cliente');
  });

  it('nenhum dos dois: robô só com ele ligado e atendendo; senão, sem ícone', () => {
    const outro = { ultima_mensagem_em: em(30, 11), ultima_do_cliente_em: em(30, 10), ultima_da_equipe_em: null };
    expect(quemMandouAUltima({ ...outro, estado: 'robo' }, true)).toBe('robo');
    expect(quemMandouAUltima({ ...outro, estado: 'robo' }, false)).toBeNull();
    expect(quemMandouAUltima({ ...outro, estado: 'equipe' }, true)).toBeNull();
  });
});

describe('diaEHora', () => {
  it('hoje, ontem e a data por extenso, com a hora', () => {
    expect(diaEHora(em(30, 14, 32), AGORA)).toBe('Hoje, 14:32');
    expect(diaEHora(em(29, 9, 5), AGORA)).toBe('Ontem, 09:05');
    expect(diaEHora(em(10, 18), AGORA)).toBe('10 de setembro, 18:00');
    expect(diaEHora(null, AGORA)).toBe('');
  });
});

describe('ListaDeConversas: a linha no desenho do Chatwoot', () => {
  const NUMERO: NumeroWhatsApp = {
    id: 'num-1', empresa_id: 'emp-1', telefone: '551133334444', nome_perfil: 'Buffet', status: 'conectado',
    status_em: em(30, 8), status_motivo: null, robo_ligado: false, checklist_aceito_em: em(30, 7),
    criado_em: em(30, 7), atualizado_em: em(30, 8),
  };
  const montar = (conversas: ConversaComLeitura[], selecionada: string | null = null) => render(
    <MemoryRouter>
      <ListaDeConversas
        conversas={conversas} numero={NUMERO} filtro="todas" onFiltro={() => {}} busca="" onBusca={() => {}}
        selecionada={selecionada} agora={AGORA}
      />
    </MemoryRouter>,
  );
  const linha = (nome: string) => screen.getByText(nome).closest('a') as HTMLAnchorElement;

  it('o ícone de quem mandou a última', () => {
    montar([
      conversa({ id: 'cli', nome_contato: 'Ana', ultima_do_cliente_em: em(30, 10) }),
      conversa({ id: 'eq', nome_contato: 'Bia', ultima_da_equipe_em: em(30, 10) }),
      conversa({ id: 'nada', nome_contato: 'Caio' }),
    ]);
    expect(within(linha('Ana')).getByRole('img', { name: 'Do cliente' })).toBeInTheDocument();
    expect(within(linha('Bia')).getByRole('img', { name: 'Da equipe' })).toBeInTheDocument();
    expect(within(linha('Caio')).queryByRole('img', { name: /^D[oa] / })).toBeNull();
  });

  it('a linha aberta tem a barra da marca à esquerda; as outras, não', () => {
    montar([conversa({ id: 'ana', nome_contato: 'Ana' }), conversa({ id: 'bia', nome_contato: 'Bia' })], 'ana');
    expect(linha('Ana').querySelector('span.bg-primary.w-\\[3px\\]')).not.toBeNull();
    expect(linha('Bia').querySelector('span.bg-primary.w-\\[3px\\]')).toBeNull();
  });
});
