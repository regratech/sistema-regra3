// As abas do diálogo do negócio e em qual delas mora cada campo exigido.
//
// Fica fora do LeadForm porque o quadro do funil também precisa: quando o
// arrasto é barrado, o aviso abre a ficha já na aba do primeiro campo que
// falta. (E arquivo de componente que exporta função avisa no lint.)
export type AbaLead = 'negocio' | 'evento' | 'briefing' | 'estrutura' | 'interno';

/** Os nomes são os mesmos que `coletaFaltando` devolve, em src/lib/crm.ts. */
const ABA_DO_CAMPO: Record<string, AbaLead> = {
  'tipo de evento': 'negocio',
  'data desejada': 'negocio',
  'convidados': 'negocio',
  'local': 'negocio',
  'cidade': 'evento',
  'horário de início': 'evento',
  'tema ou referência': 'briefing',
  'tipo de serviço': 'briefing',
};

export const abaDoCampo = (campo: string): AbaLead => ABA_DO_CAMPO[campo] ?? 'evento';
