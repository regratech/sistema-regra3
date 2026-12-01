// Cadastro e edição de um item comprado (alimento, bebida ou suprimento).
//
// O preço guardado é o da EMBALAGEM; o preço por unidade sai da conta com a
// quantidade. No buffet, digitar outro preço (ou trocar a embalagem ou a
// unidade) num item com preço de base apaga a fonte e a data: o preço passa a
// ser do buffet. Na biblioteca (admin), preço
// novo ou mudado é o preço de base da Regra 3, com a data de hoje. Campo de
// texto vazio grava null, nunca ''.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AreaTexto, Campo, Grade, Secao, Texto } from '@/components/crm/Campos';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import { TituloComDica } from '@/components/InfoDica';
import { UNIDADES, type Unidade } from '@/encomendas/dominio/insumos';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { useSalvarItem } from '@/itens/dados/consultas';
import { excluirItem } from '@/itens/dados/store';
import {
  categoriasDoTipo, lerNumero, validarItem, type DadosDoItem, type ItemComprado, type TipoDeItem,
} from '@/itens/dominio/itens';

/** Valor da opção "Outra…" da categoria: abre o campo de texto. */
const OUTRA = '__outra';

const NOME_DO_TIPO: Record<TipoDeItem, { novo: string; editar: string }> = {
  alimento: { novo: 'Novo alimento', editar: 'Editar alimento' }, // TEXTO NOVO
  bebida: { novo: 'Nova bebida', editar: 'Editar bebida' }, // TEXTO NOVO
  suprimento: { novo: 'Novo suprimento', editar: 'Editar suprimento' }, // TEXTO NOVO
};

interface Rascunho {
  nome: string;
  codigo: string;
  categoria: string; // uma da lista, OUTRA ou ''
  categoriaOutra: string;
  subcategoria: string;
  unidade: Unidade | '';
  fc: string;
  tipo_embalagem: string;
  quantidade: string;
  preco: string;
  marca: string;
  codigo_barras: string;
  observacoes: string;
  ativo: boolean;
}

const VAZIO: Rascunho = {
  nome: '', codigo: '', categoria: '', categoriaOutra: '', subcategoria: '', unidade: '', fc: '',
  tipo_embalagem: '', quantidade: '', preco: '', marca: '', codigo_barras: '', observacoes: '', ativo: true,
};

/** Número para o campo, no jeito brasileiro e sem ponto de milhar ("1234,5"). */
const paraTexto = (n: number, minimo = 0) =>
  n.toLocaleString('pt-BR', { useGrouping: false, minimumFractionDigits: minimo, maximumFractionDigits: 6 });

function doItem(i: ItemComprado): Rascunho {
  const naLista = categoriasDoTipo(i.tipo).includes(i.categoria);
  return {
    nome: i.nome,
    codigo: i.codigo ?? '',
    categoria: naLista ? i.categoria : i.categoria.trim() ? OUTRA : '',
    categoriaOutra: naLista ? '' : i.categoria,
    subcategoria: i.subcategoria ?? '',
    unidade: i.unidade,
    fc: i.fc != null ? paraTexto(i.fc) : '',
    tipo_embalagem: i.tipo_embalagem ?? '',
    quantidade: paraTexto(i.quantidade_embalagem),
    preco: i.preco_embalagem != null ? paraTexto(i.preco_embalagem, 2) : '',
    marca: i.marca ?? '',
    codigo_barras: i.codigo_barras ?? '',
    observacoes: i.observacoes ?? '',
    ativo: i.ativo,
  };
}

/** Vazio = null; o que não for número vira NaN, para a validação recusar com mensagem. */
const lerCampo = (texto: string): number | null => (texto.trim() ? lerNumero(texto) ?? NaN : null);
const textoOuNulo = (texto: string): string | null => texto.trim() || null;

/** A data de hoje no fuso de quem usa (AAAA-MM-DD), não a do UTC. */
function hojeLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * De onde vem o preço gravado.
 *   sem preço                     → fonte e data nulas;
 *   preço igual ao que estava     → fonte e data como estavam (no buffet, também a embalagem e a unidade);
 *   novo ou mudou, na biblioteca  → é o preço de base da Regra 3, com a data de hoje;
 *   novo ou mudou, no buffet      → é preço do buffet: fonte e data nulas.
 */
