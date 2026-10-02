// Hooks de leitura do CRM.
//
// Toda consulta espera o `empresaId`: é a chamada de minha_empresa() que cria o
// vínculo usuário → empresa no primeiro acesso. Antes disso o RLS não enxerga
// nada e as listas voltariam vazias sem erro.
//
// As listas também respeitam o escopo do admin (um buffet, ou todos).
import { useQuery } from '@tanstack/react-query';
import { useCrm } from './use-crm-empresa';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import * as store from '@/lib/crm-store';
import { meuUsuarioId } from '@/lib/operacoes-store';
import { useAuth } from '@/contexts/AuthContext';
import type { DonoDocumento, TipoFornecedor } from '@/lib/crm';

export { useCrm };

/**
 * `empresa`: escopo explícito, para os FORMULÁRIOS. Sem ele a lista segue o
 * filtro da tela — e com o admin em "Todos os buffets" o seletor de cliente de
 * um negócio misturava os clientes de todas as contas. O formulário passa a
 * empresa DO REGISTRO e a lista fica só nela.
 */
export function useClientes(empresa?: string | null) {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  const alvo = empresa !== undefined ? empresa : empresaFiltro;
  return useQuery({
    queryKey: ['crm', 'clientes', alvo ?? 'todos'],
    // Com escopo explícito, espera ele resolver: rodar sem filtro traria tudo.
    enabled: !!empresaId && (empresa === undefined || !!empresa),
    queryFn: () => store.listarClientes(alvo),
  });
}

export function useCliente(id: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'cliente', id],
    enabled: !!empresaId && !!id,
    queryFn: () => store.getCliente(id!),
  });
}

export function useContatos(clienteId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'contatos', clienteId],
    enabled: !!empresaId && !!clienteId,
    queryFn: () => store.listarContatos(clienteId!),
  });
}

export function useInteracoes(alvo: { clienteId?: string; fornecedorId?: string; leadId?: string }) {
  const { empresaId } = useCrm();
  const chave = alvo.clienteId ?? alvo.fornecedorId ?? alvo.leadId;
  return useQuery({
    queryKey: ['crm', 'interacoes', chave],
    enabled: !!empresaId && !!chave,
    queryFn: () => store.listarInteracoes(alvo),
  });
}

export function useFornecedores(tipos?: TipoFornecedor[]) {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'fornecedores', empresaFiltro ?? 'todos', tipos?.join(',') ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarFornecedores(tipos, empresaFiltro),
  });
}

export function useDocumentos(dono: DonoDocumento | undefined) {
  const { empresaId } = useCrm();
  const chave = dono ? ('clienteId' in dono ? dono.clienteId : dono.fornecedorId) : undefined;
  return useQuery({
    queryKey: ['crm', 'documentos', chave],
    enabled: !!empresaId && !!chave,
    queryFn: () => store.listarDocumentos(dono!),
  });
}

/** A equipe de evento do buffet (garçom, bartender...), com ou sem login. */
export function useEquipe() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'equipe', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarEquipe(empresaFiltro),
  });
}

/**
 * Quem está escalado neste negócio: [{ pessoa_id, dias, diaria }]. Os nomes e
 * a diária do cadastro vêm de useEquipe; `diaria` nula aqui é "a do cadastro".
 */
export function useEquipeDoLead(leadId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'equipe-do-lead', leadId],
    enabled: !!empresaId && !!leadId,
    queryFn: () => store.listarEquipeDoLead(leadId!),
  });
}

/**
 * Quem já está escalado em outro negócio do buffet no mesmo dia do evento.
 * Sem data ou sem buffet a consulta nem roda (não há o que comparar).
 */
export function useEscaladosNoDia(
  empresa: string | null | undefined, data: string | null | undefined, leadIdAtual: string | null | undefined,
) {
  return useQuery({
    queryKey: ['crm', 'escala-do-dia', empresa ?? null, data ?? null, leadIdAtual ?? null],
    enabled: !!empresa && !!data,
    staleTime: 60_000,
    queryFn: () => store.listarEscaladosNoDia(empresa!, data!, leadIdAtual ?? null),
  });
}

