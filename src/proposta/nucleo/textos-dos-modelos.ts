import { slug } from './textos';
// Trazido do gerador de cardápios em 16/10/2026 (src/core/proposta/textos-dos-modelos.ts); o `slug` veio para ./textos.

/**
 * Descrições prontas de momentos nos modelos de proposta da Regra 3 (seção 9.1 do design): o editor oferece
 * "Usar o texto do modelo" quando o título do momento é um destes; nada entra sozinho na proposta.
 */
const DESCRICOES: Readonly<Record<string, string>> = {
  'coquetel-volante':
    'O coquetel volante, servido em bandejas personalizadas pelos nossos atendentes, leva comodidade e sofisticação à festa, garantindo uma experiência gastronômica única, sem interromper a diversão de seus convidados.',
  'ilha-gastronomica':
    'Experiência gastronômica, repleta de variedade onde os sabores se encontram. Ofereça uma experiência única aos convidados, promovendo momentos memoráveis.',
  'jantar-franco-americano':
    'O jantar franco-americano oferece personalização e liberdade aos convidados, permitindo que escolham como servir o seu prato, tornando a experiência agradável e harmoniosa.',
  sobremesa:
    'Delicie-se com nossas irresistíveis criações de confeitaria, onde cada doce é uma obra-prima de sabor e textura, garantindo prazer e satisfação em cada colherada.',
  'lanche-da-madrugada':
    'Surpreenda seus convidados com um lanche da madrugada repleto de sabores e energia, mantendo a festa animada até o último momento.',
  'mesa-de-saida':
    'A mesa de saída traz aos convidados uma despedida acolhedora e atenciosa, para desfrutarem de um momento final de sabor e conforto antes de deixarem a festa.',
};

/**
 * Textos próprios de um modelo (chave de `proposta.textos` → texto), que entram na proposta quando o modelo é
 * escolhido (sem mexer no que a equipe já escreveu). O Modelo 01 (o do Word, "modelo-carta") traz os textos do Word:
 * a frase do rodapé, o complemento da linha do investimento, a abertura das observações e o fechamento da carta.
 */
export const TEXTOS_DOS_MODELOS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'modelo-carta': {
    'rodape.frase': 'O nosso objetivo é tornar o que já é bom ainda melhor!',
    'investimento.complemento': '+ 15% de encargos fiscais',
    'observacoes.abertura': 'Listamos importantes informações para a contratação e execução do seu evento.',
    'fechamento.texto': 'Qualquer dúvida, estou à disposição.\nAtenciosamente,',
  },
};

/** Outros títulos para os mesmos momentos ("Saída" no 02 e no 03, "Sobremesas" no 02, "Coquetel" da base). */
const MESMO_MOMENTO: Readonly<Record<string, string>> = { saida: 'mesa-de-saida', sobremesas: 'sobremesa', coquetel: 'coquetel-volante' };

/** Descrição pronta do modelo para um momento com este título, ou null. */
export function descricaoDoModelo(titulo: string): string | null {
  const chave = slug(titulo);
  return DESCRICOES[MESMO_MOMENTO[chave] ?? chave] ?? null;
}
