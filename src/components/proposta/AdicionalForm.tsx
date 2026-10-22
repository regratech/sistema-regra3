// Janela para criar ou editar um adicional do banco do buffet (16/10/2026).
//
// Trazido do gerador de cardápios, 16/10/2026: é o EditorDeAdicional de
// src/features/proposta-cliente/passo-adicionais.tsx. Lá o adicional com a
// conta só deixava mudar os percentuais (os itens, a equipe e os outros
// valores vinham do arquivo lido pelo gerador); aqui o banco é do buffet e não
// tem de onde ler a conta, então ela se edita inteira: os convidados da conta,
// os itens, a equipe, os outros valores e os percentuais. O adicional de valor
// fechado continua igual: o valor por convidado e o que inclui.
import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { TituloComDica } from '@/components/InfoDica';
import InfoDica from '@/components/InfoDica';
import { AreaTexto, Campo, Selecao, Texto } from '@/components/crm/Campos';
import CampoNumero from '@/components/produtos/CampoNumero';
import CampoDinheiro from '@/components/CampoDinheiro';
import {
  contaDoAdicional, formatarDinheiro, GRUPOS_DE_ADICIONAIS, rotuloDoGrupo, temConta, type ServicoAdicional,
} from '@/proposta/nucleo';
import { cn } from '@/lib/utils';
import { PERCENTUAIS_PADRAO } from '@/lib/precificacao';

/**
 * Como o grupo aparece no Regra+: maiúscula só na primeira palavra (regra de
 * escrita do sistema). O nome guardado continua o do gerador ("Ilhas",
 * "Carrinhos Gourmet"), para as cópias das propostas casarem com o banco.
 */
const NOMES_DOS_GRUPOS: Readonly<Record<string, string>> = {
  'Estações Gastronômicas': 'Estações gastronômicas',
  'Carrinhos Gourmet': 'Carrinhos gourmet',
  Ilhas: 'Ilhas gastronômicas',
};
export const nomeDoGrupo = (grupo: string): string => NOMES_DOS_GRUPOS[grupo] ?? rotuloDoGrupo(grupo);

type Item = ServicoAdicional['itens'][number];
type Equipe = ServicoAdicional['equipe'][number];
type Outro = ServicoAdicional['outros'][number];
type Modo = 'valor' | 'conta';

/** Linhas da conta enquanto se digita: os números podem estar vazios. */
interface LinhaItem { base: Partial<Item>; categoria: string; nome: string; porPax: number | null; custo: number }
interface LinhaEquipe { base: Partial<Equipe>; nome: string; quantidade: number | null; diarias: number | null; valorDiaria: number }
interface LinhaOutro { base: Partial<Outro>; nome: string; quantidade: number | null; unitario: number; porConvidado: boolean }

const itemVazio = (): LinhaItem => ({ base: {}, categoria: '', nome: '', porPax: null, custo: 0 });
const equipeVazia = (): LinhaEquipe => ({ base: {}, nome: '', quantidade: 1, diarias: 1, valorDiaria: 0 });
const outroVazio = (): LinhaOutro => ({ base: {}, nome: '', quantidade: 1, unitario: 0, porConvidado: true });

/**
 * A margem com que o adicional novo nasce (22/10/2026, pedido da dona depois
 * de comparar com o curso): extra leva margem menor que a do cardápio, de 20%
 * a 40% em material e mobiliário e uns 40% em bebida. Antes nascia com 0, o
 * que vendia o adicional a preço de custo.
 */
export const MARGEM_DO_ADICIONAL_NOVO = 40;

/** Comissão e imposto do buffet para o adicional novo (o imposto vem do Financeiro). */
export interface PercentuaisDoAdicional { comissao: number; imposto: number }

