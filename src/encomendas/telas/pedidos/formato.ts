/** Data curta no formato dd/mm/aaaa. */
export function dataCurta(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR').format(new Date(iso));
}
