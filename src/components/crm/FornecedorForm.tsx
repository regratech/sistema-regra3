// Cadastro/edição de fornecedor e de parceiro (mesma base, `tipo` diferente).
import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Building2, Briefcase, FileText, Star, Wallet } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Abas, AreaTexto, Campo, CampoCep, Grade, Secao, Selecao, Texto } from './Campos';
import TelefoneInput from '@/components/TelefoneInput';
import DocumentoInput from '@/components/DocumentoInput';
import { cnpjValidoOuVazio, cpfValidoOuVazio } from '@/lib/documento';
import InfoDica from '@/components/InfoDica';
import Documentos from './Documentos';
import { useCrm } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { salvarFornecedor } from '@/lib/crm-store';
import { invalidarFornecedor } from '@/lib/cadastro-sync';
import {
  CATEGORIAS_FORNECEDOR, DIAS_SEMANA, FORMAS_PAGAMENTO, TIPOS_FORNECEDOR,
  UFS, mascaraDocumento,
  soDigitos, telefoneValidoOuVazio, type Fornecedor, type TipoFornecedor,
} from '@/lib/crm';
import SelecaoComOutro, { ehOutro } from '@/components/SelecaoComOutro';

type AbaForm = 'dados' | 'comercial' | 'pagamento' | 'avaliacao' | 'documentos';

const DICA_NOTAS =
  'Notas de 1 a 5. Quando o módulo de Compras entrar, elas passam a ser ' +
  'calculadas pelo histórico real de recebimento.';

type FormState = Partial<Fornecedor> & { nome: string; tipo: TipoFornecedor };

const vazio = (tipo: TipoFornecedor): FormState => ({
  nome: '', tipo, ativo: true, indica_clientes: tipo === 'parceiro',
  tambem_fornecedor: false, dias_entrega: [],
});

