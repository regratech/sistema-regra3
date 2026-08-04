// Lista de clientes: busca tolerante, filtros e cadastro rápido.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Users, MessageCircle, AlertTriangle, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Selecao, Texto, Vazio } from '@/components/crm/Campos';
import ClienteForm from '@/components/crm/ClienteForm';
import ThOrd, { alternarOrdem, compararPor, type Ordem } from '@/components/ThOrd';
import ImportarDialog from '@/components/crm/ImportarDialog';
import { COLUNAS_CLIENTE } from '@/lib/importacao';
import { importarClientes } from '@/lib/crm-store';
import { useClientes } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { useSetCrmFiltros } from '@/contexts/CrmFiltrosContext';
import {
  ORIGENS, STATUS_CLIENTE, formatData, labelDe, linkWhatsapp, mascaraTelefone,
  type Cliente,
} from '@/lib/crm';

const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

type CampoOrdem = 'buffet' | 'nome' | 'contato' | 'status' | 'origem' | 'criado_em';

// O que o PRÓXIMO clique faz, para o tooltip da coluna.
const DICAS: Record<CampoOrdem, [string, string]> = {
  buffet:    ['A → Z', 'Z → A'],
  nome:      ['A → Z', 'Z → A'],
  contato:   ['Menor número primeiro', 'Maior número primeiro'],
  status:    ['Lead primeiro', 'Perdido primeiro'],
  origem:    ['A → Z', 'Z → A'],
  criado_em: ['Mais antigo primeiro', 'Mais recente primeiro'],
};

const CORES_STATUS: Record<Cliente['status'], string> = {
  lead:       'bg-slate-100 text-slate-700',
  negociacao: 'bg-amber-100 text-amber-800',
  ativo:      'bg-emerald-100 text-emerald-800',
  ex_cliente: 'bg-sky-100 text-sky-800',
  perdido:    'bg-rose-100 text-rose-800',
};

