// Cadastro, edição e cópia de uma ficha técnica (prato) ou de um preparo (26/11/2026).
//
// O rascunho fica em texto (vírgula ou ponto: `lerNumero`) e vira `DadosDaFicha` só ao gravar. O resumo embaixo é a
// conta do domínio (`calcularFicha`) sobre um cadastro de passagem com a ficha em edição no lugar da gravada. Editar
// regrava a ficha INTEIRA (cad_salvar_ficha troca tudo): os campos que a tela não mostra seguem como estavam.
// "Duplicar" abre a mesma ficha como nova, no dono atual. Excluir: o preparo que está em outra ficha não sai.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AreaTexto, Campo, Grade, Secao, Texto } from '@/components/crm/Campos';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown, { type OpcaoFiltro } from '@/components/FiltroDropdown';
import { TituloComDica } from '@/components/InfoDica';
import { brl } from '@/lib/financeiro';
import { UNIDADES, type Unidade } from '@/encomendas/dominio/insumos';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { useCadastroDasFichas, useExcluirFicha, useSalvarFicha } from '@/itens/dados/fichas-consultas';
import {
  UNIDADE_DO_CUSTO, calcularFicha, categoriasDaFicha, custoPorUnidadeDeExibicao, usosDoPreparo, validarFicha,
  type CadastroDasFichas, type ComponenteDaFicha, type DadosDaFicha, type DadosDoComponente, type FichaTecnica,
  type LinhaCalculada, type TipoDeFicha,
} from '@/itens/dominio/fichas';
import { lerNumero } from '@/itens/dominio/itens';
import { LinhasDaFicha, type LinhaDoRascunho } from './linhas-da-ficha';

/** Valor da opção "Outra…" da categoria: abre o campo de texto. */
const OUTRA = '__outra';
/** O id da ficha nova (ou da cópia) no cadastro de passagem do resumo. */
const ID_DO_RASCUNHO = '__rascunho';

const TEXTOS: Record<TipoDeFicha, {
  novo: string; editar: string; criada: string; atualizada: string; excluida: string; lista: string;
}> = {
  prato: {
    novo: 'Nova ficha', editar: 'Editar ficha', // TEXTO NOVO
    criada: 'Ficha cadastrada.', atualizada: 'Ficha atualizada.', excluida: 'Ficha excluída.', // TEXTO NOVO
    lista: '/itens/fichas',
  },
  preparo: {
    novo: 'Novo preparo', editar: 'Editar preparo', // TEXTO NOVO
    criada: 'Preparo cadastrado.', atualizada: 'Preparo atualizado.', excluida: 'Preparo excluído.', // TEXTO NOVO
    lista: '/itens/preparos',
  },
};

interface Rascunho {
  nome: string;
  categoria: string; // uma da lista, OUTRA ou ''
  categoriaOutra: string;
  descricao: string;
  linhas: LinhaDoRascunho[];
  rendimento: string;
  rendimentoUnidade: Unidade;
  porcao: string;
  fator: string;
  passos: string[];
  observacoes: string;
  conferida: boolean;
  ativo: boolean;
}

let contador = 0;
const novaChave = () => `l${++contador}`;
const linhaVazia = (): LinhaDoRascunho => ({ chave: novaChave(), escolha: '', quantidade: '', unidade: '' });

const vazio = (): Rascunho => ({
  nome: '', categoria: '', categoriaOutra: '', descricao: '', linhas: [linhaVazia()], rendimento: '',
  rendimentoUnidade: 'kg', porcao: '', fator: '1', passos: [''], observacoes: '', conferida: false, ativo: true,
});

/** Número para o campo, no jeito brasileiro e sem ponto de milhar ("1234,5"). */
const paraTexto = (n: number) => n.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 6 });

