import type { CSSProperties, ReactNode } from 'react';
import type { ManifestoModelo } from '../tipos';
// Trazido do gerador de cardápios em 16/10/2026: lá as letras eram carregadas pelo main.tsx do app; aqui a folha
// carrega as dela (só as dos modelos), para o módulo da proposta funcionar sozinho em qualquer tela.
import '@/proposta/fontes/fontes.css';

/** Medida em mm para o CSS. */
export const mm = (valor: number): string => `${valor}mm`;

/** Posição e tamanho absolutos em mm (a origem é o canto superior esquerdo da página). */
export function caixa(x: number, y: number, largura?: number, altura?: number): CSSProperties {
  return {
    position: 'absolute',
    left: mm(x),
    top: mm(y),
    ...(largura === undefined ? {} : { width: mm(largura) }),
    ...(altura === undefined ? {} : { height: mm(altura) }),
  };
}

/** Marca o elemento com o campo do editor que ele mostra (clicar na prévia leva ao campo). */
export const campo = (nome: string) => ({ 'data-campo': nome });

/** Cores do modelo com as escolhas da equipe, como variáveis CSS (--cor-destaque…). */
export function variaveisDeCor(manifesto: ManifestoModelo, escolhidas: Readonly<Record<string, string>>): CSSProperties {
  const cores: Record<string, string> = {};
  for (const papel of manifesto.cores) cores[`--cor-${papel.id}`] = escolhidas[papel.id] ?? papel.padrao;
  return cores as CSSProperties;
}

/** Uma folha no tamanho do modelo; o conteúdo é posicionado em mm. */
export function Folha(props: { manifesto: ManifestoModelo; cores: Readonly<Record<string, string>>; children: ReactNode }) {
  const { largura, altura } = props.manifesto.formato;
  return (
    <div
      className={`folha ${props.manifesto.id}`}
      style={{ width: mm(largura), height: mm(altura), ...variaveisDeCor(props.manifesto, props.cores) }}
    >
      {props.children}
    </div>
  );
}
