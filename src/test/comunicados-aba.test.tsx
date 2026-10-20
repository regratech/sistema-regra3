// A subaba Comunicados de Configurações, E-mails, com a lib do envio para grupos
// mockada.
//
// Existe porque é a tela que decide se e-mail sai para cliente de verdade: se um
// refactor deixar o Liberar passar sem a frase, ou o Cancelar de um lote calar
// os e-mails que ainda estão saindo, nada disso apareceria sem cliente real do
// outro lado. Também prova que a prévia do comunicado roda isolada (sandbox) e
// usa as mesmas funções do envio. Todo erro vira toast com a frase da lib.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type {
  Comunicado, ConfigDoEnvioEmMassa, DestinatarioDoLote, LoteDeEnvio,
} from '@/lib/email-grupo';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

/* eslint-disable @typescript-eslint/no-explicit-any */
const lib = vi.hoisted(() => ({
  lerConfigDoEnvio: vi.fn<() => Promise<any>>(),
  salvarConfigDoEnvio: vi.fn<(p: any) => Promise<any>>(),
  liberarEnvioEmMassa: vi.fn<(liberar: boolean, frase?: string) => Promise<any>>(),
  listarComunicados: vi.fn<(incluirArquivados?: boolean) => Promise<any>>(),
  criarComunicado: vi.fn<(d: any) => Promise<any>>(),
  salvarComunicado: vi.fn<(id: string, d: any) => Promise<any>>(),
  arquivarComunicado: vi.fn<(id: string) => Promise<void>>(),
  desarquivarComunicado: vi.fn<(id: string) => Promise<void>>(),
  listarLotes: vi.fn<(limite?: number, offset?: number) => Promise<any>>(),
  listarDestinatariosDoLote: vi.fn<(id: string) => Promise<any>>(),
  pausarLote: vi.fn<(id: string) => Promise<void>>(),
  retomarLote: vi.fn<(id: string) => Promise<void>>(),
  cancelarLote: vi.fn<(id: string) => Promise<any>>(),
  processarFilaAgora: vi.fn<() => Promise<any>>(),
}));
/* eslint-enable @typescript-eslint/no-explicit-any */

vi.mock('@/lib/email-grupo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email-grupo')>()),
  ...lib,
}));

// As outras duas subabas têm teste e dados próprios.
vi.mock('@/components/admin/ModelosDeEmail', () => ({ default: () => <p>Subaba modelos</p> }));
vi.mock('@/components/admin/EmailsEnviados', () => ({ default: () => <p>Subaba enviados</p> }));

const { FRASE_DE_LIBERAR } = await import('@/lib/email-grupo');
const { default: ComunicadosAba } = await import('@/components/admin/ComunicadosAba');
const { default: EmailsAba } = await import('@/components/admin/EmailsAba');

const ESPERA = { timeout: 8000 };

const configTravada: ConfigDoEnvioEmMassa = {
  massa_liberada: false, emails_de_teste: ['dono@regra3.com.br'], cota_24h: 100, reserva_transacional: 30,
  cota_mensal: 3000, reserva_mensal: 600, por_execucao: 20, limite_devolucao_pct: 4, pausado_ate: null,
  pausa_motivo: null, liberado_por_nome: null, liberado_em: null, atualizado_em: '2026-09-15T12:00:00Z',
  cota_disponivel: 58, usados_24h: 12, usados_mes: 340, pendentes: 7, convites_pendentes: 2,
  convites_desde: null,
};

const aviso: Comunicado = {
  id: 'c1', nome: 'Aulas de outubro', assunto: 'As aulas de outubro chegaram', texto: 'Olá, {{ .PrimeiroNome }}.',
  com_botao: true, criado_em: '2026-09-10T12:00:00Z', atualizado_em: '2026-09-14T13:05:00Z', arquivado_em: null,
};
const antigo: Comunicado = {
  ...aviso, id: 'c2', nome: 'Matrículas de 2025', assunto: 'Matrículas abertas', arquivado_em: '2026-01-02T12:00:00Z',
};

