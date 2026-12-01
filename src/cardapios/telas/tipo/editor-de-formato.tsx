import { Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Alerta } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { Bloco, FormatoProprio, ItemProprio, Servico } from '@/cardapios/nucleo/modelo';
import { dividirNome, normalizarEspacos } from '@/cardapios/nucleo/textos';
import { plural } from '@/cardapios/lib/formato';
import { useEditor } from '../cardapio/editor';

/** Blocos da base agrupados pela planilha de origem (passo 2 do "do zero" e editor de formato). */
export const PLANILHAS: { planilha: Bloco['planilha']; titulo: string }[] = [
  { planilha: 'almoco-jantar', titulo: 'Da planilha Almoço/Jantar' },
  { planilha: 'coffee-break', titulo: 'Da planilha Coffee break' },
];

/** Parte do formato enquanto é editada: a quantidade é o texto digitado. */
interface ParteEmEdicao {
  id: string;
  nome: string;
  quantidade: string;
  blocosIds: string[];
}

const novaParte = (): ParteEmEdicao => ({ id: `parte-${crypto.randomUUID()}`, nome: '', quantidade: '', blocosIds: [] });

/** Partes do formato para editar; os blocos que saíram da base (numa importação nova) ficam de fora. */
const emEdicao = (formato: FormatoProprio, indice: IndiceCatalogo): ParteEmEdicao[] =>
  formato.partes.map((parte) => ({
    id: parte.id,
    nome: parte.nome,
    quantidade: parte.quantidade === null ? '' : String(parte.quantidade),
    blocosIds: parte.blocosIds.filter((id) => indice.blocos.has(id)),
  }));

/** O que falta em cada campo (null = certo). */
function problemas(nome: string, partes: readonly ParteEmEdicao[]) {
  return {
    nome: nome.trim() === '' ? 'Dê um nome ao formato' : null,
    partes: partes.map((parte) => ({
      nome: parte.nome.trim() === '' ? 'Dê um nome à parte' : null,
      // A quantidade é obrigatória (decisão da dona, 29/09/2026): é ela que a Estrutura cobra
      quantidade: parte.quantidade.trim() === '' ? 'Diga quantos itens' : /^[1-9]\d*$/.test(parte.quantidade.trim()) ? null : 'Use um número inteiro a partir de 1',
      blocos: parte.blocosIds.length === 0 ? 'Escolha pelo menos uma categoria' : null,
    })),
  };
}

export function Motivo({ id, texto }: { id: string; texto: string | null }) {
  if (!texto) return null;
  return (
    <span id={id} className="mt-1 block text-xs text-destructive">
      {texto}
    </span>
  );
}

/** Liga o campo ao motivo do que falta, para o leitor de tela. */
export const ligarAoMotivo = (id: string, texto: string | null) => ({ 'aria-invalid': texto !== null, 'aria-describedby': texto ? id : undefined });

/** As categorias (blocos da base) de uma lista de escolha, agrupadas pela planilha; `fora` são as que não entram. */
export function OpcoesDeCategoria({ indice, fora = [] }: { indice: IndiceCatalogo; fora?: readonly string[] }) {
  return PLANILHAS.map(({ planilha, titulo }) => {
    const livres = indice.catalogo.blocos.filter((bloco) => bloco.planilha === planilha && !fora.includes(bloco.id));
    if (livres.length === 0) return null;
    return (
      <optgroup key={planilha} label={titulo}>
        {livres.map((bloco) => (
          <option key={bloco.id} value={bloco.id}>
            {bloco.nome}
          </option>
        ))}
      </optgroup>
    );
  });
}

/**
 * Os itens de uma categoria (bloco da base), pelo nome curto, para ver o que ela tem; no fim, os itens da equipe
 * (Banco de itens). Nome curto repetido (as três "Água saborizada") fica com o nome inteiro da planilha, para
 * diferenciar.
 */
