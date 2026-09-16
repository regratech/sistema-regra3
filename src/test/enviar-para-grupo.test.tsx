// Enviar e-mail para um grupo de acesso, a partir da lista de usuários do grupo
// (Configurações, Grupos de acesso). Decisão do dono em 15/09/2026: a mensagem é
// escolhida entre as prontas, só os donos das contas recebem e nada sai para
// cliente real enquanto o envio em massa estiver travado.
//
// O que se prova aqui é o que protege o cliente na tela: o pedido leva o filtro
// e a busca da lista, os números são os do banco, o modo teste aparece em
// destaque e o "Criar envio" só acende com uma prévia válida em que alguém recebe.
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { GrupoAcesso, UsuarioDoGrupo } from '@/lib/permissoes';
import type { Comunicado, PedidoDeEnvioParaGrupo, PreviaDoEnvioParaGrupo, EnvioCriado } from '@/lib/email-grupo';
import type { ModeloDeEmail } from '@/lib/emails';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const base: UsuarioDoGrupo = {
  user_id: 'u1', nome: 'Maria Silva', email: 'maria@buffet.com.br', telefone: '11999998888', origem: 'manual',
  data_inicio: '2026-01-01T12:00:00Z', data_fim: null, vigente: true, conta_criada_em: '2026-01-01T12:00:00Z',
  ultimo_acesso: '2026-09-14T12:00:00Z', tem_senha: true, email_confirmado: true, equipe: 0, compras_pagas: 1,
  ultima_compra: '2026-08-01T12:00:00Z', endereco_bloqueado: false,
};
const usuarios: UsuarioDoGrupo[] = [
  base,
  { ...base, user_id: 'u2', nome: 'João Compra', email: 'joao@buffet.com.br', tem_senha: false },
  { ...base, user_id: 'u3', nome: 'Pedro Vencido', email: 'pedro@buffet.com.br', vigente: false,
    data_fim: '2026-08-31T23:59:59.999-03:00' },
];

vi.mock('@/lib/permissoes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/permissoes')>()),
  listarUsuariosDoGrupo: vi.fn(async () => usuarios),
}));

const comunicado: Comunicado = {
  id: 'c1', nome: 'Aviso de novembro', assunto: 'Novidade para você, {{ .PrimeiroNome }}',
  texto: 'Olá, {{ .PrimeiroNome }}.\n\nA agenda de novembro já está no sistema & com $& e $$ no texto.',
  com_botao: true, criado_em: '2026-09-15T12:00:00Z', atualizado_em: '2026-09-15T12:00:00Z', arquivado_em: null,
};
const arquivado: Comunicado = { ...comunicado, id: 'c2', nome: 'Aviso antigo', arquivado_em: '2026-09-10T12:00:00Z' };

/**
 * Os excluídos da prévia. `ja_na_fila` fica de fora por padrão de propósito: é o
 * campo mais novo do jsonb e a tela precisa ler a ausência como 0.
 */
const excluidos = (extra: Record<string, number> = {}) => ({
  membro_de_equipe: 0, sem_email: 0, endereco_bloqueado: 0, fora_da_lista_de_teste: 0, ...extra,
}) as PreviaDoEnvioParaGrupo['excluidos'];

const previaPadrao: PreviaDoEnvioParaGrupo = {
  grupo_nome: 'Organização 2026', filtro: 'vigentes', mensagem: 'comunicado', nome_mensagem: 'Aviso de novembro',
  total: 2, recebem: 2,
  excluidos: excluidos(),
  convite: 1, ampliado: 1, liberado: true, modo: 'real', emails_de_teste: [], cota_disponivel: 70, por_dia: 70,
  dias_previstos: 1, pausado_ate: null,
  amostra: [{ nome: 'João Compra', email: 'joao@buffet.com.br' }, { nome: 'Maria Silva', email: 'maria@buffet.com.br' }],
};

const listarComunicados = vi.fn(async (_incluir?: boolean) => [comunicado, arquivado]);
const previaDoEnvioParaGrupo = vi.fn<(p: PedidoDeEnvioParaGrupo) => Promise<PreviaDoEnvioParaGrupo>>();
const criarEnvioParaGrupo = vi.fn<(p: PedidoDeEnvioParaGrupo) => Promise<EnvioCriado>>();

