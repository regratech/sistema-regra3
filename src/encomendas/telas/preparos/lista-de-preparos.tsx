import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { invalidarEstoque, usePreparos, useReceitas } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { preparoAtivo, type PreparoComCusto } from '@/encomendas/dominio/estoque';
import { emFrase } from '@/encomendas/dominio/titulo';
import { quantidadeComUnidade, semAcento } from '../estoque/estoque-regras';
import { Alerta } from '../pedidos/alerta';
import { AvisoDeSucesso } from '../producao/janela';
import { JanelaDeExcluirPreparo } from './excluir-preparo';
import { JanelaDoPreparo } from './formulario-preparo';
import { JanelaDoPreparoInteiro } from './janela-do-preparo';
import type { JanelaAberta } from './preparos-regras';

/**
 * `/encomendas/preparos`: os Preparos Prontos como preparações intermediárias (pedido da dona de 16/10/2026). Cada preparo
 * tem a receita dele (ingredientes e rendimento), o saldo, o custo real e quem o usa.
 *
 * Desde 03/11/2026 (pedido da dona) o preparo pronto é só para armazenar: não há mais "Produzir" nem o aviso e o filtro
 * "Precisa produzir" (04/11/2026); o que foi feito entra pela Entrada da janela do preparo. A cozinha consome o preparo do
 * saldo (a baixa de sempre). Entrada, Perda, Ajuste e o Histórico ficam na janela do preparo (tocar no cartão). Excluir só
 * vale para o preparo nunca usado; o usado pode ser desativado (e reativado depois). Quem só lê (papel `leitura`) vê a
 * lista e a janela do preparo, sem nada que grava.
 */
export function ListaDePreparos() {
  const lista = usePreparos();
  const receitas = useReceitas();
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const [busca, setBusca] = useState('');
  // proposta 13c: `?preparo=<id>` (o "Ver preparo pronto" da receita) abre o preparo inteiro
  const [parametros] = useSearchParams();
  const [aberta, setAberta] = useState<JanelaAberta>(() => {
    const id = parametros.get('preparo');
    return id ? { janela: 'ver', id } : null;
  });
  const [aviso, setAviso] = useState('');

  // o repositório devolve o preparo com o custo em uso (`PreparoComCusto`)
  const preparos = (lista.data ?? []) as PreparoComCusto[];
  const termo = semAcento(busca.trim());
  const visiveis = preparos
    .filter((p) => !termo || semAcento(p.nome).includes(termo))
    .sort((a, b) => Number(preparoAtivo(b)) - Number(preparoAtivo(a)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const doItem = aberta && 'id' in aberta ? preparos.find((p) => p.id === aberta.id) : undefined;
  /** "Receita: Torta de Maçã · Preparo Pronto: Recheio" (o preparo da receita que ele guarda), ou o independente. */
  function paraQueServe(p: PreparoComCusto): string {
    const receita = p.receitaId ? receitas.data?.find((r) => r.id === p.receitaId) : undefined;
    if (!p.receitaId) return 'Sem receita · Preparo pronto independente';
    if (!receita) return `Preparo pronto: ${emFrase(p.nome)}`;
    const doBloco = receita.blocos.length > 1 ? receita.blocos[p.blocoDaReceita ?? 0]?.nome : undefined;
    return `Receita: ${emFrase(receita.titulo)} · Preparo pronto: ${emFrase(doBloco ?? p.nome)}`;
  }

  function abrir(janela: JanelaAberta) {
    setAviso('');
    setAberta(janela);
  }
  function concluir(mensagem: string) {
    setAberta(null);
    setAviso(mensagem);
  }

  return (
    <>
      {podeGravar && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button onClick={() => abrir({ janela: 'novo' })}>
            <Plus aria-hidden />
            Novo preparo
          </Button>
        </div>
      )}
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {lista.isError && <Alerta>Não foi possível carregar os preparos prontos.</Alerta>}
      {lista.isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />}
      {lista.data &&
        (!preparos.length ? (
          <p className="rounded-lg border border-border bg-card p-5 text-muted-foreground">Nenhum preparo pronto cadastrado.</p>
        ) : (
          <>
            <div className="relative mb-5">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" aria-label="Buscar preparo" placeholder="Buscar preparo" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            {!visiveis.length ? (
              <p className="py-10 text-center text-muted-foreground">Nenhum preparo encontrado.</p>
            ) : (
              <ul aria-label="Preparos prontos" className="grid gap-3">
                {visiveis.map((p) => (
                  <CartaoDoPreparo key={p.id} preparo={p} podeGravar={podeGravar} aoAbrir={abrir} aoReativar={() => concluir('Preparo reativado.')} />
                ))}
              </ul>
            )}
          </>
        ))}

      {podeGravar && (aberta?.janela === 'novo' || (aberta?.janela === 'editar' && doItem)) && (
        <JanelaDoPreparo
          inicial={aberta.janela === 'editar' ? doItem : undefined}
          preparos={preparos}
          receitas={receitas.data ?? []}
          aoFechar={() => setAberta(null)}
          aoSalvar={() => concluir('Preparo salvo.')}
        />
      )}
      {aberta?.janela === 'ver' && doItem && (
        <JanelaDoPreparoInteiro
          preparo={doItem}
          paraQueServe={paraQueServe(doItem)}
          comReceita={!!doItem.receitaId && !!receitas.data?.some((r) => r.id === doItem.receitaId)}
          aoFechar={() => setAberta(null)}
        />
      )}
      {podeGravar && aberta?.janela === 'excluir' && doItem && <JanelaDeExcluirPreparo preparo={doItem} aoFechar={() => setAberta(null)} aoConcluir={concluir} />}
    </>
  );
}

