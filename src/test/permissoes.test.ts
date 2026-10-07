// As regras de acesso, conferidas caso a caso.
//
// Estas funções decidem o que cada buffet enxerga e o que ele lê quando o
// acesso acaba. Errar aqui não dá erro na tela: dá cliente vendo o que não
// devia, ou cliente pagante trancado do lado de fora sem entender por quê.
//
// A união é a regra central e a mais fácil de escrever errado: até 03/09/2026 o
// sistema ESCOLHIA um grupo vencedor, e a segunda compra apagava a primeira.
//
// O ARQUIVO RODA EM UTC. As datas de vencimento valem no fuso de Brasília, que
// é o fuso da máquina do dono: lá, o código que formatasse no fuso do aparelho
// daria o mesmo dia e os casos de data passariam sem provar nada. O fuso é
// trocado antes dos imports (vi.hoisted) e volta no fim.
import { describe, it, expect, vi, afterAll } from 'vitest';
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import {
  RECADO_BLOQUEADO_NO_LOGIN, RECADO_BUFFET_BLOQUEADO, RECADO_MEMBRO_BLOQUEADO,
  diaDoVencimento, diasDeCalendarioAte, fimDoDiaEmSP, recadoDeAcessoEncerrado, unirFuncionalidades,
  vinculoVigente, type GrupoAcesso, type StatusDeAcesso, type Vinculo,
} from '@/lib/permissoes';
import type { AcessoAtual } from '@/hooks/use-acesso';
import AvisoDeVencimento from '@/components/AvisoDeVencimento';

const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});
afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

// O aviso de vencimento lê só o acesso já calculado; o resto do hook (sessão,
// banco) não interessa aqui.
const acessoDoAviso = vi.hoisted(() => ({
  isAdmin: false, loading: false,
  expiraEm: null as string | null, diasParaVencer: null as number | null,
  grupos: [] as AcessoAtual['grupos'],
}));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => acessoDoAviso }));

describe('o fuso destes testes', () => {
  it('não é o de Brasília, senão os casos de data não provam nada', () => {
    // 23:59 de 12/09 em Brasília.
    const instante = new Date('2026-09-13T02:59:59.999Z');
    expect(instante.getTimezoneOffset()).toBe(0);
    expect(instante.getDate()).toBe(13);
  });
});

const grupo = (id: string, features: string[]): GrupoAcesso => ({
  id, slug: id, name: id, description: '',
  features: features as GrupoAcesso['features'],
  is_system: false, is_default: false, sort_order: 0,
});

const vinculo = (group_id: string, data_fim: string | null = null): Vinculo => ({
  user_id: 'u1', group_id, data_fim, data_inicio: '2026-01-01T00:00:00Z',
  origem: 'manual', origem_id: null,
});

const ONTEM = new Date(Date.now() - 86_400_000).toISOString();
const AMANHA = new Date(Date.now() + 86_400_000).toISOString();

describe('vinculoVigente', () => {
  it('sem prazo vale sempre', () => {
    expect(vinculoVigente(vinculo('a'))).toBe(true);
  });
  it('prazo no futuro vale', () => {
    expect(vinculoVigente(vinculo('a', AMANHA))).toBe(true);
  });
  it('prazo no passado não vale mais', () => {
    expect(vinculoVigente(vinculo('a', ONTEM))).toBe(false);
  });
});

describe('unirFuncionalidades — os grupos SOMAM', () => {
  const calendario = grupo('cal', ['eventos', 'meus_dados']);
  const operacao = grupo('ope', ['operacoes', 'meus_dados']);
  const completo = grupo('tudo', ['eventos', 'operacoes', 'crm', 'financeiro']);
  const grupos = [calendario, operacao, completo];

  it('dois produtos somam o que cada um libera', () => {
    // O caso que o dono do produto descreveu: um grupo dá o calendário, outro
    // dá a operação, e quem comprou os dois tem os dois.
    const r = unirFuncionalidades([vinculo('cal'), vinculo('ope')], grupos);
    expect([...r].sort()).toEqual(['eventos', 'meus_dados', 'operacoes']);
  });

  it('o que se repete entre grupos não duplica', () => {
    const r = unirFuncionalidades([vinculo('cal'), vinculo('ope')], grupos);
    expect([...r].filter((f) => f === 'meus_dados')).toHaveLength(1);
  });

  it('comprar o produto pequeno NÃO tira o que o grande liberou', () => {
    // Antes isto rebaixava: o sistema escolhia um grupo só, e a compra menor
    // sobrescrevia a maior.
    const r = unirFuncionalidades([vinculo('tudo'), vinculo('cal')], grupos);
    expect(r.has('crm')).toBe(true);
    expect(r.has('financeiro')).toBe(true);
  });

  it('vínculo vencido não conta', () => {
    const r = unirFuncionalidades([vinculo('cal'), vinculo('tudo', ONTEM)], grupos);
    expect(r.has('crm')).toBe(false);
    expect(r.has('eventos')).toBe(true);
  });

  it('vencer um produto não derruba o que os outros liberam', () => {
    const r = unirFuncionalidades([vinculo('cal', ONTEM), vinculo('ope')], grupos);
    expect([...r].sort()).toEqual(['meus_dados', 'operacoes']);
  });

  it('tudo vencido = conjunto vazio', () => {
    const r = unirFuncionalidades([vinculo('cal', ONTEM), vinculo('ope', ONTEM)], grupos);
    expect(r.size).toBe(0);
  });

  it('sem vínculo nenhum = conjunto vazio, e não o grupo padrão', () => {
    // A rede do `is_default` saiu de propósito: sem vínculo é sem acesso.
    expect(unirFuncionalidades([], grupos).size).toBe(0);
  });

  it('vínculo apontando para grupo que não existe mais é ignorado', () => {
    expect(unirFuncionalidades([vinculo('apagado')], grupos).size).toBe(0);
  });
});