export function useLeads() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'leads', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarLeads(empresaFiltro),
  });
}

/**
 * Pessoas do buffet para o campo "responsável": o dono e toda a equipe.
 *
 * Segue o buffet em foco (`empresaAlvo`), e não o `empresaId` de quem está
 * logado: o admin editando o negócio de outro buffet precisa escolher entre a
 * equipe DAQUELE buffet, não da dele.
 */
/**
 * Todas as pessoas do buffet, com login ou só em Minha equipe (tem_login diz
 * qual), para o Responsável do negócio e do cliente. Mesmo alvo do useUsuarios.
 */
export function usePessoasDoBuffet(empresa?: string | null) {
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const alvo = empresa ?? empresaAlvo ?? empresaId;
  return useQuery({
    queryKey: ['crm', 'pessoas-do-buffet', alvo],
    enabled: !!alvo,
    // Sem staleTime próprio (29/09/2026): o padrão de 60 s do app. Com 10
    // minutos, o nome trocado em outra sessão demorava a aparecer; o desta
    // sessão chega na hora pelo invalidarPessoas (src/lib/cadastro-sync.ts).
    queryFn: () => store.listarPessoasDoBuffet(alvo),
  });
}

/** `empresa`: mesmo raciocínio do useClientes — a equipe DO REGISTRO. */
export function useUsuarios(empresa?: string | null) {
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const alvo = empresa ?? empresaAlvo ?? empresaId;
  return useQuery({
    queryKey: ['crm', 'usuarios', alvo],
    enabled: !!alvo,
    // Padrão de 60 s do app: ver usePessoasDoBuffet.
    queryFn: () => store.listarUsuarios(alvo),
  });
}

/** A ficha de um negócio — carregada só quando o diálogo dele abre. */
export function useFicha(leadId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'ficha', leadId],
    enabled: !!empresaId && !!leadId,
    queryFn: () => store.getFicha(leadId!),
  });
}

/**
 * Os campos da trava, de todos os negócios do quadro. É uma consulta enxuta
 * (5 colunas) e serve para o cartão mostrar o que falta e para o arrasto
 * avisar antes de tentar mover.
 */
export function useFichasDaColeta() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'fichas-coleta', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarFichasDaColeta(empresaFiltro),
  });
}

export function useLeadsDoCliente(clienteId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'leads-cliente', clienteId],
    enabled: !!empresaId && !!clienteId,
    queryFn: () => store.listarLeadsDoCliente(clienteId!),
  });
}

/**
 * A etapa para onde cada negócio perdido volta ao ser reaberto. A chave fica
 * debaixo de ['crm', 'leads']: toda troca de etapa já invalida essa raiz, e
 * a perda nova entra junto.
 */
export function useVoltasDaPerda() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'leads', 'voltas-da-perda', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarVoltasDaPerda(empresaFiltro),
  });
}

export function useEtapasDoLead(leadId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'etapas-lead', leadId],
    enabled: !!empresaId && !!leadId,
    queryFn: () => store.listarEtapasDoLead(leadId!),
  });
}

/**
 * O dossiê do negócio (aba Histórico). A chave mora debaixo de
 * ['crm', 'leads'] de propósito: salvar o negócio, arrastar no funil e
 * invalidarDaAgenda já invalidam essa raiz, então a mudança que o banco
 * registrou aparece aqui sem ninguém lembrar desta aba.
 */
export function useHistoricoDoLead(leadId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'leads', 'historico', leadId],
    enabled: !!empresaId && !!leadId,
    // Sempre velho (29/09/2026): toda abertura da aba busca de novo. Com os
    // 60 s do app, a troca de etapa feita por outra pessoa, pela IA ou em
    // outra aba só aparecia depois de um minuto. Com a aba aberta, quem avisa
    // é o useHistoricoAoVivo.
    staleTime: 0,
    queryFn: () => store.listarHistoricoDoLead(leadId!),
  });
}

