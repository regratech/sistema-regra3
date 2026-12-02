/**
 * "Importar planilha" (pedido da dona de 26/10/2026): a mesma janela nas páginas Insumos (com a aba Estoque, onde o saldo
 * dos insumos vive), Receitas e Produtos. Baixar o modelo → escolher o arquivo (.xlsx, ou .csv de uma aba) → a prévia,
 * linha a linha, em "Novos", "Atualizar", "Com erro" e "Sem mudança" → nada é gravado até "Confirmar importação" → o
 * resumo, com os recusados para copiar ou baixar. Esta janela só carrega ao abrir (`botao-importar-planilha.tsx`), e a
 * leitura do .xlsx (biblioteca grande) só ao escolher o arquivo ou baixar o modelo.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ChevronDown, Download, Upload } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMeuPerfil } from '@/hooks/use-meu-perfil';
import { invalidarEstoque, useInsumos, usePreparos, useProdutos, useReceitas } from '@/encomendas/dados/consultas-da-producao';
import { useCategorias } from '@/encomendas/dados/consultas-dos-produtos';
import { useMovimentacoes } from '@/encomendas/dados/consultas-do-estoque';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import {
  ABAS_DO_MODELO,
  codigoDoArquivo,
  lerCsv,
  rotuloDasLinhas,
  textoDosRecusados,
  type AbaDoModelo,
  type LinhaDaPrevia,
  type Previa,
  type ResumoDaImportacao,
  type SituacaoDaLinha,
  type TipoDeImportacao,
} from '@/encomendas/dominio/importacao';
import { chavesDasMovimentacoes, previaDoEstoque } from '@/encomendas/dominio/importacao-estoque';
import { previaDosInsumos } from '@/encomendas/dominio/importacao-insumos';
import { previaDosProdutos } from '@/encomendas/dominio/importacao-produtos';
import { previaDasReceitas } from '@/encomendas/dominio/importacao-receitas';
import { categoriasDosInsumos } from '@/encomendas/dominio/insumos';
import { numeroBR } from '@/encomendas/dominio/dinheiro';
import { cn } from '@/lib/utils';
import type { LeituraDaPlanilha } from '@/encomendas/lib/planilha-de-importacao';
import { Alerta } from '../pedidos/alerta';
import { Janela } from '../producao/janela';
import { mensagemDoErro } from '../estoque/estoque-regras';
import { baixar, lerBytes, LINHAS_POR_VEZ, NOME_DO_TIPO, type Leitura } from './importar-regras';

const carregarPlanilha = () => import('@/encomendas/lib/planilha-de-importacao');

export function JanelaDeImportacao({ tipos, aoFechar }: { tipos: TipoDeImportacao[]; aoFechar(): void }) {
  const id = useId();
  const consultas = useQueryClient();
  const [tipo, setTipo] = useState<TipoDeImportacao>(tipos[0]);
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [erroDaLeitura, setErroDaLeitura] = useState('');
  const [lendo, setLendo] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [resumo, setResumo] = useState<ResumoDaImportacao | null>(null);
  const [responsavelDigitado, setResponsavelDigitado] = useState('');
  // quem entrou: o nome do perfil do Regra+ (o `useNomeDoAdm` da origem); sem nome, o digitado é a reserva
  const { nome, carregando: lendoOPerfil } = useMeuPerfil();
  const nomeDaSessao = nome.trim() || undefined;

  const insumos = useInsumos();
  const preparos = usePreparos();
  const receitas = useReceitas();
  const produtos = useProdutos();
  // as categorias da vitrine do buffet (04/11/2026): a prévia confere produtos e receitas nelas, e o modelo as lista
  const categorias = useCategorias();
  const movimentacoes = useMovimentacoes(undefined, tipo === 'estoque');

  const aba: AbaDoModelo = tipo;
  const lida = leitura?.abas[aba];
  const passos = leitura?.abas.passos;
  const faltaAba = !!leitura && !lida;
  const faltando = [...(lida?.faltando ?? []), ...(tipo === 'receitas' ? (passos?.faltando ?? []).map((c) => `${c} (passo a passo)`) : [])];

  // a prévia, com as mesmas regras que o servidor roda de novo ao aplicar
  const previa = useMemo((): Previa | null => {
    if (!leitura || !lida || faltando.length) return null;
    if (tipo === 'insumos') {
      if (!insumos.data || !receitas.data || !produtos.data) return null;
      return previaDosInsumos(lida.linhas, { insumos: insumos.data, receitas: receitas.data, produtos: produtos.data });
    }
    if (tipo === 'estoque') {
      if (!insumos.data || !movimentacoes.data) return null;
      return previaDoEstoque(lida.linhas, leitura.codigo, { insumos: insumos.data, chavesLancadas: chavesDasMovimentacoes(movimentacoes.data) });
    }
    if (tipo === 'receitas') {
      if (!insumos.data || !preparos.data || !receitas.data || !categorias.data) return null;
      return previaDasReceitas(lida.linhas, passos?.linhas ?? [], { insumos: insumos.data, preparos: preparos.data, receitas: receitas.data }, categorias.data);
    }
    if (!produtos.data || !receitas.data || !categorias.data) return null;
    return previaDosProdutos(lida.linhas, { produtos: produtos.data, receitas: receitas.data, categorias: categorias.data });
  }, [leitura, lida, passos, faltando.length, tipo, insumos.data, preparos.data, receitas.data, produtos.data, movimentacoes.data, categorias.data]);

  const grupos = useMemo(() => {
    const por = (s: SituacaoDaLinha) => previa?.itens.filter((i) => i.situacao === s) ?? [];
    return { novo: por('novo'), atualizar: por('atualizar'), erro: por('erro'), igual: por('igual') };
  }, [previa]);
  const aplicaveis = grupos.novo.length + grupos.atualizar.length;
  const responsavel = (nomeDaSessao ?? responsavelDigitado).trim();
  const pedeResponsavel = tipo === 'estoque' && !nomeDaSessao && !lendoOPerfil;

  const importar = useMutation({
    mutationFn: async (): Promise<ResumoDaImportacao> => {
      const linhas = lida?.linhas ?? [];
      if (tipo === 'insumos') return chamarRepositorio<ResumoDaImportacao>('importacao', 'aplicarInsumos', { linhas });
      if (tipo === 'estoque') return chamarRepositorio<ResumoDaImportacao>('importacao', 'aplicarEstoque', { arquivo: leitura!.codigo, linhas, responsavel });
      if (tipo === 'receitas') return chamarRepositorio<ResumoDaImportacao>('importacao', 'aplicarReceitas', { linhas, passos: passos?.linhas ?? [] });
      return chamarRepositorio<ResumoDaImportacao>('importacao', 'aplicarProdutos', { linhas });
    },
    onSuccess: async (feito) => {
      setResumo(feito);
      await invalidarEstoque(consultas);
    },
  });

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setErroDaLeitura('');
    setLeitura(null);
    setResumo(null);
    importar.reset();
    setLendo(true);
    try {
      const bytes = await lerBytes(arquivo);
      const codigo = codigoDoArquivo(bytes);
      let abas: LeituraDaPlanilha;
      if (/\.csv$/i.test(arquivo.name)) abas = { [aba]: lerCsv(aba, new TextDecoder('utf-8').decode(bytes)) };
      else if (/\.xlsx$/i.test(arquivo.name)) abas = await (await carregarPlanilha()).lerPlanilha(bytes.slice().buffer as ArrayBuffer);
      else throw new Error('Escolha o arquivo do modelo (.xlsx) ou um .csv de uma aba.');
      setLeitura({ nome: arquivo.name, codigo, abas });
    } catch (erro) {
      setErroDaLeitura(mensagemDoErro(erro, 'Não foi possível ler o arquivo.'));
    } finally {
      setLendo(false);
    }
  }

  async function baixarModelo() {
    setGerando(true);
    setErroDaLeitura('');
    try {
      const { gerarModelo, NOME_DO_MODELO } = await carregarPlanilha();
      const categoriasDosProdutos = categorias.data ?? (await chamarRepositorio<string[]>('categorias', 'listar'));
      const bytes = await gerarModelo({ categoriasDosInsumos: categoriasDosInsumos(insumos.data ?? []), categoriasDosProdutos });
      baixar(bytes, NOME_DO_MODELO, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (erro) {
      setErroDaLeitura(mensagemDoErro(erro, 'Não foi possível gerar o modelo.'));
    } finally {
      setGerando(false);
    }
  }

  function trocarTipo(novo: TipoDeImportacao) {
    setTipo(novo);
    setResumo(null);
    importar.reset();
  }

  return (
    <Janela titulo="Importar planilha" aoFechar={aoFechar} larga>
      <div className="grid gap-4 px-6 pb-0 pt-4">
        {tipos.length > 1 && (
          <div role="group" aria-label="O que importar" className="inline-flex max-w-full flex-wrap gap-1 justify-self-start rounded-lg border border-border/80 bg-card p-1">
            {tipos.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tipo === t}
                onClick={() => trocarTipo(t)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  tipo === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {NOME_DO_TIPO[t]}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={baixarModelo} disabled={gerando}>
            <Download aria-hidden />
            {gerando ? 'Gerando o modelo…' : 'Baixar modelo'}
          </Button>
          <Label htmlFor={`${id}-arquivo`} className={cn('inline-flex h-8 cursor-pointer items-center gap-2 rounded-md bg-primary px-3 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90', lendo && 'opacity-60')}>
            <Upload aria-hidden className="h-4 w-4" />
            {leitura ? 'Escolher outro arquivo' : 'Escolher arquivo'}
          </Label>
          <input
            id={`${id}-arquivo`}
            aria-label="Arquivo da planilha"
            type="file"
            accept=".xlsx,.csv"
            className="sr-only"
            disabled={lendo}
            onChange={(e) => {
              void escolherArquivo(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {leitura && <span className="min-w-0 truncate text-[13px] text-muted-foreground">{leitura.nome}</span>}
        </div>
        <p className="text-[13px] text-muted-foreground">
          {tipo === 'estoque'
            ? 'Cada linha é uma contagem: a quantidade contada vira o saldo do insumo, por um ajuste.'
            : 'Num item que já existe, só as células preenchidas mudam. Nada é gravado antes de confirmar.'}
        </p>

        {lendo && <p role="status" className="text-sm text-muted-foreground">Lendo o arquivo…</p>}
        {erroDaLeitura && <Alerta className="mb-0">{erroDaLeitura}</Alerta>}
        {faltaAba && <Alerta className="mb-0">A aba &quot;{ABAS_DO_MODELO[aba].nome}&quot; não está no arquivo.</Alerta>}
        {faltando.length > 0 && <Alerta className="mb-0">Faltam colunas na aba &quot;{ABAS_DO_MODELO[aba].nome}&quot;: {faltando.join(', ')}.</Alerta>}
        {previa?.erro && <Alerta className="mb-0">{previa.erro}</Alerta>}
        {leitura && lida && !faltando.length && !previa && !erroDaLeitura && <p role="status" className="text-sm text-muted-foreground">Preparando a prévia…</p>}

        {resumo ? (
          <Resumo resumo={resumo} />
        ) : (
          previa &&
          !previa.erro && (
            <section aria-label="Prévia" className="grid gap-3">
              <p aria-label="Contagem da prévia" className="tabular-nums text-[13px] text-muted-foreground">
                {numeroBR(grupos.novo.length, 0)} {grupos.novo.length === 1 ? 'novo' : 'novos'}, {numeroBR(grupos.atualizar.length, 0)} para atualizar, {numeroBR(grupos.erro.length, 0)} com erro e{' '}
                {numeroBR(grupos.igual.length, 0)} sem mudança
                {previa.ignoradas > 0 && `. ${numeroBR(previa.ignoradas, 0)} ${previa.ignoradas === 1 ? 'linha de exemplo ou vazia ignorada' : 'linhas de exemplo ou vazias ignoradas'}`}.
              </p>
              {!previa.itens.length && <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Nenhuma linha para importar nesta aba.</p>}
              <GrupoDaPrevia titulo="Novos" itens={grupos.novo} />
              <GrupoDaPrevia titulo="Atualizar" itens={grupos.atualizar} />
              <GrupoDaPrevia titulo="Com erro" itens={grupos.erro} tom="erro" />
              <GrupoDaPrevia titulo="Sem mudança" itens={grupos.igual} fechado />
            </section>
          )
        )}

        {pedeResponsavel && previa && !resumo && aplicaveis > 0 && (
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-responsavel`}>Quem fez a contagem</Label>
            <Input id={`${id}-responsavel`} value={responsavelDigitado} onChange={(e) => setResponsavelDigitado(e.target.value)} />
          </div>
        )}
        {importar.isError && <Alerta className="mb-0">{mensagemDoErro(importar.error, 'Não foi possível importar. Tente novamente.')}</Alerta>}
      </div>

      <div className="sticky bottom-0 z-10 mt-4 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
        {resumo ? (
          <Button onClick={aoFechar}>Concluir</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button disabled={!previa || aplicaveis === 0 || importar.isPending || (pedeResponsavel && !responsavel)} onClick={() => importar.mutate()}>
              {importar.isPending ? 'Importando…' : `Confirmar importação${aplicaveis ? ` (${numeroBR(aplicaveis, 0)})` : ''}`}
            </Button>
          </>
        )}
      </div>
    </Janela>
  );
}

/** Um grupo da prévia, com as linhas aos poucos ("Mostrar mais"). `fechado`: começa recolhido. */
function GrupoDaPrevia({ titulo, itens, tom, fechado }: { titulo: string; itens: LinhaDaPrevia[]; tom?: 'erro'; fechado?: boolean }) {
  const [quantas, setQuantas] = useState(LINHAS_POR_VEZ);
  const [aberto, setAberto] = useState(!fechado);
  if (!itens.length) return null;
  const visiveis = itens.slice(0, quantas);
  return (
    <section aria-label={titulo} className={cn('rounded-lg border border-border bg-card overflow-hidden', tom === 'erro' && 'border-destructive/30')}>
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className={cn('text-[14px] font-semibold', tom === 'erro' && 'text-destructive')}>
          {titulo} <span className="tabular-nums font-normal text-muted-foreground">({numeroBR(itens.length, 0)})</span>
        </span>
        <ChevronDown aria-hidden className={cn('h-4 w-4 text-muted-foreground transition-transform', aberto && 'rotate-180')} />
      </button>
      {aberto && (
        <>
          <ul className="border-t border-border/60">
            {visiveis.map((i) => (
              <ItemDaPrevia key={`${i.linhas.join('-')}-${i.nome}`} item={i} />
            ))}
          </ul>
          {itens.length > visiveis.length && (
            <div className="border-t border-border/60 px-4 py-2">
              <Button variant="ghost" size="sm" onClick={() => setQuantas(quantas + LINHAS_POR_VEZ)}>
                Mostrar mais ({numeroBR(itens.length - visiveis.length, 0)} restantes)
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ItemDaPrevia({ item }: { item: LinhaDaPrevia }) {
  return (
    <li data-situacao={item.situacao} className="grid min-w-0 gap-1 break-words border-b border-border/50 px-4 py-2.5 text-[13.5px] last:border-b-0">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium">{item.nome}</span>
        <span className="tabular-nums text-[12px] text-muted-foreground">{rotuloDasLinhas(item.linhas)}</span>
      </p>
      {item.mudancas.length > 0 && (
        <ul className="grid gap-0.5 text-[12.5px] text-muted-foreground">
          {item.mudancas.map((m) => (
            <li key={m.campo}>
              <Mudanca campo={m.campo}>
                {m.antes ? (
                  <>
                    <span className="line-through decoration-muted-foreground/60">{m.antes}</span> → <span className="text-foreground">{m.depois || '(vazio)'}</span>
                  </>
                ) : (
                  <span className="text-foreground">{m.depois}</span>
                )}
              </Mudanca>
            </li>
          ))}
        </ul>
      )}
      {item.avisos.map((a) => (
        <p key={a} className="flex items-start gap-1.5 text-[12.5px] text-foreground">
          <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
          {a}
        </p>
      ))}
      {item.erros.map((e) => (
        <p key={e} className="text-[12.5px] text-destructive">
          {e}
        </p>
      ))}
    </li>
  );
}

const Mudanca = ({ campo, children }: { campo: string; children: ReactNode }) => (
  <>
    <span className="font-medium">{campo}:</span> {children}
  </>
);

/** O que a importação fez, e os recusados para copiar ou baixar. */
function Resumo({ resumo }: { resumo: ResumoDaImportacao }) {
  const [copiado, setCopiado] = useState(false);
  const texto = textoDosRecusados(resumo);
  const numeros: [string, number][] = [
    ['Criados', resumo.criados],
    ['Atualizados', resumo.atualizados],
    ['Sem mudança', resumo.semMudanca],
    ['Recusados', resumo.recusados.length],
  ];
  return (
    <section aria-label="Resumo da importação" className="grid gap-3">
      <p role="status" className="rounded-md border border-success/20 bg-success/10 px-4 py-2.5 text-sm font-medium text-success">
        Importação concluída.
      </p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {numeros.map(([rotulo, n]) => (
          <div key={rotulo} className="rounded-lg border border-border bg-card px-3 py-2">
            <dt className="text-[12px] text-muted-foreground">{rotulo}</dt>
            <dd className="tabular-nums text-lg font-semibold">{numeroBR(n, 0)}</dd>
          </div>
        ))}
      </dl>
      {resumo.recusados.length > 0 && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto text-[14px] font-semibold">Linhas recusadas</h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void navigator.clipboard?.writeText(texto).then(
                  () => setCopiado(true),
                  () => setCopiado(false),
                )
              }
            >
              {copiado ? 'Copiado' : 'Copiar erros'}
            </Button>
            {/* Regra+: o BOM (U+FEFF) escrito como \ufeff, porque o lint recusa o caractere solto; o texto baixado é o mesmo */}
            <Button variant="outline" size="sm" onClick={() => baixar(`\ufeff${texto}\n`, `erros-da-importacao-${resumo.tipo}.txt`, 'text/plain;charset=utf-8')}>
              Baixar erros
            </Button>
          </div>
          <ul aria-label="Linhas recusadas" className="rounded-lg border border-border bg-card max-h-72 overflow-y-auto text-[13px]">
            {resumo.recusados.map((r) => (
              <li key={`${r.linhas.join('-')}-${r.nome}`} className="border-b border-border/50 px-4 py-2 last:border-b-0">
                <span className="font-medium">{r.nome}</span> <span className="tabular-nums text-[12px] text-muted-foreground">{rotuloDasLinhas(r.linhas)}</span>
                <span className="block text-destructive">{r.erros.join(' ')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
