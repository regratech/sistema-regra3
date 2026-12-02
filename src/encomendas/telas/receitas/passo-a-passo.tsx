import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { comPassoMovido, comPassoNovo, comPassoTrocado, MAXIMO_DE_PASSOS, MAXIMO_DO_PASSO, passosParaMostrar, semNumeroInicial, semOPasso } from '@/encomendas/dominio/passos';
import type { Receita } from '@/encomendas/dominio/produtos';
import { Alerta } from '../pedidos/alerta';
import { mensagemDaRegra } from '../producao/regras-da-producao';
import { useSalvarPassos, type MudancaDosPassos } from './usar-salvar-passos';

interface Props {
  receita: Receita;
  /** Índice do preparo (bloco) na receita. */
  indice: number;
  editavel: boolean;
}

/** Passo a passo de um preparo da planilha: lista numerada e, no ADM, um passo de cada vez (editar, subir, descer, remover, adicionar). */
export function PassoAPasso({ receita, indice, editavel }: Props) {
  const salvar = useSalvarPassos(
    receita,
    (r) => r.blocos[indice]?.passos ?? [],
    (r, passos) => ({ ...r, blocos: r.blocos.map((b, i) => (i === indice ? { ...b, passos } : b)) }),
  );
  const passos = receita.blocos[indice].passos;
  return (
    <div className="grid gap-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Passo a passo</h3>
      {passosParaMostrar(passos).length === 0 && (
        <p className="rounded-md border border-dashed border-border px-4 py-3 text-[14px] text-muted-foreground">Passo a passo ainda não cadastrado.</p>
      )}
      <PassosEditaveis passos={passos} editavel={editavel} salvar={salvar} />
    </div>
  );
}

/** O que está aberto na lista: nada, a edição de um passo (pelo índice guardado), a pergunta de remover ou o passo novo. */
type Aberto = { tipo: 'editar' | 'remover'; indice: number } | { tipo: 'novo' } | null;

/**
 * Os passos numerados pela posição e, quando `editavel`, um de cada vez: "Editar" abre só aquele passo; Salvar grava só
 * ele (os outros passos e o resto da receita ficam como estão); subir, descer e remover mexem só na ordem ou no passo;
 * "Adicionar passo" põe um no fim. Os números se refazem sozinhos, sempre pela ordem guardada.
 */
