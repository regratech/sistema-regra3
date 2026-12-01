/**
 * Preparação dos testes de tela: comparações do jest-dom (toBeInTheDocument…), o que falta no jsdom
 * (ResizeObserver, usado pelos componentes Radix; rolagem da janela), o `Request` que o roteador de dados
 * consegue criar e tela limpa entre um teste e outro.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { reiniciarApiParaTestes } from '@/cardapios/dados/api';

// MUDANÇA NO REGRA+: o gerador dá 30 s a cada teste (vitest.config.ts); aqui só os testes de tela que carregam este arquivo
// (o resto do Regra+ fica com o prazo padrão).
vi.setConfig({ testTimeout: 30_000 });

// MUDANÇA NO REGRA+: o 1º `findBy` do passo Finalizar (montar a prévia e as páginas do modelo) passa de 1 s quando a máquina está
// ocupada (suíte inteira, outros processos); o prazo padrão do testing-library fica em 5 s. Quem passa não espera mais.
configure({ asyncUtilTimeout: 5_000 });

class ResizeObserverDeTeste {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/**
 * O roteador de dados cria `new Request(url, { signal })` com o AbortSignal do jsdom, que o `Request` do Node
 * recusa. O app não tem loaders (não há o que cancelar), então o sinal recebido é descartado.
 */
class RequestSemSinal extends Request {
  constructor(entrada: RequestInfo | URL, opcoes: RequestInit = {}) {
    const { signal: _sinal, ...resto } = opcoes;
    super(entrada, resto);
  }
}

globalThis.ResizeObserver ??= ResizeObserverDeTeste;
globalThis.Request = RequestSemSinal;
window.scrollTo = () => undefined;

afterEach(() => {
  cleanup();
  reiniciarApiParaTestes(); // MUDANÇA NO REGRA+: a api é global aqui; sem isto um teste que esquece `prepararApi` usaria o servidor do anterior
  vi.unstubAllGlobals();
});
