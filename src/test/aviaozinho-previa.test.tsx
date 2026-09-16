// A confirmação do aviãozinho da lista de clientes, com as respostas REAIS do
// ensaio da migração 20260914180000 (begin/rollback em 14/09/2026).
//
// Existe porque a prévia é o único lugar em que o admin fica sabendo, ANTES de
// enviar, que a pessoa vai entrar sem tela nenhuma. Se um refactor esconder o
// aviso ou destravar o botão com o envio desligado, o erro só apareceria com
// cliente real do outro lado.
//
// Desde 15/09/2026 (migração 20260915100000) a prévia TRAVA: o endereço é
// conferido no navegador e os motivos de `motivos_bloqueio` viram a caixa
// "Envio bloqueado". Os casos de lá estão no fim do arquivo.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ClienteOferta, PreviaDeAcesso } from '@/lib/guru-admin';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));

const previaDeAcesso = vi.fn<(email: string) => Promise<PreviaDeAcesso>>();
const enviarEmailPara = vi.fn();

const linhaPadrao: ClienteOferta = {
  transacao_id: 't1', comprador_id: 'c1', cadastro_guru: null, nome: 'Teste Teste',
  email: 'regratech1@gmail.com', telefone: null, produto_nome: 'Mesas & Receitas',
  oferta_nome: null, tem_conta: false, comprada_em: '2026-09-08T17:23:35+00:00', valor: 1,
  email_enviado_em: null, origem: 'guru',
};
// A linha da lista muda por teste: o endereço conferido no navegador é o dela.
let linha: ClienteOferta = linhaPadrao;

vi.mock('@/lib/guru-admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/guru-admin')>()),
  listarClientesOfertas: vi.fn(async () => ({ linhas: [linha], total: 1 })),
  previaDeAcesso: (email: string) => previaDeAcesso(email),
  enviarEmailPara: (...args: unknown[]) => enviarEmailPara(...args),
}));

const { default: ClientesOfertas } = await import('@/components/admin/ClientesOfertas');
const { MENSAGEM_DO_MOTIVO } = await import('@/lib/email-envio');

const base: PreviaDeAcesso = {
  email: 'regratech1@gmail.com', tem_conta: false, tem_senha: false, eh_membro_de_equipe: false,
  grupos: [], produtos_sem_grupo: [], produtos_sem_grupo_definido: [], produtos_desligados: [], produtos_vencidos: [], produtos_revogados: [],
  modelo: 'convite',
  bloqueado: false, motivos_bloqueio: [], endereco_bloqueado: null, tem_acesso_hoje: false,
  funcionalidades_novas: [], envio_recente_em: null,
};

async function abrirConfirmacao() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><ClientesOfertas /></QueryClientProvider>);
  const botao = await screen.findByTitle(/Clique para ver o que seria enviado/);
  // Com o envio desligado o aviãozinho continua clicável, inclusive para quem
  // não tem conta: é a prévia que o dono precisa conferir.
  expect(botao).not.toBeDisabled();
  fireEvent.click(botao);
  await screen.findByText('Enviar acesso por e-mail');
}

