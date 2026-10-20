import { describe, expect, it } from 'vitest';
import {
  CAMPOS_DO_PERFIL, campoAcimaDoLimite, camposPreenchidos, filtrarConhecimento, mensagemDoErroRobo,
  perfilMudou, perfilVazio, problemaNaResposta, separarConhecimento, textoGravado,
  type Conhecimento,
} from '@/lib/robo';

const k = (over: Partial<Conhecimento>): Conhecimento => ({
  id: 'x', pergunta: 'Tem estacionamento?', resposta: 'Sim, 40 vagas', situacao: 'aprovado',
  origem: 'manual', conversa_id: null, criado_em: '2026-10-14T12:00:00Z', decidido_em: null, ...over,
});

describe('perfil do robô', () => {
  it('espaço sobrando e vazio contam como o que o banco grava', () => {
    expect(textoGravado('  Buffet  ')).toBe('Buffet');
    expect(textoGravado('   ')).toBeNull();
    const gravado = { ...perfilVazio(), nome_do_buffet: 'Buffet' };
    expect(perfilMudou(gravado, { ...gravado, nome_do_buffet: ' Buffet ' })).toBe(false);
    expect(perfilMudou(perfilVazio(), { ...perfilVazio(), historia: '  ' })).toBe(false);
  });

  it('mudar texto ou emoji acende o salvar', () => {
    const p = perfilVazio();
    expect(perfilMudou(p, { ...p, historia: 'Desde 1998' })).toBe(true);
    expect(perfilMudou(p, { ...p, usa_emoji: false })).toBe(true);
  });

  it('acusa o campo acima do limite do banco', () => {
    const campo = CAMPOS_DO_PERFIL.find((c) => c.chave === 'nome_do_assistente')!;
    expect(campo.limite).toBe(40);
    expect(campoAcimaDoLimite({ ...perfilVazio(), nome_do_assistente: 'a'.repeat(41) })?.chave).toBe('nome_do_assistente');
    expect(campoAcimaDoLimite({ ...perfilVazio(), nome_do_assistente: 'a'.repeat(40) })).toBeNull();
  });

  it('conta os campos preenchidos', () => {
    expect(camposPreenchidos({ ...perfilVazio(), historia: 'x', endereco: ' ' })).toBe(1);
  });

  it('cada campo tem rótulo, dica e exemplo, sem travessão', () => {
    CAMPOS_DO_PERFIL.forEach((c) => {
      expect(c.rotulo && c.dica && c.exemplo).toBeTruthy();
      expect(`${c.rotulo}${c.dica}${c.exemplo}`).not.toContain('—');
    });
  });
});

describe('o que o robô sabe', () => {
  it('pergunta curta ou resposta vazia não grava', () => {
    expect(problemaNaResposta('oi', 'x')).toMatch(/pergunta/);
    expect(problemaNaResposta('Aceita pet?', '  ')).toMatch(/resposta/);
    expect(problemaNaResposta('Aceita pet?', 'Só no jardim')).toBeNull();
    expect(problemaNaResposta('Aceita pet?', 'a'.repeat(1001))).toMatch(/1000/);
  });

  it('busca sem acento e sem maiúscula', () => {
    const lista = [k({ id: '1', pergunta: 'Tem acessibilidade?' }), k({ id: '2', resposta: 'Estacionamento grátis' })];
    expect(filtrarConhecimento(lista, 'ACESSIB').map((x) => x.id)).toEqual(['1']);
    expect(filtrarConhecimento(lista, 'gratis').map((x) => x.id)).toEqual(['2']);
    expect(filtrarConhecimento(lista, '  ')).toHaveLength(2);
  });

  it('separa sugestões das aprovadas', () => {
    const { sugeridos, aprovados } = separarConhecimento([k({ id: '1', situacao: 'sugerido' }), k({ id: '2' })]);
    expect(sugeridos.map((x) => x.id)).toEqual(['1']);
    expect(aprovados.map((x) => x.id)).toEqual(['2']);
  });
});

describe('erros', () => {
  it('passa o texto das RPCs e esconde o do Postgres', () => {
    expect(mensagemDoErroRobo({ code: '42501', message: 'Só quem administra as conversas do buffet muda o perfil do robô' }))
      .toBe('Só quem administra as conversas do buffet muda o perfil do robô');
    expect(mensagemDoErroRobo({ code: '42501', message: 'permission denied for table robo_perfil' }))
      .toBe('Sem acesso ao robô do buffet.');
    expect(mensagemDoErroRobo({ code: '23514', message: 'new row for relation "robo_perfil" violates check constraint' }))
      .toBe('Um dos textos passou do tamanho permitido.');
    expect(mensagemDoErroRobo({ code: '42P01', message: 'relation does not exist' }))
      .toBe('O robô ainda não está disponível neste ambiente.');
    expect(mensagemDoErroRobo({ code: 'XX000', message: 'boom' })).toBe('Não foi possível gravar. Tente de novo.');
  });
});
