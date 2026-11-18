import { CampoDeFiltro } from '../pedidos/campo-de-filtro';
import { emFrase } from '@/encomendas/dominio/titulo';

/**
 * Uma situação do pedido trocada à mão: o nome em cima, a lista de escolha (sempre com uma situação marcada) e, ao lado,
 * o "Salvo" que aparece uns segundos depois de gravar.
 */
export function SeletorDeSituacao(props: {
  rotulo: string;
  opcoes: readonly string[];
  valor: string;
  salvo: boolean;
  desativado?: boolean;
  aoMudar(v: string): void;
  /** O nome de cada opção na tela (sem ele, com a primeira letra maiúscula). */
  nome?(opcao: string): string;
}) {
  const { rotulo, opcoes, valor, salvo, desativado, aoMudar, nome = emFrase } = props;
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
      <CampoDeFiltro
        rotulo={rotulo}
        rotuloTodos={nome(valor)}
        manterEscolha
        semOpcaoTodos
        disabled={desativado}
        className="w-56 max-w-full"
        valores={[valor]}
        onChange={(v) => v[0] && aoMudar(v[0])}
        opcoes={opcoes.map((o) => ({ value: o, label: nome(o) }))}
      />
      <span role="status" className="w-12 shrink-0 pb-2.5 text-[13px] font-semibold text-success">
        {salvo ? 'Salvo' : ''}
      </span>
    </div>
  );
}
