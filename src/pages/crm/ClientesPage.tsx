// Lista de clientes: busca tolerante, filtros e cadastro rápido.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleDot, Plus, Search, Users, MessageCircle, AlertTriangle, Trash2, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Selecao, Texto, Vazio } from '@/components/crm/Campos';
import ClienteForm from '@/components/crm/ClienteForm';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { cn } from '@/lib/utils';
import ImportarDialog from '@/components/crm/ImportarDialog';
import ExcluirClienteDialog from '@/components/crm/ExcluirClienteDialog';
import { invalidarCliente } from '@/lib/cadastro-sync';
import { COLUNAS_CLIENTE } from '@/lib/importacao';
import { importarClientes } from '@/lib/crm-store';
import { chaveDoTelefone } from '@/lib/telefone';
import { useClientes } from '@/hooks/use-crm';
import { usePodeExcluirCliente } from '@/hooks/use-pode-excluir-cliente';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { useSetCrmFiltros } from '@/contexts/CrmFiltrosContext';
import {
  ORIGENS, STATUS_CLIENTE, formatData, labelDe, linkWhatsapp, mascaraTelefone,
  type Cliente,
} from '@/lib/crm';
import CampoBusca from '@/components/CampoBusca';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import CodigoBadge from '@/components/CodigoBadge';
import { textoDoCodigo } from '@/lib/codigos';

const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

type CampoOrdem = 'buffet' | 'nome' | 'contato' | 'status' | 'origem' | 'criado_em';

// A ordem mora no banco (crm.clientes): a do usuário, senão a que o admin
// escolheu para todos, senão esta, que era a da tela antes.
const ORDEM_DO_SISTEMA: Ordem<CampoOrdem> = { campo: 'nome', asc: true };
const COLUNAS: readonly CampoOrdem[] = ['buffet', 'nome', 'contato', 'status', 'origem', 'criado_em'];
// Quem não vê a coluna "Buffet" não pode ficar preso à ordem do admin por ela.
const COLUNAS_SEM_BUFFET = COLUNAS.filter((c) => c !== 'buffet');
/** O "Ordenar" do celular oferece as mesmas colunas do cabeçalho. */
const COLUNAS_DO_MENU: { id: CampoOrdem; label: string }[] = [
  { id: 'buffet', label: 'Buffet' },
  { id: 'nome', label: 'Cliente' },
  { id: 'contato', label: 'Contato' },
  { id: 'status', label: 'Status' },
  { id: 'origem', label: 'Origem' },
  { id: 'criado_em', label: 'Cadastro' },
];

// O que o PRÓXIMO clique faz, para o tooltip da coluna.
const DICAS: Record<CampoOrdem, [string, string]> = {
  buffet:    ['A → Z', 'Z → A'],
  nome:      ['A → Z', 'Z → A'],
  contato:   ['menor número primeiro', 'maior número primeiro'],
  status:    ['lead primeiro', 'perdido primeiro'],
  origem:    ['A → Z', 'Z → A'],
  criado_em: ['mais antigo primeiro', 'mais recente primeiro'],
};

const CORES_STATUS: Record<Cliente['status'], string> = {
  lead:       'bg-muted text-foreground',
  negociacao: 'bg-warning/10 text-warning',
  ativo:      'bg-success/10 text-success',
  ex_cliente: 'bg-petrol/10 text-petrol',
  perdido:    'bg-destructive/10 text-destructive',
};

