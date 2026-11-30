import { Plus, Trash2 } from 'lucide-react';
import { BotaoIcone } from '@/cardapios/componentes/botao-icone';
import { CampoNumero } from '@/cardapios/componentes/campo-numero';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { LinhaDeAviso } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { textoAviso } from '@/cardapios/nucleo/calculo/avisos';
import type { LinhaEquipe } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { useEditor } from '../cardapio/editor';

/** Quantas pessoas por convidado, quando a função tem quantidade automática (garçom: 1 a cada 20). */
function useRegraAutomatica(linha: LinhaEquipe): number | null {
  const { indice } = useEditor();
  const regra = indice.catalogo.regras.equipe.find((r) => r.id === linha.regraId);
  return regra?.quantidade.tipo === 'porConvidados' ? regra.quantidade.convidadosPorPessoa : null;
}

function LinhaDaEquipe({ linha, posicao }: { linha: LinhaEquipe; posicao: number }) {
  const { resultado, executar, ligar } = useEditor();
  const calculada = resultado.equipe[posicao];
  const aCada = useRegraAutomatica(linha);
  const nome = linha.nome || 'nova função';
  const ajustar = (campo: 'diarias' | 'valorDiaria') =>
    ligar(`${linha.id}:${campo}`, (valor: number) => ({ tipo: 'ajustarLinhaEquipe', linhaId: linha.id, campo, valor }));

  return (
    <tr className="border-b border-border/70 transition-colors hover:bg-muted/40">
      <td className="min-w-[150px] px-1 py-0.5">
        <CampoTexto
          rotulo="Função"
          vazio="Nome da função"
          valor={linha.nome}
          {...ligar(`${linha.id}:nome`, (valor: string) => ({ tipo: 'ajustarLinhaEquipe', linhaId: linha.id, campo: 'nome', valor }))}
        />
      </td>
      <td className="w-[112px] px-1 py-0.5">
        <CampoNumero
          inteiro
          rotulo={`Quantidade de ${nome}`}
          valor={calculada?.quantidade ?? linha.quantidade}
          manual={aCada !== null && linha.quantidade !== null}
          aoRestaurar={() => executar({ tipo: 'ajustarLinhaEquipe', linhaId: linha.id, campo: 'quantidade', valor: null })}
          rotuloRestaurar={`Voltar para 1 a cada ${aCada ?? ''} convidados`}
          {...ligar(`${linha.id}:quantidade`, (valor: number) => ({ tipo: 'ajustarLinhaEquipe', linhaId: linha.id, campo: 'quantidade', valor }))}
        />
      </td>
      <td className="w-[92px] px-1 py-0.5">
        <CampoNumero casas={2} rotulo={`Diárias de ${nome}`} valor={linha.diarias} {...ajustar('diarias')} />
      </td>
      <td className="w-[136px] px-1 py-0.5">
        <CampoNumero moeda prefixo="R$" rotulo={`Valor da diária de ${nome}`} valor={linha.valorDiaria} {...ajustar('valorDiaria')} />
      </td>
      <td className="numeros whitespace-nowrap p-2 text-right">{formatarDinheiro(calculada?.total ?? 0)}</td>
      <td className="p-1">
        <BotaoIcone rotulo={`Excluir ${nome}`} onClick={() => executar({ tipo: 'removerLinhaEquipe', linhaId: linha.id })}>
          <Trash2 />
        </BotaoIcone>
      </td>
    </tr>
  );
}

/** Equipe (seção 6.3): função, quantidade (garçom automático), diárias e valor. */
export function TabelaDeEquipe() {
  const { cardapio, resultado, executar } = useEditor();
  const avisos = resultado.avisos.filter((aviso) => aviso.tipo === 'regraInexistente');
  return (
    <section aria-labelledby="titulo-equipe" className="cartao min-w-0 p-5 sm:p-6">
      <h2 id="titulo-equipe" className="mb-2 text-lg font-semibold">
        Equipe
      </h2>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr className="sobretitulo border-b border-border/70 text-left">
              <th className="p-2 font-medium">Função</th>
              <th className="p-2 pr-3 text-right font-medium">Quantidade</th>
              <th className="p-2 pr-3 text-right font-medium">Diárias</th>
              <th className="p-2 pr-3 text-right font-medium">Valor da diária</th>
              <th className="p-2 text-right font-medium">Total</th>
              <th className="w-10">
                <span className="sr-only">Excluir</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cardapio.equipe.map((linha, posicao) => (
              <LinhaDaEquipe key={linha.id} linha={linha} posicao={posicao} />
            ))}
          </tbody>
        </table>
      </div>
      {avisos.map((aviso, posicao) => (
        <LinhaDeAviso key={posicao}>{textoAviso(aviso)}</LinhaDeAviso>
      ))}
      <div className="flex items-center gap-3 pt-2">
        <Button variant="ghost" size="sm" className="text-primary-forte hover:bg-accent hover:text-primary-forte" onClick={() => executar({ tipo: 'adicionarLinhaEquipe' })}>
          <Plus /> Adicionar função
        </Button>
        <b className="numeros ml-auto font-titulo text-lg font-semibold">{formatarDinheiro(resultado.resumo.equipe)}</b>
      </div>
    </section>
  );
}