export function itensDaCategoria(indice: IndiceCatalogo, blocoId: string, seus: readonly ItemProprio[]): string {
  const produtos = indice.catalogo.produtos.filter((produto) => produto.blocoId === blocoId);
  const curtos = produtos.map((produto) => dividirNome(produto.nome).nome);
  const repetido = (curto: string) => curtos.indexOf(curto) !== curtos.lastIndexOf(curto);
  const nomes = [
    ...produtos.map((produto, posicao) => (repetido(curtos[posicao]) ? normalizarEspacos(produto.nome) : curtos[posicao])),
    ...seus.filter((item) => item.blocoId === blocoId).map((item) => `${dividirNome(item.nome).nome} (seu item)`),
  ];
  const quantos = plural(nomes.length, 'item', 'itens');
  return nomes.length === 0 ? quantos : `${quantos}: ${nomes.join(', ')}`;
}

/**
 * Janela de criar (formato null) ou editar um formato próprio: o nome e as partes, como nos formatos da Regra 3
 * (decisão da dona, 29/09/2026). Cada parte tem o nome, quantos itens entram (obrigatório: é o que a Estrutura cobra)
 * e as categorias (blocos da base) de onde vêm os itens, só pelo nome (os itens se escolhem no passo 3). Salvar
 * mostra o que falta e só fecha certo. O formato só de títulos (28/09/2026) abre com as partes sem categoria nem
 * quantidade, para completar.
 */
