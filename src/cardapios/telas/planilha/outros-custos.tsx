import { Plus, Trash2 } from 'lucide-react';
import { BotaoIcone } from '@/cardapios/componentes/botao-icone';
import { CampoNumero } from '@/cardapios/componentes/campo-numero';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { OutroCusto } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { useEditor } from '../cardapio/editor';

function LinhaDeCusto({ linha, posicao }: { linha: OutroCusto; posicao: number }) {
  const { resultado, executar, ligar } = useEditor();
  const nome = linha.nome || 'novo custo';
  return (
    <tr className="border-b border-border/70 transition-colors hover:bg-muted/40">
      <td className="min-w-[210px] px-1 py-0.5">
        <CampoTexto
          rotulo="Item"
          vazio="Nome do custo"
          valor={linha.nome}
          {...ligar(`${linha.id}:nome`, (valor: string) => ({ tipo: 'ajustarOutroCusto', linhaId: linha.id, campo: 'nome', valor }))}
        />
      </td>
      <td className="w-[136px] px-1 py-0.5">
        <CampoNumero
          moeda
          prefixo="R$"
          rotulo={`Valor de ${nome}`}
          valor={linha.valor}
          {...ligar(`${linha.id}:valor`, (valor: number) => ({ tipo: 'ajustarOutroCusto', linhaId: linha.id, campo: 'valor', valor }))}
        />
      </td>
      <td className="p-2 text-center">
        <Checkbox
          aria-label={`Cobrar ${nome} por convidado`}
          checked={linha.porConvidado}
          onCheckedChange={(marcado) => executar({ tipo: 'ajustarOutroCusto', linhaId: linha.id, campo: 'porConvidado', valor: marcado === true })}
        />
      </td>
      <td className="numeros whitespace-nowrap p-2 text-right">{formatarDinheiro(resultado.outrosCustos[posicao]?.total ?? 0)}</td>
      <td className="p-1">
        <BotaoIcone rotulo={`Excluir ${nome}`} onClick={() => executar({ tipo: 'removerOutroCusto', linhaId: linha.id })}>
          <Trash2 />
        </BotaoIcone>
      </td>
    </tr>
  );
}

/** Outros custos (seção 6.3): valor fixo ou por convidado. */
export function TabelaDeOutrosCustos() {
  const { cardapio, executar } = useEditor();
  return (
    <section aria-labelledby="titulo-outros" className="cartao min-w-0 p-5 sm:p-6">
      <h2 id="titulo-outros" className="mb-2 text-lg font-semibold">
        Outros custos
      </h2>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr className="sobretitulo whitespace-nowrap border-b border-border/70 text-left">
              <th className="p-2 font-medium">Item</th>
              <th className="p-2 pr-3 text-right font-medium">Valor</th>
              <th className="p-2 text-center font-medium">Por convidado</th>
              <th className="p-2 text-right font-medium">Total</th>
              <th className="w-10">
                <span className="sr-only">Excluir</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cardapio.outrosCustos.map((linha, posicao) => (
              <LinhaDeCusto key={linha.id} linha={linha} posicao={posicao} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="pt-2">
        <Button variant="ghost" size="sm" className="text-primary-forte hover:bg-accent hover:text-primary-forte" onClick={() => executar({ tipo: 'adicionarOutroCusto' })}>
          <Plus /> Adicionar custo
        </Button>
      </div>
    </section>
  );
}