/** Catálogo de tipos do buffet em foco — cada buffet tem o seu. */
export function useTiposEvento() {
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const alvo = empresaAlvo ?? empresaId;
  return useQuery({
    queryKey: ['crm', 'tipos-evento', alvo],
    enabled: !!alvo,
    staleTime: 10 * 60_000,
    queryFn: () => store.listarTiposEvento(alvo),
  });
}

// ── Agenda comercial ──────────────────────────────────────────────────────
// Toda chave começa em ['crm', 'compromissos']: depois de gravar, invalidar
// essa raiz atualiza Hoje, Semana, Lista, a aba do negócio e o cartão do funil.

/** Compromissos que começam no período (instantes ISO). */
export function useCompromissos(de: string | null, ate: string | null) {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'compromissos', 'periodo', empresaFiltro ?? 'todos', de, ate],
    enabled: !!empresaId,
    queryFn: () => store.listarCompromissos({ empresaFiltro, de, ate }),
  });
}

/** Tudo o que ainda vai acontecer ou espera confirmação (tela Hoje). */
export function useCompromissosPendentes() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'compromissos', 'pendentes', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarCompromissosPendentes(empresaFiltro),
  });
}

export function useCompromissosDoLead(leadId: string | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'compromissos', 'lead', leadId],
    enabled: !!empresaId && !!leadId,
    queryFn: () => store.listarCompromissosDoLead(leadId!),
  });
}

/**
 * Degustações do período (instantes ISO), com as vagas. A chave mora dentro de
 * ['crm', 'compromissos'] de propósito: todo lugar que já invalida a agenda
 * (salvar, confirmar, dar baixa, mover no funil) atualiza as vagas junto.
 */
export function useDegustacoes(de: string | null, ate: string | null, opcoes: { soAtivas?: boolean } = {}) {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'compromissos', 'degustacoes', empresaFiltro ?? 'todos', de, ate, !!opcoes.soAtivas],
    enabled: !!empresaId,
    queryFn: () => store.listarDegustacoes({ empresaFiltro, de, ate, soAtivas: opcoes.soAtivas }),
  });
}

export function useDegustacao(id: string | null | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'compromissos', 'degustacao', id],
    enabled: !!empresaId && !!id,
    queryFn: () => store.obterDegustacao(id!),
  });
}

export function useClientesDaDegustacao(id: string | null | undefined) {
  const { empresaId } = useCrm();
  return useQuery({
    queryKey: ['crm', 'compromissos', 'degustacao', id, 'clientes'],
    enabled: !!empresaId && !!id,
    queryFn: () => store.listarClientesDaDegustacao(id!),
  });
}

/** O próximo compromisso de cada negócio, por lead_id. */
export function useProximosCompromissos() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'compromissos', 'proximos', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    queryFn: () => store.listarProximosCompromissos(empresaFiltro),
  });
}

/** Eventos da Operação no período (AAAA-MM-DD). */
export function useEventosOperacao(de: string, ate: string) {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'eventos-operacao', empresaFiltro ?? 'todos', de, ate],
    enabled: !!empresaId,
    staleTime: 5 * 60_000,
    queryFn: () => store.listarEventosOperacao(de, ate, empresaFiltro),
  });
}

/** O public.usuario de quem está logado (para o filtro "Meus" e a baixa). */
export function useMeuUsuarioId() {
  const { empresaId } = useCrm();
  const { user } = useAuth();
  return useQuery({
    // O id do login vai na chave: sair e entrar outra pessoa na mesma aba não
    // pode reaproveitar o usuario de quem saiu (o cache vive alguns minutos).
    queryKey: ['crm', 'meu-usuario', user?.id],
    enabled: !!empresaId,
    staleTime: Infinity,
    queryFn: () => meuUsuarioId(),
  });
}

/** Nomes de toda a equipe do escopo da tela (com e sem login), para exibir. */
export function useNomesUsuarios() {
  const { empresaId } = useCrm();
  const { empresaFiltro } = useEscopo();
  return useQuery({
    queryKey: ['crm', 'nomes-usuarios', empresaFiltro ?? 'todos'],
    enabled: !!empresaId,
    // Padrão de 60 s do app: ver usePessoasDoBuffet.
    queryFn: () => store.listarNomesUsuarios(empresaFiltro),
  });
}
