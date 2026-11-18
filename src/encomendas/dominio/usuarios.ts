/**
 * As contas da equipe (etapa 2): quem trabalha no buffet e entra no sistema com o próprio acesso. Hoje há dois perfis:
 * o entregador (vê só as entregas atribuídas a ele, em `/entregador`) e a cozinha (abre a área da cozinha no ADM).
 * O que cada perfil abre fica em `permissoes.ts`; aqui ficam só os dados da conta e as regras do cadastro.
 */
import { PERFIS, type Perfil } from './permissoes';

/** Os perfis que uma conta da equipe pode ter (o administrador não é uma conta da equipe). */
export type PerfilDaEquipe = Exclude<Perfil, 'adm'>;
export const PERFIS_DA_EQUIPE = PERFIS.filter((p): p is PerfilDaEquipe => p !== 'adm');

export const NOME_DO_PERFIL: Record<PerfilDaEquipe, string> = { entregador: 'Entregador', cozinha: 'Cozinha' };

/**
 * Os departamentos do buffet que têm tela própria, na ordem em que Configurações › Acessos Da Equipe os mostra. Cada
 * departamento é um perfil de acesso: o da Cozinha abre a área da cozinha; o da Entrega, a tela do entregador.
 */
export const DEPARTAMENTOS: readonly PerfilDaEquipe[] = ['cozinha', 'entregador'];
export const NOME_DO_DEPARTAMENTO: Record<PerfilDaEquipe, string> = { cozinha: 'Cozinha', entregador: 'Entrega' };

/** A conta como as telas veem: nunca leva o resumo da senha. */
export interface ContaDaEquipe {
  id: string;
  nome: string;
  /** Telefone com máscara, ex.: "(11) 91234-5678". */
  contato: string;
  /** O e-mail do acesso, em minúsculas (desde a rodada 5 só e-mail; uma conta antiga pode ter um nome de usuário). */
  login: string;
  perfil: PerfilDaEquipe;
  /** Conta desativada não entra e não vê nada. */
  ativo: boolean;
  criadoEm: string;
}

/** A conta como fica guardada. */
export type ContaGuardada = ContaDaEquipe & { resumoDaSenha: string };

/**
 * O que o administrador preenche. Sem `id`, cria (a senha é obrigatória); com `id`, edita: a senha em branco continua a
 * mesma, preenchida é redefinida.
 */
export interface DadosDaConta {
  id?: string;
  nome: string;
  contato: string;
  login: string;
  perfil: PerfilDaEquipe;
  senha?: string;
  ativo?: boolean;
}

/** A mesma regra da senha da conta do cliente. */
export const MINIMO_DA_SENHA = 6;

export const MENSAGEM_LOGIN_OU_SENHA = 'E-mail ou senha incorretos.';
export const MENSAGEM_EMAIL_REPETIDO = 'Já existe um acesso com esse e-mail.';
export const MENSAGEM_CONTA_DESATIVADA = 'Esta conta está desativada. Fale com o responsável pela loja.';
/** A loja Regra 3 (a Loja de Testes) só para a administradora da plataforma (pedido da dona de 11/11/2026; texto para ela aprovar). */
export const MENSAGEM_LOJA_DE_TESTES = 'Esta loja só pode ser acessada pela administração geral.';
export const MENSAGEM_SEM_ACESSO_AS_ENTREGAS = 'Esta conta não tem acesso às entregas.';
export const MENSAGEM_MEMBRO_NAO_ENCONTRADO = 'Acesso não encontrado.';

export const normalizarLogin = (login: string) => login.trim().toLowerCase();

export const ehPerfilDaEquipe = (p: unknown): p is PerfilDaEquipe => typeof p === 'string' && (PERFIS_DA_EQUIPE as readonly string[]).includes(p);

export type ErrosDaConta = Partial<Record<'nome' | 'contato' | 'login' | 'perfil' | 'senha', string>>;

/** O que falta no cadastro (vazio = está certo). `outros`: as contas que já existem, para o login não repetir. */
export function errosDaConta(d: Partial<Record<keyof DadosDaConta, unknown>>, outros: readonly Pick<ContaDaEquipe, 'id' | 'login'>[]): ErrosDaConta {
  const erros: ErrosDaConta = {};
  const texto = (v: unknown) => (typeof v === 'string' ? v : '');
  if (!texto(d.nome).trim()) erros.nome = 'Informe o nome.';
  const digitos = texto(d.contato).replace(/\D/g, '').length;
  if (digitos !== 10 && digitos !== 11) erros.contato = 'Contato com DDD.';
  const login = normalizarLogin(texto(d.login));
  if (!login) erros.login = 'Informe o e-mail.';
  // o acesso é o e-mail: é com ele que a pessoa entra e recebe o link da senha (rodada 5)
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(login)) erros.login = 'E-mail inválido.';
  else if (outros.some((o) => o.id !== d.id && o.login === login)) erros.login = MENSAGEM_EMAIL_REPETIDO;
  if (!ehPerfilDaEquipe(d.perfil)) erros.perfil = 'Escolha o perfil.';
  const senha = texto(d.senha);
  // ao editar, a senha em branco continua a mesma
  if ((d.id === undefined || senha !== '') && senha.length < MINIMO_DA_SENHA) erros.senha = `Use pelo menos ${MINIMO_DA_SENHA} caracteres.`;
  return erros;
}

/** A conta sem o resumo da senha, como as telas recebem. */
export function semSenha(m: ContaGuardada): ContaDaEquipe {
  const { resumoDaSenha: _fora, ...resto } = m;
  return resto;
}