describe('data fim — o dia inteiro conta', () => {
  it('"até 31/12" vale o 31/12 inteiro, no horário de São Paulo', () => {
    // Gravar a meia-noite faria o acesso morrer às 21h do dia 30 em UTC.
    expect(fimDoDiaEmSP('2026-12-31')).toBe('2026-12-31T23:59:59.999-03:00');
  });

  it('o instante gravado volta como o mesmo dia no campo', () => {
    expect(diaDoVencimento(fimDoDiaEmSP('2026-12-31'))).toBe('2026-12-31');
  });

  it('23:59 de 31/12 não aparece como 01/01', () => {
    expect(diaDoVencimento('2026-12-31T23:59:59.999-03:00')).toBe('2026-12-31');
  });

  it('sem data devolve vazio', () => {
    expect(diaDoVencimento(null)).toBe('');
  });

  it('os dias até vencer contam o calendário de Brasília', () => {
    // O fim (23:59 em Brasília) já é o dia seguinte em UTC. Contado no fuso do
    // aparelho, o último dia de acesso viraria "amanhã".
    const manha = new Date('2026-09-12T12:00:00Z'); // 09:00 de 12/09 em Brasília
    expect(diasDeCalendarioAte('2026-09-12T23:59:59.999-03:00', manha)).toBe(0);
    expect(diasDeCalendarioAte('2026-09-13T23:59:59.999-03:00', manha)).toBe(1);
    // 22:00 de 12/09 em Brasília já é 13/09 em UTC: continua "vence hoje" e não
    // "venceu ontem".
    const noite = new Date('2026-09-13T01:00:00Z');
    expect(diasDeCalendarioAte('2026-09-12T23:59:59.999-03:00', noite)).toBe(0);
  });
});

