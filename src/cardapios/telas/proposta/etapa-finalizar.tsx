import { Palette, Type } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import type { ModeloDeProposta, PaginaDaProposta, TipoPagina } from '@/cardapios/modelos/tipos';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { useEditor } from '../cardapio/editor';
import { useSalvar } from '../cardapio/salvamento';
import { Abas } from './abas';
import { PreviaDaProposta } from './previa';
import { abrirSecaoDaPagina, APOIO_DA_PROPOSTA, avisosDaProposta, FALTA_O_NOME_DO_CLIENTE, ligarConcluir, useDadosDaProposta, useModeloEscolhido } from './proposta';
import { Cores } from './secoes';
import { Textos } from './textos';

/** A página da prévia escolhida: fica a mesma quando outras entram ou saem; se ela sair, o mesmo lugar (ou a última). */
export function usePaginaDaPrevia(paginas: readonly PaginaDaProposta[]) {
  const [escolhida, setEscolhida] = useState({ chave: '', posicao: 0 });
  const pelaChave = paginas.findIndex((pagina) => pagina.chave === escolhida.chave);
  const atual = pelaChave >= 0 ? pelaChave : Math.min(escolhida.posicao, paginas.length - 1);
  /** Só mostra a página (a aba Textos já está na seção certa). */
  const mostrar = (posicao: number) => setEscolhida({ chave: paginas[posicao].chave, posicao });
  const irPara = (posicao: number) => {
    mostrar(posicao);
    abrirSecaoDaPagina(paginas[posicao].tipo);
  };
  return { atual, irPara, mostrar };
}

/** "Página 3" ou "Páginas 5–7": onde as páginas desses tipos estão na prévia (nada quando o modelo não as tem). */
export const localizarNasPaginas =
  (paginas: readonly PaginaDaProposta[]) =>
  (...tipos: TipoPagina[]): string => {
    const posicoes = paginas.flatMap((pagina, posicao) => ((pagina.tipos ?? [pagina.tipo]).some((tipo) => tipos.includes(tipo)) ? [posicao + 1] : []));
    if (posicoes.length === 0) return '';
    const primeira = posicoes[0];
    const ultima = posicoes[posicoes.length - 1];
    return primeira === ultima ? `Página ${primeira}` : `Páginas ${primeira}–${ultima}`;
  };

/** As abas do passo 6, na ordem da tela. */
export type AbaDoPasso6 = 'textos' | 'cores';

/**
 * As abas do editor da proposta ("Textos e fotos", por página, e "Cores", da proposta inteira) com a prévia página a
 * página ao lado. Serve o passo 6 e o passo "Visual e PDF" da tela curta.
 */
export function AbasDaProposta(props: { modelo: ModeloDeProposta; dados: DadosProposta; abaInicial?: AbaDoPasso6 }) {
  const { modelo, dados, abaInicial } = props;
  const paginas = useMemo(() => modelo.paginas(dados, APOIO_DA_PROPOSTA), [modelo, dados]);
  const previa = usePaginaDaPrevia(paginas);
  const secao = { modelo, dados, onde: localizarNasPaginas(paginas), paginaDaPrevia: { pagina: paginas[previa.atual], numero: previa.atual + 1 } };
  /** A página escolhida na aba "Textos e fotos": a prévia mostra a primeira página dela (se ela está na proposta). */
  const verPaginaDe = (tipo: TipoPagina) => {
    const posicao = paginas.findIndex((pagina) => (pagina.tipos ?? [pagina.tipo]).includes(tipo));
    if (posicao >= 0) previa.mostrar(posicao);
  };
  return (
    <Abas
      inicial={abaInicial}
      aoLado={<PreviaDaProposta modelo={modelo} dados={dados} paginas={paginas} atual={previa.atual} irPara={previa.irPara} />}
      abas={[
        {
          id: 'textos',
          nome: 'Textos e fotos',
          texto: 'Escolha a página para ver os campos dela.',
          icone: Type,
          conteudo: <Textos {...secao} aoEscolher={verPaginaDe} />,
        },
        { id: 'cores', nome: 'Cores', texto: 'As cores valem para a proposta inteira.', icone: Palette, conteudo: <Cores {...secao} /> },
      ]}
    />
  );
}

/**
 * Passo 6 (seção 8): as abas "Textos e fotos" e "Cores" em cima (uma por vez) e a prévia página a página, grande, à
 * direita. As páginas do modelo entram todas, sempre (decisão da dona, 28/09/2026). `abaInicial`: a aba aberta ao entrar.
 */
export function EtapaFinalizar({ abaInicial = 'textos' }: { abaInicial?: AbaDoPasso6 }) {
  const { cardapio, executar } = useEditor();
  const modelo = useModeloEscolhido();
  const dados = useDadosDaProposta();
  const navegar = useNavigate();
  const { salvar } = useSalvar();
  const [faltaCliente, setFaltaCliente] = useState(false);
  // O botão "Concluir" do rodapé chama este mesmo concluir (o de agora, pela referência)
  const concluirAgora = useRef<() => void>(() => {});
  useEffect(() => ligarConcluir(() => concluirAgora.current()), []);
  if (!modelo) {
    return (
      <section>
        <Cabecalho titulo="Finalizar proposta" />
        <Alerta tipo="info">Escolha um modelo no passo 1 para montar as páginas.</Alerta>
        <Button onClick={() => executar({ tipo: 'irParaEtapa', etapa: 1 }, { semHistorico: true })}>Escolher o modelo</Button>
      </section>
    );
  }

  // A proposta de um cliente só conclui com o nome dele; o cardápio pronto é do buffet, sem cliente
  const semCliente = cardapio.uso === 'cliente' && dados.evento.cliente.trim() === '';
  // Concluir salva o cardápio; baixar o PDF também (o PDF é feito do que está guardado)
  const concluir = async () => {
    setFaltaCliente(semCliente);
    if (semCliente || executar({ tipo: 'concluir' }) !== null) return;
    // Salvo, a tela fecha e volta para a lista (pedido de 30/09/2026)
    if (await salvar()) navegar(cardapio.uso === 'cliente' ? caminhos.inicio + '?aba=propostas' : caminhos.inicio); // MUDANÇA NO REGRA+: caminhos do Regra+
  };
  concluirAgora.current = () => {
    // Pelo rodapé, o aviso fica no alto da tela: sobe até ele
    if (semCliente) window.scrollTo({ top: 0 });
    void concluir();
  };
  const baixarPdf = async () => {
    if (await salvar()) navegar(caminhos.impressao(cardapio.id)); // MUDANÇA NO REGRA+: caminho do Regra+
  };
  return (
    <section>
      <Cabecalho
        titulo="Finalizar proposta"
        texto={`${modelo.manifesto.nome} · ${modelo.manifesto.descricao}. Clique num texto ou foto da prévia para ir ao campo dele.`}
        acao={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void baixarPdf()}>
              Baixar PDF
            </Button>
            <Button onClick={() => void concluir()}>Salvar e concluir</Button>
          </div>
        }
      />
      {faltaCliente && semCliente && <Alerta tipo="aviso">{FALTA_O_NOME_DO_CLIENTE}</Alerta>}
      {avisosDaProposta(modelo, dados)
        // O cardápio base não tem convidados: o número entra na proposta do cliente
        .filter((aviso) => cardapio.uso === 'cliente' || !aviso.startsWith('Falta o número de convidados'))
        .map((aviso) => (
        <Alerta key={aviso} tipo="aviso">
          {aviso}
        </Alerta>
      ))}
      <AbasDaProposta modelo={modelo} dados={dados} abaInicial={abaInicial} />
    </section>
  );
}
