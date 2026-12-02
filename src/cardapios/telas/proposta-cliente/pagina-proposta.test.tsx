import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within, configure } from '@testing-library/react'; // MUDANÇA NO REGRA+: fireEvent (abrir a InfoDica)
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirEditor } from '../testes-apoio/editor-apoio';
import { abrirApp, passoAberto, prepararApi } from '../testes-apoio/telas-apoio'; // MUDANÇA NO REGRA+: passoAberto
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { ADICIONAIS_DAS_PLANILHAS, contaDoAdicional, type ServicoAdicional } from '@/cardapios/nucleo/adicionais';
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import { copiarParaCliente } from '@/cardapios/nucleo/copia-para-cliente';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { FALTA_O_NOME_DO_CLIENTE } from '../proposta/proposta';
import { CONVIDADOS_OBRIGATORIOS, HORARIOS_OBRIGATORIOS } from './dados-do-cliente';
import { FALTAM_OS_CONVIDADOS } from './pagina-proposta';
import { PassoAdicionais } from './passo-adicionais';
import { PassoResumo } from './passo-resumo';

/** Um cardápio pronto (almoço com uma salada e o modelo escolhido) e a proposta de um cliente feita dele. */
// MUDANÇA NO REGRA+ (parte 3, Task 5): o "i" chega ao cabeçalho um render depois da tela; sob carga o 1 s padrão do findBy não basta
configure({ asyncUtilTimeout: 5000 });
const pronto = (comModelo = true) =>
  cardapioDeTeste(
    [
      ...ALMOCO_TIPO_2,
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
      ...(comModelo ? [{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO } as const] : []),
    ],
    { id: 'festa', nome: 'Festa de 15 anos' },
  );
/** A proposta como "Usar para um cliente" a cria: sem os dados do cliente e sem o número de convidados. */
const proposta = (comModelo = true) => copiarParaCliente(pronto(comModelo), { id: 'p1', agora: '2026-09-20T15:00:00.000Z' });
/**
 * A proposta com o número de convidados e os dois horários (obrigatórios desde 06/10/2026), ainda sem o nome do
 * cliente (continua com o passo Cliente, mas pode seguir para os outros).
 */
const comConvidados = (comModelo = true): Cardapio => ({ ...proposta(comModelo), convidados: 100, evento: { horario: '19:30', horarioFim: '23:00' } });
/** A proposta com os convidados, mas sem horário nenhum: não passa do passo Cliente. */
const semHorarios = (comModelo = true): Cardapio => ({ ...comConvidados(comModelo), evento: {} });
/** A proposta que já tem o cliente, os convidados e os horários (abre sem o passo Cliente). */
const comCliente = (comModelo = true): Cardapio => ({
  ...comConvidados(comModelo),
  nome: 'Festa de 15 anos — Ana Souza',
  evento: { cliente: 'Ana Souza', horario: '19:30', horarioFim: '23:00' },
});
// MUDANÇA NO REGRA+: o texto de apoio do título não fica solto na tela: vive na InfoDica (o "i"), que abre ao clicar.
const abrirDica = (titulo: string) => {
  const botao = screen.getByRole('button', { name: `Sobre ${titulo}` });
  if (botao.getAttribute('aria-expanded') !== 'true') fireEvent.click(botao);
};
const passos = () => screen.getByRole('navigation', { name: 'Passos da proposta' });
const nomesDosPassos = () =>
  within(passos())
    .getAllByRole('button')
    .map((botao) => botao.textContent);
/** O estado do salvamento, no topo da tela (os avisos de informação também são "status"). */
const estado = () => screen.getAllByRole('status')[0];
const pedidosDeGravacao =(pedidos: string[]) => pedidos.filter((pedido) => pedido.startsWith('PUT /api/cardapios/'));
/** A planilha do passo Cardápio (uma tabela só). */
const planilha = () => screen.getAllByRole('table')[0];
/** Os valores de um item na planilha: quantidade, unidade, valor unitário e valor total. */
const valoresDe = (item: string) =>
  ['Quantidade', 'Unidade', 'Preço unitário', 'Total'].map((campo) => (within(planilha()).getByRole('textbox', { name: `${campo} de ${item}` }) as HTMLInputElement).value);
const MOTIVO_DO_EMAIL = 'Digite um e-mail válido, como nome@email.com';

