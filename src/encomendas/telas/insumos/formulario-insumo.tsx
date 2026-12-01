import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ComponentProps, type FormEvent } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { invalidarEstoque } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { lerNumero } from '@/encomendas/dominio/dinheiro';
import {
  avisoNaUnidade,
  estoqueMinimoPeloAviso,
  gruposDeInsumos,
  mesmaGrandeza,
  UNIDADES,
  unidadesDoAviso,
  validarInsumo,
  type DadosDoInsumo,
  type Insumo,
  type Unidade,
} from '@/encomendas/dominio/insumos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { mensagemDoErro } from '../estoque/estoque-regras';
import { CampoDeFiltro } from '../pedidos/campo-de-filtro';
import { ListaDeErros, RodapeDaJanela } from '../producao/janela';
import { textoDoNumero } from '../producao/janela-texto';
import { fraseDoAviso, opcional, rotuloDaCategoria } from './insumos-regras';
import { JanelaDeFormulario } from './janela-de-formulario';

/** Um campo de formulário com o nome em cima (o `Campo` da origem sobre o Label e o Input do Regra+). */
function Campo({ rotulo, ...entrada }: { rotulo: string } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} {...entrada} />
    </div>
  );
}

/**
 * "Novo Insumo": Descrição, Unidade, Preço De Compra Por Unidade (sem ele o item nasce "Sem Preço"), a Categoria
 * escolhida entre as que já existem (só organiza a lista) e o Fator De Correção, que só é perguntado aqui, na criação
 * (depois ele não é editado na tela). As regras são as do domínio (`validarInsumo`) e valem de novo no servidor.
 */
