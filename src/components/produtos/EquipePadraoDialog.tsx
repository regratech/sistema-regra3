// "Equipe padrão do buffet" (15/10/2026, pedido da dona: "faz as proporções
// por buffet"). As funções com que o orçamento novo nasce: 1x N (um
// profissional a cada N convidados) ou um número fixo, e a diária. Diária em
// branco segue o cadastro Equipe do buffet (a mediana da função); sem ela, a
// da planilha. Sem equipe padrão gravada, vale a da planilha da Regra 3.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Plus, RotateCcw, X } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import Selecao from '@/components/Selecao';
import { TituloComDica } from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import CampoNumero from '@/components/produtos/CampoNumero';
import { brl } from '@/lib/financeiro';
import { cn } from '@/lib/utils';
import {
  EQUIPE_PADRAO, diariaDaFuncao, diariasDaEquipe, quantidadeDaFuncao, type FuncaoPadrao,
} from '@/lib/precificacao';
import { equipeDoBuffet, listarEquipePadrao, salvarEquipePadrao } from '@/lib/precificacao-store';

const GRADE = 'sm:grid sm:grid-cols-[minmax(0,1fr)_7.5rem_6rem_6.5rem_1.5rem] sm:items-center sm:gap-2';
const DA_PLANILHA = (): FuncaoPadrao[] => EQUIPE_PADRAO.map((f) => ({ ...f, valor_diaria: null }));

/** As linhas como a conta vê: serve para saber se ainda é a da planilha. */
const comoTexto = (l: FuncaoPadrao[]) => JSON.stringify(l.map((x) => [
  x.funcao.trim(), x.proporcao ?? null, x.quantidade ?? null, x.diarias ?? 1, x.valor_diaria ?? null,
]));
const PLANILHA_EM_TEXTO = comoTexto(DA_PLANILHA());