vi.mock('@/lib/email-grupo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email-grupo')>()),
  listarComunicados: (incluir?: boolean) => listarComunicados(incluir),
  previaDoEnvioParaGrupo: (p: PedidoDeEnvioParaGrupo) => previaDoEnvioParaGrupo(p),
  criarEnvioParaGrupo: (p: PedidoDeEnvioParaGrupo) => criarEnvioParaGrupo(p),
}));

// O aviso de acesso ampliado foi editado e salvo; o convite nunca foi (vale o de fábrica).
const modelos: ModeloDeEmail[] = [
  { chave: 'ampliado', nome: 'Acesso ampliado', descricao: '', assunto: 'Seu acesso aumentou, {{ .Nome }}',
    html: '<p>AMPLIADO SALVO para {{ .Nome }} em {{ .ConfirmationURL }}</p>', atualizado_em: '2026-09-15T12:00:00Z' },
  { chave: 'convite', nome: 'Convite', descricao: '', assunto: 'Bem-vindo(a), {{ .Nome }}', html: '',
    atualizado_em: '2026-09-15T12:00:00Z' },
];
vi.mock('@/lib/emails', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/emails')>()),
  listarModelos: vi.fn(async () => modelos),
}));

const { default: UsuariosDoGrupoDialog } = await import('@/components/admin/UsuariosDoGrupoDialog');
const { listarModelos } = await import('@/lib/emails');

const grupo: GrupoAcesso = {
  id: 'g1', slug: 'organizacao-2026', name: 'Organização 2026', description: '', features: ['eventos'],
  is_system: false, is_default: false, sort_order: 1,
};
const ESPERA = { timeout: 8000 };

