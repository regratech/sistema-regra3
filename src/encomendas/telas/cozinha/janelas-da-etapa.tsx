import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { invalidarTarefas } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import type { EtapaDaComanda, ItemDaComanda } from '@/encomendas/dominio/comandas';
import { MENSAGEM_COMANDA_INCOMPLETA, type ComandaDaCozinha, type DadosDaEtapa, type TarefaNoQuadro } from '@/encomendas/dominio/cozinha';
import { lerNumero } from '@/encomendas/dominio/dinheiro';
import { converter, mesmaGrandeza } from '@/encomendas/dominio/insumos';
import { linhasBaixadas, MENSAGEM_FALTA_NO_ESTOQUE, temFalta, textoDaFalta, type Devolucao, type TarefaDeProducao } from '@/encomendas/dominio/tarefas';
import { emFrase } from '@/encomendas/dominio/titulo';
import { Alerta } from '../pedidos/alerta';
import { ENDERECO_DOS_INSUMOS } from '../compras/lista-de-compras';
import { Janela, ListaDeErros, RodapeDaJanela } from '../producao/janela';
import { textoDoNumero } from '../producao/janela-texto';
import { mensagemDaRegra, quantidadeDaEtapa } from '../producao/regras-da-producao';
import { TabelaDaConferencia } from '../producao/tarefas-comum';
import { AvisoDeAtencao, Campo } from './cozinha-comum';
import { emAndamento, MENSAGEM_PREPARO_DESCONTADO, nomesDaEtapa } from './cozinha-regras';

// As janelas de uma etapa da comanda (as de cozinha/janelas-da-etapa.tsx da origem). Toda gravação vai pelo método do
// servidor de hoje (`tarefas.comecarEtapa` e os outros): o servidor decide, a tela só mostra a mensagem dele.

interface PropsDaJanela {
  comanda: ComandaDaCozinha;
  item: ItemDaComanda<TarefaNoQuadro>;
  /** Uma etapa, ou várias ("Começar tudo" / "Concluir tudo"), na ordem de fazer. */
  etapas: EtapaDaComanda<TarefaNoQuadro>[];
  aoFechar(): void;
  aoTerminar(mensagem: string): void;
}

/** O atalho para registrar a entrada no estoque: a tela dos insumos ainda é a do sistema das Encomendas (outra aba). */
function LinkDaEntrada({ className }: { className?: string }) {
  return (
    <a href={ENDERECO_DOS_INSUMOS} target="_blank" rel="noopener noreferrer" className={className}>
      Registrar entrada primeiro
    </a>
  );
}

/**
 * Começar: mostra o que cada etapa usa do estoque (e os Preparos Prontos que serão descontados). Com tudo em estoque,
 * confirma e baixa uma vez só. Faltando, nada é baixado sem decisão: seguir baixando o que existe ou voltar.
 */
