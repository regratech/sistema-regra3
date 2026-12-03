// Os Acessos da equipe dentro do Regra+: o cartão das Configurações da loja e a página /encomendas/configuracoes/acessos.
// Os mesmos casos da tela de origem (adm/usuarios-e-atribuicao.test.tsx, a parte das contas e dos entregadores; quem leva
// a entrega está em encomendas-entregas-tela), com um servidor de mentira que segue as regras de
// dados/repositorios-entregas.ts. Só muda a montagem e a escolha nas listas (FiltroDropdown). Casos novos do Regra+: a
// recusa do servidor, o papel `leitura` e a senha que não fica guardada em lugar nenhum da tela.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  entregadoresLidos,
  errosDoEntregador,
  mensagensDosErros,
  telefonesPreenchidos,
  temErros,
  type DadosDoEntregador,
  type Entregador,
} from '@/encomendas/dominio/entregadores';
import { errosDaConta, normalizarLogin, type ContaDaEquipe, type DadosDaConta } from '@/encomendas/dominio/usuarios';

vi.setConfig({ testTimeout: 30_000 }); // formulários inteiros digitados

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'u1' } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const { default: AcessosDaEquipePage } = await import('@/pages/encomendas/AcessosDaEquipePage');
const { SecaoAcessosDaEquipe } = await import('@/encomendas/telas/acessos/resumo-dos-acessos');
const { ESPERA_DA_RELEITURA } = await import('@/encomendas/telas/acessos/usar-gravar-acesso');

// ---------- o servidor de mentira ----------

