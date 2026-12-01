import { Check, ChevronRight, Folder, FolderInput, FolderPlus, Pencil, Plus, Trash2, Undo2, UserPen, UserPlus } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CampoDoNome } from '@/cardapios/componentes/campo-do-nome';
import { Alerta, Cabecalho, Carregando } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { BibliotecaDeFormatos } from '@/cardapios/nucleo/formatos';

import { moverCardapio, pastaDoCardapio, type BibliotecaDePastas, type Pasta } from '@/cardapios/nucleo/pastas';
import type { ResumoCardapio } from '@/cardapios/nucleo/resumo-cardapio';
import type { CardapioNaLixeira } from '@/cardapios/dados/api';
import {
  useApagarDeVez,
  useArquivarCardapio,
  useCardapios,
  useCatalogo,
  useCriarCardapio,
  useFormatos,
  useLixeira,
  usePastas,
  useRenomearCardapio,
  useRestaurarCardapio,
  useSalvarPastas,
  useUsarParaCliente,
} from '@/cardapios/lib/consultas';
import { formatarDataHora, plural } from '@/cardapios/lib/formato';
import { cn } from '@/lib/utils';
import { marcarComoNovo } from '../cardapio/salvamento';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { CapaDoCartao } from './capa-do-cartao';
import { ligarAoMotivo, Motivo } from '../tipo/editor-de-formato';


/** Cardápio pronto: só quando foi atualizado (pedido da dona de 05/10/2026: sem os serviços nem o formato no cartão). */
function descrever(resumo: ResumoCardapio): string {
  const quando = formatarDataHora(resumo.atualizadoEm);
  return quando ? `atualizado em ${quando}` : '';
}

/** Proposta de cliente: o cliente, o cardápio pronto de onde ela veio, os convidados e a data. */
function descreverProposta(resumo: ResumoCardapio): string {
  const partes = [resumo.cliente.trim() === '' ? 'cliente a informar' : resumo.cliente.trim()];
  if (resumo.baseNome !== '') partes.push(`feita de ${resumo.baseNome}`);
  partes.push(resumo.convidados === null ? 'convidados a informar' : plural(resumo.convidados, 'convidado', 'convidados'));
  const quando = formatarDataHora(resumo.atualizadoEm);
  if (quando) partes.push(`atualizado em ${quando}`);
  return partes.join(' · ');
}

/**
 * As abas da tela inicial (design de 28/09/2026): o uso do cardápio e o que o endereço diz (`?aba=`). A Lixeira
 * (pedido de 29/09/2026) mostra os cardápios apagados: dá para restaurar ou apagar de vez.
 */
const ABAS = [
  { uso: 'base', nome: 'Cardápios prontos', parametro: null },
  { uso: 'cliente', nome: 'Propostas de clientes', parametro: 'propostas' },
  { uso: 'lixeira', nome: 'Lixeira', parametro: 'lixeira' },
] as const;

/** O que o cartão leva quando é arrastado: o id do cardápio. */
const TIPO_DO_ARRASTE = 'application/x-cardapio';
/** O alvo "Sem pasta" enquanto um cartão passa por cima. */
const SEM_PASTA = 'sem-pasta';

/**
 * Meus cardápios: os cardápios salvos, do mais recente para o mais antigo, e as pastas da equipe (design de
 * 21/09/2026, Parte 3). As pastas ficam em cima e abrem e fecham; os cardápios fora delas ficam em "Sem pasta".
 * Para mover, arraste o cartão para a pasta (ou para "Sem pasta") ou use "Mover para…".
 * Duas abas (design de 28/09/2026): os cardápios prontos, montados uma vez, e as propostas de clientes, cópias deles
 * feitas por "Usar para um cliente". As pastas valem nas duas; em cada aba, a pasta mostra só os cardápios dela.
 */
