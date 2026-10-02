// Agenda no celular: o arquivo .ics, os links e a migração do link secreto.
//
// O arquivo iCalendar é o que o iPhone, o Google e o Outlook leem sem ninguém
// olhar: uma vírgula sem escape corta o título, uma linha longa sem dobra faz
// o Outlook recusar o arquivo inteiro, um horário sem Z vira o fuso do
// servidor. Tudo isso se prova aqui, sem celular e sem banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ db: () => ({ rpc }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
// O "Pôr na minha agenda" da coletiva lê a degustação por este hook: aqui ele
// devolve o que cada teste pedir, sem banco.
const useDegustacao = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/use-crm', () => ({ useDegustacao }));

import {
  ALARME_MINUTOS, NOME_DO_MEIO, NOME_DO_TIPO, calendarioDoFeed, clientesFalados, dataUtc, dobrarLinha,
  escaparTexto, etagConfere, eventoAvulso, eventoDoFeed, montarCalendario, nomeReservado, semCarimbo,
  sha256Hex, tituloDoFeed, tokenDoCaminho, tokenTemFormato, type LinhaDoFeed,
} from '../../supabase/functions/_shared/ics';
import {
  arquivoIcsDaDegustacao, arquivoIcsDeUm, descricaoDaCopia, gerarLink, linkGoogleModelo, linkOutlookAssinar,
  linkWebcal, nomeDoArquivoIcs, rotuloDaSituacao, situacaoDoLink, tituloDaCopiaDaDegustacao, urlDoFeed,
} from '@/lib/agenda-celular';
import {
  MEIOS_COMPROMISSO, TIPOS_COMPROMISSO, instanteDeBrasilia, type Compromisso, type Degustacao,
} from '@/lib/agenda';
import LigarCelularDialog from '@/components/crm/LigarCelularDialog';
import PorNaMinhaAgenda from '@/components/crm/PorNaMinhaAgenda';

const RAIZ = process.cwd();
const lerCru = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8');
const ler = (caminho: string) => lerCru(caminho).replace(/\r\n/g, '\n');

const octetos = (s: string) => new TextEncoder().encode(s).length;
const desdobrar = (texto: string) => texto.replace(/\r\n /g, '');

const TOKEN = 'fBRdOFWYh0MttCz_DVkALvwMxDDFHOFSgWsJeJfJRjM';
const AGORA = new Date('2026-09-27T18:00:00Z');

function linha(p: Partial<LinhaDoFeed> = {}): LinhaDoFeed {
  return {
    situacao: 'ok', detalhe: 'reservado',
    id: '11111111-2222-3333-4444-555555555555',
    inicio: instanteDeBrasilia('2026-09-30', '14:00'),
    fim: instanteDeBrasilia('2026-09-30', '16:00'),
    tipo: 'degustacao_individual', meio: 'presencial_buffet', status: 'confirmado',
    sequencia: 3, atualizado_em: '2026-09-27T12:34:56.789Z',
    local: 'Rua das Flores, 10; fundos', lead_id: 'lead-1', responsavel: true,
    nome: 'Maria Souza Lima', telefone: '+5511999990000',
    ...p,
  };
}

function compromisso(p: Partial<Compromisso> = {}): Compromisso {
  return {
    id: 'c-1', empresa_id: 'e-1',
    inicio: instanteDeBrasilia('2026-09-30', '14:00'), fim: instanteDeBrasilia('2026-09-30', '16:00'),
    tipo: 'degustacao_individual', meio: 'presencial_buffet', motivo: 'Não levar para o celular',
    local: 'Salão principal', lead_id: 'lead-1', cliente_id: 'cl-1', fornecedor_id: null,
    responsavel_usuario_id: 'u-1', participantes_usuario_ids: [], pessoas_cliente: 4,
    quem_decide: null, decisor_vem: null, restricoes: ['Glúten'], cozinha_precisa: false,
    cozinha_o_que: null, cozinha_pessoas: null, pacote: null, degustacao_id: null,
    origem: 'equipe', status: 'confirmado', confirmado_em: null, confirmado_por: null,
    resultado: null, classificacao: null, baixa_em: null, baixa_por: null, anterior_id: null,
    proximo_id: null, follow_up_seq: null, rascunho: null, sequencia: 2, cancelado_em: null,
    criado_por: null, criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-26T12:00:00Z',
    cliente: { nome: 'Maria Souza' }, fornecedor: null, lead: null,
    ...p,
  };
}

const ID_DA_COLETIVA = 'dddddddd-0000-4000-8000-000000000003';

/** A coletiva como a RPC nova devolve: uma linha só, com o id da degustação. */
function linhaColetiva(p: Partial<LinhaDoFeed> = {}): LinhaDoFeed {
  return linha({
    id: ID_DA_COLETIVA, degustacao_id: ID_DA_COLETIVA,
    inicio: instanteDeBrasilia('2026-10-03', '14:00'), fim: instanteDeBrasilia('2026-10-03', '16:00'),
    tipo: 'degustacao_coletiva', status: 'confirmado', sequencia: 7, lead_id: null,
    local: 'Salão principal', nome: null, telefone: null, clientes: 5,
    ...p,
  });
}

