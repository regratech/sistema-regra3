// Cadastro/edição de cliente.
// Obrigatório mesmo: nome e WhatsApp. Todo o resto está em abas, disponível
// quando o gestor precisar — formulário longo obrigatório é o que faz o
// cadastro nunca acontecer.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Abas, AreaTexto, Campo, CampoCep, Grade, ListaChips, Secao, Selecao, Texto } from './Campos';
import Documentos from './Documentos';
import { useCrm, useClientes, useFornecedores, useUsuarios } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { salvarCliente, buscarDuplicado } from '@/lib/crm-store';
import {
  ORIGENS, RESTRICOES_COMUNS, STATUS_CLIENTE, UFS, mascaraCep, mascaraDocumento,
  mascaraTelefone, soDigitos, type Cliente, type TipoPessoa,
} from '@/lib/crm';

type AbaForm = 'essencial' | 'endereco' | 'comercial' | 'preferencias' | 'lgpd' | 'documentos';

const ABAS: { value: AbaForm; label: string }[] = [
  { value: 'essencial',    label: 'Essencial' },
  { value: 'endereco',     label: 'Endereço' },
  { value: 'comercial',    label: 'Comercial' },
  { value: 'preferencias', label: 'Preferências' },
  { value: 'documentos',   label: 'Documentos' },
  { value: 'lgpd',         label: 'LGPD' },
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
  aberto, onFechar, cliente,
}: {
  aberto: boolean;
  onFechar: () => void;
  cliente?: Cliente | null;
}) {
  const qc = useQueryClient();
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const { data: clientes } = useClientes();
  const { data: parceiros } = useFornecedores(['parceiro']);
  const { data: usuarios } = useUsuarios();

  const [aba, setAba] = useState<AbaForm>('essencial');
  const [f, setF] = useState<FormState>(vazio());
  const [tagsTexto, setTagsTexto] = useState('');
  const [salvando, setSalvando] = useState(false);
  const refNumero = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setAba('essencial');
    setF(cliente ? { ...cliente } : vazio());
    setTagsTexto((cliente?.tags ?? []).join(', '));
  }, [aberto, cliente]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  const pj = f.tipo_pessoa === 'pj';

  const opcoesIndicacao = useMemo(
    () => (clientes ?? [])
      .filter((c) => c.id !== cliente?.id)
      .map((c) => ({ value: c.id, label: c.nome })),
    [clientes, cliente?.id]
  );

  // Ao editar, a empresa é a DO REGISTRO — nunca a de quem está mexendo.
  // Sem isso o admin, ao salvar, puxaria o cliente do aluno para o buffet dele.
  const empresaDoRegistro = cliente?.empresa_id ?? empresaAlvo ?? empresaId;

  async function salvar() {
    if (!empresaDoRegistro) return;
    if (!f.nome?.trim()) {
      setAba('essencial');
      toast.error('Informe o nome do cliente.');
      return;
    }

    setSalvando(true);
    try {
      const telefone = f.telefone ? soDigitos(f.telefone) : null;
      const documento = f.documento ? soDigitos(f.documento) : null;

      // Deduplicação avisa, não bloqueia: às vezes é mesmo um cadastro novo.
      const dup = await buscarDuplicado(empresaDoRegistro, telefone, documento, cliente?.id);
      if (dup) {
        toast.warning(`Já existe "${dup.nome}" com esse telefone/documento.`, {
          description: 'O cadastro foi salvo mesmo assim — confira se não ficou duplicado.',
        });
      }

      const tags = tagsTexto.split(',').map((t) => t.trim()).filter(Boolean);
      const agora = new Date().toISOString();

      await salvarCliente({
        ...f,
        empresa_id: empresaDoRegistro,
        nome: f.nome.trim(),
        telefone,
        documento,
        tags,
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

      qc.invalidateQueries({ queryKey: ['crm', 'clientes'] });
      if (cliente?.id) qc.invalidateQueries({ queryKey: ['crm', 'cliente', cliente.id] });
      toast.success(cliente ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cliente ? 'Editar cliente' : 'Novo cliente'}</DialogTitle>
        </DialogHeader>

        <Abas abas={ABAS} ativa={aba} onChange={setAba} />

        <div className="py-2">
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
                <Campo label={pj ? 'Nome fantasia *' : 'Nome completo *'} className="sm:col-span-2">
                  <Texto
                    value={f.nome}
                    onChange={(e) => set('nome', e.target.value)}
                    placeholder={pj ? 'Como o cliente é conhecido' : 'Nome do contratante'}
                    autoFocus
                  />
                </Campo>

                {pj && (
                  <Campo label="Razão social" className="sm:col-span-2">
                    <Texto
                      value={f.razao_social ?? ''}
                      onChange={(e) => set('razao_social', e.target.value)}
                    />
                  </Campo>
                )}

                <Campo label="WhatsApp *">
                  <Texto
                    value={mascaraTelefone(f.telefone ?? '')}
                    onChange={(e) => set('telefone', e.target.value)}
                    placeholder="(11) 99999-9999"
                    inputMode="tel"
                  />
                </Campo>
                <Campo label="Telefone alternativo">
                  <Texto
                    value={mascaraTelefone(f.telefone_alt ?? '')}
                    onChange={(e) => set('telefone_alt', e.target.value)}
                    inputMode="tel"
                  />
                </Campo>

                <Campo label={pj ? 'CNPJ' : 'CPF'} dica="Necessário para contrato e nota fiscal">
                  <Texto
                    value={mascaraDocumento(f.documento ?? '', f.tipo_pessoa)}
                    onChange={(e) => set('documento', e.target.value)}
                    inputMode="numeric"
                  />
                </Campo>
                <Campo label={pj ? 'Inscrição estadual' : 'RG'}>
                  <Texto
                    value={f.inscricao_estadual ?? ''}
                    onChange={(e) => set('inscricao_estadual', e.target.value)}
                  />
                </Campo>

                <Campo label="E-mail">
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
                <Campo label="Logradouro" className="sm:col-span-2">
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
                    vazio="—"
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
                  <Selecao
                    value={f.origem ?? ''}
                    onChange={(v) => set('origem', v || null)}
                    vazio="—"
                    options={ORIGENS}
                  />
                </Campo>

                {f.origem === 'indicacao_cliente' && (
                  <Campo label="Quem indicou (cliente)" className="sm:col-span-2">
                    <Selecao
                      value={f.indicado_por_cliente_id ?? ''}
                      onChange={(v) => set('indicado_por_cliente_id', v || null)}
                      vazio="—"
                      options={opcoesIndicacao}
                    />
                  </Campo>
                )}

                {f.origem === 'indicacao_parceiro' && (
                  <Campo label="Quem indicou (parceiro)" className="sm:col-span-2">
                    <Selecao
                      value={f.indicado_por_parceiro_id ?? ''}
                      onChange={(v) => set('indicado_por_parceiro_id', v || null)}
                      vazio="—"
                      options={(parceiros ?? []).map((p) => ({ value: p.id, label: p.nome }))}
                    />
                  </Campo>
                )}

                <Campo label="Responsável pela conta">
                  <Selecao
                    value={f.responsavel_usuario_id ?? ''}
                    onChange={(v) => set('responsavel_usuario_id', v || null)}
                    vazio="—"
                    options={(usuarios ?? []).map((u) => ({ value: u.id, label: u.nome }))}
                  />
                </Campo>
                <Campo label="Tags" dica="Separe por vírgula: casamento, corporativo…">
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
              <p className="text-[12.5px] text-muted-foreground">
                O consentimento fica registrado com a data em que foi dado.
              </p>
              {[
                { k: 'consentimento_contato' as const, t: 'Autoriza contato por WhatsApp e e-mail' },
                { k: 'consentimento_imagem' as const, t: 'Autoriza uso das fotos do evento' },
              ].map(({ k, t }) => (
                <div key={k} className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                  <span className="text-[13.5px] text-foreground">{t}</span>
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
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
