// A subaba Enviados de Configurações, E-mails, com dados falsos.
//
// Existe porque é a tela da auditoria: se um refactor tirar o `sandbox` do
// iframe, o HTML guardado passa a rodar com a sessão do admin; se o rótulo de
// uma origem sumir, o dono lê "reenvio_envelope" cru e não sabe de onde saiu o
// e-mail. Nenhum dos dois apareceria sem cliente real do outro lado.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type {
  EnderecoBloqueado, EnvioDeEmail, EnvioDeEmailComCorpo, FiltroDeEnvios, ResultadoDaLiberacao,
} from '@/lib/email-auditoria';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));

const listarEnvios = vi.fn<(f: FiltroDeEnvios, pagina: number) => Promise<{ total: number; linhas: EnvioDeEmail[] }>>();
const verEnvio = vi.fn<(id: string) => Promise<EnvioDeEmailComCorpo | null>>();
const liberarEndereco = vi.fn<(email: string) => Promise<ResultadoDaLiberacao>>();
const listarBloqueios = vi.fn<(m: string, b: string, p: number) => Promise<{ total: number; linhas: EnderecoBloqueado[] }>>();
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));

vi.mock('sonner', () => ({ toast }));

vi.mock('@/lib/email-auditoria', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email-auditoria')>()),
  listarEnvios: (f: FiltroDeEnvios, p: number) => listarEnvios(f, p),
  verEnvio: (id: string) => verEnvio(id),
  liberarEndereco: (email: string) => liberarEndereco(email),
  listarBloqueios: (m: string, b: string, p: number) => listarBloqueios(m, b, p),
}));

// A subaba Modelos tem teste e dados próprios; aqui ela é um campo de texto,
// para provar que trocar de subaba não joga fora o que foi digitado.
vi.mock('@/components/admin/ModelosDeEmail', () => ({
  default: () => <textarea aria-label="Rascunho do modelo" defaultValue="" />,
}));

const {
  ORIGENS_DE_EMAIL, ROTULO_DA_ORIGEM, MARCADOR_LINK, MENSAGEM_DO_MOTIVO,
} = await import('@/lib/email-envio');
const {
  rotuloDaOrigem, OPCOES_DE_ORIGEM, dataHoraDeBrasilia, limitesDoPeriodo, mensagemDeErroDaAuditoria,
  textoDaLiberacao, motivoDoEnvio, ROTULO_DO_MOTIVO_DA_LISTA,
} = await import('@/lib/email-auditoria');
const { default: EmailsEnviados } = await import('@/components/admin/EmailsEnviados');
const { default: EmailsAba } = await import('@/components/admin/EmailsAba');

const enviado: EnvioDeEmail = {
  id: 'a1', criado_em: '2026-09-14T13:05:00+00:00', para: 'maria@buffetexemplo.com.br',
  para_nome: 'Maria Silva', user_id: 'u1', modelo: 'convite', modelo_nome: 'Boas-vindas (novo cliente)',
  assunto: 'Bem-vinda ao Sistema Regra 3', origem: 'aviaozinho', tipo_auth: null,
  disparado_por: 'adm', disparado_por_nome: 'Regra 3 Admin', situacao: 'enviado', erro: null,
  provedor: 'resend', provedor_id: 're_123abc', link_tipo: 'convite', tem_html: true,
};

const falhou: EnvioDeEmail = {
  ...enviado, id: 'b2', criado_em: '2026-09-14T02:30:00+00:00', para: 'joao@exemplo.com',
  para_nome: null, modelo: 'recuperar', modelo_nome: 'Recuperar senha', assunto: 'Redefinir senha',
  origem: 'reenvio_envelope', tipo_auth: 'recovery', disparado_por: null, disparado_por_nome: null,
  situacao: 'falhou', erro: 'daily_quota_exceeded', provedor: 'resend', provedor_id: null,
  link_tipo: 'recuperacao',
};