export default function ClientesPage() {
  const { podeCriar, verTodos, ehMeu, nomeDoBuffet, empresaAlvo } = useEscopo();
  // Mostra de quem e o registro sempre que nao for o buffet do proprio admin.
  const mostrarBuffet = !ehMeu;
  const qc = useQueryClient();
  const { data: clientes, isLoading } = useClientes();
  const [busca, setBusca] = useEstadoPersistente('crm.clientes.busca', '');
  const [status, setStatus] = useEstadoPersistente('crm.clientes.status', '');
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    'crm.clientes', ORDEM_DO_SISTEMA, { validas: mostrarBuffet ? COLUNAS : COLUNAS_SEM_BUFFET },
  );
  const [importar, setImportar] = useState(false);
  const [form, setForm] = useState<{ aberto: boolean; cliente: Cliente | null }>({
    aberto: false, cliente: null,
  });
  // Excluir fica na linha só para o dono, o admin da equipe e o admin do sistema.
  const podeExcluir = usePodeExcluirCliente();
  const [excluir, setExcluir] = useState<Cliente | null>(null);

  const lista = useMemo(() => {
    const b = normalizar(busca.trim());
    const filtrados = (clientes ?? []).filter((c) => {
      if (status && c.status !== status) return false;
      if (!b) return true;
      // Busca única: nome, razão social, telefone, documento, e-mail.
      return [c.nome, c.razao_social, c.telefone, c.documento, c.email, textoDoCodigo(c.codigo)]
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
  }, [clientes, busca, status, ordem.campo, ordem.asc, nomeDoBuffet]);

  // O que a importação compara, com o nome de quem já tem cada chave: a
  // conferência diz "WhatsApp já está no cadastro de Aline".
  const chavesDosClientes = useMemo(() => {
    const m = new Map<string, string>();
    (clientes ?? []).forEach((c) => {
      const tel = chaveDoTelefone(c.telefone);
      if (tel) m.set(`tel:${tel}`, c.nome);
      if (c.documento) m.set(`doc:${c.documento}`, c.nome);
    });
    return m;
  }, [clientes]);

  // O filtro mostra só os status que APARECEM na lista (mais o escolhido, que
  // não pode sumir do próprio seletor). A lista completa continua no cadastro.
  const statusDisponiveis = useMemo(() => {
    const presentes = new Set((clientes ?? []).map((c) => c.status));
    if (status) presentes.add(status as Cliente['status']);
    return STATUS_CLIENTE.filter((o) => presentes.has(o.value as Cliente['status']));
  }, [clientes, status]);

  // Busca, filtro e ação moram no cabeçalho fixo do módulo.
  useSetCrmFiltros({
    // Uma linha só, como nas outras sub-abas: com o seletor de buffet reduzido
    // a ícone, busca + filtro + ações cabem ao lado dele.
    compacto: true,
    busca: (
      <CampoBusca
        value={busca}
        onChange={setBusca}
        placeholder="Buscar por nome, código, telefone, CPF/CNPJ ou e-mail"
        className="w-full"
      />
    ),
    filtros: (
    <div className="flex items-center gap-2">
      <Selecao
        compacto
        icone={CircleDot}
        value={status}
        onChange={setStatus}
        vazio="Todos os status"
        title="Filtrar por status"
        options={statusDisponiveis}
        className="w-auto shrink-0 sm:w-[170px]"
      />
    </div>
  ),
  // Os botões de ação vão para o SLOT PRÓPRIO: no desktop o CrmLayout os
  // manda para o cabeçalho do app (mesmo lugar de Calendário e Operações);
  // no celular eles ficam aqui na barra.
  acao: podeCriar ? (
    <>
      <Button
        variant="outline"
        className="shrink-0 px-2.5 sm:px-4"
        title="Importar lista de clientes (CSV ou Excel)"
        onClick={() => setImportar(true)}
      >
        <Upload className="h-4 w-4" />
        <span className="hidden sm:inline">Importar</span>
      </Button>
      <Button
        className="shrink-0 px-2.5 sm:px-4"
        title="Novo cliente"
        onClick={() => setForm({ aberto: true, cliente: null })}
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">Novo</span>
      </Button>
    </>
  ) : null },
    [busca, status, statusDisponiveis, podeCriar]
  );

  const ordProps = { ordem, dicas: DICAS, onOrdenar: ordenar };
  // O "Voltar à ordem padrão" mora na ponta direita do cabeçalho. No
  // computador, quem não exclui só tem essa coluna enquanto houver o que
  // voltar. No celular ela sempre existe: ali ficam só Cliente e Contato, e o
  // "Ordenar" da ponta é o jeito de ver e escolher a ordem por outra coluna.
  const colunaDaPonta = podeExcluir || personalizada;
  const colunasDoMenu = mostrarBuffet ? COLUNAS_DO_MENU : COLUNAS_DO_MENU.filter((c) => c.id !== 'buffet');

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
          {/* No celular só Cliente e Contato: o resto sai da tabela em vez de
              empurrar a linha para fora da tela. A largura mínima de 720px
              passa a valer só a partir do `sm` — no celular era ela que fazia a
              tabela vazar pela direita e a tela parecer torta. */}
          <table className="w-full text-[13.5px] sm:min-w-[720px]">
            <thead className="bg-muted/40 text-left text-[12px] uppercase tracking-wide text-muted-foreground">
              <tr>
                {mostrarBuffet && <ThOrd campo="buffet" label="Buffet" cls="hidden sm:table-cell" {...ordProps} />}
                <ThOrd campo="nome"      label="Cliente"  {...ordProps} />
                <ThOrd campo="contato"   label="Contato"  cls="text-center" {...ordProps} />
                <ThOrd campo="status"    label="Status"   cls="hidden sm:table-cell" {...ordProps} />
                <ThOrd campo="origem"    label="Origem"   cls="hidden sm:table-cell" {...ordProps} />
                <ThOrd campo="criado_em" label="Cadastro" cls="hidden sm:table-cell" {...ordProps} />
                <th className={cn('px-1 py-2.5 sm:px-2', !colunaDaPonta && 'sm:hidden')}>
                  <div className="flex items-center justify-end gap-0.5">
                    <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="-my-1.5" />
                    <div className="-my-1.5 sm:hidden">
                      <OrdenarPorMenu
                        colunas={colunasDoMenu}
                        ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                        onOrdenar={(id) => ordenar(id as CampoOrdem)}
                      />
                    </div>
                  </div>
                  {podeExcluir && <span className="sr-only">Ações</span>}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((c) => {
                const wa = linkWhatsapp(c.telefone);
                return (
                  <tr key={c.id} className="hover:bg-muted/30">
                    {mostrarBuffet && (
                      <td className="hidden whitespace-nowrap px-4 py-2.5 text-[12.5px] text-muted-foreground sm:table-cell">
                        {nomeDoBuffet(c.empresa_id)}
                      </td>
                    )}
                    <td className="px-4 py-2.5">
                      <Link to={`/cadastros/clientes/${c.id}`} className="block max-w-[150px] truncate font-medium text-foreground hover:text-primary sm:max-w-[220px]">
                        {c.nome}
                      </Link>
                      <div className="flex items-center gap-1.5 whitespace-nowrap text-[11.5px] text-muted-foreground">
                        <CodigoBadge codigo={c.codigo} variante="cliente" title="Código do cliente" />
                        {c.tipo_pessoa === 'pj' ? 'PJ' : 'PF'}
                        {(c.restricoes?.length > 0 || c.restricoes_obs) && (
                          <span
                            className="inline-flex items-center gap-1 whitespace-nowrap text-warning"
                            title={[c.restricoes?.join(', '), c.restricoes_obs].filter(Boolean).join(' · ')}
                          >
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            {c.restricoes?.length > 0 ? c.restricoes.join(', ') : 'restrição'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-center tabular-nums">
                      {c.telefone ? (
                        <span className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                          {mascaraTelefone(c.telefone)}
                          {wa && (
                            <a
                              href={wa}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir no WhatsApp"
                              className="text-success hover:text-success/80"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground"></span>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-2.5 sm:table-cell">
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium ${CORES_STATUS[c.status]}`}>
                        {labelDe(STATUS_CLIENTE, c.status)}
                      </span>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:table-cell">
                      {labelDe(ORIGENS, c.origem) || ''}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:table-cell">{formatData(c.criado_em)}</td>
                    <td className={cn('px-1 py-2.5 sm:px-2', !colunaDaPonta && 'sm:hidden')}>
                      {podeExcluir && (
                        <div className="flex justify-end">
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="Excluir"
                            aria-label={`Excluir ${c.nome}`}
                            onClick={() => setExcluir(c)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      )}
                    </td>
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

      <ExcluirClienteDialog cliente={excluir} onFechar={() => setExcluir(null)} />

      <ImportarDialog
        aberto={importar}
        onFechar={() => setImportar(false)}
        titulo="Importar clientes"
        colunas={COLUNAS_CLIENTE}
        nomeModelo="modelo-clientes.xlsx"
        // Telefone e documento identificam a pessoa: é por eles que se sabe
        // se a linha já está cadastrada. O telefone pela mesma chave do banco
        // (é ele o único do buffet); a lista é a do buffet escolhido, porque
        // importar só abre com um buffet de destino.
        chaveExistente={chavesDosClientes}
        chaveDaLinha={(d) => {
          const tel = chaveDoTelefone(d.telefone as string | undefined);
          return [tel && `tel:${tel}`, d.documento ? `doc:${String(d.documento)}` : null];
        }}
        rotuloDaChave={(k) => (k.startsWith('tel:') ? 'WhatsApp' : 'CPF/CNPJ')}
        onImportar={async (linhas) => {
          if (!empresaAlvo) throw new Error('Escolha um buffet antes de importar.');
          await importarClientes(empresaAlvo, linhas);
          // Sem id: a importação mexe em vários clientes de uma vez.
          invalidarCliente(qc);
        }}
      />
    </div>
  );
}