function degustacao(p: Partial<Degustacao> = {}): Degustacao {
  return {
    id: ID_DA_COLETIVA, empresa_id: 'e-1', tipo: 'degustacao_coletiva',
    inicio: instanteDeBrasilia('2026-10-03', '14:00'), fim: instanteDeBrasilia('2026-10-03', '16:00'),
    meio: 'presencial_buffet', local: 'Salão principal', responsavel_usuario_id: 'u-1',
    participantes_usuario_ids: [], vagas: 8, status: 'ativa', cancelado_em: null,
    observacoes: 'Levar o bolo de teste', sequencia: 4, operacao_id: 'op-1', criado_por: null,
    criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-27T12:00:00Z',
    inscritos: 3, confirmados: 2, pedidos: 1,
    ...p,
  };
}

/** O cliente de uma coletiva, como a agenda lê. */
const clienteDaColetiva = (p: Partial<Compromisso> = {}) => compromisso({
  id: 'c-ana', tipo: 'degustacao_coletiva', degustacao_id: ID_DA_COLETIVA, pacote: 'Degustação coletiva',
  inicio: instanteDeBrasilia('2026-10-03', '14:00'), fim: instanteDeBrasilia('2026-10-03', '16:00'),
  cliente: { nome: 'Ana Souza' }, ...p,
});

