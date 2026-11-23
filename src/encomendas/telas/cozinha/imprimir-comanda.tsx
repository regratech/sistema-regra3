import { Printer } from 'lucide-react';
import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ComandaDaCozinha } from '@/encomendas/dominio/cozinha';
import { numeroDoPedido } from '@/encomendas/dominio/pedidos';
import { rotuloDoHorario } from '@/encomendas/dominio/recebimento';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { quantidadeDaEtapa, rotuloDasUnidades } from '../producao/regras-da-producao';
import { quandoSaiDaComanda } from './cozinha-regras';
import { guardarLargura, larguraGuardada, LARGURAS_DA_COMANDA, MEDIDAS, NOME_DA_LARGURA, type LarguraDaComanda } from './largura-da-comanda';

/**
 * "Imprimir comanda" (pedido da dona de 26/10/2026). A comanda impressa é só o que a produção usa: o número do pedido,
 * entrega ou retirada, quando sai (e a preferência de horário), os produtos com as quantidades, o passo a passo de cada
 * um (as etapas e quanto fazer) e as observações do cliente. Nada de preço, pagamento, telefone, e-mail ou endereço; nem
 * o nome do cliente (o número identifica o pedido).
 *
 * Impressora: o navegador não diz qual é, então a pessoa escolhe a largura (80 mm, 58 mm ou A4), guardada neste
 * aparelho. A comanda é uma coluna estreita, que serve na bobina e fica bem no A4. Na impressão só a comanda aparece
 * (o resto da página some, o menu e o topo do Regra+ também), em preto no branco, também no modo escuro.
 */

const dataEHora = (d: Date) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(d);

