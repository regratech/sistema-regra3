// Cadastro/edição de um negócio do funil, com a FICHA do primeiro contato.
//
// O lead pode nascer de um cliente já cadastrado ou criar o cliente na hora —
// quem está atendendo no WhatsApp não pode ser obrigado a sair da tela.
//
// A ficha (planilhas "Formulário de primeiro contato / Briefing" e "Ordem de
// Serviço") entrou como ABAS deste mesmo diálogo, no molde do cadastro de
// cliente: são quase 40 campos, e um formulário único rolando faria o time
// desistir na metade. Quase tudo é opcional; só oito campos são exigidos, e
// apenas para TIRAR o cartão de "Novo lead" (a regra vale no banco, em
// public.lead_exige_coleta). Desde 28/09/2026 os oito moram todos na aba
// Negócio. A equipe do evento, com dias e diária, fica na aba Interno junto do
// atendimento, da coordenação e dos custos (29/09/2026).
//
// As perguntas de apoio da planilha ("Tem algum tema específico?…") viraram o
// "i" de cada campo, que é o padrão do sistema para texto explicativo.
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Briefcase, CalendarClock, ClipboardList, History, Lock, Sofa } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Abas, AreaTexto, Campo, CampoCep, Grade, ListaChips, Secao, Selecao, Texto } from './Campos';
import SelecaoComOutro, { ehOutro } from '@/components/SelecaoComOutro';
import { useClientes, useCrm, useEquipe, useEquipeDoLead, useFicha, usePessoasDoBuffet, useTiposEvento } from '@/hooks/use-crm';
import { totalDaEscala } from '@/lib/escala';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import {
  clienteComTelefone, listarCompromissosDoLead, salvarCliente, salvarEquipeDoLead, salvarFicha, salvarLead,
  type ClienteDoTelefone,
} from '@/lib/crm-store';
import { useDonoDoTelefone } from '@/hooks/use-dono-do-telefone';
import { soDigitos, telefoneE164, telefoneValido } from '@/lib/telefone';
import { donoDoTelefoneNoErro } from '@/lib/telefone-em-uso';
import { invalidarCliente } from '@/lib/cadastro-sync';
import { opcoesDeResponsavel } from '@/lib/pessoas-para-escolher';
import TelefoneJaEmUso from './TelefoneJaEmUso';
import { aoIrParaVisita } from '@/lib/agenda';
import EquipeDoNegocio from '@/components/crm/EquipeDoNegocio';
import {
  BEBIDAS_COMUNS, CANAIS_PROPOSTA, ETAPAS_FUNIL, MOTIVOS_PERDA, ORIGENS, RESTRICOES_COMUNS,
  TIPOS_SERVICO, UFS, coletaFaltando, etapaExigeColeta, etapasVizinhas, formatBRL, mascaraTelefone, passoRecusado,
  podeMoverPara, rotuloDaEtapa, type EtapaFunil, type Lead, type LeadFicha,
} from '@/lib/crm';
import { abaDoCampo, type AbaLead } from './abas-do-negocio';
import AgendaDoNegocio from './AgendaDoNegocio';
import HistoricoDoNegocio from './HistoricoDoNegocio';
import TelefoneInput from '@/components/TelefoneInput';
import { montarEndereco } from '@/components/LocalInput';
import CampoHora from '@/components/CampoHora';
import {
  ajustarHorario, duracaoEntre, formatarDuracao, horaCompleta, horaCurta, somarDuracao, terminaNoDiaSeguinte,
  type Horario,
} from '@/lib/hora';
import CampoDinheiro from '@/components/CampoDinheiro';
import { cn } from '@/lib/utils';
import CodigoBadge from '@/components/CodigoBadge';

type Aba = AbaLead;

const ABAS: { value: Aba; label: string; icone: ComponentType<{ className?: string }> }[] = [
  { value: 'negocio',   label: 'Negócio',   icone: Briefcase },
  { value: 'briefing',  label: 'Briefing',  icone: ClipboardList },
  { value: 'estrutura', label: 'Estrutura', icone: Sofa },
  { value: 'interno',   label: 'Interno',   icone: Lock },
  // Só em negócio já salvo: o compromisso precisa de um negócio para se ligar.
  { value: 'agenda',    label: 'Agenda',    icone: CalendarClock },
  // O dossiê do negócio (pedido do dono, 29/09/2026). Também só em negócio
  // salvo: o que ainda não existe não tem história.
  { value: 'historico', label: 'Histórico', icone: History },
];

type FormState = {
  id?: string;
  cliente_id: string;
  titulo: string;
  tipo_evento_id: string;
  tipo_evento_outro: string;
  etapa_funil: EtapaFunil;
  data_desejada: string;
  pax_estimado: string;
  valor_estimado: string;
  /**
   * O nome do espaço ("Chácara do tio"). O endereço mora na ficha (aba
   * Evento), e o local_evento que se grava é o nome mais esse endereço.
   */
  nome_espaco: string;
  responsavel_usuario_id: string;
  observacoes: string;
  motivo_perda: string;
  /** Texto livre quando o motivo escolhido e "Outro" (coluna irma no banco). */
  motivo_perda_outro: string;
};

/** A ficha na tela: tudo texto, porque campo vazio não é zero nem nulo. */
/** O endereço da ficha numa linha só (a mesma montagem do "Local do evento"). */
function enderecoDaFicha(fc: Pick<FichaState, 'cep' | 'logradouro' | 'numero' | 'complemento' | 'bairro' | 'cidade' | 'uf'>): string {
  return montarEndereco({
    cep: fc.cep.trim(), logradouro: fc.logradouro.trim(), numero: fc.numero.trim(),
    complemento: fc.complemento.trim(), bairro: fc.bairro.trim(), cidade: fc.cidade.trim(), uf: fc.uf.trim(),
  });
}

/** O nome do espaço dentro do local gravado: o que sobra tirando o endereço do fim. */
function nomeDoEspaco(local: string, endereco: string): string {
  const texto = local.trim();
  if (!endereco || !texto.endsWith(endereco)) return texto;
  return texto.slice(0, texto.length - endereco.length).replace(/,\s*$/, '').trim();
}

type FichaState = {
  hora_inicio: string; hora_fim: string; cidade: string;
  cep: string; logradouro: string; numero: string; complemento: string; bairro: string; uf: string;
  empresa_solicitante: string;
  briefing: string; publico: string; tema: string; verba: string; gastronomia: string;
  restricoes: string[]; restricoes_obs: string;
  tipo_servico: string[]; tipo_servico_obs: string;
  bebidas: string[]; bebidas_obs: string; outros_servicos: string;
  estrutura_local: string; restricoes_local: string; mobiliarios: string;
  alimentacao_staff: string; outros_fornecedores: string;
  lugares_sentados: string; qtd_mesas: string;
  pontos_buffet: string; pontos_buffet_tamanho: string;
  apoios_bebida: string; apoios_bebida_tamanho: string;
  mesa_posta: string; mesa_posta_config: string;
  estilo_decoracao: string; estilo_material: string; salao_obs: string;
  proposta_prazo: string; proposta_canal: string; proposta_horario: string;
  atendimento_telefone: string; coordenacao_usuario_id: string; coordenacao_telefone: string;
  cmv: string; custo_staff: string; custo_louca_frete: string;
  custo_outro: string; custo_outro_desc: string;
};

const vazio = (): FormState => ({
  cliente_id: '', titulo: '', tipo_evento_id: '', tipo_evento_outro: '', etapa_funil: 'novo',
  data_desejada: '', pax_estimado: '', valor_estimado: '', nome_espaco: '',
  responsavel_usuario_id: '', observacoes: '', motivo_perda: '', motivo_perda_outro: '',
});

const fichaVazia = (): FichaState => ({
  hora_inicio: '', hora_fim: '', cidade: '',
  cep: '', logradouro: '', numero: '', complemento: '', bairro: '', uf: '', empresa_solicitante: '',
  briefing: '', publico: '', tema: '', verba: '', gastronomia: '',
  restricoes: [], restricoes_obs: '', tipo_servico: [], tipo_servico_obs: '',
  bebidas: [], bebidas_obs: '', outros_servicos: '',
  estrutura_local: '', restricoes_local: '', mobiliarios: '', alimentacao_staff: '',
  outros_fornecedores: '', lugares_sentados: '', qtd_mesas: '', pontos_buffet: '',
  pontos_buffet_tamanho: '', apoios_bebida: '', apoios_bebida_tamanho: '',
  mesa_posta: '', mesa_posta_config: '', estilo_decoracao: '', estilo_material: '',
  salao_obs: '', proposta_prazo: '', proposta_canal: '', proposta_horario: '',
  atendimento_telefone: '', coordenacao_usuario_id: '', coordenacao_telefone: '',
  cmv: '', custo_staff: '', custo_louca_frete: '', custo_outro: '', custo_outro_desc: '',
});