function daFicha(f: FichaTecnica, componentes: readonly ComponenteDaFicha[], duplicar: boolean): Rascunho {
  const naLista = categoriasDaFicha(f.tipo).includes(f.categoria);
  const linhas = [...componentes].sort((a, b) => a.ordem - b.ordem).map((c): LinhaDoRascunho => ({
    chave: novaChave(),
    escolha: c.preparo_id ? `preparo:${c.preparo_id}` : c.item_id ? `item:${c.item_id}` : '',
    quantidade: paraTexto(c.quantidade),
    unidade: c.unidade,
  }));
  return {
    nome: duplicar ? `${f.nome} (cópia)` : f.nome, // TEXTO NOVO
    categoria: naLista ? f.categoria : f.categoria.trim() ? OUTRA : '',
    categoriaOutra: naLista ? '' : f.categoria,
    descricao: f.descricao ?? '',
    linhas: linhas.length ? linhas : [linhaVazia()],
    rendimento: paraTexto(f.rendimento_quantidade),
    rendimentoUnidade: f.rendimento_unidade,
    porcao: f.porcao_quantidade != null ? paraTexto(f.porcao_quantidade) : '',
    fator: paraTexto(f.fator_correcao),
    passos: f.passos.length ? [...f.passos] : [''],
    observacoes: f.observacoes ?? '',
    conferida: !f.estimada,
    ativo: f.ativo,
  };
}

/** Vazio = null; o que não for número vira NaN, para a validação recusar com mensagem. */
const lerCampo = (texto: string): number | null => (texto.trim() ? lerNumero(texto) ?? NaN : null);
const textoOuNulo = (texto: string): string | null => texto.trim() || null;

/** A escolha da linha em item_id / preparo_id. */
function idsDaEscolha(escolha: string): Pick<DadosDoComponente, 'item_id' | 'preparo_id'> {
  if (escolha.startsWith('item:')) return { item_id: escolha.slice(5), preparo_id: null };
  if (escolha.startsWith('preparo:')) return { item_id: null, preparo_id: escolha.slice(8) };
  return { item_id: null, preparo_id: null };
}

/** A linha sem escolha e sem quantidade é linha em branco: não grava nem conta. */
const emBranco = (l: LinhaDoRascunho) => !l.escolha && !l.quantidade.trim();

type CampoComErro = 'nome' | 'categoria' | 'rendimento' | 'porcao' | 'fator';

/** As mensagens de `validarFicha` que têm campo. As outras são das linhas e ficam embaixo delas. */
const CAMPO_DA_MENSAGEM: Record<string, CampoComErro> = {
  'Informe o nome.': 'nome',
  'O rendimento precisa ser maior que zero.': 'rendimento',
  'Informe a unidade do rendimento (g, kg, ml, L ou und).': 'rendimento',
  'A porção precisa ser maior que zero.': 'porcao',
  'O fator de correção precisa ser maior que zero.': 'fator',
};

/** Mexer no campo apaga a mensagem dele. */
const ERRO_DO_CAMPO: Partial<Record<keyof Rascunho, CampoComErro>> = {
  nome: 'nome', categoria: 'categoria', categoriaOutra: 'categoria', rendimento: 'rendimento',
  rendimentoUnidade: 'rendimento', porcao: 'porcao', fator: 'fator',
};

function Mensagem({ texto }: { texto?: string }) {
  if (!texto) return null;
  return <span className="text-[12px] font-normal text-destructive">{texto}</span>;
}

const CLASSE_DO_DROPDOWN = 'w-full px-3 text-[13.5px] font-normal';
const OPCOES_DE_UNIDADE: OpcaoFiltro[] = UNIDADES.map((u) => ({ value: u, label: u }));

/** O Intl põe um espaço sem quebra depois do R$; na tela e nos testes vale o espaço comum. */
const reais = (v: number) => brl(v).replace(/\u00a0/g, ' ');
const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

/** Por que o preparo não sai: em quantas fichas ele está (0 = o banco recusou e a conta não está à mão). */
function mensagemDoPreparoEmUso(usos: number): string {
  if (usos === 1) return 'Este preparo está em 1 ficha.'; // TEXTO NOVO
  if (usos > 1) return `Este preparo está em ${usos} fichas.`; // TEXTO NOVO
  return 'Este preparo está em alguma ficha.'; // TEXTO NOVO
}

const ehChaveEstrangeira = (e: unknown) => (e as { code?: unknown } | null)?.code === '23503';

const SEM_PRECO = <span className="font-medium text-warning">sem preço{/* TEXTO NOVO */}</span>;
const SEM_CONTA = <span className="text-muted-foreground">—</span>;