describe('recadoDeAcessoEncerrado — o que a pessoa lê na tela de login', () => {
  const base: StatusDeAcesso = { tem_acesso: false, motivo: 'sem_acesso' };

  it('quem tem acesso não é barrado', () => {
    expect(recadoDeAcessoEncerrado({ tem_acesso: true, motivo: 'ok' })).toBeNull();
    expect(recadoDeAcessoEncerrado({ tem_acesso: true, motivo: 'admin' })).toBeNull();
  });

  it('estado transitório NÃO barra ninguém', () => {
    // Se a sessão ainda não chegou ao banco, barrar trancaria um cliente
    // legítimo do lado de fora. Quem protege os dados é o RLS, não esta tela.
    expect(recadoDeAcessoEncerrado({ ...base, motivo: 'sem_sessao' })).toBeNull();
  });

  it('vencido diz QUANDO, sem o nome do grupo', () => {
    // Decisão do dono de 16/09/2026: o grupo é um nome interno; o que venceu
    // para a pessoa é o acesso ao sistema.
    const recado = recadoDeAcessoEncerrado({
      tem_acesso: false, motivo: 'vencido',
      venceu_em: '2026-09-12T23:59:59.999-03:00',
      grupos: [{ nome: 'Organização 2026', venceu_em: '2026-09-12T23:59:59.999-03:00' }],
    });
    expect(recado).toMatch(/^Seu acesso ao sistema venceu em 12\/09\/2026\./);
    expect(recado).not.toContain('Organização 2026');
    expect(recado).toContain('Regra 3');
  });

  it('a data é o dia em Brasília, qualquer que seja o formato gravado', () => {
    // 23:59 de 12/09 em Brasília é 02:59 de 13/09 em UTC, o fuso deste arquivo:
    // formatar no fuso do aparelho daria 13/09.
    const recado = recadoDeAcessoEncerrado({
      tem_acesso: false, motivo: 'vencido', venceu_em: '2026-09-13T02:59:59.999+00:00',
    });
    expect(recado).toContain('12/09/2026');
    expect(recado).not.toContain('13/09/2026');
  });

  it('com vários grupos vencidos também não cita nome', () => {
    const recado = recadoDeAcessoEncerrado({
      tem_acesso: false, motivo: 'vencido',
      venceu_em: '2026-09-12T23:59:59.999-03:00',
      grupos: [
        { nome: 'Organização 2026', venceu_em: '2026-09-12T23:59:59.999-03:00' },
        { nome: 'Planilhas', venceu_em: '2026-08-01T23:59:59.999-03:00' },
      ],
    });
    expect(recado).toContain('Seu acesso ao sistema');
    expect(recado).toContain('12/09/2026');
    expect(recado).not.toContain('Planilhas');
  });

  it('vencido sem data ainda dá um recado utilizável', () => {
    const recado = recadoDeAcessoEncerrado({ tem_acesso: false, motivo: 'vencido' });
    expect(recado).toContain('venceu');
    expect(recado).toContain('Regra 3');
  });

  it('quem nunca teve acesso lê algo diferente de quem venceu', () => {
    const recado = recadoDeAcessoEncerrado(base);
    expect(recado).toContain('ainda não tem acesso');
    expect(recado).not.toContain('venceu');
  });

  // Bloqueio (07/10/2026): o buffet bloqueado ou em exclusão fala com a
  // Regra 3; o membro bloqueado um a um fala com o responsável do buffet.
  it('buffet bloqueado: o recado manda falar com a Regra 3', () => {
    const recado = recadoDeAcessoEncerrado({ tem_acesso: false, motivo: 'bloqueado', bloqueio: 'buffet' });
    expect(recado).toBe(RECADO_BUFFET_BLOQUEADO);
    expect(recado).toBe('Esta conta está bloqueada. Fale com a Regra 3.');
  });

  it('membro bloqueado: o recado manda falar com o responsável pelo buffet', () => {
    const recado = recadoDeAcessoEncerrado({ tem_acesso: false, motivo: 'bloqueado', bloqueio: 'membro' });
    expect(recado).toBe(RECADO_MEMBRO_BLOQUEADO);
    expect(recado).toBe('Seu acesso foi bloqueado. Fale com o responsável pelo seu buffet.');
  });

  it('bloqueado sem dizer o tipo: na dúvida, o recado do buffet', () => {
    expect(recadoDeAcessoEncerrado({ tem_acesso: false, motivo: 'bloqueado' })).toBe(RECADO_BUFFET_BLOQUEADO);
    expect(recadoDeAcessoEncerrado({ tem_acesso: false, motivo: 'bloqueado', bloqueio: null })).toBe(RECADO_BUFFET_BLOQUEADO);
  });

  it('bloqueado não fala em vencimento nem em "ainda não tem acesso"', () => {
    const recado = recadoDeAcessoEncerrado({ tem_acesso: false, motivo: 'bloqueado', bloqueio: 'buffet', venceu_em: '2026-09-12T23:59:59.999-03:00' });
    expect(recado).not.toContain('venceu');
    expect(recado).not.toContain('ainda não tem acesso');
    // O do login (conta banida no Auth) cobre os dois casos.
    expect(RECADO_BLOQUEADO_NO_LOGIN).toBe('Esta conta está bloqueada. Fale com a Regra 3 ou com o responsável pelo seu buffet.');
  });
});

describe('AvisoDeVencimento: a data do aviso e o "parte do seu acesso"', () => {
  const FIM = '2026-09-30T23:59:59.999-03:00';
  const grupoQueVence = { id: 'g1', nome: 'Organização 2026', slug: 'organizacao-2026', expira_em: FIM };

  const mostrar = (acesso: Partial<typeof acessoDoAviso>) => {
    Object.assign(acessoDoAviso, {
      isAdmin: false, loading: false, expiraEm: FIM, diasParaVencer: 5, grupos: [grupoQueVence],
    }, acesso);
    render(createElement(AvisoDeVencimento));
    return screen.getByRole('status');
  };

  it('23:59 do último dia não vira o dia seguinte no fuso do aparelho', () => {
    // Em UTC este instante já é 01/10.
    expect(new Date(FIM).getDate()).toBe(1);
    const aviso = mostrar({});
    expect(aviso).toHaveTextContent('Seu acesso ao sistema vence em 5 dias (30 de setembro).');
    expect(aviso).not.toHaveTextContent(/outubro/);
    expect(aviso).not.toHaveTextContent('Organização 2026');
  });

  it('o fim gravado em UTC também aparece como o dia de Brasília', () => {
    const emUtc = '2026-10-01T02:59:59.999+00:00';
    const aviso = mostrar({ expiraEm: emUtc, grupos: [{ ...grupoQueVence, expira_em: emUtc }] });
    expect(aviso).toHaveTextContent('(30 de setembro)');
  });

  // "Parte" conta só os grupos que meu_acesso devolve. Com a migração
  // 20260916121000 eles são só os que abrem tela: um grupo sem tela vigente não
  // segura a sessão e não pode virar "o restante continua valendo".
  it('outro grupo vigente com outro fim: parte do acesso', () => {
    const aviso = mostrar({ grupos: [{ ...grupoQueVence, id: 'g2', expira_em: null }, grupoQueVence] });
    expect(aviso).toHaveTextContent('Parte do seu acesso vence em 5 dias (30 de setembro). O restante continua valendo.');
  });

  it('só o grupo que vence: o acesso ao sistema inteiro', () => {
    const aviso = mostrar({});
    expect(aviso).toHaveTextContent('Depois dessa data o sistema fecha, mesmo com a página aberta.');
    expect(aviso).not.toHaveTextContent('Parte do seu acesso');
  });
});
