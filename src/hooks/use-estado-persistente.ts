// Estado de TELA que sobrevive a sair e voltar.
//
// O React perde tudo quando o componente desmonta, e desmontar é o que
// acontece a cada troca de aba do menu: ir ao Painel e voltar aos Custos Fixos
// zerava a categoria aberta, o mês em foco e a aba interna escolhida. Numa
// tela em que o gestor pula entre as visões o tempo todo, isso é atrito puro —
// ele refazia três cliques só para chegar de volta onde estava.
//
// `sessionStorage` e não `localStorage` de propósito: isto é o RASTRO DE UMA
// SESSÃO ("eu estava olhando dezembro"), não uma preferência. Fechar a aba do
// navegador é o gesto que diz "terminei" — no dia seguinte a tela abre no mês
// corrente, que é o certo.
//
// NÃO guarde aqui: nada que proteja o usuário de si mesmo (a trava do mês
// encerrado, por exemplo) nem texto de busca. O primeiro perderia o sentido se
// voltasse destravado sem ninguém pedir; o segundo é uma pergunta do momento.
import { useEffect, useState } from 'react';

export function useEstadoPersistente<T>(chave: string, inicial: T) {
  const [valor, setValor] = useState<T>(() => {
    try {
      const bruto = sessionStorage.getItem(chave);
      return bruto == null ? inicial : (JSON.parse(bruto) as T);
    } catch {
      // Modo privado, storage cheio, JSON corrompido: a tela abre no padrão.
      return inicial;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(chave, JSON.stringify(valor));
    } catch {
      // Não poder guardar não pode quebrar a tela.
    }
  }, [chave, valor]);

  return [valor, setValor] as const;
}
