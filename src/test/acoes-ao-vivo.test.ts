// Aviso do servidor não pode atropelar quem está escrevendo.
//
// A parte difícil do "ao vivo" não é receber o aviso: é escolher a HORA de
// obedecer a ele. Buscar de novo no meio de uma digitação joga fora o texto que
// ainda não chegou ao banco — o mesmo "a nota some enquanto digito" que já
// custou uma correção. Estes testes travam essa escolha.
import { describe, it, expect, beforeEach } from 'vitest';
import {
  marcarDigitacao,
  digitandoAgora,
  esquecerDigitacao,
  esperaDaRajada,
  FOLGA_DIGITACAO_MS,
  ESPERA_RAJADA_MS,
  TETO_RAJADA_MS,
} from '@/lib/acoes-ao-vivo';

/** A folga da gravação nas duas telas de detalhe. */
const FOLGA_DA_GRAVACAO_MS = 600;
const T = 1_000_000;

beforeEach(() => esquecerDigitacao());

describe('"tem gente escrevendo agora?"', () => {
  it('ninguém tocou no teclado: pode atualizar', () => {
    expect(digitandoAgora(T)).toBe(false);
  });

  it('tecla agora: não atualiza', () => {
    marcarDigitacao(T);
    expect(digitandoAgora(T)).toBe(true);
  });

  it('parou há pouco: ainda não atualiza', () => {
    marcarDigitacao(T);
    expect(digitandoAgora(T + FOLGA_DIGITACAO_MS - 1)).toBe(true);
  });

  it('passou a folga: pode atualizar', () => {
    marcarDigitacao(T);
    expect(digitandoAgora(T + FOLGA_DIGITACAO_MS)).toBe(false);
  });

  it('a folga da espera é MAIOR que a da gravação', () => {
    // É isto que faz a espera valer a pena: quando ela vence, o que foi
    // digitado já está no banco, então buscar de novo traz o texto certo em vez
    // de apagá-lo. Se um dia alguém encurtar esta folga abaixo dos 600ms da
    // gravação, o bug volta — e o teste quebra antes.
    expect(FOLGA_DIGITACAO_MS).toBeGreaterThan(FOLGA_DA_GRAVACAO_MS);
  });

  it('cada tecla empurra a espera para frente', () => {
    marcarDigitacao(T);
    marcarDigitacao(T + 2000);
    // Sem a segunda tecla, aqui já teria liberado.
    expect(digitandoAgora(T + 3000)).toBe(true);
  });
});

describe('juntar a rajada numa atualização só', () => {
  it('aviso isolado espera o tempo curto', () => {
    expect(esperaDaRajada(0)).toBe(ESPERA_RAJADA_MS);
  });

  it('no meio da rajada, continua esperando o tempo curto', () => {
    expect(esperaDaRajada(1200)).toBe(ESPERA_RAJADA_MS);
  });

  it('perto do teto, espera só o que falta', () => {
    expect(esperaDaRajada(TETO_RAJADA_MS - 200)).toBe(200);
  });

  it('estourou o teto: atualiza agora', () => {
    // Sem o teto, uma propagação do administrador (centenas de linhas, um aviso
    // atrás do outro) empurraria a atualização para sempre e a tela nunca se
    // corrigiria.
    expect(esperaDaRajada(TETO_RAJADA_MS)).toBe(0);
    expect(esperaDaRajada(TETO_RAJADA_MS + 5000)).toBe(0);
  });

  it('nunca devolve tempo negativo', () => {
    expect(esperaDaRajada(999_999)).toBeGreaterThanOrEqual(0);
  });
});
