import type { ReactNode } from 'react';
import { CampoNumero } from '@/cardapios/componentes/campo-numero';
import type { CampoPercentual } from '@/cardapios/nucleo/comandos/tipos';
import { formatarDinheiro, formatarNumero } from '@/cardapios/nucleo/numeros';
import { cn } from '@/lib/utils';
import { useEditor } from '../cardapio/editor';

function Linha({ rotulo, children, destaque, forte }: { rotulo: ReactNode; children: ReactNode; destaque?: boolean; forte?: boolean }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border/70 py-2 last:border-b-0',
        forte && 'font-semibold',
        destaque && 'border-primary/15 font-titulo text-lg font-semibold',
      )}
    >
      <span className="min-w-0 flex-1">{rotulo}</span>
      <span className="numeros flex items-center gap-2 text-right">{children}</span>
    </div>
  );
}

const PERCENTUAIS: { campo: CampoPercentual; rotulo: string }[] = [
  { campo: 'margemPct', rotulo: 'Margem' },
  { campo: 'comissaoPct', rotulo: 'Comissão' },
  { campo: 'impostoPct', rotulo: 'Imposto (encargos fiscais)' },
];

/** Resumo e preço (seção 6.4): custos por grupo, percentuais e preço total e por convidado, editáveis. */
export function Resumo() {
  const { cardapio, resultado, ligar } = useEditor();
  const { resumo } = resultado;
  const semConvidados = cardapio.convidados === null;
  const linhas = resumo.linhas.filter((linha) => linha.chave !== 'outros' || linha.valor !== 0);

  return (
    <section aria-labelledby="titulo-resumo" className="cartao min-w-0 p-5 sm:p-6">
      <h2 id="titulo-resumo" className="mb-2 text-lg font-semibold">
        Resumo
      </h2>
      {linhas.map((linha) => (
        <Linha
          key={linha.chave}
          rotulo={
            <>
              {linha.rotulo}
            </>
          }
        >
          {formatarDinheiro(linha.valor)}
          <span className="w-12 text-xs text-fraca" title="Percentual sobre o preço com margem">
            {formatarNumero(linha.percentual, 1)}%
          </span>
        </Linha>
      ))}
      <Linha rotulo="Custo total" forte>
        {formatarDinheiro(resumo.subtotal)}
        <span className="w-12" />
      </Linha>

      {PERCENTUAIS.map(({ campo, rotulo }) => (
        <Linha key={campo} rotulo={rotulo}>
          <CampoNumero
            className="w-[100px]"
            casas={2}
            sufixo="%"
            rotulo={rotulo}
            valor={cardapio.percentuais[campo]}
            {...ligar(`percentual:${campo}`, (valor: number) => ({ tipo: 'definirPercentual', campo, valor }))}
          />
          <span className="w-12" />
        </Linha>
      ))}
      <Linha rotulo="Margem em reais">
        {formatarDinheiro(resumo.lucro)}
        <span className="w-12" />
      </Linha>
      {resumo.abaixoDoCusto && (
        <p role="alert" className="py-1.5 text-[13px] font-medium text-destructive">
          O preço está abaixo do custo.
        </p>
      )}

      {/* O preço é o que mais importa na planilha: fica num quadro em destaque */}
      <div className="mt-3 rounded-md border border-primary/25 bg-accent/60 px-4 py-1">
      <Linha rotulo="Preço total" destaque>
        <CampoNumero
          className="w-[150px]"
          moeda
          prefixo="R$"
          rotulo="Preço total"
          valor={resumo.preco}
          {...ligar('preco:total', (total: number) => ({ tipo: 'definirPrecoFinal', total }))}
        />
      </Linha>
      <Linha rotulo="Por convidado" destaque>
        <CampoNumero
          className="w-[150px]"
          moeda
          prefixo="R$"
          rotulo="Preço por convidado"
          valor={semConvidados ? null : resumo.porConvidado}
          vazio="informe os convidados"
          desabilitado={semConvidados}
          {...ligar('preco:porConvidado', (porConvidado: number) => ({ tipo: 'definirPrecoFinal', porConvidado }))}
        />
      </Linha>
      </div>
      {/* Os adicionais do banco escolhidos na proposta entram no total (pedido de 02/10/2026) */}
      {resultado.adicionaisEscolhidos.length > 0 && (
        <>
          <Linha rotulo={`Adicionais escolhidos (${resultado.adicionaisEscolhidos.length})`}>
            {formatarDinheiro(resultado.adicionaisEscolhidos.reduce((total, adicional) => total + adicional.total, 0))}
            <span className="w-12" />
          </Linha>
          <Linha rotulo="Total com adicionais" forte>
            {formatarDinheiro(resultado.comAdicionais.total)}
            <span className="w-12" />
          </Linha>
          <Linha rotulo="Por convidado com adicionais" forte>
            {semConvidados ? '—' : formatarDinheiro(resultado.comAdicionais.porConvidado)}
            <span className="w-12" />
          </Linha>
        </>
      )}
      {resumo.encargos > 0 && (
        <>
          <Linha rotulo="Encargos fiscais (somados à parte)">{formatarDinheiro(resumo.encargos)}</Linha>
          <Linha rotulo="Total com encargos" forte>
            {formatarDinheiro(resumo.precoComEncargos)}
          </Linha>
        </>
      )}
      <p className="mt-3 text-[13px] text-fraca">Se você mudar o preço, a margem é recalculada.</p>
    </section>
  );
}

/** Partes marcadas como adicional: preço próprio, fora do preço principal (seção 6.4). */
export function Adicionais() {
  const { resultado } = useEditor();
  if (resultado.adicionais.length === 0) return null;
  return (
    <section aria-labelledby="titulo-adicionais" className="cartao min-w-0 p-5 sm:p-6">
      <h2 id="titulo-adicionais" className="mb-2 text-lg font-semibold">
        Adicionais
      </h2>
      <p className="mb-2 text-[13px] text-muted-foreground">Fora do preço principal, com a mesma margem e comissão.</p>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse text-sm">
          <thead>
            <tr className="sobretitulo border-b border-border/70 text-left">
              <th className="p-2 font-medium">Parte</th>
              <th className="p-2 text-right font-medium">Custo</th>
              <th className="p-2 text-right font-medium">Preço</th>
              <th className="p-2 text-right font-medium">Por convidado</th>
              <th className="p-2 text-right font-medium">Encargos</th>
            </tr>
          </thead>
          <tbody>
            {resultado.adicionais.map((adicional) => (
              <tr key={adicional.secaoId} className="numeros border-b border-border/70 last:border-b-0">
                <td className="p-2 font-medium">{adicional.titulo}</td>
                <td className="p-2 text-right">{formatarDinheiro(adicional.custo)}</td>
                <td className="p-2 text-right">{formatarDinheiro(adicional.preco)}</td>
                <td className="p-2 text-right font-semibold">{formatarDinheiro(adicional.porConvidado)}</td>
                <td className="p-2 text-right">{formatarDinheiro(adicional.encargos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
