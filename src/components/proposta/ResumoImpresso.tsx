// O resumo do evento num documento para o cliente, como um recibo comercial
// (16/10/2026). Só o documento: quem carrega os dados e abre a impressão é a
// página de impressão, que embrulha este componente; o passo Resumo mostra o
// mesmo documento na tela.
//
// Trazido do gerador de cardápios, 16/10/2026: o DocumentoDoResumo de
// src/features/proposta-cliente/resumo-impresso.tsx. Lá ele lia o cardápio e o
// cálculo do gerador; aqui recebe o DadosProposta e o investimento que o
// Regra+ monta (os mesmos valores das páginas da proposta). Ganhou as
// condições, que no gerador ficavam só na proposta.
import type { ReactNode } from 'react';
import { dataPorExtenso, formatarDinheiro, formatarNumero, lerNumeroBR, type DadosProposta } from '@/proposta/nucleo';
import type { investimentoDaProposta } from '@/proposta/montar';
import { nomeDoGrupo } from '@/components/proposta/AdicionalForm';
import '@/proposta/fontes/fontes.css';
import './resumo-impresso.css';

export interface ResumoImpressoProps {
  dados: DadosProposta;
  investimento: ReturnType<typeof investimentoDaProposta>;
  /** Endereço de uma foto enviada (o logo). */
  urlDaFoto: (arquivo: string) => string;
  /** Os convidados do orçamento; sem eles, os do evento na proposta. */
  convidados?: number;
  /** A data de emissão ("AAAA-MM-DD"); sem ela, hoje. */
  hoje?: string;
}

