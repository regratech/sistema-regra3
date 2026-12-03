// TEXTO NOVO (parte 3, Task 4): a ponte, em memória do módulo, entre o aviso de saída do cardápio aberto (AvisoDeSaida) e
// quem tira a pessoa da tela sem passar por um link: a troca de buffet do admin e o Sair da conta. No gerador o `useBlocker`
// segurava toda saída; no Regra+ (BrowserRouter) quem sai por fora do roteador pergunta aqui antes.

export type GuardaDeSaida = {
  /** Há o que perder agora (conferido na hora de sair). */
  ativo: () => boolean;
  /** Abre o aviso; resolve `true` só depois de "Sair mesmo assim" (ou se deu para salvar sozinho), `false` se fica. */
  perguntar: () => Promise<boolean>;
};

let guarda: GuardaDeSaida | null = null;

/** A tela com o aviso registra a sua guarda; o retorno desfaz o registro (só o dela, se outra já tiver entrado). */
export function registrarGuarda(g: GuardaDeSaida): () => void {
  guarda = g;
  return () => {
    if (guarda === g) guarda = null;
  };
}

/** Sem guarda, ou com a guarda inativa, deixa sair na hora; senão pergunta como o link interno pergunta. */
export function pedirParaSair(): Promise<boolean> {
  const g = guarda;
  if (!g || !g.ativo()) return Promise.resolve(true);
  return g.perguntar();
}
