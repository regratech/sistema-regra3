// Harness de prévia: mostra a lista, o painel, o formulário e o Suprimentos dos
// itens comprados com dados de mentira, sem login e sem rede. Serve para tirar
// as fotos da tela (não entra em rota do app nem na build).
//
//   npx vite --port 5191 --strictPort
//   http://localhost:5191/harness-itens.html?parte=lista|formulario|suprimentos|celular
//   ...parte=fichas|preparos|ficha|ficha-formulario   (fichas técnicas e preparos, passo 2)
//   ...parte=acervo|acervo-formulario|acervo-celular     (acervo de materiais, 27/11)
//
// Nada é chamado no banco: as consultas já nascem preenchidas (staleTime
// infinito) e, sem usuário logado, as que dependem de login ficam desligadas.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderActionsProvider } from '@/contexts/HeaderActionsContext';
import { chavesDosItens } from '@/itens/dados/consultas';
import { chavesDasFichas } from '@/itens/dados/fichas-consultas';
import {
  calcularFicha, type CadastroDasFichas, type ComponenteDaFicha, type FichaTecnica, type TipoDeFicha,
} from '@/itens/dominio/fichas';
import { FichaTecnicaAberta } from '@/itens/telas/ficha-tecnica';
import { FormularioDaFicha } from '@/itens/telas/formulario-da-ficha';
import { ListaDeFichas } from '@/itens/telas/lista-de-fichas';
import type { LigacaoComFornecedor } from '@/itens/dados/store';
import type { ItemComprado, TipoDeItem } from '@/itens/dominio/itens';
import { FormularioDoItem } from '@/itens/telas/formulario-do-item';
import { FornecedoresDoItem } from '@/itens/telas/fornecedores-do-item';
import { ListaDeItens } from '@/itens/telas/lista-de-itens';
import type { ItemDeAcervo } from '@/itens/dominio/acervo';
import { FormularioDoAcervo } from '@/itens/telas/formulario-do-acervo';
import { ListaDoAcervo } from '@/itens/telas/lista-do-acervo';
import { PainelDoAcervo } from '@/itens/telas/painel-do-acervo';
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

// ---- Fichas técnicas e preparos (passo 2): outro cache, com os próprios itens de mentira. ----
// Fichas e itens são todos do MESMO buffet (EMPRESA), como na tela de verdade: o formulário só oferece os itens e
// preparos do dono da ficha. Todo alimento tem FC (sem FC a linha fica sem custo, spec 5.1). As chaves do cache
// ficam em 'regra3' só porque, sem login, o escopo não tem empresa; quem decide o que aparece é o `empresa_id`.

const FI = (
  id: string, nome: string, categoria: string, preco: number | null, qtd = 1, fc: number | null = 1,
  unidade: ItemComprado['unidade'] = 'kg',
) => item(id, 'alimento', { nome, categoria, unidade, fc, preco_embalagem: preco, quantidade_embalagem: qtd });

const ITENS_DAS_FICHAS: ItemComprado[] = [
  FI('i-arroz', 'Arroz arbóreo', 'Secos', 28.9),
  FI('i-creme', 'Creme de leite fresco', 'Laticínios', 32, 1, 1, 'L'),
  FI('i-limao', 'Limão siciliano', 'Hortifrúti', 14.5, 1, 1.35),
  FI('i-cenoura', 'Cenoura', 'Hortifrúti', 4.2),
  FI('i-cebola', 'Cebola', 'Hortifrúti', 10),
  FI('i-farinha', 'Farinha de trigo', 'Secos', 6.8),
  FI('i-ovo', 'Ovo', 'Secos', 0.9, 1, 1, 'und'),
  FI('i-manteiga', 'Manteiga sem sal', 'Laticínios', null),
];

const ficha = (id: string, tipo: TipoDeFicha, parcial: Partial<FichaTecnica> & Pick<FichaTecnica, 'nome' | 'categoria'>): FichaTecnica => ({
  id, tipo, empresa_id: EMPRESA, descricao: null, rendimento_quantidade: 1, rendimento_unidade: 'kg', porcao_quantidade: null,
  fator_correcao: 1, passos: [], observacoes: null, estimada: false, ativo: true, custo_informado: null, versao: 1,
  origem_id: null, origem_versao: null, criado_em: '2026-11-20T12:00:00Z', atualizado_em: '2026-11-20T12:00:00Z',
  ...parcial,
});

