import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { invalidarTarefas, useEquipeDaCozinha, useTarefas } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { tarefasDoMembro, validarMembro, type DadosDoMembro, type MembroDaCozinha } from '@/encomendas/dominio/tarefas';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { CARTAO, SOBRETITULO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { AvisoDeSucesso, Janela, ListaDeErros, RodapeDaJanela } from '../producao/janela';
import { mensagemDaRegra, quantidadeDaEtapa, rotuloDoPedido } from '../producao/regras-da-producao';
import { SeloDaTarefa, Vazio } from '../producao/tarefas-comum';
import { Campo } from './cozinha-comum';

type JanelaDaEquipe = { janela: 'nova' } | { janela: 'editar'; id: string } | null;

/** A equipe da cozinha: nome, função e as tarefas em curso de cada pessoa (com o pedido de cada uma). Só o ADM mexe. */
export function EquipeDaCozinha() {
  const podeMexer = usePapelNasEncomendas() === 'adm';
  const equipe = useEquipeDaCozinha();
  const tarefas = useTarefas();
  const [aberta, setAberta] = useState<JanelaDaEquipe>(null);
  const [aviso, setAviso] = useState('');

  if (equipe.isLoading || tarefas.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />;
  if (equipe.isError || tarefas.isError) return <Alerta>Não foi possível carregar a equipe.</Alerta>;
  const pessoas = [...(equipe.data ?? [])].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const emEdicao = aberta?.janela === 'editar' ? pessoas.find((m) => m.id === aberta.id) : undefined;

  return (
    <>
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {podeMexer && (
        <div className="mb-4 flex justify-end">
          <Button
            onClick={() => {
              setAviso('');
              setAberta({ janela: 'nova' });
            }}
          >
            <Plus aria-hidden />
            Nova pessoa
          </Button>
        </div>
      )}
      {!pessoas.length ? (
        <Vazio>Nenhuma pessoa na equipe.</Vazio>
      ) : (
        <ul aria-label="Equipe da cozinha" className="grid gap-3 md:grid-cols-2">
          {pessoas.map((m) => {
            const dela = tarefasDoMembro(tarefas.data ?? [], m.id);
            return (
              <li key={m.id} aria-label={m.nome} className={cn(CARTAO, 'flex min-w-0 flex-col gap-2 p-4')}>
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{m.nome}</p>
                    <p className="break-words text-sm text-muted-foreground">{m.funcao}</p>
                  </div>
                  {!m.ativo && <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Fora da equipe</span>}
                </div>
                <div>
                  <p className={cn(SOBRETITULO, 'mb-1')}>Tarefas atribuídas</p>
                  {!dela.length ? (
                    <p className="text-[13px] text-muted-foreground">Nenhuma tarefa em curso.</p>
                  ) : (
                    <ul aria-label={`Tarefas de ${m.nome}`} className="grid gap-1 text-sm">
                      {dela.map((t) => (
                        <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-border/60 pt-1 first:border-t-0">
                          <span className="min-w-0 break-words tabular-nums">
                            {emFrase(t.etapa)} · {rotuloDoPedido(t.pedido.numero)} · {quantidadeDaEtapa(t.quantidade, t.unidade)}
                          </span>
                          <SeloDaTarefa estado={t.estado} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {podeMexer && (
                  <div className="mt-auto">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Editar: ${m.nome}`}
                      onClick={() => {
                        setAviso('');
                        setAberta({ janela: 'editar', id: m.id });
                      }}
                    >
                      Editar
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {podeMexer && (aberta?.janela === 'nova' || emEdicao) && (
        <JanelaDaPessoa
          inicial={emEdicao}
          aoFechar={() => setAberta(null)}
          aoSalvar={() => {
            setAberta(null);
            setAviso('Pessoa salva.');
          }}
        />
      )}
    </>
  );
}

function JanelaDaPessoa({ inicial, aoFechar, aoSalvar }: { inicial?: MembroDaCozinha; aoFechar(): void; aoSalvar(): void }) {
  const consultas = useQueryClient();
  const idDaCaixa = useId();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [funcao, setFuncao] = useState(inicial?.funcao ?? '');
  const [ativo, setAtivo] = useState(inicial?.ativo ?? true);
  const [erros, setErros] = useState<string[]>([]);
  const salvar = useMutation({
    mutationFn: (dados: DadosDoMembro) => chamarRepositorio('equipeDaCozinha', 'salvar', dados),
    onSuccess: async () => {
      await invalidarTarefas(consultas);
      aoSalvar();
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const dados: DadosDoMembro = { ...(inicial ? { id: inicial.id } : {}), nome, funcao, ativo };
    const recusas = validarMembro(dados).map((m) => emFrase(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDaRegra(salvar.error, 'Não foi possível salvar a pessoa.')] : [];
  return (
    <Janela titulo={inicial ? 'Editar pessoa' : 'Nova pessoa'} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <Campo rotulo="Nome" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo rotulo="Função" autoComplete="off" value={funcao} onChange={(e) => setFuncao(e.target.value)} />
        {inicial && (
          <div className="flex items-center gap-2">
            <Checkbox id={idDaCaixa} checked={ativo} onCheckedChange={(v) => setAtivo(v === true)} />
            <Label htmlFor={idDaCaixa} className="font-normal">
              Na equipe (pode receber tarefas)
            </Label>
          </div>
        )}
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </Janela>
  );
}
