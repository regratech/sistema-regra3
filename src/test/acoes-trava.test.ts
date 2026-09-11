// A trava do administrador sobre a ação do método, caso a caso.
//
// A regra, na palavra do dono do produto: numa ação travada o usuário só troca
// o STATUS — não edita, não oculta e não exclui. Errar aqui não dá erro na
// tela: dá buffet apagando do checklist a ação obrigatória do método, ou
// buffet impedido de mexer no que é dele.
//
// O caso que motivou o arquivo é o do meio: `editable=false` COM
// `hideable=true`, que era o estado NORMAL do banco. O texto ficava travado e o
// usuário sumia com a ação pelo interruptor "Visível" — mesmo efeito de
// excluir, por outra porta.
import { describe, it, expect } from 'vitest';
import {
  podeEditarConteudo, podeOcultar, podeExcluirAcao, travadaPeloAdmin,
  campoDaExecucao, type AcaoTravavel,
} from '@/lib/acoes-trava';

const USUARIO = false;
const ADMIN = true;

const travada: AcaoTravavel = { editable: false, hideable: true, is_user_created: false };
const obrigatoria: AcaoTravavel = { editable: true, hideable: false, is_user_created: false };
const livre: AcaoTravavel = { editable: true, hideable: true, is_user_created: false };
const daCasa: AcaoTravavel = { editable: true, hideable: true, is_user_created: true };
const semDado: AcaoTravavel = {};

describe('ação travada pelo admin', () => {
  it('o usuário não edita o conteúdo', () => {
    expect(podeEditarConteudo(travada, USUARIO)).toBe(false);
  });

  it('o usuário não oculta — mesmo com hideable=true', () => {
    // Este é o furo original: os dois interruptores eram independentes.
    expect(travada.hideable).toBe(true);
    expect(podeOcultar(travada, USUARIO)).toBe(false);
  });

  it('o usuário não exclui', () => {
    expect(podeExcluirAcao(travada, USUARIO)).toBe(false);
  });

  it('o admin continua podendo tudo', () => {
    expect(podeEditarConteudo(travada, ADMIN)).toBe(true);
    expect(podeOcultar(travada, ADMIN)).toBe(true);
    expect(podeExcluirAcao(travada, ADMIN)).toBe(true);
  });
});

describe('ação obrigatória (hideable=false) que segue editável', () => {
  it('edita o conteúdo', () => {
    expect(podeEditarConteudo(obrigatoria, USUARIO)).toBe(true);
  });
  it('não sai do checklist', () => {
    expect(podeOcultar(obrigatoria, USUARIO)).toBe(false);
  });
});

describe('ação livre do método', () => {
  it('edita e oculta', () => {
    expect(podeEditarConteudo(livre, USUARIO)).toBe(true);
    expect(podeOcultar(livre, USUARIO)).toBe(true);
  });
  it('mas não exclui: o método não é do buffet', () => {
    expect(podeExcluirAcao(livre, USUARIO)).toBe(false);
  });
});

describe('ação criada pelo próprio buffet', () => {
  it('é dele: edita, oculta e exclui', () => {
    expect(podeEditarConteudo(daCasa, USUARIO)).toBe(true);
    expect(podeOcultar(daCasa, USUARIO)).toBe(true);
    expect(podeExcluirAcao(daCasa, USUARIO)).toBe(true);
  });

  it('a trava do método não a alcança nem se vier marcada', () => {
    // Estado que hoje nenhum caminho cria, mas que a regra tem de responder
    // igual ao banco: o trigger libera a ação da casa ANTES de olhar o cadeado.
    const esquisita: AcaoTravavel = { editable: false, hideable: false, is_user_created: true };
    expect(podeEditarConteudo(esquisita, USUARIO)).toBe(true);
    expect(podeOcultar(esquisita, USUARIO)).toBe(true);
    expect(podeExcluirAcao(esquisita, USUARIO)).toBe(true);
  });
});

describe('dado ausente', () => {
  it('conta como travada — falha fechada', () => {
    // Se um caminho novo esquecer a coluna, a ação aparece travada (chato e
    // visível) em vez de liberada (silencioso, e o método vira rascunho).
    expect(travadaPeloAdmin(semDado)).toBe(true);
    expect(podeEditarConteudo(semDado, USUARIO)).toBe(false);
    expect(podeOcultar(semDado, USUARIO)).toBe(false);
    expect(podeExcluirAcao(semDado, USUARIO)).toBe(false);
  });

  it('editable nulo é o mesmo que ausente', () => {
    expect(travadaPeloAdmin({ editable: null })).toBe(true);
  });
});

describe('campos que o usuário preenche mesmo com a ação travada', () => {
  it('a execução é dele', () => {
    for (const campo of ['status', 'responsible', 'responsavel_usuario_id', 'notes', 'campos_extras']) {
      expect(campoDaExecucao(campo)).toBe(true);
    }
  });

  it('a data de entrega passa porque é derivada da data do evento', () => {
    expect(campoDaExecucao('delivery_date')).toBe(true);
  });

  it('o texto e o prazo do método, não', () => {
    expect(campoDaExecucao('what_to_do')).toBe(false);
    expect(campoDaExecucao('days_to_delivery')).toBe(false);
  });

  it('e o próprio cadeado, muito menos', () => {
    expect(campoDaExecucao('editable')).toBe(false);
    expect(campoDaExecucao('hideable')).toBe(false);
    expect(campoDaExecucao('hidden')).toBe(false);
    expect(campoDaExecucao('is_user_created')).toBe(false);
  });
});
