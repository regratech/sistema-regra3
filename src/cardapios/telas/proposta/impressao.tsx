import { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alerta, Carregando } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { calcularCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { montarProposta } from '@/cardapios/nucleo/proposta/dados';
import { useBuffet, useCardapioParaImprimir, useCatalogo } from '@/cardapios/lib/consultas';
import { FolhaDaPagina } from '@/cardapios/modelos/comum/previa';
import { modeloPorId } from '@/cardapios/modelos/registro';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { APOIO_DA_PROPOSTA, hojeNoComputador } from './proposta';
import './proposta.css';

/**
 * Rota /cardapios/:id/imprimir (seção 9.5): todas as páginas da proposta no tamanho do modelo, uma por folha.
 * Quando as fontes e as fotos terminam de carregar, abre a impressão do navegador ("Salvar como PDF").
 */
export function RotaDeImpressao() {
  const { id = '' } = useParams();
  const catalogo = useCatalogo();
  const buffet = useBuffet();
  const consulta = useCardapioParaImprimir(id);
  // A proposta de um cliente volta para a tela curta dela (o passo Visual e PDF, de onde o PDF é baixado).
  const daProposta = consulta.data?.uso === 'cliente';
  const voltar = (
    <Button variant="outline" asChild>
      {/* MUDANÇA NO REGRA+: os endereços vêm de `caminhos` (o gerador os escrevia à mão) */}
      <Link to={daProposta ? `${caminhos.proposta(id)}?passo=visual` : caminhos.cardapio(id)}>Voltar ao cardápio</Link>
    </Button>
  );

  const falha = consulta.error ?? catalogo.error;
  if (falha) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Alerta>{falha.message}</Alerta>
        {voltar}
      </div>
    );
  }
  // Meu buffet entra nas páginas: espera a resposta (com erro, imprime com o que o cardápio tem)
  if (!consulta.data || !catalogo.data || buffet.isPending) return <Carregando texto="Montando a proposta…" />;
  return <Impressao cardapio={consulta.data} indice={catalogo.data} buffet={buffet.data ?? null} voltar={voltar} />;
}

function Impressao({ cardapio, indice, buffet, voltar }: { cardapio: Cardapio; indice: IndiceCatalogo; buffet: PerfilDoBuffet | null; voltar: JSX.Element }) {
  const modelo = modeloPorId(cardapio.proposta.templateId);
  const paginas = useMemo(() => {
    if (!modelo) return [];
    const dados = montarProposta(cardapio, calcularCardapio(cardapio, indice), indice, hojeNoComputador(), buffet);
    return modelo.paginas(dados, APOIO_DA_PROPOSTA).map((pagina) => ({ pagina, dados }));
  }, [cardapio, indice, modelo, buffet]);

  useEffect(() => {
    if (!modelo) return;
    let cancelada = false;
    const tituloAntes = document.title;
    // O nome do arquivo que o navegador sugere para o PDF.
    document.title = cardapio.nome;
    void esperarFontesEFotos().then(() => {
      if (!cancelada) window.print();
    });
    return () => {
      cancelada = true;
      document.title = tituloAntes;
    };
  }, [modelo, cardapio.nome]);

  if (!modelo) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Alerta tipo="info">Escolha um modelo no passo 1 antes de baixar o PDF.</Alerta>
        {voltar}
      </div>
    );
  }
  const { largura, altura } = modelo.manifesto.formato;
  return (
    <div className="impressao-do-cardapio bg-muted py-4 print:bg-transparent print:p-0">
      {/* MUDANÇA NO REGRA+: a classe `impressao-do-cardapio` prende o CSS da folha a esta tela (ver proposta.css). O fundo branco no papel vale só enquanto esta tela está montada (o body do app tem fundo próprio) */}
      <style>{`@page { size: ${largura}mm ${altura}mm; margin: 0; }\n@media print { body { background: #fff !important; } }`}</style>
      <div className="barra-da-impressao mx-auto mb-4 flex max-w-3xl flex-wrap items-center gap-3 px-4">
        {voltar}
        <Button onClick={() => window.print()}>Imprimir ou salvar PDF</Button>
        <p className="text-sm text-muted-foreground">Na janela de impressão, escolha “Salvar como PDF” como destino.</p>
      </div>
      {paginas.map(({ pagina, dados }) => (
        <div key={pagina.chave} className="pagina-impressa">
          <FolhaDaPagina modelo={modelo} dados={dados} pagina={pagina} />
        </div>
      ))}
    </div>
  );
}

/** Espera as fontes da página e as fotos (as de <img> e as de <image> dos SVG); uma foto que não carrega espera até 10 s. */
export async function esperarFontesEFotos(): Promise<void> {
  await document.fonts?.ready;
  const enderecos = new Set<string>();
  document.querySelectorAll('img').forEach((imagem) => enderecos.add(imagem.currentSrc || imagem.src));
  document.querySelectorAll('image').forEach((imagem) => {
    const endereco = imagem.getAttribute('href');
    if (endereco) enderecos.add(endereco);
  });
  await Promise.all(
    [...enderecos].map(
      (endereco) =>
        new Promise<void>((pronto) => {
          const imagem = new Image();
          imagem.onload = () => pronto();
          imagem.onerror = () => pronto();
          setTimeout(pronto, 10_000);
          imagem.src = endereco;
        }),
    ),
  );
  await document.fonts?.ready;
}
