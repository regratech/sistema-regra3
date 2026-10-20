// Cadastro/edição de cliente.
// Obrigatório mesmo: nome e WhatsApp. Todo o resto está em abas, disponível
// quando o gestor precisar — formulário longo obrigatório é o que faz o
// cadastro nunca acontecer.
//
// O WhatsApp é chave única no buffet (decisão do dono de 28/09/2026): número
// que já é de outro cliente não salva, e a tela mostra de quem é. Antes ela só
// avisava e salvava duplicado. O CPF/CNPJ repetido continua só aviso.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Briefcase, FileText, MapPin, ShieldCheck, User, UtensilsCrossed,
} from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import InfoDica from '@/components/InfoDica';
import TelefoneInput from '@/components/TelefoneInput';
import DocumentoInput from '@/components/DocumentoInput';
import { documentoValidoOuVazio } from '@/lib/documento';
import { Abas, AreaTexto, Campo, CampoCep, Grade, ListaChips, Secao, Selecao, Texto } from './Campos';
import Documentos from './Documentos';
import TelefoneJaEmUso from './TelefoneJaEmUso';
import { useCrm, useClientes, useFornecedores, usePessoasDoBuffet } from '@/hooks/use-crm';
import { useDonoDoTelefone } from '@/hooks/use-dono-do-telefone';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import {
  buscarDocumentoDuplicado, clienteComTelefone, salvarCliente, type ClienteDoTelefone,
} from '@/lib/crm-store';
import { invalidarCliente } from '@/lib/cadastro-sync';
import { opcoesDeResponsavel } from '@/lib/pessoas-para-escolher';
import {
  ORIGENS, RESTRICOES_COMUNS, STATUS_CLIENTE, UFS, mascaraCep, mascaraDocumento,
  soDigitos, telefoneValido, telefoneValidoOuVazio, type Cliente, type TipoPessoa,
} from '@/lib/crm';
import { telefoneE164 } from '@/lib/telefone';
import { donoDoTelefoneNoErro } from '@/lib/telefone-em-uso';
import SelecaoComOutro, { ehOutro } from '@/components/SelecaoComOutro';

type AbaForm = 'essencial' | 'endereco' | 'comercial' | 'preferencias' | 'lgpd' | 'documentos';

const ABAS: { value: AbaForm; label: string; icone: React.ComponentType<{ className?: string }> }[] = [
  { value: 'essencial',    label: 'Essencial',    icone: User },
  { value: 'endereco',     label: 'Endereço',     icone: MapPin },
  { value: 'comercial',    label: 'Comercial',    icone: Briefcase },
  { value: 'preferencias', label: 'Preferências', icone: UtensilsCrossed },
  { value: 'documentos',   label: 'Documentos',   icone: FileText },
  { value: 'lgpd',         label: 'LGPD',         icone: ShieldCheck },
];

type FormState = Partial<Cliente> & { tipo_pessoa: TipoPessoa; nome: string };

const vazio = (): FormState => ({
  tipo_pessoa: 'pf',
  nome: '',
  status: 'lead',
  tags: [],
  restricoes: [],
  consentimento_contato: false,
  consentimento_imagem: false,
  ativo: true,
});

