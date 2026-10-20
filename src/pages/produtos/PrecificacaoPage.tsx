// Precificação: os orçamentos de evento do buffet, pela conta da planilha
// "Construção de preço" da Regra 3 (14/10/2026). Cada linha abre a tela do
// orçamento (/produtos/precificacao/:id); o novo abre em /novo.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BookOpen, Building2, Calculator, ChevronDown, Plus, SlidersHorizontal, Trash2, Users } from 'lucide-react';
import EquipePadraoDialog from '@/components/produtos/EquipePadraoDialog';
import PadroesDoOrcamentoDialog from '@/components/produtos/PadroesDoOrcamentoDialog';
import CardapiosProntosDialog from '@/components/produtos/CardapiosProntosDialog';
import PerfilDoBuffetDialog from '@/components/proposta/PerfilDoBuffetDialog';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import BarraFixa from '@/components/BarraFixa';
import CampoBusca from '@/components/CampoBusca';
import ConfirmDialog from '@/components/ConfirmDialog';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { Vazio } from '@/components/crm/Campos';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import { usePrecificacaoEscopo } from '@/hooks/use-precificacao-escopo';
import { brl } from '@/lib/financeiro';
import { combinaAlgum } from '@/lib/texto';
import { textoDoCodigo } from '@/lib/codigos';
import CodigoBadge from '@/components/CodigoBadge';
import { excluirOrcamento, listarOrcamentos, type OrcamentoDaLista as Orcamento } from '@/lib/precificacao-store';

type CampoOrdem = 'nome' | 'convidados' | 'data' | 'preco' | 'porConvidado' | 'atualizado';

const ORDEM_DO_SISTEMA: Ordem<CampoOrdem> = { campo: 'atualizado', asc: false };
const COLUNAS: readonly CampoOrdem[] = ['nome', 'convidados', 'data', 'preco', 'porConvidado', 'atualizado'];
const COLUNAS_DO_MENU: { id: CampoOrdem; label: string }[] = [
  { id: 'nome', label: 'Orçamento' },
  { id: 'convidados', label: 'Convidados' },
  { id: 'data', label: 'Data do evento' },
  { id: 'preco', label: 'Preço' },
  { id: 'porConvidado', label: 'Por convidado' },
  { id: 'atualizado', label: 'Atualizado' },
];
const DICAS: Record<CampoOrdem, [string, string]> = {
  nome:         ['A → Z', 'Z → A'],
  convidados:   ['menos primeiro', 'mais primeiro'],
  data:         ['mais perto primeiro', 'mais longe primeiro'],
  preco:        ['mais barato primeiro', 'mais caro primeiro'],
  porConvidado: ['mais barato primeiro', 'mais caro primeiro'],
  atualizado:   ['mais antigo primeiro', 'mais recente primeiro'],
};

const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const porConvidado = (o: Orcamento) => (o.preco_total != null && o.convidados > 0 ? o.preco_total / o.convidados : null);