describe('o formato iCalendar', () => {
  it('escapa barra invertida, ponto e vírgula, vírgula e quebra de linha', () => {
    expect(escaparTexto('a,b;c\\d\ne\r\nf')).toBe('a\\,b\\;c\\\\d\\ne\\nf');
  });

  it('dobra em 75 octetos contando UTF-8, sem partir um caractere acentuado', () => {
    const original = `SUMMARY:${'Degustação é ótima, '.repeat(12)}`;
    const dobrada = dobrarLinha(original);
    const partes = dobrada.split('\r\n');
    expect(partes.length).toBeGreaterThan(1);
    for (const p of partes) expect(octetos(p)).toBeLessThanOrEqual(75);
    partes.slice(1).forEach((p) => expect(p.startsWith(' ')).toBe(true));
    expect(desdobrar(dobrada)).toBe(original);
    // Só "ç": 2 octetos cada. A primeira linha leva 37 (74 octetos), porque o 38º passaria de 75.
    const cedilhas = dobrarLinha('ç'.repeat(40)).split('\r\n');
    expect(octetos(cedilhas[0])).toBe(74);
    expect(cedilhas[0]).toBe('ç'.repeat(37));
  });

  it('não dobra linha de 75 octetos e dobra a de 76', () => {
    expect(dobrarLinha('x'.repeat(75))).toBe('x'.repeat(75));
    expect(dobrarLinha('x'.repeat(76))).toBe(`${'x'.repeat(75)}\r\n x`);
  });

  it('todo fim de linha é CRLF, e o arquivo termina com CRLF', () => {
    const texto = montarCalendario({ eventos: [eventoDoFeed(linha())], agora: AGORA });
    expect(texto.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(/[^\r]\n/.test(texto)).toBe(false);
    expect(texto.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    for (const cab of [
      'PRODID:', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Regra+ agenda comercial',
      'X-WR-TIMEZONE:America/Sao_Paulo', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
    ]) {
      expect(texto, cab).toContain(`\r\n${cab}`);
    }
  });

  it('horário em UTC com Z: 14h de Brasília vira 17h UTC', () => {
    expect(dataUtc(instanteDeBrasilia('2026-09-30', '14:00'))).toBe('20260930T170000Z');
    const texto = montarCalendario({ eventos: [eventoDoFeed(linha())], agora: AGORA });
    expect(texto).toContain('\r\nDTSTART:20260930T170000Z\r\n');
    expect(texto).toContain('\r\nDTEND:20260930T190000Z\r\n');
    expect(texto).toContain('\r\nDTSTAMP:20260927T180000Z\r\n');
    expect(texto).toContain('\r\nLAST-MODIFIED:20260927T123456Z\r\n');
  });

  it('UID fixo por compromisso e SEQUENCE da coluna sequencia', () => {
    const a = montarCalendario({ eventos: [eventoDoFeed(linha())], agora: AGORA });
    const b = montarCalendario({ eventos: [eventoDoFeed(linha({ sequencia: 4, inicio: '2026-10-01T13:00:00Z', fim: '2026-10-01T14:00:00Z' }))], agora: new Date() });
    const uid = 'UID:11111111-2222-3333-4444-555555555555@regramais.regra3.com.br';
    expect(a).toContain(`\r\n${uid}\r\n`);
    expect(b).toContain(`\r\n${uid}\r\n`);
    expect(a).toContain('\r\nSEQUENCE:3\r\n');
    expect(b).toContain('\r\nSEQUENCE:4\r\n');
  });

  it('aviso de 30 minutos antes só no que ainda vai acontecer', () => {
    expect(ALARME_MINUTOS).toBe(30);
    const confirmado = montarCalendario({ eventos: [eventoDoFeed(linha())], agora: AGORA });
    expect(confirmado).toContain('BEGIN:VALARM\r\nACTION:DISPLAY\r\n');
    expect(confirmado).toContain('\r\nTRIGGER:-PT30M\r\n');
    const cancelado = montarCalendario({ eventos: [eventoDoFeed(linha({ status: 'cancelado' }))], agora: AGORA });
    expect(cancelado).not.toContain('VALARM');
    expect(cancelado).toContain('\r\nSTATUS:CANCELLED\r\n');
    const realizado = montarCalendario({ eventos: [eventoDoFeed(linha({ status: 'realizado' }))], agora: AGORA });
    expect(realizado).not.toContain('VALARM');
  });

  it('status: solicitado é TENTATIVE, cancelado é CANCELLED, o resto CONFIRMED', () => {
    expect(eventoDoFeed(linha({ status: 'solicitado' })).status).toBe('TENTATIVE');
    expect(eventoDoFeed(linha({ status: 'cancelado' })).status).toBe('CANCELLED');
    expect(eventoDoFeed(linha({ status: 'confirmado' })).status).toBe('CONFIRMED');
    expect(eventoDoFeed(linha({ status: 'nao_compareceu' })).status).toBe('CONFIRMED');
  });
});

describe('o título e o que vai para a agenda do celular', () => {
  it('reservado: o tipo e o primeiro nome com a inicial do sobrenome', () => {
    expect(nomeReservado('Maria Souza Lima')).toBe('Maria S.');
    expect(nomeReservado('Maria da Silva')).toBe('Maria S.');
    expect(nomeReservado('  maria   de   oliveira ')).toBe('maria O.');
    expect(nomeReservado('Maria')).toBe('Maria');
    expect(nomeReservado(null)).toBe('');
    expect(tituloDoFeed(linha(), 'reservado')).toBe('Degustação · Maria S.');
    expect(tituloDoFeed(linha({ nome: null }), 'reservado')).toBe('Degustação');
  });

  it('completo: o nome inteiro', () => {
    expect(tituloDoFeed(linha(), 'completo')).toBe('Degustação · Maria Souza Lima');
  });

  it('prefixos: a confirmar, cancelado e participante', () => {
    expect(tituloDoFeed(linha({ status: 'solicitado' }), 'reservado')).toBe('A confirmar: Degustação · Maria S.');
    expect(tituloDoFeed(linha({ status: 'cancelado' }), 'reservado')).toBe('Cancelado: Degustação · Maria S.');
    expect(tituloDoFeed(linha({ responsavel: false }), 'reservado')).toBe('Participante: Degustação · Maria S.');
    expect(tituloDoFeed(linha({ status: 'solicitado', responsavel: false, tipo: 'reuniao' }), 'completo'))
      .toBe('A confirmar: Participante: Reunião · Maria Souza Lima');
  });

  it('reservado não leva telefone nem local; completo leva os dois', () => {
    const reservado = desdobrar(montarCalendario({ eventos: [eventoDoFeed(linha())], agora: AGORA }));
    expect(reservado).not.toContain('LOCATION');
    expect(reservado).not.toContain('99999');
    expect(reservado).not.toContain('Souza');
    const completo = desdobrar(montarCalendario({ eventos: [eventoDoFeed(linha({ detalhe: 'completo' }))], agora: AGORA }));
    expect(completo).toContain('\r\nLOCATION:Rua das Flores\\, 10\\; fundos\r\n');
    expect(completo).toContain('Telefone: +5511999990000');
    expect(completo).toContain('SUMMARY:Degustação · Maria Souza Lima');
  });

  it('a descrição leva o tipo, o meio e o link da agenda', () => {
    const texto = desdobrar(montarCalendario({ eventos: [eventoDoFeed(linha())], agora: AGORA }));
    expect(texto).toContain('DESCRIPTION:Degustação individual · presencial no buffet\\n');
    expect(texto).toContain('https://regramais.regra3.com.br/comercial/agenda');
  });

  it('os nomes do arquivo são os mesmos da tela', () => {
    expect(Object.keys(NOME_DO_TIPO).sort()).toEqual(TIPOS_COMPROMISSO.map((t) => t.value).sort());
    for (const t of TIPOS_COMPROMISSO) expect(NOME_DO_TIPO[t.value], t.value).toBe(t.label);
    expect(Object.keys(NOME_DO_MEIO).sort()).toEqual(MEIOS_COMPROMISSO.map((m) => m.value).sort());
  });
});

describe('a degustação coletiva no celular', () => {
  const arquivo = (l: LinhaDoFeed) => desdobrar(montarCalendario({ eventos: [eventoDoFeed(l)], agora: AGORA }));

  it('um evento só, com o UID da degustação e o SEQUENCE dela', () => {
    const texto = arquivo(linhaColetiva());
    expect(texto).toContain(`\r\nUID:degustacao-${ID_DA_COLETIVA}@regramais.regra3.com.br\r\n`);
    // O UID de compromisso não pode sair para a degustação: seriam dois eventos no mesmo celular.
    expect(texto).not.toContain(`\r\nUID:${ID_DA_COLETIVA}@`);
    expect(texto).toContain('\r\nSEQUENCE:7\r\n');
    expect(texto).toContain('\r\nDTSTART:20261003T170000Z\r\n');
    expect(texto.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it('título com quantos clientes: plural, singular e sem cliente', () => {
    expect(clientesFalados(5)).toBe('5 clientes');
    expect(clientesFalados(1)).toBe('1 cliente');
    expect(clientesFalados(0)).toBe('sem clientes ainda');
    expect(clientesFalados(null)).toBe('sem clientes ainda');
    expect(tituloDoFeed(linhaColetiva(), 'reservado')).toBe('Degustação coletiva · 5 clientes');
    expect(tituloDoFeed(linhaColetiva({ clientes: 1 }), 'reservado')).toBe('Degustação coletiva · 1 cliente');
    expect(tituloDoFeed(linhaColetiva({ clientes: 0 }), 'reservado')).toBe('Degustação coletiva · sem clientes ainda');
    expect(tituloDoFeed(linhaColetiva({ clientes: null }), 'reservado')).toBe('Degustação coletiva · sem clientes ainda');
    expect(arquivo(linhaColetiva({ clientes: 1 }))).toContain('\r\nSUMMARY:Degustação coletiva · 1 cliente\r\n');
  });

  it('o título nunca leva nome, nem no completo', () => {
    const completo = linhaColetiva({ detalhe: 'completo', nome: 'Ana Souza, Bruno Lima', clientes: 2 });
    expect(tituloDoFeed(completo, 'completo')).toBe('Degustação coletiva · 2 clientes');
    expect(arquivo(completo)).toContain('\r\nSUMMARY:Degustação coletiva · 2 clientes\r\n');
  });

  it('os prefixos de sempre: participante e cancelado', () => {
    expect(tituloDoFeed(linhaColetiva({ responsavel: false }), 'reservado'))
      .toBe('Participante: Degustação coletiva · 5 clientes');
    // Cancelada, o banco cancela os clientes junto: a conta zera e "sem clientes ainda" enganaria.
    expect(tituloDoFeed(linhaColetiva({ status: 'cancelado', clientes: 0 }), 'reservado'))
      .toBe('Cancelado: Degustação coletiva');
    expect(tituloDoFeed(linhaColetiva({ status: 'cancelado', clientes: 0, responsavel: false }), 'completo'))
      .toBe('Cancelado: Participante: Degustação coletiva');
  });

  it('a descrição: o tipo, o meio e quantos clientes; os nomes só no completo e sem telefone', () => {
    const reservado = arquivo(linhaColetiva({ nome: 'Ana Souza, Bruno Lima' }));
    expect(reservado).toContain('DESCRIPTION:Degustação coletiva · presencial no buffet\\n5 clientes\\n');
    // Mesmo que o nome viesse no reservado (o banco manda nulo), ele não sai.
    expect(reservado).not.toContain('Ana');
    expect(reservado).not.toContain('Clientes:');
    expect(reservado).not.toContain('LOCATION');

    const completo = arquivo(linhaColetiva({
      detalhe: 'completo', nome: 'Ana Souza, Bruno Lima', clientes: 2, telefone: '+5511999990000',
    }));
    expect(completo).toContain('DESCRIPTION:Degustação coletiva · presencial no buffet\\n2 clientes\\nClientes: Ana Souza\\, Bruno Lima\\n');
    expect(completo).toContain('\r\nLOCATION:Salão principal\r\n');
    expect(completo).not.toContain('Telefone');
    expect(completo).not.toContain('99999');
    expect(completo).not.toContain('Com: ');

    const vazia = arquivo(linhaColetiva({ clientes: 0 }));
    expect(vazia).toContain('presencial no buffet\\nSem clientes ainda\\n');
  });

  it('cancelada vira CANCELLED, livre e sem aviso; ativa tem o aviso de 30 minutos', () => {
    const cancelada = arquivo(linhaColetiva({ status: 'cancelado', clientes: 0 }));
    expect(cancelada).toContain('\r\nSTATUS:CANCELLED\r\n');
    expect(cancelada).toContain('\r\nTRANSP:TRANSPARENT\r\n');
    expect(cancelada).not.toContain('VALARM');
    expect(cancelada).toContain('\\nCancelado.\\n');
    expect(cancelada).not.toContain('Sem clientes ainda');
    const ativa = arquivo(linhaColetiva());
    expect(ativa).toContain('\r\nSTATUS:CONFIRMED\r\n');
    expect(ativa).toContain('\r\nTRIGGER:-PT30M\r\n');
  });

  it('a individual continua exatamente como antes', () => {
    const antes = eventoDoFeed(linha());
    // A RPC nova manda as duas colunas nulas na individual.
    expect(eventoDoFeed(linha({ degustacao_id: null, clientes: null }))).toEqual(antes);
    // Nem com a degustação preenchida a individual vira evento da degustação.
    expect(eventoDoFeed(linha({ degustacao_id: 'dd-individual', clientes: 1 }))).toEqual(antes);
    expect(antes.id).toBe('11111111-2222-3333-4444-555555555555');
    expect(antes.titulo).toBe('Degustação · Maria S.');
  });

  it('a função antiga (sem as colunas novas): o cliente da coletiva segue como compromisso', () => {
    const velha = linha({ tipo: 'degustacao_coletiva' });
    delete velha.degustacao_id;
    delete velha.clientes;
    const ev = eventoDoFeed(velha);
    expect(ev.id).toBe('11111111-2222-3333-4444-555555555555');
    expect(ev.titulo).toBe('Degustação coletiva · Maria S.');
  });

  it('o calendário junta os compromissos e a coletiva, cada um com o seu UID', () => {
    const r = calendarioDoFeed([linha(), linhaColetiva()], AGORA);
    expect(r.eventos).toBe(2);
    const uids = [...desdobrar(r.texto).matchAll(/\r\nUID:([^\r]+)\r\n/g)].map((m) => m[1]);
    expect(uids).toEqual([
      '11111111-2222-3333-4444-555555555555@regramais.regra3.com.br',
      `degustacao-${ID_DA_COLETIVA}@regramais.regra3.com.br`,
    ]);
  });
});

describe('a resposta do agenda-feed', () => {
  it('ok sem compromisso: calendário válido e vazio', () => {
    const r = calendarioDoFeed([linha({ id: null, inicio: null, fim: null })], AGORA);
    expect(r.situacao).toBe('ok');
    expect(r.eventos).toBe(0);
    expect(r.texto).not.toContain('BEGIN:VEVENT');
    expect(r.texto).toContain('END:VCALENDAR');
    // A RFC 5545 (3.6) exige pelo menos um componente: o fuso vai sempre.
    expect(r.texto).toContain('BEGIN:VTIMEZONE\r\nTZID:America/Sao_Paulo');
  });

  it('revogado e sem acesso devolvem calendário vazio; nenhuma linha é desconhecido', () => {
    for (const situacao of ['revogado', 'sem_acesso'] as const) {
      const r = calendarioDoFeed([{ ...linha(), situacao }], AGORA);
      expect(r.situacao).toBe(situacao);
      expect(r.texto).not.toContain('BEGIN:VEVENT');
    }
    expect(calendarioDoFeed([], AGORA).situacao).toBe('desconhecido');
  });

  it('o token sai do fim do caminho e precisa de 43 caracteres base64url', () => {
    expect(tokenDoCaminho(`/agenda-feed/${TOKEN}.ics`)).toBe(TOKEN);
    expect(tokenDoCaminho(`/functions/v1/agenda-feed/${TOKEN}`)).toBe(TOKEN);
    expect(tokenTemFormato(TOKEN)).toBe(true);
    expect(tokenTemFormato(TOKEN.slice(1))).toBe(false);
    expect(tokenTemFormato(`${TOKEN.slice(1)}=`)).toBe(false);
    expect(tokenTemFormato(`${TOKEN.slice(1)}/`)).toBe(false);
  });

  it('o sha256 é o mesmo do extensions.digest do banco', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('o ETag não muda só porque a hora da busca mudou', () => {
    const a = montarCalendario({ eventos: [eventoDoFeed(linha())], agora: AGORA });
    const b = montarCalendario({ eventos: [eventoDoFeed(linha())], agora: new Date('2026-09-28T09:00:00Z') });
    expect(a).not.toBe(b);
    expect(semCarimbo(a)).toBe(semCarimbo(b));
    expect(semCarimbo(a)).not.toContain('DTSTAMP');
  });

  it('If-None-Match confere com W/, lista e asterisco', () => {
    expect(etagConfere('W/"abc"', 'W/"abc"')).toBe(true);
    expect(etagConfere('"abc"', 'W/"abc"')).toBe(true);
    expect(etagConfere('"x", W/"abc"', 'W/"abc"')).toBe(true);
    expect(etagConfere('*', 'W/"abc"')).toBe(true);
    expect(etagConfere('W/"outro"', 'W/"abc"')).toBe(false);
    expect(etagConfere(null, 'W/"abc"')).toBe(false);
  });
});

describe('os links da tela', () => {
  it('Google modelo: 14h de Brasília vira 17h UTC, com fuso e texto escapado', () => {
    const url = linkGoogleModelo(compromisso(), 'Degustação · Maria Souza', 'Linha 1\nLinha 2');
    expect(url.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE&')).toBe(true);
    expect(url).toContain('&dates=20260930T170000Z/20260930T190000Z&');
    expect(url).toContain(`&text=${encodeURIComponent('Degustação · Maria Souza')}&`);
    expect(url).toContain(`&details=${encodeURIComponent('Linha 1\nLinha 2')}`);
    expect(url).toContain(`&location=${encodeURIComponent('Salão principal')}`);
    expect(url.endsWith('&ctz=America/Sao_Paulo')).toBe(true);
  });

  it('webcal para o iPhone e o Outlook com o endereço codificado', () => {
    const feed = urlDoFeed(TOKEN, 'https://gfdabsaqhsupikvpcbge.supabase.co/');
    expect(feed).toBe(`https://gfdabsaqhsupikvpcbge.supabase.co/functions/v1/agenda-feed/${TOKEN}.ics`);
    expect(linkWebcal(feed)).toBe(`webcal://gfdabsaqhsupikvpcbge.supabase.co/functions/v1/agenda-feed/${TOKEN}.ics`);
    expect(linkOutlookAssinar(feed)).toContain(`addfromweb?url=${encodeURIComponent(feed)}&name=`);
  });

  it('a cópia de um compromisso: UID próprio, aviso e nada de restrições nem motivo', () => {
    const texto = desdobrar(arquivoIcsDeUm(compromisso(), 'Degustação · Maria Souza', AGORA));
    expect(texto).toContain('\r\nUID:c-1-copia@regramais.regra3.com.br\r\n');
    expect(texto).toContain('\r\nDTSTART:20260930T170000Z\r\n');
    expect(texto).toContain('\r\nSEQUENCE:2\r\n');
    expect(texto).toContain('\r\nTRIGGER:-PT30M\r\n');
    expect(texto).toContain('\r\nLOCATION:Salão principal\r\n');
    expect(texto).not.toContain('Glúten');
    expect(texto).not.toContain('Não levar');
    expect(texto).not.toContain('REFRESH-INTERVAL');
    expect(nomeDoArquivoIcs(compromisso())).toBe('regra-compromisso-2026-09-30-1400.ics');
    expect(eventoAvulso({ id: 'x', inicio: '2026-09-30T17:00:00Z', fim: '2026-09-30T18:00:00Z', titulo: 't' }, AGORA))
      .toContain('\r\nSTATUS:CONFIRMED\r\n');
  });

  it('a situação em horário de Brasília', () => {
    const s = {
      ligado: true, criado_em: '2026-09-20T12:00:00Z', ultimo_acesso_em: '2026-09-27T17:20:00Z',
      detalhe: 'reservado' as const, incluir_follow_up: true,
    };
    expect(rotuloDaSituacao(s, AGORA)).toBe('Ligado desde 20/09 · última leitura hoje 14:20');
    expect(rotuloDaSituacao({ ...s, ultimo_acesso_em: null }, AGORA)).toBe('Ligado desde 20/09 · nenhuma leitura ainda');
    expect(rotuloDaSituacao({ ...s, ligado: false }, AGORA)).toBe('Desligado');
  });
});

describe('a cópia da coletiva', () => {
  it('a descrição da cópia de um compromisso segue a mesma', () => {
    expect(descricaoDaCopia(compromisso(), AGORA)).toBe([
      'Degustação individual · presencial no buffet',
      'Com: Maria Souza',
      '',
      'Cópia feita em 27/09: se o compromisso mudar no Regra+, esta cópia não muda.',
      'https://regramais.regra3.com.br/comercial/agenda',
    ].join('\n'));
  });

  it('copia a degustação: UID de cópia dela, quantos clientes e nada do que é interno', () => {
    const texto = desdobrar(arquivoIcsDaDegustacao(degustacao(), AGORA));
    expect(texto).toContain(`\r\nUID:degustacao-${ID_DA_COLETIVA}-copia@regramais.regra3.com.br\r\n`);
    expect(texto).toContain('\r\nSUMMARY:Degustação coletiva · 3 clientes\r\n');
    expect(texto).toContain('\r\nDTSTART:20261003T170000Z\r\n');
    expect(texto).toContain('\r\nSEQUENCE:4\r\n');
    expect(texto).toContain('\r\nLOCATION:Salão principal\r\n');
    expect(texto).toContain('\r\nSTATUS:CONFIRMED\r\n');
    expect(texto).toContain('\r\nTRIGGER:-PT30M\r\n');
    expect(texto).toContain('DESCRIPTION:Degustação coletiva · presencial no buffet\\n3 clientes\\n');
    expect(texto).toContain('se a degustação mudar no Regra+');
    expect(texto).not.toContain('bolo');
    expect(texto).not.toContain('REFRESH-INTERVAL');
    expect(nomeDoArquivoIcs(degustacao(), 'degustacao-coletiva')).toBe('regra-degustacao-coletiva-2026-10-03-1400.ics');
  });

  it('o título da cópia: singular, sem cliente e cancelada', () => {
    expect(tituloDaCopiaDaDegustacao(degustacao({ inscritos: 1 }))).toBe('Degustação coletiva · 1 cliente');
    expect(tituloDaCopiaDaDegustacao(degustacao({ inscritos: 0 }))).toBe('Degustação coletiva · sem clientes ainda');
    expect(tituloDaCopiaDaDegustacao(degustacao({ inscritos: 0, status: 'cancelada' }))).toBe('Degustação coletiva');
    // Depois de acontecer, quem veio ou faltou continua contando (inscritos), como no feed.
    expect(tituloDaCopiaDaDegustacao(degustacao({ inscritos: 3, confirmados: 0, pedidos: 0 })))
      .toBe('Degustação coletiva · 3 clientes');
    const cancelada = desdobrar(arquivoIcsDaDegustacao(degustacao({ inscritos: 0, status: 'cancelada' }), AGORA));
    expect(cancelada).toContain('\r\nSTATUS:CANCELLED\r\n');
    expect(cancelada).toContain('\\nCancelada.\\n');
  });
});

describe('o botão Pôr na minha agenda', () => {
  const abrirMenu = () => {
    // Pelo teclado: o jsdom não tem PointerEvent, que é por onde o Radix abre.
    fireEvent.keyDown(screen.getByRole('button', { name: /Pôr na minha agenda/ }), { key: 'Enter' });
  };
  let abrir: MockInstance<typeof window.open>;

  beforeEach(() => {
    useDegustacao.mockReset();
    toast.error.mockReset();
    abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
  });
  afterEach(() => abrir.mockRestore());

  it('do cliente de uma coletiva copia a degustação, com quantos clientes', () => {
    useDegustacao.mockReturnValue({ data: degustacao(), isError: false });
    render(createElement(PorNaMinhaAgenda, { compromisso: clienteDaColetiva(), titulo: 'Degustação coletiva · Ana Souza' }));
    expect(useDegustacao).toHaveBeenCalledWith(ID_DA_COLETIVA);
    abrirMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /Google Agenda/ }));
    expect(abrir).toHaveBeenCalledTimes(1);
    const url = String(abrir.mock.calls[0][0]);
    expect(url).toContain(`&text=${encodeURIComponent('Degustação coletiva · 3 clientes')}&`);
    expect(url).not.toContain(encodeURIComponent('Ana Souza'));
    expect(url).toContain('&dates=20261003T170000Z/20261003T190000Z&');
  });

  it('o arquivo da coletiva sai com o nome da degustação', () => {
    useDegustacao.mockReturnValue({ data: degustacao(), isError: false });
    const criar = vi.fn((_: Blob) => 'blob:x');
    Object.assign(URL, { createObjectURL: criar, revokeObjectURL: vi.fn() });
    const baixados: string[] = [];
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      baixados.push(this.download);
    });
    render(createElement(PorNaMinhaAgenda, { compromisso: clienteDaColetiva(), titulo: 'Degustação coletiva · Ana Souza' }));
    abrirMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /Apple ou Outlook/ }));
    clique.mockRestore();
    expect(toast.error).not.toHaveBeenCalled();
    expect(baixados).toEqual(['regra-degustacao-coletiva-2026-10-03-1400.ics']);
    expect(criar).toHaveBeenCalledTimes(1);
    expect(criar.mock.calls[0][0].type).toBe('text/calendar;charset=utf-8');
  });

  it('enquanto a degustação não chega, o botão espera', () => {
    useDegustacao.mockReturnValue({ data: undefined, isError: false });
    render(createElement(PorNaMinhaAgenda, { compromisso: clienteDaColetiva(), titulo: 'Degustação coletiva · Ana Souza' }));
    expect(screen.getByRole('button', { name: /Pôr na minha agenda/ })).toBeDisabled();
  });

  it('os outros tipos copiam o compromisso, sem ler degustação', () => {
    useDegustacao.mockReturnValue({ data: undefined, isError: false });
    render(createElement(PorNaMinhaAgenda, { compromisso: compromisso({ degustacao_id: 'dd-individual' }), titulo: 'Degustação individual · Maria Souza' }));
    expect(useDegustacao).toHaveBeenCalledWith(null);
    abrirMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /Google Agenda/ }));
    const url = String(abrir.mock.calls[0][0]);
    expect(url).toContain(`&text=${encodeURIComponent('Degustação individual · Maria Souza')}&`);
    expect(url).toContain('&dates=20260930T170000Z/20260930T190000Z&');
  });
});