describe('confirmação do aviãozinho', () => {
  beforeEach(() => {
    linha = linhaPadrao;
    previaDeAcesso.mockReset();
    enviarEmailPara.mockReset();
  });

  it('sem conta e sem grupo: avisa que ela entra sem tela e trava o envio', async () => {
    // Resposta real de guru_previa_acesso('regratech1@gmail.com') no ensaio.
    previaDeAcesso.mockResolvedValue({
      ...base, produtos_sem_grupo: ['Mesas & Receitas'], produtos_sem_grupo_definido: ['Mesas & Receitas'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText('Esta pessoa ainda não tem conta. Vai receber um link para criar a conta e a senha.')).toBeInTheDocument();
    expect(screen.getByText('Nenhum produto que a pessoa comprou tem grupo definido: a pessoa vai entrar sem acesso a nenhuma tela.')).toBeInTheDocument();
    expect(screen.getByText('Sem grupo definido: Mesas & Receitas.')).toBeInTheDocument();
    const enviar = screen.getByRole('button', { name: 'Enviar agora' });
    expect(enviar).toBeDisabled();
    fireEvent.click(enviar);
    expect(enviarEmailPara).not.toHaveBeenCalled();
    expect(previaDeAcesso).toHaveBeenCalledWith('regratech1@gmail.com');
  });

  it('com senha: aviso de acesso ampliado e os grupos que as compras dão', async () => {
    // Resposta real para a conta de teste depois da liberação, no ensaio.
    previaDeAcesso.mockResolvedValue({
      ...base, email: 'comum@regra3.local', tem_conta: true, tem_senha: true, modelo: 'ampliado',
      grupos: [{ id: 'd11300e6-1da6-4850-9fb3-c9ce5919d3d6', nome: 'Organização 2026' }],
      produtos_vencidos: ['Logística e organização para buffet  [on-line]'],
      produtos_revogados: ['teste Asass LR3'],
      produtos_sem_grupo: ['Congresso 2024', 'Congresso 2025', 'Teste', 'teste pagarme LR3'],
      produtos_sem_grupo_definido: ['Congresso 2024', 'Congresso 2025', 'Teste', 'teste pagarme LR3'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText('Esta pessoa já tem senha. Vai receber um aviso de acesso ampliado com o botão para entrar.')).toBeInTheDocument();
    expect(screen.getByText('Organização 2026')).toBeInTheDocument();
    expect(screen.queryByText(/a pessoa vai entrar sem acesso/)).not.toBeInTheDocument();
    expect(screen.getByText('Sem grupo definido: Congresso 2024, Congresso 2025, Teste e mais 1.')).toBeInTheDocument();
    expect(screen.getByText('Acesso revogado: teste Asass LR3.')).toBeInTheDocument();
  });

  it('conta sem senha: link para criar a senha', async () => {
    previaDeAcesso.mockResolvedValue({ ...base, tem_conta: true, tem_senha: false });
    await abrirConfirmacao();
    expect(await screen.findByText('Esta pessoa já tem conta, mas ainda não criou a senha. Vai receber um link para criar a senha.')).toBeInTheDocument();
  });

  it('membro de equipe: avisa que as compras não liberam grupo', async () => {
    previaDeAcesso.mockResolvedValue({
      ...base, tem_conta: true, tem_senha: true, eh_membro_de_equipe: true, modelo: 'ampliado',
      grupos: [{ id: 'g', nome: 'Organização 2026' }],
    });
    await abrirConfirmacao();
    expect(await screen.findByText(/Esta pessoa é membro da equipe de outro buffet/)).toBeInTheDocument();
    expect(screen.queryByText('Grupos de acesso que a pessoa vai ter')).not.toBeInTheDocument();
  });

  it('função ainda não aplicada no banco: erro amigável e envio travado', async () => {
    previaDeAcesso.mockRejectedValue({ code: 'PGRST202', message: 'Could not find the function' });
    await abrirConfirmacao();
    await waitFor(() => expect(screen.getByText(/falta aplicar no banco a atualização do envio/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });
});

describe('confirmação do aviãozinho: o que trava o envio', () => {
  beforeEach(() => {
    linha = linhaPadrao;
    previaDeAcesso.mockReset();
    enviarEmailPara.mockReset();
  });

  it('sem grupo: caixa de bloqueio com o motivo e onde resolver, sem prometer envio', async () => {
    // O caso de HOJE para todo comprador: nenhum produto está ligado a grupo.
    previaDeAcesso.mockResolvedValue({
      ...base, produtos_sem_grupo: ['Mesas & Receitas'], produtos_sem_grupo_definido: ['Mesas & Receitas'],
      bloqueado: true, motivos_bloqueio: ['sem_grupo'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText('Envio bloqueado')).toBeInTheDocument();
    expect(screen.getByText(MENSAGEM_DO_MOTIVO.sem_grupo)).toBeInTheDocument();
    expect(screen.getByText('O grupo de cada produto se define em Plataformas, Produtos.')).toBeInTheDocument();
    // Bloqueado, a frase fica só no estado da conta: "vai receber" seria mentira.
    expect(screen.getByText('Esta pessoa ainda não tem conta.')).toBeInTheDocument();
    expect(screen.queryByText(/Vai receber/)).not.toBeInTheDocument();
    // O aviso âmbar de "sem acesso" não repete o que a caixa vermelha já diz.
    expect(screen.queryByText(/a pessoa vai entrar sem acesso/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });

  it('oferta com grupo e produto desligado: diz que falta ligar, não que falta grupo', async () => {
    // Resposta real de guru_previa_acesso('regratech1@gmail.com') com a migração
    // 20260915200000: o dono ligou a oferta "Mesas & Receitas (teste)" ao grupo
    // e o produto continuou desligado. A janela dizia "nenhum produto está
    // ligado a um grupo", o que parecia defeito.
    previaDeAcesso.mockResolvedValue({
      ...base, produtos_sem_grupo: ['Mesas & Receitas'], produtos_desligados: ['Mesas & Receitas'],
      bloqueado: true, motivos_bloqueio: ['sem_grupo'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText(
      'O produto Mesas & Receitas já tem grupo de acesso, mas está desligado, então a compra não libera nenhuma tela. Ligue o produto e tente de novo.',
    )).toBeInTheDocument();
    expect(screen.getByText('Para ligar, use a chave de cada produto em Plataformas, Produtos.')).toBeInTheDocument();
    expect(screen.queryByText(MENSAGEM_DO_MOTIVO.sem_grupo)).not.toBeInTheDocument();
    expect(screen.getByText('Com grupo, mas desligado: Mesas & Receitas.')).toBeInTheDocument();
    expect(screen.queryByText(/^Sem grupo definido/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });

  it('um desligado e um sem grupo de verdade: cada um na sua linha', async () => {
    previaDeAcesso.mockResolvedValue({
      ...base, produtos_sem_grupo: ['Congresso 2025', 'Mesas & Receitas'], produtos_sem_grupo_definido: ['Congresso 2025'],
      produtos_desligados: ['Mesas & Receitas'],
      bloqueado: true, motivos_bloqueio: ['sem_grupo'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText('Sem grupo definido: Congresso 2025.')).toBeInTheDocument();
    expect(screen.getByText('Com grupo, mas desligado: Mesas & Receitas.')).toBeInTheDocument();
  });

  it('compra vencida: diz que venceu e onde se muda o vencimento, não que falta grupo', async () => {
    // Com o vencimento por oferta (migração 20260915210000), comprador de oferta
    // vencida cai em sem_grupo porque nada libera tela. A frase padrão mandaria
    // definir grupo num produto que já tem.
    previaDeAcesso.mockResolvedValue({
      ...base, produtos_vencidos: ['A Escalada'], bloqueado: true, motivos_bloqueio: ['sem_grupo'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText(
      'As compras desta pessoa já venceram ou tiveram o acesso revogado, então ela entraria sem ver nada.',
    )).toBeInTheDocument();
    expect(screen.getByText('O vencimento de cada oferta se define em Grupos de acesso, Ofertas.')).toBeInTheDocument();
    expect(screen.queryByText(MENSAGEM_DO_MOTIVO.sem_grupo)).not.toBeInTheDocument();
    expect(screen.getByText('Prazo de acesso vencido: A Escalada.')).toBeInTheDocument();
  });

  it('homônimo de outra plataforma sem grupo: aparece nas duas linhas, sem sumir', async () => {
    // 'Mesas & Receitas' existe no Guru (oferta de teste com grupo) e na Kirvano
    // (sem grupo). O banco recorta por venda; tirar pelo nome escondia o da Kirvano.
    previaDeAcesso.mockResolvedValue({
      ...base, produtos_sem_grupo: ['Mesas & Receitas'], produtos_sem_grupo_definido: ['Mesas & Receitas'],
      produtos_desligados: ['Mesas & Receitas'], bloqueado: true, motivos_bloqueio: ['sem_grupo'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText('Sem grupo definido: Mesas & Receitas.')).toBeInTheDocument();
    expect(screen.getByText('Com grupo, mas desligado: Mesas & Receitas.')).toBeInTheDocument();
  });

  it('endereço na lista e envio recente: os dois motivos, com data e hora', async () => {
    previaDeAcesso.mockResolvedValue({
      ...base, tem_conta: true, tem_senha: true, modelo: 'ampliado',
      grupos: [{ id: 'g', nome: 'Organização 2026' }],
      bloqueado: true, motivos_bloqueio: ['endereco_bloqueado', 'envio_recente'],
      endereco_bloqueado: {
        id: 'b1', motivo: 'supressao', detalhe: null, criado_em: '2026-09-15T12:30:00+00:00',
        atualizado_em: '2026-09-15T12:30:00+00:00', ocorrencias: 1,
      },
      envio_recente_em: '2026-09-15T14:02:00+00:00',
    });
    await abrirConfirmacao();
    expect(await screen.findByText(MENSAGEM_DO_MOTIVO.endereco_bloqueado)).toBeInTheDocument();
    expect(screen.getByText('Na lista desde 15/09/2026 09:30. Suprimido pelo Resend.')).toBeInTheDocument();
    expect(screen.getByText(MENSAGEM_DO_MOTIVO.envio_recente)).toBeInTheDocument();
    expect(screen.getByText('Último envio em 15/09/2026 11:02.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });

  it('motivo que esta tela não conhece ainda trava, com frase genérica', async () => {
    previaDeAcesso.mockResolvedValue({ ...base, bloqueado: true, motivos_bloqueio: ['motivo_do_futuro'] });
    await abrirConfirmacao();
    expect(await screen.findByText('O servidor não libera o envio para esta pessoa agora.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });

  it('erro de digitação no e-mail da compra: bloqueia no navegador e cita o certo', async () => {
    linha = { ...linhaPadrao, email: 'mariasilva@gmial.com' };
    previaDeAcesso.mockResolvedValue({ ...base, email: 'mariasilva@gmial.com' });
    await abrirConfirmacao();
    expect(await screen.findByText(/Você quis dizer mariasilva@gmail\.com\?/)).toBeInTheDocument();
    expect(screen.getByText(/corrija o cadastro no Guru ou na Kirvano/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });

  it('erro de digitação e sem grupo juntos: uma caixa só com os dois motivos', async () => {
    // Antes os motivos do banco sumiam enquanto o endereço estava errado, e o
    // admin só descobria o "sem grupo" depois de corrigir o cadastro.
    linha = { ...linhaPadrao, email: 'mariasilva@gmial.com' };
    previaDeAcesso.mockResolvedValue({
      ...base, email: 'mariasilva@gmial.com', bloqueado: true, motivos_bloqueio: ['sem_grupo'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText(MENSAGEM_DO_MOTIVO.sem_grupo)).toBeInTheDocument();
    expect(screen.getByText(/Você quis dizer mariasilva@gmail\.com\?/)).toBeInTheDocument();
    expect(screen.getAllByText('Envio bloqueado')).toHaveLength(1);
    expect(screen.queryByText('O servidor não libera o envio para esta pessoa agora.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });

  it('domínio de teste com a prévia recusando: um recado só, sem o erro técnico', async () => {
    linha = { ...linhaPadrao, email: 'marinabarbosa.ntnbx@teste.local' };
    previaDeAcesso.mockRejectedValue({ code: '22023', message: 'E-mail inválido' });
    await abrirConfirmacao();
    // O recado aparece já enquanto consulta e continua depois da recusa.
    await waitFor(() => expect(previaDeAcesso).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Consultando a conta e as compras…')).not.toBeInTheDocument());
    expect(screen.getByText('O domínio .local é de uso interno e não recebe e-mail de fora.')).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível consultar/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });

  it('conta com acesso novo: lista as telas que as compras liberam', async () => {
    previaDeAcesso.mockResolvedValue({
      ...base, tem_conta: true, tem_senha: true, modelo: 'ampliado', tem_acesso_hoje: true,
      grupos: [{ id: 'g', nome: 'Organização 2026' }], funcionalidades_novas: ['crm', 'financeiro'],
    });
    await abrirConfirmacao();
    expect(await screen.findByText(/^Telas novas para esta pessoa: /)).toBeInTheDocument();
    expect(screen.queryByText('Envio bloqueado')).not.toBeInTheDocument();
  });
});
