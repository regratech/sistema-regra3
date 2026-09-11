// As regras de acesso, conferidas caso a caso.
//
// Estas funções decidem o que cada buffet enxerga e o que ele lê quando o
// acesso acaba. Errar aqui não dá erro na tela: dá cliente vendo o que não
// devia, ou cliente pagante trancado do lado de fora sem entender por quê.
//
// A união é a regra central e a mais fácil de escrever errado: até 03/09/2026 o
// sistema ESCOLHIA um grupo vencedor, e a segunda compra apagava a primeira.
import { describe, it, expect } from 'vitest';
import {
  diaDoVencimento, fimDoDiaEmSP, recadoDeAcessoEncerrado, unirFuncionalidades,
  vinculoVigente, type GrupoAcesso, type StatusDeAcesso, type Vinculo,
} from '@/lib/permissoes';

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

  it('vencido diz O QUE venceu e QUANDO', () => {
    const recado = recadoDeAcessoEncerrado({
      tem_acesso: false, motivo: 'vencido',
      venceu_em: '2026-09-12T23:59:59.999-03:00',
      grupos: [{ nome: 'Organização 2026', venceu_em: '2026-09-12T23:59:59.999-03:00' }],
    });
    expect(recado).toContain('Organização 2026');
    expect(recado).toContain('12/09/2026');
    expect(recado).toContain('Regra 3');
  });

  it('com vários grupos vencidos não escolhe um nome', () => {
    // Dizer "seu acesso a X venceu" quando venceram três é meia informação.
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
});
