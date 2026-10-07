// "Duplicar" de uma ação (pedido do dono de 07/10/2026: "a opção dele duplicar
// uma ação cadê?"). Vale em toda tabela de ações: os três modelos do admin
// (campanha, pacote da categoria e tipo de operação) e o checklist do buffet
// (evento e operação).
//
// A cópia entra pelo MESMO caminho do "Adicionar ação" de cada tela (a fila da
// ordem e o encaixe da vaga), só que na vaga logo abaixo da original: é o que
// "duplicar" quer dizer na tela, e com o mesmo prazo não desfaz a ordem de
// entrega. No modelo ela chega aos calendários que já seguem o modelo como
// qualquer ação nova, no lugar do prazo de cada um.
//
// O texto ganha "(cópia)". Não é enfeite: no modelo, a ação é casada pela
// etapa e pelo texto (a ligação de `modelo_id` e o `propagate_new_action`, que
// não insere onde o texto já existe na etapa). Com o mesmo texto, a cópia não
// chegaria a nenhum buffet e ainda poderia ser ligada no lugar da original.
// Por isso o texto é sempre um que a etapa ainda não tem: "(cópia)", depois
// "(cópia 2)", "(cópia 3)"...

/** " (cópia)" ou " (cópia N)" no fim do texto. */
const SUFIXO_DA_COPIA = /\s*\(cópia(?:\s+(\d+))?\)\s*$/i;

/** O texto sem o "(cópia)" do fim: duplicar a cópia gera a "(cópia 2)", e não "(cópia) (cópia)". */
export function textoSemCopia(texto: string): string {
  return texto.trim().replace(SUFIXO_DA_COPIA, '').trim();
}

/**
 * O texto da cópia: o da original com "(cópia)", ou com "(cópia N)" quando a
 * etapa já tem esse texto. `textosDaEtapa` são os textos que a etapa tem agora
 * (a original inclusive); a comparação ignora espaços nas pontas e maiúsculas,
 * como a de texto repetido do banco não ignora, para errar do lado seguro.
 */
export function textoDaCopia(texto: string, textosDaEtapa: Iterable<string>): string {
  const base = textoSemCopia(texto);
  const usados = new Set<string>();
  for (const t of textosDaEtapa) usados.add(t.trim().toLowerCase());
  for (let n = 1; ; n++) {
    const candidato = n === 1 ? `${base} (cópia)` : `${base} (cópia ${n})`;
    if (!usados.has(candidato.toLowerCase())) return candidato;
  }
}

/** Ação sem texto (a linha vazia da "Nova etapa") não tem o que duplicar. */
export function podeDuplicar(texto: string | null | undefined): boolean {
  return !!texto && texto.trim().length > 0;
}
