// Equipe do evento: quem trabalha no dia, por quantos dias e quanto custa.
//
// Pedido do dono em 28/09/2026: como o negócio já sabe quantos convidados
// vêm, um bloco (na aba Interno) para escolher quem trabalha, cadastrar um colaborador
// novo ali mesmo e fazer a conta da diária vezes os dias, para ter uma ideia
// do custo da equipe.
//
// Substitui a EscalaDoEvento da aba Estrutura: além de QUEM, guarda por pessoa
// os dias e a diária DESTE evento, e mostra o total e o custo por convidado.
//
// A diária do evento nasce com a do cadastro e pode ser trocada. Igual à do
// cadastro ela é guardada como nula ("a do cadastro"): assim um reajuste feito
// depois no cadastro continua valendo para o evento.
import { useId, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Check, ChevronDown, Minus, Plus, UserPlus, Users, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import InfoDica from '@/components/InfoDica';
import CampoDinheiro from '@/components/CampoDinheiro';
import TelefoneInput from '@/components/TelefoneInput';
import { Campo, Grade, ListaChips, Texto } from '@/components/crm/Campos';
import EquipeForm from '@/components/crm/EquipeForm';
import { useEquipe, useEscaladosNoDia } from '@/hooks/use-crm';
import { salvarPessoaEquipe } from '@/lib/crm-store';
import {
  FUNCOES_EQUIPE, filtrarEquipe, formatBRL, funcoesLimpas, nomeInteiro, telefoneValidoOuVazio,
  type PessoaEquipe,
} from '@/lib/crm';
// A conta (diária vezes dias) mora em src/lib/escala.ts: o Staff dos custos do
// negócio segue o mesmo total.
import { diariaDoCadastro, diariaQueVale, totalDaEscala, type PessoaNoEvento } from '@/lib/escala';

export type { PessoaNoEvento };

// Os mesmos limites do banco (lead_equipe.dias).
const DIAS_MIN = 1;
const DIAS_MAX = 60;
const limitarDias = (d: number) => Math.min(DIAS_MAX, Math.max(DIAS_MIN, Math.round(d) || DIAS_MIN));

// Dinheiro comparado em centavos: 180.1 + 0.2 não dá 180.3 em ponto flutuante.
const centavos = (v: number) => Math.round(v * 100);

/** Nome, dias, diária, subtotal e o botão de tirar: a mesma grade no topo e em cada linha. */
const COLUNAS = 'sm:grid sm:grid-cols-[minmax(0,1fr)_6.5rem_7.5rem_6.5rem_1.75rem] sm:items-center sm:gap-3';

const textoConvidados = (n: number) =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? 'convidado' : 'convidados'}`;
const textoPessoas = (n: number) => (n === 1 ? '1 pessoa' : `${n} pessoas`);

export default function EquipeDoNegocio({
  empresaId, convidados, valor, onChange, somenteLeitura = false, dataDoEvento = null, leadId = null,
}: {
  /** O buffet do negócio: a lista oferece só gente dele. */
  empresaId: string | null;
  /** A data do evento (aaaa-mm-dd): com ela o bloco avisa quem já está em outro evento no dia. */
  dataDoEvento?: string | null;
  /** Este negócio, que fica de fora da conferência. */
  leadId?: string | null;
  /** pax_estimado, para dar o contexto e o custo por convidado. */
  convidados: number | null;
  valor: Array<{ pessoaId: string; dias: number; diaria: number | null }>;
  onChange: (v: Array<{ pessoaId: string; dias: number; diaria: number | null }>) => void;
  somenteLeitura?: boolean;
}) {
  const { data: todos, isLoading } = useEquipe();
  // Quem já está escalado em outro negócio no mesmo dia: pessoa, e em quais eventos.
  const { data: escaladosNoDia } = useEscaladosNoDia(empresaId, dataDoEvento, leadId);
  const outrosEventos = useMemo(() => {
    const porPessoa = new Map<string, string[]>();
    for (const e of escaladosNoDia ?? []) {
      const lista = porPessoa.get(e.pessoa_id) ?? [];
      if (!lista.includes(e.evento)) lista.push(e.evento);
      porPessoa.set(e.pessoa_id, lista);
    }
    return porPessoa;
  }, [escaladosNoDia]);
  // Quem acabou de ser cadastrado aqui aparece na hora, sem esperar a lista
  // do buffet voltar do banco.
  const [recentes, setRecentes] = useState<PessoaEquipe[]>([]);
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [cadastro, setCadastro] = useState<{ nome: string; sobrenome: string } | null>(null);
  /** A pessoa cujo cadastro está aberto para editar (clique no nome). */
  const [editando, setEditando] = useState<PessoaEquipe | null>(null);

  // Só gente do buffet DO NEGÓCIO. O admin enxerga mais de um buffet, e o banco
  // recusaria a linha cruzada (a chave leva a empresa junto), mas só na hora
  // de salvar, depois de a pessoa ter montado a equipe inteira.
  const doBuffet = useMemo(() => {
    const porId = new Map<string, PessoaEquipe>();
    // A lista do banco vem por último: ela é a versão mais nova da pessoa.
    for (const p of [...recentes, ...(todos ?? [])]) {
      if (p.empresa_id === empresaId) porId.set(p.id, p);
    }
    return porId;
  }, [todos, recentes, empresaId]);

  const escolhidos = useMemo(() => new Set(valor.map((v) => v.pessoaId)), [valor]);
  // Para escolher, só os ativos. Quem ficou inativo depois de entrar no evento
  // continua na lista de baixo, com o botão de tirar.
  const ativas = useMemo(() => [...doBuffet.values()].filter((p) => p.ativo), [doBuffet]);
  // Mesma busca da aba Equipe: nome, e-mail, função ou dígitos do telefone.
  const visiveis = useMemo(() => filtrarEquipe(ativas, { busca }), [ativas, busca]);

  const linhas = valor.map((item) => {
    const pessoa = doBuffet.get(item.pessoaId);
    const diaria = diariaQueVale(item, pessoa);
    return { item, pessoa, diaria, subtotal: diaria == null ? 0 : diaria * item.dias };
  });
  const total = totalDaEscala(valor, (id) => doBuffet.get(id));
  const semDiaria = linhas.filter((l) => l.diaria == null).length;
  const emOutroEvento = valor.filter((v) => outrosEventos.has(v.pessoaId)).length;
  const porConvidado = convidados && convidados > 0 && valor.length ? total / convidados : null;

  const tirar = (id: string) => onChange(valor.filter((v) => v.pessoaId !== id));
  const incluir = (id: string) => onChange([...valor, { pessoaId: id, dias: 1, diaria: null }]);
  const alternar = (id: string) => (escolhidos.has(id) ? tirar(id) : incluir(id));
  const mudar = (id: string, patch: Partial<PessoaNoEvento>) =>
    onChange(valor.map((v) => (v.pessoaId === id ? { ...v, ...patch } : v)));

  // Igual à do cadastro, ou apagada, volta a ser nula: "a do cadastro".
  const mudarDiaria = (item: PessoaNoEvento, pessoa: PessoaEquipe | undefined, v: number | null) => {
    const doCadastro = diariaDoCadastro(pessoa);
    const igual = v != null && doCadastro != null && centavos(v) === centavos(doCadastro);
    mudar(item.pessoaId, { diaria: !v || igual ? null : v });
  };

  // "Cadastrar" a partir da busca que não achou ninguém já traz o nome digitado.
  const abrirCadastro = (texto = '') => {
    const nomeDigitado = /[\d@]/.test(texto) ? '' : texto.trim();
    const [nome = '', ...resto] = nomeDigitado.split(/\s+/);
    setAberto(false);
    setCadastro({ nome, sobrenome: resto.join(' ') });
  };

  const resumo = valor.length === 0
    ? 'Ninguém na equipe ainda'
    : [
      textoPessoas(valor.length),
      `total ${formatBRL(total)}`,
      porConvidado != null && `${formatBRL(porConvidado)} por convidado`,
      semDiaria > 0 && `${semDiaria} sem diária`,
      emOutroEvento > 0 && `${emOutroEvento} em outro evento no dia`,
    ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-1 rounded-lg border border-border bg-muted/30 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <p className="flex items-center gap-1.5 text-[13.5px] font-medium text-foreground">
          <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
          {convidados && convidados > 0 ? textoConvidados(convidados) : 'Convidados ainda não informados'}
        </p>
        <p className="flex flex-wrap items-center gap-x-1 text-[12.5px] text-muted-foreground" aria-live="polite">
          <span>{resumo}</span>
          <InfoDica compacto rotulo="Como o total da equipe é calculado">
            Cada pessoa entra com a diária vezes os dias trabalhados. A diária vem do
            cadastro da pessoa e pode ser trocada só para este evento: apagar o valor
            volta para o do cadastro. Quem não tem diária entra como zero. O custo por
            convidado divide o total pelos convidados do negócio. Quem já está escalado
            em outro negócio do buffet no mesmo dia aparece com o aviso “Também em” (negócio
            perdido não conta); sem a data do evento, não dá para conferir.
          </InfoDica>
        </p>
      </div>

      {!somenteLeitura && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Popover open={aberto} onOpenChange={setAberto}>
            <PopoverTrigger asChild disabled={!empresaId}>
              <button
                type="button"
                aria-label="Escolher quem trabalha no evento"
                className={cn(
                  'glass-input flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg px-3 sm:flex-1',
                  'text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30',
                  !empresaId && 'cursor-not-allowed opacity-60',
                )}
              >
                <span className="flex min-w-0 items-center gap-2 truncate">
                  <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                  Escolher da equipe do buffet
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
              <Command shouldFilter={false}>
                <CommandInput placeholder="Buscar por nome, função ou telefone…" value={busca} onValueChange={setBusca} />
                <CommandList>
                  <CommandEmpty>
                    <div className="flex flex-col items-center gap-2">
                      <span>
                        {ativas.length ? 'Ninguém encontrado.' : 'Nenhuma pessoa ativa cadastrada neste buffet.'}
                      </span>
                      <Button type="button" size="sm" variant="outline" onClick={() => abrirCadastro(busca)}>
                        <UserPlus className="h-4 w-4" />
                        Cadastrar colaborador
                      </Button>
                    </div>
                  </CommandEmpty>
                  <CommandGroup>
                    {visiveis.map((p) => {
                      const marcado = escolhidos.has(p.id);
                      const diaria = diariaDoCadastro(p);
                      return (
                        <CommandItem
                          key={p.id}
                          value={p.id}
                          // O menu fica aberto: montar a equipe é marcar vários de uma vez.
                          onSelect={() => alternar(p.id)}
                          className="gap-2"
                        >
                          <Check className={cn('h-4 w-4 shrink-0', marcado ? 'opacity-100' : 'opacity-0')} />
                          <span className="min-w-0 flex-1 truncate">
                            {nomeInteiro(p)}
                            {(p.funcoes ?? []).length > 0 && (
                              <span className="text-muted-foreground"> · {(p.funcoes ?? []).join(', ')}</span>
                            )}
                          </span>
                          {outrosEventos.has(p.id) && (
                            <span
                              className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning"
                              title={`Também escalado em: ${outrosEventos.get(p.id)!.join(', ')}`}
                            >
                              Em outro evento
                            </span>
                          )}
                          <span className="shrink-0 text-[12.5px] text-muted-foreground">
                            {diaria != null ? formatBRL(diaria) : 'Sem diária'}
                          </span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <Button
            type="button"
            variant="outline"
            className="h-10 shrink-0"
            disabled={!empresaId || !!cadastro}
            onClick={() => abrirCadastro()}
          >
            <UserPlus className="h-4 w-4" />
            Cadastrar colaborador
          </Button>
        </div>
      )}

      {!somenteLeitura && cadastro && empresaId && (
        <NovoColaborador
          empresaId={empresaId}
          inicial={cadastro}
          onCancelar={() => setCadastro(null)}
          onCadastrado={(p) => {
            setRecentes((r) => [...r, p]);
            incluir(p.id);
            setCadastro(null);
          }}
        />
      )}

      {linhas.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border">
          <div
            aria-hidden
            className={cn('hidden border-b border-border bg-muted/40 px-3 py-1.5 text-[11.5px] font-medium text-muted-foreground', COLUNAS)}
          >
            <span>Pessoa</span>
            <span>Dias</span>
            <span>Diária</span>
            <span className="text-right">Subtotal</span>
            <span />
          </div>
          <ul className="divide-y divide-border/70">
          {linhas.map(({ item, pessoa, diaria, subtotal }) => (
            <LinhaDaEquipe
              key={item.pessoaId}
              item={item}
              pessoa={pessoa}
              diaria={diaria}
              subtotal={subtotal}
              carregando={isLoading}
              somenteLeitura={somenteLeitura}
              onDias={(dias) => mudar(item.pessoaId, { dias })}
              onDiaria={(v) => mudarDiaria(item, pessoa, v)}
              onTirar={() => tirar(item.pessoaId)}
              onEditar={pessoa ? () => setEditando(pessoa) : undefined}
              outrosEventos={outrosEventos.get(item.pessoaId)}
            />
          ))}
          </ul>
        </div>
      )}

      {!somenteLeitura && (
        <EquipeForm aberto={!!editando} pessoa={editando} onFechar={() => setEditando(null)} />
      )}
    </div>
  );
}

/**
 * Uma pessoa na equipe. Na tela larga é uma faixa baixa alinhada ao cabeçalho
 * (os rótulos ficam só para o leitor de tela); no celular o nome vem em cima e
 * dias, diária e subtotal numa linha embaixo, com rótulos pequenos.
 */
function LinhaDaEquipe({
  item, pessoa, diaria, subtotal, carregando, somenteLeitura, onDias, onDiaria, onTirar, onEditar, outrosEventos,
}: {
  item: PessoaNoEvento;
  pessoa: PessoaEquipe | undefined;
  diaria: number | null;
  subtotal: number;
  carregando: boolean;
  somenteLeitura: boolean;
  onDias: (dias: number) => void;
  onDiaria: (v: number | null) => void;
  onTirar: () => void;
  /** Abre o cadastro da pessoa para editar (nome, funções, diária, telefone). */
  onEditar?: () => void;
  /** Os outros eventos do mesmo dia em que a pessoa já está escalada. */
  outrosEventos?: string[];
}) {
  const id = useId();
  const nome = pessoa ? nomeInteiro(pessoa) : carregando ? 'Carregando…' : 'Pessoa fora do cadastro';
  const funcoes = (pessoa?.funcoes ?? []).join(', ');
  const doCadastro = diariaDoCadastro(pessoa);
  const trocada = item.diaria != null && doCadastro != null && centavos(item.diaria) !== centavos(doCadastro);
  const rotulo = 'mb-0.5 block text-[11px] font-medium text-muted-foreground sm:sr-only';

  return (
    <li className={cn('relative px-3 py-2', COLUNAS)}>
      <div className={cn('min-w-0', !somenteLeitura && 'pr-8 sm:pr-0')}>
        <p className="truncate text-[13.5px] leading-tight">
          {onEditar && !somenteLeitura ? (
            <button
              type="button"
              onClick={onEditar}
              title={`Editar o cadastro de ${nome}`}
              className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline focus:outline-none focus-visible:underline"
            >
              {nome}
            </button>
          ) : (
            <span className="font-medium text-foreground">{nome}</span>
          )}
          {pessoa && !pessoa.ativo && <span className="text-muted-foreground"> · inativo</span>}
          {funcoes && <span className="text-[12px] text-muted-foreground"> · {funcoes}</span>}
        </p>
        {outrosEventos && outrosEventos.length > 0 && (
          <p
            className="mt-0.5 flex min-w-0 items-center gap-1 text-[11.5px] font-medium text-warning"
            title={`Também escalado neste dia em: ${outrosEventos.join(', ')}`}
          >
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">Também em: {outrosEventos.join(', ')}</span>
          </p>
        )}
        {trocada && (
          <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
            Diária do cadastro: {formatBRL(doCadastro)}
          </p>
        )}
      </div>

      <div className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-2 sm:contents">
        <div>
          <label htmlFor={`${id}-dias`} className={rotulo}>
            Dias<span className="sr-only"> de {nome}</span>
          </label>
          {somenteLeitura ? (
            <p id={`${id}-dias`} className="text-[13.5px] text-foreground">{item.dias}</p>
          ) : (
            <CampoDias id={`${id}-dias`} nome={nome} valor={item.dias} onChange={onDias} />
          )}
        </div>
        <div className="min-w-0">
          <label htmlFor={`${id}-diaria`} className={rotulo}>
            Diária<span className="sr-only"> de {nome}</span>
          </label>
          {somenteLeitura ? (
            <p id={`${id}-diaria`} className="text-[13.5px] text-foreground">
              {diaria != null ? formatBRL(diaria) : 'Sem diária'}
            </p>
          ) : (
            <CampoDinheiro
              id={`${id}-diaria`}
              compacto
              className="[&_input]:h-8"
              valor={diaria ?? 0}
              onChange={(v) => onDiaria(v)}
              onVaziar={() => onDiaria(null)}
            />
          )}
        </div>
        <div className="text-right">
          <span className={rotulo}>Subtotal</span>
          {diaria != null ? (
            <span className="block text-[13.5px] font-semibold tabular-nums text-foreground">{formatBRL(subtotal)}</span>
          ) : (
            <span className="flex items-center justify-end gap-1 text-[12.5px] text-muted-foreground">
              Sem diária
              <InfoDica compacto rotulo={`Sobre a diária de ${nome}`}>
                Esta pessoa não tem diária no cadastro nem neste evento. Ela entra no total
                como zero até a diária ser informada.
              </InfoDica>
            </span>
          )}
        </div>
      </div>

      {!somenteLeitura ? (
        <button
          type="button"
          onClick={onTirar}
          aria-label={`Tirar ${nome} da equipe do evento`}
          title="Tirar da equipe do evento"
          className="absolute right-2 top-1.5 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:static sm:justify-self-end"
        >
          <X className="h-4 w-4" />
        </button>
      ) : (
        <span className="hidden sm:block" />
      )}
    </li>
  );
}

/**
 * Dias trabalhados, de 1 a 60: botões de menos e mais e o número no meio,
 * que também aceita digitar. Enquanto o campo tem foco o texto é o digitado,
 * para apagar e escrever outro número sem o campo pular para 1 no meio.
 */
function CampoDias({
  id, nome, valor, onChange,
}: {
  id: string;
  nome: string;
  valor: number;
  onChange: (dias: number) => void;
}) {
  const [texto, setTexto] = useState<string | null>(null);
  const botao = cn(
    'flex h-8 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground',
    'transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40',
  );

  const digitar = (bruto: string) => {
    const d = bruto.replace(/\D/g, '').slice(0, 2);
    if (!d || Number(d) < DIAS_MIN) { setTexto(d); return; }
    const dias = limitarDias(Number(d));
    setTexto(String(dias));
    onChange(dias);
  };

  return (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        className={botao}
        aria-label={`Um dia a menos para ${nome}`}
        disabled={valor <= DIAS_MIN}
        onClick={() => onChange(limitarDias(valor - 1))}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        id={id}
        inputMode="numeric"
        pattern="[0-9]*"
        value={texto ?? String(valor)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => digitar(e.target.value)}
        onBlur={() => setTexto(null)}
        className="glass-input h-8 w-9 rounded-md text-center text-sm tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      <button
        type="button"
        className={botao}
        aria-label={`Um dia a mais para ${nome}`}
        disabled={valor >= DIAS_MAX}
        onClick={() => onChange(limitarDias(valor + 1))}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/**
 * Cadastro rápido de um colaborador, sem sair do negócio.
 *
 * Só o que a escala precisa: nome, funções, diária e o telefone para combinar
 * pelo WhatsApp. E-mail e observações ficam para a aba Equipe do CRM, que tem
 * o cadastro completo.
 */
function NovoColaborador({
  empresaId, inicial, onCancelar, onCadastrado,
}: {
  empresaId: string;
  inicial: { nome: string; sobrenome: string };
  onCancelar: () => void;
  onCadastrado: (p: PessoaEquipe) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    nome: inicial.nome, sobrenome: inicial.sobrenome, funcoes: [] as string[],
    diaria: null as number | null, telefone: '',
  });
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((a) => ({ ...a, [k]: v }));

  async function cadastrar() {
    if (salvando) return;
    setTentou(true);
    const nome = f.nome.trim();
    if (!nome) { toast.error('Informe o nome do colaborador.'); return; }
    // Mesma regra de telefone do resto do sistema: país + DDD + número.
    if (!telefoneValidoOuVazio(f.telefone)) {
      toast.error('O telefone não é um número válido.', { description: 'Confira o DDD e o número.' });
      return;
    }
    const sobrenome = f.sobrenome.trim() || null;

    setSalvando(true);
    try {
      const nova = await salvarPessoaEquipe({
        empresa_id: empresaId,
        nome,
        sobrenome,
        telefone: f.telefone || null,
        email: null,
        funcoes: funcoesLimpas(f.funcoes),
        // Zero é "não informado", como no cadastro da aba Equipe.
        diaria: f.diaria || null,
        observacoes: null,
        ativo: true,
      });
      qc.invalidateQueries({ queryKey: ['crm', 'equipe'] });
      toast.success('Colaborador cadastrado e incluído na equipe do evento.');
      onCadastrado(nova);
    } catch (e) {
      toast.error('Não foi possível cadastrar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  // Enter no nome cadastra: o formulário do negócio não pode receber o Enter.
  const enter = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    cadastrar();
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
        Novo colaborador
        <InfoDica compacto rotulo="Sobre o novo colaborador">
          A pessoa entra no cadastro da equipe do buffet e já fica neste evento. E-mail
          e observações podem ser completados depois em Cadastros, Equipe.
        </InfoDica>
      </p>
      <Grade>
        <Campo label="Nome *" falta={tentou && !f.nome.trim()}>
          <Texto value={f.nome} autoFocus onChange={(e) => set('nome', e.target.value)} onKeyDown={enter} />
        </Campo>
        <Campo label="Sobrenome">
          <Texto value={f.sobrenome} onChange={(e) => set('sobrenome', e.target.value)} onKeyDown={enter} />
        </Campo>
        <Campo label="O que faz" className="col-span-2">
          <ListaChips
            itens={f.funcoes}
            onChange={(v) => set('funcoes', v)}
            sugestoes={FUNCOES_EQUIPE}
            placeholder="Ex.: Garçom"
          />
        </Campo>
        <Campo label="Diária">
          <CampoDinheiro
            valor={f.diaria ?? 0}
            onChange={(v) => set('diaria', v)}
            onVaziar={() => set('diaria', null)}
            onEnter={cadastrar}
          />
        </Campo>
        <Campo label="Telefone" className="col-span-2">
          <TelefoneInput value={f.telefone} onChange={(v) => set('telefone', v)} />
        </Campo>
      </Grade>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancelar} disabled={salvando}>Cancelar</Button>
        <Button type="button" onClick={cadastrar} disabled={salvando}>
          {salvando ? 'Cadastrando…' : 'Cadastrar e incluir'}
        </Button>
      </div>
    </div>
  );
}
