import { Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import type { TituloDaEstrutura as Titulo } from '@/cardapios/nucleo/proposta/momentos';
import { plural } from '@/cardapios/lib/formato';
import { useEditor } from '../cardapio/editor';
import { ligarAoMotivo, Motivo, OpcoesDeCategoria } from '../tipo/editor-de-formato';

/**
 * Um título principal do cardápio na Estrutura (design de 28/09/2026): o nome, a marcação de página própria na
 * proposta, as partes dele (as categorias, com os itens) e "Adicionar categoria".
 */
export function TituloDaEstrutura({ titulo, children, modo }: { titulo: Titulo; children: ReactNode; /** 'itens' (passo 4) ou 'paginas' (passo 5); sem o modo, tudo. */ modo?: 'itens' | 'paginas' }) {
  const { cardapio, executar, ligar } = useEditor();
  const [adicionando, setAdicionando] = useState(false);
  const idDaPagina = `pagina-propria-${titulo.id}`;
  const blocosDoTitulo = cardapio.secoes.flatMap((secao) => (titulo.secoesIds.includes(secao.id) && secao.origem.tipo === 'bloco' ? [secao.origem.blocoId] : []));

  return (
    <section aria-label={`Título: ${titulo.titulo}`} className="mb-8">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/80 pb-2">
        <div className="min-w-[220px] max-w-[420px] flex-1">
          <span className="sobretitulo block px-1">{cardapio.servicos.some((servico) => servico.id === titulo.id) ? "Serviço" : "Título principal"}</span>
          <CampoTexto
            className="px-1 font-titulo text-xl font-semibold"
            rotulo={`Título principal: ${titulo.titulo}`}
            valor={titulo.titulo}
            {...ligar(`momento:${titulo.id}:titulo`, (valor: string) => ({ tipo: 'definirMomento', momentoId: titulo.id, campo: 'titulo', valor }))}
          />
        </div>
        <span className="text-[13px] text-fraca">{plural(titulo.secoesIds.length, 'categoria', 'categorias')}</span>
        {modo !== 'itens' && (
        <div className="ml-auto flex items-center gap-2 text-sm">
          <Checkbox
            id={idDaPagina}
            aria-label={`Página própria na proposta: ${titulo.titulo}`}
            checked={titulo.paginaPropria}
            onCheckedChange={(marcado) => executar({ tipo: 'definirPaginaPropria', momentoId: titulo.id, propria: marcado === true })}
          />
          <label htmlFor={idDaPagina} className="cursor-pointer">
            Página própria na proposta
          </label>
        </div>
        )}
      </div>

      {titulo.secoesIds.length === 0 && (
        <p className="mb-3 rounded-lg border border-dashed border-input bg-card/60 px-5 py-5 text-sm text-muted-foreground">
          {modo === 'paginas' ? 'Este título ainda não tem categorias.' : 'Este título ainda não tem categorias. Escolha o formato dele no passo 3 ou use "Adicionar categoria".'}
        </p>
      )}
      {children}

      {modo === 'paginas' ? null : adicionando ? (
        <NovaCategoria titulo={titulo} fora={blocosDoTitulo} aoFechar={() => setAdicionando(false)} />
      ) : (
        <Button variant="outline" size="sm" aria-label={`Adicionar categoria em ${titulo.titulo}`} onClick={() => setAdicionando(true)}>
          <Plus /> Adicionar categoria
        </Button>
      )}
    </section>
  );
}

/** Escolhe a categoria (da base) e quantos itens ela tem neste título. */
function NovaCategoria({ titulo, fora, aoFechar }: { titulo: Titulo; fora: readonly string[]; aoFechar: () => void }) {
  const { indice, executar } = useEditor();
  const [blocoId, setBlocoId] = useState('');
  const [quantos, setQuantos] = useState('');
  const [conferir, setConferir] = useState(false);
  const faltaCategoria = blocoId === '' ? 'Escolha a categoria' : null;
  const quantidadeErrada = quantos.trim() === '' || /^[1-9]\d*$/.test(quantos.trim()) ? null : 'Use um número inteiro a partir de 1';
  const mostrar = (texto: string | null) => (conferir ? texto : null);
  const prefixo = `nova-categoria-${titulo.id}`;

  const adicionar = () => {
    if (faltaCategoria || quantidadeErrada) {
      setConferir(true);
      return;
    }
    const quantidade = quantos.trim() === '' ? null : Number(quantos.trim());
    if (executar({ tipo: 'adicionarCategoria', momentoId: titulo.id, blocoId, quantidade }) === null) aoFechar();
  };

  const rotulo = 'text-[13px] font-medium text-muted-foreground';
  return (
    <div role="group" aria-label={`Adicionar categoria em ${titulo.titulo}`} className="rounded-lg border border-border/80 bg-muted/60 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[14rem] flex-1">
          <label htmlFor={`${prefixo}-categoria`} className={rotulo}>
            Categoria
          </label>
          <select
            id={`${prefixo}-categoria`}
            className="campo-caixa mt-1.5"
            value={blocoId}
            onChange={(evento) => setBlocoId(evento.target.value)}
            {...ligarAoMotivo(`${prefixo}-categoria-motivo`, mostrar(faltaCategoria))}
          >
            <option value="">Escolha a categoria</option>
            <OpcoesDeCategoria indice={indice} fora={fora} />
          </select>
          <Motivo id={`${prefixo}-categoria-motivo`} texto={mostrar(faltaCategoria)} />
        </div>
        <div className="w-36">
          <label htmlFor={`${prefixo}-quantos`} className={rotulo}>
            Quantos itens
          </label>
          <Input
            id={`${prefixo}-quantos`}
            className="mt-1.5"
            inputMode="numeric"
            placeholder="Sem número"
            value={quantos}
            onChange={(evento) => setQuantos(evento.target.value)}
            {...ligarAoMotivo(`${prefixo}-quantos-motivo`, mostrar(quantidadeErrada))}
          />
          <Motivo id={`${prefixo}-quantos-motivo`} texto={mostrar(quantidadeErrada)} />
        </div>
      </div>
      <p className="mt-2 text-xs text-fraca">Com o número, a categoria tem sempre essa quantidade de itens: nem mais, nem menos.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={adicionar}>
          Adicionar
        </Button>
        <Button variant="outline" size="sm" onClick={aoFechar}>
          Fechar
        </Button>
      </div>
    </div>
  );
}