export function JanelaDeComecar({ comanda, item, etapas, aoFechar, aoTerminar }: PropsDaJanela) {
  const consultas = useQueryClient();
  const comecar = useMutation({
    mutationFn: async (comFalta: boolean) => {
      const feitas: TarefaDeProducao[] = [];
      for (const e of etapas) {
        const dados: DadosDaEtapa & { seFaltar?: 'baixar-o-que-existe' } = { pedidoId: comanda.pedidoId, produtoId: item.produtoId, bloco: e.bloco, ...(comFalta ? { seFaltar: 'baixar-o-que-existe' as const } : {}) };
        feitas.push(...(await chamarRepositorio<TarefaDeProducao[]>('tarefas', 'comecarEtapa', dados)));
      }
      return feitas;
    },
    onSuccess: async (feitas) => {
      await invalidarTarefas(consultas);
      const descontou = feitas.some((t) => (t.baixa?.linhas ?? []).some((l) => l.alvo === 'preparo' && l.baixado > 1e-9));
      const base = etapas.length === 1 ? 'Etapa começada.' : 'Etapas começadas.';
      aoTerminar(`${base}${item.semConta ? '' : ' Estoque baixado.'}${descontou ? ` ${MENSAGEM_PREPARO_DESCONTADO}` : ''}`);
    },
    // o estoque pode ter mudado desde que a tela foi lida: relê para mostrar a falta de agora
    onError: () => invalidarTarefas(consultas),
  });
  const falta = etapas.some((e) => e.conferencia && temFalta(e.conferencia));
  const usaPreparo = etapas.some((e) => (e.conferencia?.linhas ?? []).some((l) => l.alvo === 'preparo' && !l.semEstoque));
  return (
    <Janela titulo={etapas.length === 1 ? `Começar: ${emFrase(etapas[0].nome)}` : `Começar tudo: ${emFrase(item.nome)}`} aoFechar={aoFechar} larga>
      <div className="grid gap-4 px-4 py-4 sm:px-6">
        {etapas.map((e) => (
          <section key={e.bloco} aria-label={`O que usa: ${e.nome}`} className="grid gap-1.5">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="break-words font-semibold">{emFrase(e.nome)}</span>
              <span className="text-sm tabular-nums text-muted-foreground">Fazer: {quantidadeDaEtapa(e.quantidade, e.unidade)}</span>
            </p>
            {item.semConta ? (
              <p className="text-[13px] text-muted-foreground">Esta etapa não baixa o estoque.</p>
            ) : (
              e.conferencia && <TabelaDaConferencia conferencia={e.conferencia} titulo={`Estoque para começar: ${e.nome}`} />
            )}
          </section>
        ))}
        {usaPreparo && !falta && <p className="text-[13px] text-muted-foreground">Os preparos prontos da lista serão descontados do estoque.</p>}
        {falta ? (
          <AvisoDeAtencao>
            <p className="font-semibold">Não há saldo suficiente no estoque.</p>
            <p>Nada foi baixado. Escolha como seguir.</p>
          </AvisoDeAtencao>
        ) : (
          !item.semConta && <p className="text-[13px] text-muted-foreground">Ao começar, o estoque é baixado uma vez só.</p>
        )}
        {comecar.isError && <Alerta className="mb-0">{mensagemDaRegra(comecar.error, 'Não foi possível começar.', nomesDaEtapa(item, etapas))}</Alerta>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button variant="ghost" onClick={aoFechar}>
            Voltar
          </Button>
          {falta ? (
            <>
              <Button asChild variant="outline">
                <LinkDaEntrada />
              </Button>
              <Button disabled={comecar.isPending} onClick={() => comecar.mutate(true)}>
                Prosseguir baixando o que existe
              </Button>
            </>
          ) : (
            <Button disabled={comecar.isPending} onClick={() => comecar.mutate(false)}>
              {comecar.isPending ? 'Começando…' : 'Começar'}
            </Button>
          )}
        </div>
      </div>
    </Janela>
  );
}

/** A etapa de antes (não a montagem) com Preparo Pronto: o que foi feito entra nele, para a etapa seguinte usar. */
const entraNoEstoque = (e: EtapaDaComanda<TarefaNoQuadro>) => !e.principal && e.preparoDaEtapa !== undefined && mesmaGrandeza(e.unidade, e.preparoDaEtapa.unidade);

/**
 * Concluir: concluir não baixa o estoque de novo. A etapa de antes que tem um Preparo Pronto cadastrado registra o que
 * foi feito nele (a quantidade vem preenchida e pode ser corrigida); é de lá que a etapa seguinte desconta.
 */
export function JanelaDeConcluir({ comanda, item, etapas, aoFechar, aoTerminar }: PropsDaJanela) {
  const consultas = useQueryClient();
  const [quantidades, setQuantidades] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      etapas.filter(entraNoEstoque).map((e) => [e.bloco, textoDoNumero(Number(converter(emAndamento(e), e.unidade, e.preparoDaEtapa!.unidade).toFixed(3)))]),
    ),
  );
  const [erros, setErros] = useState<string[]>([]);
  const concluir = useMutation({
    mutationFn: async (preparos: Record<number, number>) => {
      for (const e of etapas)
        await chamarRepositorio('tarefas', 'concluirEtapa', {
          pedidoId: comanda.pedidoId,
          produtoId: item.produtoId,
          bloco: e.bloco,
          ...(preparos[e.bloco] !== undefined ? { preparo: { quantidade: preparos[e.bloco], unidade: e.preparoDaEtapa!.unidade } } : {}),
        });
    },
    onSuccess: async () => {
      await invalidarTarefas(consultas);
      aoTerminar(etapas.length === 1 ? 'Etapa concluída.' : 'Etapas concluídas.');
    },
  });

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (concluir.isPending) return;
    const recusas: string[] = [];
    const preparos: Record<number, number> = {};
    for (const e of etapas.filter(entraNoEstoque)) {
      const n = lerNumero(quantidades[e.bloco] ?? '');
      if (n === null || !(n > 0)) recusas.push(`Informe quanto entra em preparos prontos: ${emFrase(e.preparoDaEtapa!.nome)}.`);
      else preparos[e.bloco] = n;
    }
    setErros(recusas);
    if (!recusas.length) concluir.mutate(preparos);
  }

  const mensagens = erros.length ? erros : concluir.isError ? [mensagemDaRegra(concluir.error, 'Não foi possível concluir.', nomesDaEtapa(item, etapas))] : [];
  return (
    <Janela titulo={etapas.length === 1 ? `Concluir: ${emFrase(etapas[0].nome)}` : `Concluir tudo: ${emFrase(item.nome)}`} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <ul className="grid gap-1 text-sm">
          {etapas.map((e) => (
            <li key={e.bloco} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="break-words font-semibold">{emFrase(e.nome)}</span>
              <span className="tabular-nums text-muted-foreground">{quantidadeDaEtapa(emAndamento(e), e.unidade)}</span>
            </li>
          ))}
        </ul>
        <p className="text-[13px] text-muted-foreground">Concluir não baixa o estoque de novo.</p>
        {etapas.filter(entraNoEstoque).map((e) => (
          <Campo
            key={e.bloco}
            rotulo={`Entra em preparos prontos: ${emFrase(e.preparoDaEtapa!.nome)} (${e.preparoDaEtapa!.unidade})`}
            inputMode="decimal"
            autoComplete="off"
            value={quantidades[e.bloco] ?? ''}
            onChange={(ev) => setQuantidades((q) => ({ ...q, [e.bloco]: ev.target.value }))}
          />
        ))}
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={concluir.isPending ? 'Concluindo…' : etapas.length === 1 ? 'Concluir etapa' : 'Concluir tudo'} ocupado={concluir.isPending} />
      </form>
    </Janela>
  );
}

