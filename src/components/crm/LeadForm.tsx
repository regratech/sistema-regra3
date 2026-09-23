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
// public.lead_exige_coleta).
//
// As perguntas de apoio da planilha ("Tem algum tema específico?…") viraram o
// "i" de cada campo, que é o padrão do sistema para texto explicativo.
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Briefcase, CalendarDays, ClipboardList, Lock, Sofa } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Abas, AreaTexto, Campo, CampoCep, Grade, ListaChips, Secao, Selecao, Texto } from './Campos';
import SelecaoComOutro, { ehOutro } from '@/components/SelecaoComOutro';
import { useClientes, useCrm, useFicha, useTiposEvento, useUsuarios } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { salvarCliente, salvarFicha, salvarLead } from '@/lib/crm-store';
import {
  BEBIDAS_COMUNS, CANAIS_PROPOSTA, ETAPAS_FUNIL, MOTIVOS_PERDA, ORIGENS, RESTRICOES_COMUNS,
  TIPOS_SERVICO, UFS, coletaFaltando, etapaExigeColeta, mascaraTelefone, telefoneValidoOuVazio,
  type EtapaFunil, type Lead, type LeadFicha,
} from '@/lib/crm';
import { abaDoCampo, type AbaLead } from './abas-do-negocio';
import TelefoneInput from '@/components/TelefoneInput';
import LocalInput from '@/components/LocalInput';
import CampoHora from '@/components/CampoHora';
import { horaCompleta, horaCurta } from '@/lib/hora';
import CampoDinheiro from '@/components/CampoDinheiro';

type Aba = AbaLead;

const ABAS: { value: Aba; label: string; icone: ComponentType<{ className?: string }> }[] = [
  { value: 'negocio',   label: 'Negócio',   icone: Briefcase },
  { value: 'evento',    label: 'Evento',    icone: CalendarDays },
  { value: 'briefing',  label: 'Briefing',  icone: ClipboardList },
  { value: 'estrutura', label: 'Estrutura', icone: Sofa },
  { value: 'interno',   label: 'Interno',   icone: Lock },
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
  local_evento: string;
  responsavel_usuario_id: string;
  observacoes: string;
  motivo_perda: string;
  /** Texto livre quando o motivo escolhido e "Outro" (coluna irma no banco). */
  motivo_perda_outro: string;
};