export default function FornecedorForm({
  aberto, onFechar, fornecedor, modo,
}: {
  aberto: boolean;
  onFechar: () => void;
  fornecedor?: Fornecedor | null;
  modo: 'fornecedor' | 'parceiro';
}) {
  const qc = useQueryClient();
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const [aba, setAba] = useState<AbaForm>('dados');
  const [f, setF] = useState<FormState>(vazio(modo === 'parceiro' ? 'parceiro' : 'insumo'));
  const [salvando, setSalvando] = useState(false);
  const refNumero = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setAba('dados');
    setF(fornecedor ? { ...fornecedor } : vazio(modo === 'parceiro' ? 'parceiro' : 'insumo'));
  }, [aberto, fornecedor, modo]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  // Pedido da dona, 16/10/2026: o obrigatório fica com a borda vermelha desde
  // a abertura e o Salvar só libera com ele preenchido. CNPJ, CPF e telefones
  // são opcionais, mas preenchidos errado também ficam vermelhos e seguram o
  // Salvar: o salvar recusaria do mesmo jeito.
  const faltaNome = !f.nome.trim();
  const faltaCnpj = !cnpjValidoOuVazio(f.cnpj);
  const faltaCpf = !cpfValidoOuVazio(f.cpf);
  const faltaTelefone = !telefoneValidoOuVazio(f.telefone);
  const faltaTelVendedor = !telefoneValidoOuVazio(f.contato_telefone);
  const faltaTelFinanceiro = !telefoneValidoOuVazio(f.financeiro_telefone);
  const faltaDados = faltaNome || faltaCnpj || faltaCpf || faltaTelefone;
  const faltaAlgo = faltaDados || faltaTelVendedor || faltaTelFinanceiro;

  // O ponto vermelho na aba diz onde está o que segura o Salvar.
  const abas: { value: AbaForm; label: string; icone: React.ComponentType<{ className?: string }>; alerta?: boolean }[] = [
    { value: 'dados',      label: 'Dados',      icone: Building2, alerta: faltaDados },
    { value: 'comercial',  label: 'Comercial',  icone: Briefcase, alerta: faltaTelVendedor },
    { value: 'pagamento',  label: 'Pagamento',  icone: Wallet, alerta: faltaTelFinanceiro },
    { value: 'avaliacao',  label: 'Avaliação',  icone: Star },
    { value: 'documentos', label: 'Documentos', icone: FileText },
  ];

  // Ao editar, grava na empresa DO REGISTRO — nunca na de quem está mexendo.
  const empresaDoRegistro = fornecedor?.empresa_id ?? empresaAlvo ?? empresaId;

  async function salvar() {
    if (!empresaDoRegistro) return;
    if (!f.nome.trim()) { setAba('dados'); toast.error('Informe o nome.'); return; }
    // Telefone incompleto não entra: é por ele que se cobra entrega atrasada.
    const telRuim = ([
      ['dados', 'Telefone da empresa', f.telefone],
      ['comercial', 'WhatsApp do vendedor', f.contato_telefone],
      ['pagamento', 'Telefone do financeiro', f.financeiro_telefone],
    ] as const).find(([, , v]) => !telefoneValidoOuVazio(v));
    if (!cnpjValidoOuVazio(f.cnpj)) {
      setAba('dados');
      toast.error('CNPJ inválido.', { description: 'Confira os números digitados.' });
      return;
    }
    if (!cpfValidoOuVazio(f.cpf)) {
      setAba('dados');
      toast.error('CPF inválido.', { description: 'Confira os números digitados.' });
      return;
    }
    if (telRuim) {
      setAba(telRuim[0]);
      toast.error(`${telRuim[1]} não é um número válido.`, { description: 'Confira o país e o número.' });
      return;
    }

    setSalvando(true);
    try {
      await salvarFornecedor({
        ...f,
        empresa_id: empresaDoRegistro,
        nome: f.nome.trim(),
        cnpj: f.cnpj ? soDigitos(f.cnpj) : null,
        cpf: f.cpf ? soDigitos(f.cpf) : null,
        // Texto livre só quando a categoria É "Outro": senão fica lixo de uma
        // escolha que não existe mais.
        categoria_outro: ehOutro(f.categoria) ? (f.categoria_outro?.trim() || null) : null,
        // Telefones já chegam em E.164 do próprio campo: soDigitos comeria o "+".
        telefone: f.telefone || null,
        contato_telefone: f.contato_telefone || null,
        financeiro_telefone: f.financeiro_telefone || null,
        // Parceiro sempre indica clientes (é o que ele é); quem não é parceiro
        // não carrega a marca do outro lado sem ter sido marcado.
        indica_clientes: f.tipo === 'parceiro' ? true : !!f.indica_clientes,
        tambem_fornecedor: f.tipo === 'parceiro' ? !!f.tambem_fornecedor : false,
      });
      // A lista e a agenda, que traz o nome do fornecedor em cada compromisso.
      invalidarFornecedor(qc, fornecedor?.id);
      toast.success(fornecedor ? 'Cadastro atualizado.' : 'Cadastro criado.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  const categorias = CATEGORIAS_FORNECEDOR[f.tipo] ?? [];

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      {/* Altura fixa e rolagem só no miolo — ver o porquê em ClienteForm. */}
      <DialogContent className="grid h-[calc(100dvh-1.5rem)] max-w-3xl grid-rows-[auto_auto_minmax(0,1fr)_auto] overflow-hidden sm:h-[620px] sm:max-h-[calc(100dvh-3rem)]">
        <DialogHeader>
          <DialogTitle>
            {fornecedor ? 'Editar' : 'Novo'} {modo === 'parceiro' ? 'parceiro' : 'fornecedor'}
          </DialogTitle>
        </DialogHeader>

        <Abas abas={abas} ativa={aba} onChange={setAba} />

        {/* Folga lateral para o anel de foco não sair cortado — ver ClienteForm. */}
        <div className="scroll-fino -mx-1.5 overflow-y-auto px-1.5 py-2">
          {aba === 'dados' && (
            <Secao>
              <Grade>
                <Campo label="Nome / nome fantasia *" className="col-span-2" falta={faltaNome}>
                  <Texto value={f.nome} onChange={(e) => set('nome', e.target.value)} autoFocus />
                </Campo>
                <Campo label="Tipo">
                  <Selecao
                    value={f.tipo}
                    onChange={(v) => { set('tipo', v as TipoFornecedor); set('categoria', null); }}
                    options={TIPOS_FORNECEDOR}
                  />
                </Campo>
                <Campo label="Categoria">
                  <SelecaoComOutro
                    value={f.categoria ?? ''}
                    onChange={(v) => set('categoria', v || null)}
                    outro={f.categoria_outro ?? ''}
                    onOutroChange={(v) => set('categoria_outro', v)}
                    vazio="Sem categoria"
                    options={categorias.map((c) => ({ value: c, label: c }))}
                    rotuloOutro="Qual é a categoria?"
                  />
                </Campo>
                <Campo label="Razão social" className="col-span-2">
                  <Texto value={f.razao_social ?? ''} onChange={(e) => set('razao_social', e.target.value)} />
                </Campo>
                <Campo
                  label="CNPJ"
                  falta={faltaCnpj}
                  dica="Ao completar os 14 dígitos, razão social, endereço e contato vêm da Receita automaticamente."
                >
                  <DocumentoInput
                    value={f.cnpj ?? ''}
                    onChange={(v) => set('cnpj', v)}
                    tipo="pj"
                    // Preenche só o que está vazio — não sobrescreve o que o
                    // usuário já digitou à mão.
                    onDadosCnpj={(d) => setF((a) => ({
                      ...a,
                      razao_social: a.razao_social || d.razaoSocial,
                      nome: a.nome || d.nomeFantasia || d.razaoSocial,
                      email: a.email || d.email,
                      cep: a.cep || d.cep,
                      logradouro: a.logradouro || d.logradouro,
                      numero: a.numero || d.numero,
                      bairro: a.bairro || d.bairro,
                      cidade: a.cidade || d.cidade,
                      uf: a.uf || d.uf,
                    }))}
                  />
                </Campo>
                <Campo label="CPF (MEI / autônomo)" falta={faltaCpf}>
                  <DocumentoInput value={f.cpf ?? ''} onChange={(v) => set('cpf', v)} tipo="pf" />
                </Campo>
                <Campo label="Telefone da empresa" className="col-span-2" falta={faltaTelefone}>
                  <TelefoneInput value={f.telefone ?? ''} onChange={(v) => set('telefone', v)} />
                </Campo>
                <Campo label="E-mail" className="col-span-2">
                  <Texto type="email" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} />
                </Campo>

                {/* O CEP é o PRIMEIRO campo do endereço, como no cadastro de
                    cliente: ele preenche cidade, UF, bairro e logradouro. Antes
                    vinha depois de Cidade e UF, e quem lia de cima para baixo
                    digitava tudo à mão sem saber que não precisava. */}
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
                <Campo label="Número">
                  <Texto
                    ref={refNumero}
                    value={f.numero ?? ''}
                    onChange={(e) => set('numero', e.target.value)}
                    inputMode="numeric"
                  />
                </Campo>
                <Campo label="Logradouro" className="col-span-2">
                  <Texto value={f.logradouro ?? ''} onChange={(e) => set('logradouro', e.target.value)} />
                </Campo>
                <Campo label="Bairro">
                  <Texto value={f.bairro ?? ''} onChange={(e) => set('bairro', e.target.value)} />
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

              {/* Mão dupla: o mesmo cadastro serve às duas listas, então não é
                  preciso registrar a mesma empresa como fornecedor e de novo
                  como parceiro. O interruptor que aparece é o do outro lado. */}
              {f.tipo !== 'parceiro' ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                  <span className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-foreground">
                    Também é parceiro
                    <InfoDica rotulo="Sobre: também é parceiro">
                      Indica clientes para o buffet (passa a aparecer em Parceiros)
                    </InfoDica>
                  </span>
                  <Switch
                    checked={!!f.indica_clientes}
                    onCheckedChange={(v) => set('indica_clientes', v)}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                  <span className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-foreground">
                    Também é fornecedor
                    <InfoDica rotulo="Sobre: também é fornecedor">
                      O buffet compra dele (passa a aparecer em Fornecedores)
                    </InfoDica>
                  </span>
                  <Switch
                    checked={!!f.tambem_fornecedor}
                    onCheckedChange={(v) => set('tambem_fornecedor', v)}
                  />
                </div>
              )}

              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <span className="text-[13.5px] text-foreground">Ativo</span>
                <Switch checked={f.ativo !== false} onCheckedChange={(v) => set('ativo', v)} />
              </div>
            </Secao>
          )}

          {aba === 'comercial' && (
            <Secao>
              <Grade>
                <Campo label="Vendedor que te atende" dica="É por aqui que o buffet compra de verdade" className="col-span-2">
                  <Texto value={f.contato_nome ?? ''} onChange={(e) => set('contato_nome', e.target.value)} />
                </Campo>
                <Campo label="WhatsApp do vendedor" className="col-span-2" falta={faltaTelVendedor}>
                  <TelefoneInput value={f.contato_telefone ?? ''} onChange={(v) => set('contato_telefone', v)} />
                </Campo>
                <Campo label="E-mail do vendedor" className="col-span-2">
                  <Texto
                    type="email"
                    value={f.contato_email ?? ''}
                    onChange={(e) => set('contato_email', e.target.value)}
                  />
                </Campo>

                <Campo label="Pedido mínimo (R$)">
                  <Texto
                    type="number"
                    step="0.01"
                    value={f.pedido_minimo ?? ''}
                    onChange={(e) => set('pedido_minimo', e.target.value ? Number(e.target.value) : null)}
                  />
                </Campo>
                <Campo label="Frete (R$)">
                  <Texto
                    type="number"
                    step="0.01"
                    value={f.valor_frete ?? ''}
                    onChange={(e) => set('valor_frete', e.target.value ? Number(e.target.value) : null)}
                  />
                </Campo>
                <Campo label="Prazo de entrega (dias)">
                  <Texto
                    type="number"
                    value={f.prazo_entrega_dias ?? ''}
                    onChange={(e) => set('prazo_entrega_dias', e.target.value ? Number(e.target.value) : null)}
                  />
                </Campo>
                <Campo label="Horário de entrega">
                  <Texto
                    value={f.horario_entrega ?? ''}
                    onChange={(e) => set('horario_entrega', e.target.value)}
                    placeholder="Ex.: 7h às 11h"
                  />
                </Campo>
              </Grade>

              <Campo label="Dias de entrega" dica="Define se dá pra comprar hortifrúti na véspera do evento">
                <div className="flex flex-wrap gap-1.5">
                  {DIAS_SEMANA.map((d) => {
                    const ativo = (f.dias_entrega ?? []).includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() =>
                          set('dias_entrega', ativo
                            ? (f.dias_entrega ?? []).filter((x) => x !== d)
                            : [...(f.dias_entrega ?? []), d])
                        }
                        className={
                          'rounded-lg border px-2.5 py-1 text-[12.5px] font-medium transition-colors ' +
                          (ativo
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border text-muted-foreground hover:text-foreground')
                        }
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </Campo>

              <Campo label="Observações">
                <AreaTexto value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} />
              </Campo>
            </Secao>
          )}

          {aba === 'pagamento' && (
            <Secao>
              <Grade>
                <Campo label="Forma de pagamento">
                  <Selecao
                    value={f.forma_pagamento ?? ''}
                    onChange={(v) => set('forma_pagamento', v || null)}
                    vazio="Não informada"
                    options={FORMAS_PAGAMENTO.map((p) => ({ value: p, label: p }))}
                  />
                </Campo>
                <Campo label="Prazo de pagamento (dias)">
                  <Texto
                    type="number"
                    value={f.prazo_pagamento_dias ?? ''}
                    onChange={(e) => set('prazo_pagamento_dias', e.target.value ? Number(e.target.value) : null)}
                  />
                </Campo>
                <Campo label="Chave Pix" className="col-span-2" dica="Alimenta o contas a pagar depois">
                  <Texto value={f.pix_chave ?? ''} onChange={(e) => set('pix_chave', e.target.value)} />
                </Campo>
                <Campo label="Banco">
                  <Texto value={f.banco ?? ''} onChange={(e) => set('banco', e.target.value)} />
                </Campo>
                <Campo label="Agência">
                  <Texto value={f.agencia ?? ''} onChange={(e) => set('agencia', e.target.value)} />
                </Campo>
                <Campo label="Conta">
                  <Texto value={f.conta ?? ''} onChange={(e) => set('conta', e.target.value)} />
                </Campo>
              </Grade>

              <Grade>
                <Campo label="Contato do financeiro" className="col-span-2">
                  <Texto value={f.financeiro_nome ?? ''} onChange={(e) => set('financeiro_nome', e.target.value)} />
                </Campo>
                <Campo label="Telefone do financeiro" className="col-span-2" falta={faltaTelFinanceiro}>
                  <TelefoneInput value={f.financeiro_telefone ?? ''} onChange={(v) => set('financeiro_telefone', v)} />
                </Campo>
                <Campo label="E-mail do financeiro" className="col-span-2">
                  <Texto
                    type="email"
                    value={f.financeiro_email ?? ''}
                    onChange={(e) => set('financeiro_email', e.target.value)}
                  />
                </Campo>
              </Grade>
            </Secao>
          )}

          {aba === 'avaliacao' && (
            <Secao>
              {/* A explicação das notas vale para os três campos e não tem um
                  título de seção onde morar, então vira o "i" de cada rótulo. */}
              <Grade cols={3}>
                {([
                  ['avaliacao_pontualidade', 'Pontualidade'],
                  ['avaliacao_qualidade', 'Qualidade'],
                  ['avaliacao_preco', 'Preço'],
                ] as const).map(([campo, rotulo]) => (
                  <Campo key={campo} label={rotulo} dica={DICA_NOTAS}>
                    <Texto
                      type="number"
                      min={1}
                      max={5}
                      step="0.5"
                      value={f[campo] ?? ''}
                      onChange={(e) => set(campo, e.target.value ? Number(e.target.value) : null)}
                    />
                  </Campo>
                ))}
              </Grade>
            </Secao>
          )}

          {aba === 'documentos' && (
            fornecedor?.id
              ? <Documentos dono={{ fornecedorId: fornecedor.id }} empresaId={fornecedor.empresa_id} />
              : (
                <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">
                  Salve o cadastro primeiro para anexar alvará, licença e contratos.
                </p>
              )
          )}
        </div>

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
