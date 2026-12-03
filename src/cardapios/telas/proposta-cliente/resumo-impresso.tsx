import { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alerta, Carregando } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { rotuloDoGrupo } from '@/cardapios/nucleo/adicionais';
import { calcularCardapio, type ResultadoCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro, formatarNumero } from '@/cardapios/nucleo/numeros';
import { dataPorExtenso, montarProposta, type DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { useBuffet, useCardapioParaImprimir, useCatalogo } from '@/cardapios/lib/consultas';
import { plural } from '@/cardapios/lib/formato';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { esperarFontesEFotos } from '../proposta/impressao';
import { APOIO_DA_PROPOSTA, hojeNoComputador } from '../proposta/proposta';
import './resumo-impresso.css';

/**
 * Rota /propostas/:id/resumo (pedido da dona de 06/10/2026): o resumo do evento num documento para o cliente, como um
 * recibo comercial (o mesmo que o passo Resumo mostra na tela). Usa só o que o sistema já tem (os mesmos dados e
 * valores da proposta); quando as fontes e o logo carregam, abre a impressão do navegador ("Salvar como PDF").
 */
export function RotaDoResumoImpresso() {
  const { id = '' } = useParams();
  const catalogo = useCatalogo();
  const buffet = useBuffet();
  const consulta = useCardapioParaImprimir(id);
  const voltar = (
    <Button variant="outline" asChild>
      {/* MUDANÇA NO REGRA+: o endereço vem de `caminhos` */}
      <Link to={`${caminhos.proposta(id)}?passo=resumo`}>Voltar ao resumo</Link>
    </Button>
  );
  const falha = consulta.error ?? catalogo.error;
  if (falha) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Alerta>{falha.message}</Alerta>
        {voltar}
      </div>
    );
  }
  if (!consulta.data || !catalogo.data || buffet.isPending) return <Carregando texto="Montando o resumo…" />;
  return <ResumoImpresso cardapio={consulta.data} indice={catalogo.data} buffet={buffet.data ?? null} voltar={voltar} />;
}

function ResumoImpresso({ cardapio, indice, buffet, voltar }: { cardapio: Cardapio; indice: IndiceCatalogo; buffet: PerfilDoBuffet | null; voltar: JSX.Element }) {
  const hoje = hojeNoComputador();
  const { resultado, dados } = useMemo(() => {
    const resultado = calcularCardapio(cardapio, indice);
    return { resultado, dados: montarProposta(cardapio, resultado, indice, hoje, buffet) };
  }, [cardapio, indice, buffet, hoje]);

  useEffect(() => {
    let cancelada = false;
    const tituloAntes = document.title;
    // O nome do arquivo que o navegador sugere para o PDF
    document.title = `Resumo - ${cardapio.nome}`;
    void esperarFontesEFotos().then(() => {
      if (!cancelada) window.print();
    });
    return () => {
      cancelada = true;
      document.title = tituloAntes;
    };
  }, [cardapio.nome]);

  return (
    <div className="resumo-impresso min-h-screen bg-muted/40 py-6 print:bg-white print:py-0">
      {/* MUDANÇA NO REGRA+ (pedido da dona, 02/12: defeito do PDF do gerador): os 6 quadros de margem vazios impedem o Chrome de imprimir o cabeçalho e o rodapé dele (data, título, endereço, número da página) na margem que agora existe; a margem de cima e de baixo está no @page (vale em toda página; antes só a 1ª tinha o respiro da folha e as outras começavam rente à borda). O @page e o fundo branco do papel saíram do CSS global e moram aqui, como no impressao.tsx: saem junto com a tela */}
      <style>{`@page { size: A4; margin: 16mm 0 18mm; @top-left { content: ''; } @top-center { content: ''; } @top-right { content: ''; } @bottom-left { content: ''; } @bottom-center { content: ''; } @bottom-right { content: ''; } }\n@media print { body { background: #fff !important; } }`}</style>
      <div className="barra-do-resumo mx-auto mb-5 flex max-w-[190mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        {voltar}
        <Button onClick={() => window.print()}>Salvar como PDF</Button>
      </div>
      <DocumentoDoResumo cardapio={cardapio} resultado={resultado} dados={dados} hoje={hoje} />
    </div>
  );
}

/** Uma linha "rótulo: valor" dos dados do evento (só entra quando tem valor). */
type Dado = [rotulo: string, valor: string];

/**
 * O documento do resumo do evento (pedido da dona de 06/10/2026): o buffet (logo e contatos), o evento, o cardápio
 * por título e parte (só com itens), os adicionais contratados e os valores — os mesmos valores do cálculo da proposta.
 * Aparece na tela do passo Resumo e vai para o PDF.
 */