export function EditorDeFormato(props: {
  formato: FormatoProprio | null;
  servico: Servico;
  /** Para quem é o formato, no texto da janela (o serviço do modelo); sem isso, o nome do serviço da base. */
  para?: string;
  salvando: boolean;
  /** Por que o último Salvar não foi guardado (null = nada a dizer). */
  erro: string | null;
  aoSalvar: (formato: FormatoProprio) => void;
  aoFechar: () => void;
}) {
  const { formato, servico } = props;
  const { indice } = useEditor();
  const [nome, setNome] = useState(formato?.nome ?? '');
  const [partes, setPartes] = useState<ParteEmEdicao[]>(() => (formato ? emEdicao(formato, indice) : [novaParte()]));
  const [conferir, setConferir] = useState(false);
  const faltas = problemas(nome, partes);
  const mostrar = (texto: string | null) => (conferir ? texto : null);

  const mudarParte = (id: string, mudanca: Partial<ParteEmEdicao>) =>
    setPartes((atuais) => atuais.map((parte) => (parte.id === id ? { ...parte, ...mudanca } : parte)));

  // As categorias ficam na ordem da base, como nos tipos da Regra 3; a parte sem nome recebe o da categoria.
  const escolherCategoria = (parte: ParteEmEdicao, blocoId: string) => {
    const bloco = indice.blocos.get(blocoId);
    if (!bloco) return;
    const escolhidas = new Set([...parte.blocosIds, blocoId]);
    mudarParte(parte.id, {
      blocosIds: indice.catalogo.blocos.filter((outro) => escolhidas.has(outro.id)).map((outro) => outro.id),
      ...(parte.nome.trim() === '' ? { nome: bloco.nome } : {}),
    });
  };
  const tirarCategoria = (parte: ParteEmEdicao, blocoId: string) =>
    mudarParte(parte.id, { blocosIds: parte.blocosIds.filter((id) => id !== blocoId) });

  const salvar = () => {
    const algumaFalta = faltas.nome !== null || faltas.partes.some((parte) => Object.values(parte).some((texto) => texto !== null));
    if (algumaFalta) {
      setConferir(true);
      return;
    }
    props.aoSalvar({
      id: formato?.id ?? `proprio-${crypto.randomUUID()}`,
      servicoId: servico.id,
      nome: nome.trim(),
      partes: partes.map((parte) => ({
        id: parte.id,
        nome: parte.nome.trim(),
        quantidade: Number(parte.quantidade.trim()),
        blocosIds: parte.blocosIds,
      })),
    });
  };

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && props.aoFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{formato ? 'Editar formato' : 'Criar formato'}</DialogTitle>
          <DialogDescription>
            {props.para ?? servico.nome}: dê um nome ao formato e monte as partes, com quantos itens entram em cada uma e de quais
            categorias eles vêm.
          </DialogDescription>
        </DialogHeader>

        <div>
          <label htmlFor="nome-do-formato" className="text-[13px] font-medium text-muted-foreground">
            Nome do formato
          </label>
          <Input
            id="nome-do-formato"
            className="mt-1.5"
            value={nome}
            onChange={(evento) => setNome(evento.target.value)}
            {...ligarAoMotivo('nome-do-formato-motivo', mostrar(faltas.nome))}
          />
          <Motivo id="nome-do-formato-motivo" texto={mostrar(faltas.nome)} />
        </div>

        {partes.map((parte, posicao) => {
          const falta = faltas.partes[posicao];
          return (
            <fieldset key={parte.id} className="flex min-w-0 flex-col gap-4 rounded-lg border border-border/80 bg-muted/40 p-4">
              <legend className="rounded-full bg-accent px-3 py-0.5 text-xs font-semibold text-primary-forte">Parte {posicao + 1}</legend>
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-[12rem] flex-1">
                  <label htmlFor={`${parte.id}-nome`} className="text-[13px] font-medium text-muted-foreground">
                    Nome da parte
                  </label>
                  <Input
                    id={`${parte.id}-nome`}
                    className="mt-1.5"
                    value={parte.nome}
                    onChange={(evento) => mudarParte(parte.id, { nome: evento.target.value })}
                    {...ligarAoMotivo(`${parte.id}-nome-motivo`, mostrar(falta.nome))}
                  />
                  <Motivo id={`${parte.id}-nome-motivo`} texto={mostrar(falta.nome)} />
                </div>
                <div className="w-28">
                  <label htmlFor={`${parte.id}-quantidade`} className="text-[13px] font-medium text-muted-foreground">
                    Quantos itens
                  </label>
                  <Input
                    id={`${parte.id}-quantidade`}
                    className="mt-1.5"
                    inputMode="numeric"
                    value={parte.quantidade}
                    onChange={(evento) => mudarParte(parte.id, { quantidade: evento.target.value })}
                    {...ligarAoMotivo(`${parte.id}-quantidade-motivo`, mostrar(falta.quantidade))}
                  />
                  <Motivo id={`${parte.id}-quantidade-motivo`} texto={mostrar(falta.quantidade)} />
                </div>
              </div>
              {parte.blocosIds.length > 0 && (
                <ul className="flex flex-wrap gap-1.5" aria-label={`Categorias da parte ${posicao + 1}`}>
                  {parte.blocosIds.map((blocoId) => {
                    const bloco = indice.blocos.get(blocoId);
                    if (!bloco) return null;
                    return (
                      <li key={blocoId} className="flex items-center gap-1 rounded-full border border-border/80 bg-card py-0.5 pl-3 pr-1 text-sm font-medium">
                        {bloco.nome}
                        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 rounded-full" aria-label={`Tirar ${bloco.nome}`} title="Tirar" onClick={() => tirarCategoria(parte, blocoId)}>
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div>
                <label htmlFor={`${parte.id}-categoria`} className="text-[13px] font-medium text-muted-foreground">
                  {parte.blocosIds.length === 0 ? 'Categoria' : 'Juntar outra categoria'}
                </label>
                <select
                  id={`${parte.id}-categoria`}
                  className="campo-caixa mt-1.5 w-full"
                  value=""
                  onChange={(evento) => escolherCategoria(parte, evento.target.value)}
                  {...ligarAoMotivo(`${parte.id}-blocos-motivo`, mostrar(falta.blocos))}
                >
                  <option value="">Escolha a categoria</option>
                  <OpcoesDeCategoria indice={indice} fora={parte.blocosIds} />
                </select>
                <Motivo id={`${parte.id}-blocos-motivo`} texto={mostrar(falta.blocos)} />
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="self-end text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                disabled={partes.length === 1}
                onClick={() => setPartes((atuais) => atuais.filter((outra) => outra.id !== parte.id))}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                Tirar a parte {posicao + 1}
              </Button>
            </fieldset>
          );
        })}

        <Button variant="outline" className="justify-self-start" onClick={() => setPartes((atuais) => [...atuais, novaParte()])}>
          <Plus className="h-4 w-4" aria-hidden />
          Adicionar parte
        </Button>

        {props.erro && <Alerta className="mb-0">{props.erro}</Alerta>}
        <DialogFooter>
          <Button variant="outline" onClick={props.aoFechar}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={props.salvando}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