export default function ClientesPage() {
  const { podeCriar, verTodos, nomeDoBuffet, empresaAlvo } = useEscopo();
  const qc = useQueryClient();
  const { data: clientes, isLoading } = useClientes();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('');
  const [ordem, setOrdem] = useState<Ordem<CampoOrdem>>({ campo: 'nome', asc: true });
  const [importar, setImportar] = useState(false);
  const [form, setForm] = useState<{ aberto: boolean; cliente: Cliente | null }>({
    aberto: false, cliente: null,
  });

  const lista = useMemo(() => {
    const b = normalizar(busca.trim());
    const filtrados = (clientes ?? []).filter((c) => {
      if (status && c.status !== status) return false;
      if (!b) return true;
      // Busca única: nome, razão social, telefone, documento, e-mail.
      return [c.nome, c.razao_social, c.telefone, c.documento, c.email]
        .some((v) => v && normalizar(String(v)).includes(b));
    });

    // Status ordena pela etapa do ciclo (lead → ativo → perdido), não pelo
    // alfabeto: é assim que a informação faz sentido.
    const valor: Record<CampoOrdem, (c: Cliente) => string | number | null> = {
      buffet:   (c) => nomeDoBuffet(c.empresa_id),
      nome:     (c) => c.nome,
      contato:  (c) => c.telefone,
      status:   (c) => STATUS_CLIENTE.findIndex((s) => s.value === c.status),
      origem:   (c) => labelDe(ORIGENS, c.origem) || null,
      criado_em: (c) => c.criado_em,
    };
    return [...filtrados].sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [clientes, busca, status, ordem, nomeDoBuffet]);

  // Busca, filtro e ação moram no cabeçalho fixo do módulo.
  useSetCrmFiltros(
    // Uma linha só, inclusive no celular: o cabeçalho é fixo, cada linha a
    // mais come tela de conteúdo o tempo todo.
    <div className="flex items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Texto
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, telefone, CPF/CNPJ ou e-mail"
          className="pl-9"
        />
      </div>
      <Selecao
        value={status}
        onChange={setStatus}
        vazio="Todos os status"
        options={STATUS_CLIENTE}
        className="w-auto max-w-[38%] shrink-0 sm:max-w-none"
      />
      {podeCriar && (
        <>
          <Button
            variant="outline"
            className="shrink-0 px-2.5 sm:px-4"
            title="Importar lista de clientes (CSV ou Excel)"
            onClick={() => setImportar(true)}
          >
            <Upload className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Importar</span>
          </Button>
          <Button
            className="shrink-0 px-2.5 sm:px-4"
            title="Novo cliente"
            onClick={() => setForm({ aberto: true, cliente: null })}
          >
            <Plus className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Novo cliente</span>
          </Button>
        </>
      )}
    </div>,
    [busca, status, podeCriar]
  );

  const ordProps = {
    ordem,
    dicas: DICAS,
    onOrdenar: (campo: CampoOrdem) => setOrdem((o) => alternarOrdem(o, campo)),
  };

  return (
    <div className="space-y-4">
      {isLoading ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : lista.length === 0 ? (
        <Vazio
          icone={Users}
          titulo={clientes?.length ? 'Nenhum cliente com esses filtros' : 'Nenhum cliente cadastrado'}
          descricao={
            clientes?.length
              ? 'Ajuste a busca ou o status para encontrar quem você procura.'
              : 'Comece pelo básico: nome e WhatsApp já bastam. O resto você completa quando precisar.'
          }
          acao={
            podeCriar && !clientes?.length ? (
              <Button onClick={() => setForm({ aberto: true, cliente: null })}>
                <Plus className="mr-1.5 h-4 w-4" /> Cadastrar o primeiro
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] text-[13.5px]">
            <thead className="bg-muted/40 text-left text-[12px] uppercase tracking-wide text-muted-foreground">
              <tr>
                {verTodos && <ThOrd campo="buffet" label="Buffet" {...ordProps} />}
                <ThOrd campo="nome"      label="Cliente"  {...ordProps} />
                <ThOrd campo="contato"   label="Contato"  {...ordProps} />
                <ThOrd campo="status"    label="Status"   {...ordProps} />
                <ThOrd campo="origem"    label="Origem"   {...ordProps} />
                <ThOrd campo="criado_em" label="Cadastro" {...ordProps} />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((c) => {
                const wa = linkWhatsapp(c.telefone);
                return (
                  <tr key={c.id} className="hover:bg-muted/30">
                    {verTodos && (
                      <td className="whitespace-nowrap px-4 py-2.5 text-[12.5px] text-muted-foreground">
                        {nomeDoBuffet(c.empresa_id)}
                      </td>
                    )}
                    <td className="px-4 py-2.5">
                      <Link to={`/crm/clientes/${c.id}`} className="font-medium text-foreground hover:text-primary">
                        {c.nome}
                      </Link>
                      <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                        {c.tipo_pessoa === 'pj' ? 'PJ' : 'PF'}
                        {(c.restricoes?.length > 0 || c.restricoes_obs) && (
                          <span
                            className="inline-flex items-center gap-1 whitespace-nowrap text-amber-600"
                            title={[c.restricoes?.join(', '), c.restricoes_obs].filter(Boolean).join(' — ')}
                          >
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            {c.restricoes?.length > 0 ? c.restricoes.join(', ') : 'restrição'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {c.telefone ? (
                        <span className="flex items-center gap-1.5">
                          {mascaraTelefone(c.telefone)}
                          {wa && (
                            <a
                              href={wa}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir no WhatsApp"
                              className="text-emerald-600 hover:text-emerald-700"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-medium ${CORES_STATUS[c.status]}`}>
                        {labelDe(STATUS_CLIENTE, c.status)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {labelDe(ORIGENS, c.origem) || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{formatData(c.criado_em)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ClienteForm
        aberto={form.aberto}
        cliente={form.cliente}
        onFechar={() => setForm({ aberto: false, cliente: null })}
      />

      <ImportarDialog
        aberto={importar}
        onFechar={() => setImportar(false)}
        titulo="Importar clientes"
        colunas={COLUNAS_CLIENTE}
        nomeModelo="modelo-clientes.xlsx"
        // Telefone e documento identificam a pessoa: é por eles que se sabe
        // se a linha já está cadastrada.
        chaveExistente={new Set(
          (clientes ?? []).flatMap((c) => [c.telefone, c.documento].filter(Boolean) as string[])
        )}
        chaveDaLinha={(d) => (d.telefone as string) || (d.documento as string) || null}
        onImportar={async (linhas) => {
          if (!empresaAlvo) throw new Error('Escolha um buffet antes de importar.');
          await importarClientes(empresaAlvo, linhas);
          qc.invalidateQueries({ queryKey: ['crm', 'clientes'] });
        }}
      />
    </div>
  );
}
