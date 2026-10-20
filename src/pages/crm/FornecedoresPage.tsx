// Lista de fornecedores e de parceiros — mesma base, recortes diferentes.
// O parceiro (cerimonialista, decorador, espaço) aparece aqui porque você
// contrata ele E ele te manda cliente; separar em dois cadastros perderia o
// rastro de quem trouxe quanto faturamento.
import { useMemo, useState } from 'react';
import { Plus, Search, Tag, Truck, Handshake, MessageCircle, Pencil, Trash2, AlertTriangle, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Selecao, Texto, Vazio } from '@/components/crm/Campos';
import FornecedorForm from '@/components/crm/FornecedorForm';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { cn } from '@/lib/utils';
import ImportarDialog from '@/components/crm/ImportarDialog';
import { COLUNAS_FORNECEDOR } from '@/lib/importacao';
import { useFornecedores } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { useSetCrmFiltros } from '@/contexts/CrmFiltrosContext';
import { excluirFornecedor, importarFornecedores } from '@/lib/crm-store';
import { invalidarFornecedor } from '@/lib/cadastro-sync';
import {
  CATEGORIAS_FORNECEDOR, TIPOS_FORNECEDOR, labelDe, linkWhatsapp, mascaraTelefone,
  type Fornecedor,
} from '@/lib/crm';
import CampoBusca from '@/components/CampoBusca';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';

const normalizar = (s: string) =>
  s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

type CampoOrdem = 'buffet' | 'nome' | 'categoria' | 'contato';

// A ordem mora no banco, uma para cada lista (crm.fornecedores e
// crm.parceiros): a mesma tela, mas quem procura parceiro pode querer outra
// ordem. Vale a do usuário, senão a do admin, senão esta, a de antes.
const ORDEM_DO_SISTEMA: Ordem<CampoOrdem> = { campo: 'nome', asc: true };
const COLUNAS: readonly CampoOrdem[] = ['buffet', 'nome', 'categoria', 'contato'];
// Quem não vê a coluna "Buffet" não pode ficar preso à ordem do admin por ela.
const COLUNAS_SEM_BUFFET = COLUNAS.filter((c) => c !== 'buffet');
/** O "Ordenar" do celular oferece as mesmas colunas do cabeçalho. */
const COLUNAS_DO_MENU: { id: CampoOrdem; label: string }[] = [
  { id: 'buffet', label: 'Buffet' },
  { id: 'nome', label: 'Nome' },
  { id: 'categoria', label: 'Categoria' },
  { id: 'contato', label: 'Contato' },
];

// O que o PRÓXIMO clique faz, para o tooltip da coluna.
const DICAS: Record<CampoOrdem, [string, string]> = {
  buffet:    ['A → Z', 'Z → A'],
  nome:      ['A → Z', 'Z → A'],
  categoria: ['A → Z', 'Z → A'],
  contato:   ['A → Z', 'Z → A'],
};

