// A largura do papel da comanda impressa e o que fica guardado neste aparelho (as peças de imprimir-comanda.tsx).

export const LARGURAS_DA_COMANDA = ['80', '58', 'A4'] as const;
export type LarguraDaComanda = (typeof LARGURAS_DA_COMANDA)[number];
export const NOME_DA_LARGURA: Record<LarguraDaComanda, string> = { '80': '80 mm', '58': '58 mm', A4: 'A4' };
export const CHAVE_DA_LARGURA_DA_COMANDA = 'encomendas:largura-da-comanda';

/** A largura do papel, a fonte e a margem da página de cada escolha (a bobina imprime ~72 mm em 80 e ~48 mm em 58). */
export const MEDIDAS: Record<LarguraDaComanda, { largura: string; fonte: string; margem: string }> = {
  '80': { largura: '72mm', fonte: '10pt', margem: '2mm' },
  '58': { largura: '48mm', fonte: '9pt', margem: '1mm' },
  A4: { largura: '100mm', fonte: '12pt', margem: '15mm' },
};

/** A largura guardada neste aparelho (sem nada guardado ou sem acesso ao navegador: 80 mm). */
export function larguraGuardada(): LarguraDaComanda {
  try {
    const v = localStorage.getItem(CHAVE_DA_LARGURA_DA_COMANDA);
    return (LARGURAS_DA_COMANDA as readonly string[]).includes(v ?? '') ? (v as LarguraDaComanda) : '80';
  } catch {
    return '80';
  }
}

export function guardarLargura(l: LarguraDaComanda) {
  try {
    localStorage.setItem(CHAVE_DA_LARGURA_DA_COMANDA, l);
  } catch {
    // sem acesso ao navegador (modo privado, por exemplo): vale só agora
  }
}