const FICHAS: FichaTecnica[] = [
  ficha('f-risoto', 'prato', {
    nome: 'Risoto de limão siciliano', categoria: 'Ilha gastronômica', descricao: 'Arroz arbóreo cremoso, finalizado com raspas de limão.',
    rendimento_quantidade: 5000, rendimento_unidade: 'g', porcao_quantidade: 180,
    passos: [
      'Aqueça o caldo de legumes e mantenha em fogo baixo.',
      'Refogue o arroz, junte o caldo aos poucos, mexendo sempre.',
      'Finalize com o creme de leite, as raspas e o suco do limão.',
    ],
  }),
  ficha('f-bolo', 'prato', {
    nome: 'Bolo de cenoura', categoria: 'Doces', rendimento_quantidade: 2, rendimento_unidade: 'kg', porcao_quantidade: 0.09, estimada: true, // 90 g
  }),
  ficha('f-caldo', 'preparo', {
    nome: 'Caldo de legumes', categoria: 'Caldos e fundos', rendimento_quantidade: 4, rendimento_unidade: 'L',
    passos: ['Cozinhe os legumes em 5 L de água por 1 hora e coe.'],
  }),
  ficha('f-massa', 'preparo', {
    nome: 'Massa base de bolo', categoria: 'Massas e bases', rendimento_quantidade: 2, rendimento_unidade: 'kg', estimada: true,
  }),
];

const cmp = (
  id: string, ficha_id: string, ordem: number, quantidade: number, unidade: ComponenteDaFicha['unidade'],
  de: { item?: string; preparo?: string },
): ComponenteDaFicha => ({ id, ficha_id, ordem, quantidade, unidade, item_id: de.item ?? null, preparo_id: de.preparo ?? null });

const COMPONENTES: ComponenteDaFicha[] = [
  cmp('c1', 'f-risoto', 1, 1.2, 'kg', { item: 'i-arroz' }),
  cmp('c2', 'f-risoto', 2, 0.4, 'L', { item: 'i-creme' }),
  cmp('c3', 'f-risoto', 3, 0.3, 'kg', { item: 'i-limao' }),
  cmp('c4', 'f-risoto', 4, 2, 'L', { preparo: 'f-caldo' }),
  // Caldo: 2 kg de cenoura (8,40) + 1 kg de cebola (10,00) = R$ 18,40 para 4 L.
  cmp('c5', 'f-caldo', 1, 2, 'kg', { item: 'i-cenoura' }),
  cmp('c6', 'f-caldo', 2, 1, 'kg', { item: 'i-cebola' }),
  // Bolo estimado, com a manteiga sem preço.
  cmp('c7', 'f-bolo', 1, 1, 'kg', { item: 'i-farinha' }),
  cmp('c8', 'f-bolo', 2, 0.2, 'kg', { item: 'i-manteiga' }),
  cmp('c9', 'f-bolo', 3, 6, 'und', { item: 'i-ovo' }),
  cmp('c10', 'f-massa', 1, 1, 'kg', { item: 'i-farinha' }),
  cmp('c11', 'f-massa', 2, 0.2, 'kg', { item: 'i-manteiga' }),
];

const qcFichas = (() => {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  q.setQueryData(chavesDasFichas.fichas('regra3'), FICHAS);
  q.setQueryData(chavesDasFichas.componentes('regra3'), COMPONENTES);
  q.setQueryData(chavesDosItens.itens('alimento', 'regra3'), ITENS_DAS_FICHAS);
  q.setQueryData(chavesDosItens.itens('bebida', 'regra3'), []);
  q.setQueryData(chavesDosItens.itens('suprimento', 'regra3'), []);
  return q;
})();

const CADASTRO: CadastroDasFichas = {
  itens: new Map(ITENS_DAS_FICHAS.map((i) => [i.id, i])),
  fichas: new Map(FICHAS.map((f) => [f.id, f])),
  componentes: COMPONENTES.reduce((m, c) => m.set(c.ficha_id, [...(m.get(c.ficha_id) ?? []), c]), new Map<string, ComponenteDaFicha[]>()),
};

const doRisoto = FICHAS[0];
const componentesDoRisoto = COMPONENTES.filter((c) => c.ficha_id === doRisoto.id);

function Fichas({ tipo }: { tipo: TipoDeFicha }) {
  const lista = FICHAS.filter((f) => f.tipo === tipo);
  return (
    <div className="max-w-7xl px-4 py-6 md:px-8">
      <ListaDeFichas fichas={lista} calculo={(id) => calcularFicha(id, CADASTRO)} daRegra3={() => false} onAbrir={() => {}} />
    </div>
  );
}

function FichaAberta() {
  return (
    <div className="max-w-7xl px-4 py-6 md:px-8">
      <FichaTecnicaAberta ficha={doRisoto} calculo={calcularFicha(doRisoto.id, CADASTRO)} podeEditar onEditar={() => {}} onDuplicar={() => {}} />
    </div>
  );
}

// ---- Acervo de materiais (27/11): 6 materiais de mentira, 2 com foto (SVG pequeno em data: URL), 1 sem preço. ----

const material = (id: string, parcial: Partial<ItemDeAcervo> & Pick<ItemDeAcervo, 'nome' | 'subcategoria'>): ItemDeAcervo => ({
  id, empresa_id: EMPRESA, preco_compra: null, fator_locacao_pct: 12, cor: null, material: null, medidas: null,
  diametro_cm: null, volume_l: null, quantidade: null, foto_caminho: null, preco_base_fonte: null, preco_base_data: null,
  observacoes: null, ativo: true, versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-20T12:00:00Z', atualizado_em: '2026-11-20T12:00:00Z',
  ...parcial,
});

