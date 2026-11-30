import { Loader2, Printer } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ENDERECO_DAS_ENCOMENDAS, ErroDasEncomendas, useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { rotuloDaEntrega } from '@/encomendas/dominio/agenda';
import { rotuloDaAtribuicao } from '@/encomendas/dominio/atribuicao';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { textoDoFrete } from '@/encomendas/dominio/frete';
import { nomeDaForma } from '@/encomendas/dominio/pagamentos';
import { numeroDoPedido, rotuloDaQuantidade } from '@/encomendas/dominio/pedidos';
import { rotuloDoHorario } from '@/encomendas/dominio/recebimento';
import { rotuloDoHorarioDaRetirada } from '@/encomendas/dominio/retirada';
import { emFrase } from '@/encomendas/dominio/titulo';
import { useConfiguracao, useEntregadores, usePedido, useVeiculos } from '@/encomendas/telas/pedido/dados';
import { SOBRETITULO } from '@/encomendas/telas/pedido/estilos';
import { LinhasDoEndereco } from '@/encomendas/telas/pedido/recebimento-do-pedido';
import { nomeDoVeiculo } from '@/encomendas/telas/pedido/veiculo-do-pedido';
import { Voltar } from '@/encomendas/telas/pedido/voltar';
import { Alerta } from '@/encomendas/telas/pedidos/alerta';
import { supabase } from '@/integrations/supabase/client';

const NAO_CARREGOU = 'Não foi possível carregar o pedido.'; // TEXTO NOVO (o mesmo do detalhe do pedido)

function Parte({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-border/70 pt-3 text-sm">
      <h3 className={SOBRETITULO}>{titulo}</h3>
      {children}
    </div>
  );
}

/**
 * O logo da loja ligada à conta: o servidor das Encomendas só entrega a imagem com o token (Bearer), então ela vem
 * como blob. Sem logo (404) ou com falha, fica `null`; o endereço do blob é liberado ao sair da tela.
 */
function useLogoDaLoja(): string | null {
  const [endereco, setEndereco] = useState<string | null>(null);
  useEffect(() => {
    let cancelado = false;
    let criado: string | null = null;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token) return;
        const resposta = await fetch(`${ENDERECO_DAS_ENCOMENDAS}/api/logo-do-buffet`, { credentials: 'omit', headers: { Authorization: `Bearer ${token}` } });
        if (!resposta.ok) return;
        const url = URL.createObjectURL(await resposta.blob());
        if (cancelado) {
          URL.revokeObjectURL(url);
          return;
        }
        criado = url;
        setEndereco(url);
      } catch {
        // sem logo: aparece o nome da loja
      }
    })();
    return () => {
      cancelado = true;
      if (criado) URL.revokeObjectURL(criado);
    };
  }, []);
  return endereco;
}

/**
 * `/encomendas/pedidos/:id/comanda`: a comanda do pedido, para imprimir. Os botões somem na impressão; a rota está em
 * `ROTA_DE_IMPRESSAO` (App.tsx), então o menu e o cabeçalho do Regra+ nem aparecem.
 */