/**
 * A capa do preparo (pedido da dona de 16/10/2026): só o nome, o saldo e o custo, com Editar e Excluir (só para o ADM).
 * Tocar no cartão abre a janela com tudo (os dados, onde é usado, a Perda, o Ajuste e o Histórico).
 */
function CartaoDoPreparo({ preparo: p, podeGravar, aoAbrir, aoReativar }: { preparo: PreparoComCusto; podeGravar: boolean; aoAbrir(a: JanelaAberta): void; aoReativar(): void }) {
  const ativo = preparoAtivo(p);
  return (
    <li aria-label={p.nome} className="rounded-lg border border-border bg-card p-4 shadow-sm sm:p-5">
      <button
        type="button"
        aria-label={`Ver tudo: ${p.nome}`}
        aria-haspopup="dialog"
        onClick={() => aoAbrir({ janela: 'ver', id: p.id })}
        className="-m-1.5 block w-[calc(100%+0.75rem)] rounded-md p-1.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <span className="min-w-0 break-words font-semibold">{emFrase(p.nome)}</span>
          {!ativo && <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Inativo</span>}
        </span>
        <span className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] tabular-nums text-muted-foreground">
          <span>
            Saldo: <span className="font-semibold text-foreground">{quantidadeComUnidade(p.saldo, p.unidade)}</span>
          </span>
          <span>
            Custo: {formatarReais(p.custoAtual)} / {p.unidade}
          </span>
        </span>
      </button>
      {podeGravar && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" aria-label={`Editar: ${p.nome}`} onClick={() => aoAbrir({ janela: 'editar', id: p.id })}>
            <Pencil aria-hidden />
            Editar
          </Button>
          <Button variant="ghost" size="sm" aria-label={`Excluir: ${p.nome}`} onClick={() => aoAbrir({ janela: 'excluir', id: p.id })}>
            <Trash2 aria-hidden />
            Excluir
          </Button>
          {!ativo && <BotaoReativar preparo={p} aoReativar={aoReativar} />}
        </div>
      )}
    </li>
  );
}

/** Reativar um preparo desativado: ele volta para as receitas novas e para a cozinha. */
function BotaoReativar({ preparo, aoReativar }: { preparo: PreparoComCusto; aoReativar(): void }) {
  const consultas = useQueryClient();
  const reativar = useMutation({
    mutationFn: () => chamarRepositorio('preparos', 'definirAtivo', preparo.id, true),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      aoReativar();
    },
  });
  return (
    <Button variant="ghost" size="sm" aria-label={`Reativar: ${preparo.nome}`} disabled={reativar.isPending} onClick={() => reativar.mutate()}>
      <RotateCcw aria-hidden />
      Reativar
    </Button>
  );
}
