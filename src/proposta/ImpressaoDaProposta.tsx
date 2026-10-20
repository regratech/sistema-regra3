import { useEffect, type ReactNode } from 'react';
import { Folha } from './modelos/comum/folha';
import type { ManifestoModelo, PaginaDaProposta } from './modelos/tipos';
import { esperarFontesEFotos } from './esperar-fontes-e-fotos';
import './modelos/comum/folha.css';
import './impressao.css';

/**
 * Todas as páginas da proposta no tamanho do modelo, uma por folha (seção 9.5 do gerador). Quando as fontes e as fotos
 * terminam de carregar, abre a impressão do navegador ("Salvar como PDF").
 *
 * Trazido do gerador de cardápios em 16/10/2026 (src/features/proposta/impressao.tsx): só a parte do leiaute. A rota,
 * a leitura do cardápio e a montagem dos dados ficaram lá; aqui a tela que usa este componente entrega as páginas já
 * prontas (`modelo.paginas(dados, apoio)`), o manifesto do modelo (o tamanho da folha) e as cores da proposta
 * (`dados.cores`). O que não é a proposta (menu do app, botões) precisa sumir na impressão: a classe `nao-imprimir`
 * (de impressao.css) ou `print:hidden` do Tailwind.
 */
export function ImpressaoDaProposta(props: {
  manifesto: ManifestoModelo;
  /** As cores escolhidas pela equipe (`dados.cores`); o modelo completa com as suas. */
  cores: Readonly<Record<string, string>>;
  paginas: readonly PaginaDaProposta[];
  /** Botões acima das páginas (Voltar, Imprimir…): aparecem na tela e somem na impressão. */
  barra?: ReactNode;
  /** O nome que o navegador sugere para o PDF (o título da janela enquanto a impressão está aberta). */
  nomeDoArquivo?: string;
  /** true (padrão) = abre a impressão sozinha quando as fontes e as fotos carregam. */
  imprimirSozinho?: boolean;
}) {
  const { manifesto, cores, paginas, barra, nomeDoArquivo, imprimirSozinho = true } = props;
  const { largura, altura } = manifesto.formato;

  useEffect(() => {
    if (!imprimirSozinho || paginas.length === 0) return;
    let cancelada = false;
    const tituloAntes = document.title;
    // O nome do arquivo que o navegador sugere para o PDF.
    if (nomeDoArquivo) document.title = nomeDoArquivo;
    void esperarFontesEFotos().then(() => {
      if (!cancelada) window.print();
    });
    return () => {
      cancelada = true;
      document.title = tituloAntes;
    };
  }, [imprimirSozinho, nomeDoArquivo, paginas.length]);

  return (
    <div className="bg-muted py-4 print:bg-transparent print:p-0">
      {/* O tamanho da folha é o do modelo (A4 vertical ou 16:9), sem margens: uma página do modelo por folha. */}
      <style>{`@page { size: ${largura}mm ${altura}mm; margin: 0; }`}</style>
      {barra && <div className="barra-da-impressao mx-auto mb-4 flex max-w-3xl flex-wrap items-center gap-3 px-4">{barra}</div>}
      {paginas.map((pagina) => (
        <div key={pagina.chave} className="pagina-impressa">
          <Folha manifesto={manifesto} cores={cores}>
            {pagina.conteudo}
          </Folha>
        </div>
      ))}
    </div>
  );
}
