import { useSearchParams } from 'react-router-dom';
import { Visoes } from '../producao/tarefas-comum';
import { EquipeDaCozinha } from './equipe-da-cozinha';
import { QuadroDeComandas } from './quadro-de-comandas';

const ABAS = [
  { id: 'comandas', nome: 'Comandas' },
  { id: 'equipe', nome: 'Equipe' },
] as const;

/**
 * `/encomendas/cozinha` (Produção › Cozinha): as comandas da cozinha, com a Equipe da cozinha (nome e função) ao lado.
 * A aba fica no endereço (`?aba=equipe`) e a comanda aberta também (`?pedido=`; com ela aberta as abas somem). O
 * histórico de cada tarefa continua guardado nos dados (não aparece na comanda, pedido de 14/10/2026). Nenhuma tela
 * daqui mostra cliente além do primeiro nome, preço ou custo. O título da tela vem do cabeçalho do Regra+.
 */
export function Cozinha() {
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get('aba') === 'equipe' ? 'equipe' : 'comandas';
  return (
    <>
      {!busca.has('pedido') && (
        <div className="mb-4">
          <Visoes rotulo="Área da cozinha" opcoes={ABAS} valor={aba} aoMudar={(a) => setBusca(a === 'equipe' ? { aba: 'equipe' } : {}, { replace: true })} />
        </div>
      )}
      {aba === 'equipe' ? <EquipeDaCozinha /> : <QuadroDeComandas />}
    </>
  );
}
