// Cadastro/edição de uma pessoa da equipe de evento.
//
// É o cadastro de quem trabalha na festa e quase nunca tem login: garçom,
// bartender, copeiro. Formulário curto de propósito, numa tela só: o cadastro
// costuma ser feito no meio da correria de montar a escala, e um formulário
// com abas faria o buffet deixar a pessoa de fora.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Plus, UserRoundSearch, X } from 'lucide-react';
import SelecaoComBusca from '@/components/Selecao';
import { AreaTexto, Campo, Grade, Secao, Selecao, Texto } from './Campos';
import InfoDica from '@/components/InfoDica';
import TelefoneInput from '@/components/TelefoneInput';
import CampoDinheiro from '@/components/CampoDinheiro';
import { useCrm } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { listarEquipe, salvarPessoaEquipe } from '@/lib/crm-store';
import { invalidarPessoas } from '@/lib/cadastro-sync';
import { FUNCOES_EQUIPE, funcoesLimpas, nomeInteiro, telefoneValidoOuVazio, type PessoaEquipe } from '@/lib/crm';

type FormState = Partial<PessoaEquipe> & { nome: string; funcoes: string[]; ativo: boolean };

const vazio = (): FormState => ({ nome: '', funcoes: [], ativo: true });

const chave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** A pessoa como o formulário edita: cada função já com a diária dela. */
const doCadastro = (p: PessoaEquipe): FormState => ({
  ...p,
  funcoes: p.funcoes ?? [],
  ativo: p.ativo,
  // Quem só tinha a diária única a vê em todas as funções.
  diaria_por_funcao: Object.fromEntries((p.funcoes ?? []).flatMap((fn) => {
    const v = p.diaria_por_funcao?.[fn] ?? p.diaria;
    return v != null && v > 0 ? [[fn, v]] : [];
  })),
});