function origemDoPreco({ preco, mudou, daBiblioteca, atual }: {
  preco: number | null;
  mudou: boolean;
  daBiblioteca: boolean;
  atual: ItemComprado | null;
}): Pick<DadosDoItem, 'preco_base_fonte' | 'preco_base_data'> {
  if (preco == null) return { preco_base_fonte: null, preco_base_data: null };
  if (!mudou && atual) return { preco_base_fonte: atual.preco_base_fonte, preco_base_data: atual.preco_base_data };
  if (daBiblioteca) return { preco_base_fonte: 'Regra 3', preco_base_data: hojeLocal() };
  return { preco_base_fonte: null, preco_base_data: null };
}

type CampoComErro = 'nome' | 'categoria' | 'unidade' | 'fc' | 'quantidade' | 'preco' | 'geral';

/** As mensagens de `validarItem`, cada uma no campo dela. A que não estiver aqui vai para o rodapé. */
const CAMPO_DA_MENSAGEM: Record<string, CampoComErro> = {
  'Informe o nome.': 'nome',
  'A quantidade na embalagem precisa ser maior que zero.': 'quantidade',
  'O preço precisa ser maior que zero.': 'preco',
  'Suprimento não tem fator de correção.': 'fc',
  'O fator de correção precisa ser maior que zero.': 'fc',
};

/** Mexer no campo apaga a mensagem dele. */
const ERRO_DO_CAMPO: Partial<Record<keyof Rascunho, CampoComErro>> = {
  nome: 'nome', categoria: 'categoria', categoriaOutra: 'categoria', unidade: 'unidade',
  fc: 'fc', quantidade: 'quantidade', preco: 'preco',
};

function Mensagem({ texto }: { texto?: string }) {
  if (!texto) return null;
  return <span className="text-[12px] font-normal text-destructive">{texto}</span>;
}

const CLASSE_DO_DROPDOWN = 'w-full px-3 text-[13.5px] font-normal';

/**
 * O banco recusa apagar item que está em ficha (chave estrangeira, 23503): a tela diz em quantas,
 * nunca a mensagem crua. Sem a conta à mão (fichas ainda carregando), fica "alguma".
 */
function mensagemDoItemEmUso(usos: number): string {
  if (usos === 1) return 'Este item está em 1 ficha. Tire ele da ficha antes de excluir.'; // TEXTO NOVO
  if (usos > 1) return `Este item está em ${usos} fichas. Tire ele das fichas antes de excluir.`; // TEXTO NOVO
  return 'Este item está em alguma ficha. Tire ele das fichas antes de excluir.'; // TEXTO NOVO
}

const ehChaveEstrangeira = (e: unknown) => (e as { code?: unknown } | null)?.code === '23503';