export default function EquipePadraoDialog({
  aberto, onFechar, empresaId,
}: {
  aberto: boolean;
  onFechar: () => void;
  empresaId: string;
}) {
  const qc = useQueryClient();
  const padraoQ = useQuery({ queryKey: ['prec', 'equipe-padrao', empresaId], enabled: aberto, queryFn: () => listarEquipePadrao(empresaId) });
  const pessoasQ = useQuery({ queryKey: ['prec', 'equipe', empresaId], enabled: aberto, queryFn: () => equipeDoBuffet(empresaId) });
  const mapa = useMemo(() => diariasDaEquipe(pessoasQ.data ?? []), [pessoasQ.data]);

  const [linhas, setLinhas] = useState<FuncaoPadrao[] | null>(null);
  const [salvando, setSalvando] = useState(false);
  // "Voltar ao padrão" pergunta antes (pedido da dona, 15/10/2026): apaga o
  // que foi mexido na janela.
  const [confirmarPadrao, setConfirmarPadrao] = useState(false);
  useEffect(() => { if (!aberto) setLinhas(null); }, [aberto]);
  useEffect(() => {
    if (aberto && padraoQ.isSuccess && linhas === null) {
      setLinhas(padraoQ.data.length ? padraoQ.data : DA_PLANILHA());
    }
  }, [aberto, padraoQ.isSuccess, padraoQ.data, linhas]);

  // A função sai da lista das funções da aba Equipe (com a diária e quantas
  // pessoas fazem); a que não está lá se cria digitando (pedido da dona,
  // 15/10/2026).
  const opcoesDeFuncao = (atual: string) => {
    // Todas as funções de quem está ativo, com ou sem diária cadastrada.
    const vistas = new Map<string, string>();
    (pessoasQ.data ?? []).filter((p) => p.ativo).forEach((p) => (p.funcoes ?? []).forEach((fn) => {
      const k = fn.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
      if (k && !vistas.has(k)) vistas.set(k, fn.trim());
    }));
    const lista = [...vistas.values()]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map((fn) => {
        const d = diariaDaFuncao(fn, mapa);
        return { value: fn, label: fn, detalhe: d ? `${brl(d.diaria)} · ${d.pessoas} ${d.pessoas === 1 ? 'pessoa' : 'pessoas'}` : 'sem diária' };
      });
    if (atual.trim() && !lista.some((o) => o.value.toLowerCase() === atual.trim().toLowerCase())) {
      lista.unshift({ value: atual, label: atual, detalhe: 'fora da aba Equipe' });
    }
    return lista;
  };
  const noPadrao = !!linhas && comoTexto(linhas) === PLANILHA_EM_TEXTO;

  const mudar = (i: number, patch: Partial<FuncaoPadrao>) =>
    setLinhas((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...patch } : x)) : l));

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. A linha sem função ganha a borda
  // e segura o Salvar (antes ela sumia calada ao gravar); quem não quer a
  // linha tira no "x".
  const semFuncao = !!linhas && linhas.some((l) => !l.funcao.trim());

  async function salvar() {
    if (!linhas) return;
    if (semFuncao) { toast.error('Escolha a função de cada linha, ou tire a linha.'); return; }
    const limpas = linhas.filter((l) => l.funcao.trim());
    setSalvando(true);
    try {
      await salvarEquipePadrao(empresaId, limpas);
      await qc.invalidateQueries({ queryKey: ['prec', 'equipe-padrao', empresaId] });
      // O orçamento novo fica guardado na memória da tela: some para nascer com a equipe nova.
      qc.removeQueries({ queryKey: ['prec', 'orcamento', 'novo'] });
      toast.success('Equipe padrão salva. Os próximos orçamentos já nascem com ela.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-3 sm:max-w-2xl [&_.glass-input]:!rounded [&_input.glass-input]:h-8 [&_input.glass-input]:py-1 [&_input.glass-input]:text-[13px]">
        <DialogHeader>
          <TituloComDica dica="As funções com que o orçamento novo nasce. 1x 10 é um profissional a cada 10 convidados (arredonda para o mais próximo); Fixo é um número certo. Diária em branco segue o cadastro Equipe do buffet. Os orçamentos já salvos não mudam.">
            Equipe padrão do buffet
          </TituloComDica>
        </DialogHeader>

        {!linhas ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="overflow-hidden rounded-md border border-border text-[13px]">
              <div className={cn('hidden border-b border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground', GRADE)}>
                <span>Função *</span>
                <span>Quantos</span>
                <span>Diária</span>
                <span className="text-right">Com 100 convid.</span>
                <span />
              </div>
              <ul className="divide-y divide-border/70">
                {linhas.map((l, i) => {
                  const porConvidados = l.proporcao != null;
                  const daEquipe = diariaDaFuncao(l.funcao, mapa);
                  return (
                    <li key={i} className={cn('relative px-2.5 py-1', GRADE)}>
                      <div className="w-[calc(100%-2rem)] sm:w-full">
                        <Selecao
                          value={l.funcao}
                          onChange={(v) => mudar(i, { funcao: v })}
                          placeholder="Escolha a função"
                          busca
                          options={opcoesDeFuncao(l.funcao)}
                          acoes={[{ rotulo: 'Criar a função', icone: Plus, levaBusca: true, onSelecionar: (t) => t.trim() && mudar(i, { funcao: t.trim().slice(0, 80) }) }]}
                          className={cn('h-7', !l.funcao.trim() && '!border-destructive')}
                        />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 sm:contents">
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => mudar(i, porConvidados ? { proporcao: null, quantidade: 1 } : { proporcao: 10, quantidade: null })}
                            title={porConvidados ? '1 a cada tantos convidados. Clique para um número fixo' : 'Número fixo. Clique para seguir os convidados'}
                            className="w-8 shrink-0 text-left text-[12.5px] text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground">
                            {porConvidados ? '1x' : 'fixo'}
                          </button>
                          <div className="w-14">
                            {porConvidados ? (
                              <CampoNumero valor={l.proporcao} onMudar={(v) => v != null && v > 0 && mudar(i, { proporcao: v })}
                                aria-label={`Convidados para cada ${l.funcao || 'função'}`} inputMode="numeric" className="h-7 px-2" />
                            ) : (
                              <CampoNumero valor={l.quantidade} onMudar={(v) => mudar(i, { quantidade: v == null ? 0 : Math.max(0, Math.trunc(v)) })}
                                aria-label={`Quantidade fixa de ${l.funcao || 'função'}`} inputMode="numeric" className="h-7 px-2" />
                            )}
                          </div>
                        </div>
                        <div className="w-28 sm:w-auto">
                          <CampoNumero valor={l.valor_diaria} onMudar={(v) => mudar(i, { valor_diaria: v })} sufixo="R$"
                            aria-label={`Diária de ${l.funcao || 'função'}`} className="h-7"
                            placeholder={daEquipe ? brl(daEquipe.diaria).replace('R$', '').trim() : 'da equipe'}
                            title={daEquipe ? `Em branco: ${brl(daEquipe.diaria)}, a diária do cadastro Equipe (${daEquipe.pessoas} ${daEquipe.pessoas === 1 ? 'pessoa' : 'pessoas'})` : 'Em branco: a diária sugerida'} />
                        </div>
                        <span className="ml-auto text-right text-[12.5px] tabular-nums text-muted-foreground sm:ml-0">
                          {quantidadeDaFuncao({ ...l, valor_diaria: 0 }, 100)} {quantidadeDaFuncao({ ...l, valor_diaria: 0 }, 100) === 1 ? 'pessoa' : 'pessoas'}
                        </span>
                      </div>
                      <button type="button" aria-label={`Tirar ${l.funcao || 'a função'}`} title="Tirar"
                        onClick={() => setLinhas((x) => (x ? x.filter((_, j) => j !== i) : x))}
                        className="absolute right-2 top-1.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground sm:static sm:justify-self-end">
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <button type="button" onClick={() => setLinhas((x) => [...(x ?? []), { funcao: '', proporcao: null, quantidade: 1, diarias: 1, valor_diaria: null }])}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline">
                <Plus className="h-3.5 w-3.5" /> Adicionar função
              </button>
              {!noPadrao && (
              <button type="button" onClick={() => setConfirmarPadrao(true)}
                title="A equipe sugerida"
                className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground hover:underline">
                <RotateCcw className="h-3.5 w-3.5" /> Voltar ao padrão
              </button>
              )}
            </div>
          </div>
        )}

        <ConfirmDialog
          open={confirmarPadrao}
          onOpenChange={setConfirmarPadrao}
          title="Tem certeza que quer voltar ao padrão?"
          description="As funções, quantidades e diárias desta janela voltam às sugeridas. Só muda de verdade quando você salvar."
          confirmLabel="Voltar ao padrão"
          onConfirm={() => { setLinhas(DA_PLANILHA()); setConfirmarPadrao(false); }}
        />

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={!linhas || salvando || semFuncao}
            title={!salvando && semFuncao ? 'Preencha os campos com borda vermelha' : undefined}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