const adicionalNovo = (p?: PercentuaisDoAdicional | null): ServicoAdicional => ({
  id: 'novo', nome: '', grupo: '', descricao: '', inclui: [], pax: 100, itens: [], equipe: [], outros: [],
  margemPct: MARGEM_DO_ADICIONAL_NOVO,
  comissaoPct: p?.comissao ?? PERCENTUAIS_PADRAO.comissao_pct,
  impostoPct: p?.imposto ?? PERCENTUAIS_PADRAO.imposto_pct,
});

/** Percentual que a conta aceita: a conta divide por (1 − %), então 100 ou mais não fecha. */
const pctErrado = (v: number | null) => v === null || v < 0 || v >= 100;

/** O título de um bloco do formulário, com o "i" da explicação. */
function Titulo({ children, dica }: { children: string; dica?: string }) {
  return (
    <p className="mb-1.5 flex items-center gap-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
      {dica && <InfoDica compacto rotulo={`Sobre: ${children}`}>{dica}</InfoDica>}
    </p>
  );
}

export interface AdicionalFormProps {
  aberto: boolean;
  /** null = adicional novo. */
  adicional: ServicoAdicional | null;
  /** Os grupos que já existem no banco (além dos sugeridos). */
  grupos?: readonly string[];
  salvando?: boolean;
  /** Comissão e imposto do buffet, para o adicional novo nascer com eles. */
  percentuais?: PercentuaisDoAdicional | null;
  onSalvar: (adicional: ServicoAdicional) => void;
  onFechar: () => void;
}

