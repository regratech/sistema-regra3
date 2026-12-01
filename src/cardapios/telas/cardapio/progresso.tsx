import { TrilhaDePassos } from '@/cardapios/componentes/trilha-de-passos';
import type { Etapa } from '@/cardapios/nucleo/comandos/tipos';
import { ETAPAS, NOMES_DAS_ETAPAS } from './etapas';

const PASSOS = ETAPAS.map((numero) => ({ numero, nome: NOMES_DAS_ETAPAS[numero] }));

/** Trilha dos 6 passos; todos clicáveis (seção 8). */
export function Progresso({ etapa, aoEscolher }: { etapa: Etapa; aoEscolher: (etapa: Etapa) => void }) {
  return <TrilhaDePassos rotulo="Etapas do cardápio" passos={PASSOS} atual={etapa} aoEscolher={(numero) => aoEscolher(numero as Etapa)} />;
}