const lote: LoteDeEnvio = {
  id: 'l1', criado_em: '2026-09-15T13:00:00Z', criado_por_nome: 'Regra 3 Admin', group_id: 'g1',
  group_nome: 'Organização 2026', filtro: 'vigentes', mensagem: 'comunicado', nome_mensagem: 'Aulas de outubro',
  modo: 'teste', situacao: 'ativo', total: 10, pendentes: 4, enviando: 1, enviados: 3, bloqueados: 2, falharam: 0,
  incertos: 0, cancelados: 0, devolvidos: 0, proxima_saida: '2026-09-15T14:07:00Z', concluido_em: null,
};

const destinatarios: DestinatarioDoLote[] = [
  { nome: 'Maria Silva', email: 'maria@buffet.com.br', situacao: 'enviado', motivo_codigo: null, erro: null,
    modelo_usado: 'comunicado', enviado_em: '2026-09-15T13:07:00Z', tentativas: 1 },
  { nome: 'João Equipe', email: 'joao@buffet.com.br', situacao: 'bloqueado', motivo_codigo: 'membro_de_equipe', erro: null,
    modelo_usado: null, enviado_em: null, tentativas: 1 },
];

function renderizar(ui: React.ReactElement, rota = '/admin/emails/comunicados') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <Routes>
          <Route path="/admin/:aba" element={ui} />
          <Route path="/admin/:aba/:secao" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** A caixa de diálogo aberta (confirmação ou editor). */
const dialogo = () => screen.getByRole('dialog');

