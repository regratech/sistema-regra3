import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ADICIONAIS_DAS_PLANILHAS, valorPorConvidado } from '@/cardapios/nucleo/adicionais';
import { BUFFET_PADRAO, CONDICOES_PADRAO } from '@/cardapios/nucleo/buffet';
import { produtosDasFontes } from '@/cardapios/nucleo/catalogo';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { EXEMPLO_02 } from '@/cardapios/testes/exemplos/exemplo-02';
import { FOTOS_DO_MODELO_01 } from '@/cardapios/modelos/modelo-01/fotos';
import { modeloPorId } from '@/cardapios/modelos/registro';
import { ALMOCO_TIPO_2, cardapioDeTeste, indiceGravado } from '@/cardapios/testes/catalogo-gravado';
import { abrirEditor } from '../testes-apoio/editor-apoio';
import { prepararApi, ProvedorDeAcoesDeTeste } from '../testes-apoio/telas-apoio'; // MUDANÇA NO REGRA+: o provedor mostra os botões do topo (vão para o cabeçalho do app)
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { EtapaFinalizar } from './etapa-finalizar';
import { EtapaLayout } from './etapa-layout';
import { avisosDaProposta, concluirPeloRodape, FALTA_O_NOME_DO_CLIENTE, hojeNoComputador } from './proposta';

const primeiraSobremesa = () => produtosDasFontes(indiceGravado(), [{ tipo: 'bloco', blocoId: 'aj-sobremesas-volante' }])[0].id;

/** Almoço Tipo 2 com uma salada nas Entradas ("id-1") e, pedido, o Modelo 01 escolhido. */
function almoco(mais: readonly Comando[] = [], comModelo = true) {
  return cardapioDeTeste([
    ...ALMOCO_TIPO_2,
    { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
    ...(comModelo ? [{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO } as const] : []),
    ...mais,
  ]);
}

/** Um adicional do banco escolhido na proposta: só com algum adicional a página Adicionais entra (decisão da dona de 06/10/2026). */
const COM_PAELLA: Comando = {
  tipo: 'escolherAdicional',
  adicional: ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === 'estacao-paella') as (typeof ADICIONAIS_DAS_PLANILHAS)[number],
  usar: true,
};

function comApp(telas: ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <MemoryRouter>
        <ProvedorDeAcoesDeTeste>{telas}</ProvedorDeAcoesDeTeste>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

/** Mostra o endereço em que o app está (caminho e parâmetros), para conferir para onde a tela foi. */
function Endereco() {
  const { pathname, search } = useLocation();
  return <output data-testid="endereco">{pathname + search}</output>;
}
/** O passo 6 aberto em "/cardapios/c1", com o endereço à vista. */
const finalizarComEndereco = () => {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={['/cardapios/c1']}>
        <ProvedorDeAcoesDeTeste>
          <EtapaFinalizar abaInicial="textos" />
        </ProvedorDeAcoesDeTeste>
        <Endereco />
      </MemoryRouter>
    </QueryClientProvider>
  );
};
const endereco = () => screen.getByTestId('endereco').textContent;
const MOTIVO_DO_EMAIL = 'Digite um e-mail válido, como nome@email.com';

const abasDaProposta = () => screen.getByRole('tablist', { name: 'Partes da proposta' });
const painel = (nome: string) => screen.getByRole('tabpanel', { name: nome });
const previa = () => screen.getByLabelText('Prévia da proposta');
const paginasDaPrevia = () => screen.getByRole('navigation', { name: 'Páginas da proposta' });
const titulosDasPaginas = () =>
  within(paginasDaPrevia())
    .getAllByRole('button', { name: /^Página \d+: / })
    .map((botao) => botao.getAttribute('aria-label')?.replace(/^Página \d+: /, ''));

const paginasDosTextos = () => screen.getByRole('navigation', { name: 'Páginas dos textos' });
/** A página escolhida na aba Textos (a única com os campos à vista). */
const secaoAberta = () => within(paginasDosTextos()).getByRole('button', { current: true }).textContent;

/** O botão de uma página na lista das páginas da aba Textos. */
const chipDaPagina = (nome: string) => within(paginasDosTextos()).getByRole('button', { name: nome });
/** A caixinha "Página ativa" da seção à vista na aba Textos. */
const paginaAtiva = () => screen.getByRole('checkbox', { name: 'Página ativa' });

/** Escolhe, na aba Textos, a página pedida (a aba mostra os campos de uma página por vez). */
async function verSecao(usuario: { click: (elemento: Element) => Promise<void> }, nome: string) {
  await usuario.click(within(paginasDosTextos()).getByRole('button', { name: nome }));
}

/** Mostra na prévia a página pedida (a prévia mostra uma página por vez). */
async function verPagina(usuario: { click: (elemento: Element) => Promise<void> }, titulo: string) {
  await usuario.click(within(paginasDaPrevia()).getByRole('button', { name: new RegExp(`^Página \\d+: ${titulo}$`) }));
}

