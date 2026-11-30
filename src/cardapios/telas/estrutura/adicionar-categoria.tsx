import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useEditor } from '../cardapio/editor';
import { ligarAoMotivo, Motivo, OpcoesDeCategoria } from '../tipo/editor-de-formato';

/**
 * O único botão de acrescentar da Estrutura (pedido de 29/09/2026): escolhe a categoria e, se quiser, quantos itens
 * ela tem. A categoria entra no fim do cardápio, na última página (`paginaId`; null = o cardápio ainda não tem
 * páginas); depois, na própria categoria, dá para dizer que ela começa a página seguinte.
 */
export function AdicionarCategoria({ paginaId }: { paginaId: string | null }) {
  const { indice, executar } = useEditor();
  const [aberto, setAberto] = useState(false);
  const [blocoId, setBlocoId] = useState('');
  const [quantos, setQuantos] = useState('');
  const [conferir, setConferir] = useState(false);
  const faltaCategoria = blocoId === '' ? 'Escolha a categoria' : null;
  const quantidadeErrada = quantos.trim() === '' || /^[1-9]\d*$/.test(quantos.trim()) ? null : 'Use um número inteiro a partir de 1';
  const mostrar = (texto: string | null) => (conferir ? texto : null);

  const fechar = () => {
    setAberto(false);
    setBlocoId('');
    setQuantos('');
    setConferir(false);
  };
  const adicionar = () => {
    if (faltaCategoria || quantidadeErrada) {
      setConferir(true);
      return;
    }
    const quantidade = quantos.trim() === '' ? null : Number(quantos.trim());
    if (executar({ tipo: 'adicionarCategoria', momentoId: paginaId, blocoId, quantidade }) === null) fechar();
  };

  if (!aberto) {
    return (
      <Button variant="outline" onClick={() => setAberto(true)}>
        <Plus /> Adicionar categoria
      </Button>
    );
  }

  const rotulo = 'text-[13px] font-medium text-muted-foreground';
  return (
    <div role="group" aria-label="Adicionar categoria" className="cartao max-w-[640px] p-4">
      <p className="mb-3 text-sm font-semibold">Adicionar categoria</p>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[14rem] flex-1">
          <label htmlFor="nova-categoria" className={rotulo}>
            Categoria
          </label>
          <select
            id="nova-categoria"
            className="campo-caixa mt-1.5"
            value={blocoId}
            onChange={(evento) => setBlocoId(evento.target.value)}
            {...ligarAoMotivo('nova-categoria-motivo', mostrar(faltaCategoria))}
          >
            <option value="">Escolha a categoria</option>
            <OpcoesDeCategoria indice={indice} />
          </select>
          <Motivo id="nova-categoria-motivo" texto={mostrar(faltaCategoria)} />
        </div>
        <div className="w-32">
          <label htmlFor="nova-categoria-quantos" className={rotulo}>
            Quantos itens
          </label>
          <Input
            id="nova-categoria-quantos"
            className="mt-1.5"
            inputMode="numeric"
            placeholder="Sem número"
            value={quantos}
            onChange={(evento) => setQuantos(evento.target.value)}
            {...ligarAoMotivo('nova-categoria-quantos-motivo', mostrar(quantidadeErrada))}
          />
          <Motivo id="nova-categoria-quantos-motivo" texto={mostrar(quantidadeErrada)} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={adicionar}>
          Adicionar
        </Button>
        <Button variant="ghost" size="sm" onClick={fechar}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
