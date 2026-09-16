// "Buscar vendas novas" — o mesmo botão em dois lugares.
//
// Componente próprio, e não copiado nas duas telas, porque o que ele faz é
// sutil: reinicia a janela de importação, encadeia as chamadas até terminar e
// invalida meia dúzia de caches. Duas cópias disso viram duas verdades no dia
// em que uma for corrigida.
//
// Por que ele existe: o webhook só entrega o que acontece DEPOIS de cadastrado,
// e a importação de histórico é um retrato de um instante. Venda feita entre as
// duas coisas não é entregue por ninguém — foi o caso de 08/09/2026, uma venda
// às 14:23 entre a importação das 13:18 e o webhook das 17:36. Este botão é a
// rede para essa janela, e para as futuras (webhook fora do ar, evento perdido).
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { importarVendas } from '@/lib/guru-admin';

/**
 * `compacto`: no celular vira só o ícone, para caber na linha da busca. Pedido
 * do dono em 15/09/2026 na lista Clientes; do `sm` para cima o rótulo volta.
 */
export default function BotaoBuscarVendas({ dias = 30, compacto = false }: { dias?: number; compacto?: boolean }) {
  const qc = useQueryClient();
  const [buscando, setBuscando] = useState(false);

  const buscar = async () => {
    setBuscando(true);
    try {
      const r = await importarVendas(dias);
      if (!r.ok) throw new Error(r.erro || 'O Guru não respondeu');

      // Tudo o que mostra venda ou cliente na tela precisa reler.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['guru-vendas'] }),
        qc.invalidateQueries({ queryKey: ['guru-compradores'] }),
        qc.invalidateQueries({ queryKey: ['guru-clientes-ofertas'] }),
        qc.invalidateQueries({ queryKey: ['guru-numeros'] }),
        qc.invalidateQueries({ queryKey: ['guru-resumo-produtos'] }),
        qc.invalidateQueries({ queryKey: ['guru-opcoes-vendas'] }),
      ]);

      const novas = r.importadas_nesta_chamada ?? 0;
      toast.success(
        novas
          ? `${novas} venda(s) trazida(s). Total na base: ${(r.total_vendas ?? 0).toLocaleString('pt-BR')}.`
          : `Nada novo nos últimos ${dias} dias. A base já estava em dia.`,
      );
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao buscar as vendas');
    } finally {
      setBuscando(false);
    }
  };

  return (
    <Button
      variant="outline" size="sm"
      onClick={buscar}
      disabled={buscando}
      aria-label={buscando ? 'Atualizando' : 'Atualizar'}
      className={compacto ? 'h-10 w-10 shrink-0 gap-2 px-0 sm:w-auto sm:px-3' : 'h-10 shrink-0 gap-2'}
      title={`Procura no Guru as vendas dos últimos ${dias} dias que ainda não estão aqui, com a data de inscrição de quem for novo. Não cria conta nem manda e-mail.`}
    >
      <RefreshCw className={`h-4 w-4 shrink-0 ${buscando ? 'animate-spin' : ''}`} />
      {/* "Atualizar" e não "Buscar vendas novas": o botão fica ao lado de uma
          lista, e o que ele faz do ponto de vista de quem olha é atualizar o
          que está ali. O detalhe do que ele vai buscar está no `title`. */}
      <span className={compacto ? 'hidden sm:inline' : undefined}>{buscando ? 'Atualizando…' : 'Atualizar'}</span>
    </Button>
  );
}