beforeAll(() => {
  // O seletor de mensagem usa o cmdk, que precisa destes dois no jsdom.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><UsuariosDoGrupoDialog grupo={grupo} onOpenChange={() => {}} /></QueryClientProvider>);
}

/** Abre a lista, clica em "Enviar e-mail" e devolve a caixa do envio. */
async function abrirEnvio() {
  abrir();
  await screen.findByText('Maria Silva', {}, ESPERA);
  fireEvent.click(screen.getByRole('button', { name: /Enviar e-mail/ }));
  return screen.findByRole('dialog', { name: /Enviar e-mail para Organização 2026/ }, ESPERA);
}

async function escolher(dialogo: HTMLElement, rotulo: string) {
  fireEvent.click(within(dialogo).getByTitle('Escolher a mensagem'));
  fireEvent.click(await screen.findByRole('option', { name: rotulo }, ESPERA));
}

const pedidoDe = (extra: Partial<PedidoDeEnvioParaGrupo> = {}): PedidoDeEnvioParaGrupo => ({
  groupId: 'g1', filtro: 'vigentes', mensagem: 'comunicado', comunicadoId: 'c1', userIds: ['u1', 'u2'], ...extra,
});

describe('enviar e-mail para o grupo', { timeout: 20_000 }, () => {
  beforeEach(() => {
    previaDoEnvioParaGrupo.mockReset();
    criarEnvioParaGrupo.mockReset();
    listarComunicados.mockClear();
    toast.success.mockClear();
    toast.error.mockClear();
  });

  it('comunicado: prévia com os números do banco e o e-mail preenchido; criar leva o mesmo pedido', async () => {
    previaDoEnvioParaGrupo.mockResolvedValue(previaPadrao);
    criarEnvioParaGrupo.mockResolvedValue({ lote_id: 'l1', total: 2, modo: 'real', dias_previstos: 1 });
    const dialogo = await abrirEnvio();

    // Sem mensagem escolhida, nada é calculado e nada pode ser criado.
    expect(within(dialogo).getByRole('button', { name: /Criar envio/ })).toBeDisabled();
    expect(within(dialogo).getByText('Para 2 contas da lista, com acesso agora.')).toBeInTheDocument();
    expect(previaDoEnvioParaGrupo).not.toHaveBeenCalled();

    fireEvent.click(within(dialogo).getByTitle('Escolher a mensagem'));
    // O arquivado não é oferecido.
    expect(await screen.findByRole('option', { name: 'Aviso de novembro' }, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Aviso antigo' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'Aviso de novembro' }));

    await waitFor(() => expect(previaDoEnvioParaGrupo).toHaveBeenCalledWith(pedidoDe()), ESPERA);
    const criar = within(dialogo).getByRole('button', { name: /Criar envio/ });
    await waitFor(() => expect(criar).toBeEnabled(), ESPERA);
    expect(within(dialogo).getByText('Cabe no limite de um dia: até 70 por dia.')).toBeInTheDocument();
    // No celular a caixa é estreita: o rótulo quebra linha em vez de virar "DIAS PREV…".
    expect(within(dialogo).getByText('Dias previstos')).not.toHaveClass('truncate');
    expect(within(dialogo).getByText('Não recebem')).not.toHaveClass('truncate');
    // "Mensagem" não é label: clicar na palavra não pode abrir a dica do "i".
    expect(within(dialogo).getByText('Mensagem').closest('label')).toBeNull();
    expect(within(dialogo).getByText(/Disponível agora no limite do Resend: 70 e-mails\./)).toBeInTheDocument();
    expect(within(dialogo).queryByRole('alert')).not.toBeInTheDocument();

    // A prévia usa a moldura e o nome da primeira pessoa da amostra, com o texto
    // escapado e os "$" intactos.
    expect(within(dialogo).getByText('Novidade para você, João')).toBeInTheDocument();
    const iframe = within(dialogo).getByTitle('Prévia do e-mail');
    expect(iframe).toHaveAttribute('sandbox', '');
    const html = iframe.getAttribute('srcdoc') ?? '';
    expect(html).toContain('Olá, João.');
    expect(html).toContain('já está no sistema &amp; com $&amp; e $$ no texto.');
    expect(html).toContain('href="https://regramais.regra3.com.br/login"');
    expect(html).toContain('suporte@regra3.com.br');
    expect(html).not.toContain('{{');

    fireEvent.click(criar);
    await waitFor(() => expect(criarEnvioParaGrupo).toHaveBeenCalledWith(pedidoDe()), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Envio criado para 2 pessoas', {
      description: 'Sai aos poucos, de hora em hora. Acompanhe em Configurações, E-mails, Comunicados.',
    }), ESPERA);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Enviar e-mail para/ })).not.toBeInTheDocument(), ESPERA);
  });

  it('modo teste em destaque, com a lista de teste, quem fica de fora e a pausa', async () => {
    previaDoEnvioParaGrupo.mockResolvedValue({
      ...previaPadrao, total: 2, recebem: 1, modo: 'teste', liberado: false, emails_de_teste: ['dono@regra3.com.br'],
      excluidos: excluidos({ fora_da_lista_de_teste: 1 }),
      pausado_ate: '2099-01-01T13:00:00Z', dias_previstos: 1,
    });
    criarEnvioParaGrupo.mockResolvedValue({ lote_id: 'l1', total: 1, modo: 'teste', dias_previstos: 1 });
    const dialogo = await abrirEnvio();
    await escolher(dialogo, 'Aviso de novembro');

    const alerta = await within(dialogo).findByRole('alert', {}, ESPERA);
    expect(alerta).toHaveTextContent('O envio em massa ainda está travado: só recebem os e-mails de teste');
    expect(alerta).toHaveTextContent('dono@regra3.com.br');
    // A explicação não fica solta no alerta: vive no "i" ao lado do título.
    expect(alerta).not.toHaveTextContent(/mesmo depois de liberar/);
    fireEvent.click(within(alerta).getByRole('button', { name: 'Sobre a trava do envio em massa' }));
    expect(await screen.findByText(/Um envio criado agora continua só com os e-mails de teste, mesmo depois de liberar\./, {}, ESPERA))
      .toBeInTheDocument();
    expect(within(dialogo).getByText('Não recebem: 1 fora da lista de teste.')).toBeInTheDocument();
    expect(within(dialogo).getByText(/A fila está pausada até 01\/01 às/)).toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole('button', { name: /Criar envio/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Envio criado para 1 pessoa', {
      description: 'Modo teste: só os e-mails de teste recebem. Sai aos poucos, de hora em hora. Acompanhe em Configurações, E-mails, Comunicados.',
    }), ESPERA);
  });

  it('trocar para a mensagem de acesso refaz a prévia e mostra o convite ou o aviso de acesso ampliado', async () => {
    previaDoEnvioParaGrupo.mockImplementation(async (p) => ({ ...previaPadrao, mensagem: p.mensagem, convite: 1, ampliado: 3, recebem: 4, total: 4, dias_previstos: 1 }));
    const dialogo = await abrirEnvio();
    await escolher(dialogo, 'Aviso de novembro');
    await waitFor(() => expect(previaDoEnvioParaGrupo).toHaveBeenCalledTimes(1), ESPERA);

    await escolher(dialogo, 'Acesso: convite para criar a senha ou aviso de acesso ampliado');
    await waitFor(() => expect(previaDoEnvioParaGrupo).toHaveBeenLastCalledWith(
      pedidoDe({ mensagem: 'acesso', comunicadoId: null })), ESPERA);
    expect(await within(dialogo).findByText('1 conta sem senha recebe o convite para criar a senha.', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).getByText(/3 contas com senha recebem o aviso de acesso ampliado/)).toBeInTheDocument();

    // O convite nunca foi salvo: vale o de fábrica, com link de exemplo.
    const verConvite = await within(dialogo).findByRole('button', { name: 'Ver o convite' }, ESPERA);
    expect(verConvite).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(within(dialogo).getByTitle('Prévia do e-mail').getAttribute('srcdoc')).toContain('Criar minha senha'), ESPERA);
    expect(within(dialogo).getByTitle('Prévia do e-mail').getAttribute('srcdoc')).toContain('/redefinir-senha#exemplo-de-link');

    // O ampliado foi editado: aparece o salvo, com o botão levando ao login.
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ver o aviso de acesso ampliado' }));
    await waitFor(() => expect(within(dialogo).getByTitle('Prévia do e-mail').getAttribute('srcdoc'))
      .toBe('<p>AMPLIADO SALVO para João Compra em https://regramais.regra3.com.br/login</p>'), ESPERA);
    expect(within(dialogo).getByText('Seu acesso aumentou, João Compra')).toBeInTheDocument();
  });

  it('ninguém recebe, prévia carregando ou com erro: o Criar envio fica travado', async () => {
    let soltar: (p: PreviaDoEnvioParaGrupo) => void = () => {};
    previaDoEnvioParaGrupo.mockImplementationOnce(() => new Promise((r) => { soltar = r; }));
    const dialogo = await abrirEnvio();
    await escolher(dialogo, 'Aviso de novembro');
    expect(await within(dialogo).findByText('Calculando quem recebe…', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: /Criar envio/ })).toBeDisabled();

    soltar({ ...previaPadrao, recebem: 0, total: 1, amostra: [], excluidos: excluidos({ endereco_bloqueado: 1 }) });
    expect(await within(dialogo).findByText('Ninguém da lista recebe esta mensagem.', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).getByText('Não recebem: 1 com e-mail bloqueado.')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: /Criar envio/ })).toBeDisabled();

    // Banco sem a migração: a frase amigável e o botão travado.
    previaDoEnvioParaGrupo.mockRejectedValue({ code: 'PGRST202', message: 'Could not find the function' });
    await escolher(dialogo, 'Acesso: convite para criar a senha ou aviso de acesso ampliado');
    expect(await within(dialogo).findByText(/falta aplicar no banco a atualização\. Sem a prévia o envio fica travado\./, {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: /Criar envio/ })).toBeDisabled();
    expect(criarEnvioParaGrupo).not.toHaveBeenCalled();
  });

  it('quem já está num envio igual que não terminou aparece entre os que ficam de fora', async () => {
    previaDoEnvioParaGrupo.mockResolvedValue({
      ...previaPadrao, total: 4, recebem: 1, excluidos: excluidos({ membro_de_equipe: 1, ja_na_fila: 2 }),
    });
    const dialogo = await abrirEnvio();
    await escolher(dialogo, 'Aviso de novembro');
    expect(await within(dialogo).findByText(
      'Não recebem: 1 membro de equipe e 2 já estão num envio igual que ainda não terminou.', {}, ESPERA,
    )).toBeInTheDocument();

    // Singular, sozinho: e ninguém recebe, então nada pode ser criado.
    previaDoEnvioParaGrupo.mockResolvedValue({
      ...previaPadrao, total: 1, recebem: 0, amostra: [], excluidos: excluidos({ ja_na_fila: 1 }),
    });
    await escolher(dialogo, 'Acesso: convite para criar a senha ou aviso de acesso ampliado');
    expect(await within(dialogo).findByText('Não recebem: 1 já está num envio igual que ainda não terminou.', {}, ESPERA))
      .toBeInTheDocument();
    expect(within(dialogo).getByText('Ninguém da lista recebe esta mensagem.')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: /Criar envio/ })).toBeDisabled();
  });

  it('mensagem de acesso com os modelos sem carregar: mostra o erro, sem prévia de fábrica, e trava o Criar envio', async () => {
    previaDoEnvioParaGrupo.mockResolvedValue({ ...previaPadrao, mensagem: 'acesso' });
    vi.mocked(listarModelos).mockRejectedValueOnce({ code: '42501', message: 'permission denied for table email_modelos' });
    const dialogo = await abrirEnvio();
    await escolher(dialogo, 'Acesso: convite para criar a senha ou aviso de acesso ampliado');

    expect(await within(dialogo).findByText(
      /O modelo do e-mail não carregou e sem ele o envio fica travado: permission denied for table email_modelos/, {}, ESPERA,
    )).toBeInTheDocument();
    // A prévia do banco chegou e alguém recebe, mas o botão continua travado.
    expect(await within(dialogo).findByText('Cabe no limite de um dia: até 70 por dia.', {}, ESPERA)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: /Criar envio/ })).toBeDisabled();
    expect(within(dialogo).queryByTitle('Prévia do e-mail')).not.toBeInTheDocument();

    // Tentar de novo com a leitura voltando: a prévia aparece e o botão acende.
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(within(dialogo).getByTitle('Prévia do e-mail').getAttribute('srcdoc')).toContain('Criar minha senha'), ESPERA);
    await waitFor(() => expect(within(dialogo).getByRole('button', { name: /Criar envio/ })).toBeEnabled(), ESPERA);
  });

  it('erro ao criar vai para o toast com a frase do envio e a caixa continua aberta', async () => {
    previaDoEnvioParaGrupo.mockResolvedValue(previaPadrao);
    criarEnvioParaGrupo.mockRejectedValue({ code: 'P0001', message: 'Ninguém deste grupo recebe esta mensagem.' });
    const dialogo = await abrirEnvio();
    await escolher(dialogo, 'Aviso de novembro');
    const criar = within(dialogo).getByRole('button', { name: /Criar envio/ });
    await waitFor(() => expect(criar).toBeEnabled(), ESPERA);
    fireEvent.click(criar);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Ninguém deste grupo recebe esta mensagem.'), ESPERA);
    expect(screen.getByRole('dialog', { name: /Enviar e-mail para/ })).toBeInTheDocument();
  });

  it('o pedido segue a lista: busca estreita os user_id e "todas as contas" vira o filtro todos', async () => {
    previaDoEnvioParaGrupo.mockResolvedValue(previaPadrao);
    abrir();
    await screen.findByText('Maria Silva', {}, ESPERA);
    fireEvent.keyDown(screen.getByTitle('Mostrar quem tem o acesso agora, quem venceu ou todas'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Todas as contas' }, ESPERA));
    await screen.findByText('Pedro Vencido', {}, ESPERA);
    fireEvent.change(screen.getByPlaceholderText('Buscar nome, e-mail ou telefone...'), { target: { value: 'pedro' } });
    await waitFor(() => expect(screen.queryByText('Maria Silva')).not.toBeInTheDocument(), ESPERA);
    fireEvent.click(screen.getByRole('button', { name: /Enviar e-mail/ }));
    const dialogo = await screen.findByRole('dialog', { name: /Enviar e-mail para Organização 2026/ }, ESPERA);
    expect(within(dialogo).getByText('Para 1 conta da lista, com acesso ou vencidas.')).toBeInTheDocument();
    await escolher(dialogo, 'Aviso de novembro');
    await waitFor(() => expect(previaDoEnvioParaGrupo).toHaveBeenCalledWith(
      pedidoDe({ filtro: 'todos', userIds: ['u3'] })), ESPERA);
  });
});