/** A ficha na tela: tudo texto, porque campo vazio não é zero nem nulo. */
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
  data_desejada: '', pax_estimado: '', valor_estimado: '', local_evento: '',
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
  aberto, onFechar, lead, abaInicial,
}: {
  aberto: boolean;
  onFechar: () => void;
  lead?: Lead | null;
  /** Abre direto numa aba — o aviso do quadro manda para onde falta preencher. */
  abaInicial?: Aba;
}) {
  const qc = useQueryClient();
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  // A empresa DO NEGÓCIO decide as listas: editar um negócio da Casa de Arte
  // com o filtro em "Todos os buffets" oferecia clientes e equipe de TODAS as
  // contas — dava para vincular um cliente de outro buffet sem perceber.
  const empresaDoRegistro = lead?.empresa_id ?? empresaAlvo ?? empresaId;
  const { data: clientes } = useClientes(empresaDoRegistro);
  const { data: tipos } = useTiposEvento();
  const { data: usuarios } = useUsuarios(empresaDoRegistro);
  const { data: fichaDoBanco, isSuccess: fichaChegou, isError: fichaFalhou } = useFicha(lead?.id);
  // Negócio novo não tem ficha para carregar: a consulta nem roda, e esperar
  // por ela deixaria o Salvar desligado para sempre.
  const fichaPronta = !lead || fichaChegou;

  const [aba, setAba] = useState<Aba>('negocio');
  const [f, setF] = useState<FormState>(vazio());
  const [fc, setFc] = useState<FichaState>(fichaVazia());
  /** De qual negócio é o que está em `fc` (evita reescrever o que foi digitado). */
  const [fichaDe, setFichaDe] = useState<string | null>(null);
  const [novoCliente, setNovoCliente] = useState(false);
  const [nc, setNc] = useState({ nome: '', telefone: '', origem: '' });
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
    setNc({ nome: '', telefone: '', origem: '' });
    // A ficha do negócio anterior (ou a que este diálogo já mostrou) não pode
    // sobrar: sem isto, abrir outro negócio traria os campos do primeiro.
    setFichaDe(null);
    setFc(fichaVazia());
    setF(lead ? {
      id: lead.id,
      cliente_id: lead.cliente_id,
      titulo: lead.titulo ?? '',
      tipo_evento_id: lead.tipo_evento_id ?? '',
      tipo_evento_outro: lead.tipo_evento_outro ?? '',
      etapa_funil: lead.etapa_funil,
      data_desejada: lead.data_desejada ?? '',
      pax_estimado: lead.pax_estimado?.toString() ?? '',
      valor_estimado: lead.valor_estimado?.toString() ?? '',
      local_evento: lead.local_evento ?? '',
      responsavel_usuario_id: lead.responsavel_usuario_id ?? '',
      observacoes: lead.observacoes ?? '',
      motivo_perda: lead.motivo_perda ?? '',
      motivo_perda_outro: lead.motivo_perda_outro ?? '',
    } : vazio());
  }, [aberto, lead, abaInicial]);

  /**
   * A ficha chega depois (consulta própria) e entra no estado UMA VEZ por
   * negócio. Antes o efeito rodava a cada volta da consulta: quem começasse a
   * digitar antes de ela chegar via o texto sumir, e uma consulta que falhasse
   * devolvia `undefined`, que virava ficha vazia — e o salvar gravava vazio por
   * cima dos quarenta campos.
   */
  useEffect(() => {
    if (!aberto || !lead || !fichaChegou || fichaDe === lead.id) return;
    setFc(daFicha(fichaDoBanco));
    setFichaDe(lead.id);
  }, [aberto, lead, fichaChegou, fichaDoBanco, fichaDe]);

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

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));
  const setFicha = <K extends keyof FichaState>(k: K, v: FichaState[K]) =>
    setFc((atual) => ({ ...atual, [k]: v }));

  // O que falta para o cartão poder sair de "Novo lead". A mesma conta roda no
  // banco; aqui é para avisar antes, com o campo na mão.
  const faltando = useMemo(
    () => coletaFaltando(
      {
        tipo_evento_id: f.tipo_evento_id || null,
        data_desejada: f.data_desejada || null,
        pax_estimado: f.pax_estimado ? Number(f.pax_estimado) : null,
        local_evento: f.local_evento || null,
      },
      { cidade: fc.cidade, hora_inicio: fc.hora_inicio, tema: fc.tema, tipo_servico: fc.tipo_servico },
    ),
    [f.tipo_evento_id, f.data_desejada, f.pax_estimado, f.local_evento,
     fc.cidade, fc.hora_inicio, fc.tema, fc.tipo_servico],
  );

  const diaDaSemana = f.data_desejada
    ? format(parseISO(f.data_desejada), 'EEEE', { locale: ptBR })
    : '';

  // O catálogo de tipos de cada buffet termina em "Outro". Como o valor do
  // campo é o ID do tipo, quem sabe se é "Outro" é o NOME da linha escolhida.
  const tipoEscolhido = (tipos ?? []).find((t) => t.id === f.tipo_evento_id);
  const tipoEhOutro = ehOutro(tipoEscolhido?.nome ?? '');
  const equipe = (usuarios ?? []).map((u) => ({ value: u.id, label: u.nome }));
  const dinheiro = (v: string) => (v === '' ? 0 : Number(v));

  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const txt = (v: string) => (v.trim() === '' ? null : v.trim());

  async function salvar() {
    if (!empresaDoRegistro) return;

    let clienteId = f.cliente_id;

    if (novoCliente) {
      if (!nc.nome.trim()) { toast.error('Informe o nome do cliente.'); return; }
      if (!telefoneValidoOuVazio(nc.telefone)) {
        toast.error('O WhatsApp não é um número válido.', { description: 'Confira o país e o número.' });
        return;
      }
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

    // A trava do "Novo lead". Vale também no negócio NOVO, que nasce em "Novo
    // lead": sem isto bastava criar o negócio já em "Qualificado" para nunca
    // mais ser cobrado. O banco recusaria de qualquer jeito; aqui a recusa vem
    // com o nome dos campos e a aba já aberta onde eles estão.
    if (etapaExigeColeta(lead?.etapa_funil ?? 'novo', f.etapa_funil) && faltando.length > 0) {
      setAba(abaDoCampo(faltando[0]));
      toast.error('Falta preencher para sair de Novo lead', { description: faltando.join(', ') });
      return;
    }

    setSalvando(true);
    try {
      if (novoCliente) {
        const criado = await salvarCliente({
          empresa_id: empresaDoRegistro,
          nome: nc.nome.trim(),
          telefone: nc.telefone || null,
          origem: nc.origem || null,
          status: 'lead',
        });
        clienteId = criado.id;
        qc.invalidateQueries({ queryKey: ['crm', 'clientes'] });
      } else if (clienteEscolhido) {
        // Só vai ao banco o que mudou de fato na ficha do cliente.
        const mudou =
          (clienteEscolhido.email ?? '') !== contato.email
          || (clienteEscolhido.telefone ?? '') !== contato.telefone
          || (clienteEscolhido.origem ?? '') !== contato.origem;
        if (mudou) {
          if (!telefoneValidoOuVazio(contato.telefone)) {
            toast.error('O celular do cliente não é um número válido.');
            setSalvando(false);
            return;
          }
          await salvarCliente({
            id: clienteEscolhido.id,
            empresa_id: clienteEscolhido.empresa_id,
            email: txt(contato.email),
            telefone: contato.telefone || null,
            origem: contato.origem || null,
          });
          qc.invalidateQueries({ queryKey: ['crm', 'clientes'] });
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
        local_evento: txt(f.local_evento),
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
        custo_staff: num(fc.custo_staff),
        custo_louca_frete: num(fc.custo_louca_frete),
        custo_outro: num(fc.custo_outro),
        custo_outro_desc: txt(fc.custo_outro_desc),
      });

      if (idExistente) {
        await salvarLead({ ...dadosDoLead, id: idExistente, etapa_funil: f.etapa_funil });
      }

      qc.invalidateQueries({ queryKey: ['crm', 'leads'] });
      qc.invalidateQueries({ queryKey: ['crm', 'fichas-coleta'] });
      qc.invalidateQueries({ queryKey: ['crm', 'ficha', leadId] });
      toast.success(idExistente ? 'Negócio atualizado.' : 'Negócio criado.');
      onFechar();
    } catch (e) {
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
          <DialogTitle>{lead ? 'Editar negócio' : 'Novo negócio'}</DialogTitle>
        </DialogHeader>

        <Abas abas={ABAS} ativa={aba} onChange={setAba} />

        {/* A margem negativa com o padding devolve o espaço do anel de foco:
            sem ela o contorno âmbar do campo sai cortado na caixa que rola. */}
        <div className="scroll-fino -mx-1.5 overflow-y-auto px-1.5 py-2">
          {aba === 'negocio' && (
            <Secao>
              {!lead && (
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

              {novoCliente && !lead ? (
                <Grade cols={3}>
                  <Campo label="Nome do cliente *" className="col-span-2">
                    <Texto value={nc.nome} onChange={(e) => setNc({ ...nc, nome: e.target.value })} autoFocus />
                  </Campo>
                  <Campo label="WhatsApp" className="col-span-2">
                    <TelefoneInput value={nc.telefone} onChange={(v) => setNc({ ...nc, telefone: v })} />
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
                <Campo label="Cliente *">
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
                    disabled={!!lead}
                  />
                </Campo>
              )}

              <Grade>
                <Campo label="Título do negócio" dica="Ex.: Casamento Ana & João" className="col-span-2">
                  <Texto value={f.titulo} onChange={(e) => set('titulo', e.target.value)} />
                </Campo>
                <Campo label="Tipo de evento">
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
                <Campo label="Etapa do funil">
                  <Selecao
                    value={f.etapa_funil}
                    onChange={(v) => set('etapa_funil', v as EtapaFunil)}
                    options={ETAPAS_FUNIL.map((e) => ({ value: e.value, label: e.label }))}
                  />
                </Campo>
                <Campo label="Data desejada">
                  <Texto type="date" value={f.data_desejada} onChange={(e) => set('data_desejada', e.target.value)} />
                </Campo>
                <Campo label="Convidados (estimativa)">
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
                <Campo label="Valor estimado (R$)">
                  <Texto
                    type="number"
                    step="0.01"
                    value={f.valor_estimado}
                    onChange={(e) => set('valor_estimado', e.target.value)}
                  />
                </Campo>
                <Campo label="Local do evento" className="col-span-2">
                  <LocalInput value={f.local_evento} onChange={(v) => set('local_evento', v)} />
                </Campo>
                <Campo label="Responsável" dica="Quem atende este negócio. O telefone dele para esta ficha fica na aba Interno." className="col-span-2">
                  <Selecao
                    value={f.responsavel_usuario_id}
                    onChange={(v) => set('responsavel_usuario_id', v)}
                    vazio="Sem responsável"
                    options={equipe}
                  />
                </Campo>
              </Grade>

              {f.etapa_funil === 'perdido' && (
                <Campo label="Motivo da perda *" dica="Sem motivo padronizado não existe relatório de perda">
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

          {aba === 'evento' && (
            <div className="space-y-5">
              <Secao titulo="Quando e onde">
                <Grade>
                  <Campo label="Horário de início" dica="Que horas o evento começa para o convidado">
                    <CampoHora value={fc.hora_inicio} onChange={(v) => setFicha('hora_inicio', v)} />
                  </Campo>
                  <Campo label="Horário de término">
                    <CampoHora value={fc.hora_fim} onChange={(v) => setFicha('hora_fim', v)} placeholder="Ex.: 23:00" />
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
                  <Campo label="Cidade">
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
                </Grade>
                {f.data_desejada && (
                  <p className="text-[12.5px] text-muted-foreground">
                    Data desejada: <span className="font-medium text-foreground">
                      {format(parseISO(f.data_desejada), "dd/MM/yyyy", { locale: ptBR })}
                    </span>, {diaDaSemana}.
                  </p>
                )}
              </Secao>

              <Secao titulo="Solicitante">
                <Grade>
                  <Campo label="Empresa" dica="Quando quem pede é uma empresa (confraternização, evento corporativo). Fica neste negócio, não no cadastro do cliente." className="col-span-2">
                    <Texto
                      value={fc.empresa_solicitante}
                      onChange={(e) => setFicha('empresa_solicitante', e.target.value)}
                    />
                  </Campo>
                  <Campo label="E-mail" dica="Vai para o cadastro do cliente" className="col-span-2">
                    <Texto
                      type="email"
                      value={contato.email}
                      disabled={novoCliente || !clienteEscolhido}
                      onChange={(e) => setContato({ ...contato, email: e.target.value })}
                    />
                  </Campo>
                  <Campo label="Celular" dica="Vai para o cadastro do cliente" className="col-span-2">
                    <TelefoneInput
                      value={contato.telefone}
                      disabled={novoCliente || !clienteEscolhido}
                      onChange={(v) => setContato({ ...contato, telefone: v })}
                    />
                  </Campo>
                  <Campo label="Como conheceu a empresa?" className="col-span-2">
                    <Selecao
                      value={contato.origem}
                      onChange={(v) => setContato({ ...contato, origem: v })}
                      vazio="Não informado"
                      options={ORIGENS}
                      disabled={novoCliente || !clienteEscolhido}
                    />
                  </Campo>
                </Grade>
              </Secao>
            </div>
          )}

          {aba === 'briefing' && (
            <div className="space-y-5">
              <Secao titulo="O evento">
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

              <Secao titulo="Gastronomia">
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
                  <Campo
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

              <Secao titulo="Envio da proposta">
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
              <Secao titulo="O local">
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

              <Secao titulo="Salão, serviço e decoração">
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

          {aba === 'interno' && (
            <div className="space-y-5">
              <Secao titulo="Equipe deste evento">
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

              <Secao titulo="Custos deste evento">
                <Grade>
                  <Campo label="CMV" dica="Custo da mercadoria vendida deste evento. Fica só aqui: o Financeiro hoje trabalha com custo fixo mensal e faturamento.">
                    <CampoDinheiro
                      valor={dinheiro(fc.cmv)}
                      onChange={(v) => setFicha('cmv', String(v))}
                      onVaziar={() => setFicha('cmv', '')}
                    />
                  </Campo>
                  <Campo label="Staff">
                    <CampoDinheiro
                      valor={dinheiro(fc.custo_staff)}
                      onChange={(v) => setFicha('custo_staff', String(v))}
                      onVaziar={() => setFicha('custo_staff', '')}
                    />
                  </Campo>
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
          {/* O que falta só aparece enquanto o negócio ESTÁ em Novo lead: é a
              única etapa em que a lista cobra alguma coisa. */}
          {lead?.etapa_funil === 'novo' && faltando.length > 0 && (
            <p className="mr-auto text-[12.5px] text-muted-foreground">
              Falta para sair de Novo lead:{' '}
              <button
                type="button"
                onClick={() => setAba(abaDoCampo(faltando[0]))}
                className="font-semibold text-foreground underline decoration-dotted underline-offset-2"
              >
                {faltando.join(', ')}
              </button>
            </p>
          )}
          <div className="flex flex-row gap-2">
            <Button variant="ghost" className="flex-1 sm:flex-none" onClick={onFechar}>Cancelar</Button>
            <Button
              className="flex-1 sm:flex-none"
              onClick={salvar}
              disabled={salvando || !fichaPronta}
              title={fichaPronta ? undefined : 'Esperando a ficha deste negócio carregar'}
            >
              {salvando ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