describe('as chamadas das RPCs', () => {
  beforeEach(() => rpc.mockReset());

  it('gerar manda o detalhe e os follow ups e devolve o endereço do agenda-feed', async () => {
    rpc.mockResolvedValue({ data: TOKEN, error: null });
    const url = await gerarLink('completo', false);
    expect(rpc).toHaveBeenCalledWith('crm_agenda_link_gerar', { _detalhe: 'completo', _incluir_follow_up: false });
    expect(url.endsWith(`/functions/v1/agenda-feed/${TOKEN}.ics`)).toBe(true);
  });

  it('a mensagem do banco sobe como está', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Sua conta não está cadastrada no CRM deste buffet' } });
    await expect(gerarLink('reservado', true)).rejects.toMatchObject({ message: 'Sua conta não está cadastrada no CRM deste buffet' });
  });

  it('a situação vem da primeira linha', async () => {
    rpc.mockResolvedValue({ data: [{ ligado: false, criado_em: null, ultimo_acesso_em: null, detalhe: null, incluir_follow_up: null }], error: null });
    expect((await situacaoDoLink()).ligado).toBe(false);
    expect(rpc).toHaveBeenCalledWith('crm_agenda_link_situacao');
  });
});

describe('a janela Ligar ao meu celular', () => {
  beforeEach(() => { rpc.mockReset(); toast.success.mockReset(); toast.error.mockReset(); });

  const abrir = () => render(createElement(
    QueryClientProvider,
    { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
    createElement(LigarCelularDialog, { aberto: true, onFechar: () => {} }),
  ));

  it('desligada: escolhe o detalhe e gera o link, que aparece uma vez com as abas', async () => {
    let ligado = false;
    rpc.mockImplementation(async (nome: string) => {
      if (nome === 'crm_agenda_link_gerar') { ligado = true; return { data: TOKEN, error: null }; }
      return {
        data: [ligado
          ? { ligado: true, criado_em: new Date().toISOString(), ultimo_acesso_em: null, detalhe: 'completo', incluir_follow_up: true }
          : { ligado: false, criado_em: null, ultimo_acesso_em: null, detalhe: null, incluir_follow_up: null }],
        error: null,
      };
    });
    abrir();
    fireEvent.click(await screen.findByRole('radio', { name: /Com nome e telefone do cliente/ }));
    fireEvent.click(screen.getByRole('button', { name: /Gerar link/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('crm_agenda_link_gerar', { _detalhe: 'completo', _incluir_follow_up: true }));
    const campo = await screen.findByRole('textbox', { name: 'Seu link' });
    expect((campo as HTMLInputElement).value.endsWith(`/functions/v1/agenda-feed/${TOKEN}.ics`)).toBe(true);
    expect(screen.getByText(/só aparece esta vez/)).toBeInTheDocument();
    for (const aba of ['iPhone', 'Android e Google', 'Outlook']) expect(screen.getByRole('button', { name: aba })).toBeInTheDocument();
    expect(await screen.findByText(/Ligado desde/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gerar outro link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desligar' })).toBeInTheDocument();
  });

  it('ligada sem o link na mão: mostra a situação e não tem como rever o link', async () => {
    rpc.mockResolvedValue({
      data: [{ ligado: true, criado_em: '2026-09-20T12:00:00Z', ultimo_acesso_em: null, detalhe: 'reservado', incluir_follow_up: false }],
      error: null,
    });
    abrir();
    expect(await screen.findByText('Ligado desde 20/09 · nenhuma leitura ainda')).toBeInTheDocument();
    expect(screen.getByText('Só o tipo e o primeiro nome · sem follow ups')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Seu link' })).toBeNull();
  });

  it('sem acesso ao CRM: a mensagem do banco aparece', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Sua conta não tem acesso ao CRM de um buffet' } });
    abrir();
    expect(await screen.findByText('Sua conta não tem acesso ao CRM de um buffet')).toBeInTheDocument();
  });
});

describe('a migração, a Edge Function e o config', () => {
  const sql = ler('supabase/migrations/20260927150000_agenda_no_celular.sql');
  const rollback = ler('supabase/migrations/ROLLBACK-20260927150000_agenda_no_celular.sql');
  const funcao = ler('supabase/functions/agenda-feed/index.ts');
  const ics = ler('supabase/functions/_shared/ics.ts');

  it('segue o padrão do projeto: sem travessão e lock_timeout antes da primeira DDL', () => {
    for (const [nome, texto] of [['migração', sql], ['rollback', rollback]] as const) {
      expect(texto, nome).not.toContain('—');
      const trava = texto.indexOf("set local lock_timeout = '5s';");
      expect(trava, nome).toBeGreaterThan(-1);
      expect(trava, nome).toBeLessThan(texto.search(/^(alter|create|drop|revoke|grant|insert|comment) /m));
    }
    expect((sql.split('$fn$').length - 1) % 2).toBe(0);
  });

  it('a tabela tem RLS ligado, nenhuma política e nenhum grant para authenticated', () => {
    expect(sql).toContain('alter table public.crm_agenda_link enable row level security;');
    expect(sql).toContain('revoke all on public.crm_agenda_link from public, anon, authenticated;');
    expect(sql).not.toMatch(/create policy [^\n]* on public\.crm_agenda_link/);
    expect(sql).not.toMatch(/grant [^\n]* on (table )?public\.crm_agenda_link /);
  });

  it('guarda só o hash, um link ativo por pessoa', () => {
    expect(sql).toMatch(/token_hash\s+text not null unique/);
    expect(sql).not.toMatch(/^\s+token\s+text/m);
    expect(sql).toMatch(/create unique index if not exists uq_crm_agenda_link_ativo on public\.crm_agenda_link \(usuario_id\)\s+where revogado_em is null;/);
    expect(sql).toContain("encode(extensions.digest(_token, 'sha256'), 'hex')");
    expect(sql).toContain('extensions.gen_random_bytes(32)');
  });

  it('a leitura do calendário só com a chave de serviço', () => {
    expect(sql).toContain('revoke execute on function public.crm_agenda_feed_ler(text) from public, anon, authenticated;');
    expect(sql).toContain('grant execute on function public.crm_agenda_feed_ler(text) to service_role;');
    expect(sql).not.toMatch(/grant execute on function public\.crm_agenda_feed_ler\(text\) to [^\n]*authenticated/);
    for (const f of ['crm_agenda_link_gerar(text, boolean)', 'crm_agenda_link_desligar()', 'crm_agenda_link_situacao()']) {
      expect(sql, f).toContain(`revoke execute on function public.${f} from public, anon;`);
      expect(sql, f).toContain(`grant execute on function public.${f} to authenticated;`);
    }
  });

  it('toda função security definer fixa o search_path', () => {
    const blocos = sql.split('create or replace function').slice(1);
    expect(blocos).toHaveLength(5);
    for (const b of blocos) {
      const cabecalho = b.slice(0, b.indexOf('$fn$'));
      expect(cabecalho).toContain("set search_path to ''");
    }
  });

  it('o acesso ao CRM se confere como a pessoa, só dentro da função', () => {
    expect(sql).toContain("perform set_config('request.jwt.claims',");
    expect(sql).toMatch(/set_config\('request\.jwt\.claims',\s*coalesce\(_claims_antes, ''\), true\)/);
    expect(sql).toContain('_tem_acesso := coalesce(_empresa_hoje = _l.empresa_id, false);');
    expect(sql).toContain("c.status = 'solicitado' and c.origem <> 'ia'");
    expect(sql).toContain('limit 500');
  });

  it('a Edge Function nunca põe o endereço nem o token no log', () => {
    const logs = funcao.split('\n').filter((l) => /console\.(log|error|warn|info)/.test(l));
    expect(logs.length).toBeGreaterThan(0);
    for (const l of logs) expect(l, l).not.toMatch(/req\.url|token|pathname|hash/i);
    expect(funcao).toContain('text/calendar; charset=utf-8');
    expect(funcao).toContain('inline; filename="regra-agenda.ics"');
    expect(funcao).toContain('private, max-age=300');
    expect(funcao).toContain('X-Robots-Tag');
    expect(funcao).toContain('status: 304');
    expect(funcao).toContain('405');
  });

  it('o ics.ts é puro: sem Deno e sem import remoto', () => {
    expect(ics).not.toMatch(/Deno\.[A-Za-z]/);
    expect(ics).not.toMatch(/^import /m);
  });

  it('o config publica a função sem verificação de JWT', () => {
    expect(ler('supabase/config.toml')).toMatch(/\[functions\.agenda-feed\]\nverify_jwt = false/);
  });

  it('os textos de tela não têm travessão', () => {
    for (const f of ['src/components/crm/LigarCelularDialog.tsx', 'src/components/crm/PorNaMinhaAgenda.tsx', 'src/lib/agenda-celular.ts']) {
      expect(ler(f), f).not.toContain('—');
    }
    expect(ics).not.toContain('—');
  });
});