describe('passo 5 — galeria dos modelos', () => {
  it('mostra os três modelos com o formato; escolher um marca o cartão', async () => {
    prepararApi();
    const { usuario, cardapioAtual } = abrirEditor(almoco([], false), comApp(<EtapaLayout />));

    // Quatro modelos: o 01 é a carta (do Word); os de antes passaram a 02, 03 e 04. A carta mostra a capa e a página 2.
    expect(screen.getByRole('button', { name: 'Modelo 01' }).parentElement?.querySelectorAll('.folha')).toHaveLength(2);
    const modelo01 = await screen.findByRole('button', { name: 'Modelo 01' });
    expect(modelo01.parentElement).toHaveTextContent('A4 vertical, carta com fotos');
    const modelo02 = screen.getByRole('button', { name: 'Modelo 02' });
    expect(modelo02.parentElement).toHaveTextContent('A4 vertical, branco e verde');
    expect(screen.getByRole('button', { name: 'Modelo 03' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modelo 04' }).parentElement).toHaveTextContent('Horizontal 16:9');
    await usuario.click(modelo02);
    expect(modelo02).toHaveAttribute('aria-pressed', 'true');
    expect(cardapioAtual()?.proposta.templateId).toBe('modelo-01');
    await usuario.click(modelo01);
    expect(cardapioAtual()?.proposta.templateId).toBe('modelo-carta');
    expect(cardapioAtual()?.proposta.textos['rodape.frase']).toBe('O nosso objetivo é tornar o que já é bom ainda melhor!');
    expect(cardapioAtual()?.proposta.textos['capa.frase']).toBe(BUFFET_PADRAO.frase);
  });

  it('avisa no cartão quando o modelo deixa adicionais de fora', async () => {
    prepararApi();
    const cardapio = almoco(
      [
        { tipo: 'adicionarSecao', blocoId: 'aj-ilha-gastronomica' },
        { tipo: 'marcarAdicional', secaoId: 'id-8', adicional: true },
      ],
      false,
    );
    abrirEditor(cardapio, comApp(<EtapaLayout />));
    const modelo04 = await screen.findByRole('button', { name: 'Modelo 04' });
    expect(modelo04.parentElement).toHaveTextContent('O Modelo 04 não tem página de adicionais: Ilha gastronômica não aparece na proposta.');
    expect(screen.getByRole('button', { name: 'Modelo 02' }).parentElement).not.toHaveTextContent('adicionais');
  });
});

describe('passo 6 — editor da proposta', () => {
  it('sem modelo escolhido, manda escolher no passo 1', async () => {
    const { usuario, cardapioAtual } = abrirEditor({ ...almoco([], false), etapa: 7 }, comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(screen.getByText('Escolha um modelo no passo 1 para montar as páginas.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Escolher o modelo' }));
    expect(cardapioAtual()?.etapa).toBe(1);
  });

  it('o que se digita aparece na prévia; ao entrar, sem o nome do cliente, não aparece aviso do nome', async () => {
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(screen.queryByText(/^(Falta|Preencha) o nome do cliente/)).not.toBeInTheDocument();

    await verSecao(usuario, 'O evento');
    await usuario.type(screen.getByRole('textbox', { name: 'Cliente' }), 'Ana');
    await usuario.tab();
    expect(cardapioAtual()?.evento.cliente).toBe('Ana');
    await verPagina(usuario, 'Saudação');
    expect(within(previa()).getByText('Olá, Ana!', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(/^(Falta|Preencha) o nome do cliente/)).not.toBeInTheDocument();

    await verSecao(usuario, 'Capa');
    const frase = screen.getByRole('textbox', { name: 'Frase' });
    await usuario.clear(frase);
    await usuario.type(frase, 'Sabores que ficam');
    expect(within(previa()).getByText('“Sabores que ficam”')).toBeInTheDocument();
  });

  it('um valor calculado digitado fica destacado e volta ao cálculo pelo botão ou apagando o texto', async () => {
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    await verSecao(usuario, 'Investimento');
    const porPessoa = screen.getByRole('textbox', { name: 'Preço por pessoa' });
    const calculado = (porPessoa as HTMLInputElement).value;
    expect(porPessoa).not.toHaveClass('text-primary-forte');
    await usuario.clear(porPessoa);
    await usuario.type(porPessoa, 'R$ 99,00');
    await usuario.tab();
    expect(cardapioAtual()?.proposta.textos['investimento.porPessoa']).toBe('R$ 99,00');
    expect(porPessoa).toHaveClass('text-primary-forte');
    await usuario.click(screen.getByRole('button', { name: 'Preço por pessoa: voltar ao automático' }));
    expect(cardapioAtual()?.proposta.textos).not.toHaveProperty('investimento.porPessoa');
    expect(porPessoa).toHaveValue(calculado);

    await usuario.clear(porPessoa);
    await usuario.type(porPessoa, 'R$ 99,00');
    await usuario.clear(porPessoa);
    await usuario.tab();
    expect(cardapioAtual()?.proposta.textos).not.toHaveProperty('investimento.porPessoa');
    expect(porPessoa).toHaveValue(calculado);
  });

  it('os avisos do passo 6 não cobram o nome do cliente, com ou sem saudação no modelo', () => {
    const semCliente = { ...EXEMPLO_02, evento: { ...EXEMPLO_02.evento, cliente: '' }, saudacao: 'Olá, {cliente}!' };
    expect(avisosDaProposta(modeloPorId('modelo-02')!, semCliente).join(' ')).not.toMatch(/cliente/);
    expect(avisosDaProposta(modeloPorId('modelo-01')!, semCliente).join(' ')).not.toMatch(/cliente/);
  });

  it('"Salvar e concluir" na proposta de um cliente pede o nome dele: sem o nome, avisa, não conclui e não sai da tela; com o nome, conclui e vai para a lista das propostas', async () => {
    const doCliente = { ...almoco(), uso: 'cliente' as const, baseId: 'festa', baseNome: 'Festa de 15 anos' };
    const semNome = abrirEditor(doCliente, finalizarComEndereco());
    // Ao entrar, nada é cobrado
    expect(screen.queryByText(FALTA_O_NOME_DO_CLIENTE)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Concluir' })).not.toBeInTheDocument();

    await semNome.usuario.click(screen.getByRole('button', { name: 'Salvar e concluir' }));
    expect(FALTA_O_NOME_DO_CLIENTE).toBe(
      'Preencha o nome do cliente para concluir a proposta (em "Alterar dados do cliente", na lista das propostas).',
    );
    expect(screen.getByText(FALTA_O_NOME_DO_CLIENTE)).toBeInTheDocument();
    expect(screen.queryByText(/Proposta concluída/)).not.toBeInTheDocument();
    // Nada mudou no cardápio: a proposta continua em rascunho, e a tela não saiu do lugar
    expect(semNome.cardapioAtual()?.status ?? doCliente.status).toBe('rascunho');
    expect(endereco()).toBe('/cardapios/c1');
    semNome.unmount();

    // O nome do cliente não se preenche mais no passo 6: vem do passo Cliente (ou de "Alterar dados do cliente")
    const comNome = abrirEditor({ ...doCliente, evento: { ...doCliente.evento, cliente: 'Ana' } }, finalizarComEndereco());
    expect(endereco()).toBe('/cardapios/c1');
    await comNome.usuario.click(screen.getByRole('button', { name: 'Salvar e concluir' }));
    expect(comNome.cardapioAtual()?.status).toBe('pronto');
    // Salvo, a tela vai para a lista das propostas; não existe mais o aviso "Proposta concluída." com o link de volta
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio + '?aba=propostas')); // MUDANÇA NO REGRA+: o caminho da lista no Regra+
    expect(screen.queryByText(/Proposta concluída/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Voltar para / })).not.toBeInTheDocument();
    expect(screen.queryByText(FALTA_O_NOME_DO_CLIENTE)).not.toBeInTheDocument();
  }, 60_000); // MUDANÇA NO REGRA+: a prévia da proposta passa de 30 s sob carga (no gerador, até 27 s)

  it('"Salvar e concluir" no cardápio pronto conclui sem pedir o nome do cliente e vai para a lista dos cardápios', async () => {
    const pronto = almoco();
    expect(pronto.uso).toBe('base');
    expect(pronto.status).toBe('rascunho');
    const { usuario, cardapioAtual } = abrirEditor(pronto, finalizarComEndereco());
    expect(endereco()).toBe('/cardapios/c1');
    await usuario.click(screen.getByRole('button', { name: 'Salvar e concluir' }));
    expect(screen.queryByText(FALTA_O_NOME_DO_CLIENTE)).not.toBeInTheDocument();
    expect(cardapioAtual()?.status).toBe('pronto');
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio)); // MUDANÇA NO REGRA+: o caminho da lista no Regra+
    expect(screen.queryByText(/Proposta concluída/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Voltar para Meus cardápios' })).not.toBeInTheDocument();
  }, 60_000); // MUDANÇA NO REGRA+: a prévia da proposta passa de 30 s sob carga (no gerador, até 27 s)

  it('o "Concluir" do rodapé chama o concluir do passo 6 que está na tela: o mesmo aviso do nome do cliente (subindo até ele) e a mesma ida para a lista; sem o passo 6 na tela, não faz nada', async () => {
    const subir = vi.spyOn(window, 'scrollTo');
    const doCliente = { ...almoco(), uso: 'cliente' as const, baseId: 'festa', baseNome: 'Festa de 15 anos' };
    const semNome = abrirEditor(doCliente, finalizarComEndereco());
    expect(screen.queryByText(FALTA_O_NOME_DO_CLIENTE)).not.toBeInTheDocument();
    act(() => concluirPeloRodape());
    expect(await screen.findByText(FALTA_O_NOME_DO_CLIENTE)).toBeInTheDocument();
    // O aviso fica no alto da tela: a tela sobe até ele
    expect(subir).toHaveBeenCalledWith({ top: 0 });
    expect(semNome.cardapioAtual()?.status).toBe('rascunho');
    expect(endereco()).toBe('/cardapios/c1');
    semNome.unmount();

    // Fora do passo 6, o botão do rodapé não tem o que concluir
    concluirPeloRodape();
    expect(semNome.cardapioAtual()?.status).toBe('rascunho');

    subir.mockClear();
    const pronto = abrirEditor(almoco(), finalizarComEndereco());
    act(() => concluirPeloRodape());
    expect(pronto.cardapioAtual()?.status).toBe('pronto');
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio)); // MUDANÇA NO REGRA+: o caminho da lista no Regra+
    expect(screen.queryByText(FALTA_O_NOME_DO_CLIENTE)).not.toBeInTheDocument();
    expect(subir).not.toHaveBeenCalled();
    subir.mockRestore();
  });

  it('no cardápio pronto, o e-mail de "O evento" só é gravado quando é válido: o inválido mostra o motivo e, ao sair do campo, volta o de antes', async () => {
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    await verSecao(usuario, 'O evento');
    const email = within(screen.getByRole('region', { name: 'O evento' })).getByRole('textbox', { name: 'E-mail' });
    expect(email).toHaveAttribute('inputmode', 'email');
    expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();

    for (const invalido of ['nomeemail.com', 'nome@', '@email.com', 'nome email.com']) {
      await usuario.type(email, invalido);
      expect(email).toHaveValue(invalido);
      expect(email).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByRole('alert')).toHaveTextContent(MOTIVO_DO_EMAIL);
      // O cardápio não recebe o texto inválido
      expect(cardapioAtual()?.evento.email ?? '').toBe('');
      await usuario.tab();
      expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();
      expect(email).toHaveValue('');
      expect(cardapioAtual()?.evento.email ?? '').toBe('');
    }

    await usuario.type(email, 'ana@email.com');
    expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();
    await usuario.tab();
    expect(email).toHaveValue('ana@email.com');
    expect(cardapioAtual()?.evento.email).toBe('ana@email.com');

    // Estragar o e-mail gravado: o cardápio fica com o válido e, ao sair do campo, ele volta
    await usuario.clear(email);
    await usuario.type(email, 'ana@');
    expect(screen.getByRole('alert')).toHaveTextContent(MOTIVO_DO_EMAIL);
    expect(cardapioAtual()?.evento.email ?? '').not.toBe('ana@');
    await usuario.tab();
    expect(email).toHaveValue('ana@email.com');
    expect(cardapioAtual()?.evento.email).toBe('ana@email.com');

    // Vazio é aceito
    await usuario.clear(email);
    expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();
    await usuario.tab();
    expect(email).toHaveValue('');
    expect(cardapioAtual()?.evento.email ?? '').toBe('');
  });

  it('sem número de convidados, avisa; se os preços saem zerados, diz isso também', () => {
    const zerado = formatarDinheiro(0);
    const semConvidados = {
      ...EXEMPLO_02,
      evento: { ...EXEMPLO_02.evento, convidados: '' },
      investimento: { ...EXEMPLO_02.investimento, porPessoa: zerado, total: zerado },
    };
    const modelo = modeloPorId('modelo-02')!;
    expect(avisosDaProposta(modelo, semConvidados)).toContain(`Falta o número de convidados. Sem ele, os preços saem com ${zerado}.`);
    const comPrecosDigitados = { ...semConvidados, investimento: { ...semConvidados.investimento, porPessoa: 'R$ 150,00', total: 'R$ 15.000,00' } };
    expect(avisosDaProposta(modelo, comPrecosDigitados)).toContain('Falta o número de convidados.');
    const comConvidados = { ...semConvidados, evento: { ...semConvidados.evento, convidados: '120' } };
    expect(avisosDaProposta(modelo, comConvidados).join(' ')).not.toMatch(/convidados/);
  });

  it('junta os avisos do próprio modelo', () => {
    const comAviso = { ...modeloPorId('modelo-02')!, avisos: () => ['Aviso do modelo'] };
    expect(avisosDaProposta(comAviso, EXEMPLO_02)).toContain('Aviso do modelo');
  });

  it('no passo 6, sem número de convidados, só a proposta de um cliente mostra o aviso; o cardápio pronto não', () => {
    prepararApi();
    const semConvidados = cardapioDeTeste(
      [
        ...ALMOCO_TIPO_2,
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO },
      ],
      { convidados: null },
    );
    const aviso = /^Falta o número de convidados\. Sem ele, os preços saem com R\$\s0,00\.$/;
    expect(semConvidados.uso).toBe('base');
    const pronto = abrirEditor(semConvidados, comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(screen.getByRole('button', { name: 'Sobre Finalizar proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); sobrou a InfoDica
    expect(screen.queryByText(/Falta o número de convidados/)).not.toBeInTheDocument();
    pronto.unmount();

    const doCliente = { ...semConvidados, uso: 'cliente' as const, baseId: 'festa', baseNome: 'Festa de 15 anos' };
    abrirEditor(doCliente, comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(screen.getByText(aviso)).toBeInTheDocument();
  });

  it('a Capa só tem o campo Frase nos modelos que têm frase na capa; o nome, os contatos e o logo do buffet não ficam no passo 6', async () => {
    prepararApi();
    const { unmount } = abrirEditor(
      almoco([{ tipo: 'escolherTemplate', templateId: 'modelo-02', buffet: BUFFET_PADRAO }], false),
      comApp(<EtapaFinalizar abaInicial="textos" />),
    );
    expect(screen.queryByRole('textbox', { name: 'Frase' })).not.toBeInTheDocument();
    // São do passo 1: aqui não há a seção Contatos nem os campos dela, à vista ou escondidos
    expect(within(paginasDosTextos()).queryByRole('button', { name: 'Contatos' })).not.toBeInTheDocument();
    expect(within(paginasDosTextos()).queryByRole('button', { name: 'Última página' })).not.toBeInTheDocument();
    for (const rotulo of ['Nome do buffet ou chef', 'Instagram', 'Enviar logo: Logo', 'Trocar logo: Logo']) {
      expect(screen.queryByLabelText(rotulo)).not.toBeInTheDocument();
    }
    // ("Telefone" é também o do cliente, em O evento: o do buffet se confere pelo campo)
    for (const chave of ['buffet.nome', 'buffet.instagram', 'buffet.telefone']) expect(document.getElementById(`campo-${chave}`)).toBeNull();
    unmount();

    abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(screen.getByRole('textbox', { name: 'Frase' })).toHaveValue(BUFFET_PADRAO.frase);
  });

  it('clicar num texto da prévia mostra a página dele na aba Textos e põe o cursor no campo', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(secaoAberta()).toBe('Capa');
    expect(screen.queryByRole('textbox', { name: 'Forma de pagamento' })).not.toBeInTheDocument();
    await verPagina(usuario, 'Investimento');
    await usuario.click(previa().querySelector('[data-campo="investimento.porPessoa"]') as Element);
    expect(screen.getByRole('textbox', { name: 'Preço por pessoa' })).toHaveFocus();
    expect(secaoAberta()).toBe('Investimento');
    expect(screen.getByRole('textbox', { name: 'Forma de pagamento' })).toBeInTheDocument();
  });

  it('a aba Textos não tem sanfona: a lista das páginas em cima e os campos de uma página por vez, sempre abertos', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    // Sem os contatos do buffet (são do passo 1); a página aberta ao entrar é a Capa, a primeira da prévia. Sem
    // adicionais na proposta, não há a página Adicionais (decisão da dona de 06/10/2026)
    expect(within(paginasDosTextos()).getAllByRole('button').map((botao) => botao.textContent)).toEqual([
      'Capa',
      'História',
      'Saudação',
      'O evento',
      'Cardápio',
      'Investimento',
      'Sobre nós',
    ]);
    expect(document.querySelector('details, summary')).toBeNull();
    const textos = painel('Textos e fotos');
    expect(within(textos).getAllByRole('region').map((secao) => secao.getAttribute('aria-label'))).toEqual(['Capa']);
    expect(within(textos).getByRole('group', { name: 'Fotos: Capa' })).toBeInTheDocument();
    expect(within(textos).getByRole('textbox', { name: 'Frase' })).toBeInTheDocument();

    // Escolher a página mostra os campos dela e leva a prévia até ela
    await verSecao(usuario, 'Sobre nós');
    expect(secaoAberta()).toBe('Sobre nós');
    expect(within(textos).getAllByRole('region').map((secao) => secao.getAttribute('aria-label'))).toEqual(['Sobre nós']);
    expect(within(textos).getByRole('group', { name: 'Condições' })).toBeInTheDocument();
    expect(within(textos).queryByRole('textbox', { name: 'Frase' })).not.toBeInTheDocument();
    const titulos = titulosDasPaginas();
    expect(screen.getByText(`Página ${titulos.indexOf('Sobre nós') + 1} de ${titulos.length} · Sobre nós`)).toBeInTheDocument();
  });

  it('oferece o texto do modelo quando o título do momento tem descrição pronta', async () => {
    const cardapio = almoco([
      { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
      { tipo: 'adicionarItem', secaoId: 'id-8', produtoId: primeiraSobremesa() },
    ]);
    const { usuario, cardapioAtual } = abrirEditor(cardapio, comApp(<EtapaFinalizar abaInicial="textos" />));
    await verSecao(usuario, 'Cardápio');
    // Um título por vez. Com a prévia numa página de cardápio, só os títulos dessa página (pedido de 02/10/2026): neste
    // modelo cada título é uma página, então a lista tem um só; a prévia leva ao outro
    const titulos = () => screen.getByRole('navigation', { name: 'Títulos do cardápio' });
    expect(screen.getAllByRole('textbox', { name: 'Título' })).toHaveLength(1);
    expect(within(titulos()).getAllByRole('button').map((botao) => botao.textContent)).toEqual(['Almoço/Jantar']);
    expect(screen.getByText('Títulos desta página')).toBeInTheDocument();
    expect(screen.getByText('Os títulos das outras páginas de cardápio aparecem quando a prévia está nelas.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Cardápio' })).getByText(`Página ${titulosDasPaginas().indexOf('Cardápio 1') + 1}`)).toBeInTheDocument();
    // O bloco Fotos também: só os espaços de foto dos títulos da página aberta
    const fotosDoCardapio = () => within(screen.getByRole('group', { name: 'Fotos: Cardápio' })).getAllByLabelText(/^Trocar foto: /).map((quadro) => quadro.getAttribute('aria-label'));
    expect(fotosDoCardapio()).toEqual(['Trocar foto: Almoço/Jantar']);
    await verPagina(usuario, 'Cardápio 2');
    expect(within(titulos()).getAllByRole('button').map((botao) => botao.textContent)).toEqual(['Sobremesas volante']);
    expect(fotosDoCardapio()).toEqual(['Trocar foto: Sobremesas volante']);
    expect(within(titulos()).getByRole('button', { name: 'Sobremesas volante' })).toHaveAttribute('aria-current', 'true');
    // O grupo do título vem antes do grupo da parte dele, que tem o mesmo nome
    const titulo = within(screen.getAllByRole('group', { name: 'Sobremesas volante' })[0]).getByRole('textbox', { name: 'Título' });
    expect(titulo).toHaveValue('Sobremesas volante');
    expect(screen.queryByRole('button', { name: 'Usar o texto do modelo' })).not.toBeInTheDocument();
    await usuario.clear(titulo);
    await usuario.type(titulo, 'Sobremesa');
    await usuario.tab();
    await usuario.click(screen.getByRole('button', { name: 'Usar o texto do modelo' }));
    const momento = cardapioAtual()?.proposta.momentos.find((m) => m.titulo === 'Sobremesa');
    expect(momento?.descricao).toMatch(/^Delicie-se com nossas irresistíveis criações de confeitaria/);
    expect(screen.queryByRole('button', { name: 'Usar o texto do modelo' })).not.toBeInTheDocument();
  });

  it('o editor não tem os botões de selo nem o "Mover … para"; o selo já gravado no cardápio continua na prévia', async () => {
    const itemId = almoco().secoes[0].itens[0].id;
    const comSelo = almoco([{ tipo: 'definirSelos', itemId, selos: ['veggie'] }]);
    expect(comSelo.proposta.selos).toEqual({ [itemId]: ['veggie'] });
    const { usuario, cardapioAtual } = abrirEditor(comSelo, comApp(<EtapaFinalizar abaInicial="textos" />));
    await verSecao(usuario, 'Cardápio');
    // Um título por vez: a lista dos títulos e o grupo do título escolhido, com o item
    const titulos = screen.getByRole('navigation', { name: 'Títulos do cardápio' });
    expect(within(titulos).getAllByRole('button').map((botao) => botao.textContent)).toEqual(['Almoço/Jantar']);
    const doTitulo = screen.getByRole('group', { name: 'Almoço/Jantar' });
    expect(within(doTitulo).getByRole('textbox', { name: 'Nome do item: Salada Caprese' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Veggie|Sem glúten|Zero lactose|Favorito): / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Mover .* para/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^Mover .* para/ })).not.toBeInTheDocument();

    await verPagina(usuario, 'Cardápio 1');
    expect(within(previa()).getByRole('img', { name: 'Veggie' })).toBeInTheDocument();
    // Editar o item não mexe no selo dele
    const nome = screen.getByRole('textbox', { name: 'Nome do item: Salada Caprese' });
    await usuario.clear(nome);
    await usuario.type(nome, 'Salada da casa');
    await usuario.tab();
    expect(cardapioAtual()?.proposta.selos).toEqual({ [itemId]: ['veggie'] });
    expect(within(previa()).getByRole('img', { name: 'Veggie' })).toBeInTheDocument();
  });

  it('edita o nome e a descrição do item (os mesmos da Estrutura), e a prévia mostra', async () => {
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    await verSecao(usuario, 'Cardápio');
    const nome = screen.getByRole('textbox', { name: 'Nome do item: Salada Caprese' });
    await usuario.clear(nome);
    await usuario.type(nome, 'Salada da casa');
    await usuario.tab();
    expect(cardapioAtual()?.secoes[0].itens[0].ajustes.nome).toBe('Salada da casa');
    await verPagina(usuario, 'Cardápio 1');
    expect(within(previa()).getByText('Salada da casa')).toBeInTheDocument();

    const descricao = screen.getByRole('textbox', { name: 'Descrição de Salada da casa' });
    await usuario.clear(descricao);
    await usuario.type(descricao, 'com molho de iogurte');
    await usuario.tab();
    expect(within(previa()).getByText('com molho de iogurte')).toBeInTheDocument();
  });

  it('as condições da Regra 3 têm caixinha; a equipe acrescenta e tira as suas', async () => {
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    const condicoes = () => cardapioAtual()?.proposta.textos['sobreNos.condicoes'];
    await verSecao(usuario, 'Sobre nós');
    const primeira = screen.getByRole('checkbox', { name: CONDICOES_PADRAO[0] });
    expect(primeira).toBeChecked();
    for (const condicao of CONDICOES_PADRAO) expect(screen.getByRole('checkbox', { name: condicao })).toBeChecked();

    await usuario.click(primeira);
    expect(condicoes()).toBe(CONDICOES_PADRAO.slice(1).join('\n'));

    await usuario.type(screen.getByRole('textbox', { name: 'Nova condição' }), 'Taxa de deslocamento à parte.');
    await usuario.click(screen.getByRole('button', { name: 'Acrescentar condição' }));
    expect(condicoes()).toBe([...CONDICOES_PADRAO.slice(1), 'Taxa de deslocamento à parte.'].join('\n'));
    expect(screen.getByRole('textbox', { name: 'Nova condição' })).toHaveValue('');

    // Marcada de novo, volta ao seu lugar, antes das condições da equipe
    await usuario.click(primeira);
    expect(condicoes()).toBe([...CONDICOES_PADRAO, 'Taxa de deslocamento à parte.'].join('\n'));

    await usuario.click(screen.getByRole('button', { name: 'Tirar a condição: Taxa de deslocamento à parte.' }));
    expect(condicoes()).toBe(CONDICOES_PADRAO.join('\n'));
  });

  it('a condição da equipe leva o ícone escolhido ao criar, que depois não se troca e sai junto com ela', async () => {
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    const icones = () => cardapioAtual()?.proposta.textos['sobreNos.icones'];
    await verSecao(usuario, 'Sobre nós');
    // A biblioteca fica fechada: uma linha só, com o texto, o ícone e "Adicionar"
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Ícone da nova condição: Visto' }));
    const grupo = screen.getByRole('radiogroup', { name: 'Ícone da nova condição' });
    expect(within(grupo).getByRole('radio', { name: 'Visto' })).toBeChecked();
    // Os ícones que o app já usava continuam na biblioteca
    for (const nome of ['Dinheiro', 'Qualidade', 'Garçom', 'Criança', 'Atenção', 'Pessoas', 'Relógio', 'Contrato', 'Veggie', 'Sem glúten', 'Zero lactose', 'Estrela']) {
      expect(within(grupo).getByRole('radio', { name: nome })).toBeInTheDocument();
    }
    expect(within(grupo).getAllByRole('radio').length).toBeGreaterThan(40);

    await usuario.click(within(grupo).getByRole('radio', { name: 'Entrega' }));
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    await usuario.type(screen.getByRole('textbox', { name: 'Nova condição' }), 'Taxa de deslocamento à parte.');
    await usuario.click(screen.getByRole('button', { name: 'Acrescentar condição' }));
    expect(icones()).toBe('entrega|Taxa de deslocamento à parte.');
    expect(cardapioAtual()?.proposta.textos['sobreNos.condicoes']).toBe([...CONDICOES_PADRAO, 'Taxa de deslocamento à parte.'].join('\n'));
    expect(screen.getByRole('button', { name: 'Ícone da nova condição: Visto' })).toBeInTheDocument();

    // O ícone de uma condição que já existe não se troca: o seletor só existe na linha da condição nova
    expect(screen.queryByRole('button', { name: /^Ícone de: / })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Ícone / }).map((botao) => botao.getAttribute('aria-label') ?? botao.textContent)).toHaveLength(1);
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(icones()).toBe('entrega|Taxa de deslocamento à parte.');

    await usuario.click(screen.getByRole('button', { name: 'Tirar a condição: Taxa de deslocamento à parte.' }));
    expect(icones()).toBeUndefined();
  }, 60_000); // MUDANÇA NO REGRA+: a prévia da proposta passa de 30 s sob carga (no gerador, até 27 s)

  it('uma condição da Regra 3 escrita em "Nova condição" é marcada no lugar dela, sem repetir', async () => {
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    const condicoes = () => cardapioAtual()?.proposta.textos['sobreNos.condicoes'];
    await verSecao(usuario, 'Sobre nós');
    await usuario.click(screen.getByRole('checkbox', { name: CONDICOES_PADRAO[2] }));

    await usuario.type(screen.getByRole('textbox', { name: 'Nova condição' }), `${CONDICOES_PADRAO[2]}{Enter}`);
    expect(condicoes()).toBe(CONDICOES_PADRAO.join('\n'));
    await usuario.type(screen.getByRole('textbox', { name: 'Nova condição' }), `${CONDICOES_PADRAO[0]}{Enter}`);
    expect(condicoes()).toBe(CONDICOES_PADRAO.join('\n'));
    expect(screen.queryByRole('button', { name: /^Tirar a condição: / })).not.toBeInTheDocument();
  }, 60_000); // MUDANÇA NO REGRA+: a prévia da proposta passa de 30 s sob carga (no gerador, até 27 s)

  it('clicar numa condição da prévia leva ao grupo das condições, sem marcar nem desmarcar nenhuma', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    await verPagina(usuario, 'Sobre nós');
    await usuario.click(previa().querySelector('[data-campo="sobreNos.condicoes"]') as Element);
    expect(screen.getByRole('group', { name: 'Condições' })).toHaveFocus();
  });

  it('as paletas trocam todas as cores do modelo de uma vez; "Cores originais" volta às do modelo', async () => {
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="cores" />));
    const paletas = screen.getByRole('group', { name: 'Paletas' });
    const paleta = (nome: string) => within(paletas).getByRole('button', { name: nome });
    expect(within(paletas).getAllByRole('button').map((botao) => botao.textContent)).toEqual([
      'Cores originais',
      'Marfim e dourado',
      'Preto e dourado',
      'Verde oliva',
      'Vinho',
    ]);
    expect(paleta('Cores originais')).toHaveAttribute('aria-pressed', 'true');

    await usuario.click(paleta('Preto e dourado'));
    // Modelo 01 (página branca): o texto e os ícones ficam com a cor mais escura da paleta
    expect(cardapioAtual()?.proposta.cores).toEqual({ destaque: '#d4a94f', texto: '#15161a', icones: '#15161a' });
    expect(paleta('Preto e dourado')).toHaveAttribute('aria-pressed', 'true');
    expect(paleta('Cores originais')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('textbox', { name: 'Código HEX: Texto' })).toHaveValue('#15161a');

    // O ajuste fino continua nos campos de cada cor; mexendo numa cor, nenhuma paleta fica marcada
    await usuario.click(screen.getAllByRole('button', { name: 'Voltar à cor do modelo' })[0]);
    expect(cardapioAtual()?.proposta.cores).toEqual({ texto: '#15161a', icones: '#15161a' });
    expect(within(paletas).queryByRole('button', { pressed: true })).toBeNull();

    await usuario.click(paleta('Cores originais'));
    expect(cardapioAtual()?.proposta.cores).toEqual({});
    expect(paleta('Cores originais')).toHaveAttribute('aria-pressed', 'true');
  });

  it('cria um conjunto de cores com nome, que fica salvo e é usado na proposta; o salvo pode ser excluído', async () => {
    const api = prepararApi();
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="cores" />));
    const paletas = screen.getByRole('group', { name: 'Paletas' });

    await usuario.click(screen.getByRole('button', { name: 'Novo conjunto de cores' }));
    const novo = screen.getByRole('group', { name: 'Novo conjunto de cores' });
    // Começa das cores da paleta marcada ou da primeira do app
    expect(within(novo).getByLabelText('Fundo')).toHaveValue('#fbf7ef');
    fireEvent.change(within(novo).getByLabelText('Fundo'), { target: { value: '#f3f6fb' } });
    fireEvent.change(within(novo).getByLabelText('Texto'), { target: { value: '#1d2a44' } });
    fireEvent.change(within(novo).getByLabelText('Destaque'), { target: { value: '#3d6db5' } });

    await usuario.click(within(novo).getByRole('button', { name: 'Salvar conjunto' }));
    expect(within(novo).getByRole('alert')).toHaveTextContent('Dê um nome ao conjunto de cores.');
    expect(api.paletas()).toEqual({ paletas: [] });

    await usuario.type(within(novo).getByRole('textbox', { name: 'Nome do conjunto' }), 'Azul da casa');
    await usuario.click(within(novo).getByRole('button', { name: 'Salvar conjunto' }));
    const azul = { id: expect.any(String), nome: 'Azul da casa', fundo: '#f3f6fb', texto: '#1d2a44', destaque: '#3d6db5' };
    await waitFor(() => expect(api.paletas()).toEqual({ paletas: [azul] }));
    // Entra na lista, depois das do app, já marcado: as cores da proposta são as dele
    expect(await within(paletas).findByRole('button', { name: 'Azul da casa' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(paletas).getAllByRole('button', { pressed: true })).toHaveLength(1);
    expect(screen.queryByRole('group', { name: 'Novo conjunto de cores' })).not.toBeInTheDocument();
    const cores = modeloPorId('modelo-01')?.coresDaPaleta({ ...api.paletas().paletas[0] });
    expect(cardapioAtual()?.proposta.cores).toEqual(cores);

    // Nome repetido (também com o de uma paleta do app) é recusado
    await usuario.click(screen.getByRole('button', { name: 'Novo conjunto de cores' }));
    await usuario.type(screen.getByRole('textbox', { name: 'Nome do conjunto' }), 'vinho');
    await usuario.click(screen.getByRole('button', { name: 'Salvar conjunto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para salvar: já existe um conjunto de cores chamado vinho.');
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
    // O erro fica no formulário: fechado, não sobra aviso
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Dois Enter seguidos no nome salvam uma vez só
    await usuario.click(screen.getByRole('button', { name: 'Novo conjunto de cores' }));
    await usuario.type(screen.getByRole('textbox', { name: 'Nome do conjunto' }), 'Rosa{Enter}{Enter}');
    await waitFor(() => expect(api.paletas().paletas.map((paleta) => paleta.nome)).toEqual(['Azul da casa', 'Rosa']));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Novo conjunto de cores' })).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.pedidos.filter((pedido) => pedido === 'PUT /api/paletas')).toHaveLength(3);
    await usuario.click(within(paletas).getByRole('button', { name: 'Azul da casa' }));

    // Excluir pede confirmação; as cores da proposta ficam
    await usuario.click(within(paletas).getByRole('button', { name: 'Excluir o conjunto Azul da casa' }));
    expect(api.paletas().paletas).toHaveLength(2);
    await usuario.click(within(screen.getByRole('group', { name: 'Excluir o conjunto Azul da casa?' })).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(api.paletas().paletas.map((paleta) => paleta.nome)).toEqual(['Rosa']));
    await waitFor(() => expect(within(paletas).queryByRole('button', { name: 'Azul da casa' })).not.toBeInTheDocument());
    expect(cardapioAtual()?.proposta.cores).toEqual(cores);
  });

  it('um conjunto salvo aparece em qualquer cardápio e modelo', async () => {
    const azul = { id: 'p1', nome: 'Azul da casa', fundo: '#f3f6fb', texto: '#1d2a44', destaque: '#3d6db5' };
    prepararApi([], undefined, undefined, undefined, { paletas: [azul] });
    const { usuario, cardapioAtual } = abrirEditor(
      almoco([{ tipo: 'escolherTemplate', templateId: 'modelo-carta', buffet: BUFFET_PADRAO }]),
      comApp(<EtapaFinalizar abaInicial="cores" />),
    );
    const paletas = screen.getByRole('group', { name: 'Paletas' });
    await usuario.click(await within(paletas).findByRole('button', { name: 'Azul da casa' }));
    expect(cardapioAtual()?.proposta.cores).toEqual(modeloPorId('modelo-carta')?.coresDaPaleta(azul));
    expect(within(paletas).getByRole('button', { name: 'Azul da casa' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('o passo 6 tem duas abas, uma aberta por vez ("Textos e fotos" ao entrar); as setas andam por elas', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar />));
    const aba = (nome: string) => within(abasDaProposta()).getByRole('tab', { name: nome });
    expect(within(abasDaProposta()).getAllByRole('tab').map((uma) => uma.textContent)).toEqual(['Textos e fotos', 'Cores']);
    expect(aba('Textos e fotos')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(within(painel('Textos e fotos')).getByRole('textbox', { name: 'Frase' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Paletas' })).not.toBeInTheDocument();

    await usuario.click(aba('Cores'));
    expect(aba('Cores')).toHaveAttribute('aria-selected', 'true');
    expect(aba('Textos e fotos')).toHaveAttribute('aria-selected', 'false');
    expect(within(painel('Cores')).getByRole('group', { name: 'Paletas' })).toBeInTheDocument();
    expect(screen.getByText('As cores valem para a proposta inteira.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Frase' })).not.toBeInTheDocument();

    await usuario.keyboard('{ArrowLeft}');
    expect(aba('Textos e fotos')).toHaveAttribute('aria-selected', 'true');
    expect(aba('Textos e fotos')).toHaveFocus();
    await usuario.keyboard('{End}');
    expect(aba('Cores')).toHaveAttribute('aria-selected', 'true');
    // A prévia fica sempre à vista
    expect(previa()).toBeInTheDocument();
  });

  it('cada cor tem o conta-gotas e o código HEX, e vale para a proposta inteira', async () => {
    // O conta-gotas do navegador (Chrome e Edge) devolve a cor escolhida na tela
    vi.stubGlobal(
      'EyeDropper',
      class {
        open = async () => ({ sRGBHex: '#3D6DB5' });
      },
    );
    const { usuario, cardapioAtual } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="cores" />));
    const hex = screen.getByRole('textbox', { name: 'Código HEX: Verde' });
    await usuario.clear(hex);
    await usuario.type(hex, 'zzz');
    expect(hex).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Use um código como #A87A2A')).toBeInTheDocument();
    expect(cardapioAtual()?.proposta.cores).toEqual({});

    await usuario.clear(hex);
    await usuario.type(hex, 'A87A2A');
    await usuario.tab();
    expect(cardapioAtual()?.proposta.cores).toEqual({ destaque: '#a87a2a' });
    expect(screen.getByRole('textbox', { name: 'Código HEX: Verde' })).toHaveValue('#a87a2a');

    await usuario.click(screen.getByRole('button', { name: 'Conta-gotas: Verde' }));
    await waitFor(() => expect(cardapioAtual()?.proposta.cores).toEqual({ destaque: '#3d6db5' }));
    vi.unstubAllGlobals();
  });

  it('clicar num texto da prévia com outra aba aberta abre a aba Textos e põe o cursor no campo', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="cores" />));
    await verPagina(usuario, 'Investimento');
    await usuario.click(previa().querySelector('[data-campo="investimento.porPessoa"]') as Element);
    expect(within(abasDaProposta()).getByRole('tab', { name: 'Textos e fotos' })).toHaveAttribute('aria-selected', 'true');
    expect(within(painel('Textos e fotos')).getByRole('textbox', { name: 'Preço por pessoa' })).toHaveFocus();
  });

  it('cada seção de texto diz em que página está', async () => {
    abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    const titulos = titulosDasPaginas();
    const textos = painel('Textos e fotos');
    const secao = (nome: string) => textos.querySelector(`section[aria-label="${nome}"] h2`) as HTMLElement;
    expect(secao('Capa')).toHaveTextContent('Página 1');
    expect(secao('Investimento')).toHaveTextContent(`Página ${titulos.indexOf('Investimento') + 1}`);
    const primeiroCardapio = titulos.findIndex((titulo) => titulo?.startsWith('Cardápio')) + 1;
    expect(secao('Cardápio')).toHaveTextContent(`Página ${primeiroCardapio}`);
    expect(secao('Sobre nós')).toHaveTextContent(`Página ${titulos.indexOf('Sobre nós') + 1}`);
    // Os contatos são do passo 1, e este modelo não tem textos próprios na última página
    expect(secao('Contatos')).toBeNull();
    expect(secao('Última página')).toBeNull();
  });

  it('as fotos ficam junto dos textos de cada página, com a contagem das enviadas; o logo não fica no passo 6', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar />));
    const textos = painel('Textos e fotos');
    expect(screen.queryByRole('tab', { name: 'Fotos' })).not.toBeInTheDocument();
    // Capa (aberta ao entrar): os textos e a foto dela
    const daCapa = within(textos).getByRole('group', { name: 'Fotos: Capa' });
    // Sem foto enviada, o quadro mostra a foto do próprio modelo: a contagem é só das enviadas, e não há o que remover
    expect(daCapa).toHaveTextContent('0 de 1 enviadas');
    expect(within(daCapa).getByLabelText('Trocar foto: Foto da capa')).toBeInTheDocument();
    expect(within(daCapa).queryByLabelText('Enviar foto: Foto da capa')).not.toBeInTheDocument();
    expect(within(daCapa).getByRole('img', { name: 'Foto da capa' })).toHaveAttribute('src', FOTOS_DO_MODELO_01.espacos.capa);
    expect(within(daCapa).queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument();
    expect(within(textos).queryByRole('group', { name: 'Fotos: Contracapa' })).not.toBeInTheDocument();

    // A foto de cada momento do cardápio, com o nome do momento
    await verSecao(usuario, 'Cardápio');
    const doCardapio = within(textos).getByRole('group', { name: 'Fotos: Cardápio' });
    expect(within(doCardapio).getAllByLabelText(/^Trocar foto: /).length).toBeGreaterThan(0);
    expect(doCardapio).toHaveTextContent(/0 de \d+ enviadas/);
    expect(within(doCardapio).queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument();
    expect(within(textos).queryByRole('group', { name: 'Fotos: Capa' })).not.toBeInTheDocument();

    // O logo e os contatos são do buffet: ficam no passo 1
    expect(within(paginasDosTextos()).queryByRole('button', { name: 'Contatos' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^(Enviar|Trocar) logo: /)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Instagram')).not.toBeInTheDocument();
    expect(textos.querySelector('[aria-label="Fotos: Contracapa"]')).toBeNull();
  });

  it('na proposta de um cliente aparece só o que muda de cliente para cliente', async () => {
    const doCliente = { ...almoco(), uso: 'cliente' as const, baseId: 'festa', baseNome: 'Festa de 15 anos' };
    const { usuario } = abrirEditor(doCliente, comApp(<EtapaFinalizar />));
    const textos = painel('Textos e fotos');
    expect(screen.getByText('Escolha a página para ver os campos dela.')).toBeInTheDocument();
    // As páginas de textos fixos aparecem só pelas fotos; os contatos e o logo são do buffet. Sem adicionais nesta
    // proposta, não há a página Adicionais
    expect(within(paginasDosTextos()).getAllByRole('button').map((botao) => botao.textContent)).toEqual([
      'Capa',
      'História',
      'Saudação',
      'O evento',
      'Cardápio',
      'Investimento',
      'Sobre nós',
    ]);
    expect(within(textos).queryByRole('textbox', { name: 'Frase' })).not.toBeInTheDocument();
    const capa = within(textos).getByRole('region', { name: 'Capa' });
    expect(within(capa).getByText('Os textos desta página são do buffet e não mudam de cliente para cliente.')).toBeInTheDocument();
    // Sem foto enviada, o quadro mostra a do próprio modelo (para trocar, sem o que remover)
    expect(within(capa).getByLabelText('Trocar foto: Foto da capa')).toBeInTheDocument();
    expect(within(capa).getByRole('img', { name: 'Foto da capa' })).toHaveAttribute('src', FOTOS_DO_MODELO_01.espacos.capa);
    expect(within(capa).queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument();

    // Os dados do cliente e os convidados não se pedem de novo: ficam só os campos que o passo Cliente não tem
    await verSecao(usuario, 'O evento');
    const evento = within(textos).getByRole('region', { name: 'O evento' });
    expect(
      within(evento).getByText(
        'Os dados do cliente e o número de convidados já foram preenchidos. Para mudar, use "Alterar dados do cliente", na lista das propostas.',
      ),
    ).toBeInTheDocument();
    for (const nome of ['Cliente', 'Telefone', 'E-mail', 'Tipo de evento', 'Horário de início', 'Horário final', 'Local', 'Cidade']) {
      expect(within(evento).queryByRole('textbox', { name: nome })).not.toBeInTheDocument();
    }
    expect(within(evento).queryByLabelText('Data')).not.toBeInTheDocument();
    expect(within(evento).queryByText(/^Convidados: /)).not.toBeInTheDocument();
    expect(within(evento).getByRole('textbox', { name: 'Tipo de recepção' })).toBeInTheDocument();
    expect(within(evento).getByRole('textbox', { name: 'Cerimonial' })).toBeInTheDocument();
    expect(within(evento).getByRole('textbox', { name: 'Linha de data' })).toBeInTheDocument();
    await verSecao(usuario, 'Investimento');
    expect(within(textos).getByRole('textbox', { name: 'Forma de pagamento' })).toBeInTheDocument();
    await verSecao(usuario, 'Cardápio');
    expect(within(textos).getByRole('textbox', { name: 'Nome do item: Salada Caprese' })).toBeInTheDocument();
    expect(within(textos).queryByRole('button', { name: /^Veggie: / })).not.toBeInTheDocument();
    // Sem adicionais nesta proposta, não há a seção Adicionais (ela entra ao escolher um adicional no passo da proposta)
    expect(within(paginasDosTextos()).queryByRole('button', { name: 'Adicionais' })).not.toBeInTheDocument();
    await verSecao(usuario, 'Sobre nós');
    expect(within(textos).queryByRole('group', { name: 'Condições' })).not.toBeInTheDocument();
  });

  it('ir para uma página na prévia mostra os campos dela na aba Textos', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    await verPagina(usuario, 'Investimento');
    expect(secaoAberta()).toBe('Investimento');
    expect(screen.getByRole('textbox', { name: 'Forma de pagamento' })).toBeInTheDocument();
    await verPagina(usuario, 'O evento');
    expect(secaoAberta()).toBe('O evento');
    expect(screen.getByRole('textbox', { name: 'Cliente' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Forma de pagamento' })).not.toBeInTheDocument();
  });

  it('"Expandir" abre a prévia em tela cheia, com as mesmas páginas, o teclado e o clique nos campos', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    const titulos = titulosDasPaginas();
    // Fora do expandido, a prévia continua com a barra de antes: as setas junto dos números
    const barraDeFora = paginasDaPrevia();
    expect(within(barraDeFora).getByRole('button', { name: 'Página anterior' })).toBeInTheDocument();
    expect(within(barraDeFora).getByRole('button', { name: 'Próxima página' })).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Expandir' }));
    const janela = await screen.findByRole('dialog');
    expect(janela).toHaveAccessibleName(`Página 1 de ${titulos.length} · Capa`);
    const expandida = () => within(janela).getByRole('region', { name: 'Prévia expandida' });
    expect(expandida().querySelector('[data-campo="capa.frase"]')).not.toBeNull();

    // As setas ficam ao lado do documento: a anterior antes dele e a próxima depois, fora da lista dos números
    const anterior = within(janela).getByRole('button', { name: 'Página anterior' });
    const proxima = within(janela).getByRole('button', { name: 'Próxima página' });
    expect(anterior.nextElementSibling).toBe(expandida());
    expect(expandida().nextElementSibling).toBe(proxima);
    // Embaixo, só os números das páginas
    const numeros = within(janela).getByRole('navigation', { name: 'Páginas da proposta' });
    expect(within(janela).getAllByRole('navigation')).toEqual([numeros]);
    expect(numeros).not.toContainElement(anterior);
    expect(numeros).not.toContainElement(proxima);
    expect(expandida().parentElement?.compareDocumentPosition(numeros)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const botoesDosNumeros = within(numeros).getAllByRole('button');
    expect(botoesDosNumeros.map((botao) => botao.textContent)).toEqual(titulos.map((_, posicao) => String(posicao + 1)));
    expect(botoesDosNumeros.map((botao) => botao.getAttribute('aria-label'))).toEqual(titulos.map((titulo, posicao) => `Página ${posicao + 1}: ${titulo}`));
    const atual = () => within(numeros).getByRole('button', { current: 'page' });
    expect(atual()).toHaveAccessibleName('Página 1: Capa');

    // Na primeira página a seta de voltar fica desabilitada; as setas andam uma página
    expect(anterior).toBeDisabled();
    expect(proxima).toBeEnabled();
    await usuario.click(proxima);
    expect(janela).toHaveAccessibleName(`Página 2 de ${titulos.length} · História`);
    expect(atual()).toHaveAccessibleName('Página 2: História');
    expect(anterior).toBeEnabled();
    await usuario.click(anterior);
    expect(janela).toHaveAccessibleName(`Página 1 de ${titulos.length} · Capa`);
    expect(anterior).toBeDisabled();
    // Na última página é a seta de avançar que fica desabilitada
    await usuario.click(botoesDosNumeros[botoesDosNumeros.length - 1]);
    expect(janela).toHaveAccessibleName(`Página ${titulos.length} de ${titulos.length} · ${titulos[titulos.length - 1]}`);
    expect(atual()).toBe(botoesDosNumeros[botoesDosNumeros.length - 1]);
    expect(proxima).toBeDisabled();
    expect(anterior).toBeEnabled();
    await usuario.click(botoesDosNumeros[0]);
    expect(janela).toHaveAccessibleName(`Página 1 de ${titulos.length} · Capa`);

    // As setas do teclado mudam a página, e a prévia de trás acompanha
    await usuario.keyboard('{ArrowRight}');
    expect(janela).toHaveAccessibleName(`Página 2 de ${titulos.length} · História`);
    expect(screen.getByText(`Página 2 de ${titulos.length} · História`, { selector: 'p' })).toBeInTheDocument();
    await usuario.keyboard('{ArrowLeft}');
    expect(janela).toHaveAccessibleName(`Página 1 de ${titulos.length} · Capa`);

    // Clicar num texto da página fecha a janela e leva ao campo
    await usuario.click(within(within(janela).getByRole('navigation', { name: 'Páginas da proposta' })).getByRole('button', { name: /^Página \d+: Investimento$/ }));
    await usuario.click(expandida().querySelector('[data-campo="investimento.porPessoa"]') as Element);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('textbox', { name: 'Preço por pessoa' })).toHaveFocus();

    // Esc fecha
    await usuario.click(screen.getByRole('button', { name: 'Expandir' }));
    expect(await screen.findByRole('dialog')).toHaveAccessibleName(`Página ${titulos.indexOf('Investimento') + 1} de ${titulos.length} · Investimento`);
    await usuario.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('com o Modelo 01 (carta), o passo 6 mostra os textos do Word nas seções certas, e os campos somem nos outros modelos', async () => {
    prepararApi();
    const { usuario, cardapioAtual, unmount } = abrirEditor(
      almoco([{ tipo: 'escolherTemplate', templateId: 'modelo-carta', buffet: BUFFET_PADRAO }], false),
      comApp(<EtapaFinalizar abaInicial="textos" />),
    );
    // As páginas que não estão à vista continuam montadas: os campos delas se acham pelo rótulo
    const titulo = (campo: HTMLElement) => campo.closest('section[data-secao]')?.querySelector('h2');
    const complemento = screen.getByLabelText('Complemento do investimento');
    expect(complemento).toHaveValue('+ 15% de encargos fiscais');
    expect(titulo(complemento)).toHaveTextContent('Investimento');
    expect(titulo(screen.getByLabelText('Abertura das observações'))).toHaveTextContent('Sobre nós');
    expect(screen.getByLabelText('Fechamento da carta')).toHaveValue('Qualquer dúvida, estou à disposição.\nAtenciosamente,');
    // A frase do rodapé é texto próprio da carta na última página: só por ela a página entra na lista
    expect(titulo(document.getElementById('campo-rodape.frase') as HTMLElement)).toHaveTextContent('Última página');
    expect(within(paginasDosTextos()).getAllByRole('button').map((botao) => botao.textContent)).toEqual([
      'Capa',
      'Saudação',
      'O evento',
      'Cardápio',
      'Investimento',
      'Sobre nós',
      'Última página',
    ]);
    for (const rotulo of ['Nome do buffet ou chef', 'Instagram', 'Enviar logo: Logo']) {
      expect(screen.queryByLabelText(rotulo)).not.toBeInTheDocument();
    }
    for (const chave of ['buffet.nome', 'buffet.instagram', 'buffet.telefone']) expect(document.getElementById(`campo-${chave}`)).toBeNull();
    // Na carta, uma página tem vários tipos: as seções Investimento e Sobre nós dizem a página em que o bloco delas está
    expect(titulo(complemento)).toHaveTextContent(/Página \d/);
    expect(titulo(screen.getByLabelText('Abertura das observações'))).toHaveTextContent(/Página \d/);
    // Na carta, a página 2 tem vários blocos: escolher "Sobre nós" não volta para "Investimento"
    await verSecao(usuario, 'Sobre nós');
    expect(secaoAberta()).toBe('Sobre nós');
    await verSecao(usuario, 'Investimento');
    // As fotos da carta ficam nas páginas delas (sem fotos de momentos); as páginas do fluxo têm nome
    const fotos = painel('Textos e fotos');
    expect(titulo(screen.getByLabelText('Enviar foto: Foto 2 de O evento'))).toHaveTextContent('O evento');
    expect(titulo(screen.getByLabelText('Enviar foto: Foto de fundo do cardápio'))).toHaveTextContent('Cardápio');
    // O que a carta não mostra: o passo 6 avisa junto do campo, e a foto dos adicionais sai da aba Fotos
    expect(screen.queryByText(/não mostra o Instagram/)).not.toBeInTheDocument();
    expect(screen.getByText('O Modelo 01 não mostra: Horário de início, Horário final, Tipo de recepção, Cerimonial.')).toBeInTheDocument();
    expect(fotos.querySelector('[aria-label="Fotos: Adicionais"]')).toBeNull();
    expect(titulosDasPaginas().slice(0, 2)).toEqual(['Capa', 'Página 2']);

    await usuario.clear(complemento);
    await usuario.tab();
    expect(cardapioAtual()?.proposta.textos).not.toHaveProperty('investimento.complemento');
    unmount();

    abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(screen.queryByRole('textbox', { name: 'Complemento do investimento' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Frase do rodapé')).not.toBeInTheDocument();
    expect(within(paginasDosTextos()).queryByRole('button', { name: 'Última página' })).not.toBeInTheDocument();
    expect(screen.queryByText(/não mostra: Horário/)).not.toBeInTheDocument();
  });

  it('a página desativada no cardápio não entra na prévia e fica riscada na lista; não há aba de seleção de páginas: ativa-se na própria seção', async () => {
    const { usuario, cardapioAtual } = abrirEditor(
      almoco([
        { tipo: 'ligarPagina', pagina: 'historia', ligada: false },
        { tipo: 'ligarPagina', pagina: 'saudacao', ligada: false },
      ]),
      comApp(<EtapaFinalizar />),
    );
    expect(titulosDasPaginas()).toEqual(['Capa', 'O evento', 'Cardápio 1', 'Investimento', 'Sobre nós']);
    // As páginas desativadas continuam na lista dos textos (é por ela que se ativam de novo), riscadas
    expect(chipDaPagina('História')).toHaveClass('line-through');
    expect(chipDaPagina('Saudação')).toHaveClass('line-through');
    expect(chipDaPagina('Capa')).not.toHaveClass('line-through');
    // Não há uma aba nem uma lista de caixinhas com as páginas
    expect(screen.queryByRole('tab', { name: 'Páginas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'História' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Marque as páginas/)).not.toBeInTheDocument();

    await verSecao(usuario, 'História');
    expect(paginaAtiva()).not.toBeChecked();
    await usuario.click(paginaAtiva());
    expect(cardapioAtual()?.proposta.paginasDesligadas).toEqual(['saudacao']);
    expect(titulosDasPaginas()).toEqual(['Capa', 'História', 'O evento', 'Cardápio 1', 'Investimento', 'Sobre nós']);
    expect(chipDaPagina('História')).not.toHaveClass('line-through');
  });

  it('"Página ativa" desativa a página: sai da prévia, fica riscada e marcada "Desativada"; ativada de novo, volta, com os textos e as fotos guardados', async () => {
    const FOTO = '00000000-0000-4000-8000-000000000001.png';
    const { usuario, cardapioAtual } = abrirEditor(
      almoco([
        { tipo: 'definirTextoProposta', chave: 'historia', valor: 'Desde 2010 servindo festas.' },
        { tipo: 'definirFotoProposta', espaco: 'historia', arquivo: FOTO },
      ]),
      comApp(<EtapaFinalizar abaInicial="textos" />),
    );
    const antes = structuredClone(cardapioAtual()?.proposta);
    const todas = titulosDasPaginas();
    expect(todas).toEqual(['Capa', 'História', 'Saudação', 'O evento', 'Cardápio 1', 'Investimento', 'Sobre nós']);

    await verSecao(usuario, 'História');
    const secao = within(painel('Textos e fotos')).getByRole('region', { name: 'História' });
    const NOTA = 'Esta página está desativada: não aparece neste cardápio. Os textos e as fotos dela continuam guardados; marque "Página ativa" para ela voltar.';
    expect(paginaAtiva()).toBeChecked();
    expect(within(secao).queryByText('Desativada')).not.toBeInTheDocument();
    expect(within(secao).queryByText(NOTA)).not.toBeInTheDocument();
    expect(screen.getByText(`Página 2 de ${todas.length} · História`)).toBeInTheDocument();

    await usuario.click(paginaAtiva());
    expect(paginaAtiva()).not.toBeChecked();
    expect(cardapioAtual()?.proposta.paginasDesligadas).toEqual(['historia']);
    // A página sai da prévia (uma a menos) e a lista dos textos a mostra riscada
    expect(titulosDasPaginas()).toEqual(todas.filter((titulo) => titulo !== 'História'));
    expect(screen.getByText(new RegExp(`^Página \\d+ de ${todas.length - 1} · `))).toBeInTheDocument();
    expect(chipDaPagina('História')).toHaveClass('line-through');
    expect(chipDaPagina('História')).toHaveAttribute('title', 'Página desativada: não aparece neste cardápio');
    expect(chipDaPagina('Saudação')).not.toHaveClass('line-through');
    expect(within(secao).getByText('Desativada')).toBeInTheDocument();
    expect(within(secao).getByText(NOTA)).toBeInTheDocument();
    // Os campos continuam à mão, com o texto e a foto guardados
    expect(within(secao).getByRole('textbox', { name: 'Texto' })).toHaveValue('Desde 2010 servindo festas.');
    expect(cardapioAtual()?.proposta.textos).toEqual(antes?.textos);
    expect(cardapioAtual()?.proposta.fotos).toEqual(antes?.fotos);
    expect(cardapioAtual()?.proposta.fotos.historia).toBe(FOTO);

    // Ativada de novo, a página volta ao lugar dela, como era
    await usuario.click(paginaAtiva());
    expect(paginaAtiva()).toBeChecked();
    expect(cardapioAtual()?.proposta).toEqual(antes);
    expect(titulosDasPaginas()).toEqual(todas);
    expect(chipDaPagina('História')).not.toHaveClass('line-through');
    expect(within(secao).queryByText('Desativada')).not.toBeInTheDocument();
    expect(within(secao).queryByText(NOTA)).not.toBeInTheDocument();
    await verPagina(usuario, 'História');
    expect(within(previa()).getByText('Desde 2010 servindo festas.')).toBeInTheDocument();
  });

  it('no Modelo 02 (branco e verde), cada uma das sete páginas tem a caixinha "Página ativa"; a do Cardápio não tem', async () => {
    prepararApi();
    // Com um adicional escolhido, para a página Adicionais existir (sem adicionais ela não entra, decisão da dona de 06/10/2026)
    const { usuario, cardapioAtual } = abrirEditor(almoco([COM_PAELLA]), comApp(<EtapaFinalizar abaInicial="textos" />));
    const todas = titulosDasPaginas();
    expect(todas).toContain('Adicionais');
    const paginas: [string, string, string][] = [
      ['Capa', 'capa', 'Capa'],
      ['História', 'historia', 'História'],
      ['Saudação', 'saudacao', 'Saudação'],
      ['O evento', 'evento', 'O evento'],
      ['Investimento', 'investimento', 'Investimento'],
      ['Adicionais', 'adicionais', 'Adicionais'],
      ['Sobre nós', 'sobreNos', 'Sobre nós'],
    ];
    for (const [secao, tipo, titulo] of paginas) {
      await verSecao(usuario, secao);
      await usuario.click(paginaAtiva());
      expect(cardapioAtual()?.proposta.paginasDesligadas).toEqual([tipo]);
      expect(titulosDasPaginas()).toEqual(todas.filter((uma) => uma !== titulo));
      await usuario.click(paginaAtiva());
      expect(cardapioAtual()?.proposta.paginasDesligadas).toEqual([]);
      expect(titulosDasPaginas()).toEqual(todas);
    }
    // As páginas do cardápio seguem a Estrutura: não se desativam aqui
    await verSecao(usuario, 'Cardápio');
    expect(screen.queryByRole('checkbox', { name: 'Página ativa' })).not.toBeInTheDocument();
  }, 60_000); // MUDANÇA NO REGRA+: a prévia da proposta passa de 30 s sob carga (no gerador, até 27 s)

  it('só as páginas que o modelo deixa desativar têm a caixinha: no Modelo 03, O evento (que leva o 1º título do cardápio) não tem', async () => {
    prepararApi();
    // Com um adicional escolhido: é com ele que a página se chama "Investimento e adicionais" (decisão da dona de 06/10/2026)
    const { usuario, cardapioAtual } = abrirEditor(
      almoco([{ tipo: 'escolherTemplate', templateId: 'modelo-02', buffet: BUFFET_PADRAO }, COM_PAELLA], false),
      comApp(<EtapaFinalizar abaInicial="textos" />),
    );
    expect(modeloPorId('modelo-02')?.manifesto.opcionais).toEqual(['capa', 'investimento', 'adicionais', 'sobreNos']);
    const todas = titulosDasPaginas();
    expect(todas).toContain('Investimento e adicionais');
    await verSecao(usuario, 'O evento');
    expect(screen.queryByRole('checkbox', { name: 'Página ativa' })).not.toBeInTheDocument();
    await verSecao(usuario, 'Cardápio');
    expect(screen.queryByRole('checkbox', { name: 'Página ativa' })).not.toBeInTheDocument();

    // Desativar os adicionais não tira a página: ela fica só com o investimento e muda de nome
    await verSecao(usuario, 'Adicionais');
    await usuario.click(paginaAtiva());
    expect(cardapioAtual()?.proposta.paginasDesligadas).toEqual(['adicionais']);
    expect(titulosDasPaginas()).toEqual(todas.map((titulo) => (titulo === 'Investimento e adicionais' ? 'Investimento' : titulo)));
    expect(chipDaPagina('Adicionais')).toHaveClass('line-through');
    await verPagina(usuario, 'Investimento');
    expect(previa().querySelectorAll('.m02-painel')).toHaveLength(1);
    await verSecao(usuario, 'Adicionais');
    await usuario.click(paginaAtiva());
    expect(titulosDasPaginas()).toEqual(todas);

    // A capa sai inteira
    await verSecao(usuario, 'Capa');
    await usuario.click(paginaAtiva());
    expect(titulosDasPaginas()).toEqual(todas.filter((titulo) => titulo !== 'Capa'));
  });

  it('sem adicionais na proposta não há página nem seção Adicionais, em nenhum dos dois modelos (os exemplos saíram); com um adicional escolhido, elas voltam (decisão da dona de 06/10/2026)', async () => {
    prepararApi();
    // Modelo 02 (id modelo-01): nem a página, nem a seção, nem os textos de exemplo gravados numa proposta de antes
    const semNada = abrirEditor(
      almoco([{ tipo: 'definirTextoProposta', chave: 'adicionais.exemplo.1.titulo', valor: 'Mesa de queijos' }]),
      comApp(<EtapaFinalizar abaInicial="textos" />),
    );
    expect(titulosDasPaginas()).toEqual(['Capa', 'História', 'Saudação', 'O evento', 'Cardápio 1', 'Investimento', 'Sobre nós']);
    expect(within(paginasDosTextos()).queryByRole('button', { name: 'Adicionais' })).not.toBeInTheDocument();
    expect(document.getElementById('secao-adicionais')).toBeNull();
    expect(screen.queryByText(/^Este cardápio não tem adicionais marcados/)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /^Adicional \d$/ })).not.toBeInTheDocument();
    for (const titulo of titulosDasPaginas()) {
      await verPagina(semNada.usuario, titulo ?? '');
      expect(previa().textContent, titulo ?? '').not.toMatch(/Ilha gastronômica|Bar de coquetéis|Mesa de queijos|R\$ 000/);
    }
    semNada.unmount();

    // Modelo 03 (escuro, id modelo-02): a página é só "Investimento", com um painel, e não há a seção
    const escuro = abrirEditor(almoco([{ tipo: 'escolherTemplate', templateId: 'modelo-02', buffet: BUFFET_PADRAO }], false), comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(titulosDasPaginas()).toContain('Investimento');
    expect(titulosDasPaginas()).not.toContain('Investimento e adicionais');
    expect(within(paginasDosTextos()).queryByRole('button', { name: 'Adicionais' })).not.toBeInTheDocument();
    await verPagina(escuro.usuario, 'Investimento');
    expect(previa().querySelectorAll('.m02-painel')).toHaveLength(1);
    expect(previa().textContent).not.toMatch(/Bar de coquetéis|R\$ 000/);
    escuro.unmount();

    // Com um adicional escolhido, a página e a seção voltam, só com ele
    const { usuario } = abrirEditor(almoco([COM_PAELLA]), comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(titulosDasPaginas()).toEqual(['Capa', 'História', 'Saudação', 'O evento', 'Cardápio 1', 'Investimento', 'Adicionais', 'Sobre nós']);
    await verSecao(usuario, 'Adicionais');
    const secao = within(painel('Textos e fotos')).getByRole('region', { name: 'Adicionais' });
    expect(within(secao).getByRole('textbox', { name: 'Abertura' })).toHaveValue(BUFFET_PADRAO.textoAdicionais);
    expect(within(secao).getByRole('group', { name: 'Paella espanhola' })).toBeInTheDocument();
    expect(within(secao).queryByRole('group', { name: /^Adicional \d$/ })).not.toBeInTheDocument();
    expect(screen.getByText(/ · Adicionais$/)).toBeInTheDocument();
    expect(previa()).toHaveTextContent('Paella espanhola');
    expect(previa().textContent).not.toMatch(/Ilha gastronômica|Bar de coquetéis|R\$ 000/);
    expect(previa().innerHTML).not.toMatch(/ff3131|255, 49, 49/i);
  });

  it('com adicionais no cardápio, a seção Adicionais mostra os do cardápio, sem os de exemplo; no modelo sem página de adicionais, a seção não existe', async () => {
    prepararApi();
    const comAdicional: Comando[] = [
      { tipo: 'adicionarSecao', blocoId: 'aj-ilha-gastronomica' },
      { tipo: 'marcarAdicional', secaoId: 'id-8', adicional: true },
    ];
    const doCardapio = abrirEditor(almoco(comAdicional), comApp(<EtapaFinalizar abaInicial="textos" />));
    await verSecao(doCardapio.usuario, 'Adicionais');
    const secao = within(painel('Textos e fotos')).getByRole('region', { name: 'Adicionais' });
    expect(within(secao).queryByText(/^Este cardápio não tem adicionais marcados/)).not.toBeInTheDocument();
    expect(within(secao).queryByRole('group', { name: 'Adicional 1' })).not.toBeInTheDocument();
    expect(within(secao).getAllByRole('textbox', { name: 'Abertura' })).toHaveLength(1);
    expect(secao.querySelector('[id^="campo-adicionais.exemplo"]')).toBeNull();
    expect(within(previa()).queryByText('Bar de coquetéis')).not.toBeInTheDocument();
    doCardapio.unmount();

    // O Modelo 04 (horizontal) não tem página de adicionais nem exemplo: sem a seção
    abrirEditor(almoco([{ tipo: 'escolherTemplate', templateId: 'modelo-03', buffet: BUFFET_PADRAO }], false), comApp(<EtapaFinalizar abaInicial="textos" />));
    expect(within(paginasDosTextos()).queryByRole('button', { name: 'Adicionais' })).not.toBeInTheDocument();
    expect(document.getElementById('secao-adicionais')).toBeNull();
  });

  it('no Modelo 03 (escuro), com um adicional escolhido, a seção Adicionais mostra só ele, e o que se digita muda o painel de baixo', async () => {
    prepararApi();
    const { usuario, cardapioAtual } = abrirEditor(
      almoco([{ tipo: 'escolherTemplate', templateId: 'modelo-02', buffet: BUFFET_PADRAO }, COM_PAELLA], false),
      comApp(<EtapaFinalizar abaInicial="textos" />),
    );
    // Neste modelo os adicionais ficam no painel de baixo da página do investimento
    await verPagina(usuario, 'Investimento e adicionais');
    await verSecao(usuario, 'Adicionais');
    const secao = within(painel('Textos e fotos')).getByRole('region', { name: 'Adicionais' });
    expect(secao.querySelector('h2')).toHaveTextContent(`Página ${titulosDasPaginas().indexOf('Investimento e adicionais') + 1}`);
    expect(within(secao).queryByRole('group', { name: /^Adicional \d$/ })).not.toBeInTheDocument();
    const grupo = within(secao).getByRole('group', { name: 'Paella espanhola' });
    expect(previa().querySelectorAll('.m02-painel')).toHaveLength(2);
    expect(previa()).toHaveTextContent('Paella espanhola');
    expect(previa().textContent).not.toMatch(/Bar de coquetéis|R\$ 000/);
    const descricao = within(grupo).getByRole('textbox', { name: 'Descrição' });
    await usuario.type(descricao, 'Paella feita na frente dos convidados.');
    await usuario.tab();
    expect(cardapioAtual()?.proposta.adicionais['estacao-paella']).toEqual({ descricao: 'Paella feita na frente dos convidados.' });
    expect(previa().querySelector('[data-campo="adicional.estacao-paella.descricao"]')).toHaveTextContent('Paella feita na frente dos convidados.');
    expect(previa().innerHTML).not.toMatch(/ff3131|255, 49, 49/i);
  });

  it('o adicional do banco escolhido na proposta (pedido de 02/10/2026) entra na seção Adicionais, com a descrição editável e a foto dele, e na prévia, com o título e o preço', async () => {
    prepararApi();
    const PAELLA = ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === 'estacao-paella') as (typeof ADICIONAIS_DAS_PLANILHAS)[number];
    const { usuario, cardapioAtual } = abrirEditor(almoco([{ tipo: 'escolherAdicional', adicional: PAELLA, usar: true }]), comApp(<EtapaFinalizar abaInicial="textos" />));
    await verSecao(usuario, 'Adicionais');
    const secao = within(painel('Textos e fotos')).getByRole('region', { name: 'Adicionais' });
    // Com um adicional, os de exemplo do modelo saem
    expect(within(secao).queryByRole('group', { name: /^Adicional d$/ })).not.toBeInTheDocument();
    expect(within(secao).getByRole('textbox', { name: 'Abertura' })).toBeInTheDocument();
    const grupo = within(secao).getByRole('group', { name: 'Paella espanhola' });
    const descricao = within(grupo).getByRole('textbox', { name: 'Descrição' });
    expect(descricao).toHaveValue('');
    // O preço por pessoa sai da conta da planilha para os 100 convidados deste cardápio (R$ 41,98)
    expect(within(grupo).getByRole('textbox', { name: 'Preço por pessoa' })).toHaveValue(formatarDinheiro(valorPorConvidado(PAELLA, 100)));
    expect(within(grupo).getByRole('textbox', { name: 'Preço por pessoa' })).toHaveValue(formatarDinheiro(41.98));
    // A foto dele fica junto das fotos da página, com o nome dele
    const fotos = within(painel('Textos e fotos')).getByRole('group', { name: 'Fotos: Adicionais' });
    expect(within(fotos).getByLabelText(/^(Enviar|Trocar) foto: Paella espanhola$/)).toBeInTheDocument();
    expect(fotos).toHaveTextContent(/0 de 1 enviadas/);

    // Na prévia, a página Adicionais mostra o título, a descrição da planilha e o preço por pessoa
    await verPagina(usuario, 'Adicionais');
    expect(previa()).toHaveTextContent('Paella espanhola');
    expect(previa().querySelector('[data-campo="adicional.estacao-paella.descricao"]')).toHaveTextContent(PAELLA.descricao);
    expect(previa().querySelector('[data-campo="adicional.estacao-paella.porPessoa"]')).toHaveTextContent('R$ 41,98 por pessoa');
    expect(within(previa()).queryByText('Ilha gastronômica')).not.toBeInTheDocument();

    // A descrição escrita aqui vale só nesta proposta e aparece na prévia no lugar da descrição da planilha
    await usuario.type(descricao, 'Paella feita na frente dos convidados.');
    await usuario.tab();
    expect(cardapioAtual()?.proposta.adicionais['estacao-paella']).toEqual({ descricao: 'Paella feita na frente dos convidados.' });
    expect(previa().querySelector('[data-campo="adicional.estacao-paella.descricao"]')).toHaveTextContent('Paella feita na frente dos convidados.');
    expect(cardapioAtual()?.adicionaisEscolhidos).toEqual([PAELLA]);
  });

  it('a prévia tem a lupa: aumenta, diminui e volta à página inteira', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar />));
    const lupa = screen.getByRole('group', { name: 'Lupa' });
    const tamanho = () => within(lupa).getByRole('button', { name: /^Tamanho da página: / });
    expect(tamanho()).toHaveTextContent('100%');
    expect(previa()).toHaveAttribute('data-lupa', '1');

    await usuario.click(within(lupa).getByRole('button', { name: 'Aumentar a página' }));
    expect(tamanho()).toHaveTextContent('125%');
    await usuario.click(within(lupa).getByRole('button', { name: 'Aumentar a página' }));
    expect(tamanho()).toHaveTextContent('150%');
    expect(previa()).toHaveAttribute('data-lupa', '1.5');
    // A página aumentada continua levando ao campo
    expect(previa().querySelector('[data-campo="capa.frase"]')).not.toBeNull();

    await usuario.click(tamanho());
    expect(tamanho()).toHaveTextContent('100%');
    await usuario.click(within(lupa).getByRole('button', { name: 'Diminuir a página' }));
    await usuario.click(within(lupa).getByRole('button', { name: 'Diminuir a página' }));
    expect(tamanho()).toHaveTextContent('50%');
    expect(within(lupa).getByRole('button', { name: 'Diminuir a página' })).toBeDisabled();
    expect(within(lupa).getByRole('button', { name: 'Aumentar a página' })).toBeEnabled();
  });

  it('a prévia mostra uma página por vez, com o número e o nome dela', async () => {
    const { usuario } = abrirEditor(almoco(), comApp(<EtapaFinalizar abaInicial="textos" />));
    const titulos = titulosDasPaginas();
    expect(titulos.slice(0, 4)).toEqual(['Capa', 'História', 'Saudação', 'O evento']);
    expect(screen.getByText(`Página 1 de ${titulos.length} · Capa`)).toBeInTheDocument();
    expect(previa().querySelector('[data-campo="capa.frase"]')).not.toBeNull();
    expect(previa().querySelector('[data-campo="saudacao"]')).toBeNull();
    expect(within(paginasDaPrevia()).getByRole('button', { name: 'Página anterior' })).toBeDisabled();

    await usuario.click(within(paginasDaPrevia()).getByRole('button', { name: 'Próxima página' }));
    expect(screen.getByText(`Página 2 de ${titulos.length} · História`)).toBeInTheDocument();
    await verPagina(usuario, 'Saudação');
    expect(within(paginasDaPrevia()).getByRole('button', { name: 'Página 3: Saudação' })).toHaveAttribute('aria-current', 'page');
    expect(previa().querySelector('[data-campo="saudacao"]')).not.toBeNull();

    await verPagina(usuario, titulos[titulos.length - 1] as string);
    expect(within(paginasDaPrevia()).getByRole('button', { name: 'Próxima página' })).toBeDisabled();
  });

});

describe('hojeNoComputador', () => {
  it('usa a data do relógio do computador', () => {
    expect(hojeNoComputador(new Date(2026, 8, 21, 23, 30))).toBe('2026-09-21');
  });
});
