// Harness de prévia: mostra a lista, o painel, o formulário e o Suprimentos dos
// itens comprados com dados de mentira, sem login e sem rede. Serve para tirar
// as fotos da tela (não entra em rota do app nem na build).
//
//   npx vite --port 5191 --strictPort
//   http://localhost:5191/harness-itens.html?parte=lista|formulario|suprimentos|celular
//
// Nada é chamado no banco: as consultas já nascem preenchidas (staleTime
// infinito) e, sem usuário logado, as que dependem de login ficam desligadas.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import { chavesDosItens } from '@/itens/dados/consultas';
import type { LigacaoComFornecedor } from '@/itens/dados/store';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';
import { FormularioDoItem } from '@/itens/telas/formulario-do-item';
import { FornecedoresDoItem } from '@/itens/telas/fornecedores-do-item';
import { ListaDeItens } from '@/itens/telas/lista-de-itens';
import { PainelDoItem } from '@/itens/telas/painel-do-item';
import './index.css';

const EMPRESA = 'emp-1';

const item = (id: string, tipo: TipoDeItem, parcial: Partial<ItemComprado> & Pick<ItemComprado, 'nome' | 'categoria'>): ItemComprado => ({
  id, tipo, empresa_id: EMPRESA, codigo: null, subcategoria: null, unidade: 'kg', fc: null, tipo_embalagem: null,
  preco_embalagem: null, quantidade_embalagem: 1, preco_base_fonte: null, preco_base_data: null, marca: null,
  codigo_barras: null, observacoes: null, ativo: true, versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-20T12:00:00Z', atualizado_em: '2026-11-20T12:00:00Z',
  ...parcial,
});

const ALIMENTOS: ItemComprado[] = [
  item('a1', 'alimento', {
    nome: 'Cebola', categoria: 'Hortifrúti', codigo: 'HF001', fc: 1.1, tipo_embalagem: 'saco',
    preco_embalagem: 138, quantidade_embalagem: 20,
  }),
  item('a2', 'alimento', {
    nome: 'Limão siciliano', categoria: 'Hortifrúti', codigo: 'HF002', fc: 1.35,
    preco_embalagem: 14.5, quantidade_embalagem: 1, preco_base_fonte: 'Regra 3', preco_base_data: '2026-11-10',
  }),
  item('a3', 'alimento', {
    nome: 'Salsinha', categoria: 'Hortifrúti', codigo: 'HF003', fc: 1.6, tipo_embalagem: 'maço',
    preco_embalagem: 3.2, quantidade_embalagem: 0.2,
  }),
  item('a4', 'alimento', { nome: 'Creme de leite fresco', categoria: 'Laticínios', codigo: 'LT001', unidade: 'L', fc: 1, preco_embalagem: 32, quantidade_embalagem: 1 }),
  item('a5', 'alimento', { nome: 'Manteiga sem sal', categoria: 'Laticínios', codigo: 'LT002', fc: 1 }),
  item('a6', 'alimento', {
    nome: 'Arroz arbóreo', categoria: 'Secos', codigo: 'SC001', fc: 1, tipo_embalagem: 'pacote',
    preco_embalagem: 18.9, quantidade_embalagem: 1,
  }),
  item('a7', 'alimento', {
    nome: 'Cogumelo paris', categoria: 'Hortifrúti', codigo: 'HF004', fc: 1.2, ativo: false,
    preco_embalagem: 44, quantidade_embalagem: 1,
  }),
];

const SUPRIMENTOS: ItemComprado[] = [
  item('s1', 'suprimento', {
    nome: 'Guardanapo de papel', categoria: 'Descartáveis', subcategoria: 'Descartáveis', codigo: 'SP001', unidade: 'und',
    tipo_embalagem: 'fardo', preco_embalagem: 62, quantidade_embalagem: 2000,
  }),
  item('s2', 'suprimento', {
    nome: 'Copo descartável 200 ml', categoria: 'Descartáveis', subcategoria: 'Descartáveis', codigo: 'SP002', unidade: 'und',
    tipo_embalagem: 'caixa', preco_embalagem: 48, quantidade_embalagem: 1000,
  }),
  item('s3', 'suprimento', {
    nome: 'Detergente neutro', categoria: 'Limpeza', subcategoria: 'Limpeza', codigo: 'SP003', unidade: 'L',
    tipo_embalagem: 'galão', preco_embalagem: 36, quantidade_embalagem: 5,
  }),
  item('s4', 'suprimento', { nome: 'Papel toalha', categoria: 'Higiene', subcategoria: 'Higiene', codigo: 'SP004', unidade: 'und' }),
];