function renderizar(ui: React.ReactElement, rota = '/admin/emails/enviados') {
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

describe('rótulos de origem', () => {
  it('toda origem do contrato tem rótulo em português e entra no filtro', () => {
    for (const o of ORIGENS_DE_EMAIL) {
      const rotulo = rotuloDaOrigem(o);
      expect(rotulo).toBe(ROTULO_DA_ORIGEM[o]);
      expect(rotulo).not.toBe(o);
      // Regras de escrita: sem travessão.
      expect(rotulo).not.toMatch(/—/);
    }
    expect(OPCOES_DE_ORIGEM.map((x) => x.value)).toEqual([...ORIGENS_DE_EMAIL]);
    expect(rotuloDaOrigem('reenvio_envelope')).toBe('Reenvio pelo envelope');
    expect(rotuloDaOrigem('esqueci_senha')).toBe('Esqueci minha senha');
  });

  it('origem desconhecida aparece como veio, em vez de sumir', () => {
    expect(rotuloDaOrigem('nova_origem')).toBe('nova_origem');
    expect(rotuloDaOrigem(null)).toBe('');
  });
});

describe('datas e recados da auditoria', () => {
  it('mostra a hora de Brasília no formato dd/MM/yyyy HH:mm', () => {
    expect(dataHoraDeBrasilia('2026-09-14T13:05:00+00:00')).toBe('14/09/2026 10:05');
    // Madrugada em UTC ainda é o dia anterior em Brasília.
    expect(dataHoraDeBrasilia('2026-09-14T02:30:00Z')).toBe('13/09/2026 23:30');
    expect(dataHoraDeBrasilia('')).toBe('');
  });

  it('o período vai do começo do primeiro dia ao fim do último, em Brasília', () => {
    expect(limitesDoPeriodo({ de: '', ate: '' })).toEqual({ de: null, ate: null });
    expect(limitesDoPeriodo({ de: '2026-09-01', ate: '2026-09-14' })).toEqual({
      de: '2026-09-01T00:00:00-03:00', ate: '2026-09-14T23:59:59.999-03:00',
    });
    // Um dia só: a segunda ponta vem vazia do calendário.
    expect(limitesDoPeriodo({ de: '2026-09-14', ate: '' }).ate).toBe('2026-09-14T23:59:59.999-03:00');
  });

  it('RPC ainda não instalada vira recado em português', () => {
    expect(mensagemDeErroDaAuditoria({ code: 'PGRST202', message: 'Could not find the function calendario.email_listar_envios' }))
      .toBe('A lista de e-mails enviados ainda não está disponível: falta instalar a atualização do banco.');
    expect(mensagemDeErroDaAuditoria({ code: '42501', message: 'x' }))
      .toBe('Apenas administradores podem ver os e-mails enviados.');
  });
});

describe('subaba Enviados', () => {
  beforeEach(() => {
    listarEnvios.mockReset();
    verEnvio.mockReset();
    listarEnvios.mockResolvedValue({ total: 2, linhas: [enviado, falhou] });
  });

  it('lista com data, destinatário, modelo, origem, situação e quem disparou', async () => {
    renderizar(<EmailsEnviados />);
    const maria = await screen.findByText('Maria Silva');
    const linha = maria.closest('tr')!;
    expect(within(linha).getByText('maria@buffetexemplo.com.br')).toBeInTheDocument();
    expect(within(linha).getAllByText('14/09/2026 10:05').length).toBeGreaterThan(0);
    expect(within(linha).getAllByText('Boas-vindas (novo cliente)').length).toBeGreaterThan(0);
    expect(within(linha).getByText('Aviãozinho da lista de clientes')).toBeInTheDocument();
    expect(within(linha).getByText('Enviado')).toBeInTheDocument();
    expect(within(linha).getByText('Regra 3 Admin')).toBeInTheDocument();

    const joao = screen.getAllByText('joao@exemplo.com')[0].closest('tr')!;
    const selo = within(joao).getByText('Falhou');
    expect(selo).toHaveAttribute('title', 'Motivo: daily_quota_exceeded');
    expect(within(joao).getByText('Reenvio pelo envelope')).toBeInTheDocument();
    // O envelope chama o Auth direto do navegador: não há quem disparou.
    expect(within(joao).getByText('Sem registro')).toBeInTheDocument();
    expect(screen.getByText('2 e-mails')).toBeInTheDocument();
    expect(listarEnvios).toHaveBeenCalledWith(
      { periodo: { de: '', ate: '' }, origem: '', situacao: '', busca: '' }, 0,
    );
  });

  it('filtra pela situação e pela busca no banco', async () => {
    renderizar(<EmailsEnviados />);
    await screen.findByText('Maria Silva');

    const gatilho = screen.getByTitle('Filtrar pela situação do envio');
    fireEvent.keyDown(gatilho, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Falhou' }));
    await waitFor(() => expect(listarEnvios).toHaveBeenLastCalledWith(
      expect.objectContaining({ situacao: 'falhou' }), 0,
    ));

    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou e-mail...'), {
      target: { value: 'joao' },
    });
    await waitFor(() => expect(listarEnvios).toHaveBeenLastCalledWith(
      expect.objectContaining({ situacao: 'falhou', busca: 'joao' }), 0,
    ));
  });

  it('abre o e-mail num iframe isolado, com o link mascarado', async () => {
    verEnvio.mockResolvedValue({
      ...enviado,
      html: `<p>Olá, Maria</p><a href="${MARCADOR_LINK}">Criar minha senha</a>`,
    });
    renderizar(<EmailsEnviados />);
    fireEvent.click(await screen.findByText('Maria Silva'));

    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Bem-vinda ao Sistema Regra 3')).toBeInTheDocument();
    expect(within(dialogo).getByText('re_123abc')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Mais informações' })).toBeInTheDocument();

    const iframe = await within(dialogo).findByTitle('Corpo do e-mail enviado');
    // `sandbox` vazio: sem scripts e sem allow-same-origin.
    expect(iframe).toHaveAttribute('sandbox', '');
    expect(iframe.getAttribute('sandbox')).not.toMatch(/allow-/);
    expect(iframe.getAttribute('srcdoc')).toContain(MARCADOR_LINK);
    expect(iframe.getAttribute('srcdoc')).not.toMatch(/token_hash|redefinir-senha/);
    expect(verEnvio).toHaveBeenCalledWith('a1');
  });

  it('Enter na linha abre o e-mail, mas Enter no "i" do motivo não', async () => {
    verEnvio.mockResolvedValue({ ...falhou, html: '<p>corpo</p>' });
    renderizar(<EmailsEnviados />);
    const joao = (await screen.findAllByText('joao@exemplo.com'))[0].closest('tr')!;

    // O "i" fica dentro da linha clicável: o Enter nele subia até a linha e
    // abria o diálogo no lugar do motivo.
    fireEvent.keyDown(within(joao).getByRole('button', { name: 'Motivo da falha' }), { key: 'Enter' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.keyDown(joao, { key: 'Enter' });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(verEnvio).toHaveBeenCalledWith('b2');
  });

  it('estado vazio e erro amigável', async () => {
    listarEnvios.mockResolvedValueOnce({ total: 0, linhas: [] });
    const { unmount } = renderizar(<EmailsEnviados />);
    expect(await screen.findByText('Nenhum e-mail enviado ainda.')).toBeInTheDocument();
    unmount();

    listarEnvios.mockRejectedValueOnce({ code: 'PGRST202', message: 'Could not find the function' });
    renderizar(<EmailsEnviados />);
    expect(await screen.findByText(/falta instalar a atualização do banco/)).toBeInTheDocument();
  });
});

// ─── Migração 20260915100000: bloqueado, devolvido e a lista de bloqueio ─────

const bloqueado: EnvioDeEmail = {
  ...enviado, id: 'c3', criado_em: '2026-09-15T12:26:00+00:00', para: 'marinabarbosa.ntnbx@teste.local',
  para_nome: 'Marina Barbosa', origem: 'esqueci_senha', tipo_auth: 'recovery', disparado_por: null,
  disparado_por_nome: null, situacao: 'bloqueado', provedor: null, provedor_id: null,
  erro: 'O domínio .local é de uso interno e não recebe e-mail de fora.', motivo_codigo: 'dominio_reservado',
  link_tipo: 'recuperacao', tem_html: false, entregue_em: null, devolvido_em: null, endereco_bloqueado: false,
};

const devolvido: EnvioDeEmail = {
  ...enviado, id: 'd4', criado_em: '2026-09-15T13:00:00+00:00', para: 'ana.souza@buffetexemplo.com.br',
  para_nome: 'Ana Souza', situacao: 'devolvido', provedor_id: 're_999zzz', erro: null,
  motivo_codigo: 'devolucao', entregue_em: null, devolvido_em: '2026-09-15T13:01:00+00:00',
  endereco_bloqueado: true,
};

describe('subaba Enviados: bloqueado e devolvido', () => {
  beforeEach(() => {
    listarEnvios.mockReset();
    verEnvio.mockReset();
    liberarEndereco.mockReset();
    listarBloqueios.mockReset();
    toast.success.mockReset();
    toast.info.mockReset();
    toast.error.mockReset();
    listarEnvios.mockResolvedValue({ total: 2, linhas: [bloqueado, devolvido] });
  });

  it('as duas situações novas têm rótulo, motivo à vista e entram no filtro', async () => {
    renderizar(<EmailsEnviados />);
    const marina = (await screen.findByText('Marina Barbosa')).closest('tr')!;
    const seloB = within(marina).getByText('Bloqueado');
    expect(seloB).toHaveAttribute('title', `Motivo: ${bloqueado.erro}`);
    expect(seloB.className).toMatch(/amber/);
    // O motivo na própria linha, sem abrir nada, e no "i" para o celular.
    expect(within(marina).getByText(bloqueado.erro!)).toBeInTheDocument();
    expect(within(marina).getByRole('button', { name: 'Motivo do bloqueio' })).toBeInTheDocument();
    expect(within(marina).queryByRole('img', { name: 'Endereço na lista de bloqueio' })).not.toBeInTheDocument();

    const ana = screen.getByText('Ana Souza').closest('tr')!;
    const seloD = within(ana).getByText('Devolvido');
    expect(seloD.className).toMatch(/orange/);
    // Sem frase gravada, vale a frase padrão do código.
    expect(within(ana).getByText(MENSAGEM_DO_MOTIVO.devolucao)).toBeInTheDocument();
    expect(within(ana).getByRole('button', { name: 'Motivo da devolução' })).toBeInTheDocument();
    expect(within(ana).getByRole('img', { name: 'Endereço na lista de bloqueio' })).toBeInTheDocument();

    const gatilho = screen.getByTitle('Filtrar pela situação do envio');
    fireEvent.keyDown(gatilho, { key: 'Enter' });
    expect(await screen.findByRole('menuitemcheckbox', { name: 'Devolvido' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Bloqueado' }));
    await waitFor(() => expect(listarEnvios).toHaveBeenLastCalledWith(
      expect.objectContaining({ situacao: 'bloqueado' }), 0,
    ));
  });

  it('detalhe do bloqueado: motivo e nenhum corpo, porque nada saiu', async () => {
    verEnvio.mockResolvedValue({ ...bloqueado, html: null, bloqueio: null });
    renderizar(<EmailsEnviados />);
    fireEvent.click(await screen.findByText('Marina Barbosa'));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Motivo do bloqueio')).toBeInTheDocument();
    expect(await within(dialogo).findByText('Nada foi enviado, então não há corpo para mostrar.')).toBeInTheDocument();
    expect(within(dialogo).queryByRole('button', { name: 'Liberar' })).not.toBeInTheDocument();
  });

  it('detalhe do devolvido: datas do Resend e Liberar com confirmação e o recado', async () => {
    verEnvio.mockResolvedValue({
      ...devolvido, entregue_em: '2026-09-15T13:00:30+00:00', html: '<p>corpo</p>',
      bloqueio: {
        id: 'b1', motivo: 'devolucao', detalhe: 'Permanent / General', criado_em: '2026-09-15T13:01:00+00:00',
        atualizado_em: '2026-09-15T13:01:00+00:00', ocorrencias: 1,
      },
    });
    const recado = 'Endereço liberado no sistema. O Resend também guarda este endereço na lista de supressão dele: para a mensagem sair de verdade, remova o endereço na página Suppressions do painel do Resend.';
    liberarEndereco.mockResolvedValue({ email: devolvido.para, liberado: true, recado });
    renderizar(<EmailsEnviados />);
    fireEvent.click(await screen.findByText('Ana Souza'));

    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Devolvido em')).toBeInTheDocument();
    expect(await within(dialogo).findByText('Entregue em')).toBeInTheDocument();
    // Data e hora do envio e a da entrega, no mesmo minuto.
    expect(within(dialogo).getAllByText('15/09/2026 10:00')).toHaveLength(2);
    expect(within(dialogo).getByText('15/09/2026 10:01')).toBeInTheDocument();
    expect(await within(dialogo).findByText('Este endereço está na lista de bloqueio')).toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Liberar' }));
    // A confirmação diz o que acontece e a ressalva: só libere endereço corrigido.
    expect(await screen.findByText('Liberar este endereço?')).toBeInTheDocument();
    expect(screen.getByText(`${devolvido.para} volta a receber mensagens do sistema.`)).toBeInTheDocument();
    expect(screen.getByText(/Libere só se o endereço foi corrigido/)).toBeInTheDocument();
    expect(screen.getByText(/remova também na página Suppressions/)).toBeInTheDocument();
    expect(liberarEndereco).not.toHaveBeenCalled();

    const confirmacao = screen.getByText('Liberar este endereço?').closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Liberar' }));
    await waitFor(() => expect(liberarEndereco).toHaveBeenCalledWith(devolvido.para));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Endereço liberado', expect.objectContaining({ description: recado }),
    ));
  });

  it('a lista de bloqueio abre da barra, filtra no banco e libera', async () => {
    const ativo: EnderecoBloqueado = {
      id: 'b1', email: devolvido.para, motivo: 'reclamacao', detalhe: null, origem: 'resend', ocorrencias: 2,
      criado_em: '2026-09-15T13:01:00+00:00', atualizado_em: '2026-09-15T13:05:00+00:00',
      criado_por_nome: null, liberado_em: null, liberado_por_nome: null,
    };
    const liberado: EnderecoBloqueado = {
      ...ativo, id: 'b2', email: 'antigo@buffetexemplo.com.br', motivo: 'manual', origem: 'admin', ocorrencias: 1,
      criado_por_nome: 'Regra 3 Admin', liberado_em: '2026-09-15T14:00:00+00:00', liberado_por_nome: 'Regra 3 Admin',
    };
    listarBloqueios.mockResolvedValue({ total: 2, linhas: [ativo, liberado] });
    liberarEndereco.mockResolvedValue({ email: ativo.email, liberado: true, recado: 'Endereço liberado.' });
    renderizar(<EmailsEnviados />);
    await screen.findByText('Marina Barbosa');

    fireEvent.click(screen.getByRole('button', { name: 'Lista de bloqueio' }));
    const dialogo = await screen.findByRole('dialog');
    expect(await within(dialogo).findByText(ativo.email)).toBeInTheDocument();
    expect(listarBloqueios).toHaveBeenCalledWith('ativos', '', 0);
    expect(within(dialogo).getByText(/Marcado como spam · 15\/09\/2026 10:01 · pelo Resend · 2 vezes/)).toBeInTheDocument();
    expect(within(dialogo).getByText('Liberado em 15/09/2026 11:00 por Regra 3 Admin.')).toBeInTheDocument();
    // Só a linha ainda bloqueada tem o botão.
    expect(within(dialogo).getAllByRole('button', { name: 'Liberar' })).toHaveLength(1);

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Liberar' }));
    const confirmacao = (await screen.findByText('Liberar este endereço?')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Liberar' }));
    await waitFor(() => expect(liberarEndereco).toHaveBeenCalledWith(ativo.email));
    // O recado simples só repetiria o título do toast.
    await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith(
      'Endereço liberado', expect.objectContaining({ description: undefined }),
    ));

    fireEvent.change(within(dialogo).getByPlaceholderText('Buscar endereço...'), { target: { value: 'ana' } });
    await waitFor(() => expect(listarBloqueios).toHaveBeenLastCalledWith('ativos', 'ana', 0));
  });

  it('lista de bloqueio vazia e RPC ainda não instalada', async () => {
    listarBloqueios.mockResolvedValueOnce({ total: 0, linhas: [] });
    const { unmount } = renderizar(<EmailsEnviados />);
    await screen.findByText('Marina Barbosa');
    fireEvent.click(screen.getByRole('button', { name: 'Lista de bloqueio' }));
    expect(await screen.findByText('Nenhum endereço bloqueado agora.')).toBeInTheDocument();
    unmount();

    listarBloqueios.mockRejectedValueOnce({ code: 'PGRST202', message: 'Could not find the function' });
    renderizar(<EmailsEnviados />);
    await screen.findByText('Marina Barbosa');
    fireEvent.click(screen.getByRole('button', { name: 'Lista de bloqueio' }));
    expect(await screen.findByText(/A lista de bloqueio ainda não está disponível/)).toBeInTheDocument();
  });
});

describe('textos da lista de bloqueio', () => {
  it('a ressalva do Resend só aparece para endereço que veio de lá', () => {
    expect(textoDaLiberacao('a@b.com', 'manual')).not.toMatch(/Suppressions/);
    for (const m of ['devolucao', 'reclamacao', 'supressao']) {
      expect(textoDaLiberacao('a@b.com', m)).toMatch(/Suppressions do painel do Resend/);
    }
    const [principal, ressalva] = textoDaLiberacao('a@b.com', 'devolucao').split('\n\n');
    expect(principal).toBe('a@b.com volta a receber mensagens do sistema.');
    expect(ressalva).toMatch(/^Libere só se o endereço foi corrigido/);
  });

  it('rótulos e motivos seguem as regras de escrita', () => {
    const textos = [
      ...Object.values(ROTULO_DO_MOTIVO_DA_LISTA), textoDaLiberacao('a@b.com', 'devolucao'),
      motivoDoEnvio({ erro: null, motivo_codigo: 'supressao' }),
    ];
    for (const t of textos) {
      expect(t).not.toMatch(/—/);
      expect(t).not.toMatch(/, e /);
    }
    expect(motivoDoEnvio({ erro: '  ', motivo_codigo: 'codigo_desconhecido' })).toBe('');
    expect(motivoDoEnvio({ erro: 'frase gravada', motivo_codigo: 'devolucao' })).toBe('frase gravada');
  });
});

describe('aba E-mails', () => {
  beforeEach(() => {
    listarEnvios.mockReset();
    listarEnvios.mockResolvedValue({ total: 0, linhas: [] });
  });

  function Endereco() {
    return <span data-testid="endereco">{useLocation().pathname}</span>;
  }

  it('a subaba vem da rota e trocar de subaba não perde o rascunho do modelo', async () => {
    renderizar(<><EmailsAba /><Endereco /></>, '/admin/emails');
    const rascunho = screen.getByLabelText('Rascunho do modelo') as HTMLTextAreaElement;
    fireEvent.change(rascunho, { target: { value: 'texto não salvo' } });

    fireEvent.click(screen.getByRole('button', { name: 'Enviados' }));
    expect(screen.getByTestId('endereco')).toHaveTextContent('/admin/emails/enviados');
    expect(await screen.findByText('Nenhum e-mail enviado ainda.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Modelos' }));
    expect(screen.getByTestId('endereco')).toHaveTextContent('/admin/emails');
    expect((screen.getByLabelText('Rascunho do modelo') as HTMLTextAreaElement).value).toBe('texto não salvo');
  });
});
