// O vigia da versão das Encomendas: pergunta ao servidor o número que muda a cada
// gravação (GET /api/versao) e, quando ele muda, relê as consultas ['encomendas'].
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { chamarEncomendas } from './api';

/** Com a janela visível. */
export const INTERVALO_VISIVEL = 4_000;
/** Com a janela escondida. */
export const INTERVALO_ESCONDIDA = 10_000;

const lerVersao = async () => (await chamarEncomendas<{ versao: number }>('/api/versao')).versao;

/** Montado uma vez no layout da aba Encomendas. */
export function useVigiaDasEncomendas(): void {
  const consultas = useQueryClient();
  useEffect(() => {
    let ultima: number | undefined;
    let parado = false;
    let perguntando = false;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const agendar = () => {
      clearTimeout(temporizador);
      if (parado) return;
      const escondida = document.visibilityState === 'hidden';
      temporizador = setTimeout(conferir, escondida ? INTERVALO_ESCONDIDA : INTERVALO_VISIVEL);
    };

    function conferir() {
      if (parado || perguntando) return;
      perguntando = true;
      lerVersao()
        .then((versao) => {
          if (parado) return;
          // a primeira leitura só guarda o número
          if (ultima !== undefined && versao !== ultima) void consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
          ultima = versao;
        })
        .catch(() => undefined) // sem conexão agora: tenta de novo na próxima
        .finally(() => {
          perguntando = false;
          agendar();
        });
    }

    const voltou = () => {
      if (document.visibilityState !== 'hidden') conferir();
    };
    conferir();
    window.addEventListener('focus', voltou);
    document.addEventListener('visibilitychange', voltou);
    return () => {
      parado = true;
      clearTimeout(temporizador);
      window.removeEventListener('focus', voltou);
      document.removeEventListener('visibilitychange', voltou);
    };
  }, [consultas]);
}
