import { useMemo } from 'react';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { montarProposta, type DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { urlDaImagem } from '@/cardapios/dados/api';
import { useBuffet } from '@/cardapios/lib/consultas';
import { modeloPorId } from '@/cardapios/modelos/registro';
import type { ApoioDoModelo, ModeloDeProposta, TipoPagina } from '@/cardapios/modelos/tipos';
import { useEditor } from '../cardapio/editor';

/** Como as páginas da proposta mostram as fotos enviadas. */
export const APOIO_DA_PROPOSTA: ApoioDoModelo = { urlDaFoto: urlDaImagem };

/** Data de hoje no relógio do computador, "AAAA-MM-DD" (a linha de data da carta). */
export function hojeNoComputador(agora = new Date()): string {
  const dois = (numero: number) => String(numero).padStart(2, '0');
  return `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}`;
}

/** Dados da proposta do cardápio aberto, refeitos a cada mudança. */
export function useDadosDaProposta(): DadosProposta {
  const { cardapio, resultado, indice } = useEditor();
  const buffet = useBuffet().data ?? null;
  return useMemo(() => montarProposta(cardapio, resultado, indice, hojeNoComputador(), buffet), [cardapio, resultado, indice, buffet]);
}

/** Modelo escolhido no passo 5 (null = nenhum ainda). */
export function useModeloEscolhido(): ModeloDeProposta | null {
  const { cardapio } = useEditor();
  return modeloPorId(cardapio.proposta.templateId);
}

/** Adicionais que o modelo não mostra (seção 9.1: só um aviso, sem página extra); null quando todos aparecem. */
export function avisoDosAdicionais(modelo: ModeloDeProposta, dados: DadosProposta): string | null {
  const cabem = modelo.manifesto.adicionaisQueCabem;
  const adicionais = dados.adicionais?.itens ?? [];
  if (cabem === null || adicionais.length <= cabem) return null;
  const fora = adicionais.slice(cabem).map((adicional) => adicional.titulo);
  const nomes = fora.join(', ');
  const um = fora.length === 1;
  return cabem === 0
    ? `O ${modelo.manifesto.nome} não tem página de adicionais: ${nomes} ${um ? 'não aparece' : 'não aparecem'} na proposta.`
    : `O ${modelo.manifesto.nome} mostra ${cabem === 1 ? '1 adicional' : `${cabem} adicionais`}: ${nomes} ${um ? 'fica' : 'ficam'} de fora.`;
}

/** O que dizer quando a proposta de um cliente é concluída sem o nome dele. */
export const FALTA_O_NOME_DO_CLIENTE = 'Preencha o nome do cliente para concluir a proposta (em "Alterar dados do cliente", na lista das propostas).';

/**
 * Avisos do passo 6: falta o número de convidados; há adicionais que o modelo não mostra; e os avisos do próprio
 * modelo. O nome do cliente não é cobrado ao entrar (pedido de 29/09/2026): só ao concluir a proposta de um cliente.
 */
export function avisosDaProposta(modelo: ModeloDeProposta, dados: DadosProposta): string[] {
  const avisos: string[] = [];
  if (dados.evento.convidados.trim() === '') {
    const zerado = formatarDinheiro(0);
    avisos.push(
      dados.investimento.porPessoa === zerado || dados.investimento.total === zerado
        ? `Falta o número de convidados. Sem ele, os preços saem com ${zerado}.`
        : 'Falta o número de convidados.',
    );
  }
  const adicionais = avisoDosAdicionais(modelo, dados);
  if (adicionais) avisos.push(adicionais);
  avisos.push(...(modelo.avisos?.(dados) ?? []));
  return avisos;
}

/** Id, no editor, da seção de texto de um tipo de página (a contracapa é a seção "Contatos"). */
export const idDaSecao = (tipo: TipoPagina): string => `secao-${tipo}`;

/** Quem mostra uma seção da aba Textos (uma por vez), para a prévia escolher a seção da página dela. */
let mostrarSecao: ((tipo: TipoPagina) => void) | null = null;

/** Liga a aba Textos à prévia; devolve como desligar. */
export function ligarSecoes(mostrar: (tipo: TipoPagina) => void): () => void {
  mostrarSecao = mostrar;
  return () => {
    if (mostrarSecao === mostrar) mostrarSecao = null;
  };
}

/** Mostra, na aba Textos, a seção da página mostrada na prévia (nada quando o modelo não tem a seção). */
export function abrirSecaoDaPagina(tipo: TipoPagina): boolean {
  if (!document.getElementById(idDaSecao(tipo))) return false;
  mostrarSecao?.(tipo);
  return true;
}

/** Quem mostra um título do cardápio na seção Cardápio (um por vez), para o clique na prévia escolher o título do campo. */
let mostrarTitulo: ((momentoId: string) => void) | null = null;

/** Liga a lista de títulos da seção Cardápio ao clique na prévia; devolve como desligar. */
export function ligarTitulos(mostrar: (momentoId: string) => void): () => void {
  mostrarTitulo = mostrar;
  return () => {
    if (mostrarTitulo === mostrar) mostrarTitulo = null;
  };
}

/** Quem mostra uma aba do editor (as abas do passo 6 e da tela curta), para o clique na prévia abrir a aba do campo. */
let mostrarAba: ((aba: string) => void) | null = null;

/** Liga as abas da tela ao clique na prévia; devolve como desligar. */
export function ligarAbas(mostrar: (aba: string) => void): () => void {
  mostrarAba = mostrar;
  return () => {
    if (mostrarAba === mostrar) mostrarAba = null;
  };
}

/** O "concluir" do passo 6, para o botão do rodapé fazer exatamente o mesmo que o do alto (pedido de 30/09/2026). */
let concluirDoPasso: (() => void) | null = null;

/** Liga o concluir do passo 6 ao botão do rodapé; devolve como desligar. */
export function ligarConcluir(concluir: () => void): () => void {
  concluirDoPasso = concluir;
  return () => {
    if (concluirDoPasso === concluir) concluirDoPasso = null;
  };
}

/** Conclui o cardápio pelo rodapé: a mesma ação do "Salvar e concluir" do alto. */
export const concluirPeloRodape = (): void => concluirDoPasso?.();

/** Id, no editor, do campo que mostra um texto ou foto das páginas (o `data-campo` das páginas). */
export const idDoCampo = (campo: string): string => `campo-${campo}`;

/**
 * Leva ao campo do editor: mostra a aba e a seção dele, rola até ele e põe o cursor nele (ou no próprio grupo, quando
 * ele recebe o foco: `tabindex`). Sem um campo com esse nome, tenta o nome mais curto ("momento.x.foto.0" →
 * "momento.x.foto" → "momento.x").
 */
export function irParaCampo(campo: string): boolean {
  for (let nome = campo; nome !== ''; nome = nome.includes('.') ? nome.slice(0, nome.lastIndexOf('.')) : '') {
    const alvo = document.getElementById(idDoCampo(nome));
    if (!alvo) continue;
    const painel = alvo.closest<HTMLElement>('[data-aba]');
    if (painel?.hidden && painel.dataset.aba) mostrarAba?.(painel.dataset.aba);
    const secao = alvo.closest<HTMLElement>('[data-secao]');
    if (secao?.hidden && secao.dataset.secao) mostrarSecao?.(secao.dataset.secao as TipoPagina);
    const titulo = alvo.closest<HTMLElement>('[data-titulo]');
    if (titulo?.hidden && titulo.dataset.titulo) mostrarTitulo?.(titulo.dataset.titulo);
    alvo.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    const foco = alvo.matches('input, textarea, select, button, [tabindex]') ? alvo : alvo.querySelector<HTMLElement>('input, textarea, select, button');
    foco?.focus({ preventScroll: true });
    return true;
  }
  return false;
}