export default function FornecedoresPage({ modo }: { modo: 'fornecedor' | 'parceiro' }) {
  const qc = useQueryClient();
  const { podeEditar, podeCriar, verTodos, ehMeu, nomeDoBuffet, empresaAlvo } = useEscopo();
  const mostrarBuffet = !ehMeu;
  const { data: todos, isLoading } = useFornecedores();
  const [busca, setBusca] = useEstadoPersistente('crm.fornecedores.busca', '');
  const [categoria, setCategoria] = useEstadoPersistente('crm.fornecedores.categoria', '');
  const [importar, setImportar] = useState(false);
  const [form, setForm] = useState<{ aberto: boolean; item: Fornecedor | null }>({
    aberto: false, item: null,
  });
  const [excluir, setExcluir] = useState<Fornecedor | null>(null);

  const parceiro = modo === 'parceiro';
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    parceiro ? 'crm.parceiros' : 'crm.fornecedores',
    ORDEM_DO_SISTEMA,
    { validas: mostrarBuffet ? COLUNAS : COLUNAS_SEM_BUFFET },
  );

  const lista = useMemo(() => {
    const b = normalizar(busca.trim());
    const base = (todos ?? [])
      // Cada lista aceita quem é "daquele tipo" OU quem foi marcado como
      // também sendo. Um cadastro só pode viver nas duas.
      .filter((f) => (parceiro
        ? f.tipo === 'parceiro' || f.indica_clientes
        : f.tipo !== 'parceiro' || f.tambem_fornecedor))
      .filter((f) => !categoria || f.categoria === categoria)
      .filter((f) => !b || [f.nome, f.razao_social, f.contato_nome, f.cnpj, f.telefone]
        .some((v) => v && normalizar(String(v)).includes(b)));

    const valor: Record<CampoOrdem, (f: Fornecedor) => string | null> = {
      buffet:    (f) => nomeDoBuffet(f.empresa_id),
      nome:      (f) => f.nome,
      categoria: (f) => f.categoria,
      contato:   (f) => f.contato_nome || f.telefone,
    };
    return [...base].sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [todos, busca, categoria, parceiro, ordem.campo, ordem.asc, nomeDoBuffet]);

  // O filtro oferece só o que EXISTE nesta lista. O catálogo inteiro (com
  // "Hortifrúti", "Congelados"…) é para CADASTRAR; num filtro ele só dava
  // opções que não encontram nada — e a escolhida no momento fica na lista
  // mesmo que o último registro dela acabe de sair.
  const categorias = useMemo(() => {
    const doBuffet = (todos ?? [])
      .filter((f) => (parceiro
        ? f.tipo === 'parceiro' || f.indica_clientes
        : f.tipo !== 'parceiro' || f.tambem_fornecedor))
      .map((f) => f.categoria)
      .filter((c): c is string => !!c);
    const usadas = [...new Set(categoria ? [...doBuffet, categoria] : doBuffet)];
    return usadas.sort((a, b) => a.localeCompare(b, 'pt-BR')).map((c) => ({ value: c, label: c }));
  }, [todos, parceiro, categoria]);

  // Busca, filtro e ação moram no cabeçalho fixo do módulo.
  useSetCrmFiltros({
    // Uma linha só, como nas outras sub-abas: com o seletor de buffet reduzido
    // a ícone, busca + filtro + ações cabem ao lado dele.
    compacto: true,
    busca: (
      <CampoBusca
        value={busca}
        onChange={setBusca}
        placeholder="Buscar por nome, CNPJ ou vendedor"
        className="w-full"
      />
    ),
    filtros: (
    <div className="flex items-center gap-2">
      <Selecao
        compacto
        icone={Tag}
        value={categoria}
        onChange={setCategoria}
        vazio="Todas as categorias"
        title="Filtrar por categoria"
        options={categorias}
        className="w-auto shrink-0 sm:w-[190px]"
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
        title="Importar lista (CSV ou Excel)"
        onClick={() => setImportar(true)}
      >
        <Upload className="h-4 w-4" />
        <span className="hidden sm:inline">Importar</span>
      </Button>
      <Button
        className="shrink-0 px-2.5 sm:px-4"
        title={`Novo ${parceiro ? 'parceiro' : 'fornecedor'}`}
        onClick={() => setForm({ aberto: true, item: null })}
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">Novo</span>
      </Button>
    </>
  ) : null },
    [busca, categoria, categorias, podeCriar, parceiro]
  );

  const ordProps = { ordem, dicas: DICAS, onOrdenar: ordenar };
  // O "Voltar à ordem padrão" mora na ponta direita do cabeçalho. No
  // computador, quem não edita só tem essa coluna enquanto houver o que
  // voltar. No celular ela sempre existe: ali ficam só Nome e Contato, e o
  // "Ordenar" da ponta é o jeito de ver e escolher a ordem por outra coluna.
  const colunaDaPonta = podeEditar || personalizada;
  const colunasDoMenu = mostrarBuffet ? COLUNAS_DO_MENU : COLUNAS_DO_MENU.filter((c) => c.id !== 'buffet');

  return (
    <div className="space-y-4">
      {isLoading ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : lista.length === 0 ? (
        <Vazio
          icone={parceiro ? Handshake : Truck}
          titulo={`Nenhum ${parceiro ? 'parceiro' : 'fornecedor'} por aqui`}
          descricao={
            parceiro
              ? 'Cerimonialista, decorador, fotógrafo, dono de espaço: é daqui que vem boa parte dos leads de buffet.'
              : 'Cadastre quem te vende insumo e serviço, com as condições comerciais. É o que alimenta a cotação e o contas a pagar depois.'
          }
          acao={
            podeCriar ? (
              <Button onClick={() => setForm({ aberto: true, item: null })}>
                <Plus className="mr-1.5 h-4 w-4" /> Cadastrar
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          {/* No celular ficam Nome e Contato; o resto sai da tabela. A largura
              mínima só vale do `sm` para cima: no celular era ela que fazia a
              tabela vazar pela direita e a tela parecer torta. No computador a
              tabela cabe na largura da página porque o contato ocupa duas
              linhas (nome e telefone) e categoria e condições podem quebrar. */}
          <table className="w-full text-[13.5px] sm:min-w-[760px]">
            <thead className="bg-muted/40 text-left text-[12px] uppercase tracking-wide text-muted-foreground">
              <tr>
                {mostrarBuffet && <ThOrd campo="buffet" label="Buffet" cls="hidden sm:table-cell" {...ordProps} />}
                <ThOrd campo="nome"      label="Nome"      {...ordProps} />
                <ThOrd campo="categoria" label="Categoria" cls="hidden sm:table-cell" {...ordProps} />
                {/* "Contato" e nao "Vendedor / contato": o cabecalho comprido
                    sozinho custava 186px e empurrava a tabela para fora da tela
                    no celular. A coluna mostra o vendedor do mesmo jeito. */}
                <ThOrd campo="contato"   label="Contato" cls="text-center" {...ordProps} />
                {/* Condições é texto montado de vários campos: ordenar por ele
                    não diria nada útil. */}
                <th className="hidden px-4 py-2.5 font-semibold sm:table-cell">Condições</th>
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
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((f) => {
                const telefone = f.contato_telefone || f.telefone || '';
                const wa = linkWhatsapp(telefone);
                const condicoes = [
                  f.prazo_pagamento_dias != null &&
                    (f.prazo_pagamento_dias === 0 ? 'à vista' : `${f.prazo_pagamento_dias}d p/ pagar`),
                  f.prazo_entrega_dias != null &&
                    (f.prazo_entrega_dias === 0 ? 'entrega no dia' : `entrega ${f.prazo_entrega_dias}d`),
                  f.dias_entrega?.length && f.dias_entrega.join('/'),
                ].filter(Boolean).join(' · ');
                return (
                  <tr key={f.id} className={f.ativo === false ? 'opacity-50' : undefined}>
                    {mostrarBuffet && (
                      <td className="hidden whitespace-nowrap px-4 py-2.5 text-[12.5px] text-muted-foreground sm:table-cell">
                        {nomeDoBuffet(f.empresa_id)}
                      </td>
                    )}
                    <td className="px-2 py-2.5 sm:px-4">
                      <span className="block max-w-[110px] truncate font-medium text-foreground sm:max-w-[220px]">{f.nome}</span>
                      {/* `flex-wrap` + `whitespace-nowrap` nos selos: sem isso a
                          coluna estreita quebrava "indica clientes" no meio e o
                          selo desalinhava do texto ao lado. */}
                      <div className="flex max-w-[110px] flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-muted-foreground sm:max-w-none">
                        {labelDe(TIPOS_FORNECEDOR, f.tipo)}
                        {f.indica_clientes && f.tipo !== 'parceiro' && (
                          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-primary/10 px-1.5 py-0.5 leading-none text-primary">
                            também parceiro
                          </span>
                        )}
                        {f.tambem_fornecedor && f.tipo === 'parceiro' && (
                          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-primary/10 px-1.5 py-0.5 leading-none text-primary">
                            também fornecedor
                          </span>
                        )}
                        {f.ativo === false && (
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-warning">
                            <AlertTriangle className="h-3 w-3" /> inativo
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">
                      <span className="line-clamp-2 min-w-[90px]">{f.categoria || ''}</span>
                    </td>
                    <td className="px-2 py-2.5 text-center sm:px-4">
                      {f.contato_nome || telefone ? (
                        // Nome em cima e telefone embaixo: numa linha só, o
                        // contato era a coluna que empurrava a tabela para fora.
                        <div className="min-w-0 leading-tight">
                          {f.contato_nome && (
                            <span className="mx-auto block max-w-[120px] truncate sm:max-w-[190px]" title={f.contato_nome}>
                              {f.contato_nome}
                            </span>
                          )}
                          {telefone && (
                            <span className="mt-0.5 flex items-center justify-center gap-1.5 whitespace-nowrap text-[12.5px] tabular-nums text-muted-foreground">
                              {mascaraTelefone(telefone)}
                              {wa && (
                                <a href={wa} target="_blank" rel="noreferrer" title="Abrir no WhatsApp"
                                   aria-label={`Abrir ${f.contato_nome || f.nome} no WhatsApp`}
                                   className="text-success hover:text-success/80">
                                  <MessageCircle className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </span>
                          )}
                        </div>
                      ) : null}
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">
                      <span className="line-clamp-2 min-w-[140px]" title={condicoes || undefined}>{condicoes || ''}</span>
                    </td>
                    <td className={cn('px-1 py-2.5 sm:px-2', !colunaDaPonta && 'sm:hidden')}>
                      {podeEditar && (
                        <div className="flex justify-end gap-0.5">
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="Editar"
                            aria-label={`Editar ${f.nome}`}
                            onClick={() => setForm({ aberto: true, item: f })}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="Excluir"
                            aria-label={`Excluir ${f.nome}`}
                            onClick={() => setExcluir(f)}>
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

      <FornecedorForm
        aberto={form.aberto}
        fornecedor={form.item}
        modo={modo}
        onFechar={() => setForm({ aberto: false, item: null })}
      />

      <ImportarDialog
        aberto={importar}
        onFechar={() => setImportar(false)}
        titulo={`Importar ${parceiro ? 'parceiros' : 'fornecedores'}`}
        colunas={COLUNAS_FORNECEDOR}
        nomeModelo={`modelo-${parceiro ? 'parceiros' : 'fornecedores'}.xlsx`}
        // Aqui a identidade é o CNPJ ou o nome — fornecedor raramente repete nome.
        chaveExistente={new Set(
          (todos ?? []).flatMap((f) => [f.cnpj, f.nome.toLowerCase()].filter(Boolean) as string[])
        )}
        chaveDaLinha={(d) => (d.cnpj as string) || String(d.nome ?? '').toLowerCase() || null}
        onImportar={async (linhas) => {
          if (!empresaAlvo) throw new Error('Escolha um buffet antes de importar.');
          // Importando pela aba Parceiros, o cadastro nasce como parceiro.
          await importarFornecedores(
            empresaAlvo,
            linhas.map((l) => (parceiro ? { ...l, tipo: l.tipo ?? 'parceiro', indica_clientes: true } : l))
          );
          invalidarFornecedor(qc);
        }}
      />

      <ConfirmDialog
        open={!!excluir}
        title="Excluir cadastro"
        description={`Excluir "${excluir?.nome}"? Se ele já tiver compras lançadas, prefira marcar como inativo.`}
        confirmLabel="Excluir"
        onOpenChange={(v) => !v && setExcluir(null)}
        onConfirm={async () => {
          if (!excluir) return;
          try {
            await excluirFornecedor(excluir.id);
            // A lista, a agenda e o que era dele (documentos e interações).
            invalidarFornecedor(qc, excluir.id);
            toast.success('Cadastro excluído.');
          } catch {
            toast.error('Não foi possível excluir', {
              description: 'Ele provavelmente já está ligado a outros registros. Marque como inativo.',
            });
          } finally {
            setExcluir(null);
          }
        }}
      />
    </div>
  );
}
