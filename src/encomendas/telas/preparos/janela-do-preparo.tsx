import { BookOpen, Boxes } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useMovimentacoes } from '@/encomendas/dados/consultas-do-estoque';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { formatarReais, numeroBR } from '@/encomendas/dominio/dinheiro';
import { preparoAtivo, type PreparoComCusto } from '@/encomendas/dominio/estoque';
import { emFrase } from '@/encomendas/dominio/titulo';
import { BotoesDeLancamento, Dado, ListaDeMovimentacoes, PainelDeMovimentacao } from '../estoque/estoque-comum';
import { quantidadeComUnidade, type LancamentoManual } from '../estoque/estoque-regras';
import { AvisoDeSucesso, Janela } from '../producao/janela';
import { ROTULO_DO_CUSTO } from './preparos-regras';

/**
 * O preparo inteiro (aberto ao tocar no cartão): os dados, para que serve e onde é usado, e o estoque dele: Perda e
 * Ajuste (e a Entrada do que foi feito) e o histórico. Os lançamentos são só do ADM.
 */
export function JanelaDoPreparoInteiro({ preparo: p, paraQueServe, comReceita, aoFechar }: { preparo: PreparoComCusto; paraQueServe: string; comReceita: boolean; aoFechar(): void }) {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const painel = useId();
  const [aberto, setAberto] = useState<LancamentoManual | null>(null);
  const [aviso, setAviso] = useState('');
  const historico = useMovimentacoes({ alvo: 'preparo', alvoId: p.id });
  const resumo = p.resumo && (p.resumo.produzido > 0 || p.resumo.consumido > 0 || p.resumo.perdido > 0) ? p.resumo : null;
  return (
    <Janela titulo={emFrase(p.nome)} aoFechar={aoFechar} larga>
      <div className="grid gap-4 px-6 pb-6 pt-4">
        <p className="break-words text-[13px] text-muted-foreground">{paraQueServe}</p>
        {/* proposta 13c: o preparo da receita leva a ela */}
        {comReceita && (
          <div>
            <Button asChild variant="outline" size="sm">
              <Link to={`/encomendas/receitas/${p.receitaId}`}>
                <BookOpen aria-hidden />
                Ver receita
              </Link>
            </Button>
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          <Dado rotulo="Saldo">
            <span className="font-semibold">{quantidadeComUnidade(p.saldo, p.unidade)}</span>
          </Dado>
          <Dado rotulo="Unidade de controle">{p.unidade}</Dado>
          <Dado rotulo={ROTULO_DO_CUSTO[p.origemDoCusto ?? (p.custoCalculado ? 'receita' : 'registrado')]}>
            {formatarReais(p.custoAtual)} / {p.unidade}
          </Dado>
          {p.receitaId && <Dado rotulo="Rendimento da receita">{p.rendimento ? quantidadeComUnidade(p.rendimento.quantidade, p.rendimento.unidade) : 'Sem rendimento'}</Dado>}
          {(p.demanda ?? 0) > 0 && <Dado rotulo="Pedidos vão usar">{quantidadeComUnidade(p.demanda!, p.unidade)}</Dado>}
          {resumo && (
            <Dado rotulo="Produzido · Consumido · Perdido" className="col-span-2">
              {numeroBR(resumo.produzido, 3)} · {numeroBR(resumo.consumido, 3)} · {numeroBR(resumo.perdido, 3)} {p.unidade}
            </Dado>
          )}
          {p.armazenamento && <Dado rotulo="Formato de armazenamento">{p.armazenamento}</Dado>}
          {p.validade && <Dado rotulo="Validade">{p.validade}</Dado>}
        </dl>
        {(p.usadoEm ?? []).length > 0 && <p className="break-words text-[13px] text-muted-foreground">Usado em: {p.usadoEm!.join(' · ')}.</p>}
        {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
        {podeGravar && preparoAtivo(p) && (
          <BotoesDeLancamento
            tipos={['compra', 'perda', 'ajuste']}
            aberto={aberto}
            controla={painel}
            aoEscolher={(t) => {
              setAviso('');
              setAberto(t);
            }}
          />
        )}
        {podeGravar && aberto && (
          <PainelDeMovimentacao
            key={aberto}
            id={painel}
            alvo="preparo"
            item={p}
            tipo={aberto}
            aoFechar={() => setAberto(null)}
            aoLancar={() => {
              setAberto(null);
              setAviso('Movimentação lançada.');
            }}
          />
        )}
        <section aria-label="Histórico">
          <h3 className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Boxes aria-hidden className="h-3.5 w-3.5" />
            Histórico
          </h3>
          {historico.data?.length ? <ListaDeMovimentacoes movimentacoes={historico.data} /> : <p className="py-2 text-[13px] text-muted-foreground">Nenhuma movimentação.</p>}
        </section>
      </div>
    </Janela>
  );
}