type Chamada = { grupo: string; metodo: string; args: unknown[] };
const servidor = {
  papel: 'adm' as 'adm' | 'leitura',
  contas: [] as ContaDaEquipe[],
  entregadores: [] as Entregador[],
  /** A senha de cada conta (só de mentira), como o servidor a conheceria. */
  senhas: new Map<string, string>(),
  chamadas: [] as Chamada[],
  falhas: new Map<string, { status: number; corpo: unknown }>(),
  /** Segura as gravações até ser resolvida. */
  segurar: undefined as Promise<void> | undefined,
  /** Segura as listas até ser resolvida. */
  segurarLeitura: undefined as Promise<void> | undefined,
  /** Grava e mesmo assim recusa com este texto (o cadastro foi, o acesso não). */
  recusaDepoisDeGravar: undefined as string | undefined,
  proximo: 1,
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const recusa = (erro: string) => json({ erro, acesso: true }, 400);
const gravacoes = () => servidor.chamadas.filter((c) => c.metodo === 'salvar');

function salvarConta(d: DadosDaConta): ContaDaEquipe | string {
  const erros = Object.values(errosDaConta(d, servidor.contas));
  if (erros.length) return erros.join(' ');
  const atual = servidor.contas.find((c) => c.id === d.id);
  if (d.id !== undefined && !atual) return 'Acesso não encontrado.';
  const salvo: ContaDaEquipe = {
    id: atual?.id ?? `c${servidor.proximo++}`,
    nome: d.nome.trim(),
    contato: d.contato.trim(),
    login: normalizarLogin(d.login),
    perfil: d.perfil,
    ativo: typeof d.ativo === 'boolean' ? d.ativo : (atual?.ativo ?? true),
    criadoEm: atual?.criadoEm ?? '2026-12-01T12:00:00.000Z',
  };
  if (d.senha) servidor.senhas.set(salvo.id, d.senha);
  servidor.contas = atual ? servidor.contas.map((c) => (c.id === salvo.id ? salvo : c)) : [...servidor.contas, salvo];
  return salvo;
}
const lidos = () => entregadoresLidos(servidor.entregadores, servidor.contas);
function salvarEntregador(d: DadosDoEntregador) {
  const atual = d.id === undefined ? undefined : lidos().find((e) => e.id === d.id);
  if (d.id !== undefined && !atual) return 'Entregador não encontrado.';
  const erros = errosDoEntregador(d, servidor.contas, atual?.contaId);
  if (temErros(erros)) return mensagensDosErros(erros).join(' ');
  const telefones = telefonesPreenchidos(d.telefones);
  const ativo = typeof d.ativo === 'boolean' ? d.ativo : (atual?.ativo ?? true);
  const conta = d.login
    ? salvarConta({ ...(atual?.contaId && { id: atual.contaId }), nome: d.nome, contato: telefones[0], login: d.login, perfil: 'entregador', ...(d.senha && { senha: d.senha }), ativo })
    : undefined;
  if (typeof conta === 'string') return conta;
  const salvo: Entregador = {
    id: atual?.id ?? `e${servidor.proximo++}`,
    nome: d.nome,
    telefones,
    ...(d.tipoDeVeiculo && { tipoDeVeiculo: d.tipoDeVeiculo }),
    vinculo: d.vinculo,
    ...(d.observacoes && { observacoes: d.observacoes }),
    ativo,
    ...(conta && { contaId: conta.id }),
    criadoEm: atual?.criadoEm ?? '2026-12-01T12:00:00.000Z',
  };
  servidor.entregadores = [...servidor.entregadores.filter((e) => e.id !== salvo.id), salvo];
  return lidos().find((e) => e.id === salvo.id)!;
}

const fetchFalso = vi.fn(async (url: string, init: { body?: string } = {}) => {
  if (url.endsWith('/api/regramais/entrada'))
    return json({ loja: { id: 'l1', nome: 'Loja', endereco: 'https://menu.festasalva.com.br/loja-um' }, papel: servidor.papel, plataforma: false });
  if (!url.endsWith('/api/repositorio')) return json({ erro: 'não esperado' }, 500);
  const { grupo, metodo, args } = JSON.parse(init.body!) as Chamada;
  servidor.chamadas.push({ grupo, metodo, args });
  await (metodo === 'salvar' ? servidor.segurar : servidor.segurarLeitura);
  const falha = servidor.falhas.get(`${grupo}.${metodo}`);
  if (falha) return json(falha.corpo, falha.status);
  if (metodo === 'listar') return json({ resultado: grupo === 'usuarios' ? servidor.contas : lidos(), versao: 1 });
  if (servidor.papel !== 'adm') return json({ erro: 'Sem permissão.', acesso: true }, 403);
  const r = grupo === 'usuarios' ? salvarConta(args[0] as DadosDaConta) : salvarEntregador(args[0] as DadosDoEntregador);
  if (typeof r === 'string') return recusa(r);
  return servidor.recusaDepoisDeGravar ? recusa(servidor.recusaDepoisDeGravar) : json({ resultado: r, versao: 2 });
});

beforeEach(() => {
  Object.assign(servidor, { papel: 'adm', contas: [], entregadores: [], senhas: new Map(), chamadas: [], falhas: new Map(), segurar: undefined, segurarLeitura: undefined, recusaDepoisDeGravar: undefined, proximo: 1 });
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** O João (entregador de antes do cadastro, só a conta) e a Rita (cozinha). */
function preparar() {
  const joao = salvarConta({ nome: 'João Entregador', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', senha: 'entrega1' }) as ContaDaEquipe;
  const rita = salvarConta({ nome: 'Rita Cozinha', contato: '(11) 91234-0000', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' }) as ContaDaEquipe;
  return { joao, rita };
}

function montar(endereco = '/encomendas/configuracoes/acessos') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[endereco]}>
        <Routes>
          <Route path="/encomendas/configuracoes" element={<SecaoAcessosDaEquipe />} />
          <Route path="/encomendas/configuracoes/acessos" element={<AcessosDaEquipePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { qc, u: userEvent.setup({ delay: null }) };
}
const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
const regiao = async (nome: string) => within(await screen.findByRole('region', { name: nome }));
const janela = async (nome: string) => within(await screen.findByRole('dialog', { name: nome }));
const semJanela = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

const botaoDaLista = (rotulo: string) => within(screen.getByRole('group', { name: rotulo })).getByRole('button');
function opcoesDaLista(rotulo: string) {
  fireEvent.keyDown(botaoDaLista(rotulo), { key: 'Enter' }); // o jsdom não tem PointerEvent de verdade
  return screen.getAllByRole('menuitemcheckbox');
}
const escolher = (rotulo: string, nome: string) => fireEvent.click(opcoesDaLista(rotulo).find((o) => o.textContent === nome)!);

/** Tudo o que o react-query guarda agora: as consultas (chave e dados) e as gravações (o que foi enviado e o erro). */
const guardado = (qc: QueryClient) =>
  JSON.stringify([
    qc.getQueryCache().getAll().map((q) => [q.queryKey, q.state.data]),
    qc.getMutationCache().getAll().map((m) => [m.options.mutationKey, m.state.variables, m.state.data, String(m.state.error)]),
  ]);

// ================= o cartão das Configurações =================

describe('Configurações › Acessos da equipe (o cartão)', () => {
  it('um número por departamento, só dos ativos, sem frase de explicação, e o caminho para a página', async () => {
    const { rita } = preparar();
    salvarConta({ nome: 'Bia', contato: '(11) 91234-1111', login: 'bia@equipe.com', perfil: 'cozinha', senha: 'cozinha2' });
    salvarConta({ nome: 'Caio', contato: '(11) 91234-2222', login: 'caio@equipe.com', perfil: 'cozinha', senha: 'cozinha3' });
    salvarConta({ ...rita, ativo: false });
    const { u } = montar('/encomendas/configuracoes');
    const secao = await regiao('Acessos da equipe');
    expect(secao.getByRole('heading', { name: 'Acessos da equipe', level: 2 }).nextElementSibling).toBeNull();
    expect(secao.getAllByRole('term').map((t) => t.textContent)).toEqual(['Cozinha', 'Entrega']);
    await waitFor(() => expect(secao.getAllByRole('definition').map((d) => d.textContent)).toEqual(['2 acessos', '1 acesso']));
    const link = secao.getByRole('link', { name: 'Gerenciar acessos' });
    expect(link).toHaveAttribute('href', '/encomendas/configuracoes/acessos');
    await u.click(link);
    expect(await screen.findByRole('region', { name: 'Cozinha' })).toBeInTheDocument();
  });

  it('sem nenhum acesso; e quando a leitura falha', async () => {
    montar('/encomendas/configuracoes');
    const secao = await regiao('Acessos da equipe');
    await waitFor(() => expect(secao.getAllByRole('definition').map((d) => d.textContent)).toEqual(['Nenhum acesso', 'Nenhum acesso']));
    cleanup();
    servidor.falhas.set('usuarios.listar', { status: 500, corpo: { erro: 'x' } });
    montar('/encomendas/configuracoes');
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os acessos.');
    expect(screen.getByRole('link', { name: 'Gerenciar acessos' })).toBeInTheDocument();
  });
});

// ================= a Cozinha =================

describe('Acessos da equipe', () => {
  it('vazia: os dois departamentos e um "Novo acesso" só, que pergunta o tipo e cria a conta da Cozinha', async () => {
    const { u, qc } = montar();
    const cozinha = await regiao('Cozinha');
    const entrega = await regiao('Entrega');
    expect(document.querySelector('h1')).toBeNull();
    const pagina = document.querySelector('.max-w-7xl')!;
    expect(pagina).toHaveClass('px-4', 'md:px-8');
    expect(pagina).not.toHaveClass('mx-auto');
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/encomendas/configuracoes');
    expect(cozinha.getByText('Nenhum acesso cadastrado neste departamento.')).toBeInTheDocument();
    expect(await entrega.findByText('Nenhum entregador cadastrado.')).toBeInTheDocument();
    expect(await screen.findAllByRole('button', { name: /Novo acesso/ })).toHaveLength(1);

    await u.click(screen.getByRole('button', { name: 'Novo acesso' }));
    const nova = await janela('Novo acesso');
    expect(nova.getByRole('group', { name: 'Que tipo de acesso?' })).toBeInTheDocument();
    expect(nova.queryByLabelText('Nome')).toBeNull();
    await u.click(nova.getByRole('button', { name: /^Cozinha/ }));
    // só os campos da conta da Cozinha (nada de telefones nem veículo do entregador)
    expect(nova.queryByLabelText('Telefone principal')).toBeNull();
    expect(nova.queryByRole('group', { name: 'Veículo de costume' })).toBeNull();
    expect(nova.getByLabelText('Senha')).toHaveValue('');
    await u.click(nova.getByRole('button', { name: 'Salvar' }));
    for (const texto of ['Informe o nome.', 'Contato com DDD.', 'Informe o e-mail.', 'Use pelo menos 6 caracteres.']) expect(nova.getByText(texto)).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);

    await u.type(nova.getByLabelText('Nome'), 'Rita da Cozinha');
    await u.type(nova.getByLabelText('Contato'), '11912345679');
    expect(nova.getByLabelText('Contato')).toHaveValue('(11) 91234-5679');
    // o acesso é o e-mail (nome de usuário não serve)
    await u.type(nova.getByLabelText('E-mail'), 'rita');
    await u.type(nova.getByLabelText('Senha'), 'cozinha1');
    await u.click(nova.getByRole('button', { name: 'Salvar' }));
    expect(nova.getByText('E-mail inválido.')).toBeInTheDocument();
    await u.clear(nova.getByLabelText('E-mail'));
    await u.type(nova.getByLabelText('E-mail'), 'Rita@Equipe.com');
    expect(nova.getByLabelText('Senha')).toHaveAttribute('type', 'password');
    expect(nova.getByLabelText('Senha')).toHaveAttribute('autocomplete', 'new-password');
    await u.click(nova.getByRole('button', { name: 'Salvar' }));
    await semJanela();

    const cartao = within(await cozinha.findByRole('listitem', { name: 'Rita da Cozinha' }));
    expect(entrega.queryByRole('listitem')).toBeNull();
    expect(cartao.getByText('(11) 91234-5679')).toBeInTheDocument();
    expect(cartao.getByText('rita@equipe.com')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('cozinha1');
    await waitFor(() => expect(guardado(qc)).not.toContain('cozinha1'));
    expect(servidor.senhas.get(servidor.contas[0].id)).toBe('cozinha1');
    expect(servidor.contas[0]).toMatchObject({ perfil: 'cozinha', ativo: true });

    // o mesmo e-mail não serve para outro acesso; a janela reaberta começa do tipo, com tudo em branco
    await u.click(screen.getByRole('button', { name: 'Novo acesso' }));
    const outra = await janela('Novo acesso');
    await u.click(outra.getByRole('button', { name: /^Cozinha/ }));
    expect(outra.getByLabelText('Senha')).toHaveValue('');
    await u.type(outra.getByLabelText('Nome'), 'Outra Pessoa');
    await u.type(outra.getByLabelText('Contato'), '11912345670');
    await u.type(outra.getByLabelText('E-mail'), 'rita@equipe.com');
    await u.type(outra.getByLabelText('Senha'), 'cozinha2');
    await u.click(outra.getByRole('button', { name: 'Salvar' }));
    expect(outra.getByText('Já existe um acesso com esse e-mail.')).toBeInTheDocument();
    expect(gravacoes()).toHaveLength(1);
  });

  it('Cozinha: edita (senha em branco continua a mesma), redefine a senha, desativa com confirmação e reativa', async () => {
    const { rita } = preparar();
    const { u } = montar();
    const entrega = await regiao('Entrega');
    const joao = within(await entrega.findByRole('listitem', { name: 'João Entregador' }));
    expect(joao.getByText('joao@equipe.com')).toBeInTheDocument();
    expect(await joao.findByRole('button', { name: 'Desativar João Entregador' })).toBeInTheDocument();

    await u.click(await screen.findByRole('button', { name: 'Editar Rita Cozinha' }));
    let aberta = await janela('Editar acesso');
    expect(aberta.getByLabelText('E-mail')).toHaveValue('rita@equipe.com');
    expect(aberta.getByLabelText('Nova senha')).toHaveValue('');
    expect(aberta.getByLabelText('Nova senha')).toHaveAttribute('autocomplete', 'new-password');
    // o e-mail de outra pessoa não serve
    await u.clear(aberta.getByLabelText('E-mail'));
    await u.type(aberta.getByLabelText('E-mail'), 'JOAO@EQUIPE.COM');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    expect(aberta.getByText('Já existe um acesso com esse e-mail.')).toBeInTheDocument();
    await u.clear(aberta.getByLabelText('E-mail'));
    await u.type(aberta.getByLabelText('E-mail'), 'rita@equipe.com');
    await u.clear(aberta.getByLabelText('Nome'));
    await u.type(aberta.getByLabelText('Nome'), 'Rita da Cozinha');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await semJanela();
    expect(await screen.findByRole('listitem', { name: 'Rita da Cozinha' })).toBeInTheDocument();
    // a senha em branco nem vai para o servidor
    expect(gravacoes().at(-1)).toEqual({
      grupo: 'usuarios',
      metodo: 'salvar',
      args: [{ id: rita.id, nome: 'Rita da Cozinha', contato: '(11) 91234-0000', login: 'rita@equipe.com', perfil: 'cozinha' }],
    });
    expect(servidor.senhas.get(rita.id)).toBe('cozinha1');

    await u.click(screen.getByRole('button', { name: 'Redefinir senha de Rita da Cozinha' }));
    aberta = await janela('Editar acesso');
    await u.type(aberta.getByLabelText('Nova senha'), 'outrasenha');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await semJanela();
    expect(servidor.senhas.get(rita.id)).toBe('outrasenha');

    await u.click(screen.getByRole('button', { name: 'Desativar Rita da Cozinha' }));
    const confirmar = await janela('Desativar Rita da Cozinha?');
    expect(confirmar.getByText('A pessoa perde o acesso ao sistema. É possível reativá-la depois.')).toBeInTheDocument();
    expect(servidor.contas.find((c) => c.id === rita.id)!.ativo).toBe(true);
    await u.click(confirmar.getByRole('button', { name: 'Desativar' }));
    await semJanela();
    expect(await within(screen.getByRole('listitem', { name: 'Rita da Cozinha' })).findByText('Desativado')).toBeInTheDocument();
    // desativar não mexe na senha nem no resto
    expect(gravacoes().at(-1)!.args).toEqual([{ id: rita.id, nome: 'Rita da Cozinha', contato: '(11) 91234-0000', login: 'rita@equipe.com', perfil: 'cozinha', ativo: false }]);

    await u.click(screen.getByRole('button', { name: 'Reativar Rita da Cozinha' }));
    await waitFor(() => expect(within(screen.getByRole('listitem', { name: 'Rita da Cozinha' })).queryByText('Desativado')).toBeNull());
    expect(servidor.contas.find((c) => c.id === rita.id)!.ativo).toBe(true);
    expect(servidor.senhas.get(rita.id)).toBe('outrasenha');
  });

  it('o e-mail que só o servidor sabe que é de outra conta: o texto dele, a janela aberta com o que foi digitado', async () => {
    preparar();
    const { u, qc } = montar();
    await u.click(await screen.findByRole('button', { name: 'Editar Rita Cozinha' }));
    const aberta = await janela('Editar acesso');
    await u.clear(aberta.getByLabelText('E-mail'));
    await u.type(aberta.getByLabelText('E-mail'), 'cliente@loja.com');
    await u.type(aberta.getByLabelText('Nova senha'), 'senha-nova');
    servidor.falhas.set('usuarios.salvar', { status: 400, corpo: { erro: 'Este e-mail já é de outra conta.', acesso: true } });
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    expect(await aberta.findByRole('alert')).toHaveTextContent('Este e-mail já é de outra conta.');
    expect(aberta.getByLabelText('E-mail')).toHaveValue('cliente@loja.com');
    // a falha que não é recusa não mostra o que o servidor mandou
    servidor.falhas.set('usuarios.salvar', { status: 500, corpo: { erro: 'falhou com senha-nova' } });
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(aberta.getByRole('alert')).toHaveTextContent(/^Não foi possível salvar\.$/));
    expect(document.body.textContent).not.toContain('senha-nova');

    // fechada, nada da senha fica para trás; reaberta, sem o erro e sem a senha
    await u.click(aberta.getByRole('button', { name: 'Cancelar' }));
    await semJanela();
    await waitFor(() => expect(guardado(qc)).not.toContain('senha-nova'));
    await u.click(screen.getByRole('button', { name: 'Redefinir senha de Rita Cozinha' }));
    const outra = await janela('Editar acesso');
    expect(outra.queryByRole('alert')).toBeNull();
    expect(outra.getByLabelText('Nova senha')).toHaveValue('');
    expect(outra.getByLabelText('E-mail')).toHaveValue('rita@equipe.com');
  });

  it('a janela fechada enquanto salva: a gravação termina, a lista é relida, a outra janela aberta fica e a senha some', async () => {
    const { rita } = preparar();
    const { u, qc } = montar();
    await u.click(await screen.findByRole('button', { name: 'Redefinir senha de Rita Cozinha' }));
    const aberta = await janela('Editar acesso');
    await u.clear(aberta.getByLabelText('Nome'));
    await u.type(aberta.getByLabelText('Nome'), 'Rita Nova');
    await u.type(aberta.getByLabelText('Nova senha'), 'em-andamento');
    let soltar!: () => void;
    servidor.segurar = new Promise((r) => (soltar = r));
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(aberta.getByRole('button', { name: 'Salvar' })).toBeDisabled());
    await u.click(aberta.getByRole('button', { name: 'Cancelar' }));
    await semJanela();
    await u.click(screen.getByRole('button', { name: 'Editar Rita Cozinha' }));
    await janela('Editar acesso');
    soltar();
    await waitFor(() => expect(servidor.senhas.get(rita.id)).toBe('em-andamento'));
    expect(await screen.findByRole('listitem', { name: 'Rita Nova', hidden: true })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar acesso' })).toBeInTheDocument();
    await waitFor(() => expect(guardado(qc)).not.toContain('em-andamento'));
  });

  it('desativar recusado: a confirmação fecha, a página diz o motivo e a conta continua ativa', async () => {
    preparar();
    const { u } = montar();
    await u.click(await screen.findByRole('button', { name: 'Desativar Rita Cozinha' }));
    servidor.falhas.set('usuarios.salvar', { status: 400, corpo: { erro: 'E-mail inválido.', acesso: true } });
    await u.click((await janela('Desativar Rita Cozinha?')).getByRole('button', { name: 'Desativar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail inválido.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(screen.getByRole('listitem', { name: 'Rita Cozinha' })).queryByText('Desativado')).toBeNull();
  });

  it('a janela só fecha com a lista relida: reaberta em seguida, já mostra o que foi salvo', async () => {
    preparar();
    const { u } = montar();
    await u.click(await screen.findByRole('button', { name: 'Editar Rita Cozinha' }));
    const aberta = await janela('Editar acesso');
    await u.clear(aberta.getByLabelText('E-mail'));
    await u.type(aberta.getByLabelText('E-mail'), 'rita.nova@equipe.com');
    let soltar!: () => void;
    servidor.segurarLeitura = new Promise((r) => (soltar = r));
    const leituras = servidor.chamadas.filter((c) => c.metodo === 'listar').length;
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    // gravou e está relendo as duas listas
    await waitFor(() => expect(servidor.chamadas.filter((c) => c.metodo === 'listar')).toHaveLength(leituras + 2));
    expect(servidor.contas.find((c) => c.perfil === 'cozinha')!.login).toBe('rita.nova@equipe.com');
    expect(screen.getByRole('dialog', { name: 'Editar acesso' })).toBeInTheDocument();
    expect(aberta.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    soltar();
    await semJanela();
    await u.click(screen.getByRole('button', { name: 'Redefinir senha de Rita Cozinha' }));
    expect((await janela('Editar acesso')).getByLabelText('E-mail')).toHaveValue('rita.nova@equipe.com');
  });

  it('a releitura que falha ou que não volta não prende a janela, e a lista de antes continua', async () => {
    preparar();
    const { u } = montar();
    const salvarNome = async (nome: string) => {
      await u.click(await screen.findByRole('button', { name: 'Editar Rita Cozinha' }));
      const aberta = await janela('Editar acesso');
      await u.clear(aberta.getByLabelText('Nome'));
      await u.type(aberta.getByLabelText('Nome'), nome);
      await u.click(aberta.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(servidor.contas.some((c) => c.nome === nome)).toBe(true));
    };
    await screen.findByRole('button', { name: 'Editar Rita Cozinha' });
    servidor.falhas.set('usuarios.listar', { status: 500, corpo: { erro: 'x' } });
    servidor.falhas.set('entregadores.listar', { status: 500, corpo: { erro: 'x' } });
    await salvarNome('Rita Um');
    await semJanela();
    expect(screen.getByRole('listitem', { name: 'Rita Cozinha' })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: 'João Entregador' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();

    servidor.segurarLeitura = new Promise(() => undefined);
    await salvarNome('Rita Dois');
    expect(screen.getByRole('dialog', { name: 'Editar acesso' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: ESPERA_DA_RELEITURA + 4000 });
  });

  it('gravado mas recusado em seguida (o acesso não foi atualizado): o texto do servidor e o cartão como ficou', async () => {
    preparar();
    const { u } = montar();
    servidor.recusaDepoisDeGravar = 'O cadastro foi salvo, mas o acesso não foi atualizado. Salve de novo.';
    await u.click(await screen.findByRole('button', { name: 'Desativar Rita Cozinha' }));
    await u.click((await janela('Desativar Rita Cozinha?')).getByRole('button', { name: 'Desativar' }));
    expect(await screen.findByText(servidor.recusaDepoisDeGravar)).toBeInTheDocument();
    await semJanela();
    expect(within(screen.getByRole('listitem', { name: 'Rita Cozinha' })).getByText('Desativado')).toBeInTheDocument();
  });

  it('a leitura que falha avisa', async () => {
    servidor.falhas.set('usuarios.listar', { status: 500, corpo: { erro: 'x' } });
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os acessos.');
  });
});

// ================= a Entrega (os entregadores) =================

describe('Acessos da equipe › Entrega', () => {
  it('"Redefinir senha" no cartão, com o cursor na senha nova; o resto do cadastro continua como está', async () => {
    const { joao } = preparar();
    const { u, qc } = montar();
    await u.click(await screen.findByRole('button', { name: 'Redefinir senha de João Entregador' }));
    const aberta = await janela('Redefinir senha');
    expect(aberta.getByLabelText('Nova senha')).toHaveFocus();
    expect(aberta.getByLabelText('Nova senha')).toHaveValue('');
    expect(aberta.getByLabelText('Nova senha')).toHaveAttribute('type', 'password');
    expect(aberta.getByLabelText('Nova senha')).toHaveAttribute('autocomplete', 'new-password');
    expect(aberta.getByLabelText('E-mail')).toHaveValue('joao@equipe.com');
    await u.type(aberta.getByLabelText('Nova senha'), '123');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    expect(aberta.getByText('Use pelo menos 6 caracteres.')).toBeInTheDocument();
    await u.clear(aberta.getByLabelText('Nova senha'));
    await u.type(aberta.getByLabelText('Nova senha'), 'entrega-nova');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await semJanela();
    expect(document.body.textContent).not.toContain('entrega-nova');
    await waitFor(() => expect(guardado(qc)).not.toContain('entrega-nova'));
    expect(servidor.senhas.get(joao.id)).toBe('entrega-nova');
    expect(servidor.contas.find((c) => c.id === joao.id)).toMatchObject({ nome: 'João Entregador', perfil: 'entregador', contato: '(11) 91234-5678' });
  });

  it('a conta de entregador de antes aparece; editar com a senha em branco não a manda', async () => {
    const { joao } = preparar();
    const { u } = montar();
    const entrega = await regiao('Entrega');
    const cartao = within(await entrega.findByRole('listitem', { name: 'João Entregador' }));
    expect(cartao.getByText('Particular')).toBeInTheDocument();
    expect(cartao.getByText('(11) 91234-5678')).toBeInTheDocument();
    await u.click(await cartao.findByRole('button', { name: 'Editar João Entregador' }));
    const aberta = await janela('Editar entregador');
    expect(aberta.queryByRole('checkbox')).toBeNull();
    await u.type(aberta.getByLabelText('Observações (opcional)'), 'Só à tarde');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await semJanela();
    expect(await entrega.findByText('Só à tarde')).toBeInTheDocument();
    expect(gravacoes().at(-1)!.args[0]).not.toHaveProperty('senha');
    expect(servidor.senhas.get(joao.id)).toBe('entrega1');
  });

  it('editar o do cadastro (o id dele não é o da conta) manda tudo como estava, só com o nome novo', async () => {
    const conta = salvarConta({ nome: 'Duda', contato: '(11) 95555-1111', login: 'duda@equipe.com', perfil: 'entregador', senha: 'entrega2' }) as ContaDaEquipe;
    servidor.entregadores = [
      {
        id: 'e-duda',
        nome: 'Duda',
        telefones: ['(11) 95555-1111', '(11) 3333-1111'],
        vinculo: 'particular',
        tipoDeVeiculo: 'carro',
        observacoes: 'Só de manhã',
        ativo: true,
        contaId: conta.id,
        criadoEm: '2026-12-01T12:00:00.000Z',
      },
    ];
    const { u } = montar();
    await u.click(await screen.findByRole('button', { name: 'Editar Duda' }));
    const aberta = await janela('Editar entregador');
    expect(botaoDaLista('Da loja ou particular')).toHaveTextContent('Particular');
    expect(botaoDaLista('Veículo de costume')).toHaveTextContent('Carro');
    await u.type(aberta.getByLabelText('Nome'), ' Lima');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await semJanela();
    // sem `senha` e sem `ativo`
    expect(gravacoes()).toEqual([
      {
        grupo: 'entregadores',
        metodo: 'salvar',
        args: [
          {
            id: 'e-duda',
            nome: 'Duda Lima',
            telefones: ['(11) 95555-1111', '(11) 3333-1111'],
            vinculo: 'particular',
            tipoDeVeiculo: 'carro',
            observacoes: 'Só de manhã',
            login: 'duda@equipe.com',
          },
        ],
      },
    ]);
    expect(servidor.contas).toHaveLength(1);
    expect(servidor.senhas.get(conta.id)).toBe('entrega2');
  });

  it('o entregador sem acesso: edita e desativa sem e-mail; dar o e-mail pede a senha e cria uma conta só', async () => {
    servidor.entregadores = [{ id: 'e-caio', nome: 'Caio', telefones: ['(11) 95555-2222'], vinculo: 'buffet', ativo: true, criadoEm: '2026-12-01T12:00:00.000Z' }];
    const { u } = montar();
    const cartao = () => within(screen.getByRole('listitem', { name: 'Caio' }));
    await screen.findByRole('button', { name: 'Editar Caio' });
    expect(cartao().getByText('Sem acesso à tela do entregador')).toBeInTheDocument();
    expect(cartao().queryByRole('button', { name: /Redefinir senha/ })).toBeNull();

    await u.click(cartao().getByRole('button', { name: 'Editar Caio' }));
    let aberta = await janela('Editar entregador');
    await u.type(aberta.getByLabelText('Observações (opcional)'), 'Só à noite');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await semJanela();
    expect(gravacoes().at(-1)!.args).toEqual([
      { id: 'e-caio', nome: 'Caio', telefones: ['(11) 95555-2222'], vinculo: 'buffet', tipoDeVeiculo: '', observacoes: 'Só à noite', login: '' },
    ]);
    expect(servidor.contas).toEqual([]);

    await u.click(cartao().getByRole('button', { name: 'Desativar Caio' }));
    await u.click((await janela('Desativar Caio?')).getByRole('button', { name: 'Desativar' }));
    await semJanela();
    expect(gravacoes().at(-1)!.args[0]).toMatchObject({ id: 'e-caio', login: '', ativo: false });
    expect(servidor.contas).toEqual([]);
    await u.click(await screen.findByRole('button', { name: 'Reativar Caio' }));
    await u.click(await screen.findByRole('button', { name: 'Editar Caio' }));

    aberta = await janela('Editar entregador');
    expect(aberta.getByLabelText('Senha')).toHaveValue('');
    await u.type(aberta.getByLabelText('E-mail'), 'caio@equipe.com');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    expect(aberta.getByText('Use pelo menos 6 caracteres.')).toBeInTheDocument();
    await u.type(aberta.getByLabelText('Senha'), 'entrega3');
    await u.click(aberta.getByRole('button', { name: 'Salvar' }));
    await semJanela();
    expect(servidor.contas).toHaveLength(1);
    expect(servidor.contas[0]).toMatchObject({ nome: 'Caio', login: 'caio@equipe.com', perfil: 'entregador' });
    expect(servidor.senhas.get(servidor.contas[0].id)).toBe('entrega3');
    expect(servidor.entregadores).toHaveLength(1);
    expect(cartao().getByText('caio@equipe.com')).toBeInTheDocument();
    expect(cartao().getByRole('button', { name: 'Redefinir senha de Caio' })).toBeInTheDocument();
  });

  it('a releitura de fundo que falha não fecha o formulário que está sendo digitado', async () => {
    preparar();
    const { u, qc } = montar();
    await u.click(await screen.findByRole('button', { name: 'Editar João Entregador' }));
    const aberta = await janela('Editar entregador');
    await u.type(aberta.getByLabelText('Observações (opcional)'), 'No meio');
    servidor.falhas.set('usuarios.listar', { status: 500, corpo: { erro: 'x' } });
    servidor.falhas.set('entregadores.listar', { status: 500, corpo: { erro: 'x' } });
    await act(() => qc.invalidateQueries({ queryKey: ['encomendas'] }));
    expect(qc.getQueryState(['encomendas', 'usuarios'])?.status).toBe('error');
    await act(() => new Promise((r) => setTimeout(r, 50))); // a tela fica sabendo um instante depois
    expect(screen.getByLabelText('Observações (opcional)')).toHaveValue('No meio');
    expect(screen.getByRole('listitem', { name: 'João Entregador', hidden: true })).toBeInTheDocument();
  });

  it('o "Novo acesso › Entregador" guarda todos os dados e cria o acesso; desativar pergunta antes e tira o acesso; reativar devolve', async () => {
    preparar();
    const { u, qc } = montar();
    const entrega = await regiao('Entrega');
    await u.click(await screen.findByRole('button', { name: 'Novo acesso' }));
    const form = await janela('Novo acesso');
    await u.click(form.getByRole('button', { name: /^Entregador/ }));
    // só os campos do entregador (nada do "Contato" da conta da Cozinha)
    expect(form.queryByLabelText('Contato')).toBeNull();
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    for (const texto of ['Informe o nome.', 'Informe pelo menos um telefone com DDD.', 'Informe o e-mail.', 'Use pelo menos 6 caracteres.']) expect(form.getByText(texto)).toBeInTheDocument();

    await u.type(form.getByLabelText('Nome'), 'Paulo da Moto');
    await u.type(form.getByLabelText('Telefone principal'), '11955554444');
    await u.click(form.getByRole('button', { name: 'Adicionar telefone' }));
    await u.type(form.getByLabelText('Telefone 2'), '1133332222');
    await u.click(form.getByRole('button', { name: 'Adicionar telefone' }));
    await u.click(form.getByRole('button', { name: 'Remover o Telefone 3' }));
    expect(form.queryByLabelText('Telefone 3')).toBeNull();
    expect(botaoDaLista('Da loja ou particular')).toHaveTextContent('Da loja');
    expect(opcoesDaLista('Da loja ou particular').map((o) => o.textContent)).toEqual(['Da loja', 'Particular']);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    escolher('Veículo de costume', 'Moto');
    await waitFor(() => expect(botaoDaLista('Veículo de costume')).toHaveTextContent('Moto'));
    await u.type(form.getByLabelText('Observações (opcional)'), 'Só à Tarde');
    expect(form.getByRole('checkbox', { name: 'Ativo (pode receber entregas e entrar)' })).toBeChecked();
    expect(form.getByLabelText('Senha')).toHaveValue('');
    await u.type(form.getByLabelText('E-mail'), 'paulo');
    await u.type(form.getByLabelText('Senha'), 'moto123');
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    expect(form.getByText('E-mail inválido.')).toBeInTheDocument();
    await u.type(form.getByLabelText('E-mail'), '@equipe.com');
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    await semJanela();

    const paulo = within(await entrega.findByRole('listitem', { name: 'Paulo da Moto' }));
    for (const texto of ['Da loja', 'Moto', '(11) 95555-4444', '(Principal)', '(11) 3333-2222', 'Só à Tarde', 'paulo@equipe.com']) expect(paulo.getByText(texto)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('moto123');
    await waitFor(() => expect(guardado(qc)).not.toContain('moto123'));
    // uma conta só por pessoa, e o número do departamento acompanha
    expect(servidor.contas.filter((c) => c.perfil === 'entregador').map((c) => c.nome)).toEqual(['João Entregador', 'Paulo da Moto']);
    expect(await entrega.findByText('2 acessos')).toBeInTheDocument();

    await u.click(paulo.getByRole('button', { name: 'Desativar Paulo da Moto' }));
    const confirmar = await janela('Desativar Paulo da Moto?');
    expect(confirmar.getByText('Ele sai da lista de entregadores e, se tiver acesso, não poderá mais entrar. É possível reativá-lo depois.')).toBeInTheDocument();
    await u.click(confirmar.getByRole('button', { name: 'Desativar' }));
    await semJanela();
    const conta = () => servidor.contas.find((c) => c.login === 'paulo@equipe.com')!;
    expect(await within(await entrega.findByRole('listitem', { name: 'Paulo da Moto' })).findByText('Desativado')).toBeInTheDocument();
    expect(conta().ativo).toBe(false);
    expect(servidor.entregadores.find((e) => e.nome === 'Paulo da Moto')).toMatchObject({
      telefones: ['(11) 95555-4444', '(11) 3333-2222'],
      tipoDeVeiculo: 'moto',
      vinculo: 'buffet',
      observacoes: 'Só à Tarde',
    });
    await u.click(entrega.getByRole('button', { name: 'Reativar Paulo da Moto' }));
    await waitFor(() => expect(conta().ativo).toBe(true));
    expect(servidor.senhas.get(conta().id)).toBe('moto123');
  });

  it('desmarcando "Ativo", cria o entregador já desativado; "Trocar o tipo" volta à escolha sem levar a senha', async () => {
    const { u } = montar();
    await u.click(await screen.findByRole('button', { name: 'Novo acesso' }));
    const form = await janela('Novo acesso');
    await u.click(form.getByRole('button', { name: /^Cozinha/ }));
    await u.type(form.getByLabelText('Senha'), 'some-daqui');
    await u.click(form.getByRole('button', { name: 'Trocar o tipo' }));
    await u.click(form.getByRole('button', { name: /^Entregador/ }));
    expect(form.getByLabelText('Senha')).toHaveValue('');
    await u.type(form.getByLabelText('Nome'), 'Lia');
    await u.type(form.getByLabelText('Telefone principal'), '11955554444');
    await u.type(form.getByLabelText('E-mail'), 'lia@equipe.com');
    await u.type(form.getByLabelText('Senha'), 'entrega1');
    await u.click(form.getByRole('checkbox', { name: 'Ativo (pode receber entregas e entrar)' }));
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    await semJanela();
    expect(await (await regiao('Entrega')).findByText('Desativado')).toBeInTheDocument();
    expect(servidor.contas[0]).toMatchObject({ login: 'lia@equipe.com', ativo: false });
  });

  it('o endereço com #entregadores leva à Entrega quando a lista chega', async () => {
    preparar();
    const rolar = vi.spyOn(Element.prototype, 'scrollIntoView');
    montar('/encomendas/configuracoes/acessos#entregadores');
    await screen.findByRole('listitem', { name: 'João Entregador' });
    await waitFor(() => expect(rolar).toHaveBeenCalledTimes(1));
    expect(rolar.mock.contexts[0]).toBe(document.getElementById('entregadores'));
    expect(screen.getByRole('region', { name: 'Entrega' })).toHaveAttribute('id', 'entregadores');
  });
});

// ================= o papel leitura =================

describe('Acessos da equipe para quem só vê', () => {
  it('vê as contas e os entregadores, sem Novo, Editar, Redefinir senha, Desativar nem Reativar', async () => {
    servidor.papel = 'leitura';
    const { rita } = preparar();
    salvarConta({ ...rita, ativo: false });
    const { qc } = montar();
    expect(await screen.findByRole('listitem', { name: 'Rita Cozinha' })).toHaveTextContent('rita@equipe.com');
    expect(await screen.findByRole('listitem', { name: 'João Entregador' })).toHaveTextContent('joao@equipe.com');
    await esperarOPapel(qc);
    expect(screen.queryByRole('button', { name: /Novo|Editar|Redefinir|Desativar|Reativar/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Voltar' })).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
  });

  it('no cartão, os números e o caminho para a página continuam', async () => {
    servidor.papel = 'leitura';
    preparar();
    const { qc, u } = montar('/encomendas/configuracoes');
    await esperarOPapel(qc);
    await waitFor(() => expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['1 acesso', '1 acesso']));
    await u.click(screen.getByRole('link', { name: 'Gerenciar acessos' }));
    expect(await screen.findByRole('region', { name: 'Entrega' })).toBeInTheDocument();
  });
});