describe('subaba Comunicados', { timeout: 20_000 }, () => {
  beforeEach(() => {
    Object.values(lib).forEach((f) => f.mockReset());
    Object.values(toast).forEach((f) => f.mockReset());
    lib.lerConfigDoEnvio.mockResolvedValue(configTravada);
    lib.listarComunicados.mockResolvedValue([aviso, antigo]);
    lib.listarLotes.mockResolvedValue({ total: 1, linhas: [lote] });
    lib.listarDestinatariosDoLote.mockResolvedValue(destinatarios);
  });

  it('a subaba vem da rota e fica entre Modelos e Enviados', async () => {
    function Endereco() {
      return <span data-testid="endereco">{useLocation().pathname}</span>;
    }
    renderizar(<><EmailsAba /><Endereco /></>, '/admin/emails');
    const abas = screen.getAllByRole('button').map((b) => b.textContent).filter((t) => ['Modelos', 'Comunicados', 'Enviados'].includes(t ?? ''));
    expect(abas).toEqual(['Modelos', 'Comunicados', 'Enviados']);

    fireEvent.click(screen.getByRole('button', { name: 'Comunicados' }));
    expect(screen.getByTestId('endereco')).toHaveTextContent('/admin/emails/comunicados');
    expect(await screen.findByText('Envio em massa', {}, ESPERA)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Enviados' }));
    expect(screen.getByTestId('endereco')).toHaveTextContent('/admin/emails/enviados');
    expect(screen.getByText('Subaba enviados')).toBeInTheDocument();
    // Comunicados só monta aberta: nada de consultar o banco escondida.
    expect(screen.queryByText('Envio em massa')).not.toBeInTheDocument();
  });

  it('travado: mostra a situação e a cota; liberar só vai com a frase digitada', async () => {
    // O banco passa a devolver liberado: a tela relê a configuração depois de mudar a trava.
    lib.liberarEnvioEmMassa.mockImplementation(async () => {
      lib.lerConfigDoEnvio.mockResolvedValue({ ...configTravada, massa_liberada: true });
      return { ...configTravada, massa_liberada: true };
    });
    renderizar(<ComunicadosAba />);
    expect(await screen.findByText('Travado', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Só os e-mails da lista de teste recebem.')).toBeInTheDocument();
    // O convite das compras tem linha própria: aqui, desligado.
    expect(screen.getByText('Convite das compras:')).toBeInTheDocument();
    expect(screen.getByText('desligado.')).toBeInTheDocument();
    expect(screen.getByText('58')).toBeInTheDocument();
    expect(screen.getByText('340')).toBeInTheDocument();
    expect(screen.getByText('dono@regra3.com.br')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Liberar/ }));
    const caixa = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(caixa).getByText('Liberar o envio em massa?')).toBeInTheDocument();
    const confirmar = within(caixa).getByRole('button', { name: 'Liberar' });
    expect(confirmar).toBeDisabled();

    const campo = within(caixa).getByLabelText(/Para confirmar, digite/);
    fireEvent.change(campo, { target: { value: 'liberar envio' } });
    expect(confirmar).toBeDisabled();
    fireEvent.click(confirmar);
    expect(lib.liberarEnvioEmMassa).not.toHaveBeenCalled();

    fireEvent.change(campo, { target: { value: FRASE_DE_LIBERAR } });
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() => expect(lib.liberarEnvioEmMassa).toHaveBeenCalledWith(true, 'LIBERAR ENVIO'), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Envio em massa liberado', expect.anything()), ESPERA);
    expect(await screen.findByText('Liberado', {}, ESPERA)).toBeInTheDocument();
  });

  it('liberar com erro mostra o toast com a frase da lib e deixa a caixa aberta', async () => {
    lib.liberarEnvioEmMassa.mockRejectedValue({ code: 'PGRST202', message: 'Could not find the function' });
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByRole('button', { name: /Liberar/ }, ESPERA));
    fireEvent.change(within(dialogo()).getByLabelText(/Para confirmar, digite/), { target: { value: FRASE_DE_LIBERAR } });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Liberar' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'O envio para grupos ainda não está disponível: falta aplicar no banco a atualização.'), ESPERA);
    expect(screen.getByText('Liberar o envio em massa?')).toBeInTheDocument();
  });

  it('liberado: travar é uma confirmação simples', async () => {
    lib.lerConfigDoEnvio.mockResolvedValue({
      ...configTravada, massa_liberada: true, liberado_por_nome: 'Regra 3 Admin', liberado_em: '2026-09-15T13:00:00Z',
    });
    lib.liberarEnvioEmMassa.mockResolvedValue(configTravada);
    renderizar(<ComunicadosAba />);
    expect(await screen.findByText('Liberado', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Liberado por Regra 3 Admin em 15/09/2026 10:00.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Travar/ }));
    const caixa = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(caixa).queryByLabelText(/Para confirmar, digite/)).not.toBeInTheDocument();
    fireEvent.click(within(caixa).getByRole('button', { name: 'Travar' }));
    await waitFor(() => expect(lib.liberarEnvioEmMassa).toHaveBeenCalledWith(false, undefined), ESPERA);
  });

  it('lista de teste: recusa endereço inválido e salva a lista com os números', async () => {
    lib.salvarConfigDoEnvio.mockImplementation(async (p) => ({ ...configTravada, emails_de_teste: p.emailsDeTeste }));
    renderizar(<ComunicadosAba />);
    const campo = await screen.findByLabelText('Novo e-mail de teste', {}, ESPERA);
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();

    fireEvent.change(campo, { target: { value: 'fulano@' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(screen.getByText('Falta o domínio depois do @.')).toBeInTheDocument();

    fireEvent.change(campo, { target: { value: ' Conferente@Regra3.com.br ' } });
    fireEvent.click(screen.getByRole('button', { name: /Adicionar/ }));
    expect(screen.getByText('conferente@regra3.com.br')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('E-mails por execução'), { target: { value: '150' } });
    expect(screen.getByText('Use um número de 1 a 100.')).toBeInTheDocument();
    expect(salvar).toBeDisabled();
    fireEvent.change(screen.getByLabelText('E-mails por execução'), { target: { value: '10' } });

    fireEvent.click(screen.getByRole('button', { name: 'Tirar dono@regra3.com.br da lista de teste' }));
    fireEvent.click(salvar);
    await waitFor(() => expect(lib.salvarConfigDoEnvio).toHaveBeenCalledWith({
      emailsDeTeste: ['conferente@regra3.com.br'], reservaTransacional: 30, porExecucao: 10,
    }), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Configuração do envio salva'), ESPERA);
  });

  it('fila pausada: mostra até quando e por quê; retomar usa o que está gravado', async () => {
    lib.lerConfigDoEnvio.mockResolvedValue({
      ...configTravada, pausado_ate: '2099-01-01T12:00:00Z', pausa_motivo: 'Devolução alta nas últimas 24 horas',
    });
    lib.salvarConfigDoEnvio.mockResolvedValue(configTravada);
    renderizar(<ComunicadosAba />);
    expect(await screen.findByText(/Fila pausada até 01\/01\/2099/, {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Motivo: Devolução alta nas últimas 24 horas.')).toBeInTheDocument();
    // Um rascunho não pode ir junto com o retomar: nem um endereço acrescentado à
    // lista de teste nem um número mudado e ainda não salvo.
    fireEvent.change(screen.getByLabelText('Novo e-mail de teste'), { target: { value: 'rascunho@regra3.com.br' } });
    fireEvent.click(screen.getByRole('button', { name: /Adicionar/ }));
    expect(screen.getByText('rascunho@regra3.com.br')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('E-mails por execução'), { target: { value: '5' } });

    fireEvent.click(screen.getByRole('button', { name: /Retomar/ }));
    fireEvent.click(within(await screen.findByRole('dialog', {}, ESPERA)).getByRole('button', { name: 'Retomar' }));
    await waitFor(() => expect(lib.salvarConfigDoEnvio).toHaveBeenCalledWith({
      emailsDeTeste: ['dono@regra3.com.br'], reservaTransacional: 30, porExecucao: 20, limparPausa: true,
    }), ESPERA);
    expect(lib.salvarConfigDoEnvio).toHaveBeenCalledTimes(1);
  });

  it('comunicados: arquivados ficam escondidos pelo filtro e arquivar chama a lib', async () => {
    lib.arquivarComunicado.mockResolvedValue(undefined);
    renderizar(<ComunicadosAba />);
    expect(await screen.findByText('Aulas de outubro', {}, ESPERA)).toBeInTheDocument();
    expect(lib.listarComunicados).toHaveBeenCalledWith(true);
    expect(screen.queryByText('Matrículas de 2025')).not.toBeInTheDocument();
    expect(screen.getByText('1 comunicado · 1 arquivado')).toBeInTheDocument();

    fireEvent.keyDown(screen.getByTitle('Mostrar os comunicados em uso, os arquivados ou todos'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Arquivados' }, ESPERA));
    expect(await screen.findByText('Matrículas de 2025', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByText('Aulas de outubro')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desarquivar Matrículas de 2025' })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByTitle('Mostrar os comunicados em uso, os arquivados ou todos'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Em uso' }, ESPERA));
    fireEvent.click(await screen.findByRole('button', { name: 'Arquivar Aulas de outubro' }, ESPERA));
    await waitFor(() => expect(lib.arquivarComunicado).toHaveBeenCalledWith('c1'), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Comunicado arquivado', expect.anything()), ESPERA);
  });

  it('novo comunicado: erros ao vivo, prévia isolada com a pessoa de exemplo e criar', async () => {
    lib.criarComunicado.mockImplementation(async (d) => ({ ...aviso, ...d, id: 'c3' }));
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByRole('button', { name: /Novo/ }, ESPERA));
    const caixa = await screen.findByRole('dialog', {}, ESPERA);
    // Recém aberto não dá bronca escrita, mas os obrigatórios já têm a borda
    // vermelha e o Criar fica travado até preencher.
    expect(within(caixa).queryByText('Dê um nome ao comunicado.')).not.toBeInTheDocument();
    expect(within(caixa).getByLabelText('Nome *')).toHaveAttribute('aria-invalid', 'true');
    expect(within(caixa).getByRole('button', { name: 'Criar comunicado' })).toBeDisabled();

    fireEvent.change(within(caixa).getByLabelText('Nome *'), { target: { value: 'Aviso de setembro' } });
    fireEvent.change(within(caixa).getByLabelText('Assunto do e-mail *'), { target: { value: 'Novidade para {{ .Apelido }}' } });
    expect(within(caixa).getByText(/A variável \{\{ \.Apelido \}\} do assunto não existe/)).toBeInTheDocument();
    expect(within(caixa).getByText('Escreva o texto do e-mail.')).toBeInTheDocument();

    expect(within(caixa).getByRole('button', { name: 'Criar comunicado' })).toBeDisabled();
    fireEvent.click(within(caixa).getByRole('button', { name: 'Criar comunicado' }));
    expect(lib.criarComunicado).not.toHaveBeenCalled();

    fireEvent.change(within(caixa).getByLabelText('Assunto do e-mail *'), { target: { value: 'Novidade para ' } });
    fireEvent.change(within(caixa).getByLabelText('Texto *'), { target: { value: 'Preço <b>R$ 10</b> & $& $$\n\nSegundo parágrafo, ' } });
    fireEvent.click(within(caixa).getByRole('button', { name: 'Inserir a variável PrimeiroNome' }));
    expect((within(caixa).getByLabelText('Texto *') as HTMLTextAreaElement).value).toBe(
      'Preço <b>R$ 10</b> & $& $$\n\nSegundo parágrafo, {{ .PrimeiroNome }}');
    expect(within(caixa).queryByRole('list')).not.toBeInTheDocument();

    const previa = within(caixa).getByTitle('Prévia do comunicado');
    expect(previa.getAttribute('sandbox')).toBe('');
    const html = previa.getAttribute('srcdoc') ?? '';
    expect(html).toContain('Preço &lt;b&gt;R$ 10&lt;/b&gt; &amp; $&amp; $$');
    expect(html).toContain('Segundo parágrafo, Maria');
    expect(html).toContain('Entrar no sistema');
    expect(html).not.toMatch(/\{\{\s*\.(Nome|PrimeiroNome|Email|SiteURL)/);

    fireEvent.click(within(caixa).getByLabelText('Mostrar o botão Entrar no sistema'));
    expect(within(caixa).getByTitle('Prévia do comunicado').getAttribute('srcdoc')).not.toContain('Entrar no sistema');

    fireEvent.click(within(caixa).getByRole('button', { name: 'Criar comunicado' }));
    await waitFor(() => expect(lib.criarComunicado).toHaveBeenCalledWith({
      nome: 'Aviso de setembro', assunto: 'Novidade para ',
      texto: 'Preço <b>R$ 10</b> & $& $$\n\nSegundo parágrafo, {{ .PrimeiroNome }}', com_botao: false,
    }), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Comunicado criado'), ESPERA);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
  });

  it('editar comunicado: erro do banco vira toast e o editor continua aberto', async () => {
    lib.salvarComunicado.mockRejectedValue({ code: '23514', message: 'O comunicado tem uma variável desconhecida.' });
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByTitle('Editar o comunicado', {}, ESPERA));
    const caixa = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(caixa).getByText('Editar comunicado')).toBeInTheDocument();
    const salvar = within(caixa).getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    fireEvent.change(within(caixa).getByLabelText('Nome *'), { target: { value: 'Aulas de novembro' } });
    fireEvent.click(salvar);
    await waitFor(() => expect(lib.salvarComunicado).toHaveBeenCalledWith('c1', expect.objectContaining({ nome: 'Aulas de novembro' })), ESPERA);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('O comunicado tem uma variável desconhecida.'), ESPERA);
    expect(screen.getByText('Editar comunicado')).toBeInTheDocument();
  });

  it('lotes: progresso, contagens e destinatários com o motivo do bloqueio', async () => {
    renderizar(<ComunicadosAba />);
    expect(await screen.findByText('Organização 2026', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Teste')).toBeInTheDocument();
    expect(screen.getByText('Ativo')).toBeInTheDocument();
    expect(screen.getByText('Aulas de outubro · Contas com acesso agora')).toBeInTheDocument();
    expect(screen.getByText('3 de 10 enviados')).toBeInTheDocument();
    expect(screen.getByText(/4 pendentes · 1 enviando · 2 bloqueados/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Enviados de Organização 2026' })).toHaveAttribute('aria-valuenow', '3');

    fireEvent.click(screen.getByRole('button', { name: 'Ver destinatários' }));
    await waitFor(() => expect(lib.listarDestinatariosDoLote).toHaveBeenCalledWith('l1'), ESPERA);
    expect(await screen.findByText('João Equipe', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText(/A conta virou membro de equipe de outro buffet/)).toBeInTheDocument();
    expect(screen.getByText('Bloqueado')).toBeInTheDocument();
  });

  it('destinatários: pendente adiado mostra o motivo em cor neutra e a frase muda com a situação', async () => {
    lib.listarDestinatariosDoLote.mockResolvedValue([
      { nome: 'Ana Convite', email: 'ana@buffet.com.br', situacao: 'pendente', motivo_codigo: 'link_recente',
        erro: 'Um link de acesso saiu para este endereço nas últimas 24 horas.', modelo_usado: null, enviado_em: null, tentativas: 1 },
      { nome: 'Bia Espera', email: 'bia@buffet.com.br', situacao: 'pendente', motivo_codigo: null, erro: null,
        modelo_usado: null, enviado_em: null, tentativas: 0 },
      { nome: 'Caio Talvez', email: 'caio@buffet.com.br', situacao: 'incerto', motivo_codigo: 'provedor_sem_resposta',
        erro: 'Tempo esgotado. A mensagem pode ter saído e não será reenviada.', modelo_usado: 'convite', enviado_em: null, tentativas: 1 },
      { nome: 'Davi Depois', email: 'davi@buffet.com.br', situacao: 'pendente', motivo_codigo: 'provedor_sem_resposta',
        erro: 'Tempo esgotado.', modelo_usado: 'comunicado', enviado_em: null, tentativas: 1 },
    ]);
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver destinatários' }, ESPERA));
    expect(await screen.findByText('Ana Convite', {}, ESPERA)).toBeInTheDocument();

    const linha = (nome: string) => screen.getByText(nome).closest('li')!;
    const motivoDaAna = within(linha('Ana Convite')).getByText(/O convite espera ele vencer/);
    expect(motivoDaAna).toHaveClass('text-muted-foreground');
    expect(motivoDaAna).not.toHaveClass('text-amber-800');
    // Pendente sem motivo é só a vez dele que ainda não chegou: nada de frase.
    expect(linha('Bia Espera').textContent).toBe('Bia Esperabia@buffet.com.brPendente');
    // O mesmo código: no incerto não volta; no pendente a fila tenta de novo, sem prometer quando.
    expect(within(linha('Caio Talvez')).getByText(/o e-mail pode ter saído/)).toHaveClass('text-amber-800');
    expect(within(linha('Davi Depois')).getByText(
      'O provedor não respondeu a tempo. A fila só tenta de novo depois de alguns minutos, sem mandar duas vezes.',
    )).toHaveClass('text-muted-foreground');
  });

  // A conta sem acesso usa a frase de MENSAGEM_DO_MOTIVO (a mesma da auditoria):
  // o teste guarda a queda para ela na lista dos destinatários. O prazo vencido
  // tem frase própria do envio para grupo (a mesma de FRASE_DA_FILA na
  // email-fila), porque quase sempre é o vínculo com ESTE grupo que venceu.
  it('destinatários: conta sem acesso ao sistema mostra a frase do motivo', async () => {
    lib.listarLotes.mockResolvedValue({ total: 1, linhas: [{ ...lote, mensagem: 'acesso', nome_mensagem: 'Acesso' }] });
    lib.listarDestinatariosDoLote.mockResolvedValue([
      { nome: 'Eva Vencida', email: 'eva@buffet.com.br', situacao: 'bloqueado', motivo_codigo: 'conta_acesso_vencido',
        erro: null, modelo_usado: 'ampliado', enviado_em: null, tentativas: 1 },
      { nome: 'Fábio Sem Tela', email: 'fabio@buffet.com.br', situacao: 'bloqueado', motivo_codigo: 'conta_sem_acesso',
        erro: null, modelo_usado: 'convite', enviado_em: null, tentativas: 1 },
    ]);
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver destinatários' }, ESPERA));
    expect(await screen.findByText('Eva Vencida', {}, ESPERA)).toBeInTheDocument();
    const linha = (nome: string) => screen.getByText(nome).closest('li')!;
    expect(within(linha('Eva Vencida')).getByText(
      'O prazo desta conta neste grupo venceu, então a mensagem de acesso não saiu.')).toBeInTheDocument();
    expect(linha('Eva Vencida').textContent).not.toContain('O acesso da conta venceu');
    expect(within(linha('Fábio Sem Tela')).getByText(
      'A conta não tem acesso a nenhuma tela do sistema, então o link não foi enviado.')).toBeInTheDocument();
  });

  it('destinatários: grupo que não abre nenhuma tela mostra a frase da fila, mesmo sem o erro gravado', async () => {
    lib.listarLotes.mockResolvedValue({ total: 1, linhas: [{ ...lote, mensagem: 'acesso', nome_mensagem: 'Acesso' }] });
    lib.listarDestinatariosDoLote.mockResolvedValue([
      { nome: 'Gil Grupo', email: 'gil@buffet.com.br', situacao: 'bloqueado', motivo_codigo: 'grupo_sem_tela',
        erro: null, modelo_usado: 'convite', enviado_em: null, tentativas: 1 },
    ]);
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver destinatários' }, ESPERA));
    expect(await screen.findByText('Gil Grupo', {}, ESPERA)).toBeInTheDocument();
    const linha = screen.getByText('Gil Grupo').closest('li')!;
    expect(within(linha).getByText(
      'O grupo deste envio não abre nenhuma tela, então a mensagem de acesso não serve para ele.')).toBeInTheDocument();
    expect(linha.textContent).not.toContain('grupo_sem_tela');
  });

  it('convite das compras ligado: mostra desde quando, em Brasília, com a trava ainda fechada', async () => {
    lib.lerConfigDoEnvio.mockResolvedValue({ ...configTravada, convites_desde: '2026-09-17T15:30:00+00:00' });
    renderizar(<ComunicadosAba />);
    expect(await screen.findByText('Travado', {}, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('ligado para as compras feitas desde 17/09/2026 12:30.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sobre o convite das compras' }));
    const dica = await screen.findByText(/Vale só para as compras feitas depois que o convite foi ligado/, {}, ESPERA);
    expect(dica.textContent).toContain('Não depende da trava do envio em massa.');
  });

  it('as dicas da fila dizem o ritmo do agendador sem prometer hora certa', async () => {
    // O agendador foi ligado na publicação de 17/09/2026: de hora em hora para os
    // grupos e de 5 em 5 minutos para os convites das compras.
    renderizar(<ComunicadosAba />);
    await screen.findByText('Organização 2026', {}, ESPERA);
    const dicas: Array<[string, RegExp]> = [
      ['Sobre a trava do envio em massa', /cada vez que ela roda: no Processar agora ou pelo agendador, de hora em hora para os grupos e de 5 em 5 minutos para os convites\./],
      ['Sobre os e-mails por execução', /cada vez que roda \(no Processar agora ou pelo agendador\)\. Um número menor espalha o envio pelo dia\. Os convites das compras não entram nessa conta\.$/],
      ['Sobre os envios para grupos', /cada vez que ela roda \(no Processar agora ou pelo agendador, de hora em hora\)/],
      ['Sobre a reserva diária', /O convite das compras também é e-mail de acesso e pode usar a reserva, mas sempre deixa uma sobra de até 10 por dia/],
      ['Sobre: pendentes', /^E-mails que ainda esperam a vez na fila: 5 dos envios para grupos ativos e 2 convites das compras\.$/],
    ];
    for (const [rotulo, esperado] of dicas) {
      fireEvent.click(screen.getByRole('button', { name: rotulo }));
      const texto = await screen.findByText(esperado, {}, ESPERA);
      expect(texto.textContent).not.toMatch(/próxima hora/);
    }
    expect(document.body.textContent).not.toMatch(/próxima hora|quando ele estiver ligado/);
  });

  it('cancelar um lote avisa dos e-mails que já estão saindo', async () => {
    lib.cancelarLote.mockResolvedValue({ situacao: 'cancelado', cancelados: 4, em_andamento: 1 });
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByRole('button', { name: /^Cancelar$/ }, ESPERA));
    const caixa = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(caixa).getByText('Cancelar este envio?')).toBeInTheDocument();
    expect(within(caixa).getByText(/4 pendentes não saem mais/)).toBeInTheDocument();
    expect(within(caixa).getByText(/1 e-mail já está saindo e ainda pode chegar/)).toBeInTheDocument();
    fireEvent.click(within(caixa).getByRole('button', { name: 'Cancelar envio' }));
    await waitFor(() => expect(lib.cancelarLote).toHaveBeenCalledWith('l1'), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Envio cancelado', expect.objectContaining({
      description: '4 pendentes não saem mais. 1 e-mail já estava saindo e ainda pode chegar.',
    })), ESPERA);
  });

  it('retomar um lote pausado passa pela confirmação', async () => {
    lib.listarLotes.mockResolvedValue({ total: 1, linhas: [{ ...lote, situacao: 'pausado' }] });
    lib.retomarLote.mockResolvedValue(undefined);
    renderizar(<ComunicadosAba />);
    expect(await screen.findByText('Pausado', {}, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pausar/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retomar/ }));
    fireEvent.click(within(await screen.findByRole('dialog', {}, ESPERA)).getByRole('button', { name: 'Retomar' }));
    await waitFor(() => expect(lib.retomarLote).toHaveBeenCalledWith('l1'), ESPERA);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Envio retomado'), ESPERA);
  });

  it('pausar um lote passa pela confirmação; erro vira toast', async () => {
    lib.pausarLote.mockRejectedValue(new Error('Este envio não está ativo.'));
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByRole('button', { name: /Pausar/ }, ESPERA));
    fireEvent.click(within(await screen.findByRole('dialog', {}, ESPERA)).getByRole('button', { name: 'Pausar' }));
    await waitFor(() => expect(lib.pausarLote).toHaveBeenCalledWith('l1'), ESPERA);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Este envio não está ativo.'), ESPERA);
  });

  it('processar agora: resumo no toast; parada que pede atenção vira aviso; fila não publicada vira erro', async () => {
    lib.processarFilaAgora.mockResolvedValueOnce({ ok: true, processados: 5, enviados: 4, bloqueados: 1, parou_por: null });
    renderizar(<ComunicadosAba />);
    fireEvent.click(await screen.findByRole('button', { name: /Processar agora/ }, ESPERA));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Fila processada: 4 enviados, 1 bloqueado', expect.anything()), ESPERA);

    // O disjuntor de devolução responde ok com nada processado: não pode sair verde.
    lib.processarFilaAgora.mockResolvedValueOnce({ ok: true, processados: 0, enviados: 0, parou_por: 'devolucao' });
    await waitFor(() => expect(screen.getByRole('button', { name: /Processar agora/ })).toBeEnabled(), ESPERA);
    fireEvent.click(screen.getByRole('button', { name: /Processar agora/ }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith('A fila parou sem enviar', expect.objectContaining({
      description: 'Parou porque a devolução passou do limite nas últimas 24 horas e a fila foi pausada.',
    })), ESPERA);
    expect(toast.success).toHaveBeenCalledTimes(1);

    // Limite por rodada é o ritmo normal: continua sucesso.
    lib.processarFilaAgora.mockResolvedValueOnce({ ok: true, processados: 2, enviados: 2, parou_por: 'limite_da_rodada' });
    await waitFor(() => expect(screen.getByRole('button', { name: /Processar agora/ })).toBeEnabled(), ESPERA);
    fireEvent.click(screen.getByRole('button', { name: /Processar agora/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Fila processada: 2 enviados', {
      description: 'Parou porque chegou ao limite por rodada.',
    }), ESPERA);
    expect(toast.warning).toHaveBeenCalledTimes(1);

    lib.processarFilaAgora.mockResolvedValueOnce({ ok: false, erro: 'A fila ainda não está publicada.' });
    await waitFor(() => expect(screen.getByRole('button', { name: /Processar agora/ })).toBeEnabled(), ESPERA);
    fireEvent.click(screen.getByRole('button', { name: /Processar agora/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A fila ainda não está publicada.'), ESPERA);

    lib.processarFilaAgora.mockRejectedValueOnce({ code: '42883', message: 'function does not exist' });
    await waitFor(() => expect(screen.getByRole('button', { name: /Processar agora/ })).toBeEnabled(), ESPERA);
    fireEvent.click(screen.getByRole('button', { name: /Processar agora/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'O envio para grupos ainda não está disponível: falta aplicar no banco a atualização.'), ESPERA);
  });
});
