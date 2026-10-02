// O antigo menu "CRM" virou Comercial e Cadastros (27/09/2026).
//
// Comercial é o processo de venda (Funil, Agenda e Conversas; depois
// Cardápios e orçamentos e Números). Cadastros é quem aparece no sistema
// inteiro. As telas, a casca com o seletor de buffet e a funcionalidade `crm`
// dos grupos de acesso continuam as mesmas; muda o endereço, e o endereço
// antigo segue para o novo. "Ações de vendas" e "Gerenciar eventos" não mudam
// (escolha do gestor). Conversas (30/09/2026) é a exceção: funcionalidade
// própria e fora da casca do CRM.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { enderecoNovoDoCrm } from '@/lib/rotas-comercial';
import { getPageTitle } from '@/lib/page-title';
import { FUNCIONALIDADES, rotaInicial } from '@/lib/permissoes';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sidebar = ler('src/components/Sidebar.tsx');
const app = ler('src/App.tsx');

describe('endereço antigo do CRM segue para o novo', () => {
  it.each([
    ['/crm', '/comercial/funil'],
    ['/crm/', '/comercial/funil'],
    ['/crm/funil', '/comercial/funil'],
    ['/crm/clientes', '/cadastros/clientes'],
    ['/crm/clientes/3f2a', '/cadastros/clientes/3f2a'],
    ['/crm/fornecedores', '/cadastros/fornecedores'],
    ['/crm/parceiros/', '/cadastros/parceiros'],
    ['/crm/equipe', '/cadastros/equipe'],
  ])('%s vai para %s', (antigo, novo) => {
    expect(enderecoNovoDoCrm(antigo)).toBe(novo);
  });

  it('a rota antiga está ligada ao redirecionamento', () => {
    expect(app).toContain('<Route path="/crm/*" element={<EnderecoAntigoDoCrm />} />');
  });
});

describe('o menu', () => {
  it('Comercial vem antes de Cadastros e leva o Funil', () => {
    const comercial = sidebar.indexOf("label: 'Comercial'");
    const cadastros = sidebar.indexOf("label: 'Cadastros'");
    expect(comercial).toBeGreaterThan(-1);
    expect(cadastros).toBeGreaterThan(comercial);
    const blocoComercial = sidebar.slice(comercial, cadastros);
    const hrefs = [...blocoComercial.matchAll(/href: '([^']+)'/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['/comercial/funil', '/comercial/agenda', '/comercial/conversas']);
  });

  it('Cadastros leva Clientes, Fornecedores, Parceiros e Equipe, nessa ordem', () => {
    const bloco = sidebar.slice(sidebar.indexOf("label: 'Cadastros'"), sidebar.indexOf("label: 'Financeiro'"));
    const hrefs = [...bloco.matchAll(/href: '([^']+)'/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['/cadastros/clientes', '/cadastros/fornecedores', '/cadastros/parceiros', '/cadastros/equipe']);
  });

  it('nenhum item do menu aponta mais para /crm', () => {
    expect(sidebar).not.toMatch(/href: '\/crm/);
    expect(sidebar).not.toContain("label: 'CRM'");
  });

  it('Ações de vendas e Gerenciar eventos continuam com o mesmo nome', () => {
    expect(sidebar).toContain("label: 'Ações de vendas'");
    expect(sidebar).toContain("label: 'Gerenciar eventos'");
  });

  it('as telas novas continuam atrás da funcionalidade crm, menos Conversas', () => {
    const bloco = sidebar.slice(sidebar.indexOf("label: 'Comercial'"), sidebar.indexOf("label: 'Financeiro'"));
    const itens = [...bloco.matchAll(/\{ label: '([^']+)',\s+href: '[^']+',\s+icon: \w+,\s+feature: '(\w+)' \}/g)];
    expect(itens).toHaveLength(7);
    const porTela = Object.fromEntries(itens.map((m) => [m[1], m[2]]));
    expect(porTela.Conversas).toBe('conversas');
    expect(new Set(itens.filter((m) => m[1] !== 'Conversas').map((m) => m[2]))).toEqual(new Set(['crm']));
    expect(app).toContain('<Route element={<ProtectedRoute feature="crm"><CrmLayout /></ProtectedRoute>}>');
  });
});

describe('Conversas (o WhatsApp do buffet)', () => {
  // Fora da casca do CRM: lá o admin vê "Todos os buffets", e conversa de
  // cliente não tem esse caminho. A conversa abre direto pelo id na rota.
  const casca = app.indexOf('<Route element={<ProtectedRoute feature="crm"><CrmLayout /></ProtectedRoute>}>');
  const fimDaCasca = app.indexOf('</Route>', casca);

  it.each([
    '<Route path="/comercial/conversas" element={<ProtectedRoute feature="conversas"><ConversasPage /></ProtectedRoute>} />',
    '<Route path="/comercial/conversas/:conversaId" element={<ProtectedRoute feature="conversas"><ConversasPage /></ProtectedRoute>} />',
  ])('a rota existe, protegida pela funcionalidade conversas e fora da casca do CRM: %s', (rota) => {
    const onde = app.indexOf(rota);
    expect(onde).toBeGreaterThan(-1);
    expect(onde).toBeLessThan(casca);
    expect(app.slice(casca, fimDaCasca)).not.toContain('conversas');
  });

  it('a página é carregada sob demanda, como as outras', () => {
    expect(app).toContain('const ConversasPage = lazy(() => import("./pages/comercial/ConversasPage"));');
  });

  it('a funcionalidade tem nome, descrição e abre a tela', () => {
    const conversas = FUNCIONALIDADES.find((f) => f.key === 'conversas');
    expect(conversas).toMatchObject({
      label: 'Conversas',
      descricao: 'WhatsApp do buffet: conectar o número e acompanhar as conversas ao vivo.',
      rota: '/comercial/conversas',
    });
    expect(conversas?.oculta).toBeFalsy();
  });

  it('quem tem só Conversas cai nela ao entrar', () => {
    expect(rotaInicial(new Set(['conversas']))).toBe('/comercial/conversas');
    // Com o funil também, o funil continua sendo a primeira tela.
    expect(rotaInicial(new Set(['crm', 'conversas']))).toBe('/comercial/funil');
  });
});

describe('títulos e grupo de acesso', () => {
  it.each([
    ['/comercial/funil', 'Funil'],
    ['/comercial/agenda', 'Agenda'],
    ['/comercial/conversas', 'Conversas'],
    ['/comercial/conversas/3f2a', 'Conversas'],
    ['/cadastros/clientes', 'Clientes'],
    ['/cadastros/clientes/3f2a', 'Cliente'],
    ['/cadastros/fornecedores', 'Fornecedores'],
    ['/cadastros/parceiros', 'Parceiros'],
    ['/cadastros/equipe', 'Equipe'],
  ])('%s tem o título %s', (rota, titulo) => {
    expect(getPageTitle(rota)).toBe(titulo);
  });

  it('a funcionalidade crm abre no Funil e tem o nome novo', () => {
    const crm = FUNCIONALIDADES.find((f) => f.key === 'crm');
    expect(crm?.rota).toBe('/comercial/funil');
    expect(crm?.label).toBe('Comercial e cadastros');
  });
});