export default function ClienteForm({
  aberto, onFechar, cliente, empresaId: empresaForcada, nomeInicial, onSalvo, onUsarExistente,
}: {
  aberto: boolean;
  onFechar: () => void;
  cliente?: Cliente | null;
  /**
   * Buffet que recebe a ficha nova, quando quem abre o formulário já sabe qual
   * é. Fora das telas do CRM o alvo não vem do seletor de escopo: na operação,
   * por exemplo, o dono é o buffet da operação — que nem sempre é o de quem
   * está mexendo.
   */
  empresaId?: string | null;
  /** Nome já digitado antes de abrir (a busca do seletor de cliente). */
  nomeInicial?: string;
  /** Recebe a ficha gravada — quem abriu costuma querer usá-la na hora. */
  onSalvo?: (cliente: Cliente) => void;
  /**
   * O WhatsApp digitado já é de outro cliente e quem abriu pode usar esse
   * cliente no lugar do novo (o seletor de cliente da operação, por exemplo).
   * Sem isto, o aviso só oferece abrir o cadastro.
   */
  onUsarExistente?: (cliente: ClienteDoTelefone) => void;
}) {
  const qc = useQueryClient();
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  // Ao editar, a empresa é a DO REGISTRO — nunca a de quem está mexendo, e as
  // listas (indicação, responsável) ficam só nela. Ver o porquê no LeadForm.
  const empresaDoRegistro = cliente?.empresa_id ?? empresaForcada ?? empresaAlvo ?? empresaId;
  const { data: clientes } = useClientes(empresaDoRegistro);
  const { data: parceiros } = useFornecedores(['parceiro']);
  // Responsável: quem tem login e quem está em Minha equipe sem acesso ainda.
  // Quem saiu da equipe não é oferecido; se já era o responsável gravado,
  // continua aparecendo com o nome (ver opcoesDeResponsavel).
  const { data: usuarios } = usePessoasDoBuffet(empresaDoRegistro);

  const [aba, setAba] = useState<AbaForm>('essencial');
  const [f, setF] = useState<FormState>(vazio());
  const [tagsTexto, setTagsTexto] = useState('');
  const [salvando, setSalvando] = useState(false);
  // O dono do número que o banco apontou no salvar (a consulta de baixo pode
  // não ter chegado a tempo, ou alguém cadastrou o mesmo número agora).
  const [donoNoSalvar, setDonoNoSalvar] = useState<ClienteDoTelefone | null>(null);
  const refNumero = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setAba('essencial');
    setF(cliente ? { ...cliente } : { ...vazio(), nome: nomeInicial ?? '' });
    setTagsTexto((cliente?.tags ?? []).join(', '));
    setDonoNoSalvar(null);
  }, [aberto, cliente, nomeInicial]);

  // Quem já tem o WhatsApp digitado, assim que o número fica completo.
  const donoConsultado = useDonoDoTelefone(empresaDoRegistro, f.telefone, cliente?.id, aberto);
  const donoDoTelefone = donoConsultado ?? donoNoSalvar;
  // Pedido da dona, 16/10/2026: o obrigatório fica com a borda vermelha desde
  // a abertura (antes só depois de tentar salvar) e o Salvar só libera com
  // tudo preenchido. O opcional preenchido errado também fica vermelho e
  // segura o Salvar: o salvar recusaria do mesmo jeito.
  const faltaNome = !f.nome?.trim();
  const faltaTelefone = !telefoneValido(f.telefone);
  const faltaTelefoneAlt = !telefoneValidoOuVazio(f.telefone_alt);
  const faltaDocumento = !documentoValidoOuVazio(f.documento);
  const faltaAlgo = faltaNome || faltaTelefone || faltaTelefoneAlt || faltaDocumento;

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  const pj = f.tipo_pessoa === 'pj';

  const opcoesIndicacao = useMemo(
    () => (clientes ?? [])
      .filter((c) => c.id !== cliente?.id)
      .map((c) => ({ value: c.id, label: c.nome })),
    [clientes, cliente?.id]
  );

  /** O WhatsApp é de outro cliente: volta para onde ele está e diz de quem é. */
  const avisarRepetido = (dono: ClienteDoTelefone | null) => {
    setAba('essencial');
    toast.error('Este WhatsApp já é de outro cliente.', {
      description: dono
        ? `O número já está no cadastro de ${dono.nome}.`
        : 'O número já está no cadastro de outro cliente deste buffet.',
    });
  };

  async function salvar() {
    if (!empresaDoRegistro) return;
    if (!f.nome?.trim()) {
      setAba('essencial');
      toast.error('Informe o nome do cliente.');
      return;
    }
    // Nome e WhatsApp são os dois únicos obrigatórios: o resto se completa
    // com o tempo, mas cliente sem WhatsApp não tem como ser atendido.
    if (!soDigitos(f.telefone ?? '')) {
      setAba('essencial');
      toast.error('Informe o WhatsApp do cliente.');
      return;
    }
    // Telefone pela metade não se salva: é com ele que se manda mensagem, e o
    // erro só apareceria no dia em que alguém tentasse ligar.
    if (!telefoneValido(f.telefone)) {
      setAba('essencial');
      toast.error('O WhatsApp não é um número válido.', { description: 'Confira o país e o número.' });
      return;
    }
    if (donoDoTelefone) {
      avisarRepetido(donoDoTelefone);
      return;
    }
    if (!telefoneValidoOuVazio(f.telefone_alt)) {
      setAba('essencial');
      toast.error('O telefone alternativo não é um número válido.');
      return;
    }
    // Documento com dígito errado é erro de digitação — só aparece na nota.
    if (!documentoValidoOuVazio(f.documento)) {
      setAba('essencial');
      toast.error(`${pj ? 'CNPJ' : 'CPF'} inválido.`, { description: 'Confira os números digitados.' });
      return;
    }

    setSalvando(true);
    try {
      // Telefone em E.164 (`+5511987650001`), do jeito que o campo grava hoje:
      // o cadastro antigo ganha o "+55" e o DDI dobrado (+55 55 11...) sai.
      // Passar `soDigitos` aqui comeria o "+" e o número perderia o país.
      const telefone = telefoneE164(f.telefone);
      const documento = f.documento ? soDigitos(f.documento) : null;

      // Confere de novo na hora de gravar: a consulta da tela pode não ter
      // chegado, ou alguém cadastrou o mesmo número agora. Se a consulta
      // falhar, segue: o índice único do banco recusa do mesmo jeito.
      const dono = await clienteComTelefone(empresaDoRegistro, telefone, cliente?.id).catch(() => null);
      if (dono) {
        setDonoNoSalvar(dono);
        avisarRepetido(dono);
        return;
      }

      // O documento repetido avisa, não bloqueia: às vezes é mesmo um cadastro
      // novo. Falhar a consulta não impede de salvar.
      const dup = documento
        ? await buscarDocumentoDuplicado(empresaDoRegistro, documento, cliente?.id).catch(() => null)
        : null;

      const tags = tagsTexto.split(',').map((t) => t.trim()).filter(Boolean);
      const agora = new Date().toISOString();

      const gravado = await salvarCliente({
        ...f,
        empresa_id: empresaDoRegistro,
        nome: f.nome.trim(),
        telefone,
        documento,
        tags,
        // Texto livre so quando a escolha e "Outro" — senao fica lixo de uma
        // escolha que nao existe mais.
        origem_outro: ehOutro(f.origem) ? (f.origem_outro?.trim() || null) : null,
        razao_social: pj ? f.razao_social ?? null : null,
        data_nascimento: f.data_nascimento || null,
        // Consentimento guarda a data em que foi dado — é isso que vale na LGPD.
        consentimento_contato_em: f.consentimento_contato
          ? cliente?.consentimento_contato ? cliente.consentimento_contato_em ?? agora : agora
          : null,
        consentimento_imagem_em: f.consentimento_imagem
          ? cliente?.consentimento_imagem ? cliente.consentimento_imagem_em ?? agora : agora
          : null,
      } as Partial<Cliente> & { empresa_id: string });

      // A lista e a ficha buscam na hora; funil, agenda, operações e
      // faturamento, que mostram o nome dele, ficam marcados como velhos.
      invalidarCliente(qc, gravado?.id ?? cliente?.id);
      toast.success(cliente ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      if (dup) {
        toast.warning(`Já existe "${dup.nome}" com esse ${pj ? 'CNPJ' : 'CPF'}.`, {
          description: 'O cadastro foi salvo mesmo assim. Confira se não ficou duplicado.',
        });
      }
      onSalvo?.(gravado);
      onFechar();
    } catch (e) {
      // O banco recusou o número repetido (a corrida entre a conferência e o
      // gravar): mesmo aviso, com o dono que ele apontou.
      const dono = donoDoTelefoneNoErro(e);
      if (dono !== undefined) {
        if (dono) setDonoNoSalvar(dono);
        avisarRepetido(dono);
        return;
      }
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      {/*
        Altura FIXA e rolagem só na área dos campos. Com a caixa se ajustando ao
        conteúdo, cada aba tinha um tamanho e o diálogo — que é centralizado —
        pulava de lugar a cada troca. Título, abas e botões ficam parados; só o
        miolo rola.
      */}
      <DialogContent className="grid h-[calc(100dvh-1.5rem)] max-w-3xl grid-rows-[auto_auto_minmax(0,1fr)_auto] overflow-hidden sm:h-[620px] sm:max-h-[calc(100dvh-3rem)]">
        <DialogHeader>
          <DialogTitle>{cliente ? 'Editar cliente' : 'Novo cliente'}</DialogTitle>
        </DialogHeader>

        {/* O ponto vermelho na Essencial: quem salvou de outra aba sabe onde
            está o que falta (o salvar também leva de volta para ela). */}
        <Abas
          abas={ABAS.map((a) => ({
            ...a,
            alerta: a.value === 'essencial' && (faltaAlgo || !!donoDoTelefone),
          }))}
          ativa={aba}
          onChange={setAba}
        />

        {/*
          -mx-1.5 px-1.5: a área que rola vira uma caixa de recorte, e o anel
          âmbar do campo em foco (`ring-2`) pinta FORA da borda dele — sem esta
          folga lateral ele sai cortado rente aos campos. A margem negativa
          devolve o espaço, então a largura dos campos não muda.
        */}
        <div className="scroll-fino -mx-1.5 overflow-y-auto px-1.5 py-2">
          {aba === 'essencial' && (
            <Secao>
              <div className="flex gap-2">
                {(['pf', 'pj'] as TipoPessoa[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => set('tipo_pessoa', t)}
                    className={
                      'rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors ' +
                      (f.tipo_pessoa === t
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground')
                    }
                  >
                    {t === 'pf' ? 'Pessoa física' : 'Pessoa jurídica'}
                  </button>
                ))}
              </div>

              <Grade>
                {/*
                  Pessoa jurídica começa PELO CNPJ: com ele a razão social, o
                  e-mail e o endereço chegam prontos da Receita, e o resto do
                  formulário vira conferência em vez de digitação.
                  O campo ocupa a linha inteira — em meia coluna o número saía
                  espremido, sem caber "00.000.000/0000-00".
                */}
                {pj && (
                  <Campo
                    label="CNPJ"
                    className="col-span-2"
                    falta={faltaDocumento}
                    dica="Complete os 14 dígitos e a razão social, o e-mail e o endereço vêm da Receita automaticamente."
                  >
                    <DocumentoInput
                      value={f.documento ?? ''}
                      onChange={(v) => set('documento', v)}
                      tipo="pj"
                      autoFocus
                      // Só preenche o que está VAZIO: o que foi digitado à mão
                      // vale mais que o cadastro público, que costuma estar velho.
                      onDadosCnpj={(d) => setF((a) => ({
                        ...a,
                        nome: a.nome || d.razaoSocial,
                        razao_social: a.razao_social || d.razaoSocial,
                        email: a.email || d.email,
                        cep: a.cep || d.cep,
                        logradouro: a.logradouro || d.logradouro,
                        numero: a.numero || d.numero,
                        complemento: a.complemento || d.complemento,
                        bairro: a.bairro || d.bairro,
                        cidade: a.cidade || d.cidade,
                        uf: a.uf || d.uf,
                      }))}
                    />
                  </Campo>
                )}

                {/*
                  Um nome só. Antes havia "Nome fantasia" E "Razão social" — na
                  prática o gestor preenchia o mesmo texto duas vezes. Fica o
                  que vale no contrato e na nota; o outro campo acompanha por
                  baixo, para as telas que leem `razao_social`.
                */}
                <Campo label={pj ? 'Razão social *' : 'Nome completo *'} className="col-span-2" falta={faltaNome}>
                  <Texto
                    value={f.nome}
                    onChange={(e) => setF((a) => ({
                      ...a,
                      nome: e.target.value,
                      ...(pj ? { razao_social: e.target.value } : {}),
                    }))}
                    placeholder={pj ? 'Razão social da empresa' : 'Nome do contratante'}
                    autoFocus={!pj}
                  />
                </Campo>

                {/* Pessoa jurídica não tem mais "Inscrição estadual": buffet
                    não emite nota com ela, e o campo só gastava uma linha do
                    formulário. A coluna continua no banco — o que já estava
                    gravado não se perde, apenas não se edita por aqui. */}
                {!pj && (
                  <>
                    <Campo label="CPF" dica="Necessário para contrato e nota fiscal" falta={faltaDocumento}>
                      <DocumentoInput
                        value={f.documento ?? ''}
                        onChange={(v) => set('documento', v)}
                        tipo="pf"
                      />
                    </Campo>
                    <Campo label="RG">
                      <Texto
                        value={f.inscricao_estadual ?? ''}
                        onChange={(e) => set('inscricao_estadual', e.target.value)}
                      />
                    </Campo>
                  </>
                )}

                <Campo
                  label="WhatsApp *"
                  className="col-span-2"
                  falta={faltaTelefone || !!donoDoTelefone}
                  dica="Obrigatório e único no buffet: dois clientes não dividem o mesmo WhatsApp."
                >
                  <TelefoneInput
                    rotulo="WhatsApp"
                    value={f.telefone ?? ''}
                    onChange={(v) => { set('telefone', v); setDonoNoSalvar(null); }}
                  />
                </Campo>
                {donoDoTelefone && (
                  <TelefoneJaEmUso
                    cliente={donoDoTelefone}
                    onAbrir={onFechar}
                    onUsar={onUsarExistente ? () => { onUsarExistente(donoDoTelefone); onFechar(); } : undefined}
                  />
                )}
                <Campo label="Telefone alternativo" className="col-span-2" falta={faltaTelefoneAlt}>
                  <TelefoneInput
                    rotulo="Telefone alternativo"
                    value={f.telefone_alt ?? ''}
                    onChange={(v) => set('telefone_alt', v)}
                  />
                </Campo>

                <Campo label="E-mail" className="col-span-2">
                  <Texto
                    type="email"
                    value={f.email ?? ''}
                    onChange={(e) => set('email', e.target.value)}
                  />
                </Campo>
                <Campo label="Instagram">
                  <Texto
                    value={f.instagram ?? ''}
                    onChange={(e) => set('instagram', e.target.value)}
                    placeholder="@perfil"
                  />
                </Campo>

                {!pj && (
                  <Campo label="Data de nascimento" dica="Vira gatilho de relacionamento e recompra">
                    <Texto
                      type="date"
                      value={f.data_nascimento ?? ''}
                      onChange={(e) => set('data_nascimento', e.target.value)}
                    />
                  </Campo>
                )}
              </Grade>
            </Secao>
          )}

          {aba === 'endereco' && (
            <Secao>
              <Grade>
                <Campo label="CEP" dica="Preenche o endereço sozinho">
                  <CampoCep
                    value={f.cep ?? ''}
                    onChange={(v) => set('cep', v)}
                    aoPreencher={() => refNumero.current?.focus()}
                    onEndereco={(e) =>
                      setF((a) => ({
                        ...a,
                        logradouro: e.logradouro || a.logradouro,
                        bairro: e.bairro || a.bairro,
                        cidade: e.cidade || a.cidade,
                        uf: e.uf || a.uf,
                      }))
                    }
                  />
                </Campo>
                <Campo label="Bairro">
                  <Texto value={f.bairro ?? ''} onChange={(e) => set('bairro', e.target.value)} />
                </Campo>
                <Campo label="Logradouro" className="col-span-2">
                  <Texto value={f.logradouro ?? ''} onChange={(e) => set('logradouro', e.target.value)} />
                </Campo>
                <Campo label="Número">
                  <Texto
                    ref={refNumero}
                    value={f.numero ?? ''}
                    onChange={(e) => set('numero', e.target.value)}
                    inputMode="numeric"
                  />
                </Campo>
                <Campo label="Complemento">
                  <Texto value={f.complemento ?? ''} onChange={(e) => set('complemento', e.target.value)} />
                </Campo>
                <Campo label="Cidade">
                  <Texto value={f.cidade ?? ''} onChange={(e) => set('cidade', e.target.value)} />
                </Campo>
                <Campo label="UF">
                  <Selecao
                    value={f.uf ?? ''}
                    onChange={(v) => set('uf', v)}
                    vazio="Sem UF"
                    options={UFS.map((u) => ({ value: u, label: u }))}
                  />
                </Campo>
              </Grade>
            </Secao>
          )}

          {aba === 'comercial' && (
            <Secao>
              <Grade>
                <Campo label="Status">
                  <Selecao
                    value={f.status ?? 'lead'}
                    onChange={(v) => set('status', v as Cliente['status'])}
                    options={STATUS_CLIENTE}
                  />
                </Campo>
                <Campo label="Como conheceu">
                  <SelecaoComOutro
                    value={f.origem ?? ''}
                    onChange={(v) => set('origem', v || null)}
                    outro={f.origem_outro ?? ''}
                    onOutroChange={(v) => set('origem_outro', v)}
                    vazio="Não informado"
                    options={ORIGENS}
                    rotuloOutro="De onde veio?"
                  />
                </Campo>

                {f.origem === 'indicacao_cliente' && (
                  <Campo label="Quem indicou (cliente)" className="col-span-2">
                    <Selecao
                      value={f.indicado_por_cliente_id ?? ''}
                      onChange={(v) => set('indicado_por_cliente_id', v || null)}
                      vazio="Não informado"
                      options={opcoesIndicacao}
                    />
                  </Campo>
                )}

                {f.origem === 'indicacao_parceiro' && (
                  <Campo label="Quem indicou (parceiro)" className="col-span-2">
                    <Selecao
                      value={f.indicado_por_parceiro_id ?? ''}
                      onChange={(v) => set('indicado_por_parceiro_id', v || null)}
                      vazio="Não informado"
                      options={(parceiros ?? []).map((p) => ({ value: p.id, label: p.nome }))}
                    />
                  </Campo>
                )}

                <Campo label="Responsável pela conta">
                  <Selecao
                    value={f.responsavel_usuario_id ?? ''}
                    onChange={(v) => set('responsavel_usuario_id', v || null)}
                    vazio="Sem responsável"
                    options={opcoesDeResponsavel(usuarios, [cliente?.responsavel_usuario_id])}
                  />
                </Campo>
                <Campo label="Tags" dica="Separe por vírgula: casamento, corporativo…" className="col-span-2">
                  <Texto value={tagsTexto} onChange={(e) => setTagsTexto(e.target.value)} />
                </Campo>
              </Grade>
            </Secao>
          )}

          {aba === 'preferencias' && (
            <Secao>
              <Campo
                label="Restrições e alergias"
                dica="Risco alto, não é observação: vale a pena listar item a item"
              >
                <ListaChips
                  itens={f.restricoes ?? []}
                  onChange={(v) => set('restricoes', v)}
                  sugestoes={RESTRICOES_COMUNS}
                  placeholder="Digite ou escolha uma restrição…"
                />
              </Campo>
              <Campo
                label="Observações sobre as restrições"
                dica="Ex.: mesa separada para 8 veganos; bolo sem glúten para a aniversariante"
              >
                <AreaTexto
                  value={f.restricoes_obs ?? ''}
                  onChange={(e) => set('restricoes_obs', e.target.value)}
                />
              </Campo>
              <Campo label="Preferências" dica="Bebidas, estilo, o que deu certo no evento anterior">
                <AreaTexto
                  value={f.preferencias ?? ''}
                  onChange={(e) => set('preferencias', e.target.value)}
                />
              </Campo>
              <Campo label="Observações internas">
                <AreaTexto
                  value={f.observacoes ?? ''}
                  onChange={(e) => set('observacoes', e.target.value)}
                />
              </Campo>
            </Secao>
          )}

          {aba === 'documentos' && (
            cliente?.id
              ? <Documentos dono={{ clienteId: cliente.id }} empresaId={cliente.empresa_id} />
              : (
                <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">
                  Salve o cadastro primeiro para anexar contrato, documento pessoal e comprovantes.
                </p>
              )
          )}

          {aba === 'lgpd' && (
            <Secao>
              {[
                { k: 'consentimento_contato' as const, t: 'Autoriza contato por WhatsApp e e-mail' },
                { k: 'consentimento_imagem' as const, t: 'Autoriza uso das fotos do evento' },
              ].map(({ k, t }) => (
                <div key={k} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5">
                  {/* A seção não tem título: a explicação do registro vira o "i"
                      ao lado do rótulo de cada consentimento (padrão do sistema). */}
                  <span className="flex items-center gap-1.5 text-[13.5px] text-foreground">
                    {t}
                    <InfoDica rotulo={`Sobre: ${t}`}>
                      O consentimento fica registrado com a data em que foi dado.
                    </InfoDica>
                  </span>
                  <Switch
                    checked={!!f[k]}
                    onCheckedChange={(v) => set(k, v)}
                  />
                </div>
              ))}
            </Secao>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
          {/* O WhatsApp de outro cliente também segura: o aviso logo abaixo
              do campo diz de quem é e oferece o caminho. */}
          <Button
            onClick={salvar}
            disabled={salvando || faltaAlgo || !!donoDoTelefone}
            title={salvando ? undefined
              : faltaAlgo ? 'Preencha os campos com borda vermelha'
              : donoDoTelefone ? 'Este WhatsApp já é de outro cliente'
              : undefined}
          >
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
