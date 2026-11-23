// O texto de números das janelas de produção (o resto das janelas está em janela.tsx).

/** O número de um campo de formulário como texto ("12,5"); vazio quando não há. */
export const textoDoNumero = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));