/**
 * Cancelar a tarefa de uma etapa. Antes da baixa, é só confirmar. Depois da baixa, nada volta sozinho: quem cancela diz
 * o nome e, item por item, quanto volta ao estoque (zero se foi usado ou perdido). Tudo fica no histórico. A etapa
 * volta a "A Fazer" e pode começar de novo.
 */
export function JanelaDeCancelar({ tarefa: t, aoFechar, aoCancelar }: { tarefa: TarefaNoQuadro; aoFechar(): void; aoCancelar(): void }) {
  const consultas = useQueryClient();
  const baixadas = linhasBaixadas(t);
  const [voltas, setVoltas] = useState<Record<string, string>>({});
  const [responsavel, setResponsavel] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const cancelar = useMutation({
    mutationFn: (devolucoes: Devolucao[] | undefined) => chamarRepositorio('tarefas', 'cancelar', t.id, { responsavel, motivo, ...(devolucoes ? { devolucoes } : {}) }),
    onSuccess: async () => {
      await invalidarTarefas(consultas);
      aoCancelar();
    },
  });
  const chave = (l: { alvo: string; alvoId: string | null }) => `${l.alvo}|${l.alvoId}`;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (cancelar.isPending) return;
    if (!baixadas.length) return cancelar.mutate(undefined);
    const recusas: string[] = [];
    if (!responsavel.trim()) recusas.push('Informe o nome de quem está cancelando.');
    const devolucoes = baixadas.map((l): Devolucao => {
      const numero = lerNumero(voltas[chave(l)] ?? '');
      if (numero === null || numero < 0) recusas.push(`Informe quanto volta ao estoque: ${emFrase(l.nome)} (pode ser zero).`);
      else if (numero > l.baixado + 1e-9) recusas.push(`${emFrase(l.nome)}: não pode voltar mais do que saiu (${quantidadeDaEtapa(l.baixado, l.unidade)}).`);
      return { alvo: l.alvo, alvoId: l.alvoId!, quantidade: numero ?? 0, unidade: l.unidade };
    });
    setErros(recusas);
    if (!recusas.length) cancelar.mutate(devolucoes);
  }

  const nomes = [t.etapa, t.produtoNome, ...(t.baixa?.linhas ?? []).map((l) => l.nome)];
  const mensagens = erros.length ? erros : cancelar.isError ? [mensagemDaRegra(cancelar.error, 'Não foi possível cancelar.', nomes)] : [];
  return (
    <Janela titulo={`Cancelar: ${emFrase(t.etapa)}`} aoFechar={aoFechar} larga={baixadas.length > 0}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <p className="text-sm tabular-nums">
          <span className="font-semibold">{quantidadeDaEtapa(t.quantidade, t.unidade)}</span>
        </p>
        {baixadas.length > 0 ? (
          <>
            <AvisoDeAtencao>
              <p className="font-semibold">O estoque desta etapa já foi baixado.</p>
              <p>Nenhuma devolução é automática. Informe a quantidade devolvida de cada item (zero, se foi usado ou perdido).</p>
            </AvisoDeAtencao>
            <ul aria-label="Devolução ao estoque" className="grid gap-3">
              {baixadas.map((l) => (
                <li key={chave(l)}>
                  <Campo
                    rotulo={`Volta ao estoque: ${emFrase(l.nome)} (${l.unidade})`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={voltas[chave(l)] ?? ''}
                    onChange={(e) => setVoltas((v) => ({ ...v, [chave(l)]: e.target.value }))}
                  />
                  <p className="mt-1 text-[13px] tabular-nums text-muted-foreground">Baixado: {quantidadeDaEtapa(l.baixado, l.unidade)}</p>
                </li>
              ))}
            </ul>
            <Campo rotulo="Responsável pelo cancelamento" autoComplete="off" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
          </>
        ) : (
          <p className="text-[13px] text-muted-foreground">O estoque desta etapa ainda não foi baixado: nada muda no estoque.</p>
        )}
        <Campo rotulo="Motivo (opcional)" autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        <ListaDeErros erros={mensagens} />
        <div className="sticky bottom-0 z-10 -mx-6 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={aoFechar}>
            Voltar
          </Button>
          <Button type="submit" variant="destructive" disabled={cancelar.isPending}>
            {cancelar.isPending ? 'Cancelando…' : 'Cancelar etapa'}
          </Button>
        </div>
      </form>
    </Janela>
  );
}