const daFicha = (f: LeadFicha | null | undefined): FichaState => {
  if (!f) return fichaVazia();
  const t = (v: string | null) => v ?? '';
  const n = (v: number | null) => (v == null ? '' : String(v));
  return {
    hora_inicio: horaCurta(f.hora_inicio), hora_fim: horaCurta(f.hora_fim),
    cidade: t(f.cidade), cep: t(f.cep), logradouro: t(f.logradouro), numero: t(f.numero),
    complemento: t(f.complemento), bairro: t(f.bairro), uf: t(f.uf),
    empresa_solicitante: t(f.empresa_solicitante),
    briefing: t(f.briefing), publico: t(f.publico), tema: t(f.tema), verba: t(f.verba),
    gastronomia: t(f.gastronomia),
    restricoes: f.restricoes ?? [], restricoes_obs: t(f.restricoes_obs),
    tipo_servico: f.tipo_servico ?? [], tipo_servico_obs: t(f.tipo_servico_obs),
    bebidas: f.bebidas ?? [], bebidas_obs: t(f.bebidas_obs), outros_servicos: t(f.outros_servicos),
    estrutura_local: t(f.estrutura_local), restricoes_local: t(f.restricoes_local),
    mobiliarios: t(f.mobiliarios), alimentacao_staff: t(f.alimentacao_staff),
    outros_fornecedores: t(f.outros_fornecedores),
    lugares_sentados: n(f.lugares_sentados), qtd_mesas: n(f.qtd_mesas),
    pontos_buffet: n(f.pontos_buffet), pontos_buffet_tamanho: t(f.pontos_buffet_tamanho),
    apoios_bebida: n(f.apoios_bebida), apoios_bebida_tamanho: t(f.apoios_bebida_tamanho),
    mesa_posta: f.mesa_posta == null ? '' : (f.mesa_posta ? 'sim' : 'nao'),
    mesa_posta_config: t(f.mesa_posta_config), estilo_decoracao: t(f.estilo_decoracao),
    estilo_material: t(f.estilo_material), salao_obs: t(f.salao_obs),
    proposta_prazo: t(f.proposta_prazo), proposta_canal: t(f.proposta_canal),
    proposta_horario: horaCurta(f.proposta_horario),
    atendimento_telefone: t(f.atendimento_telefone),
    coordenacao_usuario_id: t(f.coordenacao_usuario_id),
    coordenacao_telefone: t(f.coordenacao_telefone),
    cmv: n(f.cmv), custo_staff: n(f.custo_staff), custo_louca_frete: n(f.custo_louca_frete),
    custo_outro: n(f.custo_outro), custo_outro_desc: t(f.custo_outro_desc),
  };
};

