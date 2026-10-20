// As mudanças do visual da proposta (16/10/2026): cada uma devolve um visual
// novo, sem mexer no de antes (a tela compara com o gravado para saber se há
// o que salvar). São os comandos do editor do gerador de cardápios
// (src/core/comandos/proposta.ts de lá) refeitos para o PropostaVisual.
import { BUFFET_PADRAO, CONDICOES_PADRAO, SOBRE_NOS_PADRAO } from '@/proposta/nucleo/padroes';
import { momentosDoOrcamento } from '@/proposta/montar';
import type { ItemDoOrcamento } from '@/lib/precificacao';
import type {
  CampoDeTextoDoEvento, DocumentoDaProposta, MomentoDaProposta, PerfilDoBuffet, PropostaVisual, Selo,
} from '@/lib/proposta-store';

export const textoDaValidade = (dias: number): string => `Proposta válida por ${dias} dias a contar da data de envio.`;

/** Os textos com que toda proposta começa (os de sempre dos modelos da Regra 3). */
export const TEXTOS_INICIAIS: Readonly<Record<string, string>> = {
  'capa.frase': BUFFET_PADRAO.frase,
  saudacao: BUFFET_PADRAO.saudacao,
  'investimento.validade': textoDaValidade(BUFFET_PADRAO.validadeDias),
  'adicionais.abertura': BUFFET_PADRAO.textoAdicionais,
  'sobreNos.texto': SOBRE_NOS_PADRAO,
  'sobreNos.condicoes': CONDICOES_PADRAO.join('\n'),
};

/**
 * Escolhe o modelo. Na primeira escolha a proposta começa com os textos de
 * sempre, menos os que o buffet já tem no perfil (o do perfil vale). Trocar de
 * modelo depois guarda tudo o que a equipe já escreveu, como no gerador.
 */
export function escolherModelo(v: PropostaVisual, modeloId: string, perfil: PerfilDoBuffet | null): PropostaVisual {
  if (v.modelo_id === modeloId) return v;
  if (v.modelo_id !== null) return { ...v, modelo_id: modeloId };
  const textos = { ...v.textos };
  for (const [chave, valor] of Object.entries(TEXTOS_INICIAIS)) {
    if (!(chave in textos) && !perfil?.textos[chave]?.trim()) textos[chave] = valor;
  }
  return { ...v, modelo_id: modeloId, textos };
}

/**
 * O que vai para o cliente (pedido da dona, 19/10/2026): a proposta com o
 * layout do modelo ou o resumo do evento. O modelo escolhido fica guardado no
 * resumo, para voltar a ele sem perder nada.
 */
export const escolherDocumento = (v: PropostaVisual, documento: DocumentoDaProposta): PropostaVisual =>
  (v.documento === documento ? v : { ...v, documento });

/**
 * O layout do cardápio pronto usado no orçamento: 'resumo' manda o resumo do
 * evento; um modelo manda a proposta com ele, como se a equipe escolhesse o
 * modelo à mão (com os textos de sempre na primeira escolha).
 */
export function aplicarLayout(v: PropostaVisual, layout: string, perfil: PerfilDoBuffet | null): PropostaVisual {
  if (layout === 'resumo') return escolherDocumento(v, 'resumo');
  return escolherDocumento(escolherModelo(v, layout, perfil), 'modelo');
}

/** Texto da proposta; null tira o texto (volta ao do buffet ou do modelo). */
export function definirTexto(v: PropostaVisual, chave: string, valor: string | null): PropostaVisual {
  const textos = { ...v.textos };
  if (valor === null) delete textos[chave];
  else textos[chave] = valor;
  return { ...v, textos };
}

export function definirEvento(v: PropostaVisual, campo: CampoDeTextoDoEvento, valor: string): PropostaVisual {
  const evento = { ...v.evento };
  if (valor.trim() === '') delete evento[campo];
  else evento[campo] = valor;
  return { ...v, evento };
}

/** Foto de um espaço do modelo; null tira (volta a foto do modelo). */
export function definirFoto(v: PropostaVisual, espaco: string, caminho: string | null): PropostaVisual {
  const fotos = { ...v.fotos };
  if (caminho === null) delete fotos[espaco];
  else fotos[espaco] = caminho;
  return { ...v, fotos };
}

export function ligarPagina(v: PropostaVisual, pagina: string, ligada: boolean): PropostaVisual {
  const desligadas = v.paginas_desligadas.filter((p) => p !== pagina);
  return { ...v, paginas_desligadas: ligada ? desligadas : [...desligadas, pagina] };
}

/** Uma cor do modelo; null volta à cor do modelo. */
export function definirCor(v: PropostaVisual, papel: string, cor: string | null): PropostaVisual {
  const cores = { ...v.cores };
  if (cor === null) delete cores[papel];
  else cores[papel] = cor;
  return { ...v, cores };
}

/** Todas as cores de uma vez (a paleta); {} = as cores do modelo. */
export const trocarCores = (v: PropostaVisual, cores: Record<string, string>): PropostaVisual => ({ ...v, cores: { ...cores } });

/**
 * Muda um título do cardápio. O título que ainda segue o orçamento passa a ser
 * gravado inteiro (com o que já tinha), para a mudança ficar.
 */
export function mudarMomento(
  v: PropostaVisual, itens: ItemDoOrcamento[], id: string, mudar: (m: MomentoDaProposta) => MomentoDaProposta,
): PropostaVisual {
  const atual = momentosDoOrcamento(itens, v).find((m) => m.id === id) ?? v.momentos.find((m) => m.id === id);
  if (!atual) return v;
  const novo = mudar(atual);
  const existe = v.momentos.some((m) => m.id === id);
  return { ...v, momentos: existe ? v.momentos.map((m) => (m.id === id ? novo : m)) : [...v.momentos, novo] };
}

/** Foto ou legenda numa posição da lista (as anteriores vazias ficam ''). */
export function naPosicao(lista: string[], posicao: number, valor: string): string[] {
  const nova = [...lista];
  while (nova.length <= posicao) nova.push('');
  nova[posicao] = valor;
  // Sem nada no fim, a lista encurta (o espaço volta a mostrar a foto do modelo).
  while (nova.length > 0 && nova[nova.length - 1] === '') nova.pop();
  return nova;
}

export function alternarSelo(v: PropostaVisual, receitaId: string, selo: Selo): PropostaVisual {
  const atuais = v.selos[receitaId] ?? [];
  const novos = atuais.includes(selo) ? atuais.filter((s) => s !== selo) : [...atuais, selo];
  const selos = { ...v.selos };
  if (novos.length === 0) delete selos[receitaId];
  else selos[receitaId] = novos;
  return { ...v, selos };
}

/** Descrição ou foto própria de um adicional nesta proposta (null tira). */
export function definirAdicional(v: PropostaVisual, id: string, campo: 'descricao' | 'foto', valor: string | null): PropostaVisual {
  const atual: Record<string, string | undefined> = { ...(v.adicionais[id] ?? {}) };
  if (valor === null) delete atual[campo];
  else atual[campo] = valor;
  const adicionais = { ...v.adicionais };
  if (Object.keys(atual).length === 0) delete adicionais[id];
  // A descrição que falta fica de fora: a proposta usa a do banco de adicionais.
  else adicionais[id] = atual as PropostaVisual['adicionais'][string];
  return { ...v, adicionais };
}

/** Horários obrigatórios da proposta (pedido de 06/10/2026, no gerador). */
export const faltaHorario = (v: PropostaVisual) => ({
  inicio: !(v.evento.horario ?? '').trim(),
  fim: !(v.evento.horarioFim ?? '').trim(),
});
