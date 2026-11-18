/**
 * O cadastro dos entregadores (Entregas › Entregadores): é onde ficam TODOS os dados de quem leva as entregas, do buffet
 * ou particular: nome, telefones, o tipo de veículo de costume, observações curtas, se está ativo e, quando tem, o
 * acesso à tela do entregador (`/entregador`). O acesso é a conta da equipe com o perfil Entregador (`usuarios.ts`): o
 * cadastro aponta para ela (`contaId`) e a cria ou atualiza; nunca há duas contas para a mesma pessoa.
 *
 * As contas de entregador de antes do cadastro aparecem aqui sozinhas, lidas da conta (o id do cadastro é o próprio id
 * da conta): as entregas já atribuídas a elas continuam valendo.
 */
import type { ContaDaEquipe } from './usuarios';
import { errosDaConta, MINIMO_DA_SENHA } from './usuarios';

export const TIPOS_DE_VEICULO = ['moto', 'carro'] as const;
export type TipoDeVeiculo = (typeof TIPOS_DE_VEICULO)[number];
export const NOME_DO_TIPO_DE_VEICULO: Record<TipoDeVeiculo, string> = { moto: 'Moto', carro: 'Carro' };
export const ehTipoDeVeiculo = (v: unknown): v is TipoDeVeiculo => typeof v === 'string' && (TIPOS_DE_VEICULO as readonly string[]).includes(v);

/** Do buffet (da equipe) ou particular (de fora, chamado quando precisa). */
export const VINCULOS = ['buffet', 'particular'] as const;
export type VinculoDoEntregador = (typeof VINCULOS)[number];
export const NOME_DO_VINCULO: Record<VinculoDoEntregador, string> = { buffet: 'Da loja', particular: 'Particular' };

export const MAXIMO_DE_TELEFONES_DO_ENTREGADOR = 5;
export const MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR = 200;

/** O entregador como fica guardado. */
export interface Entregador {
  id: string;
  nome: string;
  /** Com máscara; pelo menos um. O primeiro é o principal. */
  telefones: string[];
  /** O veículo de costume (a entrega pode ir em outro). */
  tipoDeVeiculo?: TipoDeVeiculo;
  vinculo: VinculoDoEntregador;
  observacoes?: string;
  /** Desativado não aparece para atribuir e não entra na tela do entregador. */
  ativo: boolean;
  /** A conta de acesso à tela do entregador, quando tem. */
  contaId?: string;
  criadoEm: string;
}

/** O entregador como as telas recebem: com o login do acesso, quando tem (nunca a senha). */
export type EntregadorNaTela = Entregador & { login?: string };

/**
 * O que o administrador preenche. Sem `id`, cadastra; com `id`, edita. `login` preenchido dá (ou mantém) o acesso à tela
 * do entregador: na primeira vez a senha é obrigatória; depois, em branco continua a mesma.
 */
export interface DadosDoEntregador {
  id?: string;
  nome: string;
  telefones: string[];
  tipoDeVeiculo?: TipoDeVeiculo | '';
  vinculo: VinculoDoEntregador;
  observacoes?: string;
  ativo?: boolean;
  login?: string;
  senha?: string;
}

export type ErrosDoEntregador = Partial<Record<'nome' | 'telefones' | 'tipoDeVeiculo' | 'vinculo' | 'observacoes' | 'login' | 'senha', string>> & {
  /** O erro de cada telefone, na mesma posição. */
  porTelefone?: (string | undefined)[];
};

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const digitos = (t: string) => t.replace(/\D/g, '').length;

/** Os telefones preenchidos, na ordem (os em branco não contam). */
export const telefonesPreenchidos = (telefones: unknown): string[] => (Array.isArray(telefones) ? telefones.map(texto).map((t) => t.trim()).filter((t) => digitos(t) > 0) : []);

/**
 * O que falta no cadastro (vazio = está certo). `contas`: as contas da equipe que já existem (o login não repete);
 * `contaAtual`: a conta deste entregador, quando ele já tem acesso.
 */