describe('tela curta da proposta de um cliente', () => {
  it('proposta nova, passo 1: os cinco passos, com o cliente primeiro; os dados do cliente; o nome da proposta acompanha o cliente', async () => {
    const api = prepararApi([pronto(), proposta()]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    expect(await screen.findByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(nomesDosPassos()).toEqual(['1. Cliente', '2. Cardápio', '3. Adicionais', '4. Resumo', '5. Visual e PDF']);
    expect(within(passos()).getByRole('button', { name: '1. Cliente' })).toHaveAttribute('aria-current', 'step');
    for (const campo of ['Cliente', 'Telefone', 'E-mail', 'Tipo de evento', 'Local', 'Cidade', 'Convidados']) {
      expect(screen.getByRole('textbox', { name: campo })).toBeInTheDocument();
    }
    abrirDica('Dados do cliente'); // MUDANÇA NO REGRA+
    expect(screen.getByText('Os dados do cliente e do evento. Os horários do evento e o número de convidados são obrigatórios.')).toBeInTheDocument();
    expect(screen.getByLabelText('Data')).toHaveAttribute('type', 'date');
    // Os dois horários, de início e final, lado a lado (pedido da dona de 06/10/2026); o campo "Horário" de antes mudou de nome
    expect(screen.queryByRole('textbox', { name: 'Horário' })).not.toBeInTheDocument();
    const horarios = screen.getByRole('group', { name: 'Horário do evento' });
    expect(within(horarios).getByRole('textbox', { name: 'Horário de início' })).toHaveAttribute('placeholder', 'Ex.: 19:30');
    expect(within(horarios).getByRole('textbox', { name: 'Horário final' })).toHaveAttribute('placeholder', 'Ex.: 23:00');
    expect(within(horarios).getByRole('textbox', { name: 'Horário final' })).toHaveAttribute('id', 'campo-evento.horarioFim');
    expect(within(horarios).getByRole('textbox', { name: 'Horário final' })).toHaveAttribute('inputmode', 'numeric');
    expect(screen.queryByText(HORARIOS_OBRIGATORIOS)).not.toBeInTheDocument();
    // O número de convidados não vem do cardápio pronto: começa vazio; o rótulo diz que é obrigatório
    expect(screen.getByRole('textbox', { name: 'Convidados' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Convidados' }).closest('label')).toHaveTextContent(/^Número de convidados \*$/);
    expect(screen.queryByText('Convidados (para simular)')).not.toBeInTheDocument();
    expect(screen.queryByText(CONVIDADOS_OBRIGATORIOS)).not.toBeInTheDocument();
    // Primeiro passo: sem "Voltar"
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeInTheDocument();
    // O salvamento é automático: não há botão "Salvar"
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();

    await usuario.type(screen.getByRole('textbox', { name: 'Cliente' }), 'Ana Souza');
    await usuario.tab();
    expect(screen.getByText('Festa de 15 anos — Ana Souza', { selector: 'p' })).toBeInTheDocument();
    await usuario.type(screen.getByRole('textbox', { name: 'Convidados' }), '250');
    await usuario.tab();

    await waitFor(() => expect(api.cardapios.get('p1')).toMatchObject({ nome: 'Festa de 15 anos — Ana Souza', convidados: 250, evento: { cliente: 'Ana Souza' } }), {
      timeout: 3_000,
    });
    // O cardápio pronto não muda
    expect(api.cardapios.get('festa')).toMatchObject({ nome: 'Festa de 15 anos', convidados: 100, evento: {} });
  });

  it('sem o número de convidados, a proposta não passa do passo Cliente: "Continuar" e os passos 2 a 5 avisam, e o campo fica em destaque', async () => {
    prepararApi([pronto(), proposta()]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    expect(await screen.findByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(FALTAM_OS_CONVIDADOS).toBe('Informe a quantidade de convidados para continuar.');
    expect(CONVIDADOS_OBRIGATORIOS).toBe('O número de convidados é obrigatório.');
    const rotuloDosConvidados = () => screen.getByRole('textbox', { name: 'Convidados' }).closest('label') as HTMLElement;
    // Ao entrar, nada é cobrado
    expect(screen.queryByText(FALTAM_OS_CONVIDADOS)).not.toBeInTheDocument();
    expect(screen.queryByText(CONVIDADOS_OBRIGATORIOS)).not.toBeInTheDocument();
    expect(rotuloDosConvidados().className).not.toContain('border-destructive');
    await usuario.type(screen.getByRole('textbox', { name: 'Cliente' }), 'Ana Souza');
    await usuario.tab();
    // Os horários também são obrigatórios (06/10/2026): preenchidos aqui, para este teste cobrar só os convidados
    await usuario.type(screen.getByRole('textbox', { name: 'Horário de início' }), '1930');
    await usuario.tab();
    await usuario.type(screen.getByRole('textbox', { name: 'Horário final' }), '2300');
    await usuario.tab();

    for (const botao of ['Continuar', '2. Cardápio', '3. Adicionais', '4. Resumo', '5. Visual e PDF']) {
      await usuario.click(screen.getByRole('button', { name: botao }));
      expect(screen.getByText(FALTAM_OS_CONVIDADOS)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
      expect(within(passos()).getByRole('button', { name: '1. Cliente' })).toHaveAttribute('aria-current', 'step');
      // O campo fica em destaque, com o motivo junto dele
      const motivo = screen.getByText(CONVIDADOS_OBRIGATORIOS);
      expect(motivo).toHaveAttribute('role', 'alert');
      expect(rotuloDosConvidados().parentElement).toContainElement(motivo);
      expect(rotuloDosConvidados().className).toContain('border-destructive');
    }

    // Com o número, os avisos saem e a proposta segue
    await usuario.type(screen.getByRole('textbox', { name: 'Convidados' }), '80');
    await usuario.tab();
    expect(screen.queryByText(FALTAM_OS_CONVIDADOS)).not.toBeInTheDocument();
    expect(screen.queryByText(CONVIDADOS_OBRIGATORIOS)).not.toBeInTheDocument();
    expect(rotuloDosConvidados().className).not.toContain('border-destructive');
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('button', { name: 'Sobre Cardápio da proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '2. Cardápio' })).toHaveAttribute('aria-current', 'step');
    // O número de convidados fica no passo Cardápio também (pedido de 02/10/2026), com o mesmo valor
    expect(screen.getByRole('textbox', { name: 'Convidados' })).toHaveValue('80');
    expect(screen.getByRole('textbox', { name: 'Convidados' }).closest('label')).toHaveTextContent(/^Número de convidados \*$/);
    // Preencher o cliente não tira o passo Cliente da proposta aberta
    expect(nomesDosPassos()).toEqual(['1. Cliente', '2. Cardápio', '3. Adicionais', '4. Resumo', '5. Visual e PDF']);
    await usuario.click(within(passos()).getByRole('button', { name: '5. Visual e PDF' }));
    expect(await screen.findByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
  });

  it('o telefone do cliente só aceita números e ganha o formato sozinho', async () => {
    const api = prepararApi([pronto(), proposta()]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    const telefone = await screen.findByRole('textbox', { name: 'Telefone' });
    await usuario.type(telefone, '11abc987654321999');
    expect(telefone).toHaveValue('(11) 98765-4321');
    await usuario.tab();
    await waitFor(() => expect(api.cardapios.get('p1')?.evento.telefone).toBe('(11) 98765-4321'), { timeout: 3_000 });
  });

  it('o e-mail do cliente só é gravado quando é válido: o inválido mostra o motivo e, ao sair do campo, volta o de antes', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    const email = await screen.findByRole('textbox', { name: 'E-mail' });
    expect(email).toHaveAttribute('placeholder', 'nome@email.com');
    expect(email).toHaveAttribute('inputmode', 'email');
    expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();

    // Cada texto inválido mostra o motivo, não entra na proposta e some do campo ao sair dele
    for (const invalido of ['nomeemail.com', 'nome@', '@email.com', 'nome email.com']) {
      await usuario.type(email, invalido);
      expect(email).toHaveValue(invalido);
      expect(email).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByRole('alert')).toHaveTextContent(MOTIVO_DO_EMAIL);
      await usuario.tab();
      expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();
      expect(email).toHaveValue('');
      expect(email).toHaveAttribute('aria-invalid', 'false');
    }

    // O válido é gravado
    await usuario.type(email, 'ana@email.com');
    expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();
    await usuario.tab();
    expect(email).toHaveValue('ana@email.com');
    await waitFor(() => expect(api.cardapios.get('p1')?.evento.email).toBe('ana@email.com'), { timeout: 3_000 });

    // Estragar o e-mail gravado não muda a proposta: ao sair do campo, volta o de antes
    await usuario.type(email, ' errado');
    expect(screen.getByRole('alert')).toHaveTextContent(MOTIVO_DO_EMAIL);
    await usuario.tab();
    expect(email).toHaveValue('ana@email.com');
    await usuario.clear(email);
    await usuario.type(email, 'ana.email.com');
    expect(screen.getByRole('alert')).toHaveTextContent(MOTIVO_DO_EMAIL);
    await usuario.tab();
    expect(email).toHaveValue('ana@email.com');
    expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();

    // Vazio é aceito
    await usuario.clear(email);
    expect(screen.queryByText(MOTIVO_DO_EMAIL)).not.toBeInTheDocument();
    await usuario.tab();
    expect(email).toHaveValue('');
    await waitFor(() => expect(api.cardapios.get('p1')?.evento.email ?? '').toBe(''), { timeout: 3_000 });
    // Em nenhum momento foi gravado um e-mail inválido
    expect(screen.queryByText(/^Não foi possível salvar/)).not.toBeInTheDocument();
  }, 20_000);

  it('sem os dois horários, a proposta não passa do passo Cliente (pedido da dona de 06/10/2026): avisa, marca os campos vazios e segue só com os dois', async () => {
    const api = prepararApi([pronto(), semHorarios()]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    expect(await screen.findByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(HORARIOS_OBRIGATORIOS).toBe('O horário de início e o horário final são obrigatórios.');
    const horarios = () => screen.getByRole('group', { name: 'Horário do evento' });
    const inicio = () => within(horarios()).getByRole('textbox', { name: 'Horário de início' });
    const fim = () => within(horarios()).getByRole('textbox', { name: 'Horário final' });
    // Ao entrar, nada é cobrado
    expect(screen.queryByText(HORARIOS_OBRIGATORIOS)).not.toBeInTheDocument();
    expect(screen.queryByText('Obrigatório')).not.toBeInTheDocument();

    // Com os convidados mas sem horário nenhum: "Continuar" e os passos avisam, e os dois campos ficam marcados
    for (const botao of ['Continuar', '2. Cardápio', '5. Visual e PDF']) {
      await usuario.click(screen.getByRole('button', { name: botao }));
      expect(screen.getByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
      expect(within(passos()).getByRole('button', { name: '1. Cliente' })).toHaveAttribute('aria-current', 'step');
      // O aviso no topo e o motivo junto dos campos
      expect(screen.getAllByText(HORARIOS_OBRIGATORIOS)).toHaveLength(2);
      const motivo = within(horarios()).getByText(HORARIOS_OBRIGATORIOS);
      expect(motivo).toHaveAttribute('role', 'alert');
      expect(screen.getAllByText('Obrigatório')).toHaveLength(2);
      // Os convidados não são cobrados: já estão
      expect(screen.queryByText(FALTAM_OS_CONVIDADOS)).not.toBeInTheDocument();
    }

    // Só o início: ainda não passa, e só o campo vazio fica marcado
    await usuario.type(inicio(), '1930');
    expect(inicio()).toHaveValue('19:30');
    await usuario.tab();
    await waitFor(() => expect(api.cardapios.get('p1')?.evento.horario).toBe('19:30'), { timeout: 3_000 });
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.getAllByText(HORARIOS_OBRIGATORIOS)).toHaveLength(2);
    expect(screen.getAllByText('Obrigatório')).toHaveLength(1);
    // A dica fica no campo do horário final (depois dele e do campo de início, na ordem da tela)
    expect(fim().compareDocumentPosition(screen.getByText('Obrigatório')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Com o final, os avisos saem e a proposta segue
    await usuario.type(fim(), '2300');
    expect(fim()).toHaveValue('23:00');
    await usuario.tab();
    await waitFor(() => expect(api.cardapios.get('p1')?.evento.horarioFim).toBe('23:00'), { timeout: 3_000 });
    expect(screen.queryByText(HORARIOS_OBRIGATORIOS)).not.toBeInTheDocument();
    expect(screen.queryByText('Obrigatório')).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('button', { name: 'Sobre Cardápio da proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '2. Cardápio' })).toHaveAttribute('aria-current', 'step');
  }, 20_000);

  it('sem os dois horários, o endereço que pede outro passo (?passo=3) abre mesmo assim no passo Cliente, como sem os convidados (06/10/2026)', async () => {
    prepararApi([pronto(), semHorarios()]);
    const semEles = abrirApp(caminhos.proposta('p1') + '?passo=3');
    expect(await screen.findByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '1. Cliente' })).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByRole('button', { name: 'Sobre Adicionais' })).not.toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    semEles.unmount();
    // Com os dois horários (e os convidados), o mesmo endereço abre no passo pedido
    prepararApi([pronto(), comConvidados()]);
    abrirApp(caminhos.proposta('p1') + '?passo=3');
    expect(await screen.findByRole('button', { name: 'Sobre Adicionais' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '3. Adicionais' })).toHaveAttribute('aria-current', 'step');
  });

  it('o horário de início é digitado só com os números e já aparece como 12:34; só grava horário válido', async () => {
    const api = prepararApi([pronto(), semHorarios()]);
    const primeira = abrirApp(caminhos.proposta('p1'));
    const horario = await screen.findByRole('textbox', { name: 'Horário de início' });
    expect(horario).toHaveAttribute('id', 'campo-evento.horario');
    expect(horario).toHaveAttribute('inputmode', 'numeric');
    expect(horario).toHaveAttribute('placeholder', 'Ex.: 19:30');
    expect(horario).toHaveValue('');
    expect(screen.queryByText('Digite um horário válido, como 19:30')).not.toBeInTheDocument();

    // Incompleto ("12:6"): avisa, não grava e, ao sair do campo, volta o de antes (vazio)
    await primeira.usuario.type(horario, '126');
    expect(horario).toHaveValue('12:6');
    expect(horario).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Digite um horário válido, como 19:30');
    await primeira.usuario.tab();
    expect(horario).toHaveValue('');
    expect(screen.queryByText('Digite um horário válido, como 19:30')).not.toBeInTheDocument();
    expect(api.cardapios.get('p1')?.evento.horario).toBeUndefined();

    // Letras saem, os dois pontos entram sozinhos e o que passa de 4 números é cortado
    await primeira.usuario.type(horario, '19h3099');
    expect(horario).toHaveValue('19:30');
    await primeira.usuario.tab();
    await waitFor(() => expect(api.cardapios.get('p1')?.evento.horario).toBe('19:30'), { timeout: 3_000 });

    // Horário que não existe: avisa, não grava e, ao sair do campo, volta o de antes
    await primeira.usuario.clear(horario);
    await primeira.usuario.type(horario, '2575');
    expect(horario).toHaveValue('25:75');
    expect(screen.getByText('Digite um horário válido, como 19:30')).toBeInTheDocument();
    await primeira.usuario.tab();
    expect(horario).toHaveValue('19:30');
    expect(screen.queryByText('Digite um horário válido, como 19:30')).not.toBeInTheDocument();
    expect(api.cardapios.get('p1')?.evento.horario).toBe('19:30');
    primeira.unmount();

    abrirApp(caminhos.proposta('p1'));
    expect(await screen.findByRole('textbox', { name: 'Horário de início' })).toHaveValue('19:30');
  }, 20_000);

  it('o horário de início pode ficar vazio, e um horário escrito antes em texto aparece no campo até digitarem outro', async () => {
    const api = prepararApi([pronto(), { ...comConvidados(), evento: { horario: '19h às 23h' } }]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    const horario = await screen.findByRole('textbox', { name: 'Horário de início' });
    expect(horario).toHaveValue('19h às 23h');
    expect(screen.queryByText('Digite um horário válido, como 19:30')).not.toBeInTheDocument();
    // Só passar pelo campo não muda o que está guardado
    await usuario.click(horario);
    await usuario.tab();
    expect(horario).toHaveValue('19h às 23h');
    expect(api.cardapios.get('p1')?.evento.horario).toBe('19h às 23h');

    await usuario.clear(horario);
    await usuario.type(horario, '2359');
    expect(horario).toHaveValue('23:59');
    await usuario.tab();
    await waitFor(() => expect(api.cardapios.get('p1')?.evento.horario).toBe('23:59'), { timeout: 3_000 });

    // Vazio é aceito
    await usuario.clear(horario);
    expect(screen.queryByText('Digite um horário válido, como 19:30')).not.toBeInTheDocument();
    await usuario.tab();
    expect(horario).toHaveValue('');
    await waitFor(() => expect(api.cardapios.get('p1')?.evento.horario).toBeUndefined(), { timeout: 3_000 });
  }, 20_000);

  it('a proposta que já tem o cliente e os convidados abre sem o passo Cliente', async () => {
    prepararApi([pronto(), comCliente()]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    expect(await screen.findByRole('button', { name: 'Sobre Cardápio da proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(nomesDosPassos()).toEqual(['1. Cardápio', '2. Adicionais', '3. Resumo', '4. Visual e PDF']);
    expect(within(passos()).getByRole('button', { name: '1. Cardápio' })).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByRole('button', { name: 'Sobre Dados do cliente' })).not.toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.queryByRole('textbox', { name: 'Cliente' })).not.toBeInTheDocument();
    // Primeiro passo: sem "Voltar"
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    // O passo Adicionais (pedido de 02/10/2026) fica entre o Cardápio e o Visual e PDF
    expect(screen.getByRole('button', { name: 'Sobre Adicionais' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '2. Adicionais' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument();
    // O passo Resumo (pedido de 05/10/2026) fica entre os Adicionais e o Visual e PDF
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('button', { name: 'Sobre Resumo do evento' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '3. Resumo' })).toHaveAttribute('aria-current', 'step');
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '4. Visual e PDF' })).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
    // Os dados do cliente não se pedem de novo
    await usuario.click(within(screen.getByRole('navigation', { name: 'Páginas dos textos' })).getByRole('button', { name: 'O evento' }));
    expect(
      screen.getByText('Os dados do cliente e o número de convidados já foram preenchidos. Para mudar, use "Alterar dados do cliente", na lista das propostas.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Cliente' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Tipo de recepção' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Cerimonial' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Linha de data' })).toBeInTheDocument();
  });

  it('"Alterar dados do cliente" (?dados=cliente) mostra o formulário fora do passo a passo; "Pronto" salva e volta às propostas', async () => {
    const api = prepararApi([pronto(), comCliente()]);
    const { usuario, endereco } = abrirApp(caminhos.proposta('p1') + '?dados=cliente');
    expect(await screen.findByRole('button', { name: 'Sobre Alterar dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.queryByRole('navigation', { name: 'Passos da proposta' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Ana Souza');
    expect(screen.getByRole('textbox', { name: 'Convidados' })).toHaveValue('100');
    for (const campo of ['Telefone', 'E-mail', 'Tipo de evento', 'Local', 'Cidade']) {
      expect(screen.getByRole('textbox', { name: campo })).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Data')).toHaveAttribute('type', 'date');
    expect(screen.getByRole('textbox', { name: 'Horário de início' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Convidados' }).closest('label')).toHaveTextContent(/^Número de convidados \*$/);
    expect(screen.getByRole('link', { name: 'Pronto' })).toHaveAttribute('href', caminhos.inicio + '?aba=propostas');
    expect(screen.getByRole('link', { name: 'Abrir a proposta' })).toHaveAttribute('href', caminhos.proposta('p1'));

    await usuario.type(screen.getByRole('textbox', { name: 'Cidade' }), 'Campinas');
    await usuario.tab();
    const convidados = screen.getByRole('textbox', { name: 'Convidados' });
    await usuario.clear(convidados);
    await usuario.type(convidados, '250');
    await usuario.tab();
    await usuario.click(screen.getByRole('link', { name: 'Pronto' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Propostas de clientes (1)' })).toHaveAttribute('aria-selected', 'true');
    expect(api.cardapios.get('p1')).toMatchObject({ convidados: 250, evento: { cliente: 'Ana Souza', cidade: 'Campinas' } });
  });

  it('passo Cardápio: o nome da proposta e a mesma planilha do passo 4, com os valores só para ver; só se trocam os itens', async () => {
    prepararApi([pronto(), comConvidados()]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    await usuario.click(await screen.findByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('button', { name: 'Sobre Cardápio da proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '2. Cardápio' })).toHaveAttribute('aria-current', 'step');
    abrirDica('Cardápio da proposta'); // MUDANÇA NO REGRA+
    expect(screen.getByText('Se precisar, troque um item só para este cliente.')).toBeInTheDocument();
    expect(screen.queryByText(/Feita de/)).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nome da proposta' })).toHaveValue('Festa de 15 anos — novo cliente');

    // Uma tabela só, a da Planilha: sem cartões por página nem uma tabela por página
    // A planilha dos itens primeiro; depois, como no passo 4, a equipe, os outros custos e o resumo
    expect(screen.getAllByRole('table')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Equipe' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Outros custos' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Resumo' })).toBeInTheDocument();
    const tabela = planilha();
    expect(tabela).not.toHaveAttribute('aria-label');
    expect(screen.queryByRole('table', { name: /^Itens de / })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Almoço/Jantar' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Página \d+$/)).not.toBeInTheDocument();
    expect(
      within(tabela)
        .getAllByRole('columnheader')
        .map((coluna) => coluna.textContent),
    ).toEqual(['Cálculo', 'Produto', 'Quantidade', 'Unidade', 'Valor unitário', 'Valor total', 'Trocar']);

    // As partes são linhas de grupo (só as que têm itens), com o total de cada uma
    expect(within(tabela).getByText('Entradas')).toHaveAttribute('scope', 'rowgroup');
    expect(within(tabela).queryByText('Acompanhamentos')).not.toBeInTheDocument();
    expect(within(tabela).getByText('Total de entradas').closest('tr')).toHaveTextContent('R$ 183,51');

    // O item com o produto, a quantidade, a unidade, o valor unitário e o valor total
    const salada = screen.getByRole('button', { name: 'Trocar Salada Caprese' }).closest('tr') as HTMLElement;
    expect(tabela).toContainElement(salada);
    expect(within(salada).getByRole('textbox', { name: 'Nome do item' })).toHaveValue('Salada Caprese');
    expect(valoresDe('Salada Caprese')).toEqual(['3', 'kg', '61,17', '183,51']);
    // Os valores são só para ver: todos os campos da planilha ficam desabilitados
    const campos = within(tabela).getAllByRole('textbox');
    expect(campos).toHaveLength(5);
    for (const campo of campos) {
      expect(campo).toBeDisabled();
      expect(campo.closest('fieldset')).toBeDisabled();
    }
    // O cálculo da quantidade continua à vista, também só para ver
    const calculo = screen.getByRole('button', { name: 'Como a quantidade de Salada Caprese é calculada' });
    await usuario.click(calculo);
    expect(screen.getByText('100 convidados')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Por pessoa de Salada Caprese' })).toHaveValue('1');
    expect(screen.getByRole('textbox', { name: 'Por pessoa de Salada Caprese' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Fator de correção de Salada Caprese' })).toBeDisabled();
    await usuario.click(calculo);
    expect(screen.queryByRole('textbox', { name: 'Por pessoa de Salada Caprese' })).not.toBeInTheDocument();
    // A estrutura é a do cardápio pronto: sem os botões da Estrutura nem o atalho para os 6 passos
    expect(screen.queryByRole('button', { name: 'Adicionar item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar categoria' })).not.toBeInTheDocument();
    expect(within(planilha()).queryByRole('button', { name: /^Excluir / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar o cardápio completo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Escolher o modelo' })).not.toBeInTheDocument();
  });

  it('passo Cardápio: "Trocar" abre a busca de itens, com o preço de cada opção, e troca só aquele item, só nesta proposta', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = abrirApp(caminhos.proposta('p1') + '?passo=2');
    expect(await screen.findByRole('button', { name: 'Sobre Cardápio da proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    const doPronto = structuredClone(api.cardapios.get('festa'));
    const trocar = screen.getByRole('button', { name: 'Trocar Salada Caprese' });
    const tabela = planilha;
    expect(trocar).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Trocar Salada Caprese' })).not.toBeInTheDocument();
    expect(valoresDe('Salada Caprese')).toEqual(['3', 'kg', '61,17', '183,51']);

    // A mesma busca da Estrutura, numa linha abaixo do item; clicar de novo em "Trocar" fecha
    await usuario.click(trocar);
    expect(trocar).toHaveAttribute('aria-expanded', 'true');
    const aberta = within(tabela()).getByRole('region', { name: 'Trocar Salada Caprese' });
    expect(aberta.closest('tr')).not.toBe(trocar.closest('tr'));
    expect(aberta.closest('tr')?.previousElementSibling).toBe(trocar.closest('tr'));
    await usuario.click(trocar);
    expect(screen.queryByRole('region', { name: 'Trocar Salada Caprese' })).not.toBeInTheDocument();

    await usuario.click(trocar);
    const busca = within(tabela()).getByRole('region', { name: 'Trocar Salada Caprese' });
    expect(within(busca).getByRole('list', { name: 'Com preço (da base)' })).toBeInTheDocument();
    expect(within(busca).queryByRole('button', { name: /^Adicionar: / })).not.toBeInTheDocument();
    // Cada opção mostra o preço dela
    const opcao = within(busca).getByRole('button', { name: 'Usar este: Mix de folhas' });
    expect((opcao.closest('li') as HTMLElement).textContent?.replace(/\u00a0/g, ' ')).toContain('R$ 27,53 / kg'); // MUDANÇA NO REGRA+: o espaço fixo escrito como \u00a0 (o eslint do Regra+ barra o literal)
    for (const item of within(within(busca).getByRole('list', { name: 'Com preço (da base)' })).getAllByRole('listitem')) {
      expect(item.textContent?.replace(/\u00a0/g, ' ')).toMatch(/R\$ \d[\d.]*,\d{2} \/ /); // MUDANÇA NO REGRA+: o espaço fixo escrito como \u00a0 (o eslint do Regra+ barra o literal)
    }
    await usuario.click(opcao);

    expect(screen.queryByRole('region', { name: 'Trocar Salada Caprese' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar Salada Caprese' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar Mix de folhas' })).toBeInTheDocument();
    // Os valores acompanham o item novo, e continuam só para ver
    expect(within(tabela()).getByRole('textbox', { name: 'Nome do item' })).toHaveValue('Mix de folhas');
    expect(valoresDe('Mix de folhas')).toEqual(['3', 'kg', '27,53', '82,59']);
    expect(within(tabela()).getByText('Total de entradas').closest('tr')).toHaveTextContent('R$ 82,59');
    for (const campo of within(tabela()).getAllByRole('textbox')) expect(campo).toBeDisabled();
    expect(within(planilha()).queryByRole('button', { name: /^Excluir / })).not.toBeInTheDocument();
    await waitFor(() => expect(api.cardapios.get('p1')?.secoes[0].itens.map((item) => item.produtoId)).toEqual(['aj-144']), { timeout: 3_000 });
    // O cardápio pronto não muda em nada
    expect(api.cardapios.get('festa')?.secoes[0].itens.map((item) => item.produtoId)).toEqual(['aj-141']);
    expect(api.cardapios.get('festa')).toEqual(doPronto);
    expect(pedidosDeGravacao(api.pedidos)).not.toContain('PUT /api/cardapios/festa');
  });

  it('passo Visual e PDF: só o que muda neste cliente (textos e fotos por página, e as cores), com a prévia e o PDF', async () => {
    prepararApi([pronto(), comConvidados()]);
    const { usuario } = abrirApp(caminhos.proposta('p1') + '?passo=5');
    expect(await screen.findByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    const abas = screen.getByRole('tablist', { name: 'Partes da proposta' });
    expect(within(abas).getAllByRole('tab').map((aba) => aba.textContent)).toEqual(['Textos e fotos', 'Cores']);
    expect(within(abas).getByRole('tab', { name: 'Textos e fotos' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Prévia da proposta' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Baixar PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    expect(screen.getByRole('button', { name: 'Salvar e concluir' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expandir' })).toBeInTheDocument();

    // Os textos fixos do buffet não aparecem; os do cliente, sim
    const paginas = screen.getByRole('navigation', { name: 'Páginas dos textos' });
    expect(within(paginas).queryByRole('button', { name: 'Contatos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Frase' })).not.toBeInTheDocument();
    // Sem foto enviada, o quadro da capa mostra a foto do próprio modelo: troca-se, e não há o que remover
    expect(screen.getByLabelText('Trocar foto: Foto da capa')).toBeInTheDocument();
    expect(screen.queryByLabelText('Enviar foto: Foto da capa')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument();
    await usuario.click(within(paginas).getByRole('button', { name: 'Investimento' }));
    expect(screen.getByRole('textbox', { name: 'Forma de pagamento' })).toBeInTheDocument();

    await usuario.click(within(abas).getByRole('tab', { name: 'Cores' }));
    await usuario.click(within(screen.getByRole('group', { name: 'Paletas' })).getByRole('button', { name: 'Vinho' }));
    expect(within(screen.getByRole('group', { name: 'Paletas' })).getByRole('button', { name: 'Vinho' })).toHaveAttribute('aria-pressed', 'true');
    // Último passo: sem "Continuar"
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument();
  });

  it('passo Visual e PDF sem modelo: a galeria dos layouts aparece ali mesmo; escolhido um, a edição abre sem sair da proposta', async () => {
    const api = prepararApi([pronto(false), comConvidados(false)]);
    const { usuario, endereco } = abrirApp(caminhos.proposta('p1') + '?passo=5');
    expect(await screen.findByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    abrirDica('Visual e PDF'); // MUDANÇA NO REGRA+
    expect(screen.getByText('Escolha o layout da proposta. Depois de escolher, você edita os textos, as fotos e as cores dele.')).toBeInTheDocument();
    // Os mesmos modelos do passo 5
    for (const modelo of ['Modelo 01', 'Modelo 02', 'Modelo 03', 'Modelo 04']) {
      expect(screen.getByRole('button', { name: modelo })).toHaveAttribute('aria-pressed', 'false');
    }
    expect(screen.queryByRole('button', { name: 'Escolher o modelo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar à edição' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Partes da proposta' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Baixar PDF' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Modelo 01' }));
    const abas = await screen.findByRole('tablist', { name: 'Partes da proposta' });
    expect(within(abas).getAllByRole('tab').map((aba) => aba.textContent)).toEqual(['Textos e fotos', 'Cores']);
    expect(endereco()).toBe(caminhos.proposta('p1'));
    expect(screen.getByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(await screen.findByRole('button', { name: 'Baixar PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    // "Modelo 01" é a carta (do Word)
    await waitFor(() => expect(api.cardapios.get('p1')?.proposta.templateId).toBe('modelo-carta'), { timeout: 3_000 });
    expect(endereco()).toBe(caminhos.proposta('p1'));
    // O cardápio pronto continua sem modelo
    expect(api.cardapios.get('festa')?.proposta.templateId).toBeNull();
  });

  it('passo Visual e PDF com modelo: "Trocar layout" mostra a galeria, com "Voltar à edição"; escolher outro volta à edição', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario, endereco } = abrirApp(caminhos.proposta('p1') + '?passo=5');
    expect(await screen.findByRole('tablist', { name: 'Partes da proposta' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modelo 02' })).not.toBeInTheDocument();

    await usuario.click(await screen.findByRole('button', { name: 'Trocar layout' })); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    expect(screen.queryByRole('tablist', { name: 'Partes da proposta' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modelo 02' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Modelo 01' })).toHaveAttribute('aria-pressed', 'false');
    await usuario.click(screen.getByRole('button', { name: 'Voltar à edição' }));
    expect(screen.getByRole('tablist', { name: 'Partes da proposta' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modelo 02' })).not.toBeInTheDocument();

    await usuario.click(await screen.findByRole('button', { name: 'Trocar layout' })); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    await usuario.click(screen.getByRole('button', { name: 'Modelo 03' }));
    expect(await screen.findByRole('tablist', { name: 'Partes da proposta' })).toBeInTheDocument();
    expect(endereco()).toBe(caminhos.proposta('p1'));
    await waitFor(() => expect(api.cardapios.get('p1')?.proposta.templateId).toBe('modelo-02'), { timeout: 3_000 });
  });

  it('nos 7 passos, a proposta de um cliente tem o atalho de volta à tela curta, que salva antes de ir', async () => {
    const api = prepararApi([pronto(false), comConvidados(false)]);
    // O passo 1 (Modelo) pedido no endereço
    const { usuario, endereco } = abrirApp(caminhos.cardapio('p1') + '?passo=1');
    expect(await screen.findByRole('button', { name: 'Sobre Escolher o modelo' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.getByRole('button', { name: '1. Modelo' })).toHaveAttribute('aria-current', 'step');
    expect(endereco()).toBe(caminhos.cardapio('p1'));
    await usuario.click(screen.getByRole('button', { name: 'Modelo 01' }));
    expect(api.cardapios.get('p1')?.proposta.templateId).not.toBe('modelo-carta');
    await usuario.click(screen.getByRole('button', { name: 'Voltar à tela curta' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.proposta('p1')));
    expect(api.cardapios.get('p1')?.proposta.templateId).toBe('modelo-carta');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('navigation', { name: 'Passos da proposta' })).toBeInTheDocument();
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));
  });

  it('ida e volta entre os passos Cliente e Cardápio: o que foi escrito continua na tela e tudo é salvo sozinho', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = abrirApp(caminhos.proposta('p1'));
    await usuario.type(await screen.findByRole('textbox', { name: 'Cliente' }), 'Ana Souza');
    await usuario.tab();
    await usuario.click(within(passos()).getByRole('button', { name: '2. Cardápio' }));
    expect(screen.getByRole('button', { name: 'Sobre Cardápio da proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.getByRole('textbox', { name: 'Nome da proposta' })).toHaveValue('Festa de 15 anos — Ana Souza');

    await usuario.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(within(passos()).getByRole('button', { name: '1. Cliente' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Ana Souza');
    await usuario.type(screen.getByRole('textbox', { name: 'Cidade' }), 'Campinas');
    await usuario.tab();
    await waitFor(() => expect(api.cardapios.get('p1')).toMatchObject({ evento: { cliente: 'Ana Souza', cidade: 'Campinas' } }), {
      timeout: 5_000,
    });
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));
    expect(screen.queryByText(/^Não foi possível salvar/)).not.toBeInTheDocument();
    expect(new Set(pedidosDeGravacao(api.pedidos))).toEqual(new Set(['PUT /api/cardapios/p1']));
  }, 20_000);

  it('"Salvar e concluir" pede o nome do cliente: sem ele, avisa, não sai da tela e a proposta continua em rascunho; com ele, conclui, salva e volta para a lista das propostas', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario, endereco } = abrirApp(caminhos.proposta('p1') + '?passo=5');
    expect(await screen.findByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    // Ao entrar, nada é cobrado
    expect(screen.queryByText(/nome do cliente/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Concluir' })).not.toBeInTheDocument();
    await usuario.click(await screen.findByRole('button', { name: 'Salvar e concluir' })); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    expect(screen.getByText(FALTA_O_NOME_DO_CLIENTE)).toBeInTheDocument();
    expect(screen.queryByText(/Proposta concluída/)).not.toBeInTheDocument();
    // Não conclui nem sai da tela
    expect(endereco()).toBe(caminhos.proposta('p1'));
    expect(screen.getByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(api.cardapios.get('p1')?.status).toBe('rascunho');

    await usuario.click(within(passos()).getByRole('button', { name: '1. Cliente' }));
    await usuario.type(screen.getByRole('textbox', { name: 'Cliente' }), 'Ana Souza');
    await usuario.tab();
    await usuario.click(within(passos()).getByRole('button', { name: '5. Visual e PDF' }));
    expect(screen.queryByText(FALTA_O_NOME_DO_CLIENTE)).not.toBeInTheDocument();
    await usuario.click(await screen.findByRole('button', { name: 'Salvar e concluir' })); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    // Salva, a tela fecha e o app volta para a lista, na aba das propostas, sem perguntar nada
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(api.cardapios.get('p1')).toMatchObject({ status: 'pronto', evento: { cliente: 'Ana Souza' } });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Propostas de clientes (1)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Sobre Visual e PDF' })).not.toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    // Não existe mais o aviso com o link de volta
    expect(screen.queryByRole('link', { name: 'Voltar para as propostas de clientes' })).not.toBeInTheDocument();
    // A proposta concluída aparece na lista
    expect(await screen.findByText('Festa de 15 anos — Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('Proposta concluída', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByText('Em edição')).not.toBeInTheDocument();
    expect(api.lixeira.size).toBe(0);
  }, 20_000);

  it('"Baixar PDF" salva na hora e depois abre a página de impressão', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    vi.stubGlobal('print', vi.fn());
    const { usuario, endereco } = abrirApp(caminhos.proposta('p1'));
    await usuario.type(await screen.findByRole('textbox', { name: 'Cliente' }), 'Ana Souza');
    await usuario.tab();
    await usuario.click(within(passos()).getByRole('button', { name: '5. Visual e PDF' }));

    await usuario.click(await screen.findByRole('button', { name: 'Baixar PDF' })); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    await waitFor(() => expect(endereco()).toBe(caminhos.impressao('p1')));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pedidosDeGravacao(api.pedidos)).toContain('PUT /api/cardapios/p1');
    expect(api.cardapios.get('p1')).toMatchObject({ evento: { cliente: 'Ana Souza' } });
  }, 20_000);

  // A proposta nova só fica se for concluída (pedido de 01/10/2026): sair antes pergunta, e "Sair mesmo assim" a descarta
  it('a proposta recém-criada por "Usar para um cliente" pergunta ao sair, mexida ou não: "Continuar aqui" fica; "Sair mesmo assim" a descarta e o cardápio pronto continua', async () => {
    const api = prepararApi([pronto()]);
    const { usuario, endereco } = abrirApp(caminhos.inicio);
    await usuario.click(await screen.findByRole('button', { name: 'Usar Festa de 15 anos para um cliente' }));
    expect(await screen.findByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(api.cardapios.get('cardapio-novo-1')).toMatchObject({ uso: 'cliente', convidados: null });
    expect(screen.getByRole('textbox', { name: 'Convidados' })).toHaveValue('');

    // Sem mexer em nada
    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem concluir?' })).toBeInTheDocument();
    // A tela diz "Esta proposta" (a concordância "concluída/guardada" fica a cargo do texto da tela)
    expect(aviso).toHaveTextContent(/Esta proposta ainda não foi conclu[ií]d[ao]: se você sair agora, não fica guardad[ao]\. Deseja sair mesmo assim\?/);
    await usuario.click(within(aviso).getByRole('button', { name: 'Continuar aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(endereco()).toBe(caminhos.proposta('cardapio-novo-1'));
    expect(api.cardapios.has('cardapio-novo-1')).toBe(true);

    // Mexendo (o nome do cliente): o salvamento automático grava, mas sair continua perguntando
    await usuario.type(screen.getByRole('textbox', { name: 'Cliente' }), 'Ana Souza');
    await usuario.tab();
    await waitFor(() => expect(api.cardapios.get('cardapio-novo-1')?.evento.cliente).toBe('Ana Souza'), { timeout: 3_000 });
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));
    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(api.cardapios.has('cardapio-novo-1')).toBe(false);
    expect(api.lixeira.size).toBe(0);
    expect(api.pedidos).toContain('DELETE /api/cardapios/cardapio-novo-1');
    // O cardápio pronto continua lá, como estava
    expect(api.cardapios.has('festa')).toBe(true);
    expect(pedidosDeGravacao(api.pedidos)).not.toContain('PUT /api/cardapios/festa');
  }, 20_000);

  it('depois de "Salvar e concluir", a proposta recém-criada fica na lista e sair não pergunta mais, nem ao abri-la de novo', async () => {
    const api = prepararApi([pronto()]);
    const { usuario, endereco } = abrirApp(caminhos.inicio);
    await usuario.click(await screen.findByRole('button', { name: 'Usar Festa de 15 anos para um cliente' }));
    await usuario.type(await screen.findByRole('textbox', { name: 'Cliente' }), 'Ana Souza');
    // Os horários são obrigatórios para seguir (06/10/2026)
    await usuario.type(screen.getByRole('textbox', { name: 'Horário de início' }), '1930');
    await usuario.type(screen.getByRole('textbox', { name: 'Horário final' }), '2300');
    await usuario.type(screen.getByRole('textbox', { name: 'Convidados' }), '100');
    await usuario.tab();
    await usuario.click(within(passos()).getByRole('button', { name: '5. Visual e PDF' }));
    await usuario.click(await screen.findByRole('button', { name: 'Salvar e concluir' })); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.cardapios.get('cardapio-novo-1')).toMatchObject({ status: 'pronto', nome: 'Festa de 15 anos — Ana Souza', evento: { cliente: 'Ana Souza' } });
    expect(api.pedidos).not.toContain('DELETE /api/cardapios/cardapio-novo-1');
    expect(api.lixeira.size).toBe(0);
    expect(await screen.findByRole('tab', { name: 'Propostas de clientes (1)' }, { timeout: 3_000 })).toHaveAttribute('aria-selected', 'true');

    // Aberta de novo, é uma proposta como as outras: sem mudanças, sair não pergunta
    await usuario.click(await screen.findByRole('link', { name: 'Abrir Festa de 15 anos — Ana Souza' }));
    expect(await screen.findByRole('navigation', { name: 'Passos da proposta' })).toBeInTheDocument();
    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.cardapios.get('cardapio-novo-1')?.status).toBe('pronto');
  }, 20_000);

  it('"Baixar PDF" da proposta recém-criada não é barrado nem a descarta', async () => {
    const api = prepararApi([pronto()]);
    vi.stubGlobal('print', vi.fn());
    const { usuario, endereco } = abrirApp(caminhos.inicio);
    await usuario.click(await screen.findByRole('button', { name: 'Usar Festa de 15 anos para um cliente' }));
    await usuario.type(await screen.findByRole('textbox', { name: 'Cliente' }), 'Ana Souza');
    // Os horários são obrigatórios para seguir (06/10/2026)
    await usuario.type(screen.getByRole('textbox', { name: 'Horário de início' }), '1930');
    await usuario.type(screen.getByRole('textbox', { name: 'Horário final' }), '2300');
    await usuario.type(screen.getByRole('textbox', { name: 'Convidados' }), '100');
    await usuario.tab();
    await usuario.click(within(passos()).getByRole('button', { name: '5. Visual e PDF' }));
    expect(await screen.findByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    await usuario.click(await screen.findByRole('button', { name: 'Baixar PDF' })); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    await waitFor(() => expect(endereco()).toBe(caminhos.impressao('cardapio-novo-1')));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.cardapios.get('cardapio-novo-1')).toMatchObject({ status: 'rascunho', evento: { cliente: 'Ana Souza' } });
    expect(api.pedidos).not.toContain('DELETE /api/cardapios/cardapio-novo-1');
    // A impressão volta pelo nome do passo (vale com ou sem o passo Cliente)
    expect(await screen.findByRole('link', { name: 'Voltar ao cardápio' })).toHaveAttribute('href', caminhos.proposta('cardapio-novo-1') + '?passo=visual');
  }, 20_000);

  it('um cardápio pronto não tem tela curta (abre nos 6 passos) nem o atalho', async () => {
    prepararApi([pronto(), proposta()]);
    const { endereco } = abrirApp(caminhos.proposta('festa'));
    await waitFor(() => expect(endereco()).toBe(caminhos.cardapio('festa')));
    expect(await screen.findByRole('navigation', { name: 'Etapas do cardápio' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar à tela curta' })).not.toBeInTheDocument();
  });

  // TEXTO NOVO: o endereço de uma proposta de outro buffet (o servidor responde 404, como a RLS faz) mostra o aviso do gerador
  // para o cardápio que não existe, com a volta para Meus cardápios; não fica no carregando nem mostra erro cru.
  it('uma proposta que não existe (ou é de outro buffet, digitada à mão) mostra o aviso do cardápio que não existe, não o carregando', async () => {
    prepararApi([pronto(), proposta()]);
    abrirApp(caminhos.proposta('nao-existe'));
    expect(await screen.findByText('Este cardápio não existe ou foi arquivado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para Meus cardápios' })).toHaveAttribute('href', caminhos.inicio);
    expect(screen.queryByText('Carregando…')).not.toBeInTheDocument();
  });
});

/** O adicional das planilhas pelo id. */
const daPlanilha = (id: string) => ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === id) as (typeof ADICIONAIS_DAS_PLANILHAS)[number];
/** A proposta com os convidados e a Paella já marcada (a cópia dela guardada na proposta). */
const comPaella = (): Cardapio => ({ ...comConvidados(), adicionaisEscolhidos: [structuredClone(daPlanilha('estacao-paella'))] });
/** Um passo da proposta aberto direto, fora da tela curta (para casos que a tela não deixa chegar, como sem convidados). */
function abrirPassoDireto(cardapio: Cardapio, passo: React.ReactNode) {
  prepararApi();
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  // O passo Resumo navega para o PDF ("Baixar PDF", 06/10/2026): precisa de um roteador
  return abrirEditor(
    cardapio,
    <QueryClientProvider client={cliente}>
      <MemoryRouter>{passo}</MemoryRouter>
    </QueryClientProvider>,
  );
}
const linhaDoResumoDaPlanilha = (rotulo: string) => screen.getByText(rotulo, { selector: 'span' }).parentElement;

describe('passo Adicionais da proposta (pedido de 02/10/2026; as planilhas em 05/10/2026)', () => {
  const PAELLA = daPlanilha('estacao-paella');
  const CREPE = daPlanilha('carrinho-crepe');
  const ILHA = daPlanilha('ilha-sobremesas');
  const ESTACOES = ['Estação de ceviche', 'Charcutaria artesanal', 'Crepe I', 'Crepe II', 'Estação de crudos', 'Jamón serrano (1 peça para 200 pax)', 'Estação de massas & risotos', 'Paella espanhola', 'Estação de panini'];
  const CARRINHOS = ['Cascata chocolate', 'Churros espanhol', 'Crepe I', 'Crepe II', 'Mini hamburguer', 'Comida mexicana', 'Pizza', 'Poke', 'Tarteletes'];
  const ILHAS = ['Ilha de sobremesas e mesa de café', 'Ilha gastronômica (300 g)', 'Ilha de massas'];
  /** As listas de linhas, uma por grupo, na ordem da tela. */
  const listas = () => screen.getAllByRole('list', { name: /^Adicionais: / });
  const gruposNaTela = () => listas().map((lista) => lista.getAttribute('aria-label'));
  /** O bloco de um grupo (o cabeçalho e a lista dele). */
  const blocoDoGrupo = (grupo: string) => screen.getByRole('region', { name: grupo });
  const cabecalhoDoGrupo = (grupo: string) => within(blocoDoGrupo(grupo)).getByRole('heading', { level: 2 }).parentElement as HTMLElement;
  const nomesDoGrupo = (grupo: string) =>
    within(blocoDoGrupo(grupo))
      .getAllByRole('checkbox')
      .map((caixa) => caixa.getAttribute('aria-label'));
  /** As caixas de todas as linhas, na ordem da tela (com a janela fechada). */
  const nomesNaTela = () => listas().flatMap((lista) => within(lista).getAllByRole('checkbox').map((caixa) => caixa.getAttribute('aria-label')));
  /** A caixa de um adicional; com o grupo, só nele ("Crepe I" e "Crepe II" existem nas Estações e nos Carrinhos). */
  const caixa = (nome: string, grupo?: string) => (grupo ? within(blocoDoGrupo(grupo)) : screen).getByRole('checkbox', { name: nome });
  const linha = (nome: string, grupo?: string) => caixa(nome, grupo).closest('li') as HTMLElement;
  const janela = () => screen.getByRole('dialog');
  const totalDoEvento = () => screen.getByLabelText('Total do evento');
  /** O valor de um bloco do rodapé financeiro fixo (Cardápio, Adicionais ou Total). */
  const valorDoTotal = (rotulo: string) => semEspacoFixo(within(totalDoEvento()).getByText(rotulo).nextElementSibling?.textContent ?? null);
  /** A linha "N adicionais selecionados · R$ X por convidado" do cabeçalho. */
  const selecionados = () => semEspacoFixo(screen.getByText(/adiciona(l|is) selecionad/, { selector: 'p' }).textContent); // MUDANÇA NO REGRA+: a contagem é um <p> visível (antes um <span>)
  const semEspacoFixo = (texto: string | null) => (texto ?? '').replace(/\u00a0/g, ' ');
  /** As linhas de uma tabela da janela (sem o cabeçalho), célula a célula. */
  const linhasDaTabela = (tabela: HTMLElement) =>
    within(tabela)
      .getAllByRole('row')
      .slice(1)
      .map((uma) => within(uma).getAllByRole('cell').map((celula) => semEspacoFixo(celula.textContent)));
  /** O valor embaixo de um rótulo do bloco "Resumo do cardápio" da janela. */
  const valorDoResumo = (regiao: HTMLElement, rotulo: string) => semEspacoFixo(within(regiao).getByText(rotulo).nextElementSibling?.textContent ?? null);
  /** Abre o passo Adicionais e espera o banco chegar. */
  async function abrirPasso(endereco = caminhos.proposta('p1') + '?passo=3') {
    const aberto = abrirApp(endereco);
    expect(await screen.findByRole('button', { name: 'Sobre Adicionais' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    await waitFor(() => expect(nomesNaTela().length).toBeGreaterThanOrEqual(21));
    return aberto;
  }
  /** Abre a janela "Ver" do adicional pedido. */
  async function ver(usuario: { click: (elemento: Element) => Promise<void> }, nome: string, grupo?: string) {
    await usuario.click(within(linha(nome, grupo)).getByRole('button', { name: `Ver ${nome}` }));
    const aberta = janela();
    expect(within(aberta).getByRole('heading', { name: nome })).toBeInTheDocument();
    return aberta;
  }
  async function fechar(usuario: { click: (elemento: Element) => Promise<void> }) {
    // O "Fechar" do rodapé (o X da janela também se chama Fechar)
    await usuario.click(within(janela()).getAllByRole('button', { name: 'Fechar' }).filter((botao) => botao.querySelector('.sr-only') === null)[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  }
  /** O "Guardar" do editor de adicional: fica no rodapé da janela, fora do formulário (que é o que rola). */
  const guardarDe = (formulario: HTMLElement) => within(formulario.closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Guardar' });
  /** Os chips do grupo no editor de adicional, com o que está marcado. */
  const chipsDoGrupo = (formulario: HTMLElement) => within(within(formulario).getByRole('radiogroup', { name: 'Grupo do adicional' })).getAllByRole('radio');
  const grupoMarcado = (formulario: HTMLElement) => chipsDoGrupo(formulario).filter((chip) => chip.getAttribute('aria-checked') === 'true').map((chip) => chip.textContent);
  /** As linhas do corpo de uma tabela editável do editor (sem o cabeçalho). */
  const linhasDoEditor = (tabela: HTMLElement) => within(tabela).getAllByRole('row').slice(1);
  /** O texto da célula calculada (o Custo do item ou o Total da função/outro valor) da linha N de uma tabela do editor: a penúltima célula, antes do botão de tirar. */
  const calculadoNaTela = (tabela: HTMLElement, n: number) => {
    const celulas = within(linhasDoEditor(tabela)[n - 1]).getAllByRole('cell');
    return semEspacoFixo(celulas[celulas.length - 2].textContent);
  };
  const dinheiro = (valor: number) => semEspacoFixo(formatarDinheiro(valor));
  /**
   * O adicional gravado igual ao esperado. O custo de cada item volta pela proporção da planilha (custo × novo ÷
   * original), que pode deixar um resto de ponto flutuante: compara-se arredondado a 6 casas.
   */
  const esperarAdicional = (gravado: ServicoAdicional | undefined, esperado: ServicoAdicional) => {
    const arredondado = (adicional: ServicoAdicional) => ({ ...adicional, itens: adicional.itens.map((item) => ({ ...item, custo: Math.round(item.custo * 1e6) / 1e6 })) });
    expect(gravado).toBeDefined();
    expect(arredondado(gravado as ServicoAdicional)).toEqual(arredondado(esperado));
  };
  const TEXTO_DO_EDITOR_DA_PLANILHA = 'Tudo da planilha pode ser mudado aqui: os itens, a equipe, os outros valores e os percentuais. Os custos são calculados e não se editam.';

  it('o botão de ver a composição é só a seta, escondida até o mouse ou o foco chegar na linha; o duplo clique na linha também abre, mas não na caixa (06/10/2026)', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = await abrirPasso();
    const paella = linha('Paella espanhola');
    const botao = within(paella).getByRole('button', { name: 'Ver Paella espanhola' });
    // Continua no DOM, com o rótulo e a dica, mas invisível até a linha receber o mouse ou o botão o foco
    expect(botao).toHaveAttribute('title', 'Ver composição');
    expect(botao).not.toHaveTextContent(/\S/);
    expect(botao.querySelector('svg')?.getAttribute('class')).toContain('lucide-chevron-right');
    expect(botao.className).toContain('opacity-0');
    expect(botao.className).toContain('group-hover:opacity-100');
    expect(botao.className).toContain('focus-visible:opacity-100');
    expect(paella.className).toContain('group');

    // O clique no botão abre a composição
    await usuario.click(botao);
    expect(within(janela()).getByRole('heading', { name: 'Paella espanhola' })).toBeInTheDocument();
    await fechar(usuario);

    // O duplo clique na linha (fora da caixa) também abre, sem marcar o adicional
    await usuario.dblClick(within(paella).getByText('Paella espanhola'));
    expect(within(janela()).getByRole('heading', { name: 'Paella espanhola' })).toBeInTheDocument();
    await fechar(usuario);
    expect(caixa('Paella espanhola')).not.toBeChecked();

    // O duplo clique na caixa só marca e desmarca: não abre a janela
    await usuario.dblClick(caixa('Paella espanhola'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(caixa('Paella espanhola')).not.toBeChecked();
    await waitFor(() => expect(api.cardapios.get('p1')?.adicionaisEscolhidos ?? []).toEqual([]));
  }, 20_000);

  it('lista os 21 do banco em blocos por grupo (com a contagem; "Ilhas" aparece como "Ilhas Gastronômicas"), uma linha por adicional sem o valor (ele fica na janela e no total); marcar um grava a cópia na proposta, não mexe no banco, e o total do evento acompanha', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = await abrirPasso();
    expect(within(passos()).getByRole('button', { name: '3. Adicionais' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'Novo adicional' })).toBeInTheDocument();
    // Os grupos na ordem das planilhas, cada um com as opções dele. O grupo guardado como "Ilhas" aparece como
    // "Ilhas Gastronômicas" (pedido da dona de 05/10/2026): no bloco, no título e na lista
    expect(gruposNaTela()).toEqual(['Adicionais: Estações Gastronômicas', 'Adicionais: Carrinhos Gourmet', 'Adicionais: Ilhas Gastronômicas']);
    expect(nomesDoGrupo('Estações Gastronômicas')).toEqual(ESTACOES);
    expect(nomesDoGrupo('Carrinhos Gourmet')).toEqual(CARRINHOS);
    expect(nomesDoGrupo('Ilhas Gastronômicas')).toEqual(ILHAS);
    expect(screen.queryByRole('region', { name: 'Ilhas' })).not.toBeInTheDocument();
    expect(within(blocoDoGrupo('Ilhas Gastronômicas')).getByRole('heading', { level: 2 })).toHaveTextContent(/^Ilhas Gastronômicas$/);
    expect(ILHA.grupo).toBe('Ilhas');
    expect(nomesNaTela()).toHaveLength(21);
    expect(cabecalhoDoGrupo('Estações Gastronômicas')).toHaveTextContent('Estações Gastronômicas');
    expect(cabecalhoDoGrupo('Estações Gastronômicas')).toHaveTextContent('9 opções disponíveis');
    expect(cabecalhoDoGrupo('Carrinhos Gourmet')).toHaveTextContent('9 opções disponíveis');
    expect(cabecalhoDoGrupo('Ilhas Gastronômicas')).toHaveTextContent('3 opções disponíveis');
    expect(cabecalhoDoGrupo('Ilhas Gastronômicas')).not.toHaveTextContent('selecionado');
    for (const nome of new Set(nomesNaTela())) for (const uma of screen.getAllByRole('checkbox', { name: nome as string })) expect(uma).not.toBeChecked();
    // Não há mais o quadro dos totais: a faixa "Total do evento" fica sempre à vista
    expect(screen.queryByRole('region', { name: 'Adicionais escolhidos' })).not.toBeInTheDocument();
    expect(valorDoTotal('Cardápio')).toBe('R$ 63,39 / convidado');
    // A faixa só com os valores, centralizados; sem o "Continuar →" dela (06/10/2026): o do rodapé dos passos basta
    expect(within(totalDoEvento()).queryByRole('button')).not.toBeInTheDocument();
    expect(totalDoEvento().querySelector('.sm\\:justify-center')).not.toBeNull();
    // O cabeçalho conta os selecionados
    abrirDica('Adicionais'); // MUDANÇA NO REGRA+
    expect(screen.getByText(/^Selecione os serviços que deseja oferecer ao cliente\./)).toBeInTheDocument();
    expect(selecionados()).toBe('0 adicionais selecionados · R$ 0,00 por convidado');
    expect(valorDoTotal('Adicionais')).toBe('R$ 0,00 / convidado');
    expect(valorDoTotal('Total')).toBe('R$ 63,39 / convidado');
    expect(totalDoEvento()).toHaveTextContent('100 convidados · R$ 6.339,18');

    // Cada linha: só a caixa com o nome e o ícone de ver a composição, com a dica ao passar o mouse (pedido da dona de
    // 05/10/2026: o valor saiu das linhas e fica na janela e no total do evento; 06/10: o botão "Ver composição →" virou só o ícone)
    const botaoDeVer = (dentroDe: HTMLElement, nome: string) => {
      const botao = within(dentroDe).getByRole('button', { name: `Ver ${nome}` });
      expect(botao).toHaveAttribute('title', 'Ver composição');
      expect(botao).not.toHaveTextContent(/\S/);
      expect(botao.querySelector('svg')).not.toBeNull();
      return botao;
    };
    const paella = linha('Paella espanhola');
    expect(paella).toHaveTextContent(/^Paella espanhola$/);
    expect(paella).not.toHaveTextContent('R$');
    expect(paella).not.toHaveTextContent('convidado');
    botaoDeVer(paella, 'Paella espanhola');
    expect(paella).not.toHaveTextContent('Estação interativa');
    expect(paella).not.toHaveTextContent('Fora do banco');
    expect(within(paella).queryByRole('button', { name: /^Editar / })).not.toBeInTheDocument();
    expect(within(paella).queryByRole('button', { name: /^Excluir / })).not.toBeInTheDocument();
    const crepe = linha('Crepe II', 'Carrinhos Gourmet');
    expect(crepe).toHaveTextContent(/^Crepe II$/);
    botaoDeVer(crepe, 'Crepe II');
    const ilha = linha('Ilha de sobremesas e mesa de café');
    expect(ilha).toHaveTextContent(/^Ilha de sobremesas e mesa de café$/);
    botaoDeVer(ilha, 'Ilha de sobremesas e mesa de café');
    botaoDeVer(linha('Ilha de massas'), 'Ilha de massas');
    for (const uma of listas()) expect(uma).not.toHaveTextContent('R$');
    // Os valores das ilhas estão na janela de cada uma: a conta da planilha delas (06/10/2026) por convidado e o total para os 100
    for (const [nome, porConvidado, total] of [
      ['Ilha gastronômica (300 g)', 'R$ 118,85', 'R$ 11.885,41'],
      ['Ilha de massas', 'R$ 94,72', 'R$ 9.472,10'],
    ]) {
      const aberta = await ver(usuario, nome);
      expect(within(aberta).getByRole('group', { name: `Detalhes de ${nome}` })).toHaveTextContent(`${porConvidado} por convidado`);
      expect(within(aberta).getByRole('group', { name: `Detalhes de ${nome}` })).toHaveTextContent(`${total} para 100 convidados`);
      await fechar(usuario);
    }

    await usuario.click(caixa('Paella espanhola'));
    expect(caixa('Paella espanhola')).toBeChecked();
    expect(cabecalhoDoGrupo('Estações Gastronômicas')).toHaveTextContent('1 selecionado');
    expect(cabecalhoDoGrupo('Carrinhos Gourmet')).not.toHaveTextContent('selecionado');
    expect(selecionados()).toBe('1 adicional selecionado · R$ 41,98 por convidado');
    expect(valorDoTotal('Adicionais')).toBe('R$ 41,98 / convidado');
    // O cardápio pronto custa R$ 6.339,18 (R$ 63,39 por convidado); com a Paella, R$ 10.537,53 (R$ 105,38)
    expect(valorDoTotal('Total')).toBe('R$ 105,38 / convidado');
    expect(totalDoEvento()).toHaveTextContent('100 convidados · R$ 10.537,53');
    await waitFor(() => expect(api.cardapios.get('p1')?.adicionaisEscolhidos.map((adicional) => adicional.id)).toEqual(['estacao-paella']), { timeout: 3_000 });
    // A cópia leva a conta da planilha inteira
    expect(api.cardapios.get('p1')?.adicionaisEscolhidos[0]).toEqual(PAELLA);
    // Marcar não mexe no banco nem no cardápio pronto
    expect(api.pedidos).not.toContain('PUT /api/adicionais');
    expect(api.adicionais().adicionais).toEqual(ADICIONAIS_DAS_PLANILHAS);
    expect(api.cardapios.get('festa')?.adicionaisEscolhidos).toEqual([]);

    // Dois marcados somam; desmarcar tira
    await usuario.click(caixa('Crepe II', 'Carrinhos Gourmet'));
    expect(caixa('Crepe II', 'Estações Gastronômicas')).not.toBeChecked();
    expect(cabecalhoDoGrupo('Carrinhos Gourmet')).toHaveTextContent('1 selecionado');
    expect(selecionados()).toBe('2 adicionais selecionados · R$ 164,88 por convidado');
    expect(valorDoTotal('Adicionais')).toBe('R$ 164,88 / convidado');
    expect(valorDoTotal('Total')).toBe('R$ 228,27 / convidado');
    expect(totalDoEvento()).toHaveTextContent('100 convidados · R$ 22.826,94');
    await usuario.click(caixa('Crepe II', 'Carrinhos Gourmet'));
    expect(valorDoTotal('Adicionais')).toBe('R$ 41,98 / convidado');
    await waitFor(() => expect(api.cardapios.get('p1')?.adicionaisEscolhidos.map((adicional) => adicional.id)).toEqual(['estacao-paella']), { timeout: 3_000 });

    // O mesmo total na Planilha do passo Cardápio
    await usuario.click(within(passos()).getByRole('button', { name: '2. Cardápio' }));
    expect(screen.getByRole('button', { name: 'Sobre Cardápio da proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(linhaDoResumoDaPlanilha('Adicionais escolhidos (1)')).toHaveTextContent('R$ 4.198,35');
    expect(linhaDoResumoDaPlanilha('Total com adicionais')).toHaveTextContent('R$ 10.537,53');
    expect(linhaDoResumoDaPlanilha('Por convidado com adicionais')).toHaveTextContent('R$ 105,38');
    expect(screen.getByRole('textbox', { name: 'Preço total' })).toHaveValue('6.339,18');
    // De volta ao passo, a Paella continua marcada; desmarcada, o total volta ao do cardápio
    await usuario.click(within(passos()).getByRole('button', { name: '3. Adicionais' }));
    await waitFor(() => expect(caixa('Paella espanhola')).toBeChecked());
    await usuario.click(caixa('Paella espanhola'));
    expect(valorDoTotal('Adicionais')).toBe('R$ 0,00 / convidado');
    expect(valorDoTotal('Total')).toBe('R$ 63,39 / convidado');
    expect(totalDoEvento()).toHaveTextContent('100 convidados · R$ 6.339,18');
    await waitFor(() => expect(api.cardapios.get('p1')?.adicionaisEscolhidos).toEqual([]), { timeout: 3_000 });
    // Sem "Continuar" na faixa: é o do rodapé dos passos que avança para o Resumo
    expect(within(totalDoEvento()).queryByRole('button', { name: /Continuar/ })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('button', { name: 'Sobre Resumo do evento' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '4. Resumo' })).toHaveAttribute('aria-current', 'step');
  }, 30_000);

  it('"Ver a planilha" abre a janela do adicional com a conta: os itens por categoria com o custo, a equipe, os outros valores e a conta (Paella a 100 convidados); "Oferecer a este cliente" marca e desmarca', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = await abrirPasso();
    const aberta = await ver(usuario, 'Paella espanhola');
    expect(aberta).toHaveTextContent('Estação interativa: preparo do chef realizado na frente dos clientes.');
    const detalhes = within(aberta).getByRole('group', { name: 'Detalhes de Paella espanhola' });
    // O valor em destaque, com o total para os convidados da proposta
    expect(detalhes).toHaveTextContent('R$ 41,98 por convidado');
    expect(detalhes).toHaveTextContent('R$ 4.198,35 para 100 convidados');
    expect(detalhes).not.toHaveTextContent('(os da planilha)');
    expect(aberta).not.toHaveTextContent('saiu do banco');
    // Os itens, como na planilha (bloco "Itens do cardápio"): a Paella não tem categorias; a linha "Alimentos" soma os custos
    expect(within(detalhes).getByRole('heading', { name: 'Itens do cardápio' })).toBeInTheDocument();
    expect(within(detalhes).getByRole('heading', { name: 'Equipe' })).toBeInTheDocument();
    expect(within(detalhes).getByRole('heading', { name: 'Outros valores' })).toBeInTheDocument();
    const itens = within(detalhes).getByRole('table', { name: 'Itens do adicional' });
    expect(within(itens).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual(['Item', 'Por pessoa', 'Peso unit.', 'Preço unit.', 'Custo']);
    const linhasDosItens = linhasDaTabela(itens);
    expect(linhasDosItens).toHaveLength(PAELLA.itens.length + 1);
    expect(linhasDosItens[1]).toEqual(['Paella espanhola: lulas', '1', '15 g', 'R$ 45,00', 'R$ 67,50']);
    expect(linhasDosItens[6]).toEqual(['Aioli de limão', '1', '5 g', 'R$ 36,49', 'R$ 18,25']);
    expect(within(itens).getByText('Alimentos').closest('tr')).toHaveTextContent('R$ 829,01');
    // A equipe por evento
    const equipe = within(detalhes).getByRole('table', { name: 'Equipe do adicional' });
    expect(linhasDaTabela(equipe)).toEqual([
      ['Chef', '1', 'R$ 400,00', 'R$ 400,00'],
      ['Auxiliar', '1', 'R$ 240,00', 'R$ 240,00'],
      ['Equipe', 'R$ 640,00'],
    ]);
    // Os outros valores: o unitário, como se cobra (por convidado × 100 ou por evento) e o total
    const outros = within(detalhes).getByRole('table', { name: 'Outros valores do adicional' });
    expect(within(outros).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual(['Serviço / item', 'Unitário', 'Como', 'Total']);
    expect(linhasDaTabela(outros)).toEqual([
      ['Louças e materiais', 'R$ 8,00', 'por convidado × 100', 'R$ 800,00'],
      ['Quebras', 'R$ 1,00', 'por convidado × 100', 'R$ 100,00'],
      ['Descartáveis e limpeza', 'R$ 0,50', 'por convidado × 100', 'R$ 50,00'],
      ['Decoração', 'R$ 1,00', 'por convidado × 100', 'R$ 100,00'],
      ['Outros valores', 'R$ 1.050,00'],
    ]);
    // O resumo, como o quadro "Total de custos" da planilha: margem de 40%, sem comissão nem imposto
    const conta = within(detalhes).getByRole('region', { name: 'Conta do adicional' });
    expect(within(conta).getByRole('heading', { name: 'Resumo do cardápio' })).toBeInTheDocument();
    expect(valorDoResumo(conta, 'Custo total')).toBe('R$ 2.519,01');
    expect(valorDoResumo(conta, 'Margem 40%')).toBe('R$ 4.198,35');
    expect(within(conta).queryByText(/Comissão|Imposto/)).not.toBeInTheDocument();
    expect(valorDoResumo(conta, 'Total')).toBe('R$ 4.198,35');
    expect(within(conta).getByText(/^Por convidado/)).toHaveTextContent('Por convidado R$ 41,98');
    // Sem o bloco do que inclui (ele é dos adicionais de valor fechado)
    expect(within(detalhes).queryByText('O que inclui')).not.toBeInTheDocument();
    expect(within(detalhes).queryByText('O que entra')).not.toBeInTheDocument();
    const oferecer = within(aberta).getByRole('checkbox', { name: 'Oferecer Paella espanhola' });
    expect(oferecer).not.toBeChecked();
    expect(aberta).toHaveTextContent('Oferecer a este cliente');
    // Editar, Excluir e Fechar ficam no rodapé fixo da janela, fora da área que rola (o grupo dos detalhes)
    expect(within(aberta).getByRole('button', { name: 'Editar Paella espanhola' })).toBeInTheDocument();
    expect(within(aberta).getByRole('button', { name: 'Excluir Paella espanhola' })).toHaveTextContent(/^Excluir$/);
    expect(within(aberta).queryByRole('button', { name: 'Excluir Paella espanhola do banco' })).not.toBeInTheDocument();
    expect(within(detalhes).queryByRole('button', { name: /^(Editar|Excluir) / })).not.toBeInTheDocument();
    // MUDANÇA NO REGRA+: o "X" do cabeçalho da janela do app (DialogHeader, também "Fechar") mora dentro dos detalhes; só o "Fechar" do rodapé (sem .sr-only) tem que ficar fora
    expect(within(detalhes).getAllByRole('button', { name: 'Fechar' }).filter((botao) => botao.querySelector('.sr-only') === null)).toHaveLength(0); // MUDANÇA NO REGRA+: o X do app tem .sr-only; o do rodapé não
    // A tabela dos itens é só texto, sem miniatura
    expect(within(itens).queryByRole('img')).not.toBeInTheDocument();

    // Marcar na janela entra na proposta e marca a linha
    await usuario.click(oferecer);
    expect(within(janela()).getByRole('checkbox', { name: 'Oferecer Paella espanhola' })).toBeChecked();
    await waitFor(() => expect(api.cardapios.get('p1')?.adicionaisEscolhidos).toEqual([PAELLA]), { timeout: 3_000 });
    await fechar(usuario);
    expect(caixa('Paella espanhola')).toBeChecked();
    expect(valorDoTotal('Adicionais')).toBe('R$ 41,98 / convidado');
    // Desmarcar na janela tira
    await ver(usuario, 'Paella espanhola');
    const marcada = within(janela()).getByRole('checkbox', { name: 'Oferecer Paella espanhola' });
    expect(marcada).toBeChecked();
    await usuario.click(marcada);
    expect(within(janela()).getByRole('checkbox', { name: 'Oferecer Paella espanhola' })).not.toBeChecked();
    await fechar(usuario);
    expect(caixa('Paella espanhola')).not.toBeChecked();
    await waitFor(() => expect(api.cardapios.get('p1')?.adicionaisEscolhidos).toEqual([]), { timeout: 3_000 });
    expect(api.pedidos).not.toContain('PUT /api/adicionais');

    // O Crepe II do carrinho: categorias na planilha, comissão de 4% e imposto de 8% na conta
    const doCrepe = await ver(usuario, 'Crepe II', 'Carrinhos Gourmet');
    const itensDoCrepe = within(doCrepe).getByRole('table', { name: 'Itens do adicional' });
    const linhasDoCrepe = linhasDaTabela(itensDoCrepe);
    expect(linhasDoCrepe[0]).toEqual(['Massa de crepe', '2,5', '40 g', 'R$ 13,20', 'R$ 132,00']);
    // A linha da categoria leva o subtotal dela (os 13 salgados somam R$ 1.173,05)
    expect(linhasDoCrepe[1]).toEqual(['Salgados', 'R$ 1.173,05']);
    expect(linhasDoCrepe[2]).toEqual(['Presunto', '1', '10 g', 'R$ 50,00', 'R$ 50,00']);
    expect(linhasDoCrepe.filter((uma) => uma.length === 2 && uma[0] !== 'Alimentos').map((uma) => uma[0])).toEqual(['Salgados', 'Complementos', 'Molhos', 'Doces']);
    expect(within(itensDoCrepe).getByText('Alimentos').closest('tr')).toHaveTextContent('R$ 1.692,00');
    expect(linhasDaTabela(within(doCrepe).getByRole('table', { name: 'Equipe do adicional' }))).toEqual([
      ['Crepeiro', '1', 'R$ 400,00', 'R$ 400,00'],
      ['Auxiliar', '2', 'R$ 240,00', 'R$ 480,00'],
      ['Equipe', 'R$ 880,00'],
    ]);
    const outrosDoCrepe = linhasDaTabela(within(doCrepe).getByRole('table', { name: 'Outros valores do adicional' }));
    // O valor extra é por evento: o total igual ao unitário
    expect(outrosDoCrepe).toContainEqual(['Louças e materiais (valor extra da planilha)', 'R$ 1.800,00', 'por evento', 'R$ 1.800,00']);
    expect(outrosDoCrepe).toContainEqual(['Louças e materiais', 'R$ 8,00', 'por convidado × 100', 'R$ 800,00']);
    expect(outrosDoCrepe[outrosDoCrepe.length - 1]).toEqual(['Outros valores', 'R$ 2.855,00']);
    const contaDoCrepe = within(doCrepe).getByRole('region', { name: 'Conta do adicional' });
    expect(valorDoResumo(contaDoCrepe, 'Custo total')).toBe('R$ 5.427,00');
    expect(valorDoResumo(contaDoCrepe, 'Margem 50%')).toBe('R$ 10.854,00');
    expect(valorDoResumo(contaDoCrepe, 'Comissão 4% · Imposto 8%')).toBe('R$ 12.289,41');
    expect(valorDoResumo(contaDoCrepe, 'Total')).toBe('R$ 12.289,41');
    expect(within(contaDoCrepe).getByText(/^Por convidado/)).toHaveTextContent('Por convidado R$ 122,89');
  }, 30_000);

  it('"Ver" na ilha (06/10/2026): a mesma janela dos da planilha, com os itens por categoria e o custo, a equipe, os outros valores e a conta com margem de 50%; marcada, o passo Resumo mostra o grupo "Ilhas Gastronômicas"', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = await abrirPasso();
    const aberta = await ver(usuario, 'Ilha de sobremesas e mesa de café');
    const detalhes = within(aberta).getByRole('group', { name: 'Detalhes de Ilha de sobremesas e mesa de café' });
    // O valor da conta da planilha dela, para os 100 convidados (o mesmo do PDF da Regra 3)
    expect(detalhes).toHaveTextContent('R$ 105,97 por convidado');
    expect(detalhes).toHaveTextContent('R$ 10.596,66 para 100 convidados');
    expect(ILHA.inclui).toHaveLength(4);
    // Nada do desenho de valor fechado (a coluna única do que inclui saiu com ele)
    expect(within(detalhes).queryByRole('heading', { name: 'O que inclui' })).not.toBeInTheDocument();
    expect(within(detalhes).queryByText('O que entra')).not.toBeInTheDocument();
    expect(within(detalhes).queryByText('Valor fechado por convidado')).not.toBeInTheDocument();
    // Os itens com as 5 colunas, por categoria da planilha, com a linha Alimentos
    expect(within(detalhes).getByRole('heading', { name: 'Itens do cardápio' })).toBeInTheDocument();
    const itens = within(detalhes).getByRole('table', { name: 'Itens do adicional' });
    expect(within(itens).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual(['Item', 'Por pessoa', 'Peso unit.', 'Preço unit.', 'Custo']);
    const linhasDosItens = linhasDaTabela(itens);
    expect(linhasDosItens).toContainEqual(['Verrine de mousse de chocolate, suspiro e frutas vermelhas', '1', '60 g', 'R$ 60,47', 'R$ 362,82']);
    expect(linhasDosItens).toContainEqual(['Gelato de doce de leite', '1', '60 g', 'R$ 65,00', 'R$ 390,00']);
    expect(linhasDosItens.length).toBeGreaterThan(ILHA.itens.length);
    expect(within(itens).getByText('Alimentos').closest('tr')).toHaveTextContent('R$ 2.718,33');
    // A equipe por evento e os outros valores por convidado
    expect(linhasDaTabela(within(detalhes).getByRole('table', { name: 'Equipe do adicional' }))).toEqual([
      ['Coordenador', '1', 'R$ 300,00', 'R$ 300,00'],
      ['Ilha', '1', 'R$ 150,00', 'R$ 150,00'],
      ['Cozinheiro', '1', 'R$ 250,00', 'R$ 250,00'],
      ['Auxiliar', '1', 'R$ 180,00', 'R$ 180,00'],
      ['Equipe', 'R$ 880,00'],
    ]);
    const outros = linhasDaTabela(within(detalhes).getByRole('table', { name: 'Outros valores do adicional' }));
    expect(outros[0]).toEqual(['Louças e materiais', 'R$ 10,00', 'por convidado × 100', 'R$ 1.000,00']);
    expect(outros[outros.length - 1]).toEqual(['Outros valores', 'R$ 1.700,00']);
    // A conta, como o PDF: custo total 5.298,33, margem de 50%, total 10.596,66 e R$ 105,97 por convidado
    const conta = within(detalhes).getByRole('region', { name: 'Conta do adicional' });
    expect(within(conta).getByRole('heading', { name: 'Resumo do cardápio' })).toBeInTheDocument();
    expect(valorDoResumo(conta, 'Custo total')).toBe('R$ 5.298,33');
    expect(valorDoResumo(conta, 'Margem 50%')).toBe('R$ 10.596,66');
    expect(valorDoResumo(conta, 'Total')).toBe('R$ 10.596,66');
    expect(within(conta).getByText(/^Por convidado/)).toHaveTextContent('Por convidado R$ 105,97');
    expect(within(conta).queryByText(/Comissão|Imposto/)).not.toBeInTheDocument();

    // Oferecer a ilha; no passo Resumo, o grupo ao lado do nome também usa o rótulo "Ilhas Gastronômicas"
    const oferecer = within(aberta).getByRole('checkbox', { name: 'Oferecer Ilha de sobremesas e mesa de café' });
    expect(oferecer).not.toBeChecked();
    await usuario.click(oferecer);
    await waitFor(() => expect(api.cardapios.get('p1')?.adicionaisEscolhidos).toEqual([ILHA]), { timeout: 3_000 });
    await fechar(usuario);
    expect(cabecalhoDoGrupo('Ilhas Gastronômicas')).toHaveTextContent('1 selecionado');
    await usuario.click(within(passos()).getByRole('button', { name: '4. Resumo' }));
    const contratados = await screen.findByRole('table', { name: 'Adicionais contratados' });
    const linhaDaIlha = within(contratados).getByText('Ilha de sobremesas e mesa de café').closest('tr') as HTMLElement;
    expect(within(linhaDaIlha).getByText('Ilhas Gastronômicas')).toBeInTheDocument();
    expect(linhaDaIlha).toHaveTextContent('R$ 105,97');
    expect(linhaDaIlha).toHaveTextContent('R$ 10.596,66');
  }, 20_000);

  it('"Novo adicional" cria um de valor fechado (nome, grupo em chips ou "Outro grupo", descrição, as categorias do que inclui e o valor), grava no banco (PUT /api/adicionais) e ele entra na lista do grupo, sem ficar marcado', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = await abrirPasso();
    await usuario.click(screen.getByRole('button', { name: 'Novo adicional' }));
    expect(within(janela()).getByRole('heading', { name: 'Novo adicional' })).toBeInTheDocument();
    const formulario = within(janela()).getByRole('form', { name: 'Novo adicional' });
    for (const campo of ['Nome do adicional', 'Descrição do adicional', 'Valor por convidado']) {
      expect(within(formulario).getByRole('textbox', { name: campo })).toHaveValue('');
    }
    // A caixa única do que inclui saiu (redesenho de 05/10/2026): são linhas de categoria
    expect(within(formulario).queryByRole('textbox', { name: 'O que o adicional inclui' })).not.toBeInTheDocument();
    // O adicional novo não tem a conta da planilha: sem os percentuais
    expect(within(formulario).queryByRole('textbox', { name: 'Margem do adicional' })).not.toBeInTheDocument();
    // O grupo em chips: os três das planilhas (com o rótulo "Ilhas Gastronômicas") e "Outro grupo"; começa no primeiro
    expect(within(formulario).queryByRole('combobox', { name: 'Grupo do adicional' })).not.toBeInTheDocument();
    expect(chipsDoGrupo(formulario).map((chip) => chip.textContent)).toEqual(['Estações Gastronômicas', 'Carrinhos Gourmet', 'Ilhas Gastronômicas', 'Outro grupo']);
    expect(grupoMarcado(formulario)).toEqual(['Estações Gastronômicas']);
    expect(within(formulario).queryByRole('textbox', { name: 'Nome do novo grupo' })).not.toBeInTheDocument();
    // O que inclui começa com uma linha de categoria vazia, que não dá para tirar
    const categorias = () => within(within(formulario).getByRole('list', { name: 'Categorias do adicional' })).getAllByRole('listitem');
    expect(categorias()).toHaveLength(1);
    expect(within(formulario).getByRole('textbox', { name: 'Categoria 1' })).toHaveValue('');
    expect(within(formulario).getByRole('textbox', { name: 'O que entra 1' })).toHaveValue('');
    expect(within(formulario).getByRole('button', { name: 'Tirar categoria 1' })).toBeDisabled();
    // Cancelar e Guardar ficam no rodapé da janela, fora do formulário
    expect(within(formulario).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(within(formulario).queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(within(janela()).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();

    // Sem nome, avisa; com nome e sem valor, avisa; nada é gravado
    await usuario.click(guardarDe(formulario));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Dê um nome ao adicional.');
    await usuario.type(within(formulario).getByRole('textbox', { name: 'Nome do adicional' }), 'Mesa de queijos');
    await usuario.click(guardarDe(formulario));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Informe o valor por convidado.');
    expect(api.pedidos).not.toContain('PUT /api/adicionais');

    // "Outro grupo" abre a caixa do nome do grupo, vazia; um chip marcado some com ela
    await usuario.click(within(formulario).getByRole('radio', { name: 'Carrinhos Gourmet' }));
    expect(grupoMarcado(formulario)).toEqual(['Carrinhos Gourmet']);
    await usuario.click(within(formulario).getByRole('radio', { name: 'Outro grupo' }));
    expect(grupoMarcado(formulario)).toEqual(['Outro grupo']);
    const novoGrupo = within(formulario).getByRole('textbox', { name: 'Nome do novo grupo' });
    expect(novoGrupo).toHaveValue('');
    await usuario.type(novoGrupo, 'Mesas');
    await usuario.type(within(formulario).getByRole('textbox', { name: 'Descrição do adicional' }), 'Queijos e embutidos da casa.');
    // As categorias: "Adicionar categoria" acrescenta linhas; a 2ª e a 4ª só com o texto; "Tirar" apaga a 3ª e as de baixo
    // sobem; a última, vazia, é ignorada ao guardar
    await usuario.type(within(formulario).getByRole('textbox', { name: 'Categoria 1' }), 'Queijos');
    await usuario.type(within(formulario).getByRole('textbox', { name: 'O que entra 1' }), 'brie e camembert');
    for (let vez = 0; vez < 4; vez++) await usuario.click(within(formulario).getByRole('button', { name: 'Adicionar categoria' }));
    expect(categorias()).toHaveLength(5);
    expect(within(formulario).getByRole('button', { name: 'Tirar categoria 1' })).toBeEnabled();
    await usuario.type(within(formulario).getByRole('textbox', { name: 'O que entra 2' }), 'Gorgonzola');
    await usuario.type(within(formulario).getByRole('textbox', { name: 'Categoria 3' }), 'Pães');
    await usuario.type(within(formulario).getByRole('textbox', { name: 'O que entra 3' }), 'ciabatta');
    await usuario.type(within(formulario).getByRole('textbox', { name: 'O que entra 4' }), 'Geleias');
    await usuario.click(within(formulario).getByRole('button', { name: 'Tirar categoria 3' }));
    expect(categorias()).toHaveLength(4);
    expect(within(formulario).getByRole('textbox', { name: 'Categoria 3' })).toHaveValue('');
    expect(within(formulario).getByRole('textbox', { name: 'O que entra 3' })).toHaveValue('Geleias');
    expect(within(formulario).getByRole('textbox', { name: 'Categoria 4' })).toHaveValue('');
    expect(within(formulario).getByRole('textbox', { name: 'O que entra 4' })).toHaveValue('');
    expect(within(formulario).queryByRole('textbox', { name: 'O que entra 5' })).not.toBeInTheDocument();
    await usuario.type(within(formulario).getByRole('textbox', { name: 'Valor por convidado' }), '12,50');
    await usuario.click(guardarDe(formulario));
    await waitFor(() => expect(api.adicionais().adicionais).toHaveLength(22));
    expect(api.pedidos).toContain('PUT /api/adicionais');
    const novo = api.adicionais().adicionais[21];
    expect(novo).toEqual({
      id: novo.id,
      nome: 'Mesa de queijos',
      grupo: 'Mesas',
      descricao: 'Queijos e embutidos da casa.',
      inclui: ['Queijos: brie e camembert', 'Gorgonzola', 'Geleias'],
      pax: 100,
      itens: [],
      equipe: [],
      outros: [],
      margemPct: 0,
      comissaoPct: 0,
      impostoPct: 0,
      porConvidado: 12.5,
    });
    expect(novo.id).toMatch(/^adicional-/);
    expect(api.adicionais().adicionais.slice(0, 21)).toEqual(ADICIONAIS_DAS_PLANILHAS);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // O grupo novo entra depois dos das planilhas, com a linha para marcar; não entra sozinho na proposta
    await waitFor(() => expect(gruposNaTela()).toEqual(['Adicionais: Estações Gastronômicas', 'Adicionais: Carrinhos Gourmet', 'Adicionais: Ilhas Gastronômicas', 'Adicionais: Mesas']));
    expect(nomesDoGrupo('Mesas')).toEqual(['Mesa de queijos']);
    expect(cabecalhoDoGrupo('Mesas')).toHaveTextContent('1 opção disponível');
    const mesa = linha('Mesa de queijos');
    expect(caixa('Mesa de queijos')).not.toBeChecked();
    expect(within(mesa).getByRole('button', { name: 'Ver Mesa de queijos' })).toHaveAttribute('title', 'Ver composição');
    expect(within(mesa).getByRole('button', { name: 'Ver Mesa de queijos' })).not.toHaveTextContent(/\S/);
    expect(mesa).not.toHaveTextContent('R$');
    expect(api.cardapios.get('p1')?.adicionaisEscolhidos ?? []).toEqual([]);
    expect(valorDoTotal('Adicionais')).toBe('R$ 0,00 / convidado');
    // A janela "Ver" do novo mostra a descrição, o valor e o que inclui, numa coluna (a categoria e, embaixo, o texto)
    const aberta = await ver(usuario, 'Mesa de queijos');
    expect(aberta).toHaveTextContent('Queijos e embutidos da casa.');
    expect(aberta).toHaveTextContent('R$ 12,50 por convidado');
    expect(aberta).toHaveTextContent('R$ 1.250,00 para 100 convidados');
    const doNovo = within(aberta).getByRole('group', { name: 'Detalhes de Mesa de queijos' });
    expect(linhasDaTabela(within(doNovo).getByRole('table', { name: 'Itens do adicional' }))).toEqual([['Queijos'], ['brie e camembert'], ['Gorgonzola'], ['Geleias']]);
    expect(valorDoResumo(within(doNovo).getByRole('region', { name: 'Conta do adicional' }), 'Valor fechado por convidado')).toBe('R$ 12,50');
    await fechar(usuario);

    // O grupo criado passa a ser um chip no editor; "Outro grupo" sem nome deixa o adicional em "Sem grupo", por último;
    // "Cancelar" fecha sem criar
    await usuario.click(screen.getByRole('button', { name: 'Novo adicional' }));
    const outro = within(janela()).getByRole('form', { name: 'Novo adicional' });
    expect(chipsDoGrupo(outro).map((chip) => chip.textContent)).toEqual(['Estações Gastronômicas', 'Carrinhos Gourmet', 'Ilhas Gastronômicas', 'Mesas', 'Outro grupo']);
    expect(grupoMarcado(outro)).toEqual(['Estações Gastronômicas']);
    await usuario.click(within(outro).getByRole('radio', { name: 'Outro grupo' }));
    expect(within(outro).getByRole('textbox', { name: 'Nome do novo grupo' })).toHaveValue('');
    await usuario.type(within(outro).getByRole('textbox', { name: 'Nome do adicional' }), 'Barista');
    await usuario.type(within(outro).getByRole('textbox', { name: 'Valor por convidado' }), '8');
    await usuario.click(guardarDe(outro));
    await waitFor(() => expect(api.adicionais().adicionais).toHaveLength(23));
    expect(api.adicionais().adicionais[22]).toMatchObject({ nome: 'Barista', grupo: '', descricao: '', inclui: [], porConvidado: 8 });
    await waitFor(() =>
      expect(gruposNaTela()).toEqual(['Adicionais: Estações Gastronômicas', 'Adicionais: Carrinhos Gourmet', 'Adicionais: Ilhas Gastronômicas', 'Adicionais: Mesas', 'Adicionais: sem grupo']),
    );
    expect(within(blocoDoGrupo('Sem grupo')).getByRole('heading', { level: 2 })).toHaveTextContent(/^Sem grupo$/);
    expect(nomesDoGrupo('Sem grupo')).toEqual(['Barista']);
    // Editar um adicional sem grupo abre com "Outro grupo" marcado e a caixa do nome vazia
    const doBarista = await ver(usuario, 'Barista');
    await usuario.click(within(doBarista).getByRole('button', { name: 'Editar Barista' }));
    const editorDoBarista = await screen.findByRole('form', { name: 'Editar adicional' });
    expect(grupoMarcado(editorDoBarista)).toEqual(['Outro grupo']);
    expect(within(editorDoBarista).getByRole('textbox', { name: 'Nome do novo grupo' })).toHaveValue('');
    await usuario.click(within(editorDoBarista.closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Editar adicional' })).not.toBeInTheDocument());
    await fechar(usuario);
    await usuario.click(screen.getByRole('button', { name: 'Novo adicional' }));
    await usuario.click(within(janela()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.adicionais().adicionais).toHaveLength(23);
  }, 90_000); // MUDANÇA NO REGRA+: 90 s (eram 30 s): digita muito e estourou sob carga no Regra+

  it('"Editar" num adicional com a conta: a janela larga com tudo da planilha editável (26/10/2026); mudar os percentuais (nome, grupo e descrição também) grava no banco, a cópia marcada acompanha e o valor muda; percentuais inválidos são recusados', async () => {
    // No banco, além dos 21 das planilhas, um adicional de valor fechado criado pela equipe (no grupo Ilhas)
    const MESA: ServicoAdicional = {
      id: 'adicional-mesa',
      nome: 'Mesa de queijos',
      grupo: 'Ilhas',
      descricao: 'Queijos e embutidos da casa.',
      inclui: ['Queijos: brie, gorgonzola e gouda', 'Embutidos: salame e copa', 'Equipe: 1 auxiliar'],
      pax: 100,
      itens: [],
      equipe: [],
      outros: [],
      margemPct: 0,
      comissaoPct: 0,
      impostoPct: 0,
      porConvidado: 105.97,
    };
    const api = prepararApi([pronto(), comPaella()], undefined, undefined, undefined, undefined, undefined, undefined, { adicionais: [...ADICIONAIS_DAS_PLANILHAS, MESA] });
    const { usuario } = await abrirPasso();
    expect(caixa('Paella espanhola')).toBeChecked();
    expect(valorDoTotal('Adicionais')).toBe('R$ 41,98 / convidado');

    const aberta = await ver(usuario, 'Paella espanhola');
    await usuario.click(within(aberta).getByRole('button', { name: 'Editar Paella espanhola' }));
    const editor = await screen.findByRole('form', { name: 'Editar adicional' });
    expect(screen.getByRole('heading', { name: 'Editar Paella espanhola' })).toBeInTheDocument();
    expect(within(editor).getByRole('textbox', { name: 'Nome do adicional' })).toHaveValue('Paella espanhola');
    expect(grupoMarcado(editor)).toEqual(['Estações Gastronômicas']);
    expect(within(editor).queryByRole('textbox', { name: 'Nome do novo grupo' })).not.toBeInTheDocument();
    expect(within(editor).getByRole('textbox', { name: 'Descrição do adicional' })).toHaveValue(PAELLA.descricao);
    // Com a conta da planilha (26/10/2026): a janela larga, o aviso de que tudo da planilha se edita menos os custos, as três
    // tabelas editáveis e os percentuais; sem o valor fechado nem as categorias do que inclui
    expect(editor.closest('[role="dialog"]')?.className).toContain('sm:max-w-5xl');
    expect(within(editor).getByText(TEXTO_DO_EDITOR_DA_PLANILHA)).toBeInTheDocument();
    expect(within(editor).queryByText('Os itens, a equipe e os outros valores vêm da planilha deste adicional. Aqui mudam o nome, o grupo, a descrição e os percentuais da conta.')).not.toBeInTheDocument();
    expect(linhasDoEditor(within(editor).getByRole('table', { name: 'Itens editáveis do adicional' }))).toHaveLength(PAELLA.itens.length);
    expect(linhasDoEditor(within(editor).getByRole('table', { name: 'Equipe editável do adicional' }))).toHaveLength(PAELLA.equipe.length);
    expect(linhasDoEditor(within(editor).getByRole('table', { name: 'Outros valores editáveis do adicional' }))).toHaveLength(PAELLA.outros.length);
    expect(within(editor).getByRole('region', { name: 'Resumo calculado' })).toBeInTheDocument();
    const margem = within(editor).getByRole('textbox', { name: 'Margem do adicional' });
    expect(margem).toHaveValue('40');
    expect(within(editor).getByRole('textbox', { name: 'Comissão do adicional' })).toHaveValue('0');
    expect(within(editor).getByRole('textbox', { name: 'Imposto do adicional' })).toHaveValue('0');
    expect(within(editor).queryByRole('textbox', { name: 'Valor por convidado' })).not.toBeInTheDocument();
    expect(within(editor).queryByRole('list', { name: 'Categorias do adicional' })).not.toBeInTheDocument();
    expect(within(editor).queryByRole('button', { name: 'Adicionar categoria' })).not.toBeInTheDocument();
    // O Guardar fica no rodapé da janela do editor, fora do formulário
    expect(within(editor).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();

    // 100% ou mais, ou algo que não é número, é recusado e nada é gravado
    await usuario.clear(margem);
    await usuario.type(margem, '100');
    await usuario.click(guardarDe(editor));
    expect(within(editor).getByRole('alert')).toHaveTextContent('Os percentuais precisam ser menores que 100.');
    await usuario.clear(margem);
    await usuario.type(margem, 'abc');
    await usuario.click(guardarDe(editor));
    expect(within(editor).getByRole('alert')).toHaveTextContent('Os percentuais precisam ser números.');
    expect(api.pedidos).not.toContain('PUT /api/adicionais');

    await usuario.clear(margem);
    await usuario.type(margem, '50');
    // O resumo calculado já mostra a margem nova antes de guardar (R$ 2.519,01 ÷ 0,5 = R$ 5.038,02)
    expect(valorDoResumo(within(editor).getByRole('region', { name: 'Resumo calculado' }), 'Margem 50%')).toBe('R$ 5.038,02');
    await usuario.click(guardarDe(editor));
    // Sem mexer nas linhas da planilha, os itens, a equipe e os outros valores voltam iguais ao banco
    await waitFor(() => esperarAdicional(api.adicionais().adicionais.find((adicional) => adicional.id === 'estacao-paella'), { ...PAELLA, margemPct: 50 }));
    expect(api.pedidos).toContain('PUT /api/adicionais');
    // As janelas fecham; a cópia da proposta acompanha, e o valor muda no total do evento e na janela (R$ 2.519,01 ÷ 0,5 ÷ 100 = R$ 50,38)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => esperarAdicional(api.cardapios.get('p1')?.adicionaisEscolhidos[0], { ...PAELLA, margemPct: 50 }), { timeout: 3_000 });
    expect(api.cardapios.get('p1')?.adicionaisEscolhidos).toHaveLength(1);
    await waitFor(() => expect(valorDoTotal('Adicionais')).toBe('R$ 50,38 / convidado'));
    expect(valorDoTotal('Total')).toBe('R$ 113,77 / convidado');
    expect(totalDoEvento()).toHaveTextContent('100 convidados · R$ 11.377,20');
    expect(caixa('Paella espanhola')).toBeChecked();
    expect(gruposNaTela()).toEqual(['Adicionais: Estações Gastronômicas', 'Adicionais: Carrinhos Gourmet', 'Adicionais: Ilhas Gastronômicas']);
    const editada = await ver(usuario, 'Paella espanhola');
    expect(editada).toHaveTextContent('R$ 50,38 por convidado');
    expect(editada).toHaveTextContent('R$ 5.038,02 para 100 convidados');
    expect(valorDoResumo(within(editada).getByRole('region', { name: 'Conta do adicional' }), 'Margem 50%')).toBe('R$ 5.038,02');
    await fechar(usuario);

    // Numa ilha, o editor é o mesmo dos da planilha (06/10/2026): os percentuais e, desde 26/10/2026, as linhas da planilha
    // dela editáveis (com as categorias, a unidade em ml e os por pessoa com vírgula); sem o valor fechado nem as categorias do que inclui
    const daIlha = await ver(usuario, 'Ilha de sobremesas e mesa de café');
    await usuario.click(within(daIlha).getByRole('button', { name: 'Editar Ilha de sobremesas e mesa de café' }));
    const daIlhaEditor = await screen.findByRole('form', { name: 'Editar adicional' });
    expect(within(daIlhaEditor).getByText(TEXTO_DO_EDITOR_DA_PLANILHA)).toBeInTheDocument();
    expect(within(daIlhaEditor).getByRole('textbox', { name: 'Margem do adicional' })).toHaveValue('50');
    expect(within(daIlhaEditor).queryByRole('textbox', { name: 'Valor por convidado' })).not.toBeInTheDocument();
    expect(within(daIlhaEditor).queryByRole('list', { name: 'Categorias do adicional' })).not.toBeInTheDocument();
    const itensDaIlha = within(daIlhaEditor).getByRole('table', { name: 'Itens editáveis do adicional' });
    expect(linhasDoEditor(itensDaIlha)).toHaveLength(ILHA.itens.length);
    expect(within(daIlhaEditor).getByRole('textbox', { name: 'Categoria do item 1' })).toHaveValue('Sobremesas individuais');
    expect(within(daIlhaEditor).getByRole('textbox', { name: 'Item 1' })).toHaveValue('Verrine de mousse de chocolate, suspiro e frutas vermelhas');
    expect(within(daIlhaEditor).getByRole('textbox', { name: 'Por pessoa do item 10' })).toHaveValue('0,6');
    expect(within(daIlhaEditor).getByRole('combobox', { name: 'Unidade do item 11' })).toHaveValue('ML');
    expect(within(daIlhaEditor).getByRole('textbox', { name: 'Categoria do item 12' })).toHaveValue('Mesa de café');
    expect(calculadoNaTela(itensDaIlha, 12)).toBe('R$ 50,00');
    expect(linhasDoEditor(within(daIlhaEditor).getByRole('table', { name: 'Equipe editável do adicional' }))).toHaveLength(ILHA.equipe.length);
    expect(linhasDoEditor(within(daIlhaEditor).getByRole('table', { name: 'Outros valores editáveis do adicional' }))).toHaveLength(ILHA.outros.length);
    expect(valorDoResumo(within(daIlhaEditor).getByRole('region', { name: 'Resumo calculado' }), 'Por convidado (100 da planilha)')).toBe(dinheiro(contaDoAdicional(ILHA, 100).porConvidado));
    // "Adicionar item" abre uma linha vazia com a categoria da última ("Mesa de café"), em g e sem custo ainda
    await usuario.click(within(daIlhaEditor).getByRole('button', { name: 'Adicionar item' }));
    expect(linhasDoEditor(itensDaIlha)).toHaveLength(ILHA.itens.length + 1);
    expect(within(daIlhaEditor).getByRole('textbox', { name: 'Categoria do item 13' })).toHaveValue('Mesa de café');
    expect(within(daIlhaEditor).getByRole('textbox', { name: 'Item 13' })).toHaveValue('');
    expect(within(daIlhaEditor).getByRole('combobox', { name: 'Unidade do item 13' })).toHaveValue('G');
    expect(calculadoNaTela(itensDaIlha, 13)).toBe('—');
    // Cancelar não grava a linha
    await usuario.click(within(daIlhaEditor.closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Editar adicional' })).not.toBeInTheDocument());
    expect(api.adicionais().adicionais.find((adicional) => adicional.id === 'ilha-sobremesas')).toEqual(ILHA);
    if (screen.queryByRole('dialog')) await fechar(usuario);

    // Editar um de valor fechado que não está marcado (a mesa criada pela equipe) muda só o banco: o valor, o que inclui e o grupo (que move a linha de bloco)
    const daMesa = await ver(usuario, 'Mesa de queijos', 'Ilhas Gastronômicas');
    await usuario.click(within(daMesa).getByRole('button', { name: 'Editar Mesa de queijos' }));
    const outro = await screen.findByRole('form', { name: 'Editar adicional' });
    expect(within(outro).queryByRole('textbox', { name: 'Margem do adicional' })).not.toBeInTheDocument();
    expect(within(outro).queryByRole('textbox', { name: 'O que o adicional inclui' })).not.toBeInTheDocument();
    // Cada linha de `inclui` ("Categoria: texto") volta separada nas duas caixas da linha dela
    const linhasDeCategoria = within(within(outro).getByRole('list', { name: 'Categorias do adicional' })).getAllByRole('listitem');
    expect(linhasDeCategoria).toHaveLength(MESA.inclui.length);
    expect(linhasDeCategoria.map((uma) => within(uma).getAllByRole('textbox').map((caixa) => (caixa as HTMLInputElement).value))).toEqual(
      MESA.inclui.map((inclui) => [inclui.slice(0, inclui.indexOf(':')), inclui.slice(inclui.indexOf(':') + 1).trim()]),
    );
    expect(within(outro).getByRole('textbox', { name: 'Categoria 3' })).toHaveValue('Equipe');
    expect(within(outro).getByRole('textbox', { name: 'O que entra 3' })).toHaveValue('1 auxiliar');
    expect(within(outro).getByRole('button', { name: 'Tirar categoria 1' })).toBeEnabled();
    const valor = within(outro).getByRole('textbox', { name: 'Valor por convidado' });
    expect(valor).toHaveValue('105,97');
    await usuario.clear(valor);
    await usuario.type(valor, '110');
    // O grupo guardado "Ilhas" aparece marcado como "Ilhas Gastronômicas"; "Outro grupo" leva ao nome digitado
    expect(grupoMarcado(outro)).toEqual(['Ilhas Gastronômicas']);
    await usuario.click(within(outro).getByRole('radio', { name: 'Outro grupo' }));
    expect(grupoMarcado(outro)).toEqual(['Outro grupo']);
    await usuario.type(within(outro).getByRole('textbox', { name: 'Nome do novo grupo' }), 'Mesas');
    await usuario.click(guardarDe(outro));
    // As linhas do que inclui voltam iguais ("Categoria: texto"), e só o grupo e o valor mudam
    await waitFor(() => expect(api.adicionais().adicionais.find((adicional) => adicional.id === 'adicional-mesa')).toEqual({ ...MESA, grupo: 'Mesas', porConvidado: 110 }));
    await waitFor(() => expect(gruposNaTela()).toEqual(['Adicionais: Estações Gastronômicas', 'Adicionais: Carrinhos Gourmet', 'Adicionais: Ilhas Gastronômicas', 'Adicionais: Mesas']));
    expect(nomesDoGrupo('Ilhas Gastronômicas')).toEqual(ILHAS);
    expect(cabecalhoDoGrupo('Ilhas Gastronômicas')).toHaveTextContent('3 opções disponíveis');
    expect(nomesDoGrupo('Mesas')).toEqual(['Mesa de queijos']);
    expect(api.cardapios.get('p1')?.adicionaisEscolhidos.map((adicional) => adicional.id)).toEqual(['estacao-paella']);
  }, 60_000);

  it('o editor dos da planilha (26/10/2026) traz os itens, a equipe e os outros valores com os valores da planilha; mudar o preço de um item recalcula o custo dele na proporção e o "Resumo calculado"; tirar uma função, adicionar um outro valor e guardar grava no banco (PUT) e a conta muda na lista e na janela', async () => {
    const api = prepararApi([pronto(), comPaella()]);
    const { usuario } = await abrirPasso();
    expect(valorDoTotal('Adicionais')).toBe('R$ 41,98 / convidado');
    const aberta = await ver(usuario, 'Paella espanhola');
    await usuario.click(within(aberta).getByRole('button', { name: 'Editar Paella espanhola' }));
    const editor = await screen.findByRole('form', { name: 'Editar adicional' });
    const campo = (nome: string) => within(editor).getByRole('textbox', { name: nome });
    const escolha = (nome: string) => within(editor).getByRole('combobox', { name: nome }) as HTMLSelectElement;

    // (1) Os itens: uma linha por item da planilha, com categoria, nome, unidade, por pessoa, peso, preço, o custo calculado e o botão de tirar
    const itens = within(editor).getByRole('table', { name: 'Itens editáveis do adicional' });
    expect(within(itens).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual(['Categoria', 'Item', 'Und', 'Por pessoa', 'Peso unit.', 'Preço unit.', 'Custo', '']);
    expect(linhasDoEditor(itens)).toHaveLength(PAELLA.itens.length);
    expect(campo('Categoria do item 1')).toHaveValue('');
    expect(campo('Item 1')).toHaveValue(PAELLA.itens[0].nome);
    expect(escolha('Unidade do item 1')).toHaveValue('G');
    expect(Array.from(escolha('Unidade do item 1').options).map((opcao) => [opcao.value, opcao.textContent])).toEqual([
      ['G', 'g'],
      ['ML', 'ml'],
      ['UN', 'un'],
    ]);
    expect(campo('Por pessoa do item 1')).toHaveValue('1');
    expect(campo('Peso unitário do item 1')).toHaveValue('80');
    expect(campo('Preço unitário do item 1')).toHaveValue('13,86');
    expect(calculadoNaTela(itens, 1)).toBe('R$ 110,88');
    // O custo é só texto: não há caixa para ele
    expect(within(editor).queryByRole('textbox', { name: /^Custo/ })).not.toBeInTheDocument();
    expect(campo('Item 2')).toHaveValue('Paella espanhola: lulas');
    expect(campo('Preço unitário do item 2')).toHaveValue('45');
    expect(calculadoNaTela(itens, 2)).toBe('R$ 67,50');
    expect(campo('Preço unitário do item 7')).toHaveValue('36,49');
    expect(calculadoNaTela(itens, 7)).toBe('R$ 18,25');
    expect(within(itens).getByRole('button', { name: 'Tirar item 9' })).toBeInTheDocument();
    expect(within(itens).queryByRole('button', { name: 'Tirar item 10' })).not.toBeInTheDocument();
    // A equipe: função, quantidade, diárias, diária e o total calculado
    const equipe = within(editor).getByRole('table', { name: 'Equipe editável do adicional' });
    expect(within(equipe).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual(['Função', 'Qtde', 'Diárias', 'Diária', 'Total', '']);
    expect(linhasDoEditor(equipe)).toHaveLength(2);
    expect(campo('Função 1')).toHaveValue('Chef');
    expect(campo('Quantidade da função 1')).toHaveValue('1');
    expect(campo('Diárias da função 1')).toHaveValue('1');
    expect(campo('Diária da função 1')).toHaveValue('400');
    expect(calculadoNaTela(equipe, 1)).toBe('R$ 400,00');
    expect(campo('Função 2')).toHaveValue('Auxiliar');
    expect(campo('Diária da função 2')).toHaveValue('240');
    expect(calculadoNaTela(equipe, 2)).toBe('R$ 240,00');
    // Os outros valores: nome, quantidade, unitário, como se cobra e o total calculado
    const outros = within(editor).getByRole('table', { name: 'Outros valores editáveis do adicional' });
    expect(within(outros).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual(['Serviço / item', 'Qtde', 'Unitário', 'Como', 'Total', '']);
    expect(linhasDoEditor(outros)).toHaveLength(4);
    expect(campo('Outro valor 1')).toHaveValue('Louças e materiais');
    expect(campo('Quantidade do outro valor 1')).toHaveValue('1');
    expect(campo('Unitário do outro valor 1')).toHaveValue('8');
    expect(escolha('Como do outro valor 1')).toHaveValue('convidado');
    expect(Array.from(escolha('Como do outro valor 1').options).map((opcao) => [opcao.value, opcao.textContent])).toEqual([
      ['convidado', 'por convidado'],
      ['evento', 'por evento'],
    ]);
    expect(calculadoNaTela(outros, 1)).toBe('R$ 800,00');
    expect(campo('Outro valor 3')).toHaveValue('Descartáveis e limpeza');
    expect(campo('Unitário do outro valor 3')).toHaveValue('0,5');
    expect(calculadoNaTela(outros, 3)).toBe('R$ 50,00');
    // Os percentuais e o resumo calculado, como a conta da planilha
    expect(within(editor).getByRole('textbox', { name: 'Margem do adicional' })).toHaveValue('40');
    const resumo = within(editor).getByRole('region', { name: 'Resumo calculado' });
    expect(valorDoResumo(resumo, 'Custo total')).toBe('R$ 2.519,01');
    expect(valorDoResumo(resumo, 'Margem 40%')).toBe('R$ 4.198,35');
    expect(valorDoResumo(resumo, 'Com comissão e imposto')).toBe('R$ 4.198,35');
    expect(valorDoResumo(resumo, 'Por convidado (100 da planilha)')).toBe('R$ 41,98');

    // (2) Dobrar o preço unitário das Lulas dobra o custo da linha (R$ 67,50 → R$ 135,00, na proporção da planilha) e o resumo acompanha:
    // os alimentos sobem R$ 67,50 (custo total R$ 2.586,51; ÷ 0,6 = R$ 4.310,85; ÷ 100 = R$ 43,11)
    const preco = campo('Preço unitário do item 2');
    await usuario.clear(preco);
    await usuario.type(preco, '90');
    expect(calculadoNaTela(itens, 2)).toBe('R$ 135,00');
    expect(valorDoResumo(resumo, 'Custo total')).toBe('R$ 2.586,51');
    expect(valorDoResumo(resumo, 'Margem 40%')).toBe('R$ 4.310,85');
    expect(valorDoResumo(resumo, 'Com comissão e imposto')).toBe('R$ 4.310,85');
    expect(valorDoResumo(resumo, 'Por convidado (100 da planilha)')).toBe('R$ 43,11');
    // Um número inválido deixa o custo da linha "—" e vale 0 no resumo (R$ 2.519,01 − R$ 67,50 = R$ 2.451,51)
    await usuario.type(preco, 'x');
    expect(preco).toHaveValue('90x');
    expect(calculadoNaTela(itens, 2)).toBe('—');
    expect(valorDoResumo(resumo, 'Custo total')).toBe('R$ 2.451,51');
    await usuario.clear(preco);
    await usuario.type(preco, '90');
    expect(calculadoNaTela(itens, 2)).toBe('R$ 135,00');
    // A vírgula vale como decimal: 1,5 por pessoa nas Lulas = 1,5 × R$ 135,00
    const porPessoa = campo('Por pessoa do item 2');
    await usuario.clear(porPessoa);
    await usuario.type(porPessoa, '1,5');
    expect(calculadoNaTela(itens, 2)).toBe('R$ 202,50');
    await usuario.clear(porPessoa);
    await usuario.type(porPessoa, '1');
    expect(calculadoNaTela(itens, 2)).toBe('R$ 135,00');

    // (3) Tirar o Auxiliar da equipe; adicionar o outro valor "Gelo" a R$ 2,00 por convidado; uma linha de item vazia, que sai ao guardar
    await usuario.click(within(equipe).getByRole('button', { name: 'Tirar função 2' }));
    expect(linhasDoEditor(equipe)).toHaveLength(1);
    expect(campo('Função 1')).toHaveValue('Chef');
    expect(within(editor).queryByRole('textbox', { name: 'Função 2' })).not.toBeInTheDocument();
    expect(valorDoResumo(resumo, 'Custo total')).toBe('R$ 2.346,51');
    await usuario.click(within(editor).getByRole('button', { name: 'Adicionar outro valor' }));
    expect(linhasDoEditor(outros)).toHaveLength(5);
    expect(campo('Outro valor 5')).toHaveValue('');
    expect(campo('Quantidade do outro valor 5')).toHaveValue('1');
    expect(campo('Unitário do outro valor 5')).toHaveValue('');
    expect(escolha('Como do outro valor 5')).toHaveValue('convidado');
    expect(calculadoNaTela(outros, 5)).toBe('R$ 0,00');
    await usuario.type(campo('Outro valor 5'), 'Gelo');
    await usuario.type(campo('Unitário do outro valor 5'), '2');
    expect(calculadoNaTela(outros, 5)).toBe('R$ 200,00');
    // Por evento, o total não multiplica pelos convidados
    await usuario.selectOptions(escolha('Como do outro valor 5'), 'evento');
    expect(calculadoNaTela(outros, 5)).toBe('R$ 2,00');
    await usuario.selectOptions(escolha('Como do outro valor 5'), 'convidado');
    expect(calculadoNaTela(outros, 5)).toBe('R$ 200,00');
    await usuario.click(within(editor).getByRole('button', { name: 'Adicionar item' }));
    expect(linhasDoEditor(itens)).toHaveLength(PAELLA.itens.length + 1);
    expect(campo('Item 10')).toHaveValue('');
    expect(escolha('Unidade do item 10')).toHaveValue('G');
    expect(calculadoNaTela(itens, 10)).toBe('—');

    // O que se espera no banco; o resumo calculado já bate com a conta dele (R$ 2.546,51 ÷ 0,6 ÷ 100 = R$ 42,44)
    const esperada: ServicoAdicional = {
      ...PAELLA,
      itens: PAELLA.itens.map((item, i) => (i === 1 ? { ...item, precoUnitario: 90, custo: 135 } : item)),
      equipe: [PAELLA.equipe[0]],
      outros: [...PAELLA.outros, { nome: 'Gelo', quantidade: 1, unitario: 2, porConvidado: true, grupoResumo: 'cmv' }],
    };
    const conta = contaDoAdicional(esperada, 100);
    expect(dinheiro(conta.subtotal)).toBe('R$ 2.546,51');
    expect(dinheiro(conta.porConvidado)).toBe('R$ 42,44');
    expect(valorDoResumo(resumo, 'Custo total')).toBe(dinheiro(conta.subtotal));
    expect(valorDoResumo(resumo, 'Por convidado (100 da planilha)')).toBe(dinheiro(conta.porConvidado));
    expect(api.pedidos).not.toContain('PUT /api/adicionais');

    await usuario.click(guardarDe(editor));
    expect(within(editor).queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => esperarAdicional(api.adicionais().adicionais.find((adicional) => adicional.id === 'estacao-paella'), esperada));
    expect(api.pedidos).toContain('PUT /api/adicionais');
    expect(api.adicionais().adicionais).toHaveLength(21);
    // As janelas fecham; a cópia marcada na proposta acompanha e a lista mostra o valor novo
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => esperarAdicional(api.cardapios.get('p1')?.adicionaisEscolhidos[0], esperada), { timeout: 3_000 });
    await waitFor(() => expect(valorDoTotal('Adicionais')).toBe(`${dinheiro(conta.porConvidado)} / convidado`));
    expect(valorDoTotal('Adicionais')).toBe('R$ 42,44 / convidado');
    expect(selecionados()).toBe('1 adicional selecionado · R$ 42,44 por convidado');
    // O total do evento: o cardápio (R$ 6.339,18) mais os adicionais (R$ 4.244,18)
    expect(totalDoEvento()).toHaveTextContent('100 convidados · R$ 10.583,37');
    expect(valorDoTotal('Total')).toBe('R$ 105,83 / convidado');
    expect(caixa('Paella espanhola')).toBeChecked();
    // A janela do adicional mostra a planilha nova: as Lulas a R$ 90,00, só o Chef, o Gelo entre os outros valores e a conta
    const editada = await ver(usuario, 'Paella espanhola');
    expect(editada).toHaveTextContent(`${dinheiro(conta.porConvidado)} por convidado`);
    expect(editada).toHaveTextContent(`${dinheiro(conta.total)} para 100 convidados`);
    expect(linhasDaTabela(within(editada).getByRole('table', { name: 'Itens do adicional' }))[1]).toEqual(['Paella espanhola: lulas', '1', '15 g', 'R$ 90,00', 'R$ 135,00']);
    expect(linhasDaTabela(within(editada).getByRole('table', { name: 'Itens do adicional' }))).toHaveLength(PAELLA.itens.length + 1);
    expect(linhasDaTabela(within(editada).getByRole('table', { name: 'Equipe do adicional' }))).toEqual([
      ['Chef', '1', 'R$ 400,00', 'R$ 400,00'],
      ['Equipe', 'R$ 400,00'],
    ]);
    const outrosNaJanela = linhasDaTabela(within(editada).getByRole('table', { name: 'Outros valores do adicional' }));
    expect(outrosNaJanela).toContainEqual(['Gelo', 'R$ 2,00', 'por convidado × 100', 'R$ 200,00']);
    expect(outrosNaJanela[outrosNaJanela.length - 1]).toEqual(['Outros valores', 'R$ 1.250,00']);
    const contaNaJanela = within(editada).getByRole('region', { name: 'Conta do adicional' });
    expect(valorDoResumo(contaNaJanela, 'Custo total')).toBe('R$ 2.546,51');
    expect(valorDoResumo(contaNaJanela, 'Margem 40%')).toBe(dinheiro(conta.total));
    await fechar(usuario);
  }, 60_000);

  it('o editor dos da planilha recusa, sem gravar: item preenchido sem nome, números inválidos nos itens, pessoa da equipe incompleta e outro valor incompleto; corrigido, guarda a linha nova com o custo calculado (g e un), a categoria aparada e a linha vazia de fora', async () => {
    const api = prepararApi([pronto(), comConvidados()]);
    const { usuario } = await abrirPasso();
    const aberta = await ver(usuario, 'Paella espanhola');
    await usuario.click(within(aberta).getByRole('button', { name: 'Editar Paella espanhola' }));
    const editor = await screen.findByRole('form', { name: 'Editar adicional' });
    const campo = (nome: string) => within(editor).getByRole('textbox', { name: nome });
    const escolha = (nome: string) => within(editor).getByRole('combobox', { name: nome }) as HTMLSelectElement;
    const itens = within(editor).getByRole('table', { name: 'Itens editáveis do adicional' });
    const guardar = async () => usuario.click(guardarDe(editor));
    const alerta = () => within(editor).getByRole('alert');

    // Um item com preço e sem nome
    await usuario.click(within(editor).getByRole('button', { name: 'Adicionar item' }));
    await usuario.type(campo('Preço unitário do item 10'), '10');
    await guardar();
    expect(alerta()).toHaveTextContent('Cada item precisa de um nome.');
    // Com o nome, faltam os números (por pessoa e peso vazios)
    await usuario.type(campo('Item 10'), 'Azeite');
    await guardar();
    expect(alerta()).toHaveTextContent('Os números dos itens (por pessoa, peso e preço) precisam ser válidos.');
    await usuario.type(campo('Por pessoa do item 10'), '1');
    await usuario.type(campo('Peso unitário do item 10'), '5');
    expect(calculadoNaTela(itens, 10)).toBe('R$ 5,00');
    // Um preço que não é número também é recusado
    const preco = campo('Preço unitário do item 10');
    await usuario.clear(preco);
    await usuario.type(preco, 'abc');
    expect(calculadoNaTela(itens, 10)).toBe('—');
    await guardar();
    expect(alerta()).toHaveTextContent('Os números dos itens (por pessoa, peso e preço) precisam ser válidos.');
    // Na linha nova em g, o custo é por pessoa × 100 × peso ÷ 1.000 × preço (1 × 100 × 5 g ÷ 1.000 × R$ 10 = R$ 5,00); em un, por pessoa × 100 × preço
    await usuario.clear(preco);
    await usuario.type(preco, '10');
    expect(calculadoNaTela(itens, 10)).toBe('R$ 5,00');
    await usuario.selectOptions(escolha('Unidade do item 10'), 'UN');
    expect(calculadoNaTela(itens, 10)).toBe('R$ 1.000,00');
    await usuario.selectOptions(escolha('Unidade do item 10'), 'G');
    expect(calculadoNaTela(itens, 10)).toBe('R$ 5,00');
    await usuario.type(campo('Categoria do item 10'), ' Temperos ');

    // Uma função nova sem nome e sem a diária
    await usuario.click(within(editor).getByRole('button', { name: 'Adicionar função' }));
    expect(campo('Função 3')).toHaveValue('');
    expect(campo('Quantidade da função 3')).toHaveValue('1');
    expect(campo('Diárias da função 3')).toHaveValue('1');
    expect(campo('Diária da função 3')).toHaveValue('');
    await guardar();
    expect(alerta()).toHaveTextContent('Cada pessoa da equipe precisa de função, quantidade, diárias e valor da diária.');
    await usuario.type(campo('Função 3'), 'Garçom');
    await guardar();
    expect(alerta()).toHaveTextContent('Cada pessoa da equipe precisa de função, quantidade, diárias e valor da diária.');
    await usuario.type(campo('Diária da função 3'), '150');

    // Um outro valor novo sem nome e sem o unitário
    await usuario.click(within(editor).getByRole('button', { name: 'Adicionar outro valor' }));
    await guardar();
    expect(alerta()).toHaveTextContent('Cada outro valor precisa de nome, quantidade e valor unitário.');
    await usuario.type(campo('Outro valor 5'), 'Gelo');
    await guardar();
    expect(alerta()).toHaveTextContent('Cada outro valor precisa de nome, quantidade e valor unitário.');
    // Nada foi gravado até aqui
    expect(api.pedidos).not.toContain('PUT /api/adicionais');
    expect(api.adicionais().adicionais.find((adicional) => adicional.id === 'estacao-paella')).toEqual(PAELLA);

    // Tirar o outro valor incompleto e deixar uma linha de item vazia: aí guarda
    await usuario.click(within(editor).getByRole('button', { name: 'Tirar outro valor 5' }));
    await usuario.click(within(editor).getByRole('button', { name: 'Adicionar item' }));
    expect(campo('Categoria do item 11')).toHaveValue(' Temperos ');
    expect(calculadoNaTela(itens, 11)).toBe('—');
    await guardar();
    const esperada: ServicoAdicional = {
      ...PAELLA,
      itens: [...PAELLA.itens, { categoria: 'Temperos', nome: 'Azeite', und: 'G', porPax: 1, pesoUnitario: 5, precoUnitario: 10, custo: 5 }],
      equipe: [...PAELLA.equipe, { nome: 'Garçom', quantidade: 1, diarias: 1, valorDiaria: 150 }],
    };
    await waitFor(() => esperarAdicional(api.adicionais().adicionais.find((adicional) => adicional.id === 'estacao-paella'), esperada));
    expect(api.pedidos).toContain('PUT /api/adicionais');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // A Paella não estava marcada: a proposta não muda
    expect(api.cardapios.get('p1')?.adicionaisEscolhidos ?? []).toEqual([]);
    expect(caixa('Paella espanhola')).not.toBeChecked();
    // Na janela, a linha nova aparece na categoria dela e a conta leva o azeite e o garçom (R$ 2.519,01 + R$ 5,00 + R$ 150,00 = R$ 2.674,01)
    const editada = await ver(usuario, 'Paella espanhola');
    const linhasDosItens = linhasDaTabela(within(editada).getByRole('table', { name: 'Itens do adicional' }));
    expect(linhasDosItens).toContainEqual(['Temperos', 'R$ 5,00']);
    expect(linhasDosItens).toContainEqual(['Azeite', '1', '5 g', 'R$ 10,00', 'R$ 5,00']);
    expect(linhasDaTabela(within(editada).getByRole('table', { name: 'Equipe do adicional' }))).toContainEqual(['Garçom', '1', 'R$ 150,00', 'R$ 150,00']);
    const contaNaJanela = within(editada).getByRole('region', { name: 'Conta do adicional' });
    expect(valorDoResumo(contaNaJanela, 'Custo total')).toBe('R$ 2.674,01');
    expect(valorDoResumo(contaNaJanela, 'Custo total')).toBe(dinheiro(contaDoAdicional(esperada, 100).subtotal));
    await fechar(usuario);
  }, 60_000);

  it('"Excluir" (no rodapé da janela do adicional) pede confirmação ("Excluir …?") e tira do banco; o já marcado nesta proposta continua, como "Fora do banco", até ser desmarcado', async () => {
    const api = prepararApi([pronto(), comPaella()]);
    const { usuario } = await abrirPasso();
    const aberta = await ver(usuario, 'Paella espanhola');
    await usuario.click(within(aberta).getByRole('button', { name: 'Excluir Paella espanhola' }));
    const aviso = (await screen.findByRole('heading', { name: 'Excluir Paella espanhola?' })).closest('[role="dialog"]') as HTMLElement;
    expect(aviso).toHaveTextContent('Ele sai do banco e da lista de todas as propostas novas. As propostas que já o oferecem continuam como estão.');
    // "Cancelar" não tira nada (a janela do adicional continua aberta)
    await usuario.click(within(aviso).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Excluir Paella espanhola?' })).not.toBeInTheDocument());
    expect(api.adicionais().adicionais).toHaveLength(21);
    expect(api.pedidos).not.toContain('PUT /api/adicionais');
    expect(screen.getByRole('heading', { name: 'Paella espanhola' })).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Excluir Paella espanhola' }));
    await usuario.click(await screen.findByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(api.adicionais().adicionais.map((adicional) => adicional.id)).toEqual(ADICIONAIS_DAS_PLANILHAS.map((adicional) => adicional.id).filter((id) => id !== 'estacao-paella')));
    expect(api.pedidos).toContain('PUT /api/adicionais');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Continua marcada nesta proposta, no grupo dela (por último, depois dos do banco), como "Fora do banco"
    await waitFor(() => expect(linha('Paella espanhola')).toHaveTextContent('Fora do banco: vale só nesta proposta'));
    expect(gruposNaTela()).toEqual(['Adicionais: Estações Gastronômicas', 'Adicionais: Carrinhos Gourmet', 'Adicionais: Ilhas Gastronômicas']);
    expect(nomesDoGrupo('Estações Gastronômicas')).toEqual([...ESTACOES.filter((nome) => nome !== 'Paella espanhola'), 'Paella espanhola']);
    expect(cabecalhoDoGrupo('Estações Gastronômicas')).toHaveTextContent('9 opções disponíveis');
    expect(cabecalhoDoGrupo('Estações Gastronômicas')).toHaveTextContent('1 selecionado');
    expect(caixa('Paella espanhola')).toBeChecked();
    expect(valorDoTotal('Adicionais')).toBe('R$ 41,98 / convidado');
    expect(api.cardapios.get('p1')?.adicionaisEscolhidos).toEqual([PAELLA]);
    // A janela dela avisa que saiu do banco, mostra a planilha guardada na proposta e não tem Editar nem Excluir
    const foraDoBanco = await ver(usuario, 'Paella espanhola');
    expect(foraDoBanco).toHaveTextContent('Este adicional saiu do banco: vale só nesta proposta.');
    expect(within(foraDoBanco).getByRole('region', { name: 'Conta do adicional' })).toHaveTextContent('Por convidado R$ 41,98');
    expect(within(foraDoBanco).getByRole('checkbox', { name: 'Oferecer Paella espanhola' })).toBeChecked();
    expect(within(foraDoBanco).queryByRole('button', { name: /^Editar / })).not.toBeInTheDocument();
    expect(within(foraDoBanco).queryByRole('button', { name: /^Excluir / })).not.toBeInTheDocument();
    await fechar(usuario);

    // Desmarcada, sai da lista de vez; o grupo fica com as 8 do banco
    await usuario.click(caixa('Paella espanhola'));
    expect(screen.queryByRole('checkbox', { name: 'Paella espanhola' })).not.toBeInTheDocument();
    expect(nomesDoGrupo('Estações Gastronômicas')).toHaveLength(8);
    expect(cabecalhoDoGrupo('Estações Gastronômicas')).toHaveTextContent('8 opções disponíveis');
    expect(valorDoTotal('Adicionais')).toBe('R$ 0,00 / convidado');
    await waitFor(() => expect(api.cardapios.get('p1')?.adicionaisEscolhidos).toEqual([]), { timeout: 3_000 });
  }, 30_000);

  it('sem o número de convidados, o total do evento fica "—" (o adicional vale o da planilha) e a janela avisa que a conta é para os convidados da planilha', async () => {
    // Pela tela da proposta não se chega aqui sem os convidados (o passo Cliente os exige): o passo é aberto direto
    const { usuario } = abrirPassoDireto({ ...comPaella(), convidados: null }, <PassoAdicionais />);
    await waitFor(() => expect(nomesNaTela()).toHaveLength(21));
    expect(caixa('Paella espanhola')).toBeChecked();
    expect(valorDoTotal('Cardápio')).toBe('— / convidado');
    expect(valorDoTotal('Adicionais')).toBe('R$ 41,98 / convidado');
    expect(valorDoTotal('Total')).toBe('— / convidado');
    expect(totalDoEvento()).not.toHaveTextContent('convidados ·');
    expect(within(totalDoEvento()).queryByRole('button', { name: 'Continuar →' })).not.toBeInTheDocument();
    // As linhas não mostram valor nenhum (ele fica na janela, como o da planilha)
    expect(linha('Paella espanhola')).not.toHaveTextContent('R$');
    expect(linha('Paella espanhola')).not.toHaveTextContent('para 100');
    const aberta = await ver(usuario, 'Paella espanhola');
    expect(aberta).toHaveTextContent('R$ 41,98 por convidado');
    expect(aberta).toHaveTextContent('R$ 4.198,35 para 100 convidados (os da planilha)');
  });
});

describe('passo Resumo da proposta (pedido de 05/10/2026)', () => {
  /** A proposta com o cliente, o evento, 100 convidados, a Paella marcada, 10% de imposto e a forma de pagamento. */
  const comResumo = (): Cardapio => {
    const base = comPaella();
    return {
      ...base,
      evento: { cliente: 'Ana Souza', tipoEvento: 'Casamento', data: '2026-12-22', horario: '19:30', horarioFim: '23:00', local: 'Espaço Jardim', cidade: 'Campinas' },
      percentuais: { ...base.percentuais, impostoPct: 10 },
      proposta: { ...base.proposta, textos: { ...base.proposta.textos, 'investimento.formaPagamento': '50% na assinatura e 50% na véspera.' } },
    };
  };
  /** O documento do resumo (o mesmo do PDF), dentro do passo. */
  const documento = () => screen.getByRole('article', { name: 'Resumo do evento para o cliente' });
  const secao = (nome: string) => within(documento()).getByRole('region', { name: nome });
  const valores = () => within(documento()).getByRole('table', { name: 'Valores do evento' });
  const linhaDe = (texto: string) => within(valores()).getByText(texto).closest('tr') as HTMLElement;
  /** Os pares rótulo → valor da lista de dados do evento. */
  const dadosDoEvento = () => [...secao('Dados do evento').querySelectorAll('dt')].map((rotulo) => [rotulo.textContent, rotulo.nextElementSibling?.textContent]);

  it('mostra o mesmo documento do PDF (06/10/2026): o buffet, o evento, o cardápio, cada adicional contratado (com o grupo) e os valores com uma linha por adicional e o total; embaixo, os encargos à parte, o pagamento e a validade', async () => {
    prepararApi([pronto(), comResumo()]);
    // Com o cliente, os horários e os convidados, a proposta abre sem o passo Cliente: o Resumo é o 3º
    abrirApp(caminhos.proposta('p1') + '?passo=resumo');
    expect(await screen.findByRole('button', { name: 'Sobre Resumo do evento' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(nomesDosPassos()).toEqual(['1. Cardápio', '2. Adicionais', '3. Resumo', '4. Visual e PDF']);
    expect(within(passos()).getByRole('button', { name: '3. Resumo' })).toHaveAttribute('aria-current', 'step');
    abrirDica('Resumo do evento'); // MUDANÇA NO REGRA+
    expect(screen.getByText('O resumo completo do evento, como o cliente recebe no PDF: o buffet, o evento, o cardápio, os adicionais e os valores.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Baixar PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    expect(screen.queryByText('Informe o número de convidados no passo Cliente para o total do evento.')).not.toBeInTheDocument();

    const resumo = documento();
    expect(within(resumo).getByRole('heading', { level: 2 })).toHaveTextContent('Casamento de Ana Souza');
    expect(resumo).toHaveTextContent(/Emitido em /);
    // O evento: só os dados preenchidos, com a data e os dois horários (06/10/2026)
    expect(dadosDoEvento()).toEqual([
      ['Cliente', 'Ana Souza'],
      ['Data', '22 de dezembro de 2026'],
      ['Horário de início', '19:30'],
      ['Horário final', '23:00'],
      ['Local', 'Espaço Jardim'],
      ['Cidade', 'Campinas'],
      ['Convidados', '100'],
    ]);
    // O cardápio por título e parte
    expect(within(secao('Cardápio')).getByRole('heading', { level: 4 })).toHaveTextContent('Almoço/Jantar');
    expect(secao('Cardápio')).toHaveTextContent('Salada Caprese');
    // A Paella, pela conta da planilha, com o grupo; não há mais "Tirar" aqui (tira-se no passo Adicionais)
    expect(within(secao('Adicionais')).getByRole('heading', { name: 'Adicionais contratados' })).toBeInTheDocument();
    const contratados = within(secao('Adicionais')).getByRole('table', { name: 'Adicionais contratados' });
    const paella = within(contratados).getByText('Paella espanhola').closest('tr') as HTMLElement;
    expect(paella).toHaveTextContent('Estações Gastronômicas');
    expect(paella).toHaveTextContent('R$ 41,98');
    expect(paella).toHaveTextContent('R$ 4.198,35');
    expect(screen.queryByRole('button', { name: /^Tirar / })).not.toBeInTheDocument();
    // Os valores: o cardápio (R$ 63,39 por convidado, R$ 6.339,18, os mesmos da Planilha), uma linha por adicional e o total
    expect(within(valores()).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual(['Item', 'Por convidado', 'Total']);
    expect(linhaDe('Cardápio')).toHaveTextContent('R$ 63,39');
    expect(linhaDe('Cardápio')).toHaveTextContent('R$ 6.339,18');
    const daPaella = linhaDe('Paella espanhola');
    expect(daPaella).toHaveTextContent('Adicional: Paella espanhola');
    expect(daPaella).toHaveTextContent('R$ 41,98');
    expect(daPaella).toHaveTextContent('R$ 4.198,35');
    expect(linhaDe('Total do evento')).toHaveTextContent('R$ 105,38');
    expect(linhaDe('Total do evento')).toHaveTextContent('R$ 10.537,53');
    // Os encargos são do cardápio e ficam à parte (10% de R$ 6.339,18); o pagamento e a validade vêm dos textos da proposta
    expect(secao('Valores')).toHaveTextContent('Valores para 100 convidados.');
    expect(secao('Valores')).toHaveTextContent('Encargos fiscais do cardápio (10%), somados à parte: R$ 633,92');
    expect(secao('Valores')).toHaveTextContent('Pagamento: 50% na assinatura e 50% na véspera.');
    expect(secao('Valores')).toHaveTextContent('Proposta válida por 10 dias a contar da data de envio.');
    expect(resumo).toHaveTextContent(/Resumo emitido em /);
  }, 20_000);

  it('sem imposto nem forma de pagamento, essas linhas não aparecem; sem cliente nem tipo de evento, o título é o nome da proposta; sem adicional, nem a seção nem a linha dele', async () => {
    // Só os convidados e os dois horários (obrigatórios para chegar ao Resumo)
    prepararApi([pronto(), comConvidados()]);
    abrirApp(caminhos.proposta('p1') + '?passo=4');
    expect(await screen.findByRole('button', { name: 'Sobre Resumo do evento' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    const resumo = documento();
    expect(within(resumo).getByRole('heading', { level: 2 })).toHaveTextContent('Festa de 15 anos — novo cliente');
    expect(dadosDoEvento()).toEqual([
      ['Horário de início', '19:30'],
      ['Horário final', '23:00'],
      ['Convidados', '100'],
    ]);
    expect(within(resumo).queryByRole('region', { name: 'Adicionais' })).not.toBeInTheDocument();
    expect(secao('Valores')).not.toHaveTextContent('Adicional:');
    expect(secao('Valores')).not.toHaveTextContent('Encargos fiscais');
    expect(secao('Valores')).not.toHaveTextContent('Pagamento:');
    expect(secao('Valores')).toHaveTextContent('Proposta válida por 10 dias a contar da data de envio.');
    expect(linhaDe('Total do evento')).toHaveTextContent('R$ 6.339,18');
  });

  it('"Baixar PDF" salva a proposta e abre o resumo do evento para o cliente (/propostas/:id/resumo), fora da moldura (pedido da dona de 06/10/2026)', async () => {
    const api = prepararApi([pronto(), comResumo()]);
    vi.stubGlobal('print', vi.fn());
    const { usuario, endereco } = abrirApp(caminhos.proposta('p1') + '?passo=resumo');
    expect(await screen.findByRole('button', { name: 'Sobre Resumo do evento' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    await usuario.click(await screen.findByRole('button', { name: 'Baixar PDF' })); // MUDANÇA NO REGRA+: a ação chega ao cabeçalho um instante depois do corpo
    await waitFor(() => expect(endereco()).toBe(caminhos.resumo('p1')));
    // A proposta continua gravada como estava (o PDF é feito do que está guardado)
    expect(api.cardapios.get('p1')).toMatchObject({ convidados: 100, evento: { cliente: 'Ana Souza', horario: '19:30', horarioFim: '23:00' } });
    expect(await screen.findByRole('article', { name: 'Resumo do evento para o cliente' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Passos da proposta' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao resumo' })).toHaveAttribute('href', caminhos.proposta('p1') + '?passo=resumo');
  });

  it('sem o número de convidados, avisa e os valores por convidado ficam "—"', async () => {
    abrirPassoDireto({ ...comPaella(), convidados: null }, <PassoResumo />);
    expect(await screen.findByRole('button', { name: 'Sobre Resumo do evento' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.getByText('Informe o número de convidados no passo Cliente para o total do evento.')).toBeInTheDocument();
    expect(within(documento()).getByRole('heading', { level: 2 })).toHaveTextContent('Festa de 15 anos — novo cliente');
    expect(dadosDoEvento().map(([rotulo]) => rotulo)).not.toContain('Convidados');
    expect(secao('Valores')).not.toHaveTextContent('Valores para');
    const celulas = (texto: string) => within(linhaDe(texto)).getAllByRole('cell').map((celula) => celula.textContent);
    expect(celulas('Cardápio')[1]).toBe('—');
    expect(celulas('Total do evento')[1]).toBe('—');
    // A Paella mostra o valor da planilha (os pax dela) e total zero
    expect(celulas('Paella espanhola')[1]).toBe(formatarDinheiro(41.98));
    expect(celulas('Paella espanhola')[2]).toBe(formatarDinheiro(0));
  });
});

describe('o passo da proposta pelo nome no endereço', () => {
  it('?passo=cliente, cardapio, adicionais, resumo ou visual abre o passo certo, com ou sem o passo Cliente', async () => {
    prepararApi([pronto(), comConvidados()]);
    const primeira = abrirApp(caminhos.proposta('p1') + '?passo=visual');
    expect(await screen.findByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '5. Visual e PDF' })).toHaveAttribute('aria-current', 'step');
    primeira.unmount();
    const segunda = abrirApp(caminhos.proposta('p1') + '?passo=resumo');
    expect(await screen.findByRole('button', { name: 'Sobre Resumo do evento' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '4. Resumo' })).toHaveAttribute('aria-current', 'step');
    segunda.unmount();
    const terceira = abrirApp(caminhos.proposta('p1') + '?passo=adicionais');
    expect(await screen.findByRole('button', { name: 'Sobre Adicionais' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '3. Adicionais' })).toHaveAttribute('aria-current', 'step');
    terceira.unmount();
    // Um nome desconhecido abre o primeiro passo
    const quarta = abrirApp(caminhos.proposta('p1') + '?passo=nada');
    expect(await screen.findByRole('button', { name: 'Sobre Dados do cliente' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    quarta.unmount();

    // Na proposta que já tem o cliente, o mesmo nome vale, só que o número muda
    prepararApi([pronto(), comCliente()]);
    const quinta = abrirApp(caminhos.proposta('p1') + '?passo=visual');
    expect(await screen.findByRole('button', { name: 'Sobre Visual e PDF' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '4. Visual e PDF' })).toHaveAttribute('aria-current', 'step');
    quinta.unmount();
    abrirApp(caminhos.proposta('p1') + '?passo=cardapio');
    expect(await screen.findByRole('button', { name: 'Sobre Cardápio da proposta' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(within(passos()).getByRole('button', { name: '1. Cardápio' })).toHaveAttribute('aria-current', 'step');
  }, 20_000);
});
