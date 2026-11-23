import { Search } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import type { Embalagem } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { mensagemDoErro, semAcento } from './embalagens-regras';
import { FormularioEmbalagem, JanelaDaEmbalagem } from './formulario-embalagem';
import { ImagemDaEmbalagem } from './imagem-da-embalagem';
import { useSalvarEmbalagem } from './usar-salvar-embalagem';

interface Props {
  embalagens: Embalagem[];
  /** O id da embalagem escolhida (vazio = sem embalagem). */
  valor: string;
  aoMudar(id: string): void;
  /** O id do botão que abre a escolha (para o rótulo da linha apontar para ele). */
  id?: string;
  /** Na tabela da planilha: a escolhida numa linha só, à direita. */
  compacto?: boolean;
  /** Papel `leitura`: mostra a escolhida, sem Escolher/Trocar/Remover nem o cadastro de uma nova. */
  somenteLeitura?: boolean;
}

/**
 * A embalagem do produto (pedido da dona de 13/11/2026): a escolhida com a imagem, as medidas e o preço, e o botão que
 * abre a lista das embalagens (com a imagem, as medidas, o preço e a busca; um clique escolhe). Na lista, também o
 * cadastro de uma embalagem nova, que já fica escolhida ao salvar.
 */
export function EscolhaDaEmbalagem({ embalagens, valor, aoMudar, id, compacto = false, somenteLeitura = false }: Props) {
  const [aberta, setAberta] = useState(false);
  const [nova, setNova] = useState(false);
  const [busca, setBusca] = useState('');
  const salvar = useSalvarEmbalagem();
  const escolhida = embalagens.find((e) => e.id === valor);
  const termo = semAcento(busca.trim());
  const visiveis = embalagens.filter((e) => !termo || semAcento(e.nome).includes(termo) || semAcento(e.tamanho ?? '').includes(termo) || semAcento(e.descricao ?? '').includes(termo));
  const textoDoBotao = escolhida ? 'Trocar' : 'Escolher embalagem';

  function escolher(idEscolhido: string) {
    aoMudar(idEscolhido);
    setAberta(false);
  }

  return (
    <>
      <div className={cn('flex min-w-0 items-center gap-3', compacto ? 'justify-end' : 'flex-wrap')}>
        {escolhida ? (
          <>
            <ImagemDaEmbalagem embalagem={escolhida} className={compacto ? 'h-9 w-9' : 'h-14 w-14'} />
            <span className={cn('min-w-0 text-sm', compacto ? 'text-right' : 'flex-1')}>
              <span className="block font-semibold">{emFrase(escolhida.nome)}</span>
              {escolhida.tamanho && !compacto && <span className="block text-muted-foreground">{escolhida.tamanho}</span>}
              <span className="block tabular-nums text-muted-foreground">{formatarReais(escolhida.custo)}</span>
            </span>
          </>
        ) : (
          compacto && <span className="text-sm text-muted-foreground">Sem embalagem</span>
        )}
        {!somenteLeitura && (
        <span className="flex shrink-0 gap-1">
          <Button type="button" id={id} variant="outline" size="sm" aria-label={textoDoBotao} onClick={() => (setBusca(''), setAberta(true))}>
            {textoDoBotao}
          </Button>
          {escolhida && (
            <Button type="button" variant="ghost" size="sm" aria-label="Remover embalagem" onClick={() => aoMudar('')}>
              Remover
            </Button>
          )}
        </span>
        )}
      </div>

      <Dialog open={aberta} onOpenChange={setAberta}>
        <DialogContent aria-describedby={undefined} className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100%-2rem)]">
          <DialogHeader className="border-b border-border/60 px-5 py-4 pr-12">
            <DialogTitle>Escolher embalagem</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 border-b border-border/60 px-5 py-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" aria-label="Buscar embalagem" placeholder="Nome da embalagem" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => (salvar.reset(), setAberta(false), setNova(true))}>
              + Cadastrar nova embalagem
            </Button>
          </div>
          <ul className="grid min-h-0 flex-1 gap-2 overflow-y-auto p-5 sm:grid-cols-2" aria-label="Embalagens">
            {visiveis.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  aria-pressed={e.id === valor}
                  onClick={() => escolher(e.id)}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    e.id === valor ? 'border-primary bg-accent/30' : 'border-border/80',
                  )}
                >
                  <ImagemDaEmbalagem embalagem={e} className="h-14 w-14" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{emFrase(e.nome)}</span>
                    {e.tamanho && <span className="block text-muted-foreground">{e.tamanho}</span>}
                    <span className="block font-semibold tabular-nums">{formatarReais(e.custo)}</span>
                  </span>
                </button>
              </li>
            ))}
            {visiveis.length === 0 && <li className="py-6 text-center text-muted-foreground sm:col-span-2">Nenhuma embalagem encontrada.</li>}
            {!termo && (
              <li className="sm:col-span-2">
                <button
                  type="button"
                  aria-pressed={!valor}
                  onClick={() => escolher('')}
                  className={cn(
                    'w-full rounded-lg border border-dashed p-3 text-left text-sm text-muted-foreground transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    !valor ? 'border-primary' : 'border-border/80',
                  )}
                >
                  Sem embalagem
                </button>
              </li>
            )}
          </ul>
        </DialogContent>
      </Dialog>

      <JanelaDaEmbalagem aberta={nova} titulo="Nova embalagem" aoFechar={() => setNova(false)}>
        {nova && (
          <FormularioEmbalagem
            aoCancelar={() => setNova(false)}
            erroAoSalvar={salvar.isError ? mensagemDoErro(salvar.error) : undefined}
            aoSalvar={(e, _usarEm, fornecedor) =>
              salvar.mutate(
                { embalagem: e, fornecedor },
                {
                  // a nova embalagem fica escolhida no rascunho do produto; o produto se grava em Salvar
                  onSuccess: () => {
                    aoMudar(e.id);
                    setNova(false);
                  },
                },
              )
            }
          />
        )}
      </JanelaDaEmbalagem>
    </>
  );
}
