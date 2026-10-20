// Tipos, listas e formatadores do módulo CRM.
// As listas fechadas existem para alimentar BI depois (origem que mais converte,
// motivo de perda por tipo de evento etc.) — texto livre não vira indicador.
import { formatarTelefone, linkWhatsapp as linkWa } from './telefone';

export { formatarTelefone, telefoneValido, telefoneValidoOuVazio } from './telefone';

export type TipoPessoa = 'pf' | 'pj';
export type StatusCliente = 'lead' | 'negociacao' | 'ativo' | 'ex_cliente' | 'perdido';
// Na ordem do funil (proposta de 25/09/2026, "preço antes da degustação").
export type EtapaFunil =
  | 'novo' | 'proposta' | 'qualificado' | 'visita' | 'negociacao' | 'fechado' | 'perdido';
/** O que as regras leem, para nenhuma regra depender do id da etapa. */
export type FaseEtapa = 'entrada' | 'venda' | 'ganho' | 'perda';
export type TipoFornecedor = 'insumo' | 'servico' | 'terceiro_evento' | 'parceiro';
export type TipoInteracao =
  | 'ligacao' | 'whatsapp' | 'email' | 'visita' | 'degustacao' | 'proposta' | 'reuniao' | 'nota';
export type TipoDocumento =
  | 'alvara_sanitario' | 'licenca' | 'certidao'          // fornecedor
  | 'documento_pessoal' | 'comprovante_endereco'         // cliente
  | 'contrato' | 'proposta' | 'outro';                   // ambos

/** Um documento pertence a um cliente OU a um fornecedor, nunca aos dois. */
export type DonoDocumento = { clienteId: string } | { fornecedorId: string };