export function FormularioDoItem({
  tipo, item, aberto, onFechar, usos = 0,
}: {
  tipo: TipoDeItem;
  /** null = item novo. */
  item: ItemComprado | null;
  aberto: boolean;
  onFechar: () => void;
  /** Em quantas fichas o item entra: é o número da mensagem quando o banco recusa a exclusão. */
  usos?: number;
}) {
  const qc = useQueryClient();
  const escopo = useProdutosEscopo();
  const gravar = useSalvarItem(escopo, tipo);
  const [f, setF] = useState<Rascunho>(VAZIO);
  const [erros, setErros] = useState<Partial<Record<CampoComErro, string>>>({});
  const [precoTocado, setPrecoTocado] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setF(item ? doItem(item) : VAZIO);
    setErros({});
    setPrecoTocado(false);
  }, [aberto, item]);

  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => {
    setF((atual) => ({ ...atual, [k]: v }));
    const campo = ERRO_DO_CAMPO[k];
    if (campo) setErros((atual) => ({ ...atual, [campo]: undefined, geral: undefined }));
  };

  const comFc = tipo !== 'suprimento';
  const nomes = NOME_DO_TIPO[tipo];
  const titulo = item ? nomes.editar : nomes.novo;
  const naBiblioteca = !item && escopo.isAdmin;
  // O aviso de que o preço deixa de ser o de base só vale no buffet.
  const comPrecoDeBase = !!item?.preco_base_fonte && item.empresa_id != null;

  const opcoesDeCategoria = [
    ...categoriasDoTipo(tipo).map((c) => ({ value: c, label: c })),
    { value: OUTRA, label: 'Outra…' }, // TEXTO NOVO
  ];
  const opcoesDeUnidade = UNIDADES.map((u) => ({ value: u, label: u }));

  async function salvar() {
    const categoria = (f.categoria === OUTRA ? f.categoriaOutra : f.categoria).trim();
    const preco = lerCampo(f.preco);
    // Ao editar, grava no dono DO REGISTRO; o novo nasce no escopo (null = biblioteca).
    const empresaId = item ? item.empresa_id : escopo.empresaId;
    const daBiblioteca = empresaId == null;
    // No buffet, preço, embalagem e unidade andam juntos: o mesmo preço numa embalagem
    // ou unidade nova é um custo que o buffet digitou. Na biblioteca, só o preço conta.
    const embalagemMudou = !!item && !daBiblioteca && (
      lerCampo(f.quantidade) !== item.quantidade_embalagem
      || textoOuNulo(f.tipo_embalagem) !== item.tipo_embalagem
      || f.unidade !== item.unidade
    );
    const base = origemDoPreco({
      preco,
      mudou: !item || (precoTocado && preco !== item.preco_embalagem) || embalagemMudou,
      daBiblioteca,
      atual: item,
    });
    const dados: DadosDoItem = {
      ...(item ? { id: item.id } : {}),
      empresa_id: empresaId,
      tipo,
      nome: f.nome.trim(),
      codigo: textoOuNulo(f.codigo),
      categoria,
      subcategoria: textoOuNulo(f.subcategoria),
      unidade: f.unidade as Unidade,
      fc: comFc ? lerCampo(f.fc) : null,
      tipo_embalagem: textoOuNulo(f.tipo_embalagem),
      quantidade_embalagem: lerCampo(f.quantidade) ?? NaN,
      preco_embalagem: preco,
      ...base,
      marca: textoOuNulo(f.marca),
      codigo_barras: f.codigo_barras.replace(/\D/g, '') || null,
      observacoes: textoOuNulo(f.observacoes),
      ativo: f.ativo,
    };

    const novos: Partial<Record<CampoComErro, string>> = {};
    if (!categoria) novos.categoria = 'Escolha a categoria.'; // TEXTO NOVO
    if (!f.unidade) novos.unidade = 'Escolha a unidade.'; // TEXTO NOVO
    for (const msg of validarItem(dados)) {
      const campo = CAMPO_DA_MENSAGEM[msg] ?? 'geral';
      novos[campo] ??= msg;
    }
    if (Object.keys(novos).length > 0) { setErros(novos); return; }

    try {
      await gravar.mutateAsync(dados);
      toast.success(item ? 'Item atualizado.' : 'Item cadastrado.'); // TEXTO NOVO
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message }); // TEXTO NOVO
    }
  }

  async function excluir() {
    if (!item) return;
    setExcluindo(true);
    try {
      await excluirItem(item.id);
      await qc.invalidateQueries({ queryKey: ['itens', tipo] });
      toast.success('Item excluído.'); // TEXTO NOVO
      setConfirmarExclusao(false);
      onFechar();
    } catch (e) {
      if (ehChaveEstrangeira(e)) {
        // Tentar de novo não adianta: fecha a confirmação e diz o que fazer.
        toast.error(mensagemDoItemEmUso(usos));
        setConfirmarExclusao(false);
      } else {
        toast.error('Não foi possível excluir', { description: (e as Error).message }); // TEXTO NOVO
      }
    } finally {
      setExcluindo(false);
    }
  }

  const salvando = gravar.isPending;
  const emUnidade = f.unidade ? `em ${f.unidade}` : 'na unidade do item'; // TEXTO NOVO

  return (
    <>
      <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <TituloComDica
              dica={naBiblioteca
                ? 'Entra na biblioteca da Regra 3, que todos os buffets enxergam.' // TEXTO NOVO
                : 'O preço é o da embalagem: o preço por unidade é ele dividido pela quantidade.' /* TEXTO NOVO */}
            >
              {titulo}
            </TituloComDica>
          </DialogHeader>

          <div className="scroll-fino -mx-1.5 max-h-[calc(100dvh-13rem)] overflow-y-auto px-1.5 py-2">
            <Secao>
              <Grade>
                <Campo label="Nome *" className="col-span-2" falta={!!erros.nome}>
                  <Texto value={f.nome} onChange={(e) => set('nome', e.target.value)} maxLength={200} autoFocus />
                  <Mensagem texto={erros.nome} />
                </Campo>
                <Campo label="Código">
                  <Texto value={f.codigo} onChange={(e) => set('codigo', e.target.value)} maxLength={40} />
                </Campo>
                <Campo label="Categoria *" falta={!!erros.categoria}>
                  <FiltroDropdown
                    opcoes={opcoesDeCategoria}
                    valores={f.categoria ? [f.categoria] : []}
                    onChange={(v) => set('categoria', v[0] ?? '')}
                    rotuloTodos="Escolha" // TEXTO NOVO
                    title="Escolher a categoria" // TEXTO NOVO
                    semOpcaoTodos
                    manterEscolha
                    className={CLASSE_DO_DROPDOWN}
                  />
                  {f.categoria === OUTRA && (
                    <Texto
                      value={f.categoriaOutra}
                      onChange={(e) => set('categoriaOutra', e.target.value)}
                      placeholder="Nome da categoria" // TEXTO NOVO
                      maxLength={80}
                    />
                  )}
                  <Mensagem texto={erros.categoria} />
                </Campo>
                <Campo label="Subcategoria">
                  <Texto value={f.subcategoria} onChange={(e) => set('subcategoria', e.target.value)} maxLength={80} />
                </Campo>
                <Campo label="Unidade *" falta={!!erros.unidade}>
                  <FiltroDropdown
                    opcoes={opcoesDeUnidade}
                    valores={f.unidade ? [f.unidade] : []}
                    onChange={(v) => set('unidade', (v[0] ?? '') as Unidade | '')}
                    rotuloTodos="Escolha"
                    title="Escolher a unidade" // TEXTO NOVO
                    semOpcaoTodos
                    manterEscolha
                    className={CLASSE_DO_DROPDOWN}
                  />
                  <Mensagem texto={erros.unidade} />
                </Campo>
                {comFc && (
                  <Campo
                    label="Fator de correção"
                    dica="Quanto se compra para ter 1 de item limpo: 1 kg que rende 800 g limpos tem fator 1,25. Vazio = sem FC." // TEXTO NOVO
                    falta={!!erros.fc}
                  >
                    <Texto inputMode="decimal" value={f.fc} onChange={(e) => set('fc', e.target.value)} />
                    <Mensagem texto={erros.fc} />
                  </Campo>
                )}
                <Campo label="Tipo de embalagem">
                  <Texto
                    value={f.tipo_embalagem}
                    onChange={(e) => set('tipo_embalagem', e.target.value)}
                    placeholder="Ex.: saco, caixa, fardo" // TEXTO NOVO
                    maxLength={40}
                  />
                </Campo>
                <Campo
                  label="Quantidade na embalagem *"
                  dica={`Quanto vem na embalagem, ${emUnidade}: 20 para o saco de 20 kg.`} // TEXTO NOVO
                  falta={!!erros.quantidade}
                >
                  <Texto inputMode="decimal" value={f.quantidade} onChange={(e) => set('quantidade', e.target.value)} />
                  <Mensagem texto={erros.quantidade} />
                </Campo>
                <Campo
                  label="Preço da embalagem"
                  dica={comPrecoDeBase
                    ? 'Este é o preço de base da Regra 3. Digitando outro, o preço passa a ser do buffet.' // TEXTO NOVO
                    : 'Vazio = sem preço.' /* TEXTO NOVO */}
                  falta={!!erros.preco}
                >
                  <Texto
                    inputMode="decimal"
                    value={f.preco}
                    onChange={(e) => { setPrecoTocado(true); set('preco', e.target.value); }}
                    placeholder="R$"
                  />
                  <Mensagem texto={erros.preco} />
                </Campo>
                <Campo label="Marca">
                  <Texto value={f.marca} onChange={(e) => set('marca', e.target.value)} maxLength={80} />
                </Campo>
                <Campo label="Código de barras">
                  <Texto
                    inputMode="numeric"
                    value={f.codigo_barras}
                    onChange={(e) => set('codigo_barras', e.target.value)}
                    maxLength={20}
                  />
                </Campo>
                <Campo label="Observações" className="col-span-2">
                  <AreaTexto value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
                </Campo>
              </Grade>

              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <span className="text-[13.5px] text-foreground">Ativo</span>
                <Switch aria-label="Ativo" checked={f.ativo} onCheckedChange={(v) => set('ativo', v)} />
              </div>
              <Mensagem texto={erros.geral} />
            </Secao>
          </div>

          <DialogFooter className="gap-2 sm:justify-between sm:space-x-0">
            {item ? (
              <Button
                variant="ghost"
                className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setConfirmarExclusao(true)}
                disabled={salvando || excluindo}
              >
                <Trash2 className="h-4 w-4" />
                Excluir
              </Button>
            ) : <span className="hidden sm:block" />}
            <div className="flex gap-2 sm:justify-end">
              <Button variant="ghost" className="flex-1 sm:flex-none" onClick={onFechar}>Cancelar</Button>
              <Button className="flex-1 sm:flex-none" onClick={salvar} disabled={salvando || excluindo}>
                {salvando ? 'Salvando…' : 'Salvar'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {item && (
        <ConfirmDialog
          open={confirmarExclusao}
          onOpenChange={(v) => { if (!excluindo) setConfirmarExclusao(v); }}
          title={`Excluir "${item.nome}"?`} // TEXTO NOVO
          description="O item sai da lista e não dá para desfazer." // TEXTO NOVO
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