export function JanelaDoNovoInsumo({ insumos, aoFechar, aoSalvar }: { insumos: readonly Insumo[]; aoFechar(): void; aoSalvar(salvo: Insumo): void }) {
  const consultas = useQueryClient();
  const [nome, setNome] = useState('');
  const [unidade, setUnidade] = useState<Unidade | ''>('');
  const [preco, setPreco] = useState('');
  const [categoria, setCategoria] = useState('');
  const [fc, setFc] = useState('');
  const [naoUso, setNaoUso] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const idDaMarca = useId();
  const salvar = useMutation({
    mutationFn: (dados: DadosDoInsumo) => chamarRepositorio<Insumo>('insumos', 'salvar', dados),
    onSuccess: async (salvo) => {
      await invalidarEstoque(consultas);
      aoSalvar(salvo);
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const precoDeCompra = opcional(preco);
    const fator = opcional(fc);
    const dados: DadosDoInsumo = {
      nome,
      categoria,
      unidade: unidade as Unidade,
      // nas lojas, o preço é sempre o de 1 unidade
      quantidadeNaEmbalagem: 1,
      ...(precoDeCompra === undefined ? { precoPorEmbalagem: 0, semPreco: true } : { precoPorEmbalagem: precoDeCompra }),
      ...(fator !== undefined ? { fc: fator } : {}),
      alertaQuando: 'atingir',
      ...(naoUso ? { naoUso: true as const } : {}),
    };
    const recusas = validarInsumo(dados, insumos).map((m) => emFrase(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDoErro(salvar.error, 'Não foi possível salvar o insumo.')] : [];
  return (
    <JanelaDeFormulario titulo="Novo insumo" aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <Campo rotulo="Descrição" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <CampoDeFiltro
          rotulo="Unidade"
          rotuloTodos="Escolha"
          valores={unidade ? [unidade] : []}
          onChange={(v) => setUnidade((v[0] as Unidade | undefined) ?? '')}
          opcoes={UNIDADES.map((u) => ({ value: u, label: u }))}
        />
        <Campo rotulo="Preço de compra por unidade (R$) (opcional)" inputMode="decimal" autoComplete="off" value={preco} onChange={(e) => setPreco(e.target.value)} />
        <CampoDeFiltro
          rotulo="Categoria (opcional)"
          rotuloTodos="Sem categoria"
          valores={categoria ? [categoria] : []}
          onChange={(v) => setCategoria(v[0] ?? '')}
          opcoes={gruposDeInsumos(insumos)
            .filter((g) => g.chave)
            .map((g) => ({ value: g.nome, label: rotuloDaCategoria(g.nome) }))}
        />
        <Campo rotulo="Fator de correção (opcional)" inputMode="decimal" autoComplete="off" value={fc} onChange={(e) => setFc(e.target.value)} />
        {/* "Não uso" (pedido da dona de 03/11/2026): o item não entra sozinho na lista de compras */}
        <div className="flex items-center gap-2">
          <Checkbox id={idDaMarca} checked={naoUso} onCheckedChange={(marcado) => setNaoUso(marcado === true)} />
          <Label htmlFor={idDaMarca} className="cursor-pointer">
            Não uso
          </Label>
        </div>
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </JanelaDeFormulario>
  );
}

/**
 * O aviso do estoque, sempre opcional (desligado de início): a chave "Avisar quando Estiver Acabando" e, ligada, a
 * quantidade que pode restar, numa unidade da mesma medida do insumo (g ou kg, ml ou L, und). O aviso vale quando o
 * saldo fica nessa quantidade ou menos: ela é guardada já convertida para a unidade do insumo (`estoqueMinimo`, no modo
 * 'atingir'), e a unidade escolhida fica só para mostrar (`unidadeDoAviso`). Desligar um aviso guardado grava na hora;
 * ligar só grava em "Salvar Aviso".
 */
export function AvisoDoEstoque({ insumo: i }: { insumo: Insumo }) {
  const consultas = useQueryClient();
  const id = useId();
  const atual = avisoNaUnidade(i);
  const [ligado, setLigado] = useState(atual !== null);
  const [quantidade, setQuantidade] = useState(textoDoNumero(atual?.quantidade));
  const [unidade, setUnidade] = useState<Unidade>(atual?.unidade ?? i.unidade);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const salvar = useMutation({
    mutationFn: (dados: DadosDoInsumo) => chamarRepositorio<Insumo>('insumos', 'salvar', dados),
    onSuccess: () => invalidarEstoque(consultas),
    onError: (e) => setErro(mensagemDoErro(e, 'Não foi possível salvar o aviso.')),
  });
  const unidades = unidadesDoAviso(i);
  // a unidade do insumo mudou de medida (kg por und): o aviso passa a ser escrito na unidade nova
  const unidadeDoCampo = mesmaGrandeza(unidade, i.unidade) ? unidade : i.unidade;

  function gravar(aviso: { quantidade: number; unidade: Unidade } | null) {
    const { estoqueMinimo: _antigo, unidadeDoAviso: _unidade, ...resto } = i;
    setErro('');
    setSucesso('');
    const novo = aviso ? { estoqueMinimo: estoqueMinimoPeloAviso(aviso.quantidade, aviso.unidade, i.unidade), unidadeDoAviso: aviso.unidade } : {};
    salvar.mutate({ ...resto, ...novo, alertaQuando: 'atingir' }, { onSuccess: () => setSucesso(aviso ? 'Aviso salvo.' : 'Aviso desligado.') });
  }
  function alternar() {
    if (salvar.isPending) return;
    setErro('');
    setSucesso('');
    if (!ligado) return setLigado(true);
    setLigado(false);
    if (atual) gravar(null);
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const n = lerNumero(quantidade);
    if (n === null || !(n > 0)) return setErro('Informe quanto pode restar, como 2.');
    gravar({ quantidade: n, unidade: unidadeDoCampo });
  }
  const previa = lerNumero(quantidade);

  return (
    <div data-aviso-do-estoque className="grid gap-3 rounded-lg border border-border/70 bg-muted/30 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p id={`${id}-titulo`} className="text-[14px] font-semibold leading-snug">
          Avisar quando estiver acabando
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={ligado}
          aria-labelledby={`${id}-titulo`}
          onClick={alternar}
          disabled={salvar.isPending}
          className={cn(
            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60',
            ligado ? 'bg-primary' : 'bg-input',
          )}
        >
          <span aria-hidden className={cn('h-5 w-5 rounded-full bg-card shadow-sm transition-transform', ligado ? 'translate-x-[1.375rem]' : 'translate-x-0.5')} />
        </button>
      </div>
      {ligado && (
        <form onSubmit={enviar} noValidate className="grid gap-2">
          <label htmlFor={`${id}-quantidade`} className="text-[13px] font-medium text-muted-foreground">
            Avisar quando restarem
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={`${id}-quantidade`}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={erro ? true : undefined}
              className="h-10 w-28 text-right tabular-nums"
              value={quantidade}
              onChange={(e) => {
                setQuantidade(e.target.value);
                setErro('');
                setSucesso('');
              }}
            />
            {unidades.length > 1 ? (
              <FiltroDropdown
                ariaLabel="Unidade do aviso"
                manterEscolha
                semOpcaoTodos
                className="w-[5.5rem]"
                rotuloTodos="Escolha"
                valores={[unidadeDoCampo]}
                onChange={(v) => {
                  if (!v[0]) return;
                  setUnidade(v[0] as Unidade);
                  setSucesso('');
                }}
                opcoes={unidades.map(({ unidade: u, rotulo }) => ({ value: u, label: rotulo }))}
              />
            ) : (
              <span className="text-[14px] text-muted-foreground">{unidades[0]?.rotulo ?? i.unidade}</span>
            )}
            <Button type="submit" variant="outline" size="sm" className="ml-auto" disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando…' : 'Salvar aviso'}
            </Button>
          </div>
          {previa !== null && previa > 0 && <p className="text-[13px] tabular-nums text-muted-foreground">{fraseDoAviso(previa, unidadeDoCampo)}</p>}
        </form>
      )}
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
      {sucesso && (
        <p role="status" className="text-[13px] font-medium text-success">
          {sucesso}
        </p>
      )}
    </div>
  );
}
