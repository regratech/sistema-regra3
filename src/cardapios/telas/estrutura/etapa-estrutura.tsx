import { useMemo } from 'react';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { titulosFixos } from '@/cardapios/nucleo/formatos';
import { formatarNumero } from '@/cardapios/nucleo/numeros';
import { partesParaMover, titulosDaEstrutura, type TituloDaEstrutura as Titulo } from '@/cardapios/nucleo/proposta/momentos';
import { plural } from '@/cardapios/lib/formato';
import { CampoConvidados } from '../cardapio/campo-convidados';
import { useEditor } from '../cardapio/editor';
import { AdicionarCategoria } from './adicionar-categoria';
import { ParteDaEstrutura } from './parte';
import { TituloDaEstrutura } from './titulo-da-estrutura';

/**
 * Passo 3: as páginas do cardápio e, em cada uma, as categorias com os itens (pedido de 29/09/2026). Cada categoria
 * diz se fica na mesma página da anterior ou se começa a página seguinte. No fim, um botão só: "Adicionar categoria".
 * As partes marcadas como adicional ficam à parte, em "Adicionais". O cardápio de um formato só de títulos (de
 * 28/09/2026) continua como era: os títulos, com as categorias de cada um.
 */
export function EtapaEstrutura() {
  return <Montagem modo="paginas" />;
}

/**
 * Passo 4 (fluxo de 30/09/2026): os itens de cada parte. O formato de cada serviço (passo 3) diz quantos itens cada
 * parte pede; aqui eles são escolhidos. Cada serviço é uma página do cardápio (pedido de 02/10/2026: não há mais o
 * passo Estrutura; a tela `EtapaEstrutura` fica guardada, fora do fluxo).
 */
export function EtapaItens() {
  return <Montagem modo="itens" />;
}

/** Os títulos (ou as páginas) com as partes: no passo 4, os itens; no passo 5, a ordem e as páginas. */
function Montagem({ modo }: { modo: 'itens' | 'paginas' }) {
  const { cardapio, indice, resultado, executar } = useEditor();
  const itens = modo === 'itens';
  const faltaTipo = cardapio.servicoId !== null && cardapio.tipoId === null;
  const titulos = useMemo(() => titulosDaEstrutura(cardapio, indice), [cardapio, indice]);
  const porTitulos = titulosFixos(cardapio).length > 0;
  const posicoes = new Map(cardapio.secoes.map((secao, posicao) => [secao.id, posicao]));
  const adicionais = cardapio.secoes.filter((secao) => secao.adicional);
  const primeiraDoCardapio = titulos[0]?.secoesIds[0];
  const parte = (secaoId: string, titulo?: Titulo) => {
    const posicao = posicoes.get(secaoId);
    if (posicao === undefined) return null;
    const vizinhas = partesParaMover(cardapio, indice, secaoId);
    return (
      <ParteDaEstrutura
        key={secaoId}
        secao={cardapio.secoes[posicao]}
        resultado={resultado.secoes[posicao]}
        primeira={vizinhas[0] === secaoId}
        ultima={vizinhas[vizinhas.length - 1] === secaoId}
        pagina={titulo && !porTitulos && secaoId !== primeiraDoCardapio ? { nova: titulo.secoesIds[0] === secaoId } : undefined}
        modo={modo}
      />
    );
  };

  return (
    <section>
      <Cabecalho
        titulo={itens ? 'Itens do cardápio' : 'Estrutura do cardápio'}
        texto={
          itens
            ? 'Escolha os itens de cada parte. O formato de cada serviço diz quantos itens cada parte pede.'
            : porTitulos
              ? 'Organize o cardápio: a ordem das partes e quais serviços ficam numa página só deles na proposta.'
              : 'Organize as páginas do cardápio: a ordem das partes e em que página cada uma fica.'
        }
      />
      {itens && (
      <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3">
        <CampoConvidados />
        {resultado.peso.porPessoa > 0 && (
          <p className="pb-2.5 text-sm text-muted-foreground">
            Cerca de <b className="numeros text-foreground">{formatarNumero(resultado.peso.porPessoa, 0)} g</b> de comida por pessoa
          </p>
        )}
      </div>
      )}

      {faltaTipo && (
        <Alerta tipo="info">
          Escolha o formato no passo 3 para montar as partes.{' '}
          <Button variant="link" className="h-auto p-0" onClick={() => executar({ tipo: 'irParaEtapa', etapa: 3 }, { semHistorico: true })}>
            Ir para Formato
          </Button>
        </Alerta>
      )}
      {!faltaTipo && cardapio.secoes.length === 0 && titulos.length === 0 && (
        <p className="mb-4 rounded-lg border border-dashed border-input bg-card/60 px-6 py-8 text-center text-muted-foreground">
          {itens ? 'Nenhuma categoria ainda. Escolha os serviços (passo 2) e o formato de cada um (passo 3), ou use "Adicionar categoria".' : 'Nenhuma categoria ainda: escolha os serviços e os formatos nos passos 2 e 3.'}
        </p>
      )}

      {porTitulos
        ? titulos.map((titulo) => (
            <TituloDaEstrutura key={titulo.id} titulo={titulo} modo={modo}>
              {titulo.secoesIds.map((secaoId) => parte(secaoId))}
            </TituloDaEstrutura>
          ))
        : titulos.map((titulo, posicao) => (
            <PaginaDaEstrutura key={titulo.id} titulo={titulo} numero={posicao + 1}>
              {titulo.secoesIds.map((secaoId) => parte(secaoId, titulo))}
            </PaginaDaEstrutura>
          ))}
      {adicionais.length > 0 && (
        <section aria-label="Adicionais" className="mb-8">
          <div className="mb-3 border-b border-border/80 pb-2">
            <h2 className="font-titulo text-xl font-semibold">Adicionais</h2>
            <p className="text-[13px] text-fraca">Fora do preço principal; aparecem na página Adicionais da proposta.</p>
          </div>
          {adicionais.map((secao) => parte(secao.id))}
        </section>
      )}
      {itens && !faltaTipo && !porTitulos && <AdicionarCategoria paginaId={titulos.length === 0 ? null : titulos[titulos.length - 1].id} />}
    </section>
  );
}

/** Uma página do cardápio na Estrutura: o número, o título que ela tem na proposta e as categorias dela. */
function PaginaDaEstrutura({ titulo, numero, children }: { titulo: Titulo; numero: number; children: React.ReactNode }) {
  const { ligar } = useEditor();
  return (
    <section aria-label={`Página ${numero}: ${titulo.titulo}`} className="mb-8">
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-1 border-b border-border/80 pb-2">
        <div className="min-w-[220px] max-w-[420px] flex-1">
          <span className="sobretitulo block px-1">Página {numero} do cardápio</span>
          <CampoTexto
            className="px-1 font-titulo text-xl font-semibold"
            rotulo={`Título da página ${numero}`}
            valor={titulo.titulo}
            {...ligar(`momento:${titulo.id}:titulo`, (valor: string) => ({ tipo: 'definirMomento', momentoId: titulo.id, campo: 'titulo', valor }))}
          />
        </div>
        <span className="pb-1 text-[13px] text-fraca">{plural(titulo.secoesIds.length, 'categoria', 'categorias')}</span>
      </div>
      {children}
    </section>
  );
}