/** A comanda impressa: preto no branco, uma coluna, números alinhados e nomes longos quebrando a linha. */
export function ComandaImpressa({ comanda: c, largura, impressaEm }: { comanda: ComandaDaCozinha; largura: LarguraDaComanda; impressaEm?: Date }) {
  const m = MEDIDAS[largura];
  const linha = { borderTop: '1px dashed #000', paddingTop: '2mm', marginTop: '2mm' } as const;
  const titulo = { fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.85em' } as const;
  return (
    <article
      aria-label={`Comanda impressa do pedido ${numeroDoPedido(c.numero)}`}
      data-comanda-impressa={largura}
      style={{
        width: m.largura,
        maxWidth: '100%',
        fontSize: m.fonte,
        lineHeight: 1.35,
        color: '#000',
        background: '#fff',
        fontFamily: 'ui-sans-serif, system-ui, arial, sans-serif',
        fontVariantNumeric: 'tabular-nums',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        printColorAdjust: 'exact',
        WebkitPrintColorAdjust: 'exact',
      }}
    >
      <p style={{ fontSize: '1.6em', fontWeight: 700, margin: 0 }}>
        Comanda <span style={{ fontFamily: 'ui-monospace, menlo, consolas, monospace' }}>{numeroDoPedido(c.numero)}</span>
      </p>
      {quandoSaiDaComanda(c) && <p style={{ fontWeight: 700, fontSize: '1.15em', margin: 0 }}>{quandoSaiDaComanda(c)}</p>}
      {c.horarioDaRetirada && <p style={{ margin: 0 }}>Horário da retirada: {c.horarioDaRetirada}</p>}
      {c.horarioParaReceber && <p style={{ margin: 0 }}>Preferência de horário: {rotuloDoHorario(c.horarioParaReceber)}</p>}

      <div style={linha}>
        <p style={{ ...titulo, margin: 0 }}>Itens</p>
        {c.itens.map((i) => {
          const etapas = i.etapas.filter((e) => e.situacao !== 'Não Precisa');
          return (
            <div key={i.produtoId} style={{ marginTop: '1.5mm' }}>
              <p style={{ fontWeight: 700, margin: 0 }}>
                {i.unidades > 0 ? `${i.unidades} ×` : `${i.pessoas} pessoas ·`} {emFrase(i.nome)}
              </p>
              {i.unidades > 0 && etapas.length > 0 && (
                <ol style={{ margin: '0.5mm 0 0', paddingLeft: '1.4em' }}>
                  {etapas.map((e) => (
                    <li key={e.bloco}>
                      {emFrase(e.nome)}: {quantidadeDaEtapa(e.quantidade, e.unidade)}
                      {i.unidades > 1 && ` (${quantidadeDaEtapa(e.quantidadePorUnidade, e.unidade)} por unidade)`}
                      {e.situacao === 'Pronto no Estoque' && ' · pronto no estoque'}
                    </li>
                  ))}
                </ol>
              )}
              {i.unidades > 0 && etapas.length === 0 && <p style={{ margin: 0 }}>{rotuloDasUnidades(i.unidades)}</p>}
            </div>
          );
        })}
      </div>

      {c.observacoes && (
        <div style={linha}>
          <p style={{ ...titulo, margin: 0 }}>Observação</p>
          <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{c.observacoes}</p>
        </div>
      )}
      {c.situacao === 'cancelado' && <p style={{ ...linha, fontWeight: 700 }}>Pedido cancelado</p>}
      {impressaEm && <p style={{ ...linha, fontSize: '0.85em' }}>Impressa em {dataEHora(impressaEm)}</p>}
    </article>
  );
}

/**
 * O que vai para a impressora, fora da tela: enquanto a janela de imprimir está aberta, a impressão mostra só esta
 * comanda (o topo, os menus, os botões e a própria janela somem), com a margem da página da largura escolhida. Tudo o
 * que o Regra+ põe na página fica dentro de filhos do `body`, então o `body > *` esconde o menu, o topo e as janelas.
 */
function ParaAImpressora({ comanda, largura }: { comanda: ComandaDaCozinha; largura: LarguraDaComanda }) {
  const css = `
    [data-impressao-da-comanda] { display: none; }
    @media print {
      @page { margin: ${MEDIDAS[largura].margem}; }
      html, body { background: #fff !important; color: #000 !important; }
      body > *:not([data-impressao-da-comanda]) { display: none !important; }
      [data-impressao-da-comanda] { display: block !important; }
    }`;
  return createPortal(
    <div data-impressao-da-comanda="" aria-hidden="true">
      <style>{css}</style>
      <ComandaImpressa comanda={comanda} largura={largura} impressaEm={new Date()} />
    </div>,
    document.body,
  );
}

/** O botão "Imprimir comanda": abre a prévia, com a escolha da largura do papel, e manda imprimir. */
export function BotaoImprimirComanda({ comanda, className }: { comanda: ComandaDaCozinha; className?: string }) {
  const [aberta, setAberta] = useState(false);
  const [largura, setLargura] = useState<LarguraDaComanda>(larguraGuardada);
  const id = useId();
  const numero = numeroDoPedido(comanda.numero);
  const imprimir = () => {
    try {
      window.print();
    } catch {
      // o navegador sem impressão (ou o teste): nada a fazer
    }
  };
  return (
    <>
      <Button variant="outline" className={cn('min-h-11', className)} aria-label={`Imprimir comanda ${numero}`} onClick={() => (setLargura(larguraGuardada()), setAberta(true))}>
        <Printer aria-hidden />
        Imprimir comanda
      </Button>
      <Dialog open={aberta} onOpenChange={setAberta}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader className="pr-6">
            <DialogTitle>Imprimir comanda {numero}</DialogTitle>
            <DialogDescription>Sem preços e sem dados do cliente. Escolha a largura do papel da impressora.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span id={id} className="font-medium">
              Largura
            </span>
            <div role="group" aria-labelledby={id} className="w-40">
              <FiltroDropdown
                manterEscolha
                semOpcaoTodos
                className="w-full"
                rotuloTodos="80 mm"
                valores={[largura]}
                onChange={(v) => {
                  const l = (v[0] as LarguraDaComanda | undefined) ?? largura;
                  setLargura(l);
                  guardarLargura(l);
                }}
                opcoes={LARGURAS_DA_COMANDA.map((l) => ({ value: l, label: NOME_DA_LARGURA[l] }))}
              />
            </div>
          </div>
          {/* a prévia: o papel, branco, do tamanho escolhido */}
          <div className="overflow-x-auto rounded-md border border-border bg-muted/50 p-3">
            <div className="mx-auto w-fit max-w-full p-3 shadow-sm" style={{ background: '#fff' }}>
              <ComandaImpressa comanda={comanda} largura={largura} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberta(false)}>
              Cancelar
            </Button>
            <Button onClick={imprimir}>
              <Printer aria-hidden />
              Imprimir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {aberta && <ParaAImpressora comanda={comanda} largura={largura} />}
    </>
  );
}