/** O par rótulo → valor do resumo. */
function Par({ rotulo, children, destaque = false }: { rotulo: string; children: ReactNode; destaque?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[11.5px] font-medium text-muted-foreground">{rotulo}</dt>
      <dd className={destaque ? 'text-lg font-bold tabular-nums text-primary' : 'text-[13.5px] font-semibold tabular-nums text-foreground'}>
        {children}
      </dd>
    </div>
  );
}

export function FormularioDaFicha({
  tipo, ficha, componentes, aberto, onFechar, duplicar = false,
}: {
  tipo: TipoDeFicha;
  /** null = ficha nova. */
  ficha: FichaTecnica | null;
  /** As linhas da `ficha` (vazio na nova). */
  componentes: readonly ComponenteDaFicha[];
  aberto: boolean;
  /** `salvaId`: o id da ficha gravada (só quando gravou). */
  onFechar: (salvaId?: string) => void;
  /** Abre a `ficha` como nova, com "(cópia)" no nome. */
  duplicar?: boolean;
}) {
  const navigate = useNavigate();
  const escopo = useProdutosEscopo();
  const { cadastro } = useCadastroDasFichas(escopo);
  const gravar = useSalvarFicha(escopo);
  // Sai da ficha assim que o banco apaga, antes de as listas novas chegarem (senão pisca "Ficha não encontrada.").
  const apagar = useExcluirFicha(escopo, () => {
    toast.success(TEXTOS[tipo].excluida);
    setConfirmarExclusao(false);
    onFechar();
    navigate(TEXTOS[tipo].lista, { replace: true });
  });
  const [f, setF] = useState<Rascunho>(vazio);
  const [erros, setErros] = useState<Partial<Record<CampoComErro, string>>>({});
  const [errosDasLinhas, setErrosDasLinhas] = useState<string[]>([]);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);

  // O rascunho nasce quando o formulário ABRE: a ficha e as linhas que chegam de novo do cache (outra referência,
  // mesmo conteúdo) não podem apagar o que já foi digitado.
  const estavaAberto = useRef(false);
  useEffect(() => {
    if (aberto && !estavaAberto.current) {
      setF(ficha ? daFicha(ficha, componentes, duplicar) : vazio());
      setErros({});
      setErrosDasLinhas([]);
    }
    estavaAberto.current = aberto;
  }, [aberto, ficha, componentes, duplicar]);

  const editando = ficha != null && !duplicar;
  const prato = tipo === 'prato';
  const textos = TEXTOS[tipo];
  // Ao editar, o dono é o DA FICHA; a nova (e a cópia) nasce no escopo (null = biblioteca).
  const dono = editando ? ficha.empresa_id : escopo.empresaId;
  const idDaFicha = editando ? ficha.id : ID_DO_RASCUNHO;

  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => {
    setF((atual) => ({ ...atual, [k]: v }));
    const campo = ERRO_DO_CAMPO[k];
    if (campo) setErros((atual) => ({ ...atual, [campo]: undefined }));
  };

  const mudarLinhas = (muda: (linhas: LinhaDoRascunho[]) => LinhaDoRascunho[]) => {
    setF((atual) => ({ ...atual, linhas: muda(atual.linhas) }));
    setErrosDasLinhas([]);
  };

  // Itens (alimentos e bebidas, sem suprimentos) e preparos do mesmo dono, nunca a própria ficha. O inativo só
  // aparece se já está escolhido numa linha.
  const escolhidas = useMemo(() => new Set(f.linhas.map((l) => l.escolha)), [f.linhas]);
  const opcoes = useMemo<OpcaoFiltro[]>(() => {
    if (!aberto || !cadastro) return [];
    const itens = [...cadastro.itens.values()]
      .filter((i) => i.tipo !== 'suprimento' && i.empresa_id === dono && (i.ativo || escolhidas.has(`item:${i.id}`)))
      .sort((a, b) => comparar(a.nome, b.nome))
      .map((i) => ({ value: `item:${i.id}`, label: i.nome, grupo: 'Itens' })); // TEXTO NOVO
    const preparos = [...cadastro.fichas.values()]
      .filter((p) => p.tipo === 'preparo' && p.empresa_id === dono && !(editando && p.id === ficha.id)
        && (p.ativo || escolhidas.has(`preparo:${p.id}`)))
      .sort((a, b) => comparar(a.nome, b.nome))
      .map((p) => ({ value: `preparo:${p.id}`, label: p.nome, grupo: 'Preparos' })); // TEXTO NOVO
    return [...itens, ...preparos];
  }, [aberto, cadastro, dono, editando, ficha, escolhidas]);

  /** A unidade que a linha ganha ao escolher: a do item, ou a do rendimento do preparo. */
  const unidadeDaEscolha = (escolha: string): Unidade | '' => {
    const { item_id, preparo_id } = idsDaEscolha(escolha);
    if (item_id) return cadastro?.itens.get(item_id)?.unidade ?? '';
    if (preparo_id) return cadastro?.fichas.get(preparo_id)?.rendimento_unidade ?? '';
    return '';
  };

  const categoria = (f.categoria === OUTRA ? f.categoriaOutra : f.categoria).trim();
  // A ficha como está digitada (os números já lidos); a gravação parte dela.
  const fichaDoRascunho = useMemo<FichaTecnica>(() => ({
    ...(ficha ?? {
      descricao: null, observacoes: null, custo_informado: null, versao: 1, origem_id: null, origem_versao: null,
      criado_em: '', atualizado_em: '',
    }),
    id: idDaFicha,
    empresa_id: dono,
    tipo,
    nome: f.nome.trim(),
    categoria,
    rendimento_quantidade: lerCampo(f.rendimento) ?? NaN,
    rendimento_unidade: f.rendimentoUnidade,
    porcao_quantidade: prato ? lerCampo(f.porcao) : (ficha?.porcao_quantidade ?? null),
    fator_correcao: prato ? (lerCampo(f.fator) ?? 1) : (ficha?.fator_correcao ?? 1),
    passos: f.passos.map((p) => p.trim()).filter(Boolean),
    estimada: !f.conferida,
    ativo: f.ativo,
  }), [ficha, idDaFicha, dono, tipo, f, categoria, prato]);

  // O cadastro de passagem: o de verdade com a ficha em edição (e as linhas dela) no lugar da gravada. Só com o
  // formulário aberto: a página monta o formulário fechado e não precisa refazer a conta a cada render.
  const cadastroDoRascunho = useMemo<CadastroDasFichas | null>(() => {
    if (!aberto || !cadastro) return null;
    const naConta = f.linhas.filter((l) => l.escolha && l.quantidade.trim());
    const linhas: ComponenteDaFicha[] = naConta.map((l, i) => ({
      id: l.chave,
      ficha_id: idDaFicha,
      ordem: i,
      ...idsDaEscolha(l.escolha),
      quantidade: lerNumero(l.quantidade) ?? NaN,
      unidade: (l.unidade || 'und') as Unidade,
    }));
    return {
      itens: cadastro.itens,
      fichas: new Map(cadastro.fichas).set(idDaFicha, fichaDoRascunho),
      componentes: new Map(cadastro.componentes).set(idDaFicha, linhas),
    };
  }, [aberto, cadastro, f.linhas, idDaFicha, fichaDoRascunho]);
  const calculo = useMemo(
    () => (cadastroDoRascunho ? calcularFicha(idDaFicha, cadastroDoRascunho) : null),
    [cadastroDoRascunho, idDaFicha],
  );
  const resultados = useMemo(
    () => new Map<string, LinhaCalculada>(calculo?.linhas.map((l) => [l.componente.id, l]) ?? []),
    [calculo],
  );
  const porUnidade = calculo ? custoPorUnidadeDeExibicao(calculo, fichaDoRascunho) : null;
  // Conta parcial (linha sem preço ou com erro) não passa por certa: o custo por unidade e por convidado não saem.
  const parcial = (calculo?.semPreco ?? 0) > 0;

  // Em quantas OUTRAS fichas este preparo entra: em uso, não sai.
  const usos = useMemo(() => {
    if (!editando || tipo !== 'preparo' || !cadastro) return 0;
    return usosDoPreparo(ficha.id, [...cadastro.componentes.values()].flat());
  }, [editando, tipo, cadastro, ficha]);

  async function salvar() {
    const dados: DadosDaFicha = {
      ...(editando ? { id: ficha.id } : {}),
      empresa_id: dono,
      tipo,
      nome: f.nome.trim(),
      categoria,
      descricao: textoOuNulo(f.descricao),
      rendimento_quantidade: fichaDoRascunho.rendimento_quantidade,
      rendimento_unidade: f.rendimentoUnidade,
      porcao_quantidade: fichaDoRascunho.porcao_quantidade,
      fator_correcao: fichaDoRascunho.fator_correcao,
      passos: fichaDoRascunho.passos,
      observacoes: textoOuNulo(f.observacoes),
      estimada: !f.conferida,
      ativo: f.ativo,
    };
    const linhas: DadosDoComponente[] = f.linhas.filter((l) => !emBranco(l)).map((l) => ({
      ...idsDaEscolha(l.escolha),
      quantidade: lerNumero(l.quantidade) ?? NaN,
      unidade: l.unidade as Unidade,
    }));

    const novos: Partial<Record<CampoComErro, string>> = {};
    const dasLinhas: string[] = [];
    if (!categoria) novos.categoria = 'Escolha a categoria.'; // TEXTO NOVO
    for (const msg of validarFicha(dados, linhas, cadastroDoRascunho ?? cadastroVazio())) {
      const campo = CAMPO_DA_MENSAGEM[msg];
      if (campo) novos[campo] ??= msg;
      else dasLinhas.push(msg);
    }
    if (Object.keys(novos).length > 0 || dasLinhas.length > 0) {
      setErros(novos);
      setErrosDasLinhas(dasLinhas);
      return;
    }

    try {
      const id = await gravar.mutateAsync({ dados, componentes: linhas });
      toast.success(editando ? textos.atualizada : textos.criada);
      onFechar(id);
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message }); // TEXTO NOVO
    }
  }

  async function excluir() {
    if (!editando) return;
    try {
      // o aviso, o fechar e a volta para a lista ficam no `aoExcluir` do useExcluirFicha
      await apagar.mutateAsync(ficha.id);
    } catch (e) {
      // O banco também recusa apagar o preparo que está em ficha (chave estrangeira): a mensagem amigável.
      if (ehChaveEstrangeira(e)) {
        toast.error(prato ? 'Esta ficha está em uso e não pode ser excluída.' : mensagemDoPreparoEmUso(usos)); // TEXTO NOVO
      }
      else toast.error('Não foi possível excluir', { description: (e as Error).message }); // TEXTO NOVO
      setConfirmarExclusao(false);
    }
  }

  const salvando = gravar.isPending;
  const excluindo = apagar.isPending;
  const naBiblioteca = escopo.isAdmin && dono == null;
  const opcoesDeCategoria: OpcaoFiltro[] = [
    ...categoriasDaFicha(tipo).map((c) => ({ value: c, label: c })),
    { value: OUTRA, label: 'Outra…' },
  ];
  const emUso = usos > 0 ? mensagemDoPreparoEmUso(usos) : null;

  return (
    <>
      <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <TituloComDica
              dica={naBiblioteca
                ? 'Entra na biblioteca da Regra 3, que todos os buffets enxergam.'
                : 'A quantidade de cada linha é a líquida, já limpa: o fator de correção do item entra na conta.' /* TEXTO NOVO */}
            >
              {editando ? textos.editar : textos.novo}
            </TituloComDica>
          </DialogHeader>

          <div className="scroll-fino -mx-1.5 max-h-[calc(100dvh-13rem)] overflow-y-auto px-1.5 py-2">
            <Secao>
              <Grade>
                <Campo label="Nome *" className="col-span-2" falta={!!erros.nome}>
                  <Texto value={f.nome} onChange={(e) => set('nome', e.target.value)} maxLength={200} autoFocus />
                  <Mensagem texto={erros.nome} />
                </Campo>
                <Campo label="Categoria *" className="col-span-2 sm:col-span-1" falta={!!erros.categoria}>
                  <FiltroDropdown
                    opcoes={opcoesDeCategoria}
                    valores={f.categoria ? [f.categoria] : []}
                    onChange={(v) => set('categoria', v[0] ?? '')}
                    rotuloTodos="Escolha"
                    title="Escolher a categoria"
                    semOpcaoTodos
                    manterEscolha
                    className={CLASSE_DO_DROPDOWN}
                  />
                  {f.categoria === OUTRA && (
                    <Texto
                      value={f.categoriaOutra}
                      onChange={(e) => set('categoriaOutra', e.target.value)}
                      placeholder="Nome da categoria"
                      maxLength={80}
                    />
                  )}
                  <Mensagem texto={erros.categoria} />
                </Campo>
                <Campo label="Descrição" className="col-span-2 sm:col-span-1">
                  <Texto value={f.descricao} onChange={(e) => set('descricao', e.target.value)} maxLength={300} />
                </Campo>
              </Grade>
            </Secao>

            <Secao titulo="O que vai na receita" /* TEXTO NOVO */>
              <LinhasDaFicha
                linhas={f.linhas}
                opcoes={opcoes}
                resultados={resultados}
                onEscolher={(i, escolha) => mudarLinhas((ls) => ls.map((l, j) => (
                  j === i ? { ...l, escolha, unidade: unidadeDaEscolha(escolha) || l.unidade } : l
                )))}
                onMudar={(i, mudanca) => mudarLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...mudanca } : l)))}
                onMover={(de, para) => mudarLinhas((ls) => {
                  if (para < 0 || para >= ls.length) return ls;
                  const nova = [...ls];
                  [nova[de], nova[para]] = [nova[para], nova[de]];
                  return nova;
                })}
                onTirar={(i) => mudarLinhas((ls) => ls.filter((_, j) => j !== i))}
                onIncluir={() => mudarLinhas((ls) => [...ls, linhaVazia()])}
              />
              {errosDasLinhas.length > 0 && (
                <ul className="grid gap-0.5">
                  {errosDasLinhas.map((msg) => <li key={msg}><Mensagem texto={msg} /></li>)}
                </ul>
              )}
            </Secao>

            <Secao titulo="Rendimento" /* TEXTO NOVO */>
              <Grade cols={3}>
                <Campo
                  label="Rendimento *" // TEXTO NOVO
                  dica="Quanto a receita rende, já pronta." // TEXTO NOVO
                  falta={!!erros.rendimento}
                >
                  <div className="flex gap-2">
                    <Texto inputMode="decimal" value={f.rendimento} onChange={(e) => set('rendimento', e.target.value)} />
                    <FiltroDropdown
                      opcoes={OPCOES_DE_UNIDADE}
                      valores={[f.rendimentoUnidade]}
                      onChange={(v) => v[0] && set('rendimentoUnidade', v[0] as Unidade)}
                      rotuloTodos="—"
                      title="Unidade do rendimento" // TEXTO NOVO
                      semOpcaoTodos
                      manterEscolha
                      className="w-[5.5rem] shrink-0 px-3 text-[13.5px] font-normal"
                    />
                  </div>
                  <Mensagem texto={erros.rendimento} />
                </Campo>
                {prato && (
                  <Campo
                    label="Porção por convidado" // TEXTO NOVO
                    dica={`Quanto cada convidado come, em ${f.rendimentoUnidade} (a unidade do rendimento).`} // TEXTO NOVO
                    falta={!!erros.porcao}
                  >
                    {/* A unidade do rendimento dentro do campo: ninguém digita 90 pensando em g com o rendimento em kg. */}
                    <div className="relative">
                      <Texto
                        inputMode="decimal"
                        value={f.porcao}
                        onChange={(e) => set('porcao', e.target.value)}
                        className="pr-11"
                      />
                      <span
                        data-sufixo
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px] text-muted-foreground"
                      >
                        {f.rendimentoUnidade}
                      </span>
                    </div>
                    <Mensagem texto={erros.porcao} />
                  </Campo>
                )}
                {prato && (
                  <Campo
                    label="Fator de correção" // TEXTO NOVO
                    dica="Folga do prato sobre o custo por convidado: 1,1 põe 10 % a mais. Vazio = 1." // TEXTO NOVO
                    falta={!!erros.fator}
                  >
                    <Texto inputMode="decimal" value={f.fator} onChange={(e) => set('fator', e.target.value)} />
                    <Mensagem texto={erros.fator} />
                  </Campo>
                )}
              </Grade>
            </Secao>

            <Secao titulo="Modo de preparo" /* TEXTO NOVO */>
              <ol className="grid gap-2">
                {f.passos.map((p, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-right text-[12.5px] tabular-nums text-muted-foreground">{i + 1}.</span>
                    <Texto
                      aria-label={`Passo ${i + 1}` /* TEXTO NOVO */}
                      value={p}
                      onChange={(e) => set('passos', f.passos.map((q, j) => (j === i ? e.target.value : q)))}
                    />
                    <Button
                      type="button" variant="ghost" size="icon"
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Tirar o passo ${i + 1}` /* TEXTO NOVO */}
                      onClick={() => set('passos', f.passos.filter((_, j) => j !== i))}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ol>
              <Button type="button" variant="outline" size="sm" className="w-fit gap-1.5" onClick={() => set('passos', [...f.passos, ''])}>
                <Plus className="h-4 w-4" />
                Passo{/* TEXTO NOVO */}
              </Button>
            </Secao>

            <Secao>
              <Campo label="Observações">
                <AreaTexto value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
              </Campo>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                  <span className="text-[13.5px] text-foreground">Ficha conferida{/* TEXTO NOVO */}</span>
                  <Switch aria-label="Ficha conferida" checked={f.conferida} onCheckedChange={(v) => set('conferida', v)} />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                  <span className="text-[13.5px] text-foreground">Ativa{/* TEXTO NOVO */}</span>
                  <Switch aria-label="Ativa" checked={f.ativo} onCheckedChange={(v) => set('ativo', v)} />
                </div>
              </div>
            </Secao>
          </div>

          {/* O resumo ao vivo: a conta do domínio sobre o que está digitado. */}
          <dl data-resumo className="grid grid-cols-2 gap-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 sm:grid-cols-3">
            <Par rotulo="Custo da receita" /* TEXTO NOVO */>
              {calculo?.total != null ? reais(calculo.total) : parcial ? SEM_PRECO : SEM_CONTA}
              {calculo?.total != null && parcial && (
                <small className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">
                  {`+ ${calculo.semPreco} sem preço` /* TEXTO NOVO */}
                </small>
              )}
            </Par>
            <Par rotulo={`Custo por ${UNIDADE_DO_CUSTO[f.rendimentoUnidade]}` /* TEXTO NOVO */}>
              {parcial ? SEM_PRECO : porUnidade ? reais(porUnidade.valor) : SEM_CONTA}
            </Par>
            {prato && (
              <Par rotulo="Custo por convidado" destaque /* TEXTO NOVO */>
                {parcial ? SEM_PRECO : calculo?.custoPorConvidado != null ? reais(calculo.custoPorConvidado) : SEM_CONTA}
              </Par>
            )}
          </dl>

          <DialogFooter className="gap-2 sm:justify-between sm:space-x-0">
            {editando ? (
              <span className="flex flex-wrap items-center gap-2">
                <Button
                  variant="ghost"
                  className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setConfirmarExclusao(true)}
                  disabled={salvando || excluindo || emUso != null}
                  title={emUso ?? undefined}
                >
                  <Trash2 className="h-4 w-4" />
                  Excluir
                </Button>
                {emUso && <span className="text-[12px] text-muted-foreground">{emUso}</span>}
              </span>
            ) : <span className="hidden sm:block" />}
            <div className="flex gap-2 sm:justify-end">
              <Button variant="ghost" className="flex-1 sm:flex-none" onClick={() => onFechar()}>Cancelar</Button>
              <Button className="flex-1 sm:flex-none" onClick={salvar} disabled={salvando || excluindo}>
                {salvando ? 'Salvando…' : 'Salvar'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {editando && (
        <ConfirmDialog
          open={confirmarExclusao}
          onOpenChange={(v) => { if (!excluindo) setConfirmarExclusao(v); }}
          title={`Excluir "${ficha.nome}"?`} // TEXTO NOVO
          description="A ficha sai da lista e não dá para desfazer." // TEXTO NOVO
          confirmLabel="Excluir"
          destrutiva
          confirmDisabled={excluindo}
          fecharAoConfirmar={false}
          onConfirm={excluir}
        />
      )}
    </>
  );
}

/** Para validar antes de o cadastro chegar: sem itens nem fichas, as linhas saem como "não encontrado". */
const cadastroVazio = (): CadastroDasFichas => ({ itens: new Map(), fichas: new Map(), componentes: new Map() });