export function DocumentoDoResumo({ cardapio, resultado, dados, hoje }: { cardapio: Cardapio; resultado: ResultadoCardapio; dados: DadosProposta; hoje: string }) {
  const { evento, investimento } = dados;
  const convidados = cardapio.convidados ?? 0;
  const extra = resultado.adicionaisEscolhidos;
  // Só os títulos e as partes com itens (as vazias não aparecem)
  const momentos = dados.momentos.map((momento) => ({ ...momento, partes: momento.partes.filter((parte) => parte.itens.length > 0) })).filter((momento) => momento.partes.length > 0);
  const titulo = [evento.tipoEvento, evento.cliente].filter((parte) => parte.trim() !== '').join(' de ') || cardapio.nome;
  const logo = dados.buffet.logo ? APOIO_DA_PROPOSTA.urlDaFoto(dados.buffet.logo) : null;
  const contatosDoBuffet = [dados.buffet.instagram, dados.buffet.telefone].filter((parte) => parte.trim() !== '');
  const rodape = [dados.buffet.nome, ...contatosDoBuffet].filter((parte) => parte.trim() !== '');
  const dadosDoEvento: Dado[] = (
    [
      ['Cliente', evento.cliente],
      ['Telefone', evento.telefone],
      ['E-mail', evento.email],
      ['Data', evento.data],
      ['Horário de início', evento.horario],
      ['Horário final', evento.horarioFim],
      ['Local', evento.local],
      ['Cidade', evento.cidade],
      ['Tipo de recepção', evento.tipoRecepcao],
      ['Cerimonial', evento.cerimonial],
      ['Convidados', convidados > 0 ? formatarNumero(convidados) : ''],
    ] as Dado[]
  ).filter(([, valor]) => valor.trim() !== '');
  const cabecalhoDaTabela = 'text-left text-[8.5pt] uppercase tracking-wide text-[#8a8a8a]';

  return (
    <article className="folha-do-resumo-cardapios mx-auto max-w-[190mm] bg-white px-[14mm] py-[14mm] text-[11pt] leading-relaxed text-[#1c1c1c] shadow-sm" aria-label="Resumo do evento para o cliente">
      {/* Cabeçalho: o buffet à esquerda, o documento à direita */}
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-[#e6e1d6] pb-6">
        <div className="flex items-center gap-4">
          {logo && <img src={logo} alt={`Logo de ${dados.buffet.nome || 'buffet'}`} className="h-[18mm] w-auto max-w-[40mm] object-contain" />}
          <div>
            {dados.buffet.nome.trim() !== '' && <p className="font-titulo text-[16pt] font-semibold leading-tight text-[#1f3b2e]">{dados.buffet.nome}</p>}
            {contatosDoBuffet.length > 0 && <p className="mt-0.5 text-[9.5pt] text-[#6b6b6b]">{contatosDoBuffet.join(' · ')}</p>}
          </div>
        </div>
        <div className="text-right">
          <p className="text-[8.5pt] font-semibold uppercase tracking-[0.18em] text-[#b8791c]">Resumo do evento</p>
          <p className="mt-1 text-[9.5pt] text-[#6b6b6b]">Emitido em {dataPorExtenso(hoje)}</p>
        </div>
      </header>

      <h2 className="mt-7 font-titulo text-[22pt] font-semibold leading-tight text-[#1f3b2e]">{titulo}</h2>

      {/* O evento */}
      {dadosDoEvento.length > 0 && (
        <section className="mt-6" aria-label="Dados do evento">
          <h3 className="resumo-secao">Evento</h3>
          <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-2 sm:grid-cols-3">
            {dadosDoEvento.map(([rotulo, valor]) => (
              <div key={rotulo} className="min-w-0">
                <dt className="text-[8.5pt] uppercase tracking-wide text-[#8a8a8a]">{rotulo}</dt>
                <dd className="break-words font-medium">{valor}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* O cardápio: os itens por título e parte */}
      {momentos.length > 0 && (
        <section className="mt-7" aria-label="Cardápio">
          <h3 className="resumo-secao">Cardápio</h3>
          <div className={`resumo-momentos mt-3 grid gap-5 sm:grid-cols-2${momentos.length === 1 ? ' resumo-um' : ''}`}>
            {momentos.map((momento) => (
              <div key={momento.id} className="resumo-momento">
                <h4 className="font-titulo text-[12.5pt] font-semibold uppercase tracking-wide text-[#1f3b2e]">
                  {momento.titulo}
                  {momento.horario.trim() !== '' && <span className="ml-2 font-sans text-[9pt] font-normal normal-case tracking-normal text-[#6b6b6b]">{momento.horario}</span>}
                </h4>
                {momento.partes.map((parte) => (
                  <div key={parte.id} className="resumo-parte mt-2">
                    {parte.titulo.trim() !== '' && <p className="resumo-titulo-da-parte text-[8.5pt] font-semibold uppercase tracking-wide text-[#b8791c]">{parte.titulo}</p>}
                    <ul className="mt-0.5 list-none pl-0">
                      {parte.itens.map((item) => (
                        <li key={item.id} className="text-[10.5pt] leading-snug">
                          {item.nome}
                          {item.descricao.trim() !== '' && <span className="text-[9pt] text-[#6b6b6b]"> — {item.descricao}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Os adicionais contratados: qual é cada um, o que inclui e o valor */}
      {extra.length > 0 && (
        <section className="mt-7" aria-label="Adicionais">
          <h3 className="resumo-secao">Adicionais contratados</h3>
          <table className="mt-3 w-full border-collapse text-[10.5pt]" aria-label="Adicionais contratados">
            <thead>
              <tr className={cabecalhoDaTabela}>
                <th className="pb-1.5 font-medium">Adicional</th>
                <th className="pb-1.5 text-right font-medium">Por convidado</th>
                <th className="pb-1.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {extra.map((adicional) => {
                const escolhido = cardapio.adicionaisEscolhidos.find((um) => um.id === adicional.id);
                const descricao = dados.adicionais?.itens.find((item) => item.id === adicional.id)?.descricao ?? '';
                return (
                  <tr key={adicional.id} className="break-inside-avoid border-t border-[#efebe2] align-top">
                    <td className="py-2 pr-4">
                      <span className="font-medium">{adicional.nome}</span>
                      {escolhido?.grupo && <span className="ml-2 text-[8.5pt] uppercase tracking-wide text-[#b8791c]">{rotuloDoGrupo(escolhido.grupo)}</span>}
                      {descricao.trim() !== '' && <p className="mt-0.5 text-[9pt] leading-snug text-[#6b6b6b]">{descricao}</p>}
                    </td>
                    <td className="numeros py-2 pr-4 text-right text-[#6b6b6b]">{formatarDinheiro(adicional.porConvidado)}</td>
                    <td className="numeros py-2 text-right">{formatarDinheiro(adicional.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {/* Os valores: o cardápio, cada adicional pelo nome e o total — os mesmos do cálculo da proposta */}
      <section className="mt-7 break-inside-avoid" aria-label="Valores">
        <h3 className="resumo-secao">Valores</h3>
        <table className="mt-3 w-full border-collapse text-[10.5pt]" aria-label="Valores do evento">
          <thead>
            <tr className={cabecalhoDaTabela}>
              <th className="pb-1.5 font-medium">Item</th>
              <th className="pb-1.5 text-right font-medium">Por convidado</th>
              <th className="pb-1.5 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-[#efebe2]">
              <td className="py-2 pr-4">Cardápio</td>
              <td className="numeros py-2 pr-4 text-right text-[#6b6b6b]">{convidados > 0 ? formatarDinheiro(resultado.resumo.porConvidado) : '—'}</td>
              <td className="numeros py-2 text-right">{formatarDinheiro(resultado.resumo.preco)}</td>
            </tr>
            {extra.map((adicional) => (
              <tr key={adicional.id} className="border-t border-[#efebe2]">
                <td className="py-2 pr-4">
                  Adicional: <span className="font-medium">{adicional.nome}</span>
                </td>
                <td className="numeros py-2 pr-4 text-right text-[#6b6b6b]">{formatarDinheiro(adicional.porConvidado)}</td>
                <td className="numeros py-2 text-right">{formatarDinheiro(adicional.total)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-[#1f3b2e]">
              <td className="py-3 pr-4 font-titulo text-[13pt] font-semibold text-[#1f3b2e]">Total do evento</td>
              <td className="numeros py-3 pr-4 text-right text-[#6b6b6b]">{convidados > 0 ? formatarDinheiro(resultado.comAdicionais.porConvidado) : '—'}</td>
              <td className="numeros py-3 text-right font-titulo text-[14pt] font-semibold text-[#1f3b2e]">{formatarDinheiro(resultado.comAdicionais.total)}</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-3 flex flex-col gap-0.5 text-[9.5pt] text-[#6b6b6b]">
          {convidados > 0 && <p>Valores para {plural(convidados, 'convidado', 'convidados')}.</p>}
          {resultado.resumo.encargos > 0 && (
            <p>
              Encargos fiscais do cardápio ({cardapio.percentuais.impostoPct.toLocaleString('pt-BR')}%), somados à parte: {formatarDinheiro(resultado.resumo.encargos)}
            </p>
          )}
          {investimento.formaPagamento.trim() !== '' && <p>Pagamento: {investimento.formaPagamento}</p>}
          {investimento.validade.trim() !== '' && <p>{investimento.validade}</p>}
        </div>
      </section>

      <footer className="mt-10 border-t border-[#e6e1d6] pt-4 text-[8.5pt] text-[#8a8a8a]">
        {rodape.length > 0 && `${rodape.join(' · ')} · `}Resumo emitido em {dataPorExtenso(hoje)}
      </footer>
    </article>
  );
}