export interface Cliente {
  id: string;
  empresa_id: string;
  /** Número do cliente no buffet (#12), dado pelo banco. */
  codigo?: number | null;
  nome: string;
  tipo_pessoa: TipoPessoa;
  razao_social: string | null;
  documento: string | null;
  inscricao_estadual: string | null;
  data_nascimento: string | null;
  telefone: string | null;
  telefone_alt: string | null;
  email: string | null;
  instagram: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  origem: string | null;
  /** Texto livre quando `origem` é 'outro' — ver components/SelecaoComOutro. */
  origem_outro: string | null;
  indicado_por_cliente_id: string | null;
  indicado_por_parceiro_id: string | null;
  responsavel_usuario_id: string | null;
  status: StatusCliente;
  tags: string[];
  /** Itens da restrição (glúten, frutos do mar…). */
  restricoes: string[];
  /** Detalhe em texto sobre as restrições. */
  restricoes_obs: string | null;
  preferencias: string | null;
  observacoes: string | null;
  consentimento_contato: boolean;
  /** Quando o consentimento foi dado — é o que a LGPD pede provar. */
  consentimento_contato_em: string | null;
  consentimento_imagem: boolean;
  consentimento_imagem_em: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

export interface ClienteContato {
  id: string;
  empresa_id: string;
  cliente_id: string;
  nome: string;
  papel: string | null;
  /** Texto livre quando `papel` é 'Outro'. */
  papel_outro: string | null;
  telefone: string | null;
  email: string | null;
  principal: boolean;
  observacoes: string | null;
  criado_em: string;
}

export interface Fornecedor {
  id: string;
  empresa_id: string;
  nome: string;
  tipo: TipoFornecedor;
  categoria: string | null;
  /** Texto livre quando `categoria` é 'Outro'. */
  categoria_outro: string | null;
  /** Fornecedor que também é parceiro (indica clientes). */
  indica_clientes: boolean;
  /** Parceiro do qual o buffet também compra. */
  tambem_fornecedor: boolean;
  razao_social: string | null;
  cnpj: string | null;
  cpf: string | null;
  inscricao_estadual: string | null;
  telefone: string | null;
  email: string | null;
  contato_nome: string | null;
  contato_telefone: string | null;
  contato_email: string | null;
  financeiro_nome: string | null;
  financeiro_telefone: string | null;
  financeiro_email: string | null;
  prazo_pagamento_dias: number | null;
  forma_pagamento: string | null;
  pix_chave: string | null;
  banco: string | null;
  agencia: string | null;
  conta: string | null;
  pedido_minimo: number | null;
  valor_frete: number | null;
  prazo_entrega_dias: number | null;
  dias_entrega: string[];
  horario_entrega: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  avaliacao: number | null;
  avaliacao_pontualidade: number | null;
  avaliacao_qualidade: number | null;
  avaliacao_preco: number | null;
  observacoes: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

export interface DocumentoCrm {
  id: string;
  empresa_id: string;
  cliente_id: string | null;
  fornecedor_id: string | null;
  tipo: TipoDocumento;
  numero: string | null;
  validade: string | null;
  observacoes: string | null;
  /** Caminho dentro do bucket privado `crm-documentos` (não é URL pública). */
  arquivo_url: string | null;
  arquivo_nome: string | null;
  arquivo_tamanho: number | null;
  criado_em: string;
}

export interface Lead {
  id: string;
  empresa_id: string;
  /** Número do negócio no buffet (#12), dado pelo banco. */
  codigo?: number | null;
  cliente_id: string;
  tipo_evento_id: string | null;
  etapa_funil: EtapaFunil;
  titulo: string | null;
  data_desejada: string | null;
  pax_estimado: number | null;
  valor_estimado: number | null;
  responsavel_usuario_id: string | null;
  local_evento: string | null;
  observacoes: string | null;
  motivo_perda: string | null;
  /** Texto livre quando `motivo_perda` é 'Outro'. */
  motivo_perda_outro: string | null;
  /** Texto livre quando o tipo de evento escolhido se chama "Outro". */
  tipo_evento_outro: string | null;
  ordem: number;
  etapa_alterada_em: string;
  criado_em: string;
  atualizado_em: string;
  cliente?: Pick<Cliente, 'id' | 'nome' | 'telefone' | 'origem'> | null;
  tipo_evento?: { id: string; nome: string } | null;
}

/**
 * Ficha do negócio: o primeiro contato e o briefing do evento.
 *
 * Uma linha por negócio (`lead_id` é a chave). Mora fora de `fato_lead` porque
 * são quase 40 campos que o quadro do funil não precisa ler a cada abertura.
 */
export interface LeadFicha {
  lead_id: string;
  empresa_id: string;
  // Evento
  hora_inicio: string | null;
  hora_fim: string | null;
  // Endereço do evento, estruturado como o do cliente: o CEP preenche
  // logradouro, bairro, cidade e UF, e sobra só o número para digitar.
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  empresa_solicitante: string | null;
  // Briefing
  briefing: string | null;
  publico: string | null;
  tema: string | null;
  verba: string | null;
  gastronomia: string | null;
  restricoes: string[];
  restricoes_obs: string | null;
  tipo_servico: string[];
  tipo_servico_obs: string | null;
  bebidas: string[];
  bebidas_obs: string | null;
  outros_servicos: string | null;
  // Local e estrutura
  estrutura_local: string | null;
  restricoes_local: string | null;
  mobiliarios: string | null;
  alimentacao_staff: string | null;
  outros_fornecedores: string | null;
  // Salão, serviço e decoração
  lugares_sentados: number | null;
  qtd_mesas: number | null;
  pontos_buffet: number | null;
  pontos_buffet_tamanho: string | null;
  apoios_bebida: number | null;
  apoios_bebida_tamanho: string | null;
  mesa_posta: boolean | null;
  mesa_posta_config: string | null;
  estilo_decoracao: string | null;
  estilo_material: string | null;
  salao_obs: string | null;
  // Envio da proposta
  proposta_prazo: string | null;
  proposta_canal: string | null;
  proposta_horario: string | null;
  // Interno
  atendimento_telefone: string | null;
  coordenacao_usuario_id: string | null;
  coordenacao_telefone: string | null;
  cmv: number | null;
  custo_staff: number | null;
  custo_louca_frete: number | null;
  custo_outro: number | null;
  custo_outro_desc: string | null;
  criado_em: string;
  atualizado_em: string;
}

/** Os campos da ficha que a trava de "Novo lead" olha (o quadro lê só estes). */
export type FichaDaColeta = Pick<LeadFicha, 'lead_id' | 'cidade' | 'hora_inicio' | 'hora_fim' | 'tipo_servico'>;

/**
 * O que ainda falta para o negócio sair de "Novo lead".
 *
 * Os oito campos foram escolhidos pelo dono em 23/09/2026: é o que permite
 * orçar sem voltar a ligar para o cliente. Em 28/09/2026 o término entrou e o
 * tema saiu (o tema fica livre, no Briefing). A MESMA lista está no banco, na
 * função `public.lead_coleta_faltando` (é ela que vale de fato, para nenhum
 * caminho escapar). Aqui é para a tela avisar ANTES de tentar, com o nome dos
 * campos na mesma ordem.
 */
export function coletaFaltando(
  lead: Pick<Lead, 'tipo_evento_id' | 'data_desejada' | 'pax_estimado' | 'local_evento'>,
  ficha: Partial<FichaDaColeta> | null | undefined,
): string[] {
  const vazio = (t: string | null | undefined) => !t || t.trim() === '';
  // Hora pela metade ("19:") não conta: é o que o banco grava como nulo, e a
  // tela precisa cobrar a mesma coisa, senão libera o cartão e o banco recusa.
  const horaVazia = (t: string | null | undefined) => !/^([01]\d|2[0-3]):[0-5]\d/.test(t ?? '');
  const faltando: string[] = [];
  if (!lead.tipo_evento_id) faltando.push('tipo de evento');
  if (!lead.data_desejada) faltando.push('data desejada');
  if (lead.pax_estimado == null || lead.pax_estimado <= 0) faltando.push('convidados');
  if (vazio(lead.local_evento)) faltando.push('local');
  if (vazio(ficha?.cidade)) faltando.push('cidade');
  if (horaVazia(ficha?.hora_inicio)) faltando.push('horário de início');
  if (horaVazia(ficha?.hora_fim)) faltando.push('horário de término');
  if ((ficha?.tipo_servico ?? []).length === 0) faltando.push('tipo de serviço');
  return faltando;
}

/**
 * Sair para esta etapa exige a coleta feita? É a mesma regra do gatilho
 * lead_exige_coleta, escrita pela fase: quem está em Novo lead ou em Perdido e
 * vai para uma etapa de venda (ou para Fechado) é cobrado. Perder, voltar e
 * andar no meio do funil não exigem.
 */
export const etapaExigeColeta = (de: EtapaFunil, para: EtapaFunil): boolean => {
  const faseDe = faseDaEtapa(de);
  const fasePara = faseDaEtapa(para);
  return (faseDe === 'entrada' || faseDe === 'perda') && (fasePara === 'venda' || fasePara === 'ganho');
};

/** Uma passagem de etapa do negócio. `etapa_de` nulo = entrada no funil. */
export interface EtapaDoLead {
  id: string;
  lead_id: string;
  etapa_de: EtapaFunil | null;
  etapa_para: EtapaFunil;
  motivo_perda: string | null;
  ocorrida_em: string;
  usuario?: { nome: string } | null;
}

export interface Interacao {
  id: string;
  empresa_id: string;
  cliente_id: string | null;
  fornecedor_id: string | null;
  lead_id: string | null;
  tipo: TipoInteracao;
  descricao: string;
  ocorrida_em: string;
  proxima_acao: string | null;
  proxima_acao_em: string | null;
  criado_em: string;
}

// ── Histórico do negócio (dossiê) ─────────────────────────────────────────
// Pedido do dono (29/09/2026): tudo o que acontece num negócio fica numa aba
// só, com data, hora, quem fez e o cargo de quem fez. A tabela é
// public.lead_evento (migração 20260929120000), que só recebe linha nova: o
// que foi registrado não se edita nem se apaga. Etapa, campo, compromisso e
// interação nascem dos gatilhos do banco; a tela só grava nota, contato,
// proposta e documento.

/** O que aconteceu. `subtipo` detalha cada um (o canal, o campo, o status). */
export type TipoEventoNegocio =
  | 'etapa' | 'campo' | 'nota' | 'contato' | 'proposta' | 'compromisso' | 'interacao' | 'documento'
  // O orçamento salvo na Precificação (simulação ou proposta), com o PDF do resultado.
  | 'orcamento';

/**
 * De onde veio: 'equipe' é alguém logado; 'automatico', a consequência de outra
 * mudança (confirmar a degustação move a etapa); 'ia', o agente de WhatsApp;
 * 'sistema', o que não tem ninguém por trás (o histórico antigo, sem autor).
 */
export type OrigemEventoNegocio = 'equipe' | 'automatico' | 'ia' | 'sistema';

/** Por onde foi o contato registrado à mão. */
export type CanalContato = 'ligacao' | 'whatsapp' | 'email' | 'reuniao' | 'visita';

/** Por onde a proposta foi ao cliente. */
export type CanalPropostaEnvio = 'whatsapp' | 'email' | 'presencial' | 'outro';

/** Uma linha de public.lead_evento. */
export interface EventoDoNegocio {
  id: string;
  empresa_id: string;
  lead_id: string;
  tipo: TipoEventoNegocio;
  subtipo: string | null;
  texto: string | null;
  /** O que muda por tipo: {de, para} no campo e na etapa, {valor} na proposta, o compromisso... */
  dados: Record<string, unknown>;
  origem: OrigemEventoNegocio;
  ocorrida_em: string;
  autor_usuario_id: string | null;
  /** O nome e o cargo como eram no momento: trocar de cargo depois não reescreve o passado. */
  autor_nome: string | null;
  autor_cargo: string | null;
  /** A transação do banco: o que mudou junto (a falta e a etapa que voltou) vira um cartão só. */
  transacao: number | null;
  fonte: string | null;
  fonte_id: string | null;
  criado_em: string;
}

// ── Arquivos no histórico ──
// Pedido do dono (29/09/2026): "opção de subir algum documento ou algo
// assim". O documento é um tipo de registro próprio (o contrato assinado, o
// comprovante do sinal) e a anotação, o contato e a proposta também podem
// levar arquivo junto. O arquivo mora no bucket privado crm-documentos, em
// <empresa>/negocio/<negócio>/<uuid>.<ext>, e o registro guarda em
// dados.anexos o que a tela precisa para mostrar e abrir. Como o registro,
// o arquivo que entrou num evento não se apaga (a política do storage barra).

/** Um arquivo em dados.anexos. O gatilho do banco confere que ele existe no storage. */
export interface AnexoDoHistorico {
  caminho: string;
  nome: string;
  tamanho: number;
  mime: string;
}

/** Os mesmos cinco tipos que o bucket crm-documentos aceita. */
export const MIMES_ANEXO = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'] as const;
export type MimeAnexo = (typeof MIMES_ANEXO)[number];

/** 10 MB, o limite do bucket. */
export const TAMANHO_MAXIMO_ANEXO = 10485760;

/** Por registro. */
export const MAXIMO_DE_ANEXOS = 5;

/** A extensão do caminho sai do tipo, e não do nome: "Foto 1.JPEG" e "scan" viram jpg e pdf certinhos. */
export const EXTENSAO_DO_MIME: Record<MimeAnexo, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

const MIME_DA_EXTENSAO: Record<string, MimeAnexo> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic',
};

/**
 * O tipo do arquivo, entre os cinco aceitos, ou null. O navegador nem sempre
 * sabe: a foto HEIC do iPhone chega sem tipo no Windows, e aí vale a extensão.
 */
export function mimeDoAnexo(arquivo: { name: string; type: string }): MimeAnexo | null {
  const tipo = (arquivo.type || '').toLowerCase();
  if ((MIMES_ANEXO as readonly string[]).includes(tipo)) return tipo as MimeAnexo;
  // O "image/jpg" não existe no padrão, mas celular antigo manda.
  if (tipo === 'image/jpg' || tipo === 'image/pjpeg') return 'image/jpeg';
  if (tipo && tipo !== 'application/octet-stream') return null;
  const ext = arquivo.name.includes('.') ? arquivo.name.split('.').pop()!.toLowerCase() : '';
  return MIME_DA_EXTENSAO[ext] ?? null;
}

/**
 * O nome que fica no registro: aparado e com até 200 caracteres (a trava do
 * banco), cortando o meio e não a extensão.
 */
export function nomeDoAnexo(nome: string, mime: MimeAnexo): string {
  const limpo = nome.trim();
  if (!limpo) return `arquivo.${EXTENSAO_DO_MIME[mime]}`;
  // Por caractere, e não por unidade do JavaScript: o banco conta assim, e o
  // corte não parte um emoji ao meio.
  const letras = Array.from(limpo);
  if (letras.length <= 200) return limpo;
  const ponto = limpo.lastIndexOf('.');
  const ext = ponto > 0 ? Array.from(limpo.slice(ponto)) : [];
  if (ext.length > 12) return letras.slice(0, 200).join('');
  return letras.slice(0, 200 - ext.length).join('').trimEnd() + ext.join('');
}

export const ehFoto = (mime: string | null | undefined) => !!mime && mime.startsWith('image/');

/** Os arquivos de um evento, lidos com cuidado: o que não tem caminho nem nome fica de fora. */
export function anexosDoEvento(e: Pick<EventoDoNegocio, 'dados'>): AnexoDoHistorico[] {
  const lista = (e.dados as { anexos?: unknown } | null)?.anexos;
  if (!Array.isArray(lista)) return [];
  return lista.flatMap((a) => {
    if (!a || typeof a !== 'object') return [];
    const { caminho, nome, tamanho, mime } = a as Record<string, unknown>;
    if (typeof caminho !== 'string' || !caminho) return [];
    return [{
      caminho,
      nome: typeof nome === 'string' && nome.trim() ? nome.trim() : 'Arquivo',
      tamanho: typeof tamanho === 'number' && Number.isFinite(tamanho) ? tamanho : 0,
      mime: typeof mime === 'string' ? mime : '',
    }];
  });
}

/**
 * Pessoa da equipe de evento do buffet.
 *
 * Quase nunca tem login: é garçom, bartender, copeiro. E faz MAIS DE UMA
 * função (o mesmo moço é bartender no casamento e garçom na degustação), daí
 * `funcoes` ser uma lista.
 */
export interface PessoaEquipe {
  id: string;
  empresa_id: string;
  nome: string;
  sobrenome: string | null;
  /** E.164, como todo telefone do sistema. */
  telefone: string | null;
  email: string | null;
  funcoes: string[];
  /** Quanto recebe por evento: a diária PADRÃO, para a função sem valor próprio. */
  diaria: number | null;
  /** A diária em cada função ({ Garçom: 240, Bartender: 300 }), quando muda. */
  diaria_por_funcao?: Record<string, number> | null;
  observacoes: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

/** Nome e sobrenome numa linha só, para a lista e para os avisos. */
export const nomeInteiro = (p: Pick<PessoaEquipe, 'nome' | 'sobrenome'>): string =>
  [p.nome, p.sobrenome].filter(Boolean).join(' ');

const semAcento = (s: string) =>
  s.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

/**
 * A grafia OFICIAL de uma função, quando ela é uma das sugeridas.
 *
 * O campo é livre de propósito, mas "garcom" digitado à mão e "Garçom" da
 * lista são a mesma função: sem juntar as duas, o filtro por função deixaria
 * gente de fora da escala sem ninguém perceber. O que não está na lista é
 * gravado como veio, só sem espaço sobrando.
 */
export const funcaoCanonica = (funcao: string): string =>
  FUNCOES_EQUIPE.find((f) => semAcento(f) === semAcento(funcao)) ?? funcao.trim();

/** Tira repetição ignorando acento e caixa, mantendo a ordem de quem escolheu. */
export function funcoesLimpas(funcoes: string[]): string[] {
  const vistas = new Set<string>();
  const saida: string[] = [];
  for (const bruta of funcoes) {
    const f = funcaoCanonica(bruta);
    if (!f || vistas.has(semAcento(f))) continue;
    vistas.add(semAcento(f));
    saida.push(f);
  }
  return saida;
}

/**
 * O que a lista da Equipe mostra depois dos filtros da barra.
 *
 * Lista de filtro VAZIA quer dizer "mostra tudo" (é a regra do FiltroDropdown
 * no app inteiro). Uma função marcada basta: quem é bartender E garçom aparece
 * nas duas. A busca ignora acento e caixa, e procura no nome, no telefone, no
 * e-mail e nas funções.
 */
export function filtrarEquipe(
  pessoas: PessoaEquipe[],
  filtro: { busca?: string; funcoes?: string[]; situacao?: string[] },
): PessoaEquipe[] {
  const b = semAcento(filtro.busca ?? '');
  // Telefone é procurado por DÍGITO: a lista mostra "(31) 99102-0304" e o
  // banco guarda "+5531991020304". Quem digita o número como vê na tela não
  // encontrava ninguém.
  const digitos = (filtro.busca ?? '').replace(/\D/g, '');
  const escolhidas = (filtro.funcoes ?? []).map(semAcento);
  const situacao = filtro.situacao ?? [];

  return pessoas
    .filter((p) => situacao.length === 0 || situacao.includes(p.ativo ? 'ativo' : 'inativo'))
    // Uma função marcada basta, e "garcom" casa com "Garçom".
    .filter((p) => escolhidas.length === 0
      || (p.funcoes ?? []).some((f) => escolhidas.includes(semAcento(f))))
    .filter((p) => !b
      || (digitos.length >= 3 && (p.telefone ?? '').replace(/\D/g, '').includes(digitos))
      || [nomeInteiro(p), p.telefone, p.email, (p.funcoes ?? []).join(' ')]
        .some((v) => v && semAcento(String(v)).includes(b)));
}

export interface TipoEvento {
  id: string;
  nome: string;
}

/** Usuário da empresa — usado como "responsável pela conta". */
export interface UsuarioCrm {
  id: string;
  nome: string;
  perfil: string;
}

/**
 * O nome de um evento no aviso "também em": o título do negócio com o cliente
 * entre parênteses. Sem título, vale o cliente; título igual ao nome do
 * cliente não se repete.
 */
export function nomeDoEvento(titulo: string | null | undefined, cliente: string | null | undefined): string {
  const t = (titulo ?? '').trim();
  const c = (cliente ?? '').trim();
  if (t && c && t.toLocaleLowerCase('pt-BR') !== c.toLocaleLowerCase('pt-BR')) return `${t} (${c})`;
  return t || c || 'Outro evento';
}

/** Pessoa do buffet para o Responsável: com login ou só em Minha equipe. */
export interface PessoaDoBuffet extends UsuarioCrm {
  tem_login: boolean;
}

/** Buffet (empresa + dono) — alimenta o seletor do admin. */
export interface Buffet {
  empresa_id: string;
  dono_user_id: string | null;
  nome: string;
  email: string | null;
  avatar_url: string | null;
}

// ── Listas ────────────────────────────────────────────────────────────────

/**
 * As etapas do funil, na ordem do quadro. A MESMA lista está no banco, na
 * tabela public.dim_etapa_funil (migração 20260927120000), que é o que a trava
 * e o agente leem. O teste etapas-do-funil.test.ts confere que as duas batem.
 *
 * "Cardápio e orçamento" (id proposta) é a versão 1 do preço e vem antes da
 * degustação. "Qualificado" é quem escolheu o cardápio e aceitou o valor.
 * "Degustação ou visita" é opcional: corporativo e encomenda pulam.
 *
 * As cores são da paleta R3 (pedido do dono, 28/09/2026), esquentando conforme
 * o negócio anda: cinza na entrada, petróleo na venda fria, terracota na
 * degustação e na negociação, dourado (o "concluído" da marca) no fechado e o
 * vermelho-tijolo no perdido.
 */
export const ETAPAS_FUNIL: {
  value: EtapaFunil; label: string; cor: string; fase: FaseEtapa; opcional?: boolean;
}[] = [
  { value: 'novo',        label: 'Novo lead',            cor: 'bg-muted-foreground/45', fase: 'entrada' },
  { value: 'proposta',    label: 'Cardápio e orçamento', cor: 'bg-petrol/50',           fase: 'venda' },
  { value: 'qualificado', label: 'Qualificado',          cor: 'bg-petrol',              fase: 'venda' },
  { value: 'visita',      label: 'Degustação ou visita', cor: 'bg-terracota/60',        fase: 'venda', opcional: true },
  { value: 'negociacao',  label: 'Negociação',           cor: 'bg-terracota',           fase: 'venda' },
  { value: 'fechado',     label: 'Fechado',              cor: 'bg-success',             fase: 'ganho' },
  { value: 'perdido',     label: 'Perdido',              cor: 'bg-destructive',         fase: 'perda' },
];

/**
 * O caminho do funil, sem o Perdido. O negócio anda UM PASSO POR VEZ nele,
 * para a frente ou para trás (pedido do dono, 28/09/2026): pular etapa é
 * pular o trabalho que ela pede (o orçamento, a degustação).
 */
const CAMINHO_DO_FUNIL: EtapaFunil[] = ['novo', 'proposta', 'qualificado', 'visita', 'negociacao', 'fechado'];

/**
 * Para onde o negócio pode ir saindo de `de`, na ordem em que o menu mostra:
 * primeiro o avanço, depois a volta, e por último o Perdido.
 *
 * - Um passo para a frente ou para trás no caminho.
 * - "Degustação ou visita" é opcional: Qualificado vai direto para Negociação
 *   e volta direto também, sem que isso conte como pulo.
 * - Perdido vale de qualquer etapa aberta: o cliente desiste quando quiser.
 *   Fechado não perde direto; volta para Negociação antes.
 * - Do Perdido, o negócio reabre na etapa em que estava quando foi perdido
 *   (`voltaDaPerda`, que vem de public.fato_lead_etapa). Sem esse registro,
 *   reabre em Novo lead.
 */
export function etapasVizinhas(de: EtapaFunil, voltaDaPerda?: EtapaFunil | null): EtapaFunil[] {
  if (de === 'perdido') {
    return [voltaDaPerda && voltaDaPerda !== 'perdido' ? voltaDaPerda : 'novo'];
  }
  const i = CAMINHO_DO_FUNIL.indexOf(de);
  if (i < 0) return [];
  const frente: EtapaFunil[] = [];
  const tras: EtapaFunil[] = [];
  if (i + 1 < CAMINHO_DO_FUNIL.length) frente.push(CAMINHO_DO_FUNIL[i + 1]);
  if (i > 0) tras.push(CAMINHO_DO_FUNIL[i - 1]);
  if (de === 'qualificado') frente.push('negociacao');
  if (de === 'negociacao') tras.push('qualificado');
  return [...frente, ...tras, ...(de === 'fechado' ? [] : ['perdido' as EtapaFunil])];
}

/** `para` é um passo permitido saindo de `de`? Ficar onde está não é passo. */
export function podeMoverPara(de: EtapaFunil, para: EtapaFunil, voltaDaPerda?: EtapaFunil | null): boolean {
  return etapasVizinhas(de, voltaDaPerda).includes(para);
}

/** O sentido de um passo permitido, para o menu dizer "Avançar", "Voltar" ou "Reabrir". */
export function sentidoDoPasso(de: EtapaFunil, para: EtapaFunil): 'avancar' | 'voltar' | 'perder' | 'reabrir' {
  if (para === 'perdido') return 'perder';
  if (de === 'perdido') return 'reabrir';
  return CAMINHO_DO_FUNIL.indexOf(para) > CAMINHO_DO_FUNIL.indexOf(de) ? 'avancar' : 'voltar';
}

/** A explicação de um passo recusado: de onde, e para onde dá para ir. */
export function passoRecusado(de: EtapaFunil, voltaDaPerda?: EtapaFunil | null): string {
  const destinos = etapasVizinhas(de, voltaDaPerda).map((e) => rotuloDaEtapa(e));
  const lista = destinos.length > 1
    ? `${destinos.slice(0, -1).join(', ')} ou ${destinos[destinos.length - 1]}`
    : destinos[0] ?? '';
  return lista
    ? `De ${rotuloDaEtapa(de)} o negócio vai para ${lista}.`
    : `De ${rotuloDaEtapa(de)} o negócio não muda de etapa por aqui.`;
}

/** A fase de uma etapa. Etapa desconhecida não tem fase, e nenhuma regra dispara. */
export function faseDaEtapa(etapa: string): FaseEtapa | undefined {
  return ETAPAS_FUNIL.find((e) => e.value === etapa)?.fase;
}

/** O rótulo de uma etapa como aparece no quadro. Sem etapa, vale "Novo lead". */
export function rotuloDaEtapa(etapa: string | null | undefined): string {
  if (!etapa) return ETAPAS_FUNIL[0].label;
  return ETAPAS_FUNIL.find((e) => e.value === etapa)?.label ?? etapa;
}

export const STATUS_CLIENTE: { value: StatusCliente; label: string }[] = [
  { value: 'lead',       label: 'Lead' },
  { value: 'negociacao', label: 'Em negociação' },
  { value: 'ativo',      label: 'Cliente ativo' },
  { value: 'ex_cliente', label: 'Ex-cliente' },
  { value: 'perdido',    label: 'Perdido' },
];

export const ORIGENS: { value: string; label: string }[] = [
  { value: 'instagram',          label: 'Instagram' },
  { value: 'google',             label: 'Google' },
  { value: 'site',               label: 'Site' },
  { value: 'whatsapp',           label: 'WhatsApp' },
  { value: 'indicacao_cliente',  label: 'Indicação de cliente' },
  { value: 'indicacao_parceiro', label: 'Indicação de parceiro' },
  { value: 'feira',              label: 'Feira / evento' },
  { value: 'ex_cliente',         label: 'Ex-cliente (recompra)' },
  { value: 'passou_na_porta',    label: 'Passou na porta' },
  { value: 'outro',              label: 'Outro' },
];

/** Sugestões de restrição — o gestor pode digitar qualquer outra. */
export const RESTRICOES_COMUNS = [
  'Glúten', 'Lactose', 'Frutos do mar', 'Peixe', 'Amendoim', 'Castanhas',
  'Ovo', 'Soja', 'Corante artificial', 'Pimenta',
  'Vegetariano', 'Vegano', 'Diabetes / sem açúcar', 'Kosher', 'Halal',
];

/**
 * Sugestões do que a pessoa da equipe faz. É lista LIVRE: cada buffet tem os
 * seus nomes, e ficar sem cadastrar alguém porque a função não estava na lista
 * seria pior do que a lista ficar variada.
 */
export const FUNCOES_EQUIPE = [
  'Garçom', 'Bartender', 'Copeiro', 'Maître', 'Cozinheiro', 'Chef',
  'Confeiteiro', 'Auxiliar de cozinha', 'Churrasqueiro', 'Recepção',
  'Coordenador', 'Apoio', 'Limpeza', 'Motorista', 'Segurança', 'DJ',
  'Manobrista', 'Fotógrafo',
];

/** Sugestões de tipo de serviço — o time pode digitar outro. */
export const TIPOS_SERVICO = [
  'Empratado', 'Buffet servido', 'Self-service', 'Volante / finger food',
  'Coquetel', 'Ilhas gastronômicas', 'Churrasco', 'Brunch', 'Coffee break',
  'Café da manhã', 'Almoço', 'Jantar', 'Ceia',
];

/** Sugestões de bebida — idem, é lista livre. */
export const BEBIDAS_COMUNS = [
  'Água', 'Refrigerante', 'Suco', 'Cerveja', 'Vinho', 'Espumante', 'Drinks',
  'Caipirinha', 'Whisky', 'Chopp', 'Café', 'Sem álcool', 'Bebida por conta do cliente',
];

/** Por onde a proposta vai ao cliente. */
export const CANAIS_PROPOSTA: { value: string; label: string }[] = [
  { value: 'whatsapp',   label: 'WhatsApp' },
  { value: 'email',      label: 'E-mail' },
  { value: 'presencial', label: 'Presencial' },
  { value: 'ligacao',    label: 'Ligação' },
];

export const PAPEIS_CONTATO = [
  'Noiva', 'Noivo', 'Mãe', 'Pai', 'Aniversariante', 'Cerimonialista',
  'RH / Compras', 'Financeiro', 'Outro',
];

export const TIPOS_INTERACAO: { value: TipoInteracao; label: string }[] = [
  { value: 'ligacao',    label: 'Ligação' },
  { value: 'whatsapp',   label: 'WhatsApp' },
  { value: 'email',      label: 'E-mail' },
  { value: 'visita',     label: 'Visita' },
  { value: 'degustacao', label: 'Degustação' },
  { value: 'proposta',   label: 'Proposta' },
  { value: 'reuniao',    label: 'Reunião' },
  { value: 'nota',       label: 'Anotação' },
];

/** O canal do contato registrado na aba Histórico do negócio. */
export const CANAIS_CONTATO: { value: CanalContato; label: string }[] = [
  { value: 'ligacao',  label: 'Ligação' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'email',    label: 'E-mail' },
  { value: 'reuniao',  label: 'Reunião' },
  { value: 'visita',   label: 'Visita' },
];

/**
 * Por onde a proposta foi enviada, na aba Histórico. Não é o CANAIS_PROPOSTA
 * de cima: aquele é o combinado da ficha (como o cliente quer receber), este é
 * o que de fato aconteceu.
 */
export const CANAIS_PROPOSTA_ENVIO: { value: CanalPropostaEnvio; label: string }[] = [
  { value: 'whatsapp',   label: 'WhatsApp' },
  { value: 'email',      label: 'E-mail' },
  { value: 'presencial', label: 'Em mãos' },
  { value: 'outro',      label: 'Outro' },
];

/** O documento registrado na aba Histórico (o subtipo do evento). */
export type TipoDocumentoHistorico = 'contrato' | 'comprovante' | 'foto' | 'outro';

export const TIPOS_DOCUMENTO_HISTORICO: { value: TipoDocumentoHistorico; label: string }[] = [
  { value: 'contrato',    label: 'Contrato' },
  { value: 'comprovante', label: 'Comprovante' },
  { value: 'foto',        label: 'Foto' },
  { value: 'outro',       label: 'Outro' },
];

export const MOTIVOS_PERDA = [
  'Preço', 'Data indisponível', 'Fechou com concorrente', 'Adiou o evento',
  'Sem retorno', 'Mudou o formato do evento', 'Outro',
];

export const TIPOS_FORNECEDOR: { value: TipoFornecedor; label: string }[] = [
  { value: 'insumo',          label: 'Insumo' },
  { value: 'servico',         label: 'Serviço' },
  { value: 'terceiro_evento', label: 'Terceiro de evento' },
  { value: 'parceiro',        label: 'Parceiro' },
];

export const CATEGORIAS_FORNECEDOR: Record<TipoFornecedor, string[]> = {
  insumo: ['Hortifrúti', 'Carnes e proteínas', 'Bebidas', 'Mercearia / secos',
           'Laticínios', 'Congelados', 'Descartáveis', 'Embalagens', 'Limpeza'],
  servico: ['Locação de equipamento', 'Locação de mobiliário', 'Lavanderia',
            'Transporte', 'Gráfica', 'Manutenção', 'Contabilidade'],
  terceiro_evento: ['Decoração', 'DJ / Som', 'Fotografia', 'Filmagem',
                    'Iluminação', 'Bar / Drinks', 'Recreação', 'Segurança'],
  parceiro: ['Cerimonialista', 'Assessoria de eventos', 'Espaço / Salão',
             'Decorador', 'Fotógrafo', 'Wedding planner', 'Outro'],
};

export const FORMAS_PAGAMENTO = [
  'À vista', 'Pix', 'Boleto', 'Cartão', 'Transferência', 'Cheque', 'Faturado',
];

const DOC_COMUNS: { value: TipoDocumento; label: string }[] = [
  { value: 'contrato', label: 'Contrato' },
  { value: 'proposta', label: 'Proposta' },
  { value: 'outro',    label: 'Outro' },
];

export const TIPOS_DOCUMENTO_FORNECEDOR: { value: TipoDocumento; label: string }[] = [
  { value: 'alvara_sanitario', label: 'Alvará sanitário' },
  { value: 'licenca',          label: 'Licença' },
  { value: 'certidao',         label: 'Certidão' },
  ...DOC_COMUNS,
];

export const TIPOS_DOCUMENTO_CLIENTE: { value: TipoDocumento; label: string }[] = [
  { value: 'documento_pessoal',    label: 'Documento pessoal (RG/CPF/CNPJ)' },
  { value: 'comprovante_endereco', label: 'Comprovante de endereço' },
  ...DOC_COMUNS,
];

/** Lista completa — usada só para traduzir o valor guardado em rótulo. */
export const TIPOS_DOCUMENTO: { value: TipoDocumento; label: string }[] = [
  ...TIPOS_DOCUMENTO_FORNECEDOR,
  { value: 'documento_pessoal',    label: 'Documento pessoal (RG/CPF/CNPJ)' },
  { value: 'comprovante_endereco', label: 'Comprovante de endereço' },
];

export const DIAS_SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export const UFS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB',
  'PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
];

// ── Formatadores ──────────────────────────────────────────────────────────

export const labelDe = (lista: { value: string; label: string }[], v: string | null) =>
  lista.find((i) => i.value === v)?.label ?? '';

export const soDigitos = (v: string) => v.replace(/\D/g, '');

/**
 * Telefone como ele aparece na tela. Brasileiro sai `(11) 98765-0001`; de fora,
 * com o país na frente. A regra de cada país mora em `lib/telefone.ts` — aqui é
 * só o atalho que as listas e fichas já usavam.
 */
export const mascaraTelefone = (v: string) => formatarTelefone(v);

export function mascaraDocumento(v: string, tipo: TipoPessoa) {
  const d = soDigitos(v);
  if (tipo === 'pf') {
    const c = d.slice(0, 11);
    return c
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  const c = d.slice(0, 14);
  return c
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export function mascaraCep(v: string) {
  const d = soDigitos(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export const formatBRL = (v: number | null | undefined) =>
  v == null ? '' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatData(v: string | null | undefined) {
  if (!v) return '';
  const [ano, mes, dia] = v.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

export function diasDesde(iso: string | null | undefined) {
  if (!iso) return 0;
  const ms = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

/** "244 KB", "1,5 MB", "10 MB": a casa decimal com vírgula, como se escreve em português. */
export function formatTamanho(bytes: number | null | undefined) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

/** Link direto pro WhatsApp. O DDI sai do próprio número gravado. */
export const linkWhatsapp = linkWa;