export default function AdicionalForm({ aberto, adicional, grupos = [], salvando = false, percentuais = null, onSalvar, onFechar }: AdicionalFormProps) {
  const [nome, setNome] = useState('');
  const [grupo, setGrupo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [inclui, setInclui] = useState('');
  const [modo, setModo] = useState<Modo>('valor');
  const [valor, setValor] = useState<number | null>(null);
  const [pax, setPax] = useState<number | null>(100);
  const [itens, setItens] = useState<LinhaItem[]>([]);
  const [equipe, setEquipe] = useState<LinhaEquipe[]>([]);
  const [outros, setOutros] = useState<LinhaOutro[]>([]);
  const [margem, setMargem] = useState<number | null>(0);
  const [comissao, setComissao] = useState<number | null>(0);
  const [imposto, setImposto] = useState<number | null>(0);

  // A cada abertura o formulário recomeça do adicional (ou do vazio).
  useEffect(() => {
    if (!aberto) return;
    const a = adicional ?? adicionalNovo(percentuais);
    setNome(a.nome);
    setGrupo(adicional ? a.grupo : GRUPOS_DE_ADICIONAIS[0]);
    setDescricao(a.descricao);
    setInclui(a.inclui.join('\n'));
    const comConta = adicional !== null && temConta(adicional);
    setModo(comConta ? 'conta' : 'valor');
    setValor(adicional && !comConta ? (a.porConvidado ?? null) : null);
    setPax(a.pax);
    setItens(a.itens.map((i) => ({ base: i, categoria: i.categoria, nome: i.nome, porPax: i.porPax, custo: i.custo })));
    setEquipe(a.equipe.map((e) => ({ base: e, nome: e.nome, quantidade: e.quantidade, diarias: e.diarias, valorDiaria: e.valorDiaria })));
    setOutros(a.outros.map((o) => ({ base: o, nome: o.nome, quantidade: o.quantidade, unitario: o.unitario, porConvidado: o.porConvidado })));
    setMargem(a.margemPct);
    setComissao(a.comissaoPct);
    setImposto(a.impostoPct);
    // Os percentuais do buffet só valem na abertura: chegar depois não apaga o que se digitou.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, adicional]);

  // O adicional como ficaria salvo, para a prévia da conta e para o Salvar.
  const montado = useMemo((): ServicoAdicional => {
    const base: ServicoAdicional = JSON.parse(JSON.stringify(adicional ?? adicionalNovo(percentuais)));
    base.nome = nome.trim();
    base.grupo = grupo.trim();
    base.descricao = descricao.trim();
    base.inclui = inclui.split('\n').map((l) => l.trim()).filter((l) => l !== '');
    if (modo === 'valor') {
      // Valor fechado: sem as linhas da conta, senão a conta manda no valor.
      base.itens = [];
      base.equipe = [];
      base.outros = [];
      base.porConvidado = valor ?? 0;
    } else {
      delete base.porConvidado;
      base.pax = pax && pax > 0 ? pax : 100;
      base.itens = itens.map((l) => ({
        und: 'G', pesoUnitario: 0, precoUnitario: 0, ...l.base,
        categoria: l.categoria.trim(), nome: l.nome.trim(), porPax: l.porPax ?? 0, custo: l.custo,
      }));
      base.equipe = equipe.map((l) => ({
        ...l.base, nome: l.nome.trim(), quantidade: l.quantidade ?? 0, diarias: l.diarias ?? 1, valorDiaria: l.valorDiaria,
      }));
      base.outros = outros.map((l) => ({
        grupoResumo: 'cmv' as const, ...l.base,
        nome: l.nome.trim(), quantidade: l.quantidade ?? 0, unitario: l.unitario, porConvidado: l.porConvidado,
      }));
      base.margemPct = margem ?? 0;
      base.comissaoPct = comissao ?? 0;
      base.impostoPct = imposto ?? 0;
    }
    return base;
  }, [adicional, percentuais, nome, grupo, descricao, inclui, modo, valor, pax, itens, equipe, outros, margem, comissao, imposto]);

  // Obrigatórios com a borda vermelha desde a abertura (padrão do sistema).
  const faltaNome = nome.trim() === '';
  const faltaValor = modo === 'valor' && valor === null;
  const faltaPax = modo === 'conta' && !(pax && pax > 0);
  const faltaPct = { margem: modo === 'conta' && pctErrado(margem), comissao: modo === 'conta' && pctErrado(comissao), imposto: modo === 'conta' && pctErrado(imposto) };
  const faltaLinha = modo === 'conta' && [...itens, ...equipe, ...outros].some((l) => l.nome.trim() === '');
  const contaVazia = modo === 'conta' && itens.length + equipe.length + outros.length === 0;
  const falta = faltaNome || faltaValor || faltaPax || faltaPct.margem || faltaPct.comissao || faltaPct.imposto || faltaLinha;
  const motivo = falta ? 'Preencha os campos com borda vermelha' : contaVazia ? 'A conta precisa de ao menos uma linha' : undefined;

  const conta = modo === 'conta' && !contaVazia ? contaDoAdicional(montado, montado.pax) : null;

  const opcoesDeGrupo = [...new Set([...GRUPOS_DE_ADICIONAIS, ...grupos, grupo])]
    .filter((g) => g.trim() !== '')
    .map((g) => ({ value: g, label: nomeDoGrupo(g) }));

  const mudar = <T,>(set: Dispatch<SetStateAction<T[]>>, i: number, m: Partial<T>) =>
    set((atuais) => atuais.map((l, n) => (n === i ? { ...l, ...m } : l)));
  const tirar = <T,>(set: Dispatch<SetStateAction<T[]>>, i: number) =>
    set((atuais) => atuais.filter((_, n) => n !== i));

  const salvar = () => {
    if (motivo || salvando) return;
    onSalvar(montado);
  };

  const botaoTirar = (rotulo: string, onClick: () => void) => (
    <button type="button" aria-label={rotulo} title={rotulo} onClick={onClick}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-destructive">
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
  const cabecalho = 'text-left text-[11px] font-medium uppercase tracking-wide text-muted-foreground';

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 p-4 sm:max-w-3xl sm:p-5 [&_.glass-input]:!rounded [&_input.glass-input]:h-8 [&_input.glass-input]:py-1 [&_input.glass-input]:text-[13px] [&_textarea.glass-input]:text-[13px] [&_button.glass-input]:h-8 [&_button.glass-input]:py-1 [&_button.glass-input]:text-[13px] [&_label>span]:text-[12px]">
        <DialogHeader>
          <TituloComDica dica="O adicional entra no banco do buffet e fica disponível para todas as propostas. As propostas que já o oferecem guardam a cópia delas.">
            {adicional ? `Editar ${adicional.nome}` : 'Novo adicional'}
          </TituloComDica>
        </DialogHeader>

        <form
          id="formulario-do-adicional"
          aria-label={adicional ? 'Editar adicional' : 'Novo adicional'}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-[13px]"
          onSubmit={(e) => { e.preventDefault(); salvar(); }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Nome *" falta={faltaNome}>
              <Texto value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome do adicional" placeholder="Ex.: Estação de risotos" autoFocus />
            </Campo>
            <Campo label="Grupo" dica="Os adicionais aparecem organizados por grupo. Para um grupo novo, digite o nome na busca e escolha Usar o nome digitado.">
              <Selecao
                value={grupo}
                onChange={setGrupo}
                options={opcoesDeGrupo}
                vazio="Sem grupo"
                placeholder="Sem grupo"
                acoes={[{ rotulo: 'Usar o nome digitado', icone: Plus, levaBusca: true, onSelecionar: (t) => { if (t.trim()) setGrupo(t.trim()); } }]}
              />
            </Campo>
          </div>
          <Campo label="Descrição" dica="Uma frase para o cliente. Aparece na proposta e no resumo.">
            <AreaTexto value={descricao} onChange={(e) => setDescricao(e.target.value)} aria-label="Descrição do adicional" placeholder="Ex.: preparado na hora, na frente dos convidados" />
          </Campo>
          <Campo label="O que inclui" dica="Uma linha por item. Para separar por categoria, escreva a categoria antes de dois-pontos (Sobremesas: mousse, mil-folhas).">
            <AreaTexto value={inclui} onChange={(e) => setInclui(e.target.value)} aria-label="O que inclui" placeholder={'Ex.: Sobremesas: verrine de mousse, mini mil-folhas'} />
          </Campo>

          <div>
            <Titulo dica="Valor fechado: o mesmo valor por convidado em qualquer proposta. Conta do adicional: o valor sai dos itens, da equipe e dos outros valores, para os convidados de cada proposta.">Como se calcula o valor</Titulo>
            <div role="radiogroup" aria-label="Como se calcula o valor" className="inline-flex rounded border border-border p-0.5">
              {([['valor', 'Valor fechado por convidado'], ['conta', 'Conta do adicional']] as const).map(([v, rotulo]) => (
                <button key={v} type="button" role="radio" aria-checked={modo === v}
                  onClick={() => { setModo(v); if (v === 'conta' && itens.length + equipe.length + outros.length === 0) setItens([itemVazio()]); }}
                  className={cn('h-7 rounded-sm px-3 text-[12.5px] transition-colors',
                    modo === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
                  {rotulo}
                </button>
              ))}
            </div>
          </div>

          {modo === 'valor' ? (
            <div className="max-w-[220px]">
              <Campo label="Valor por convidado *" falta={faltaValor}>
                <CampoDinheiro valor={valor ?? 0} onChange={setValor} onVaziar={() => setValor(null)} title="Valor por convidado" />
              </Campo>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Campo label="Convidados da conta *" falta={faltaPax} dica="Para quantos convidados os custos dos itens foram calculados. Cada proposta refaz a conta para os convidados dela.">
                  <CampoNumero valor={pax} onMudar={setPax} aria-label="Convidados da conta" />
                </Campo>
                <Campo label="Margem *" falta={faltaPct.margem}
                  dica="Adicional costuma levar margem menor que a do cardápio: de 20% a 40% em material e mobiliário, uns 40% em bebida e perto da margem do orçamento quando é prato. Com 0 o adicional sai a preço de custo.">
                  <CampoNumero valor={margem} onMudar={setMargem} sufixo="%" aria-label="Margem do adicional" />
                </Campo>
                <Campo label="Comissão *" falta={faltaPct.comissao}>
                  <CampoNumero valor={comissao} onMudar={setComissao} sufixo="%" aria-label="Comissão do adicional" />
                </Campo>
                <Campo label="Imposto *" falta={faltaPct.imposto} dica="Margem, comissão e imposto entram dividindo, como no orçamento: preço = custo ÷ (1 − %). Precisam ser menores que 100.">
                  <CampoNumero valor={imposto} onMudar={setImposto} sufixo="%" aria-label="Imposto do adicional" />
                </Campo>
              </div>

              <section aria-label="Itens da conta">
                <Titulo dica="O custo de cada item para os convidados da conta. Ele cresce junto com os convidados da proposta.">Itens</Titulo>
                {itens.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] border-collapse">
                      <thead><tr className={cabecalho}>
                        <th className="pb-1 pr-2 font-medium">Categoria</th>
                        <th className="pb-1 pr-2 font-medium">Item *</th>
                        <th className="w-24 pb-1 pr-2 font-medium">Por pessoa</th>
                        <th className="w-32 pb-1 pr-2 font-medium">Custo</th>
                        <th className="w-8" />
                      </tr></thead>
                      <tbody>
                        {itens.map((l, i) => (
                          <tr key={i} className="align-top">
                            <td className="pb-1.5 pr-2"><Texto value={l.categoria} aria-label={`Categoria do item ${i + 1}`} onChange={(e) => mudar(setItens, i, { categoria: e.target.value })} /></td>
                            <td className="pb-1.5 pr-2">
                              <Campo label="" falta={l.nome.trim() === ''} className="gap-0 [&>span]:hidden">
                                <Texto value={l.nome} aria-label={`Nome do item ${i + 1}`} onChange={(e) => mudar(setItens, i, { nome: e.target.value })} />
                              </Campo>
                            </td>
                            <td className="pb-1.5 pr-2"><CampoNumero valor={l.porPax} onMudar={(v) => mudar(setItens, i, { porPax: v })} aria-label={`Por pessoa do item ${i + 1}`} /></td>
                            <td className="pb-1.5 pr-2"><CampoDinheiro compacto valor={l.custo} onChange={(v) => mudar(setItens, i, { custo: v })} title={`Custo do item ${i + 1}`} /></td>
                            <td className="pb-1.5">{botaoTirar(`Tirar o item ${i + 1}`, () => tirar(setItens, i))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <Button type="button" variant="outline" size="sm" className="h-7 text-[12px]" onClick={() => setItens((a) => [...a, itemVazio()])}>
                  <Plus className="h-3.5 w-3.5" /> Item
                </Button>
              </section>

              <section aria-label="Equipe da conta">
                <Titulo dica="A equipe é por evento: não muda com os convidados.">Equipe</Titulo>
                {equipe.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] border-collapse">
                      <thead><tr className={cabecalho}>
                        <th className="pb-1 pr-2 font-medium">Função *</th>
                        <th className="w-20 pb-1 pr-2 font-medium">Qtde</th>
                        <th className="w-20 pb-1 pr-2 font-medium">Diárias</th>
                        <th className="w-32 pb-1 pr-2 font-medium">Diária</th>
                        <th className="w-8" />
                      </tr></thead>
                      <tbody>
                        {equipe.map((l, i) => (
                          <tr key={i} className="align-top">
                            <td className="pb-1.5 pr-2">
                              <Campo label="" falta={l.nome.trim() === ''} className="gap-0 [&>span]:hidden">
                                <Texto value={l.nome} aria-label={`Função ${i + 1}`} onChange={(e) => mudar(setEquipe, i, { nome: e.target.value })} />
                              </Campo>
                            </td>
                            <td className="pb-1.5 pr-2"><CampoNumero valor={l.quantidade} onMudar={(v) => mudar(setEquipe, i, { quantidade: v })} aria-label={`Quantidade da função ${i + 1}`} /></td>
                            <td className="pb-1.5 pr-2"><CampoNumero valor={l.diarias} onMudar={(v) => mudar(setEquipe, i, { diarias: v })} aria-label={`Diárias da função ${i + 1}`} /></td>
                            <td className="pb-1.5 pr-2"><CampoDinheiro compacto valor={l.valorDiaria} onChange={(v) => mudar(setEquipe, i, { valorDiaria: v })} title={`Diária da função ${i + 1}`} /></td>
                            <td className="pb-1.5">{botaoTirar(`Tirar a função ${i + 1}`, () => tirar(setEquipe, i))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <Button type="button" variant="outline" size="sm" className="h-7 text-[12px]" onClick={() => setEquipe((a) => [...a, equipeVazia()])}>
                  <Plus className="h-3.5 w-3.5" /> Função
                </Button>
              </section>

              <section aria-label="Outros valores da conta">
                <Titulo dica="Louças, gelo, descartáveis e decoração costumam ser por convidado; frete e extras, por evento.">Outros valores</Titulo>
                {outros.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] border-collapse">
                      <thead><tr className={cabecalho}>
                        <th className="pb-1 pr-2 font-medium">Serviço ou item *</th>
                        <th className="w-20 pb-1 pr-2 font-medium">Qtde</th>
                        <th className="w-32 pb-1 pr-2 font-medium">Unitário</th>
                        <th className="w-36 pb-1 pr-2 font-medium">Como</th>
                        <th className="w-8" />
                      </tr></thead>
                      <tbody>
                        {outros.map((l, i) => (
                          <tr key={i} className="align-top">
                            <td className="pb-1.5 pr-2">
                              <Campo label="" falta={l.nome.trim() === ''} className="gap-0 [&>span]:hidden">
                                <Texto value={l.nome} aria-label={`Outro valor ${i + 1}`} onChange={(e) => mudar(setOutros, i, { nome: e.target.value })} />
                              </Campo>
                            </td>
                            <td className="pb-1.5 pr-2"><CampoNumero valor={l.quantidade} onMudar={(v) => mudar(setOutros, i, { quantidade: v })} aria-label={`Quantidade do outro valor ${i + 1}`} /></td>
                            <td className="pb-1.5 pr-2"><CampoDinheiro compacto valor={l.unitario} onChange={(v) => mudar(setOutros, i, { unitario: v })} title={`Unitário do outro valor ${i + 1}`} /></td>
                            <td className="pb-1.5 pr-2">
                              <Selecao value={l.porConvidado ? 'convidado' : 'evento'} busca={false} denso
                                onChange={(v) => mudar(setOutros, i, { porConvidado: v === 'convidado' })}
                                options={[{ value: 'convidado', label: 'Por convidado' }, { value: 'evento', label: 'Por evento' }]} />
                            </td>
                            <td className="pb-1.5">{botaoTirar(`Tirar o outro valor ${i + 1}`, () => tirar(setOutros, i))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <Button type="button" variant="outline" size="sm" className="h-7 text-[12px]" onClick={() => setOutros((a) => [...a, outroVazio()])}>
                  <Plus className="h-3.5 w-3.5" /> Outro valor
                </Button>
              </section>

              {conta && (
                <p className="rounded border border-border bg-muted/40 px-3 py-2 tabular-nums" aria-label="Prévia da conta">
                  Para {conta.convidados} convidados: <b>{formatarDinheiro(conta.total)}</b>, ou <b className="text-primary">{formatarDinheiro(conta.porConvidado)}</b> por convidado
                </p>
              )}
            </div>
          )}
        </form>

        <DialogFooter className="flex-row justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onFechar}>Cancelar</Button>
          <span title={motivo}>
            <Button type="button" onClick={salvar} size="sm" disabled={!!motivo || salvando}>
              {salvando && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Salvar
            </Button>
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