/**
 * "Concluir comanda" (15/10/2026; antes "Concluir Tudo da Comanda"): faz, na ordem de fazer, o que falta da comanda,
 * pelas regras de sempre (cada etapa começa só depois das que ela usa; o estoque é baixado uma vez só). Antes de
 * começar, mostra o que falta fazer e, se o estoque de agora não dá para as etapas que começariam já, avisa e deixa
 * escolher (registrar a entrada primeiro, ou seguir baixando o que existe). Nunca diz "Concluída" pela metade: se
 * sobrar etapa por fazer, a janela diz qual.
 */
export function JanelaDeConcluirComanda({ comanda, aoFechar, aoTerminar }: Omit<PropsDaJanela, 'item' | 'etapas'>) {
  const consultas = useQueryClient();
  const concluir = useMutation({
    mutationFn: (comFalta: boolean) =>
      chamarRepositorio<TarefaDeProducao[]>('tarefas', 'concluirComanda', { pedidoId: comanda.pedidoId, ...(comFalta ? { seFaltar: 'baixar-o-que-existe' as const } : {}) }),
    onSuccess: async (feitas) => {
      await invalidarTarefas(consultas);
      const descontou = feitas.some((t) => (t.baixa?.linhas ?? []).some((l) => l.alvo === 'preparo' && l.baixado > 1e-9));
      aoTerminar(`Comanda concluída.${descontou ? ` ${MENSAGEM_PREPARO_DESCONTADO}` : ''}`);
    },
    // parte pode ter sido feita antes da falta: relê para mostrar como ficou
    onError: () => invalidarTarefas(consultas),
  });
  const pendentes = comanda.itens
    .map((i) => ({ item: i, etapas: i.etapas.filter((e) => e.situacao === 'A Fazer' || e.situacao === 'Aguardando' || e.situacao === 'Em Andamento') }))
    .filter((p) => p.etapas.length > 0);
  const nomes = comanda.itens.flatMap((i) => nomesDaEtapa(i, i.etapas));
  // o que o estoque de agora não cobre, nas etapas que começariam já (as seguintes dependem do que estas fizerem)
  const faltasAgora = comanda.itens.flatMap((i) =>
    i.etapas.filter((e) => e.podeComecar && e.conferencia && temFalta(e.conferencia)).flatMap((e) => e.conferencia!.linhas.filter((l) => l.falta > 1e-9 || l.problema)),
  );
  const foraDaCozinha = comanda.itens.filter((i) => i.unidades === 0);
  const erro = concluir.isError && concluir.error instanceof Error ? concluir.error.message : '';
  const falta = erro.startsWith(MENSAGEM_FALTA_NO_ESTOQUE);
  const incompleta = erro.startsWith(MENSAGEM_COMANDA_INCOMPLETA);
  // com falta (avisada antes ou recusada agora), o botão principal é a decisão de seguir baixando o que existe
  const pedirDecisao = falta || (faltasAgora.length > 0 && !concluir.isError);
  return (
    <Janela titulo="Concluir comanda" aoFechar={aoFechar} larga>
      <div className="grid gap-4 px-4 py-4 sm:px-6">
        <ul aria-label="O que falta fazer" className="grid gap-3">
          {pendentes.map(({ item, etapas }) => (
            <li key={item.produtoId} className="grid gap-1">
              <p className="break-words font-semibold">{emFrase(item.nome)}</p>
              <ol className="grid gap-0.5 text-sm">
                {etapas.map((e) => (
                  <li key={e.bloco} className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="break-words">
                      {emFrase(e.nome)}
                      {e.responsavel && <span className="text-muted-foreground"> · {e.responsavel.nome}</span>}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {e.situacao === 'Em Andamento' ? 'Em andamento' : e.situacao === 'Aguardando' ? 'Depois das anteriores' : 'A fazer'} · {quantidadeDaEtapa(e.quantidade, e.unidade)}
                    </span>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
        <p className="text-[13px] text-muted-foreground">
          Cada etapa começa e é concluída na ordem de fazer. O estoque é baixado uma vez só, pelas regras de sempre; o que já começou não baixa de novo.
        </p>
        {foraDaCozinha.length > 0 && <p className="text-[13px] text-muted-foreground">Fica fora (pedido antigo por pessoa): {foraDaCozinha.map((i) => emFrase(i.nome)).join(', ')}.</p>}
        {faltasAgora.length > 0 && !concluir.isError && (
          <AvisoDeAtencao>
            <p className="font-semibold">Não há saldo suficiente no estoque para concluir a comanda.</p>
            <p className="tabular-nums">Falta: {faltasAgora.map(textoDaFalta).join('; ')}.</p>
            <p>Registre a entrada no estoque antes ou prossiga baixando o que existe.</p>
            <LinkDaEntrada className="mt-1 inline-block w-fit font-semibold underline-offset-4 hover:underline" />
          </AvisoDeAtencao>
        )}
        {falta ? (
          <AvisoDeAtencao>
            <p className="font-semibold">Não há saldo suficiente no estoque.</p>
            <p>{mensagemDaRegra(concluir.error, 'Não foi possível concluir.', nomes)}</p>
            <p>O que já foi feito fica feito. Escolha como seguir.</p>
          </AvisoDeAtencao>
        ) : incompleta ? (
          <AvisoDeAtencao>
            <p className="font-semibold">A comanda não ficou pronta.</p>
            <p>{mensagemDaRegra(concluir.error, 'Não foi possível concluir.', nomes)}</p>
            <p>O que já foi feito fica feito. Confira etapa por etapa na comanda.</p>
          </AvisoDeAtencao>
        ) : (
          concluir.isError && <Alerta className="mb-0">{mensagemDaRegra(concluir.error, 'Não foi possível concluir.', nomes)}</Alerta>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button variant="ghost" onClick={aoFechar}>
            Voltar
          </Button>
          {incompleta ? null : pedirDecisao ? (
            <Button disabled={concluir.isPending} onClick={() => concluir.mutate(true)}>
              {concluir.isPending ? 'Concluindo…' : 'Prosseguir baixando o que existe'}
            </Button>
          ) : (
            <Button disabled={concluir.isPending} onClick={() => concluir.mutate(false)}>
              {concluir.isPending ? 'Concluindo…' : 'Concluir comanda'}
            </Button>
          )}
        </div>
      </div>
    </Janela>
  );
}