export default function PrecificacaoPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const escopo = usePrecificacaoEscopo();
  const { empresaId, podeEditar, pronto, carregando } = escopo;

  const { data: orcamentos = [], isLoading, error } = useQuery({
    queryKey: ['prec', 'orcamentos', empresaId ?? 'regra3'],
    enabled: pronto,
    queryFn: () => listarOrcamentos(empresaId),
  });

  const [busca, setBusca] = useState('');
  const [excluir, setExcluir] = useState<Orcamento | null>(null);
  const [equipePadrao, setEquipePadrao] = useState(false);
  const [padroes, setPadroes] = useState(false);
  const [perfil, setPerfil] = useState(false);
  const [cardapios, setCardapios] = useState(false);
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    'prod.precificacao', ORDEM_DO_SISTEMA, { validas: COLUNAS },
  );

  const lista = useMemo(() => {
    const valor: Record<CampoOrdem, (o: Orcamento) => string | number | null> = {
      nome: (o) => o.nome,
      convidados: (o) => o.convidados,
      data: (o) => o.data_evento,
      preco: (o) => o.preco_total,
      porConvidado: (o) => porConvidado(o),
      atualizado: (o) => o.atualizado_em ?? null,
    };
    return orcamentos
      .filter((o) => combinaAlgum([o.nome, o.observacoes, o.para_quem, textoDoCodigo(o.codigo)], busca))
      .sort(compararPor((o: Orcamento) => o.nome, true))
      .sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [orcamentos, busca, ordem.campo, ordem.asc]);

  const acoes = (
    <>
      {escopo.seletor}
      {/* Pedido da dona, 19/10/2026: com os cardápios prontos eram quatro
          botões de padrão no cabeçalho; viraram um menu "Padrões" só. */}
      {podeEditar && pronto && empresaId && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="shrink-0 gap-1.5 px-2.5 sm:px-3" title="Com o que o orçamento novo do buffet nasce" aria-label="Padrões">
              <SlidersHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Padrões</span>
              <ChevronDown className="hidden h-3.5 w-3.5 opacity-70 sm:inline" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[220px] text-[13px]">
            <DropdownMenuItem className="gap-2" title="Funções e proporções com que o orçamento novo nasce" onSelect={() => setEquipePadrao(true)}>
              <Users className="h-4 w-4 text-muted-foreground" /> Equipe padrão
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2" title="Verbas, custos e referências com que o orçamento novo nasce" onSelect={() => setPadroes(true)}>
              <SlidersHorizontal className="h-4 w-4 text-muted-foreground" /> Padrões do orçamento
            </DropdownMenuItem>
            {/* O perfil do buffet nas propostas para o cliente (16/10/2026). */}
            <DropdownMenuItem className="gap-2" title="Nome, contatos, logo e os textos de sempre das propostas" onSelect={() => setPerfil(true)}>
              <Building2 className="h-4 w-4 text-muted-foreground" /> Perfil nas propostas
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2" title="Os cardápios que o buffet deixa montados, como premium ou pro" onSelect={() => setCardapios(true)}>
              <BookOpen className="h-4 w-4 text-muted-foreground" /> Cardápios prontos
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {podeEditar && pronto && (
        <Button className="shrink-0 px-2.5 sm:px-4" title="Novo orçamento" onClick={() => navigate('/produtos/precificacao/novo')}>
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Novo orçamento</span>
        </Button>
      )}
    </>
  );
  useSetHeaderActions(acoes, [podeEditar, pronto, empresaId]);

  const ordProps = { ordem, dicas: DICAS, onOrdenar: ordenar };

  return (
    <div className="max-w-6xl px-3 pb-6 text-[13px] md:px-6 [&_.glass-input]:!rounded [&_input]:!rounded">
      <BarraFixa className="mb-3">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <CampoBusca value={busca} onChange={setBusca} placeholder="Buscar por nome, cliente ou código" className="min-w-0 flex-1 sm:max-w-sm [&_input]:h-8 [&_input]:text-[13px]" />
          <span className="flex shrink-0 items-center gap-1.5 sm:ml-auto lg:hidden">{acoes}</span>
        </div>
      </BarraFixa>

      <div className="animate-fade-in">
        {error || escopo.erro ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
            Não foi possível abrir os orçamentos: {((error || escopo.erro) as Error).message}
          </p>
        ) : carregando || isLoading ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : lista.length === 0 ? (
          busca.trim() ? (
            <Vazio icone={Calculator} titulo="Nenhum orçamento encontrado" descricao="Nada na lista combina com a busca." />
          ) : (
            <Vazio
              icone={Calculator}
              titulo="Nenhum orçamento ainda"
              descricao="Monte o cardápio com as receitas, a equipe e as verbas, e o sistema calcula o preço do evento."
              acao={podeEditar ? (
                <Button onClick={() => navigate('/produtos/precificacao/novo')}>
                  <Plus className="mr-1.5 h-4 w-4" /> Novo orçamento
                </Button>
              ) : null}
            />
          )
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            {/* Compacta (pedido da dona, 15/10/2026): cabeçalho e linhas baixos,
                letra de 13px. O ThOrd tem o espaço dele; o [&_th] aperta aqui. */}
            <table className="w-full text-[13px] sm:min-w-[720px] [&_th]:px-3 [&_th]:py-1.5">
              <thead className="bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <ThOrd campo="nome" label="Orçamento" {...ordProps} />
                  <ThOrd campo="convidados" label="Convidados" cls="hidden sm:table-cell" {...ordProps} />
                  <ThOrd campo="data" label="Data do evento" cls="hidden sm:table-cell" {...ordProps} />
                  <ThOrd campo="preco" label="Preço" {...ordProps} />
                  <ThOrd campo="porConvidado" label="Por convidado" cls="hidden sm:table-cell" {...ordProps} />
                  <ThOrd campo="atualizado" label="Atualizado" cls="hidden md:table-cell" {...ordProps} />
                  <th className="px-1 sm:px-2">
                    <div className="flex items-center justify-end gap-0.5">
                      <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="-my-1.5" />
                      <div className="-my-1.5 sm:hidden">
                        <OrdenarPorMenu
                          colunas={COLUNAS_DO_MENU}
                          ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                          onOrdenar={(id) => ordenar(id as CampoOrdem)}
                        />
                      </div>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lista.map((o) => (
                  <tr
                    key={o.id}
                    className="cursor-pointer transition-colors hover:bg-muted/30"
                    onClick={() => navigate(`/produtos/precificacao/${o.id}`)}
                  >
                    <td className="px-2 py-1.5 sm:px-3">
                      <span className="flex items-center gap-1.5">
                        <CodigoBadge codigo={o.codigo} title="Código do orçamento" />
                        <span className="block max-w-[150px] truncate font-medium text-foreground sm:max-w-[300px]" title={o.nome}>{o.nome}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                        <span className={o.tipo === 'proposta'
                          ? 'rounded-full bg-primary/10 px-1.5 leading-[18px] text-primary'
                          : 'rounded-full bg-muted px-1.5 leading-[18px]'}>
                          {o.tipo === 'proposta' ? 'Proposta' : 'Simulação'}
                        </span>
                        {o.para_quem && <span className="max-w-[180px] truncate">{o.para_quem}</span>}
                        <span>· versão {o.versao}</span>
                        <span className="sm:hidden">· {o.convidados} convidados</span>
                      </span>
                    </td>
                    <td className="hidden px-3 py-1.5 tabular-nums text-muted-foreground sm:table-cell">{o.convidados}</td>
                    <td className="hidden px-3 py-1.5 tabular-nums text-muted-foreground sm:table-cell">{dataBr(o.data_evento)}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 font-medium tabular-nums text-foreground sm:px-3">
                      {o.preco_total != null ? brl(o.preco_total) : ''}
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-1.5 tabular-nums text-muted-foreground sm:table-cell">
                      {porConvidado(o) != null ? brl(porConvidado(o)!) : ''}
                    </td>
                    <td className="hidden px-3 py-1.5 tabular-nums text-muted-foreground md:table-cell">{dataBr(o.atualizado_em)}</td>
                    <td className="px-1 py-1.5 sm:px-2">
                      {podeEditar && (
                        <div className="flex justify-end">
                          <Button
                            variant="ghost" size="icon" className="h-7 w-7" title="Excluir"
                            aria-label={`Excluir ${o.nome}`}
                            onClick={(e) => { e.stopPropagation(); setExcluir(o); }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {equipePadrao && empresaId && (
        <EquipePadraoDialog aberto onFechar={() => setEquipePadrao(false)} empresaId={empresaId} />
      )}
      {padroes && empresaId && (
        <PadroesDoOrcamentoDialog aberto onFechar={() => setPadroes(false)} empresaId={empresaId} />
      )}
      {perfil && empresaId && (
        <PerfilDoBuffetDialog aberto onFechar={() => setPerfil(false)} empresaId={empresaId} />
      )}
      {cardapios && empresaId && (
        <CardapiosProntosDialog aberto onFechar={() => setCardapios(false)} empresaId={empresaId} />
      )}

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(v) => !v && setExcluir(null)}
        title="Excluir orçamento"
        description={`Excluir "${excluir?.nome}" (versão ${excluir?.versao})? Os pratos e a equipe dele saem junto.`}
        confirmLabel="Excluir"
        destrutiva
        onConfirm={async () => {
          if (!excluir?.id) return;
          try {
            await excluirOrcamento(excluir.id);
            qc.invalidateQueries({ queryKey: ['prec', 'orcamentos'] });
            toast.success('Orçamento excluído.');
          } catch (e) {
            toast.error('Não foi possível excluir', { description: (e as Error).message });
          } finally {
            setExcluir(null);
          }
        }}
      />
    </div>
  );
}
