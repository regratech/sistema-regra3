// As abas do diálogo do negócio e em qual delas mora cada campo exigido.
//
// Fica fora do LeadForm porque o quadro do funil também precisa: quando o
// arrasto é barrado, o aviso abre a ficha já na aba do primeiro campo que
// falta. (E arquivo de componente que exporta função avisa no lint.)
// A equipe do evento mora na aba Interno desde 29/09/2026 (pedido do dono).
// O Histórico (o dossiê do negócio) entrou depois da Agenda no mesmo dia.
// A aba Evento saiu em 29/09/2026: o contato do cliente mora na aba Negócio.
export type AbaLead = 'negocio' | 'briefing' | 'estrutura' | 'interno' | 'agenda' | 'historico';

/**
 * Os nomes são os mesmos que `coletaFaltando` devolve, em src/lib/crm.ts.
 * Desde 28/09/2026 todo campo obrigatório mora na aba Negócio (pedido do
 * dono): quem sai de "Novo lead" preenche tudo sem trocar de aba.
 */
const ABA_DO_CAMPO: Record<string, AbaLead> = {
  'tipo de evento': 'negocio',
  'data desejada': 'negocio',
  'convidados': 'negocio',
  'local': 'negocio',
  'cidade': 'negocio',
  'horário de início': 'negocio',
  'horário de término': 'negocio',
  'tipo de serviço': 'negocio',
};

export const abaDoCampo = (campo: string): AbaLead => ABA_DO_CAMPO[campo] ?? 'negocio';