export function errosDoEntregador(
  d: Partial<Record<keyof DadosDoEntregador, unknown>>,
  contas: readonly Pick<ContaDaEquipe, 'id' | 'login'>[],
  contaAtual?: string,
  /** "Novo Acesso" (rodada 5): o e-mail e a senha do acesso são obrigatórios. */
  exigirAcesso = false,
): ErrosDoEntregador {
  const erros: ErrosDoEntregador = {};
  if (!texto(d.nome).trim()) erros.nome = 'Informe o nome.';
  const lista = Array.isArray(d.telefones) ? d.telefones.map(texto) : [];
  const porTelefone = lista.map((t) => (digitos(t) === 0 || [10, 11].includes(digitos(t)) ? undefined : 'Telefone com DDD.'));
  if (porTelefone.some(Boolean)) erros.porTelefone = porTelefone;
  const preenchidos = telefonesPreenchidos(lista);
  if (!preenchidos.length) erros.telefones = 'Informe pelo menos um telefone com DDD.';
  else if (preenchidos.length > MAXIMO_DE_TELEFONES_DO_ENTREGADOR) erros.telefones = `No máximo ${MAXIMO_DE_TELEFONES_DO_ENTREGADOR} telefones.`;
  if (d.tipoDeVeiculo !== undefined && d.tipoDeVeiculo !== '' && !ehTipoDeVeiculo(d.tipoDeVeiculo)) erros.tipoDeVeiculo = 'Escolha moto ou carro.';
  if (!(VINCULOS as readonly unknown[]).includes(d.vinculo)) erros.vinculo = 'Escolha se é da loja ou particular.';
  if (texto(d.observacoes).trim().length > MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR) erros.observacoes = `No máximo ${MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR} letras.`;
  const login = texto(d.login).trim();
  if (!login) {
    if (contaAtual) erros.login = 'Informe o e-mail do acesso. Para tirar o acesso, desative o entregador.';
    else if (texto(d.senha) || exigirAcesso) erros.login = 'Informe o e-mail.';
    if (exigirAcesso && !contaAtual && texto(d.senha).length < MINIMO_DA_SENHA) erros.senha = `Use pelo menos ${MINIMO_DA_SENHA} caracteres.`;
  } else {
    // as mesmas regras da conta da equipe (o e-mail válido e sem repetir, a senha com o mínimo)
    const daConta = errosDaConta(
      { ...(contaAtual && { id: contaAtual }), nome: 'x', contato: '(11) 91234-5678', login, perfil: 'entregador', senha: texto(d.senha) },
      contas,
    );
    if (daConta.login) erros.login = daConta.login;
    if (daConta.senha) erros.senha = contaAtual ? `Use pelo menos ${MINIMO_DA_SENHA} caracteres.` : daConta.senha;
  }
  return erros;
}

export const temErros = (e: ErrosDoEntregador) => Object.entries(e).some(([campo, v]) => (campo === 'porTelefone' ? (v as unknown[]).some(Boolean) : !!v));

/** As mensagens dos erros, numa lista só (para a recusa do servidor). */
export function mensagensDosErros(e: ErrosDoEntregador): string[] {
  const { porTelefone, ...resto } = e;
  const doTelefone = porTelefone?.find(Boolean);
  return [...Object.values(resto).filter((m): m is string => !!m), ...(doTelefone ? [doTelefone] : [])];
}

/**
 * A conta de entregador de antes do cadastro, lida como entregador: o id é o da conta (as entregas já atribuídas a ela
 * continuam apontando para a mesma pessoa), particular, com o telefone da conta.
 */
export function entregadorDaConta(c: ContaDaEquipe): Entregador {
  return {
    id: c.id,
    nome: c.nome,
    telefones: c.contato ? [c.contato] : [],
    vinculo: 'particular',
    ativo: c.ativo,
    contaId: c.id,
    criadoEm: c.criadoEm,
  };
}

/**
 * Todos os entregadores: os do cadastro e, depois, as contas de entregador que ainda não têm cadastro (lidas pela
 * `entregadorDaConta`). Com o login de cada acesso.
 */
export function entregadoresLidos(guardados: readonly Entregador[], contas: readonly ContaDaEquipe[]): EntregadorNaTela[] {
  const ligadas = new Set(guardados.map((e) => e.contaId).filter(Boolean));
  const soltas = contas.filter((c) => c.perfil === 'entregador' && !ligadas.has(c.id)).map(entregadorDaConta);
  const login = (contaId?: string) => contas.find((c) => c.id === contaId)?.login;
  return [...guardados, ...soltas].map((e) => {
    const l = login(e.contaId);
    return l ? { ...e, login: l } : e;
  });
}