export default function LeadForm({
  aberto, onFechar, lead, abaInicial, etapaDestino, voltaDaPerda, clienteInicial, onSalvo,
}: {
  aberto: boolean;
  onFechar: () => void;
  lead?: Lead | null;
  /** Abre direto numa aba — o aviso do quadro manda para onde falta preencher. */
  abaInicial?: Aba;
  /**
   * A coluna para onde o cartão foi arrastado quando o quadro barrou por falta
   * de dados. O diálogo abre já com essa etapa: salvar completo move o cartão;
   * salvar com falta avisa e leva ao campo, sem fechar. Sem isto a etapa ficava
   * a de antes e o salvar fechava "salvo" com o cartão parado.
   */
  etapaDestino?: EtapaFunil;
  /** Negócio perdido: a etapa em que ele estava, que é para onde ele reabre. */
  voltaDaPerda?: EtapaFunil;
  /** Negócio NOVO já com este cliente (a Precificação abre assim). */
  clienteInicial?: string | null;
  /** Avisa quem abriu que o negócio foi gravado (a Precificação escolhe o novo). */
  onSalvo?: (lead: { id: string; cliente_id: string }) => void;
}) {
  const qc = useQueryClient();
  const { empresaId } = useCrm();
  const { empresaAlvo, podeEditar } = useEscopo();
  // A empresa DO NEGÓCIO decide as listas: editar um negócio da Casa de Arte
  // com o filtro em "Todos os buffets" oferecia clientes e equipe de TODAS as
  // contas — dava para vincular um cliente de outro buffet sem perceber.
  const empresaDoRegistro = lead?.empresa_id ?? empresaAlvo ?? empresaId;
  const { data: clientes } = useClientes(empresaDoRegistro);
  const { data: tipos } = useTiposEvento();
  // Responsável: quem tem login e quem está em Minha equipe sem acesso ainda.
  const { data: pessoas } = usePessoasDoBuffet(empresaDoRegistro);
  const { data: fichaDoBanco, isSuccess: fichaChegou, isError: fichaFalhou } = useFicha(lead?.id);
  // Quem já trabalha neste evento, com os dias e a diária (aba Interno).
  const { data: escalaDoBanco, isSuccess: escalaChegou, isError: escalaFalhou } = useEquipeDoLead(lead?.id);
  // O cadastro da equipe, para a diária de cada um: o Staff segue o total de
  // quem está escalado (pedido do dono, 29/09/2026).
  const { data: pessoasDaEquipe } = useEquipe();
  // Negócio novo não tem ficha para carregar: a consulta nem roda, e esperar
  // por ela deixaria o Salvar desligado para sempre.
  const fichaPronta = !lead || fichaChegou;

  const [aba, setAba] = useState<Aba>('negocio');
  // Tentou tirar o negócio da entrada sem a ficha: os campos que faltam ficam
  // marcados também no negócio novo e no que volta do Perdido.
  const [tentouSair, setTentouSair] = useState(false);
  const [f, setF] = useState<FormState>(vazio());
  const [fc, setFc] = useState<FichaState>(fichaVazia());
  /** De qual negócio é o que está em `fc` (evita reescrever o que foi digitado). */
  const [fichaDe, setFichaDe] = useState<string | null>(null);
  /** Quem trabalha neste evento (com dias e diária), e de qual negócio veio. */
  const [escala, setEscala] = useState<Array<{ pessoaId: string; dias: number; diaria: number | null }>>([]);
  const [escalaDe, setEscalaDe] = useState<string | null>(null);
  // O Staff com gente escalada: o total da equipe, a mesma conta da seção
  // Equipe do evento. Nulo sem ninguém ou enquanto o cadastro não chegou.
  const staffDaEquipe = useMemo(() => {
    if (!escala.length || !pessoasDaEquipe) return null;
    const porId = new Map(pessoasDaEquipe.filter((p) => p.empresa_id === empresaDoRegistro).map((p) => [p.id, p]));
    return totalDaEscala(escala, (id) => porId.get(id));
  }, [escala, pessoasDaEquipe, empresaDoRegistro]);
  // A duração do evento não se grava: é a outra forma de chegar ao término.
  const [duracao, setDuracao] = useState('');
  // A caixa que rola: o aviso de "falta" leva até o primeiro campo marcado.
  const corpoRef = useRef<HTMLDivElement>(null);
  /**
   * O retrato do que estava gravado quando tudo chegou (e depois de cada
   * salvar). O Salvar só acende quando a tela é diferente dele. Nulo enquanto
   * as consultas não chegaram.
   */
  const [base, setBase] = useState<string | null>(null);
  const [recapturar, setRecapturar] = useState(false);
  const [novoCliente, setNovoCliente] = useState(false);
  const [nc, setNc] = useState({ nome: '', telefone: '', email: '', origem: '' });
  // Cliente novo: nome e WhatsApp são obrigatórios, e o WhatsApp é único no
  // buffet. Os dois ficam marcados desde a abertura (ver `faltaNome`).
  /** Quem o salvar descobriu que já tem o WhatsApp digitado (a consulta pode não ter chegado). */
  const [donoNoSalvar, setDonoNoSalvar] = useState<ClienteDoTelefone | null>(null);
  // Contato do solicitante: mora na ficha do CLIENTE, mas se preenche aqui —
  // no primeiro contato ninguém sai do negócio para abrir o cadastro.
  const [contato, setContato] = useState({ email: '', telefone: '', origem: '' });
  const [salvando, setSalvando] = useState(false);
  // O CEP preenche a rua e joga o cursor no número, que é o que ele não sabe.
  const refNumero = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setAba(abaInicial ?? 'negocio');
    setNovoCliente(false);
    setNc({ nome: '', telefone: '', email: '', origem: '' });
    setDonoNoSalvar(null);
    // A ficha do negócio anterior (ou a que este diálogo já mostrou) não pode
    // sobrar: sem isto, abrir outro negócio traria os campos do primeiro.
    setFichaDe(null);
    setFc(fichaVazia());
    setEscalaDe(null);
    setEscala([]);
    setDuracao('');
    setBase(null);
    setRecapturar(false);
    // Veio do arrasto barrado: os campos que faltam já aparecem marcados.
    setTentouSair(!!etapaDestino);
    setF(lead ? {
      id: lead.id,
      cliente_id: lead.cliente_id,
      titulo: lead.titulo ?? '',
      tipo_evento_id: lead.tipo_evento_id ?? '',
      tipo_evento_outro: lead.tipo_evento_outro ?? '',
      etapa_funil: etapaDestino ?? lead.etapa_funil,
      data_desejada: lead.data_desejada ?? '',
      pax_estimado: lead.pax_estimado?.toString() ?? '',
      valor_estimado: lead.valor_estimado?.toString() ?? '',
      // Até a ficha chegar vale o texto inteiro; com ela, sai o endereço (abaixo).
      nome_espaco: lead.local_evento ?? '',
      responsavel_usuario_id: lead.responsavel_usuario_id ?? '',
      observacoes: lead.observacoes ?? '',
      motivo_perda: lead.motivo_perda ?? '',
      motivo_perda_outro: lead.motivo_perda_outro ?? '',
    } : { ...vazio(), cliente_id: clienteInicial ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o cliente inicial só vale ao abrir
  }, [aberto, lead, abaInicial, etapaDestino]);

  /**
   * A ficha chega depois (consulta própria) e entra no estado UMA VEZ por
   * negócio. Antes o efeito rodava a cada volta da consulta: quem começasse a
   * digitar antes de ela chegar via o texto sumir, e uma consulta que falhasse
   * devolvia `undefined`, que virava ficha vazia — e o salvar gravava vazio por
   * cima dos quarenta campos.
   */
  useEffect(() => {
    if (!aberto || !lead || !fichaChegou || fichaDe === lead.id) return;
    const ficha = daFicha(fichaDoBanco);
    setFc(ficha);
    setFichaDe(lead.id);
    const entre = horaCompleta(ficha.hora_inicio) && horaCompleta(ficha.hora_fim)
      ? duracaoEntre(ficha.hora_inicio, ficha.hora_fim) : null;
    setDuracao(entre == null ? '' : formatarDuracao(entre));
    // O local gravado é "nome do espaço, endereço": o nome é o que sobra
    // tirando o endereço da ficha do fim. Texto antigo, que não termina com o
    // endereço da ficha, fica inteiro como nome.
    setF((a) => ({ ...a, nome_espaco: nomeDoEspaco(lead.local_evento ?? '', enderecoDaFicha(ficha)) }));
  }, [aberto, lead, fichaChegou, fichaDoBanco, fichaDe]);

  /** Mesma regra da ficha: entra uma vez por negócio e só depois de chegar. */
  useEffect(() => {
    if (!aberto || !lead || !escalaChegou || escalaDe === lead.id) return;
    setEscala((escalaDoBanco ?? []).map((p) => ({ pessoaId: p.pessoa_id, dias: p.dias, diaria: p.diaria })));
    setEscalaDe(lead.id);
  }, [aberto, lead, escalaChegou, escalaDoBanco, escalaDe]);

  const clienteEscolhido = useMemo(
    () => (clientes ?? []).find((c) => c.id === f.cliente_id),
    [clientes, f.cliente_id],
  );
  // O contato volta ao que está no cadastro a cada abertura: cancelar tem que
  // descartar o que foi digitado, e sem `aberto` na lista o texto sobrevivia
  // ao fechar e era gravado no salvar seguinte.
  useEffect(() => {
    if (!aberto) return;
    setContato({
      email: clienteEscolhido?.email ?? '',
      telefone: clienteEscolhido?.telefone ?? '',
      origem: clienteEscolhido?.origem ?? '',
    });
  }, [aberto, clienteEscolhido]);

  /*
    TEM O QUE SALVAR? O retrato é tudo que o salvar grava: o negócio, a ficha,
    a equipe, o contato e o cliente novo. A duração fica de fora (ela é conta
    do início e do término, que já estão na ficha).

    O retrato de partida só é tirado quando TUDO chegou: a ficha, a escala, a
    lista de clientes e o contato já copiado do cadastro. Tirado antes, a
    chegada de cada consulta pareceria uma mudança da pessoa.
  */
  const retrato = JSON.stringify({ f, fc, escala, contato, novoCliente, nc });
  const contatoEmDia = !clienteEscolhido || (
    contato.email === (clienteEscolhido.email ?? '')
    && contato.telefone === (clienteEscolhido.telefone ?? '')
    && contato.origem === (clienteEscolhido.origem ?? ''));
  const tudoChegou = !lead || (
    fichaDe === lead.id && (escalaDe === lead.id || escalaFalhou) && clientes !== undefined && contatoEmDia);
  useEffect(() => {
    if (!aberto || base !== null || !tudoChegou) return;
    // Vindo do arrasto, a etapa de destino é uma mudança a salvar: o retrato
    // guarda a etapa de antes, e o Salvar já abre aceso.
    setBase(JSON.stringify({
      f: { ...f, etapa_funil: lead?.etapa_funil ?? f.etapa_funil }, fc, escala, contato, novoCliente, nc,
    }));
  }, [aberto, base, tudoChegou, f, fc, escala, contato, novoCliente, nc, lead?.etapa_funil]);
  // Depois de salvar, o que está na tela passa a ser o gravado.
  useEffect(() => {
    if (!recapturar) return;
    setBase(retrato);
    setRecapturar(false);
  }, [recapturar, retrato]);
  const semMudanca = base !== null && retrato === base;

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));
  const setFicha = <K extends keyof FichaState>(k: K, v: FichaState[K]) =>
    setFc((atual) => ({ ...atual, [k]: v }));

  // O WhatsApp do cliente novo já é de alguém do buffet? Então o negócio usa
  // esse cliente em vez de nascer com um segundo cadastro da mesma pessoa.
  const cadastrandoCliente = aberto && novoCliente && !f.id;
  const donoConsultado = useDonoDoTelefone(empresaDoRegistro, nc.telefone, null, cadastrandoCliente);
  const donoDoNovo = cadastrandoCliente ? donoConsultado ?? donoNoSalvar : null;
  // O celular trocado na aba Evento vai para o cadastro do cliente escolhido:
  // o mesmo aviso, sem a opção de usar o outro (o negócio já tem cliente).
  const trocouCelular = !!clienteEscolhido && (clienteEscolhido.telefone ?? '') !== contato.telefone;
  const donoDoCelular = useDonoDoTelefone(
    clienteEscolhido?.empresa_id, contato.telefone, clienteEscolhido?.id, aberto && !novoCliente && trocouCelular,
  );

  /** Troca o cadastro novo pelo cliente que já tem o número. */
  const usarClienteExistente = (dono: ClienteDoTelefone) => {
    setNovoCliente(false);
    setNc({ nome: '', telefone: '', email: '', origem: '' });
    setDonoNoSalvar(null);
    set('cliente_id', dono.id);
    // A lista do seletor pode não ter esse cliente ainda (cadastrado agora por
    // outra pessoa): lida de novo, ele aparece escolhido.
    qc.invalidateQueries({ queryKey: ['crm', 'clientes'] });
    toast.success(`${dono.nome} ficou como cliente deste negócio.`);
  };

  /** O WhatsApp do cliente novo é de outro cliente: diz de quem e para onde olhar. */
  const avisarNovoRepetido = (dono: ClienteDoTelefone | null) => {
    setAba('negocio');
    toast.error('Este WhatsApp já é de outro cliente.', {
      description: dono
        ? `O número já está no cadastro de ${dono.nome}. Use esse cliente no negócio.`
        : 'O número já está no cadastro de outro cliente deste buffet.',
    });
  };

  /** O WhatsApp trocado do cliente (aba Negócio) é de outro cliente. */
  const avisarCelularRepetido = (dono: ClienteDoTelefone | null) => {
    setAba('negocio');
    toast.error(dono ? `Este WhatsApp já é de ${dono.nome}.` : 'Este WhatsApp já é de outro cliente.', {
      description: 'Cada cliente tem um WhatsApp só dele no buffet. Confira o número.',
    });
  };

  // O que falta para o cartão poder sair de "Novo lead". A mesma conta roda no
  // banco; aqui é para avisar antes, com o campo na mão.
  // O local que vai para o negócio: o nome do espaço e o endereço logo abaixo dele.
  const enderecoDoEvento = enderecoDaFicha(fc);
  const localDoEvento = [f.nome_espaco.trim(), enderecoDoEvento].filter(Boolean).join(', ');

  const faltando = useMemo(
    () => coletaFaltando(
      {
        tipo_evento_id: f.tipo_evento_id || null,
        data_desejada: f.data_desejada || null,
        pax_estimado: f.pax_estimado ? Number(f.pax_estimado) : null,
        local_evento: localDoEvento || null,
      },
      { cidade: fc.cidade, hora_inicio: fc.hora_inicio, hora_fim: fc.hora_fim, tipo_servico: fc.tipo_servico },
    ),
    [f.tipo_evento_id, f.data_desejada, f.pax_estimado, localDoEvento,
     fc.cidade, fc.hora_inicio, fc.hora_fim, fc.tipo_servico],
  );

  // Onde marcar o que falta: enquanto o negócio está em Novo lead (a única
  // etapa em que a ficha cobra) ou depois de uma tentativa barrada de sair.
  // O campo ganha a borda vermelha e a aba dele, um ponto vermelho.
  // A etapa escolhida pede a coleta (sair de Novo lead, ou voltar do Perdido
  // para depois dele): o salvar recusaria com falta, então os campos marcam.
  const exigeColeta = etapaExigeColeta(lead?.etapa_funil ?? 'novo', f.etapa_funil);
  const mostrarFalta = lead?.etapa_funil === 'novo' || tentouSair || exigeColeta;
  const falta = (campo: string) => mostrarFalta && faltando.includes(campo);

  /*
    OBRIGATÓRIOS (pedido da dona, 16/10/2026): borda vermelha desde a abertura
    e o Salvar só libera preenchido. É a mesma conta que o salvar() recusa; as
    conferências de lá continuam como segurança.
  */
  const cadastroNovo = novoCliente && !f.id;
  const faltaNome = cadastroNovo && !nc.nome.trim();
  // O WhatsApp do cliente novo: vazio, inválido ou já de outro cliente do buffet.
  const faltaTelefoneNovo = cadastroNovo && (!telefoneValido(nc.telefone) || !!donoDoNovo);
  const faltaCliente = !novoCliente && !f.cliente_id;
  // O WhatsApp do cliente escolhido só é cobrado quando o contato muda, que é
  // quando o salvar regrava o cadastro dele: vazio, inválido ou de outro cliente.
  const mudouContato = !!clienteEscolhido && (
    (clienteEscolhido.email ?? '') !== contato.email
    || trocouCelular
    || (clienteEscolhido.origem ?? '') !== contato.origem);
  const faltaCelular = !novoCliente && mudouContato && (!telefoneValido(contato.telefone) || !!donoDoCelular);
  const faltaMotivo = f.etapa_funil === 'perdido' && !f.motivo_perda;
  const faltaColeta = exigeColeta && faltando.length > 0;
  const faltaObrigatorio =
    faltaNome || faltaTelefoneNovo || faltaCliente || faltaCelular || faltaMotivo || faltaColeta;
  // O que falta na aba Negócio também acende o ponto dela (o cliente, o
  // WhatsApp, o motivo da perda); os campos da coleta seguem a regra de cima.
  const faltaNoNegocio = faltaNome || faltaTelefoneNovo || faltaCliente || faltaCelular || faltaMotivo;
  const abasComAlerta = (lead ? ABAS : ABAS.filter((a) => a.value !== 'agenda' && a.value !== 'historico')).map((a) => ({
    ...a,
    alerta: (mostrarFalta && faltando.some((campo) => abaDoCampo(campo) === a.value))
      || (a.value === 'negocio' && (faltaNoNegocio || !!donoDoCelular)),
  }));

  const diaDaSemana = f.data_desejada
    ? format(parseISO(f.data_desejada), 'EEEE', { locale: ptBR })
    : '';

  // O catálogo de tipos de cada buffet termina em "Outro". Como o valor do
  // campo é o ID do tipo, quem sabe se é "Outro" é o NOME da linha escolhida.
  const tipoEscolhido = (tipos ?? []).find((t) => t.id === f.tipo_evento_id);
  const tipoEhOutro = ehOutro(tipoEscolhido?.nome ?? '');
  // Quem ainda não tem login aparece com "(sem acesso)", como na agenda. Quem
  // saiu da equipe não é oferecido, mas o negócio que já era dele continua
  // mostrando o nome (29/09/2026, ver opcoesDeResponsavel).
  const equipe = opcoesDeResponsavel(pessoas, [f.responsavel_usuario_id, fc.coordenacao_usuario_id]);

  /** Um campo do horário mudou: início, duração e término, um calculando o outro. */
  const mudarHorario = (campo: keyof Horario, valor: string) => {
    const h = ajustarHorario({ inicio: fc.hora_inicio, duracao, fim: fc.hora_fim }, campo, valor);
    setFc((a) => ({ ...a, hora_inicio: h.inicio, hora_fim: h.fim }));
    setDuracao(h.duracao);
  };

  /**
   * Leva ao primeiro campo que falta: a aba dele e, depois de ela aparecer, o
   * campo no meio da tela e com o cursor. Sem isto a pessoa lia a lista no
   * aviso e tinha de caçar cada campo.
   */
  const irParaOQueFalta = () => {
    setAba(abaDoCampo(faltando[0]));
    window.setTimeout(() => {
      const campo = corpoRef.current?.querySelector<HTMLElement>('[data-falta="true"]');
      if (!campo) return;
      campo.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      const alvo = campo.querySelector<HTMLElement>('input, textarea, [role="combobox"], button');
      alvo?.focus({ preventScroll: true });
    }, 60);
  };
  const dinheiro = (v: string) => (v === '' ? 0 : Number(v));

  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const txt = (v: string) => (v.trim() === '' ? null : v.trim());

  async function salvar() {
    if (!empresaDoRegistro) return;

    let clienteId = f.cliente_id;

    if (novoCliente) {
      // Nome e WhatsApp são o mínimo do cadastro novo; o resto do cliente se
      // completa com o tempo, na ficha dele.
      if (!nc.nome.trim()) { setAba('negocio'); toast.error('Informe o nome do cliente.'); return; }
      if (!soDigitos(nc.telefone)) { setAba('negocio'); toast.error('Informe o WhatsApp do cliente.'); return; }
      if (!telefoneValido(nc.telefone)) {
        setAba('negocio');
        toast.error('O WhatsApp não é um número válido.', { description: 'Confira o país e o número.' });
        return;
      }
      if (donoDoNovo) { avisarNovoRepetido(donoDoNovo); return; }
    } else if (!clienteId) {
      toast.error('Escolha o cliente do negócio.');
      return;
    }

    // Ficha que não chegou não pode ser gravada: o upsert manda a ficha
    // INTEIRA, e o que está na tela seria o vazio do estado inicial.
    if (lead && !fichaChegou) {
      toast.error(fichaFalhou ? 'Não foi possível ler a ficha deste negócio' : 'A ficha ainda está carregando', {
        description: fichaFalhou
          ? 'Feche e abra o negócio de novo. Salvar agora apagaria o que já está preenchido.'
          : 'Espere um instante e salve de novo.',
      });
      return;
    }

    // Um passo por vez (pedido do dono, 28/09/2026). O seletor já só oferece os
    // passos permitidos; isto segura o que chegar por fora dele. A etapa de
    // destino que o quadro mandou já passou pela mesma conferência lá.
    if (lead && f.etapa_funil !== lead.etapa_funil && f.etapa_funil !== etapaDestino
      && !podeMoverPara(lead.etapa_funil, f.etapa_funil, voltaDaPerda)) {
      toast.error('Um passo de cada vez', { description: passoRecusado(lead.etapa_funil, voltaDaPerda) });
      return;
    }

    // A trava do "Novo lead". Vale também no negócio NOVO, que nasce em "Novo
    // lead": sem isto bastava criar o negócio já em "Qualificado" para nunca
    // mais ser cobrado. O banco recusaria de qualquer jeito; aqui a recusa vem
    // com o nome dos campos e a aba já aberta onde eles estão.
    if (faltaColeta) {
      setTentouSair(true);
      irParaOQueFalta();
      toast.error(`Para mover para ${rotuloDaEtapa(f.etapa_funil)}, complete os dados que faltam`, {
        description: `Falta preencher: ${faltando.join(', ')}.`,
      });
      return;
    }

    // Degustação ou visita só com ela marcada, como no arrasto do funil. Aqui a
    // recusa leva para a aba Agenda, onde se marca.
    if (f.etapa_funil === 'visita' && lead?.etapa_funil !== 'visita') {
      if (salvando) return;
      if (!lead) {
        toast.error('Marque a degustação ou a visita antes', {
          description: 'Salve o negócio numa etapa anterior e marque a degustação ou a visita na aba Agenda.',
        });
        return;
      }
      let passo: ReturnType<typeof aoIrParaVisita>;
      setSalvando(true);
      try {
        passo = aoIrParaVisita(await qc.fetchQuery({
          queryKey: ['crm', 'compromissos', 'lead', lead.id],
          queryFn: () => listarCompromissosDoLead(lead.id),
          staleTime: 0,
        }));
      } catch {
        setSalvando(false);
        toast.error('Não foi possível conferir a agenda deste negócio');
        return;
      }
      if (passo !== 'mover') {
        setSalvando(false);
        setAba('agenda');
        toast.error('Marque a degustação ou a visita antes', {
          description: passo === 'marcar'
            ? 'Marque aqui na agenda do negócio. Depois é só salvar de novo.'
            : 'Tem um pedido esperando confirmação aqui na agenda do negócio. Confirme e salve de novo.',
        });
        return;
      }
    }

    setSalvando(true);
    try {
      if (novoCliente) {
        const telefone = telefoneE164(nc.telefone);
        // Confere de novo na hora de criar: a consulta da tela pode não ter
        // chegado. Se ela falhar, segue: o índice único do banco recusa igual.
        const dono = await clienteComTelefone(empresaDoRegistro, telefone).catch(() => null);
        if (dono) {
          setDonoNoSalvar(dono);
          avisarNovoRepetido(dono);
          return;
        }
        const criado = await salvarCliente({
          empresa_id: empresaDoRegistro,
          nome: nc.nome.trim(),
          telefone,
          email: txt(nc.email),
          origem: nc.origem || null,
          status: 'lead',
        });
        clienteId = criado.id;
        // O cliente já existe a partir daqui, como o negócio logo abaixo: o
        // diálogo passa a apontar para ele. Sem isto, uma falha adiante (ficha,
        // escala, rede) deixava o cadastro novo aberto, a consulta do WhatsApp
        // achava o cliente recém-criado como se fosse outro e o Salvar seguinte
        // era barrado com "já é de outro cliente".
        setNovoCliente(false);
        setNc({ nome: '', telefone: '', email: '', origem: '' });
        setDonoNoSalvar(null);
        set('cliente_id', criado.id);
        invalidarCliente(qc, criado.id);
      } else if (clienteEscolhido) {
        // Só vai ao banco o que mudou de fato na ficha do cliente.
        if (mudouContato) {
          // O celular É o WhatsApp do cadastro: obrigatório e único no buffet.
          if (!soDigitos(contato.telefone)) {
            setAba('negocio');
            toast.error('O WhatsApp do cliente é obrigatório.', {
              description: 'Ele fica no cadastro do cliente e não pode ficar vazio.',
            });
            return;
          }
          if (!telefoneValido(contato.telefone)) {
            setAba('negocio');
            toast.error('O WhatsApp do cliente não é um número válido.');
            return;
          }
          if (trocouCelular) {
            const dono = donoDoCelular
              ?? await clienteComTelefone(clienteEscolhido.empresa_id, contato.telefone, clienteEscolhido.id).catch(() => null);
            if (dono) { avisarCelularRepetido(dono); return; }
          }
          await salvarCliente({
            id: clienteEscolhido.id,
            empresa_id: clienteEscolhido.empresa_id,
            email: txt(contato.email),
            // Só reescreve o número quando ele mudou: o que já estava gravado
            // vai como está.
            telefone: trocouCelular ? telefoneE164(contato.telefone) : contato.telefone,
            origem: contato.origem || null,
          });
          // O contato mudou o cadastro do cliente: a ficha dele, a lista e
          // as telas que mostram o cliente ficam sabendo (antes, só a lista).
          invalidarCliente(qc, clienteEscolhido.id);
        }
      }

      const dadosDoLead = {
        empresa_id: empresaDoRegistro,
        cliente_id: clienteId,
        titulo: txt(f.titulo),
        tipo_evento_id: f.tipo_evento_id || null,
        // Só grava o texto livre quando o tipo escolhido é "Outro".
        tipo_evento_outro: tipoEhOutro ? txt(f.tipo_evento_outro) : null,
        data_desejada: f.data_desejada || null,
        pax_estimado: num(f.pax_estimado),
        valor_estimado: num(f.valor_estimado),
        local_evento: txt(localDoEvento),
        responsavel_usuario_id: f.responsavel_usuario_id || null,
        observacoes: txt(f.observacoes),
        motivo_perda: f.etapa_funil === 'perdido' ? (f.motivo_perda || null) : null,
        // So grava o texto livre quando o motivo E "Outro": senao fica lixo de
        // uma escolha que nao existe mais.
        motivo_perda_outro:
          f.etapa_funil === 'perdido' && ehOutro(f.motivo_perda)
            ? txt(f.motivo_perda_outro)
            : null,
      };

      // ORDEM: a ficha PRIMEIRO, depois o negócio. A trava do banco lê a ficha
      // que está gravada, então quem preenche a cidade e muda a etapa no mesmo
      // salvar seria barrado pelo dado que acabou de digitar.
      const idExistente = f.id;
      const leadId = idExistente
        ? idExistente
        : await salvarLead({ ...dadosDoLead, etapa_funil: f.etapa_funil });
      // O negócio já existe a partir daqui. Guardar o id agora evita que uma
      // falha na ficha, seguida de um segundo clique em Salvar, crie um
      // negócio duplicado no lugar de completar o primeiro.
      if (!idExistente) setF((atual) => ({ ...atual, id: leadId }));

      await salvarFicha({
        lead_id: leadId,
        empresa_id: empresaDoRegistro,
        hora_inicio: horaCompleta(fc.hora_inicio) ? fc.hora_inicio : null,
        hora_fim: horaCompleta(fc.hora_fim) ? fc.hora_fim : null,
        cidade: txt(fc.cidade),
        cep: txt(fc.cep),
        logradouro: txt(fc.logradouro),
        numero: txt(fc.numero),
        complemento: txt(fc.complemento),
        bairro: txt(fc.bairro),
        uf: txt(fc.uf),
        // Sem campo na tela desde 29/09/2026 (repetia o nome do cliente): o
        // que já estava gravado volta igual.
        empresa_solicitante: txt(fc.empresa_solicitante),
        briefing: txt(fc.briefing),
        publico: txt(fc.publico),
        tema: txt(fc.tema),
        verba: txt(fc.verba),
        gastronomia: txt(fc.gastronomia),
        restricoes: fc.restricoes,
        restricoes_obs: txt(fc.restricoes_obs),
        tipo_servico: fc.tipo_servico,
        tipo_servico_obs: txt(fc.tipo_servico_obs),
        bebidas: fc.bebidas,
        bebidas_obs: txt(fc.bebidas_obs),
        outros_servicos: txt(fc.outros_servicos),
        estrutura_local: txt(fc.estrutura_local),
        restricoes_local: txt(fc.restricoes_local),
        mobiliarios: txt(fc.mobiliarios),
        alimentacao_staff: txt(fc.alimentacao_staff),
        outros_fornecedores: txt(fc.outros_fornecedores),
        lugares_sentados: num(fc.lugares_sentados),
        qtd_mesas: num(fc.qtd_mesas),
        pontos_buffet: num(fc.pontos_buffet),
        pontos_buffet_tamanho: txt(fc.pontos_buffet_tamanho),
        apoios_bebida: num(fc.apoios_bebida),
        apoios_bebida_tamanho: txt(fc.apoios_bebida_tamanho),
        mesa_posta: fc.mesa_posta === '' ? null : fc.mesa_posta === 'sim',
        mesa_posta_config: txt(fc.mesa_posta_config),
        estilo_decoracao: txt(fc.estilo_decoracao),
        estilo_material: txt(fc.estilo_material),
        salao_obs: txt(fc.salao_obs),
        proposta_prazo: fc.proposta_prazo || null,
        proposta_canal: fc.proposta_canal || null,
        proposta_horario: horaCompleta(fc.proposta_horario) ? fc.proposta_horario : null,
        atendimento_telefone: fc.atendimento_telefone || null,
        coordenacao_usuario_id: fc.coordenacao_usuario_id || null,
        coordenacao_telefone: fc.coordenacao_telefone || null,
        cmv: num(fc.cmv),
        // Com alguém escalado, o Staff é o total da equipe (e só com o cadastro
        // dela carregado, senão a diária do cadastro contaria zero). Sem
        // ninguém, vale o que foi digitado.
        custo_staff: staffDaEquipe ?? num(fc.custo_staff),
        custo_louca_frete: num(fc.custo_louca_frete),
        custo_outro: num(fc.custo_outro),
        custo_outro_desc: txt(fc.custo_outro_desc),
      });

      // A escala só é gravada quando a lista que está na tela veio DESTE
      // negócio. Sem esta guarda, salvar antes de a consulta chegar mandaria
      // uma lista vazia e apagaria a escala inteira do evento.
      if (!idExistente || escalaDe === leadId) {
        await salvarEquipeDoLead({ leadId, empresaId: empresaDoRegistro, pessoas: escala });
      }

      if (idExistente) {
        // A etapa só vai quando a pessoa a mudou neste diálogo. A aba Agenda pode
        // ter movido o negócio (degustação confirmada, falta) com o diálogo
        // aberto, e mandar a etapa com que ele abriu desfaria isso sem aviso.
        const mudouEtapa = f.etapa_funil !== lead?.etapa_funil;
        await salvarLead({ ...dadosDoLead, id: idExistente, ...(mudouEtapa ? { etapa_funil: f.etapa_funil } : {}) });
      }

      qc.invalidateQueries({ queryKey: ['crm', 'leads'] });
      // A agenda guarda a etapa do negócio junto de cada compromisso.
      qc.invalidateQueries({ queryKey: ['crm', 'compromissos'] });
      qc.invalidateQueries({ queryKey: ['crm', 'fichas-coleta'] });
      qc.invalidateQueries({ queryKey: ['crm', 'ficha', leadId] });
      qc.invalidateQueries({ queryKey: ['crm', 'equipe-do-lead', leadId] });
      // A escala deste evento muda o aviso de "em outro evento" dos outros.
      qc.invalidateQueries({ queryKey: ['crm', 'escala-do-dia'] });
      toast.success(idExistente ? 'Negócio atualizado.' : 'Negócio criado.');
      onSalvo?.({ id: leadId, cliente_id: clienteId });
      // A janela fica aberta (pedido do dono): fecha no X ou no clique fora.
      // No negócio que acabou de nascer, a escala da tela é a dele: sem isto o
      // segundo salvar não gravaria a equipe.
      if (!idExistente) setEscalaDe(leadId);
      setRecapturar(true);
    } catch (e) {
      // O banco recusou o WhatsApp repetido (alguém gravou o mesmo número entre
      // a conferência e o salvar): o mesmo aviso de antes, no campo certo.
      const dono = donoDoTelefoneNoErro(e);
      if (dono !== undefined) {
        if (novoCliente) {
          if (dono) setDonoNoSalvar(dono);
          avisarNovoRepetido(dono);
        } else {
          avisarCelularRepetido(dono);
        }
        return;
      }
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      {/* Altura fixa, como no cadastro de cliente: sem isto o diálogo pula de
          tamanho a cada troca de aba, porque cada uma tem um número de campos. */}
      <DialogContent className="grid h-[calc(100dvh-1.5rem)] max-w-3xl grid-rows-[auto_auto_minmax(0,1fr)_auto] overflow-hidden sm:h-[640px] sm:max-h-[calc(100dvh-3rem)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {f.id ? 'Editar negócio' : 'Novo negócio'}
            <CodigoBadge codigo={lead?.codigo} title="Código do negócio" />
          </DialogTitle>
        </DialogHeader>

        <Abas abas={abasComAlerta} ativa={aba} onChange={setAba} />

        {/* A margem negativa com o padding devolve o espaço do anel de foco:
            sem ela o contorno âmbar do campo sai cortado na caixa que rola. */}
        <div ref={corpoRef} className="scroll-fino -mx-1.5 overflow-y-auto px-1.5 py-2">
          {aba === 'negocio' && (
            <Secao>
              {/* Sempre que a etapa pede a coleta e falta algo: com o Salvar
                  apagado, é este aviso que diz o porquê. */}
              {faltaColeta && (
                <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-[13px] text-foreground">
                  <p className="font-medium">
                    Para mover para {rotuloDaEtapa(f.etapa_funil)}, complete os campos marcados em vermelho.
                  </p>
                  <p className="mt-0.5 text-muted-foreground">Falta preencher: {faltando.join(', ')}.</p>
                </div>
              )}
              {!f.id && (
                <div className="flex gap-2">
                  {[
                    { v: false, t: 'Cadastrado' },
                    { v: true, t: 'Cadastrar' },
                  ].map(({ v, t }) => (
                    <button
                      key={String(v)}
                      type="button"
                      onClick={() => setNovoCliente(v)}
                      className={
                        'rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors ' +
                        (novoCliente === v
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border text-muted-foreground hover:text-foreground')
                      }
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}

              {novoCliente && !f.id ? (
                <Grade cols={3}>
                  <Campo label="Nome do cliente *" className="col-span-2" falta={faltaNome}>
                    <Texto value={nc.nome} onChange={(e) => setNc({ ...nc, nome: e.target.value })} autoFocus />
                  </Campo>
                  <Campo
                    label="WhatsApp *"
                    className="col-span-2"
                    falta={faltaTelefoneNovo}
                    dica="Obrigatório e único no buffet: se o número já for de um cliente, o negócio usa esse cliente."
                  >
                    <TelefoneInput
                      rotulo="WhatsApp do cliente"
                      value={nc.telefone}
                      onChange={(v) => { setNc({ ...nc, telefone: v }); setDonoNoSalvar(null); }}
                    />
                  </Campo>
                  {donoDoNovo && (
                    <TelefoneJaEmUso
                      className="col-span-2 sm:col-span-3"
                      cliente={donoDoNovo}
                      onAbrir={onFechar}
                      onUsar={() => usarClienteExistente(donoDoNovo)}
                      rotuloUsar={`Usar ${donoDoNovo.nome} neste negócio`}
                    />
                  )}
                  <Campo label="E-mail" className="col-span-2">
                    <Texto
                      type="email"
                      value={nc.email}
                      onChange={(e) => setNc({ ...nc, email: e.target.value })}
                    />
                  </Campo>
                  <Campo label="Como conheceu">
                    <Selecao
                      value={nc.origem}
                      onChange={(v) => setNc({ ...nc, origem: v })}
                      vazio="Não informado"
                      options={ORIGENS}
                    />
                  </Campo>
                </Grade>
              ) : (
                <Campo label="Cliente *" falta={faltaCliente}>
                  <Selecao
                    value={f.cliente_id}
                    onChange={(v) => set('cliente_id', v)}
                    vazio="Escolha o cliente"
                    options={(clientes ?? []).map((c) => ({
                      value: c.id,
                      label: c.nome,
                      // Telefone na segunda linha: é o que separa dois clientes
                      // com o mesmo nome.
                      detalhe: c.telefone ? mascaraTelefone(c.telefone) : undefined,
                    }))}
                    disabled={!!f.id}
                  />
                </Campo>
              )}

              {/* O contato do cliente, logo abaixo dele (antes na aba Evento,
                  em "Solicitante"; pedido do dono, 29/09/2026). É o cadastro do
                  próprio cliente: mudar aqui muda lá. */}
              {!novoCliente && clienteEscolhido && (
                <Grade>
                  <Campo
                    label="WhatsApp *"
                    className="col-span-2 sm:col-span-1"
                    falta={faltaCelular || !!donoDoCelular}
                    dica="Vai para o cadastro do cliente. É obrigatório e único no buffet."
                  >
                    <TelefoneInput
                      rotulo="WhatsApp do cliente"
                      value={contato.telefone}
                      onChange={(v) => setContato({ ...contato, telefone: v })}
                    />
                  </Campo>
                  <Campo label="E-mail" className="col-span-2 sm:col-span-1" dica="Vai para o cadastro do cliente">
                    <Texto
                      type="email"
                      value={contato.email}
                      onChange={(e) => setContato({ ...contato, email: e.target.value })}
                    />
                  </Campo>
                  {donoDoCelular && <TelefoneJaEmUso className="col-span-2" cliente={donoDoCelular} onAbrir={onFechar} />}
                  <Campo label="Como conheceu" className="col-span-2 sm:col-span-1">
                    <Selecao
                      value={contato.origem}
                      onChange={(v) => setContato({ ...contato, origem: v })}
                      vazio="Não informado"
                      options={ORIGENS}
                    />
                  </Campo>
                </Grade>
              )}

              <Grade>
                <Campo label="Título do negócio" dica="Ex.: Casamento Ana & João" className="col-span-2">
                  <Texto value={f.titulo} onChange={(e) => set('titulo', e.target.value)} />
                </Campo>
                <Campo falta={falta('tipo de evento')} label="Tipo de evento">
                  <Selecao
                    value={f.tipo_evento_id}
                    onChange={(v) => {
                      set('tipo_evento_id', v);
                      // Trocou para um tipo da lista: o texto de "Outro" não
                      // faz mais sentido e viraria lixo no relatório.
                      const nome = (tipos ?? []).find((t) => t.id === v)?.nome ?? '';
                      if (!ehOutro(nome)) set('tipo_evento_outro', '');
                    }}
                    vazio="Sem tipo"
                    options={(tipos ?? []).map((t) => ({ value: t.id, label: t.nome }))}
                  />
                </Campo>
                {/* "Outro" pergunta qual: sem isto, metade dos eventos do
                    buffet vira "Outro" e ninguém sabe o que eram. */}
                {tipoEhOutro && (
                  <Campo label="Qual é o tipo?">
                    <Texto
                      value={f.tipo_evento_outro}
                      maxLength={120}
                      onChange={(e) => set('tipo_evento_outro', e.target.value)}
                    />
                  </Campo>
                )}
                {/* Negócio novo nasce em Novo lead e anda pelo quadro: sem o
                    seletor aqui, não há como ele já nascer lá na frente. */}
                {lead && (
                  <Campo label="Etapa do funil" dica="O negócio anda uma etapa por vez, para a frente ou para trás. Perdido vale de qualquer etapa aberta.">
                    <Selecao
                      value={f.etapa_funil}
                      onChange={(v) => set('etapa_funil', v as EtapaFunil)}
                      options={ETAPAS_FUNIL
                        .filter((e) => e.value === lead.etapa_funil || e.value === f.etapa_funil
                          || etapasVizinhas(lead.etapa_funil, voltaDaPerda).includes(e.value))
                        .map((e) => ({ value: e.value, label: e.label }))}
                    />
                  </Campo>
                )}
                <Campo falta={falta('data desejada')} label="Data desejada">
                  <Texto type="date" value={f.data_desejada} onChange={(e) => set('data_desejada', e.target.value)} />
                  {diaDaSemana && <span className="text-[12px] capitalize text-muted-foreground">{diaDaSemana}</span>}
                </Campo>
                <Campo falta={falta('convidados')} label="Convidados (estimativa)">
                  {/* Número de pessoas: inteiro, não negativo. O `type=number` puro
                      aceitava "12,5" e "-3" — e meio convidado não existe. */}
                  <Texto
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    placeholder="Ex.: 150"
                    value={f.pax_estimado}
                    onChange={(e) => set('pax_estimado', e.target.value.replace(/\D/g, ''))}
                  />
                </Campo>

                {/* O HORÁRIO em três campos, um calculando o outro: início mais
                    a duração dá o término, e início mais término dá a duração.
                    Só o início e o término vão para a ficha. */}
                <div className="col-span-2 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
                  <Campo falta={falta('horário de início')} label="Início" dica="Que horas o evento começa para o convidado">
                    <CampoHora value={fc.hora_inicio} onChange={(v) => mudarHorario('inicio', v)} />
                  </Campo>
                  <Campo label="Duração (horas)" dica="Digite as horas (4, 4,5 ou 4:30) e o término sai sozinho. Ou digite o término e a duração sai sozinha.">
                    <Texto
                      inputMode="decimal"
                      value={duracao}
                      maxLength={5}
                      placeholder="Ex.: 4"
                      onChange={(e) => mudarHorario('duracao', e.target.value)}
                    />
                    {/* As durações de sempre num toque: com o início escrito, o
                        término sai na hora. */}
                    <span className="flex gap-1">
                      {['3', '4', '5', '6'].map((h) => (
                        <button
                          key={h}
                          type="button"
                          aria-label={`Duração de ${h} horas`}
                          onClick={() => mudarHorario('duracao', h)}
                          className={cn(
                            'rounded-md border px-2 py-0.5 text-[12px] font-medium tabular-nums transition-colors',
                            duracao === h
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {h}h
                        </button>
                      ))}
                    </span>
                  </Campo>
                  <Campo falta={falta('horário de término')} label="Término">
                    <CampoHora
                      value={fc.hora_fim}
                      onChange={(v) => mudarHorario('fim', v)}
                      placeholder="Ex.: 23:00"
                      sugestao={horaCompleta(fc.hora_inicio) ? somarDuracao(fc.hora_inicio, 240) : '23:00'}
                    />
                    {terminaNoDiaSeguinte(fc.hora_inicio, fc.hora_fim) && (
                      <span className="text-[12px] text-muted-foreground">No dia seguinte</span>
                    )}
                  </Campo>
                </div>

                <Campo
                  falta={falta('local')}
                  label="Nome do espaço"
                  dica="Salão, chácara ou a casa da família. O endereço vem logo abaixo: o CEP preenche a rua, o bairro e a cidade."
                  className="col-span-2"
                >
                  <Texto
                    value={f.nome_espaco}
                    maxLength={120}
                    placeholder='Ex.: Chácara do tio, Salão Jardim, "Casa da Dona Marta"'
                    onChange={(e) => set('nome_espaco', e.target.value)}
                  />
                </Campo>
                {/* O CEP vem ANTES do endereço e preenche o resto: o time
                    digita oito dígitos e o número, e não a rua inteira. */}
                <Campo label="CEP" dica="Preenche o endereço do evento sozinho">
                  <CampoCep
                    value={fc.cep}
                    onChange={(v) => setFicha('cep', v)}
                    aoPreencher={() => refNumero.current?.focus()}
                    onEndereco={(end) =>
                      setFc((a) => ({
                        ...a,
                        logradouro: end.logradouro || a.logradouro,
                        bairro: end.bairro || a.bairro,
                        cidade: end.cidade || a.cidade,
                        uf: end.uf || a.uf,
                      }))
                    }
                  />
                </Campo>
                <Campo label="Número">
                  <Texto
                    ref={refNumero}
                    value={fc.numero}
                    inputMode="numeric"
                    onChange={(e) => setFicha('numero', e.target.value)}
                  />
                </Campo>
                <Campo label="Logradouro" dica="Rua, avenida ou estrada do local do evento" className="col-span-2">
                  <Texto value={fc.logradouro} onChange={(e) => setFicha('logradouro', e.target.value)} />
                </Campo>
                <Campo label="Complemento" dica="Salão 2, bloco B, ponto de referência">
                  <Texto value={fc.complemento} onChange={(e) => setFicha('complemento', e.target.value)} />
                </Campo>
                <Campo label="Bairro">
                  <Texto value={fc.bairro} onChange={(e) => setFicha('bairro', e.target.value)} />
                </Campo>
                <Campo falta={falta('cidade')} label="Cidade">
                  <Texto
                    value={fc.cidade}
                    placeholder="Ex.: Campinas"
                    onChange={(e) => setFicha('cidade', e.target.value)}
                  />
                </Campo>
                <Campo label="UF">
                  <Selecao
                    value={fc.uf}
                    onChange={(v) => setFicha('uf', v)}
                    vazio="Sem UF"
                    options={UFS.map((u) => ({ value: u, label: u }))}
                  />
                </Campo>

                <Campo
                  falta={falta('tipo de serviço')}
                  label="Tipo de serviço"
                  dica="O cliente tem o tipo de serviço em mente? Se não, sugira: mais formal ou mais descolado."
                  className="col-span-2"
                >
                  <ListaChips
                    itens={fc.tipo_servico}
                    onChange={(v) => setFicha('tipo_servico', v)}
                    sugestoes={TIPOS_SERVICO}
                    placeholder="Ex.: Empratado"
                  />
                </Campo>
                <Campo label="Sobre o serviço" className="col-span-2">
                  <Texto value={fc.tipo_servico_obs} onChange={(e) => setFicha('tipo_servico_obs', e.target.value)} />
                </Campo>

                <Campo label="Valor estimado (R$)">
                  <Texto
                    type="number"
                    step="0.01"
                    value={f.valor_estimado}
                    onChange={(e) => set('valor_estimado', e.target.value)}
                  />
                </Campo>
                <Campo label="Responsável" dica="Quem atende este negócio: da equipe com login ou de Minha equipe, ainda sem acesso. O telefone dele para esta ficha fica na aba Interno.">
                  <Selecao
                    value={f.responsavel_usuario_id}
                    onChange={(v) => set('responsavel_usuario_id', v)}
                    vazio="Sem responsável"
                    options={equipe}
                  />
                </Campo>
              </Grade>

              {f.etapa_funil === 'perdido' && (
                <Campo label="Motivo da perda *" falta={faltaMotivo} dica="Sem motivo padronizado não existe relatório de perda">
                  {/* "Outro" abre o campo do lado: é justamente no relatório de
                      perda que "Outro" não diz nada — e é ele que deveria mudar o
                      próximo orçamento. */}
                  <SelecaoComOutro
                    value={f.motivo_perda}
                    onChange={(v) => set('motivo_perda', v)}
                    outro={f.motivo_perda_outro}
                    onOutroChange={(v) => set('motivo_perda_outro', v)}
                    vazio="Escolha o motivo"
                    options={MOTIVOS_PERDA.map((m) => ({ value: m, label: m }))}
                    rotuloOutro="Qual foi o motivo?"
                  />
                </Campo>
              )}

              <Campo label="Observações">
                <AreaTexto value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
              </Campo>
            </Secao>
          )}

          {aba === 'briefing' && (
            <div className="space-y-5">
              <Secao recolhivel titulo="O evento">
                <Grade>
                  <Campo
                    label="Briefing"
                    dica="O que será o evento? Motivo, programação e duração dos serviços."
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.briefing} onChange={(e) => setFicha('briefing', e.target.value)} />
                  </Campo>
                  <Campo
                    label="Público do evento"
                    dica="Média de idade, se são mais homens ou mulheres, se tem crianças ou pessoas idosas."
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.publico} onChange={(e) => setFicha('publico', e.target.value)} />
                  </Campo>
                  <Campo
                    label="Tema ou referência"
                    dica="Tem algum tema ou tipo de decoração? Tem restrição de cores ou de materiais?"
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.tema} onChange={(e) => setFicha('tema', e.target.value)} />
                  </Campo>
                  <Campo
                    label="Verba"
                    dica="Até quanto o cliente pretende investir. Sem verba informada, diga a faixa dos cardápios para esse tipo de serviço e siga com o orçamento."
                    className="col-span-2"
                  >
                    <Texto
                      value={fc.verba}
                      placeholder="Ex.: até 30 mil, ou 180 por pessoa"
                      onChange={(e) => setFicha('verba', e.target.value)}
                    />
                  </Campo>
                </Grade>
              </Secao>

              <Secao recolhivel aberta={false} titulo="Gastronomia">
                <Grade>
                  <Campo
                    label="Observações da gastronomia"
                    dica="Preferência de cardápio, item que não pode faltar, item que o cliente não gosta."
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.gastronomia} onChange={(e) => setFicha('gastronomia', e.target.value)} />
                  </Campo>
                  <Campo label="Restrições alimentares" dica="Do evento. As restrições do cliente ficam no cadastro dele." className="col-span-2">
                    <ListaChips
                      itens={fc.restricoes}
                      onChange={(v) => setFicha('restricoes', v)}
                      sugestoes={RESTRICOES_COMUNS}
                      placeholder="Ex.: Glúten"
                    />
                  </Campo>
                  <Campo label="Sobre as restrições" className="col-span-2">
                    <Texto value={fc.restricoes_obs} onChange={(e) => setFicha('restricoes_obs', e.target.value)} />
                  </Campo>
                  <Campo label="Bebidas" className="col-span-2">
                    <ListaChips
                      itens={fc.bebidas}
                      onChange={(v) => setFicha('bebidas', v)}
                      sugestoes={BEBIDAS_COMUNS}
                      placeholder="Ex.: Cerveja"
                    />
                  </Campo>
                  <Campo label="Sobre as bebidas" className="col-span-2">
                    <Texto value={fc.bebidas_obs} onChange={(e) => setFicha('bebidas_obs', e.target.value)} />
                  </Campo>
                  <Campo
                    label="Outros serviços"
                    dica="Serviço em outra área do evento: camarim, sala de produção, área vip."
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.outros_servicos} onChange={(e) => setFicha('outros_servicos', e.target.value)} />
                  </Campo>
                </Grade>
              </Secao>

              <Secao recolhivel aberta={false} titulo="Envio da proposta">
                <Grade>
                  <Campo label="Prazo para envio">
                    <Texto
                      type="date"
                      value={fc.proposta_prazo}
                      onChange={(e) => setFicha('proposta_prazo', e.target.value)}
                    />
                  </Campo>
                  <Campo label="Enviar por">
                    <Selecao
                      value={fc.proposta_canal}
                      onChange={(v) => setFicha('proposta_canal', v)}
                      vazio="Não combinado"
                      options={CANAIS_PROPOSTA}
                    />
                  </Campo>
                  <Campo label="Melhor horário" dica="Para o retorno do contato" className="col-span-2">
                    <CampoHora
                      value={fc.proposta_horario}
                      onChange={(v) => setFicha('proposta_horario', v)}
                      placeholder="Ex.: 14:00"
                    />
                  </Campo>
                </Grade>
              </Secao>
            </div>
          )}

          {aba === 'estrutura' && (
            <div className="space-y-5">
              <Secao recolhivel titulo="O local">
                <Grade>
                  <Campo
                    label="Estrutura do local"
                    dica="O local tem cozinha, pontos de hidráulica, equipamentos e lugar para guardar louça?"
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.estrutura_local} onChange={(e) => setFicha('estrutura_local', e.target.value)} />
                  </Campo>
                  <Campo
                    label="Restrições do local"
                    dica="Limite de horário de entrada e saída, circulação, restrição de algum preparo como fritura."
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.restricoes_local} onChange={(e) => setFicha('restricoes_local', e.target.value)} />
                  </Campo>
                  <Campo
                    label="Mobiliários"
                    dica="São do cliente ou entram na cotação? Se forem do cliente: quantidade, medidas e fotos, para acertar o tipo de louça."
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.mobiliarios} onChange={(e) => setFicha('mobiliarios', e.target.value)} />
                  </Campo>
                  <Campo
                    label="Alimentação de staff"
                    dica="Haverá outros fornecedores no evento? O cliente quer contratar a alimentação deles? Quantos colaboradores?"
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.alimentacao_staff} onChange={(e) => setFicha('alimentacao_staff', e.target.value)} />
                  </Campo>
                  <Campo
                    label="Outros fornecedores de A&B"
                    dica="Terá outro serviço de alimentos e bebidas? Quais? Vão usar a mesma cozinha? Peça os dados."
                    className="col-span-2"
                  >
                    <AreaTexto value={fc.outros_fornecedores} onChange={(e) => setFicha('outros_fornecedores', e.target.value)} />
                  </Campo>
                </Grade>
              </Secao>

              <Secao recolhivel aberta={false} titulo="Salão, serviço e decoração">
                <Grade>
                  <Campo label="Lugares sentados">
                    <Texto
                      type="number" inputMode="numeric" min={0} step={1}
                      value={fc.lugares_sentados}
                      onChange={(e) => setFicha('lugares_sentados', e.target.value.replace(/\D/g, ''))}
                    />
                  </Campo>
                  <Campo label="Quantidade de mesas">
                    <Texto
                      type="number" inputMode="numeric" min={0} step={1}
                      value={fc.qtd_mesas}
                      onChange={(e) => setFicha('qtd_mesas', e.target.value.replace(/\D/g, ''))}
                    />
                  </Campo>
                  <Campo label="Pontos de buffet">
                    <Texto
                      type="number" inputMode="numeric" min={0} step={1}
                      value={fc.pontos_buffet}
                      onChange={(e) => setFicha('pontos_buffet', e.target.value.replace(/\D/g, ''))}
                    />
                  </Campo>
                  <Campo label="Tamanho dos pontos">
                    <Texto
                      value={fc.pontos_buffet_tamanho}
                      placeholder="Ex.: 3 m"
                      onChange={(e) => setFicha('pontos_buffet_tamanho', e.target.value)}
                    />
                  </Campo>
                  <Campo label="Apoios de bebida">
                    <Texto
                      type="number" inputMode="numeric" min={0} step={1}
                      value={fc.apoios_bebida}
                      onChange={(e) => setFicha('apoios_bebida', e.target.value.replace(/\D/g, ''))}
                    />
                  </Campo>
                  <Campo label="Tamanho dos apoios">
                    <Texto
                      value={fc.apoios_bebida_tamanho}
                      placeholder="Ex.: 1,5 m"
                      onChange={(e) => setFicha('apoios_bebida_tamanho', e.target.value)}
                    />
                  </Campo>
                  <Campo label="Tem mesa posta?">
                    <Selecao
                      value={fc.mesa_posta}
                      onChange={(v) => setFicha('mesa_posta', v)}
                      vazio="Não informado"
                      options={[{ value: 'sim', label: 'Sim' }, { value: 'nao', label: 'Não' }]}
                    />
                  </Campo>
                  <Campo label="Configuração da mesa">
                    <Texto
                      value={fc.mesa_posta_config}
                      placeholder="Ex.: sousplat e taça"
                      onChange={(e) => setFicha('mesa_posta_config', e.target.value)}
                    />
                  </Campo>
                  <Campo label="Estilo de decoração" className="col-span-2">
                    <Texto value={fc.estilo_decoracao} onChange={(e) => setFicha('estilo_decoracao', e.target.value)} />
                  </Campo>
                  <Campo label="Estilo de material" dica="Louça, talher, taça e toalha que combinam com a decoração" className="col-span-2">
                    <Texto value={fc.estilo_material} onChange={(e) => setFicha('estilo_material', e.target.value)} />
                  </Campo>
                  <Campo label="Observações do salão" className="col-span-2">
                    <AreaTexto value={fc.salao_obs} onChange={(e) => setFicha('salao_obs', e.target.value)} />
                  </Campo>
                </Grade>
              </Secao>
            </div>
          )}

          {aba === 'agenda' && lead && (
            <AgendaDoNegocio leadId={lead.id} empresaId={lead.empresa_id} podeEditar={podeEditar} />
          )}

          {/* O valor vai como está na tela, salvo ou não: é o que a proposta
              enviada costuma levar. A etapa, ao contrário, é a do negócio
              gravado: a faixa do topo diz onde ele está, não onde o select
              ainda não salvo o levaria. */}
          {aba === 'historico' && lead && (
            <HistoricoDoNegocio
              leadId={lead.id}
              empresaId={lead.empresa_id}
              valorDoNegocio={num(f.valor_estimado)}
              podeEditar={podeEditar}
              etapaAtual={lead.etapa_funil}
              etapaDesde={lead.etapa_alterada_em}
            />
          )}

          {aba === 'interno' && (
            <div className="space-y-5">
              {/* Quem conduz o evento. Era "Equipe deste evento"; com a escala
                  aqui do lado, o nome passou a dizer o que o bloco tem. */}
              <Secao recolhivel titulo="Atendimento e coordenação">
                <Grade>
                  <Campo label="Atendimento" dica="É o responsável pelo negócio, escolhido na aba Negócio">
                    <Texto
                      value={equipe.find((u) => u.value === f.responsavel_usuario_id)?.label ?? 'Sem responsável'}
                      disabled
                    />
                  </Campo>
                  <Campo label="Celular do atendimento">
                    <TelefoneInput
                      value={fc.atendimento_telefone}
                      onChange={(v) => setFicha('atendimento_telefone', v)}
                    />
                  </Campo>
                  <Campo label="Coordenação">
                    <Selecao
                      value={fc.coordenacao_usuario_id}
                      onChange={(v) => setFicha('coordenacao_usuario_id', v)}
                      vazio="Sem coordenação"
                      options={equipe}
                    />
                  </Campo>
                  <Campo label="Celular da coordenação">
                    <TelefoneInput
                      value={fc.coordenacao_telefone}
                      onChange={(v) => setFicha('coordenacao_telefone', v)}
                    />
                  </Campo>
                </Grade>
              </Secao>

              {/* Quem trabalha no evento, com os dias e a diária. */}
              <Secao recolhivel manterMontado titulo="Equipe do evento">
                {escalaFalhou ? (
                  // Sem isto ficava "Carregando…" para sempre: a escala só marca
                  // que chegou quando a consulta dá certo.
                  <p role="alert" className="py-6 text-center text-[13px] text-destructive">
                    Não foi possível carregar a equipe deste evento. Feche e abra o negócio de novo.
                  </p>
                ) : lead && escalaDe !== lead.id ? (
                  // A escala deste negócio ainda não chegou: mexer antes faria a
                  // chegada dela apagar o que foi escolhido.
                  <p className="py-6 text-center text-[13px] text-muted-foreground">Carregando a equipe do evento…</p>
                ) : (
                  <EquipeDoNegocio
                    empresaId={empresaDoRegistro}
                    convidados={f.pax_estimado ? Number(f.pax_estimado) : null}
                    dataDoEvento={f.data_desejada || null}
                    leadId={f.id ?? null}
                    valor={escala}
                    onChange={setEscala}
                    somenteLeitura={!podeEditar}
                  />
                )}
              </Secao>

              <Secao recolhivel aberta={false} titulo="Custos deste evento">
                <Grade>
                  <Campo label="CMV" dica="Custo da mercadoria vendida deste evento. Fica só aqui: o Financeiro hoje trabalha com custo fixo mensal e faturamento.">
                    <CampoDinheiro
                      valor={dinheiro(fc.cmv)}
                      onChange={(v) => setFicha('cmv', String(v))}
                      onVaziar={() => setFicha('cmv', '')}
                    />
                  </Campo>
                  {escala.length > 0 ? (
                    <Campo label="Staff" dica="Segue o total da equipe do evento, logo acima: a diária de cada pessoa vezes os dias. Muda a equipe, muda o Staff.">
                      <Texto
                        value={staffDaEquipe == null ? 'Calculando…' : formatBRL(staffDaEquipe)}
                        disabled
                        className="tabular-nums"
                      />
                    </Campo>
                  ) : (
                    <Campo label="Staff" dica="Sem ninguém na equipe do evento, o Staff é digitado aqui. Com alguém escalado, ele passa a seguir o total da equipe.">
                      <CampoDinheiro
                        valor={dinheiro(fc.custo_staff)}
                        onChange={(v) => setFicha('custo_staff', String(v))}
                        onVaziar={() => setFicha('custo_staff', '')}
                      />
                    </Campo>
                  )}
                  <Campo label="Louça e frete">
                    <CampoDinheiro
                      valor={dinheiro(fc.custo_louca_frete)}
                      onChange={(v) => setFicha('custo_louca_frete', String(v))}
                      onVaziar={() => setFicha('custo_louca_frete', '')}
                    />
                  </Campo>
                  <Campo label="Outro custo">
                    <CampoDinheiro
                      valor={dinheiro(fc.custo_outro)}
                      onChange={(v) => setFicha('custo_outro', String(v))}
                      onVaziar={() => setFicha('custo_outro', '')}
                    />
                  </Campo>
                  <Campo label="Do que é o outro custo" className="col-span-2">
                    <Texto value={fc.custo_outro_desc} onChange={(e) => setFicha('custo_outro_desc', e.target.value)} />
                  </Campo>
                </Grade>
              </Secao>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          <div className="flex flex-row gap-2">
            <Button variant="ghost" className="flex-1 sm:flex-none" onClick={onFechar}>
              {semMudanca ? 'Fechar' : 'Cancelar'}
            </Button>
            {/* Sem mudança o Salvar fica meio transparente e parado; mudou
                qualquer coisa, ele ganha a cor. Faltando obrigatório, também
                fica parado (pedido da dona, 16/10/2026). */}
            <Button
              className="flex-1 sm:flex-none"
              onClick={salvar}
              disabled={salvando || !fichaPronta || faltaObrigatorio || semMudanca}
              title={salvando ? undefined
                : !fichaPronta ? 'Esperando a ficha deste negócio carregar'
                  : faltaObrigatorio ? 'Preencha os campos com borda vermelha'
                    : semMudanca ? 'Nada mudou para salvar' : undefined}
            >
              {salvando ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
