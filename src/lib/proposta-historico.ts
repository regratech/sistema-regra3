// A proposta para o cliente no histórico (16/10/2026, pedido da dona: "faz o
// pdf entrar sozinho no histórico"). O PDF gerado na tela (src/proposta/gerar-pdf.ts)
// entra como anexo de um registro "proposta enviada", com o canal e o valor,
// como se a pessoa tivesse anexado o arquivo à mão na aba Histórico. Sem
// negócio, o mesmo caminho do orçamento salvo na Precificação
// (registrarOrcamentoNoHistorico em precificacao-store.ts): documento e
// interação do cliente.

export type CanalDaProposta = 'whatsapp' | 'email' | 'presencial' | 'outro';

export const CANAIS_DA_PROPOSTA: { value: CanalDaProposta; label: string }[] = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'email', label: 'E-mail' },
  { value: 'presencial', label: 'Em mãos' },
  { value: 'outro', label: 'Outro' },
];

/** O limite de cada arquivo do histórico, o mesmo do gatilho lead_evento_da_tela. */
const LIMITE_DO_ANEXO = 10 * 1024 * 1024;

/**
 * Registra a proposta enviada, com o PDF anexado: no negócio (lead_evento tipo
 * "proposta", com o canal e o valor) ou, sem negócio, no cliente (documento e
 * interação "proposta"). Devolve onde entrou.
 */
export async function registrarPropostaEnviada(args: {
  empresaId: string;
  leadId: string | null;
  clienteId: string | null;
  orcamentoId: string;
  canal: CanalDaProposta;
  /** O total da proposta (orçamento mais adicionais). */
  valor: number;
  resumo: string;
  pdf: Blob;
  nomeArquivo: string;
}): Promise<'negocio' | 'cliente'> {
  if (!args.leadId && !args.clienteId) throw new Error('Escolha o cliente ou o negócio deste orçamento.');

  // Import tardio, como no orçamento: o crm-store puxa o cliente do Supabase e
  // a tela da proposta não precisa dele até a hora de registrar.
  const crm = await import('./crm-store');
  const arquivo = new File([args.pdf], args.nomeArquivo, { type: 'application/pdf' });

  if (args.leadId) {
    // O banco recusa o anexo acima de 10 MB, mas só depois de o arquivo subir:
    // avisar antes poupa a subida e o arquivo órfão.
    if (arquivo.size > LIMITE_DO_ANEXO) {
      throw new Error('O PDF passou de 10 MB e não cabe no histórico. Tire algumas fotos da proposta e tente de novo.');
    }
    const anexo = await crm.enviarAnexoDoHistorico(args.empresaId, args.leadId, arquivo);
    try {
      await crm.registrarNoHistorico({
        empresa_id: args.empresaId,
        lead_id: args.leadId,
        tipo: 'proposta',
        subtipo: args.canal,
        texto: args.resumo,
        // Só o valor e os anexos: na proposta o gatilho lead_evento_da_tela
        // (20261014230000) descarta qualquer outra chave, então o orcamento_id
        // não iria para o banco de qualquer jeito. O valor é um número a
        // partir de zero, ou nulo.
        dados: { valor: valorDaProposta(args.valor), anexos: [anexo] },
      });
    } catch (e) {
      // O arquivo subiu mas o registro não entrou: sem isso ele fica perdido
      // no storage (depois de entrar num evento, a política não deixa apagar).
      await crm.apagarAnexoOrfao(anexo.caminho);
      throw e;
    }
    return 'negocio';
  }

  const clienteId = args.clienteId as string;
  const enviado = await crm.enviarArquivoDocumento(args.empresaId, { clienteId }, arquivo);
  await crm.salvarDocumento({
    empresa_id: args.empresaId,
    cliente_id: clienteId,
    tipo: 'proposta',
    observacoes: args.resumo,
    ...enviado,
  });
  await crm.criarInteracao({
    empresa_id: args.empresaId,
    cliente_id: clienteId,
    tipo: 'proposta',
    descricao: args.resumo,
  });
  return 'cliente';
}

/** O valor que o banco aceita: número a partir de zero, em centavos inteiros; o resto vira nulo. */
function valorDaProposta(valor: number): number | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) return null;
  return Math.round(valor * 100) / 100;
}