/** Foto de exemplo: um quadro de cor com um prato desenhado (não é foto de verdade). */
const fotoDeExemplo = (fundo: string, prato: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="${fundo}"/>` +
    `<ellipse cx="200" cy="160" rx="120" ry="80" fill="${prato}"/><ellipse cx="200" cy="160" rx="80" ry="52" fill="#ffffff" opacity=".55"/></svg>`,
  )}`;

const ACERVO: ItemDeAcervo[] = [
  material('m1', {
    nome: 'Fogão industrial 4 bocas', subcategoria: 'Equipamentos', preco_compra: 659.9, medidas: '80 x 60 x 85 cm',
    quantidade: 2, cor: 'Inox', material: 'Aço inox', foto_caminho: `${EMPRESA}/fogao.webp`,
  }),
  material('m2', {
    nome: 'Prato raso porcelana 27 cm', subcategoria: 'Pratos e xícaras', preco_compra: 31.25, diametro_cm: 27, quantidade: 240,
    cor: 'Branco', material: 'Porcelana', foto_caminho: `${EMPRESA}/prato.webp`,
  }),
  material('m3', { nome: 'Taça de vinho cristal', subcategoria: 'Copos e Taças', preco_compra: 18.9, volume_l: 0.45, quantidade: 180 }),
  material('m4', { nome: 'Taça martini', subcategoria: 'Copos e Taças', quantidade: 60 }),
  material('m5', {
    nome: 'Bandeja redonda de inox', subcategoria: 'Bandejas e Salvinhas', preco_compra: 89, diametro_cm: 40, fator_locacao_pct: 15,
  }),
  material('m6', { nome: 'Toalha de mesa redonda', subcategoria: 'Tecidos e Sousplat', preco_compra: 120, medidas: '2,40 m', cor: 'Off-white', quantidade: 35 }),
];

const FOTOS_DO_ACERVO = new Map<string, string>([
  [`${EMPRESA}/fogao.webp`, fotoDeExemplo('#e7e2d8', '#9aa3ad')],
  [`${EMPRESA}/prato.webp`, fotoDeExemplo('#efe9df', '#fbfaf7')],
]);

function Acervo({ formularioAberto = false }: { formularioAberto?: boolean }) {
  const [selecionado, setSelecionado] = useState<string | null>('m1');
  const [aberto, setAberto] = useState(formularioAberto);
  const marcado = ACERVO.find((i) => i.id === selecionado) ?? null;
  const fotoDe = (i: ItemDeAcervo | null) => (i?.foto_caminho ? FOTOS_DO_ACERVO.get(i.foto_caminho) : undefined);
  return (
    <div className="max-w-7xl px-4 py-6 md:px-8">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <ListaDoAcervo itens={ACERVO} fotos={FOTOS_DO_ACERVO} selecionado={selecionado} onSelecionar={setSelecionado} />
        {marcado && (
          <PainelDoAcervo
            item={marcado} fotoUrl={fotoDe(marcado)} podeEditar onEditar={() => setAberto(true)} onFechar={() => setSelecionado(null)}
          />
        )}
      </div>
      <FormularioDoAcervo item={marcado} fotoUrl={fotoDe(marcado)} aberto={aberto} onFechar={() => setAberto(false)} />
    </div>
  );
}

const PARTE = new URLSearchParams(window.location.search).get('parte') ?? 'lista';
const DAS_FICHAS = ['fichas', 'preparos', 'ficha', 'ficha-formulario'].includes(PARTE);

function Parte() {
  const parte = PARTE;
  if (parte === 'acervo' || parte === 'acervo-celular') return <Acervo />;
  if (parte === 'acervo-formulario') return <Acervo formularioAberto />;
  if (parte === 'fichas') return <Fichas tipo="prato" />;
  if (parte === 'preparos') return <Fichas tipo="preparo" />;
  if (parte === 'ficha') return <FichaAberta />;
  if (parte === 'ficha-formulario') {
    return <FormularioDaFicha tipo="prato" ficha={doRisoto} componentes={componentesDoRisoto} aberto onFechar={() => {}} />;
  }
  if (parte === 'formulario') return <Lista tipo="alimento" itens={ALIMENTOS} inicial="a1" formularioAberto />;
  if (parte === 'suprimentos') return <Lista tipo="suprimento" itens={SUPRIMENTOS} inicial="s1" />;
  // 'lista' e 'celular' são a mesma tela: no celular (janela de 375 px) o painel
  // sobe de baixo, num Sheet, em vez de ficar ao lado da lista.
  return <Lista tipo="alimento" itens={ALIMENTOS} inicial="a1" />;
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={DAS_FICHAS ? qcFichas : qc}>
    <MemoryRouter>
      <HeaderActionsProvider>
        <div className="min-h-screen bg-background text-foreground">
          <Parte />
        </div>
      </HeaderActionsProvider>
    </MemoryRouter>
  </QueryClientProvider>,
);