export function PassosEditaveis({ passos, editavel, salvar }: { passos: readonly string[]; editavel: boolean; salvar: ReturnType<typeof useSalvarPassos> }) {
  const [aberto, setAberto] = useState<Aberto>(null);
  const [texto, setTexto] = useState('');
  const naTela = passosParaMostrar(passos);
  const ocupado = salvar.isPending;

  if (!editavel) return naTela.length > 0 ? <ListaDePassos passos={passos} /> : null;

  function gravar(mudar: MudancaDosPassos) {
    salvar.mutate(mudar, { onSuccess: () => setAberto(null) });
  }
  function abrir(a: NonNullable<Aberto>, inicial = '') {
    salvar.reset();
    setTexto(inicial);
    setAberto(a);
  }

  const erro = salvar.isError && <Alerta className="mb-0">{mensagemDaRegra(salvar.error, 'Não foi possível salvar.')}</Alerta>;
  const campo = (rotulo: string, aoSalvar: () => void) => (
    <div className="grid min-w-0 flex-1 gap-2">
      <Textarea
        aria-label={rotulo}
        className="h-auto min-h-[3rem] resize-y py-2 text-[14px] leading-relaxed [field-sizing:content]"
        maxLength={MAXIMO_DO_PASSO}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        autoFocus
      />
      {erro}
      <div className="flex gap-2">
        <Button size="sm" onClick={aoSalvar} disabled={ocupado || !semNumeroInicial(texto)}>
          Salvar
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setAberto(null)} disabled={ocupado}>
          Cancelar
        </Button>
      </div>
    </div>
  );

  return (
    <div className="grid gap-3">
      {naTela.length > 0 && (
        <ol aria-label="Passo a passo" className="grid max-w-[70ch] gap-3.5">
          {naTela.map((p, posicao) => {
            const n = posicao + 1;
            const editando = aberto?.tipo === 'editar' && aberto.indice === p.indice;
            const removendo = aberto?.tipo === 'remover' && aberto.indice === p.indice;
            return (
              <li key={p.indice} className="flex gap-3.5 text-[14.5px] leading-relaxed">
                <NumeroDoPasso numero={n} />
                {editando ? (
                  campo(`Passo ${n}`, () => gravar((atuais) => comPassoTrocado(atuais, p.indice, texto)))
                ) : (
                  <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <span className="min-w-0 flex-1 whitespace-pre-line pt-px">{p.texto}</span>
                    {removendo ? (
                      <span className="flex flex-wrap items-center gap-2 print:hidden">
                        <span className="text-[13px] font-medium">Remover este passo?</span>
                        <Button size="sm" variant="destructive" disabled={ocupado} onClick={() => gravar((atuais) => semOPasso(atuais, p.indice))}>
                          Remover
                        </Button>
                        <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setAberto(null)}>
                          Cancelar
                        </Button>
                      </span>
                    ) : (
                      <span className="-my-1 flex shrink-0 gap-0.5 print:hidden">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Editar passo ${n}`}
                          title="Editar"
                          disabled={ocupado}
                          onClick={() => abrir({ tipo: 'editar', indice: p.indice }, p.texto)}
                        >
                          <Pencil aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Subir passo ${n}`}
                          title="Subir"
                          disabled={ocupado || posicao === 0}
                          onClick={() => gravar((atuais) => comPassoMovido(atuais, p.indice, -1))}
                        >
                          <ChevronUp aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Descer passo ${n}`}
                          title="Descer"
                          disabled={ocupado || posicao === naTela.length - 1}
                          onClick={() => gravar((atuais) => comPassoMovido(atuais, p.indice, 1))}
                        >
                          <ChevronDown aria-hidden />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={`Remover passo ${n}`} title="Remover" disabled={ocupado} onClick={() => abrir({ tipo: 'remover', indice: p.indice })}>
                          <Trash2 aria-hidden />
                        </Button>
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {aberto?.tipo === 'novo' ? (
        <div className="flex max-w-[70ch] gap-3.5">
          <NumeroDoPasso numero={naTela.length + 1} />
          {campo(`Passo ${naTela.length + 1}`, () => gravar((atuais) => comPassoNovo(atuais, texto)))}
        </div>
      ) : (
        <>
          {aberto?.tipo !== 'editar' && erro}
          {naTela.length < MAXIMO_DE_PASSOS && (
            <div className="print:hidden">
              <Button variant="outline" size="sm" disabled={ocupado} onClick={() => abrir({ tipo: 'novo' })}>
                <Plus aria-hidden />
                Adicionar passo
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** O número do passo num círculo: o da posição, nunca o digitado. */
export function NumeroDoPasso({ numero }: { numero: number }) {
  return (
    <span className="mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-semibold tabular-nums text-accent-foreground ring-1 ring-primary/25">
      {numero}
    </span>
  );
}

/** Os passos numerados pela posição (o número digitado no começo de um passo sai e o passo vazio não conta). */
export function ListaDePassos({ passos }: { passos: readonly string[] }) {
  return (
    <ol aria-label="Passo a passo" className="grid max-w-[70ch] gap-3.5">
      {passosParaMostrar(passos).map((p, i) => (
        <li key={p.indice} className="flex gap-3.5 text-[14.5px] leading-relaxed">
          <NumeroDoPasso numero={i + 1} />
          <span className="min-w-0 whitespace-pre-line pt-px">{p.texto}</span>
        </li>
      ))}
    </ol>
  );
}
