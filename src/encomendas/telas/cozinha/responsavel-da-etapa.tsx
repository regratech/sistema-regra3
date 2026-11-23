import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserRound } from 'lucide-react';
import { useId } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { invalidarTarefas, useEquipeDaCozinha } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import type { EtapaDaComanda, ItemDaComanda } from '@/encomendas/dominio/comandas';
import type { TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import { Alerta } from '../pedidos/alerta';
import { mensagemDaRegra } from '../producao/regras-da-producao';

const SEM_RESPONSAVEL = '';

/**
 * O responsável da etapa (15/10/2026): escolhido entre as pessoas ativas da Equipe da Cozinha. Fica guardado no banco
 * com a etapa, aparece em qualquer aparelho e passa para a tarefa quando ela começa. Trocar ou tirar o responsável não
 * começa, não conclui e não muda nenhuma outra etapa. Na etapa pronta, ou para quem só lê (papel `leitura`), só mostra o
 * nome.
 */
export function ResponsavelDaEtapa({ pedidoId, etapa: e, item, podeMexer }: { pedidoId: string; etapa: EtapaDaComanda<TarefaNoQuadro>; item: ItemDaComanda<TarefaNoQuadro>; podeMexer: boolean }) {
  const consultas = useQueryClient();
  const equipe = useEquipeDaCozinha();
  const id = useId();
  const atribuir = useMutation({
    mutationFn: (membroId: string | null) => chamarRepositorio('tarefas', 'atribuirEtapa', { pedidoId, produtoId: item.produtoId, bloco: e.bloco, membroId }),
    onSettled: () => invalidarTarefas(consultas),
  });
  if (e.situacao === 'Pronta' || !podeMexer)
    return e.responsavel ? (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <UserRound className="h-4 w-4 shrink-0" aria-hidden />
        Responsável: <span className="font-semibold text-foreground">{e.responsavel.nome}</span>
      </p>
    ) : null;
  const ativos = (equipe.data ?? []).filter((m) => m.ativo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  // quem já responde e saiu da equipe continua aparecendo (com o nome), até alguém trocar
  const opcoes = e.responsavel && !ativos.some((m) => m.id === e.responsavel!.id) ? [...ativos, { ...e.responsavel, ativo: false }] : ativos;
  const nomeDoCampo = `Responsável: ${e.nome}`;
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <span id={id} className="flex items-center gap-1.5 font-medium text-muted-foreground">
          <UserRound className="h-4 w-4 shrink-0" aria-hidden />
          Responsável
        </span>
        {equipe.isLoading ? (
          <span className="text-muted-foreground">Carregando…</span>
        ) : !opcoes.length ? (
          <span className="text-[13px] text-muted-foreground">Nenhuma pessoa na equipe da cozinha.</span>
        ) : (
          <div role="group" aria-label={nomeDoCampo} className="w-full sm:w-56">
            <FiltroDropdown
              manterEscolha
              semOpcaoTodos
              className="w-full"
              rotuloTodos="Sem responsável"
              disabled={atribuir.isPending}
              valores={[e.responsavel?.id ?? SEM_RESPONSAVEL]}
              onChange={(v) => atribuir.mutate(!v[0] || v[0] === SEM_RESPONSAVEL ? null : v[0])}
              opcoes={[
                { value: SEM_RESPONSAVEL, label: 'Sem responsável' },
                ...opcoes.map((m) => ({ value: m.id, label: m.funcao ? `${m.nome} · ${m.funcao}` : m.nome })),
              ]}
            />
          </div>
        )}
      </div>
      {atribuir.isError && <Alerta className="mb-0">{mensagemDaRegra(atribuir.error, 'Não foi possível salvar o responsável.', [e.nome])}</Alerta>}
    </div>
  );
}
