// A proposta (ou o resumo) pronta para salvar em PDF, numa aba só dela
// (/produtos/precificacao/:id/proposta/imprimir?doc=proposta|resumo), pedido
// da dona de 16/10/2026. Sem o menu e o topo do app (App.tsx não os põe nesta
// rota): só o documento, que abre a impressão do navegador sozinho quando as
// letras e as fotos terminam de carregar. É feita do que está gravado.
import { useEffect, useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Printer, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ResumoImpresso from '@/components/proposta/ResumoImpresso';
import { caminhosDasFotos, dadosDaProposta, hojeNoComputador, nomeDoPdf, useEnderecosDasFotos, useProposta } from '@/hooks/use-proposta';
import { investimentoDaProposta } from '@/proposta/montar';
import { ImpressaoDaProposta, esperarFontesEFotos, modeloPorId, type ApoioDoModelo } from '@/proposta/nucleo';
import '@/proposta/impressao.css';

function Recado({ children }: { children: string }) {
  return <p className="mx-auto mt-10 max-w-md px-4 text-center text-[13.5px] text-muted-foreground">{children}</p>;
}

export default function PropostaImpressaoPage() {
  const { id } = useParams<{ id: string }>();
  const [busca] = useSearchParams();
  const doc = busca.get('doc') === 'resumo' ? 'resumo' : 'proposta';
  const { carregada, perfil: perfilQ } = useProposta(id);
  const c = carregada.data ?? null;
  // O perfil do buffet entra no documento: espera ele chegar (ou ver que não tem).
  const perfilPronto = !c?.orcamento.empresa_id || perfilQ.isSuccess || perfilQ.isError;
  const perfil = perfilQ.data ?? null;
  const caminhos = useMemo(() => caminhosDasFotos(c?.visual ?? null, perfil), [c, perfil]);
  const fotos = useEnderecosDasFotos(caminhos);
  // As fotos só entram no documento com o link assinado (o caminho do bucket não abre).
  const fotosProntas = fotos.prontas;
  const apoio = useMemo<ApoioDoModelo>(() => ({ urlDaFoto: fotos.urlDaFoto }), [fotos.urlDaFoto]);
  const hoje = useMemo(() => hojeNoComputador(), []);
  const dados = useMemo(() => (c && perfilPronto ? dadosDaProposta(c, c.visual, perfil, hoje) : null), [c, perfil, perfilPronto, hoje]);
  const modelo = modeloPorId(c?.visual.modelo_id);
  const paginas = useMemo(() => (modelo && dados && fotosProntas ? modelo.paginas(dados, apoio) : []), [modelo, dados, apoio, fotosProntas]);
  const nome = c ? nomeDoPdf(doc, c.cliente.nome, c.orcamento.nome) : '';
  const pronto = !!dados && fotosProntas;

  // O resumo: o nome do arquivo e a impressão (a proposta faz isso no ImpressaoDaProposta).
  useEffect(() => {
    if (doc !== 'resumo' || !pronto) return;
    let cancelada = false;
    const antes = document.title;
    document.title = nome;
    void esperarFontesEFotos().then(() => { if (!cancelada) window.print(); });
    return () => { cancelada = true; document.title = antes; };
  }, [doc, pronto, nome]);

  if (carregada.isError) return <Recado>{`Não foi possível abrir: ${(carregada.error as Error).message}`}</Recado>;
  if (carregada.isSuccess && !c) return <Recado>Orçamento não encontrado.</Recado>;
  if (!pronto || !c || !dados) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  const barra = (
    <>
      <Button size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir ou salvar em PDF</Button>
      <Button size="sm" variant="ghost" onClick={() => window.close()}><X className="h-4 w-4" /> Fechar</Button>
    </>
  );

  if (doc === 'resumo') {
    return (
      <div className="min-h-screen bg-muted py-4 print:bg-transparent print:p-0">
        {/* A folha A4 (o tamanho e o papel branco) é do próprio resumo. */}
        <div className="barra-da-impressao nao-imprimir mx-auto mb-4 flex max-w-3xl flex-wrap items-center gap-3 px-4 print:hidden">{barra}</div>
        <div>
          <ResumoImpresso dados={dados} investimento={investimentoDaProposta(c.preco, c.orcamento.convidados, c.visual)} urlDaFoto={fotos.urlDaFoto}
            convidados={c.orcamento.convidados} hoje={hoje} />
        </div>
      </div>
    );
  }

  if (!modelo) return <Recado>Escolha o modelo da proposta na aba Visual e PDF do orçamento e salve antes de imprimir.</Recado>;
  return (
    <ImpressaoDaProposta
      manifesto={modelo.manifesto}
      cores={dados.cores}
      paginas={paginas}
      barra={<span className="nao-imprimir flex flex-wrap items-center gap-3 print:hidden">{barra}</span>}
      nomeDoArquivo={nome}
    />
  );
}