export default function EquipeForm({
  aberto, onFechar, pessoa, funcaoInicial, onSalvo,
}: {
  aberto: boolean;
  onFechar: () => void;
  pessoa?: PessoaEquipe | null;
  /** Pessoa nova já com esta função (o "Novo na equipe" do orçamento). */
  funcaoInicial?: string;
  /** Quem acabou de ser gravado, para a tela que abriu já usar. */
  onSalvo?: (p: PessoaEquipe) => void;
}) {
  const qc = useQueryClient();
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const [f, setF] = useState<FormState>(vazio());
  const [salvando, setSalvando] = useState(false);
  // Pelo "Novo na equipe" do orçamento dá para trazer quem JÁ é da equipe e
  // só ganhar a função, com o valor dela (pedido da dona, 15/10/2026).
  const [existente, setExistente] = useState<PessoaEquipe | null>(null);
  const funcaoNova = funcaoInicial?.trim() ?? '';
  const podeTrazer = !pessoa && !!funcaoNova;

  useEffect(() => {
    if (!aberto) return;
    setExistente(null);
    setF(pessoa ? doCadastro(pessoa) : { ...vazio(), funcoes: funcaoNova ? [funcaoNova] : [] });
  }, [aberto, pessoa, funcaoNova]);

  // Ao editar, grava na empresa DO REGISTRO — nunca na de quem está mexendo.
  const empresaDoRegistro = (existente ?? pessoa)?.empresa_id ?? empresaAlvo ?? empresaId;
  const equipeQ = useQuery({
    queryKey: ['crm', 'equipe', empresaAlvo ?? empresaId ?? 'todos'],
    enabled: aberto && podeTrazer && !!(empresaAlvo ?? empresaId),
    queryFn: () => listarEquipe(empresaAlvo ?? empresaId),
  });
  // Quem ainda não faz a função (ativo, com ela, já aparece na lista do orçamento).
  const paraTrazer = useMemo(() => (equipeQ.data ?? [])
    .filter((p) => !(p.ativo && (p.funcoes ?? []).some((fn) => chave(fn) === chave(funcaoNova))))
    .map((p) => ({
      value: p.id,
      label: nomeInteiro(p),
      detalhe: [(p.funcoes ?? []).join(', ') || 'sem função', p.ativo ? null : 'inativo'].filter(Boolean).join(' · '),
    })), [equipeQ.data, funcaoNova]);
  const trazer = (id: string) => {
    const p = (equipeQ.data ?? []).find((x) => x.id === id);
    if (!p) return;
    const base = doCadastro(p);
    const jaFaz = base.funcoes.some((fn) => chave(fn) === chave(funcaoNova));
    setExistente(p);
    setF({ ...base, funcoes: jaFaz ? base.funcoes : [...base.funcoes, funcaoNova] });
  };
  const voltarAoNovo = () => {
    setExistente(null);
    setF({ ...vazio(), funcoes: [funcaoNova] });
  };

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  // Pedido da dona, 16/10/2026: o obrigatório fica com a borda vermelha desde
  // a abertura e o Salvar só libera com ele preenchido. O telefone é opcional,
  // mas pela metade também fica vermelho e segura: o salvar recusaria.
  // O "Já é da equipe?" do topo é atalho, não obrigação.
  const faltaNome = !f.nome.trim();
  const faltaTelefone = !telefoneValidoOuVazio(f.telefone);
  const faltaAlgo = faltaNome || faltaTelefone;

  async function salvar() {
    if (!empresaDoRegistro) return;
    if (!f.nome.trim()) { toast.error('Informe o nome.'); return; }
    // Mesma regra de telefone do resto do sistema: país + DDD + número.
    if (!telefoneValidoOuVazio(f.telefone)) {
      toast.error('O telefone não é um número válido.', { description: 'Confira o DDD e o número.' });
      return;
    }

    setSalvando(true);
    try {
      const gravada = await salvarPessoaEquipe({
        ...f,
        empresa_id: empresaDoRegistro,
        nome: f.nome.trim(),
        sobrenome: f.sobrenome?.trim() || null,
        // O telefone já chega em E.164 do próprio campo.
        telefone: f.telefone || null,
        email: f.email?.trim() || null,
        // "garcom" digitado à mão vira "Garçom": é o que faz o filtro por
        // função achar a pessoa depois.
        funcoes: funcoesLimpas(f.funcoes),
        // Zero vale como "não informado": é o que o campo mostra ao perder o
        // foco, e gravar 0 deixava "R$ 0,00" na lista sem jeito de apagar.
        // A diária padrão é a da primeira função (a principal): é ela que a
        // escala do evento usa.
        diaria: (() => {
          const primeira = funcoesLimpas(f.funcoes)[0];
          const v = primeira ? f.diaria_por_funcao?.[primeira] : null;
          return v && v > 0 ? v : null;
        })(),
        // Só as funções que a pessoa faz, e só com valor (zero vale como vazio).
        diaria_por_funcao: Object.fromEntries(
          funcoesLimpas(f.funcoes)
            .map((fn) => [fn, f.diaria_por_funcao?.[fn] ?? 0] as const)
            .filter(([, v]) => v > 0),
        ),
        observacoes: f.observacoes?.trim() || null,
        ativo: f.ativo,
      });
      // A lista da equipe (['crm', 'equipe']) e as outras telas de pessoas.
      invalidarPessoas(qc);
      toast.success(existente ? `${funcaoNova} entrou no cadastro de ${nomeInteiro(existente)}.` : pessoa ? 'Cadastro atualizado.' : 'Pessoa cadastrada.');
      onSalvo?.(gravada);
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      {/* Compacto (pedido da dona, 15/10/2026): campos de 32px com letra de
          13px, rótulos de 12px, cantos menos arredondados e menos espaço. */}
      <DialogContent className="max-h-[90vh] gap-3 overflow-y-auto p-5 sm:max-w-lg [&_.glass-input]:!rounded [&_input.glass-input]:h-8 [&_input.glass-input]:py-1 [&_input.glass-input]:text-[13px] [&_button.glass-input]:h-8 [&_button.glass-input]:text-[13px] [&_input]:text-[13px] [&_label>span]:text-[12px] [&_textarea]:min-h-[64px] [&_textarea]:text-[13px] [&_.grid]:gap-y-2.5">
        <DialogHeader>
          <DialogTitle className="text-[16px]">
            {existente ? `${funcaoNova} para ${nomeInteiro(existente)}` : pessoa ? 'Editar pessoa da equipe' : 'Nova pessoa da equipe'}
          </DialogTitle>
        </DialogHeader>

        {podeTrazer && (
          existente ? (
            <div className="flex items-center gap-2 rounded border border-primary/30 bg-primary/5 px-3 py-1.5 text-[13px]">
              <UserRoundSearch className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 text-foreground">
                Já é da equipe. Confira a diária de <strong className="font-medium">{funcaoNova}</strong> e salve.
                {!f.ativo && <span className="text-warning"> Está inativa: ligue o Ativo para ela entrar no orçamento.</span>}
              </span>
              <button type="button" onClick={voltarAoNovo} className="shrink-0 text-[12.5px] text-muted-foreground hover:text-foreground hover:underline">
                Cadastrar outra pessoa
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              <SelecaoComBusca
                value=""
                onChange={(id) => id && trazer(id)}
                placeholder={equipeQ.isLoading ? 'Carregando a equipe…' : 'Já é da equipe? Escolha a pessoa'}
                icone={UserRoundSearch}
                busca
                disabled={!paraTrazer.length}
                options={paraTrazer}
                className="h-8 text-[13px]"
              />
              <p className="text-[11.5px] text-muted-foreground">Ou cadastre alguém novo abaixo.</p>
            </div>
          )
        )}

        <Secao>
          <Grade>
            <Campo label="Nome *" falta={faltaNome}>
              <Texto value={f.nome} autoFocus onChange={(e) => set('nome', e.target.value)} />
            </Campo>
            <Campo label="Sobrenome">
              <Texto value={f.sobrenome ?? ''} onChange={(e) => set('sobrenome', e.target.value)} />
            </Campo>
            <Campo label="Telefone" dica="Com DDD. É por ele que a escala é combinada no WhatsApp." className="col-span-2" falta={faltaTelefone}>
              <TelefoneInput value={f.telefone ?? ''} onChange={(v) => set('telefone', v)} />
            </Campo>
            <Campo label="E-mail" className="col-span-2">
              <Texto type="email" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} />
            </Campo>
            <div className="col-span-2 space-y-1.5">
              <p className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
                O que faz e quanto cobra
                <InfoDica rotulo="Sobre o que faz e quanto cobra">
                  Uma linha por função, com a diária dela: a mesma pessoa pode ser garçom num evento e bartender no
                  outro, cobrando diferente. A primeira da lista é a principal: a diária dela vale na escala do evento.
                  A precificação usa a diária de cada função.
                </InfoDica>
              </p>
              <PlanilhaDeFuncoes
                funcoes={f.funcoes}
                diarias={f.diaria_por_funcao ?? {}}
                onMudar={(funcoes, diarias) => setF((a) => ({ ...a, funcoes, diaria_por_funcao: diarias }))}
              />
            </div>
            <div className="col-span-2 flex items-center justify-between rounded border border-border px-3 py-1.5">
              <span className="text-[13.5px] text-foreground">Ativo</span>
              <Switch checked={f.ativo} onCheckedChange={(v) => set('ativo', v)} />
            </div>
            <Campo label="Observações" dica="Disponibilidade, preferências, o que deu certo ou errado no último evento" className="col-span-2">
              <AreaTexto value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} />
            </Campo>
          </Grade>
        </Secao>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
          <Button
            onClick={salvar}
            disabled={salvando || faltaAlgo}
            title={!salvando && faltaAlgo ? 'Preencha os campos com borda vermelha' : undefined}
          >
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * "O que faz e quanto cobra" (pedido da dona, 15/10/2026): uma mini planilha
 * com uma linha por função e a diária dela, o x para tirar e, embaixo, a
 * escolha de mais uma função (da lista ou digitada).
 */
function PlanilhaDeFuncoes({
  funcoes, diarias, onMudar,
}: {
  funcoes: string[];
  diarias: Record<string, number>;
  onMudar: (funcoes: string[], diarias: Record<string, number>) => void;
}) {
  const jaTem = new Set(funcoes.map((fn) => fn.toLowerCase()));
  const adicionar = (nome: string) => {
    const fn = funcoesLimpas([nome])[0];
    if (!fn || jaTem.has(fn.toLowerCase())) return;
    onMudar([...funcoes, fn], diarias);
  };
  const tirar = (fn: string) => {
    const resto = { ...diarias };
    delete resto[fn];
    onMudar(funcoes.filter((x) => x !== fn), resto);
  };
  const valor = (fn: string, v: number | null) => {
    const novo = { ...diarias };
    if (v && v > 0) novo[fn] = v; else delete novo[fn];
    onMudar(funcoes, novo);
  };
  return (
    <div className="overflow-hidden rounded-md border border-border text-[13px]">
      {funcoes.length > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)_8.5rem_1.75rem] items-center gap-2 border-b border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <span>Função</span>
          <span>Diária</span>
          <span />
        </div>
      )}
      <ul className="divide-y divide-border/70">
        {funcoes.map((fn, i) => (
          <li key={fn} className="grid grid-cols-[minmax(0,1fr)_8.5rem_1.75rem] items-center gap-2 px-2.5 py-1 even:bg-muted/40">
            <span className="truncate text-foreground">
              {fn}
              {i === 0 && funcoes.length > 1 && <span className="ml-1.5 text-[11px] text-muted-foreground">principal</span>}
            </span>
            <CampoDinheiro compacto className="[&_input]:h-8" valor={diarias[fn] ?? 0}
              onChange={(v) => valor(fn, v)} onVaziar={() => valor(fn, null)} title={`Diária como ${fn}`} />
            <button type="button" onClick={() => tirar(fn)} aria-label={`Tirar ${fn}`} title="Tirar"
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
        <li className="px-2.5 py-1.5">
          <Selecao
            value=""
            onChange={(v) => v && adicionar(v)}
            placeholder={funcoes.length ? "Adicionar outra função" : "Adicionar função"}
            icone={Plus}
            busca
            options={FUNCOES_EQUIPE.filter((fn) => !jaTem.has(fn.toLowerCase())).map((fn) => ({ value: fn, label: fn }))}
            acoes={[{ rotulo: "Usar o nome digitado", icone: Plus, levaBusca: true, onSelecionar: (t) => t && adicionar(t) }]}
            className="h-8 !border-dashed text-[13px]"
          />
        </li>
      </ul>
    </div>
  );
}