export default function ComandaPage() {
  const { id = '' } = useParams();
  const pedido = usePedido(id);
  const configuracao = useConfiguracao();
  const veiculos = useVeiculos();
  const entregadores = useEntregadores();
  const logo = useLogoDaLoja();
  const nomeDaLoja = useEntradaNasEncomendas().data?.loja.nome;

  if (pedido.isLoading) return <Loader2 className="m-8 h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />;
  if (pedido.isError)
    return (
      <Alerta className="mx-auto mt-8 max-w-md">
        {pedido.error instanceof ErroDasEncomendas && [403, 404].includes(pedido.error.status) ? 'Pedido não encontrado.' : NAO_CARREGOU}
      </Alerta>
    );
  const p = pedido.data;
  if (!p) return <Alerta className="mx-auto mt-8 max-w-md">Pedido não encontrado.</Alerta>;

  // Com a entrega atribuída, "Quem Leva" já diz o veículo; o pedido de antes (só com veículo) continua como era.
  const quemLeva = rotuloDaAtribuicao(p, veiculos.data, entregadores.data);
  const veiculo = quemLeva ? null : nomeDoVeiculo(p.veiculoId, veiculos.data);
  const e = p.endereco;
  const retirada = p.entrega?.tipo === 'retirada';
  // Pedidos novos guardam a cópia do endereço de retirada; os antigos usam o de Configurações.
  const enderecoRetirada = (p.entrega?.enderecoRetirada ?? configuracao.data?.enderecoRetirada ?? '').trim();

  return (
    <div className="mx-auto mt-8 grid max-w-md gap-4 px-4 pb-8 print:mt-0 print:max-w-none print:px-0 print:pb-0">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Voltar destino={`/encomendas/pedidos/${p.id}`} />
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer aria-hidden />
          Imprimir
        </Button>
      </div>

      <article aria-label="Comanda" className="grid gap-3 rounded-2xl border border-border bg-card p-6 shadow-sm print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-end justify-between gap-4">
          {logo ? (
            <img src={logo} alt={nomeDaLoja ?? 'Logo da loja'} style={{ height: 22 }} className="w-auto max-w-[50%] object-contain" />
          ) : (
            nomeDaLoja && <span className="font-semibold">{nomeDaLoja}</span>
          )}
          <h2 className="text-xl font-semibold">
            Comanda <span className="tabular-nums">{numeroDoPedido(p.numero)}</span>
          </h2>
        </header>
        {p.entrega && <p className="text-base font-semibold tabular-nums">{emFrase(rotuloDaEntrega(p.entrega))}</p>}

        <Parte titulo="Cliente">
          <p className="font-semibold">{p.dados.nomeCompleto}</p>
          <p className="tabular-nums">{p.dados.whatsapp}</p>
        </Parte>

        {retirada ? (
          enderecoRetirada && (
            <Parte titulo="Retirar em">
              <p className="whitespace-pre-line">{enderecoRetirada}</p>
            </Parte>
          )
        ) : (
          e && (
            <Parte titulo="Endereço">
              <LinhasDoEndereco endereco={e} />
            </Parte>
          )
        )}

        {/* a retirada (16/10/2026): o horário escolhido (ou a combinar) e quem retira */}
        {retirada && p.responsavelPelaRetirada && (
          <>
            <Parte titulo="Horário da retirada">
              <p className="font-semibold tabular-nums">{rotuloDoHorarioDaRetirada(p.horarioDaRetirada)}</p>
            </Parte>
            <Parte titulo="Responsável pela retirada">
              <p className="font-semibold">{p.responsavelPelaRetirada.nome}</p>
              <p className="tabular-nums">{p.responsavelPelaRetirada.contato}</p>
            </Parte>
          </>
        )}

        {/* é a preferência que o cliente informou, não um horário confirmado */}
        {p.horarioParaReceber && (
          <Parte titulo="Horário para receber o pedido">
            <p className="tabular-nums">
              Preferência: <span className="font-semibold">{rotuloDoHorario(p.horarioParaReceber)}</span>
            </p>
          </Parte>
        )}
        {p.responsavelPeloRecebimento && (
          <Parte titulo="Responsável pelo recebimento">
            <p className="font-semibold">{p.responsavelPeloRecebimento.nome}</p>
            <p className="tabular-nums">{p.responsavelPeloRecebimento.contato}</p>
          </Parte>
        )}

        <Parte titulo="Itens">
          <ul className="grid gap-1.5">
            {p.itens.map((item) => (
              <li key={`${item.produtoId}:${item.modo}:${item.pesoEscolhido ?? ''}`} className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 font-semibold">{emFrase(item.nome)}</span>
                <span className="shrink-0 tabular-nums">{emFrase(rotuloDaQuantidade(item))}</span>
              </li>
            ))}
          </ul>
        </Parte>

        {/* a observação do cliente (voltou em 10/11/2026) */}
        {p.observacoes && (
          <Parte titulo="Observação">
            <p className="whitespace-pre-line break-words">{p.observacoes}</p>
          </Parte>
        )}

        <Parte titulo="Pagamento">
          <p className="flex items-baseline justify-between gap-4">
            <span>
              {emFrase(p.situacaoDoPagamento)} · {emFrase(nomeDaForma(p.formaDePagamento))}
            </span>
            <span className="text-base font-semibold tabular-nums">{formatarReais(p.total)}</span>
          </p>
          {/* o cupom de desconto (04/11/2026): o desconto da hora do pedido, antes do frete */}
          {p.cupom && (
            <p className="mt-1 text-sm tabular-nums">
              Desconto ({p.cupom.codigo}): {formatarReais(-p.cupom.desconto)}
            </p>
          )}
          {p.entrega?.tipo !== 'retirada' && <p className="mt-1 text-sm tabular-nums">Frete: {textoDoFrete(p.frete, false, formatarReais)}</p>}
        </Parte>

        {quemLeva && (
          <Parte titulo="Quem leva">
            <p>{quemLeva}</p>
          </Parte>
        )}
        {veiculo && (
          <Parte titulo="Veículo">
            <p>{veiculo}</p>
          </Parte>
        )}
      </article>
    </div>
  );
}
