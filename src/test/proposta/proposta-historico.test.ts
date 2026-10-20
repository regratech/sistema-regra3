// A proposta enviada no histórico com o PDF (16/10/2026, pedido da dona: "faz o pdf entrar sozinho no histórico").
// O crm-store é de mentira: confere o que vai para o negócio (anexo e registro com canal e valor), o arquivo órfão
// apagado quando o registro falha, o caminho do cliente sem negócio e o erro sem nenhum dos dois.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as crm from '@/lib/crm-store';
import { registrarPropostaEnviada } from '@/lib/proposta-historico';

vi.mock('@/lib/crm-store', () => ({
  enviarAnexoDoHistorico: vi.fn(),
  registrarNoHistorico: vi.fn(),
  apagarAnexoOrfao: vi.fn(),
  enviarArquivoDocumento: vi.fn(),
  salvarDocumento: vi.fn(),
  criarInteracao: vi.fn(),
}));

const ANEXO = { caminho: 'emp/negocio/lead/0d6b2c1e-1111-4222-8333-444455556666.pdf', nome: 'Proposta.pdf', tamanho: 4, mime: 'application/pdf' };

const base = {
  empresaId: 'emp',
  leadId: 'lead' as string | null,
  clienteId: 'cli' as string | null,
  orcamentoId: 'orc',
  canal: 'whatsapp' as const,
  valor: 26235.004,
  resumo: 'Proposta de casamento, 150 convidados',
  pdf: new Blob(['%PDF'], { type: 'application/pdf' }),
  nomeArquivo: 'Proposta.pdf',
};

beforeEach(() => {
  vi.mocked(crm.enviarAnexoDoHistorico).mockReset().mockResolvedValue(ANEXO);
  vi.mocked(crm.registrarNoHistorico).mockReset().mockResolvedValue({} as never);
  vi.mocked(crm.apagarAnexoOrfao).mockReset().mockResolvedValue();
  vi.mocked(crm.enviarArquivoDocumento).mockReset().mockResolvedValue({ arquivo_url: 'emp/cli/x.pdf', arquivo_nome: 'Proposta.pdf', arquivo_tamanho: 4 });
  vi.mocked(crm.salvarDocumento).mockReset().mockResolvedValue();
  vi.mocked(crm.criarInteracao).mockReset().mockResolvedValue();
});

describe('registrarPropostaEnviada', () => {
  it('com negócio, anexa o PDF e registra a proposta com o canal e o valor', async () => {
    await expect(registrarPropostaEnviada(base)).resolves.toBe('negocio');

    const [empresa, lead, arquivo] = vi.mocked(crm.enviarAnexoDoHistorico).mock.calls[0];
    expect([empresa, lead]).toEqual(['emp', 'lead']);
    expect(arquivo).toBeInstanceOf(File);
    expect(arquivo.name).toBe('Proposta.pdf');
    expect(arquivo.type).toBe('application/pdf');

    expect(crm.registrarNoHistorico).toHaveBeenCalledWith({
      empresa_id: 'emp',
      lead_id: 'lead',
      tipo: 'proposta',
      subtipo: 'whatsapp',
      texto: 'Proposta de casamento, 150 convidados',
      dados: { valor: 26235, anexos: [ANEXO] },
    });
    expect(crm.apagarAnexoOrfao).not.toHaveBeenCalled();
    expect(crm.salvarDocumento).not.toHaveBeenCalled();
    expect(crm.criarInteracao).not.toHaveBeenCalled();
  });

  it('valor que o banco não aceita vai nulo', async () => {
    await registrarPropostaEnviada({ ...base, canal: 'email', valor: Number.NaN });
    expect(crm.registrarNoHistorico).toHaveBeenCalledWith(expect.objectContaining({ subtipo: 'email', dados: { valor: null, anexos: [ANEXO] } }));
  });

  it('se o registro falha, apaga o arquivo que subiu e repassa o erro', async () => {
    vi.mocked(crm.registrarNoHistorico).mockRejectedValueOnce(new Error('Negócio não encontrado'));
    await expect(registrarPropostaEnviada(base)).rejects.toThrow('Negócio não encontrado');
    expect(crm.apagarAnexoOrfao).toHaveBeenCalledWith(ANEXO.caminho);
  });

  it('o PDF acima de 10 MB nem sobe', async () => {
    const grande = new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: 'application/pdf' });
    await expect(registrarPropostaEnviada({ ...base, pdf: grande })).rejects.toThrow('passou de 10 MB');
    expect(crm.enviarAnexoDoHistorico).not.toHaveBeenCalled();
  });

  it('sem negócio, guarda o PDF nos documentos do cliente e registra a interação', async () => {
    await expect(registrarPropostaEnviada({ ...base, leadId: null })).resolves.toBe('cliente');

    const [empresa, dono, arquivo] = vi.mocked(crm.enviarArquivoDocumento).mock.calls[0];
    expect(empresa).toBe('emp');
    expect(dono).toEqual({ clienteId: 'cli' });
    expect(arquivo.name).toBe('Proposta.pdf');
    expect(crm.salvarDocumento).toHaveBeenCalledWith({
      empresa_id: 'emp',
      cliente_id: 'cli',
      tipo: 'proposta',
      observacoes: base.resumo,
      arquivo_url: 'emp/cli/x.pdf',
      arquivo_nome: 'Proposta.pdf',
      arquivo_tamanho: 4,
    });
    expect(crm.criarInteracao).toHaveBeenCalledWith({ empresa_id: 'emp', cliente_id: 'cli', tipo: 'proposta', descricao: base.resumo });
    expect(crm.enviarAnexoDoHistorico).not.toHaveBeenCalled();
    expect(crm.registrarNoHistorico).not.toHaveBeenCalled();
  });

  it('sem cliente nem negócio, avisa e não sobe nada', async () => {
    await expect(registrarPropostaEnviada({ ...base, leadId: null, clienteId: null })).rejects.toThrow('Escolha o cliente ou o negócio deste orçamento.');
    expect(crm.enviarAnexoDoHistorico).not.toHaveBeenCalled();
    expect(crm.enviarArquivoDocumento).not.toHaveBeenCalled();
  });
});
