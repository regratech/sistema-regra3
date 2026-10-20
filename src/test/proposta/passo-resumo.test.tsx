// O resumo do evento (trazido do gerador de cardápios em 16/10/2026): o passo
// mostra o resumo com os totais e o botão do PDF; o documento impresso traz o
// cliente, o logo e o total.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PassoResumo from '@/components/proposta/PassoResumo';
import ResumoImpresso from '@/components/proposta/ResumoImpresso';
import { formatarDinheiro, normalizarAdicional } from '@/proposta/nucleo';
import { fixturaDaProposta } from './fixtura';

// O Intl põe um espaço não separável depois do R$; o toHaveTextContent compara com espaço comum.
const dinheiro = (v: number) => formatarDinheiro(v).replace(/\s/g, ' ');

const PAELLA = normalizarAdicional({ id: 'estacao-paella', nome: 'Paella Espanhola', grupo: 'Estações Gastronômicas', porConvidado: 25 });
// 150 convidados: cardápio 149,90 + paella 25 = 174,90 por convidado.
const INVESTIMENTO = {
  porConvidadoDoCardapio: 149.9,
  adicionais: [{ adicional: PAELLA, porConvidado: 25 }],
  porConvidado: 174.9,
  total: 26235,
};

describe('PassoResumo', () => {
  it('mostra o resumo com os totais e chama o Baixar PDF', { timeout: 30_000 }, () => {
    const onBaixarPdf = vi.fn();
    render(<PassoResumo dados={fixturaDaProposta()} investimento={INVESTIMENTO} onBaixarPdf={onBaixarPdf} />);

    const evento = screen.getByLabelText('Evento');
    expect(evento).toHaveTextContent('Mariana Souza');
    expect(evento).toHaveTextContent('mariana@exemplo.com');
    expect(evento).toHaveTextContent('Espaço Jardim das Flores');
    expect(evento).toHaveTextContent('12 de dezembro de 2026');
    expect(screen.getByLabelText('Cardápio')).toHaveTextContent('Stick caprese');
    expect(within(screen.getByLabelText('Adicionais contratados', { selector: 'table' })).getByText('Paella Espanhola')).toBeInTheDocument();

    expect(screen.getByLabelText('Total do evento')).toHaveTextContent(dinheiro(26235));
    expect(screen.getByLabelText('Total por convidado')).toHaveTextContent(dinheiro(174.9));
    expect(screen.getByLabelText('Investimento')).toHaveTextContent('30% na assinatura do contrato');
    expect(screen.getByLabelText('Condições')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Baixar PDF/ }));
    expect(onBaixarPdf).toHaveBeenCalledTimes(1);
  });

  it('sem convidados avisa que falta o número', { timeout: 30_000 }, () => {
    const dados = fixturaDaProposta();
    render(<PassoResumo dados={{ ...dados, evento: { ...dados.evento, convidados: '' } }} investimento={INVESTIMENTO} onBaixarPdf={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Informe o número de convidados');
  });
});

describe('ResumoImpresso', () => {
  it('traz o buffet com o logo, o cliente e o total', { timeout: 30_000 }, () => {
    const dados = fixturaDaProposta({ buffet: { nome: 'Buffet Sabor da Casa', logo: 'emp1/logo.png', instagram: '@sabordacasa', telefone: '' } });
    render(<ResumoImpresso dados={dados} investimento={INVESTIMENTO} urlDaFoto={(a) => `https://fotos/${a}`} hoje="2026-10-16" />);

    expect(screen.getByAltText('Logo de Buffet Sabor da Casa')).toHaveAttribute('src', 'https://fotos/emp1/logo.png');
    expect(screen.getByRole('heading', { name: 'Casamento de Mariana Souza' })).toBeInTheDocument();
    expect(screen.getByLabelText('Evento')).toHaveTextContent('Mariana Souza');
    expect(screen.getByLabelText('Total do evento')).toHaveTextContent(dinheiro(26235));
    expect(screen.getAllByText(/Emitido em 16 de outubro de 2026|Resumo emitido em 16 de outubro de 2026/).length).toBeGreaterThan(0);
    // Sem travessão no documento (regra de escrita).
    expect(document.body.textContent).not.toContain('—');
  });

  it('as restrições e as bebidas do evento entram no resumo (16/10/2026)', { timeout: 30_000 }, () => {
    const dados = fixturaDaProposta();
    render(<ResumoImpresso dados={{ ...dados, evento: { ...dados.evento, restricoes: 'Glúten', bebidas: 'Água, Refrigerante. Cerveja por conta do cliente' } }}
      investimento={INVESTIMENTO} urlDaFoto={(a) => a} />);
    const doc = screen.getByRole('article', { name: 'Resumo do evento para o cliente' });
    expect(within(doc).getByText('Bebidas')).toBeInTheDocument();
    expect(within(doc).getByText('Água, Refrigerante. Cerveja por conta do cliente')).toBeInTheDocument();
    expect(within(doc).getByText('Restrições alimentares')).toBeInTheDocument();
  });
});