export function MeusCardapios() {
  const catalogo = useCatalogo();
  const formatos = useFormatos();
  const lista = useCardapios();
  const consultaDasPastas = usePastas();
  const salvarPastas = useSalvarPastas();
  const criar = useCriarCardapio();
  const arquivar = useArquivarCardapio();
  const renomear = useRenomearCardapio();
  const usar = useUsarParaCliente();
  const lixeira = useLixeira();
  const restaurar = useRestaurarCardapio();
  const apagarDeVez = useApagarDeVez();
  const [paraApagarDeVez, setParaApagarDeVez] = useState<CardapioNaLixeira | null>(null);
  const [parametros, setParametros] = useSearchParams();
  const aba = ABAS.find((uma) => uma.parametro === parametros.get('aba')) ?? ABAS[0];
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const navegar = useNavigate();
  const [paraArquivar, setParaArquivar] = useState<ResumoCardapio | null>(null);
  const [criandoPasta, setCriandoPasta] = useState(false);
  const [renomeandoPasta, setRenomeandoPasta] = useState<string | null>(null);
  const [pastaParaExcluir, setPastaParaExcluir] = useState<Pasta | null>(null);
  const [paraMover, setParaMover] = useState<ResumoCardapio | null>(null);
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(new Set());
  const [alvo, setAlvo] = useState<string | null>(null);

  const naLixeira = aba.uso === 'lixeira';
  const apagados = lixeira.data?.itens ?? [];
  const todos = lista.data?.cardapios ?? [];
  // Os cardápios da aba aberta: as pastas, "Sem pasta" e as contagens valem só para eles
  const cardapios = todos.filter((resumo) => resumo.uso === aba.uso);
  const biblioteca = consultaDasPastas.data;
  const pastas = biblioteca?.pastas ?? [];
  const daPasta = (pasta: Pasta) => cardapios.filter((resumo) => pasta.cardapiosIds.includes(resumo.id));
  const semPasta = cardapios.filter((resumo) => !pastas.some((pasta) => pasta.cardapiosIds.includes(resumo.id)));
  const erroDasPastas = salvarPastas.error && `Não deu para guardar as pastas: ${salvarPastas.error.message}`;
  const janelaAberta = criandoPasta || pastaParaExcluir !== null || paraMover !== null;

  const novo = () =>
    criar.mutate({ nome: 'Novo cardápio', convidados: null }, {
        onSuccess: (cardapio) => {
          marcarComoNovo(cardapio.id);
          navegar(caminhos.cardapio(cardapio.id)); // MUDANÇA NO REGRA+: o endereço mora sob /cardapios
        },
      });

  // "Usar para um cliente": a cópia do cardápio pronto abre na tela curta da proposta
  const usarParaCliente = (resumo: ResumoCardapio) => usar.mutate(resumo.id, {
      onSuccess: (proposta) => {
        marcarComoNovo(proposta.id);
        navegar(caminhos.proposta(proposta.id)); // MUDANÇA NO REGRA+: o endereço mora sob /cardapios
      },
    });

  const confirmarArquivo = () => {
    if (!paraArquivar) return;
    arquivar.mutate(paraArquivar.id, { onSettled: () => setParaArquivar(null) });
  };

  const alternar = (pastaId: string) =>
    setAbertas((atuais) => {
      const novas = new Set(atuais);
      if (!novas.delete(pastaId)) novas.add(pastaId);
      return novas;
    });

  // Cada mudança vale sobre as pastas guardadas agora (outra janela pode ter mudado outra coisa).
  const gravar = (mudar: (atual: BibliotecaDePastas) => BibliotecaDePastas, depois?: () => void) =>
    salvarPastas.mutate(mudar, { onSuccess: depois });

  const criarPasta = (nome: string) =>
    gravar((atual) => ({ pastas: [...atual.pastas, { id: `pasta-${crypto.randomUUID()}`, nome, cardapiosIds: [] }] }), () => setCriandoPasta(false));

  const renomearPasta = (pastaId: string, novoNome: string | null) => {
    setRenomeandoPasta(null);
    if (novoNome !== null) gravar((atual) => ({ pastas: atual.pastas.map((pasta) => (pasta.id === pastaId ? { ...pasta, nome: novoNome } : pasta)) }));
  };

  const excluirPasta = (pasta: Pasta) =>
    gravar((atual) => ({ pastas: atual.pastas.filter((outra) => outra.id !== pasta.id) }), () => setPastaParaExcluir(null));

  // A pasta de destino abre, para mostrar onde o cardápio foi parar.
  const mover = (cardapioId: string, pastaId: string | null) =>
    gravar(
      (atual) => moverCardapio(atual, cardapioId, pastaId),
      () => {
        setParaMover(null);
        if (pastaId !== null) setAbertas((atuais) => new Set([...atuais, pastaId]));
      },
    );

  // As janelas abrem sem o erro da gravação anterior.
  const abrirJanela = (abrir: () => void) => {
    salvarPastas.reset();
    abrir();
  };

  /** A pasta (ou "Sem pasta", com null) recebe o cartão arrastado; soltar no mesmo lugar não muda nada. */
  const soltarEm = (pastaId: string | null) => ({
    onDragOver: (evento: DragEvent) => {
      if (!evento.dataTransfer.types.includes(TIPO_DO_ARRASTE)) return;
      evento.preventDefault();
      evento.dataTransfer.dropEffect = 'move';
      setAlvo(pastaId ?? SEM_PASTA);
    },
    onDragLeave: (evento: DragEvent) => {
      if (!evento.currentTarget.contains(evento.relatedTarget as Node | null)) setAlvo(null);
    },
    onDrop: (evento: DragEvent) => {
      const cardapioId = evento.dataTransfer.getData(TIPO_DO_ARRASTE);
      setAlvo(null);
      if (!cardapioId || !biblioteca) return;
      evento.preventDefault();
      if ((pastaDoCardapio(biblioteca, cardapioId)?.id ?? null) !== pastaId) mover(cardapioId, pastaId);
    },
  });

  const cartao = (resumo: ResumoCardapio) => (
    <li
      key={resumo.id}
      className="cartao flex flex-wrap items-center gap-x-5 gap-y-3 p-5 transition-[box-shadow,border-color] duration-150 hover:border-primary/40 hover:shadow-elevado"
      draggable={pastas.length > 0 && renomeando !== resumo.id}
      onDragStart={(evento) => {
        evento.dataTransfer.setData(TIPO_DO_ARRASTE, resumo.id);
        evento.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => setAlvo(null)}
    >
      <CapaDoCartao resumo={resumo} />
      <div className="min-w-[200px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {renomeando === resumo.id ? (
            <CampoDoNome
              nome={resumo.nome}
              className="h-8 max-w-sm text-base"
              aoTerminar={(nome) => {
                setRenomeando(null);
                if (nome !== null) renomear.mutate({ id: resumo.id, nome });
              }}
            />
          ) : (
            <>
              <h2 className="text-[17px] font-semibold leading-snug">{resumo.nome}</h2>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Renomear ${resumo.nome}`}
                title="Renomear"
                onClick={() => setRenomeando(resumo.id)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
          {resumo.status === 'pronto' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-success-suave px-2.5 py-0.5 text-xs font-semibold text-success">
              <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
              Proposta concluída
            </span>
          ) : (
            <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-primary-forte">Em edição</span>
          )}
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">{resumo.uso === 'cliente' ? descreverProposta(resumo) : descrever(resumo)}</p>
      </div>
      {resumo.uso === 'base' && (
        <Button aria-label={`Usar ${resumo.nome} para um cliente`} onClick={() => usarParaCliente(resumo)} disabled={usar.isPending}>
          <UserPlus /> Usar para um cliente
        </Button>
      )}
      {/* MUDANÇA NO REGRA+: os endereços vêm de `caminhos` */}
      <Button variant="outline" asChild>
        <Link to={resumo.uso === 'cliente' ? caminhos.proposta(resumo.id) : caminhos.cardapio(resumo.id)} aria-label={`Abrir ${resumo.nome}`}>
          Abrir
        </Link>
      </Button>
      {resumo.uso === 'cliente' && (
        <Button variant="ghost" asChild>
          <Link to={`${caminhos.proposta(resumo.id)}?dados=cliente`} aria-label={`Alterar dados do cliente de ${resumo.nome}`}>
            <UserPen /> Alterar dados do cliente
          </Link>
        </Button>
      )}
      {pastas.length > 0 && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Mover ${resumo.nome} para…`}
          title="Mover para…"
          onClick={() => abrirJanela(() => setParaMover(resumo))}
        >
          <FolderInput />
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="hover:bg-destructive/10 hover:text-destructive"
        aria-label={`Apagar ${resumo.nome}`}
        title="Apagar"
        onClick={() => setParaArquivar(resumo)}
      >
        <Trash2 />
      </Button>
    </li>
  );

  const ondeEsta = paraMover && biblioteca ? pastaDoCardapio(biblioteca, paraMover.id) : null;

  return (
    <section>
      <Cabecalho
        titulo="Meus cardápios"
        texto="Monte um cardápio pronto uma vez e use para cada cliente."
        acao={
          <div className={cn('flex flex-wrap gap-2', naLixeira && 'hidden')}>
            <Button variant="outline" onClick={() => abrirJanela(() => setCriandoPasta(true))} disabled={!biblioteca}>
              <FolderPlus /> Nova pasta
            </Button>
            {aba.uso === 'base' && (
              <Button onClick={novo} disabled={criar.isPending}>
                <Plus /> Criar novo cardápio
              </Button>
            )}
          </div>
        }
      />
      <div role="tablist" aria-label="Tipo de cardápio" className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b">
        {ABAS.map((uma) => {
          const escolhida = uma.uso === aba.uso;
          return (
            <button
              key={uma.uso}
              type="button"
              role="tab"
              aria-selected={escolhida}
              onClick={() => setParametros(uma.parametro === null ? {} : { aba: uma.parametro })}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-t-md border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                escolhida ? 'border-primary text-primary-forte' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {uma.uso === 'lixeira' && <Trash2 className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />}
              {uma.nome} ({uma.uso === 'lixeira' ? apagados.length : todos.filter((resumo) => resumo.uso === uma.uso).length})
            </button>
          );
        })}
      </div>
      {criar.error && <Alerta>{criar.error.message}</Alerta>}
      {usar.error && <Alerta>Não deu para usar o cardápio para um cliente: {usar.error.message}</Alerta>}
      {arquivar.error && <Alerta>{arquivar.error.message}</Alerta>}
      {renomear.error && <Alerta>Não deu para renomear: {renomear.error.message}</Alerta>}
      {/* Sem o servidor, o aviso da lista já diz tudo. */}
      {consultaDasPastas.error && !lista.error && <Alerta>Não deu para abrir as pastas: {consultaDasPastas.error.message}</Alerta>}
      {erroDasPastas && !janelaAberta && <Alerta>{erroDasPastas}</Alerta>}
      {lista.error && <Alerta>{lista.error.message}</Alerta>}
      {lista.data?.problemas.map((problema) => (
        <Alerta key={problema} tipo="aviso">
          {problema}
        </Alerta>
      ))}
      {restaurar.error && <Alerta>Não deu para restaurar: {restaurar.error.message}</Alerta>}
      {apagarDeVez.error && <Alerta>Não deu para apagar de vez: {apagarDeVez.error.message}</Alerta>}
      {naLixeira && lixeira.error && !lista.error && <Alerta>Não deu para abrir a Lixeira: {lixeira.error.message}</Alerta>}
      {naLixeira && lixeira.data && (
        <>
          <p className="mb-4 text-sm text-muted-foreground">
            Os cardápios apagados ficam aqui. &quot;Restaurar&quot; devolve o cardápio à lista; &quot;Apagar de vez&quot; não tem volta.
          </p>
          {apagados.length === 0 ? (
            <p className="rounded-lg border border-dashed border-input bg-card/60 px-6 py-10 text-center text-muted-foreground">A Lixeira está vazia.</p>
          ) : (
            <ul className="grid gap-2.5" aria-label="Cardápios na Lixeira">
              {apagados.map((apagado) => {
                const { resumo } = apagado;
                const quando = apagado.apagadoEm ? formatarDataHora(apagado.apagadoEm) : '';
                return (
                  <li key={apagado.chave} className="cartao flex flex-wrap items-center gap-x-5 gap-y-3 p-5">
                    <CapaDoCartao resumo={resumo} cardapio={apagado.cardapio} />
                    <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground max-sm:hidden">
                      <Trash2 className="h-5 w-5" />
                    </span>
                    <div className="min-w-[200px] flex-1">
                      <h2 className="text-[17px] font-semibold leading-snug">{resumo.nome}</h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {[
                          resumo.uso === 'cliente' ? 'Proposta de cliente' : 'Cardápio pronto',
                          ...(resumo.uso === 'cliente' ? [resumo.convidados === null ? 'convidados a informar' : plural(resumo.convidados, 'convidado', 'convidados')] : []),
                          ...(quando ? [`apagado em ${quando}`] : []),
                        ].join(' · ')}
                      </p>
                    </div>
                    <Button variant="outline" aria-label={`Restaurar ${resumo.nome}`} disabled={restaurar.isPending} onClick={() => restaurar.mutate(apagado.chave)}>
                      <Undo2 /> Restaurar
                    </Button>
                    <Button
                      variant="outline"
                      className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Apagar de vez ${resumo.nome}`}
                      onClick={() => {
                        apagarDeVez.reset();
                        setParaApagarDeVez(apagado);
                      }}
                    >
                      <Trash2 /> Apagar de vez
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {(naLixeira ? lixeira.isPending : lista.isPending) && <Carregando />}
      {!naLixeira && lista.data && cardapios.length === 0 && (
        <p className="rounded-lg border border-dashed border-input bg-card/60 px-6 py-10 text-center text-muted-foreground">
          {aba.uso === 'base'
            ? 'Nenhum cardápio ainda. Use "Criar novo cardápio" para começar.'
            : 'Nenhuma proposta ainda. Em Cardápios prontos, use "Usar para um cliente".'}
        </p>
      )}

      {!naLixeira && pastas.length > 0 && (
        <div className="mb-6 grid gap-2.5">
          {pastas.map((pasta) => {
            const dela = daPasta(pasta);
            const aberta = abertas.has(pasta.id);
            return (
              <section
                key={pasta.id}
                aria-label={`Pasta ${pasta.nome}`}
                className={cn('cartao', alvo === pasta.id && 'ring-2 ring-primary')}
                {...soltarEm(pasta.id)}
              >
                <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                  {renomeandoPasta === pasta.id ? (
                    <CampoDoNome nome={pasta.nome} className="h-8 max-w-sm text-base" aoTerminar={(nome) => renomearPasta(pasta.id, nome)} />
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-expanded={aberta}
                        aria-controls={aberta ? `pasta-${pasta.id}` : undefined}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() => alternar(pasta.id)}
                      >
                        <ChevronRight className={cn('h-4 w-4 shrink-0 transition-transform', aberta && 'rotate-90')} aria-hidden />
                        <Folder className="h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
                        <span className="font-semibold">{pasta.nome}</span>
                        {lista.data && <span className="text-sm text-fraca">({plural(dela.length, 'cardápio', 'cardápios')})</span>}
                      </button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Renomear a pasta ${pasta.nome}`}
                        title="Renomear"
                        onClick={() => setRenomeandoPasta(pasta.id)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Excluir a pasta ${pasta.nome}`}
                        title="Excluir"
                        onClick={() => abrirJanela(() => setPastaParaExcluir(pasta))}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                    </>
                  )}
                </div>
                {aberta && (
                  <div id={`pasta-${pasta.id}`} className="border-t p-3">
                    {/* Sem a lista (ela falhou), a pasta não se diz vazia: só não mostra nada */}
                    {!lista.data ? null : dela.length === 0 ? (
                      <p className="px-1 text-sm text-muted-foreground">
                        Nenhum cardápio nesta pasta. Arraste um cardápio para cá ou use &quot;Mover para…&quot;.
                      </p>
                    ) : (
                      <ul className="grid gap-2.5" aria-label={`Cardápios da pasta ${pasta.nome}`}>
                        {dela.map(cartao)}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {naLixeira ? null : pastas.length > 0 && cardapios.length > 0 ? (
        <section
          aria-labelledby="sem-pasta"
          className={cn('-mx-2 rounded-lg p-2', alvo === SEM_PASTA && 'ring-2 ring-primary')}
          {...soltarEm(null)}
        >
          <h2 id="sem-pasta" className="mb-2 text-sm font-semibold text-muted-foreground">
            Sem pasta
          </h2>
          {semPasta.length === 0 && <p className="text-sm text-muted-foreground">Todos os cardápios estão em pastas.</p>}
          <ul className="grid gap-2.5" aria-label="Cardápios sem pasta">
            {semPasta.map(cartao)}
          </ul>
        </section>
      ) : (
        <ul className="grid gap-2.5" aria-label="Cardápios salvos">
          {semPasta.map(cartao)}
        </ul>
      )}

      <Dialog open={paraArquivar !== null} onOpenChange={(aberto) => !aberto && setParaArquivar(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apagar este cardápio?</DialogTitle>
            <DialogDescription>
              &quot;{paraArquivar?.nome}&quot; sai da lista e vai para a Lixeira. Lá dá para restaurar o cardápio ou apagar de vez.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setParaArquivar(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={confirmarArquivo} disabled={arquivar.isPending}>
              Apagar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={paraApagarDeVez !== null} onOpenChange={(aberto) => !aberto && setParaApagarDeVez(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apagar de vez?</DialogTitle>
            <DialogDescription>
              &quot;{paraApagarDeVez?.resumo.nome}&quot; será apagado para sempre. Não dá para desfazer nem restaurar depois.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setParaApagarDeVez(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={apagarDeVez.isPending}
              onClick={() => paraApagarDeVez && apagarDeVez.mutate(paraApagarDeVez.chave, { onSettled: () => setParaApagarDeVez(null) })}
            >
              Apagar de vez
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {criandoPasta && (
        <NovaPasta salvando={salvarPastas.isPending} erro={erroDasPastas} aoCriar={criarPasta} aoFechar={() => setCriandoPasta(false)} />
      )}

      {pastaParaExcluir && (
        <Dialog open onOpenChange={(aberto) => !aberto && setPastaParaExcluir(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Excluir a pasta {pastaParaExcluir.nome}?</DialogTitle>
              <DialogDescription>Os cardápios dela voltam para fora da pasta.</DialogDescription>
            </DialogHeader>
            {erroDasPastas && <Alerta className="mb-0">{erroDasPastas}</Alerta>}
            <DialogFooter>
              <Button variant="outline" onClick={() => setPastaParaExcluir(null)}>
                Cancelar
              </Button>
              <Button variant="destructive" disabled={salvarPastas.isPending} onClick={() => excluirPasta(pastaParaExcluir)}>
                Excluir
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {paraMover && (
        <Dialog open onOpenChange={(aberto) => !aberto && setParaMover(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Mover &quot;{paraMover.nome}&quot; para…</DialogTitle>
              <DialogDescription>Escolha a pasta. O cardápio continua igual.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              {pastas.map((pasta) => (
                <Button
                  key={pasta.id}
                  variant="outline"
                  className="justify-start"
                  disabled={salvarPastas.isPending || ondeEsta?.id === pasta.id}
                  onClick={() => mover(paraMover.id, pasta.id)}
                >
                  <Folder aria-hidden /> {pasta.nome}
                  {ondeEsta?.id === pasta.id && ' (está aqui)'}
                </Button>
              ))}
              <Button
                variant="outline"
                className="justify-start"
                disabled={salvarPastas.isPending || ondeEsta === null}
                onClick={() => mover(paraMover.id, null)}
              >
                Sem pasta{ondeEsta === null && ' (está aqui)'}
              </Button>
            </div>
            {erroDasPastas && <Alerta className="mb-0">{erroDasPastas}</Alerta>}
            <DialogFooter>
              <Button variant="outline" onClick={() => setParaMover(null)}>
                Cancelar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/** Janela de criar uma pasta: só o nome (obrigatório). */
function NovaPasta(props: { salvando: boolean; erro: string | null; aoCriar: (nome: string) => void; aoFechar: () => void }) {
  const [nome, setNome] = useState('');
  const [conferir, setConferir] = useState(false);
  const falta = conferir && nome.trim() === '' ? 'Dê um nome à pasta' : null;

  const criar = () => {
    if (nome.trim() === '') {
      setConferir(true);
      return;
    }
    props.aoCriar(nome.trim());
  };

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && props.aoFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova pasta</DialogTitle>
          <DialogDescription>Arraste os cardápios para a pasta ou use &quot;Mover para…&quot; em cada um.</DialogDescription>
        </DialogHeader>
        <div>
          <label htmlFor="nome-da-pasta" className="text-sm font-medium">
            Nome da pasta
          </label>
          <Input
            id="nome-da-pasta"
            className="mt-1.5"
            value={nome}
            onChange={(evento) => setNome(evento.target.value)}
            onKeyDown={(evento) => {
              if (evento.key === 'Enter') criar();
            }}
            {...ligarAoMotivo('nome-da-pasta-motivo', falta)}
          />
          <Motivo id="nome-da-pasta-motivo" texto={falta} />
        </div>
        {props.erro && <Alerta className="mb-0">{props.erro}</Alerta>}
        <DialogFooter>
          <Button variant="outline" onClick={props.aoFechar}>
            Cancelar
          </Button>
          <Button onClick={criar} disabled={props.salvando}>
            Criar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