/** Hoje no computador de quem emite, "AAAA-MM-DD". */
function hojeNoComputador(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const plural = (n: number, um: string, varios: string) => `${formatarNumero(n, 0)} ${n === 1 ? um : varios}`;

/** Uma linha "rótulo: valor" dos dados do evento (só entra quando tem valor). */
type Dado = [rotulo: string, valor: string];

const cinza = 'text-[#6b6b6b]';
const cabecalhoDaTabela = 'text-left text-[8.5pt] uppercase tracking-wide text-[#8a8a8a]';

function Secao({ titulo, children, className = '' }: { titulo: string; children: ReactNode; className?: string }) {
  return (
    <section className={`mt-7 ${className}`} aria-label={titulo}>
      <h3 className="resumo-secao">{titulo}</h3>
      {children}
    </section>
  );
}

export default function ResumoImpresso({ dados, investimento, urlDaFoto, convidados: convidadosDoOrcamento, hoje = hojeNoComputador() }: ResumoImpressoProps) {
  const { evento } = dados;
  const convidados = convidadosDoOrcamento ?? lerNumeroBR(evento.convidados) ?? 0;
  // Só os títulos e as partes com itens (as vazias não aparecem).
  const momentos = dados.momentos
    .map((m) => ({ ...m, partes: m.partes.filter((p) => p.itens.length > 0) }))
    .filter((m) => m.partes.length > 0);
  const titulo = [evento.tipoEvento, evento.cliente].filter((p) => p.trim() !== '').join(' de ') || 'Resumo do evento';
  const logo = dados.buffet.logo ? urlDaFoto(dados.buffet.logo) : '';
  const contatosDoBuffet = [dados.buffet.instagram, dados.buffet.telefone].filter((p) => p.trim() !== '');
  const rodape = [dados.buffet.nome, ...contatosDoBuffet].filter((p) => p.trim() !== '');
  const dadosDoEvento: Dado[] = ([
    ['Cliente', evento.cliente],
    ['Telefone', evento.telefone],
    ['E-mail', evento.email],
    ['Tipo de evento', evento.tipoEvento],
    ['Data', evento.data],
    ['Horário de início', evento.horario],
    ['Horário final', evento.horarioFim],
    ['Local', evento.local],
    ['Cidade', evento.cidade],
    ['Tipo de recepção', evento.tipoRecepcao],
    ['Cerimonial', evento.cerimonial],
    // Pedido da dona, 16/10/2026: as restrições do evento no resumo.
    ['Restrições alimentares', evento.restricoes ?? ''],
    // E as bebidas (pedido da dona, 16/10/2026: "coloca as bebidas no resumo também").
    ['Bebidas', evento.bebidas ?? ''],
    ['Convidados', convidados > 0 ? formatarNumero(convidados, 0) : evento.convidados],
  ] as Dado[]).filter(([, v]) => (v ?? '').trim() !== '');
  const extras = investimento.adicionais;
  const descricaoDoAdicional = (id: string, padrao: string) => dados.adicionais?.itens.find((i) => i.id === id)?.descricao ?? padrao;
  const semConvidados = 'a definir';
  const condicoes = dados.sobreNos.condicoes.filter((c) => c.trim() !== '');

  return (
    <article
      className="resumo-folha mx-auto max-w-[190mm] bg-white px-[8mm] py-[10mm] text-[11pt] leading-relaxed text-[#1c1c1c] shadow-sm sm:px-[14mm] sm:py-[14mm]"
      aria-label="Resumo do evento para o cliente"
    >
      {/* A folha A4 sem margem de página (o navegador não imprime o cabeçalho e o rodapé dele, o respiro é da folha).
          Num <style> daqui, e não no css, para valer só enquanto o resumo está montado. */}
      <style>{'@page { size: A4; margin: 0; }'}</style>

      {/* Cabeçalho: o buffet à esquerda, o documento à direita */}
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-[#e6e1d6] pb-6">
        <div className="flex items-center gap-4">
          {logo && <img src={logo} alt={`Logo de ${dados.buffet.nome || 'buffet'}`} className="h-[18mm] w-auto max-w-[40mm] object-contain" />}
          <div>
            {dados.buffet.nome.trim() !== '' && <p className="resumo-titulo text-[16pt] font-semibold leading-tight text-[#1f3b2e]">{dados.buffet.nome}</p>}
            {contatosDoBuffet.length > 0 && <p className={`mt-0.5 text-[9.5pt] ${cinza}`}>{contatosDoBuffet.join(' · ')}</p>}
          </div>
        </div>
        <div className="text-right">
          <p className="text-[8.5pt] font-semibold uppercase tracking-[0.18em] text-[#b8791c]">Resumo do evento</p>
          <p className={`mt-1 text-[9.5pt] ${cinza}`}>Emitido em {dataPorExtenso(hoje)}</p>
        </div>
      </header>

      <h2 className="resumo-titulo mt-7 text-[22pt] font-semibold leading-tight text-[#1f3b2e]">{titulo}</h2>

      {dadosDoEvento.length > 0 && (
        <Secao titulo="Evento" className="mt-6">
          <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-2 sm:grid-cols-3">
            {dadosDoEvento.map(([rotulo, valor]) => (
              <div key={rotulo} className="min-w-0">
                <dt className="text-[8.5pt] uppercase tracking-wide text-[#8a8a8a]">{rotulo}</dt>
                <dd className="break-words font-medium">{valor}</dd>
              </div>
            ))}
          </dl>
        </Secao>
      )}

      {momentos.length > 0 && (
        <Secao titulo="Cardápio">
          <div className="mt-3 grid gap-5 sm:grid-cols-2">
            {momentos.map((m) => (
              <div key={m.id} className="resumo-quebra">
                <h4 className="resumo-titulo text-[12.5pt] font-semibold uppercase tracking-wide text-[#1f3b2e]">
                  {m.titulo}
                  {m.horario.trim() !== '' && <span className={`ml-2 text-[9pt] font-normal normal-case tracking-normal ${cinza}`} style={{ fontFamily: 'Montserrat, sans-serif' }}>{m.horario}</span>}
                </h4>
                {m.partes.map((p) => (
                  <div key={p.id} className="mt-2">
                    {p.titulo.trim() !== '' && <p className="text-[8.5pt] font-semibold uppercase tracking-wide text-[#b8791c]">{p.titulo}</p>}
                    <ul className="mt-0.5 list-none pl-0">
                      {p.itens.map((item) => (
                        <li key={item.id} className="text-[10.5pt] leading-snug">
                          {item.nome}
                          {item.descricao.trim() !== '' && <span className={`text-[9pt] ${cinza}`}>: {item.descricao}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Secao>
      )}

      {extras.length > 0 && (
        <Secao titulo="Adicionais contratados">
          <table className="mt-3 w-full border-collapse text-[10.5pt]" aria-label="Adicionais contratados">
            <thead>
              <tr className={cabecalhoDaTabela}>
                <th className="pb-1.5 font-medium">Adicional</th>
                <th className="pb-1.5 text-right font-medium">Por convidado</th>
                <th className="pb-1.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {extras.map(({ adicional, porConvidado }) => {
                const descricao = descricaoDoAdicional(adicional.id, adicional.descricao || (adicional.inclui ?? []).join(', '));
                return (
                  <tr key={adicional.id} className="resumo-quebra border-t border-[#efebe2] align-top">
                    <td className="py-2 pr-4">
                      <span className="font-medium">{adicional.nome}</span>
                      {adicional.grupo && <span className="ml-2 text-[8.5pt] uppercase tracking-wide text-[#b8791c]">{nomeDoGrupo(adicional.grupo)}</span>}
                      {descricao.trim() !== '' && <p className={`mt-0.5 text-[9pt] leading-snug ${cinza}`}>{descricao}</p>}
                    </td>
                    <td className={`py-2 pr-4 text-right tabular-nums ${cinza}`}>{formatarDinheiro(porConvidado)}</td>
                    <td className="py-2 text-right tabular-nums">{convidados > 0 ? formatarDinheiro(porConvidado * convidados) : semConvidados}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Secao>
      )}

      {/* Os valores: o cardápio, cada adicional pelo nome e o total, os mesmos das páginas da proposta */}
      <Secao titulo="Investimento" className="resumo-quebra">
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
              <td className={`py-2 pr-4 text-right tabular-nums ${cinza}`}>{convidados > 0 ? formatarDinheiro(investimento.porConvidadoDoCardapio) : semConvidados}</td>
              <td className="py-2 text-right tabular-nums">{convidados > 0 ? formatarDinheiro(investimento.porConvidadoDoCardapio * convidados) : semConvidados}</td>
            </tr>
            {extras.map(({ adicional, porConvidado }) => (
              <tr key={adicional.id} className="border-t border-[#efebe2]">
                <td className="py-2 pr-4">Adicional: <span className="font-medium">{adicional.nome}</span></td>
                <td className={`py-2 pr-4 text-right tabular-nums ${cinza}`}>{formatarDinheiro(porConvidado)}</td>
                <td className="py-2 text-right tabular-nums">{convidados > 0 ? formatarDinheiro(porConvidado * convidados) : semConvidados}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-[#1f3b2e]">
              <td className="resumo-titulo py-3 pr-4 text-[13pt] font-semibold text-[#1f3b2e]">Total do evento</td>
              <td className={`py-3 pr-4 text-right tabular-nums ${cinza}`} aria-label="Total por convidado">{convidados > 0 ? formatarDinheiro(investimento.porConvidado) : semConvidados}</td>
              <td className="resumo-titulo py-3 text-right text-[14pt] font-semibold tabular-nums text-[#1f3b2e]" aria-label="Total do evento">{formatarDinheiro(investimento.total)}</td>
            </tr>
          </tbody>
        </table>
        <div className={`mt-3 flex flex-col gap-0.5 text-[9.5pt] ${cinza}`}>
          {convidados > 0 && <p>Valores para {plural(convidados, 'convidado', 'convidados')}.</p>}
          {dados.investimento.formaPagamento.trim() !== '' && <p>Pagamento: {dados.investimento.formaPagamento}</p>}
          {dados.investimento.validade.trim() !== '' && <p>{dados.investimento.validade}</p>}
        </div>
      </Secao>

      {condicoes.length > 0 && (
        <Secao titulo="Condições" className="resumo-quebra">
          <ul className="mt-3 list-disc space-y-1 pl-5 text-[9.5pt] leading-snug">
            {condicoes.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </Secao>
      )}

      <footer className="mt-10 border-t border-[#e6e1d6] pt-4 text-[8.5pt] text-[#8a8a8a]">
        {rodape.length > 0 && `${rodape.join(' · ')} · `}Resumo emitido em {dataPorExtenso(hoje)}
      </footer>
    </article>
  );
}