const FORNECEDORES = [
  { id: 'f1', nome: 'Ceasa — Box 12' },
  { id: 'f2', nome: 'Hortifruti Boa Safra' },
  { id: 'f3', nome: 'Laticínios Serra Azul' },
];

const ligacao = (id: string, item_id: string, fornecedor_id: string, preco: number | null, preferencial: boolean): LigacaoComFornecedor => ({
  id, item_id, fornecedor_id, preco, unidade: preco == null ? null : 'kg', preferencial, atualizado_em: '2026-11-20T12:00:00Z',
});

const LIGACOES: LigacaoComFornecedor[] = [
  ligacao('l1', 'a1', 'f1', 6.9, true),
  ligacao('l2', 'a1', 'f2', 7.4, false),
  ligacao('l3', 'a4', 'f3', 31, true),
];

/** As mesmas chaves das consultas reais, já preenchidas: a tela não pede nada à rede. */
function montarCache(): QueryClient {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(chavesDosItens.itens('alimento', 'regra3'), ALIMENTOS);
  qc.setQueryData(chavesDosItens.itens('suprimento', 'regra3'), SUPRIMENTOS);
  qc.setQueryData(chavesDosItens.ligacoes('regra3'), LIGACOES);
  qc.setQueryData(['crm', 'fornecedores', 'todos', 'todos'], FORNECEDORES);
  return qc;
}

const qc = montarCache();

const nomeDoPreferido = (id: string) => {
  const l = LIGACOES.find((x) => x.item_id === id && x.preferencial);
  return FORNECEDORES.find((f) => f.id === l?.fornecedor_id)?.nome ?? null;
};

function Lista({ tipo, itens, inicial, formularioAberto = false }: {
  tipo: TipoDeItem; itens: ItemComprado[]; inicial: string; formularioAberto?: boolean;
}) {
  const [selecionado, setSelecionado] = useState<string | null>(inicial);
  const [aberto, setAberto] = useState(formularioAberto);
  const marcado = itens.find((i) => i.id === selecionado) ?? null;
  return (
    <div className="max-w-7xl px-4 py-6 md:px-8">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <ListaDeItens
          tipo={tipo}
          itens={itens}
          nomeDoPreferido={nomeDoPreferido}
          selecionado={selecionado}
          onSelecionar={setSelecionado}
        />
        {marcado && (
          <PainelDoItem item={marcado} podeEditar onEditar={() => setAberto(true)} onFechar={() => setSelecionado(null)}>
            {tipo !== 'suprimento' && <FornecedoresDoItem item={marcado} podeEditar />}
          </PainelDoItem>
        )}
      </div>
      <FormularioDoItem tipo={tipo} item={null} aberto={aberto} onFechar={() => setAberto(false)} />
    </div>
  );
}

function Parte() {
  const parte = new URLSearchParams(window.location.search).get('parte') ?? 'lista';
  if (parte === 'formulario') return <Lista tipo="alimento" itens={ALIMENTOS} inicial="a1" formularioAberto />;
  if (parte === 'suprimentos') return <Lista tipo="suprimento" itens={SUPRIMENTOS} inicial="s1" />;
  // 'lista' e 'celular' são a mesma tela: no celular (janela de 375 px) o painel
  // sobe de baixo, num Sheet, em vez de ficar ao lado da lista.
  return <Lista tipo="alimento" itens={ALIMENTOS} inicial="a1" />;
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={qc}>
    <MemoryRouter>
      <HeaderActionsProvider>
        <div className="min-h-screen bg-background text-foreground">
          <Parte />
        </div>
      </HeaderActionsProvider>
    </MemoryRouter>
  </QueryClientProvider>,
);
