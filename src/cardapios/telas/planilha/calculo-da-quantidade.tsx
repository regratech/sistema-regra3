import type { ReactNode } from 'react';
import { CampoNumero } from '@/cardapios/componentes/campo-numero';
import type { CampoNumeroItem } from '@/cardapios/nucleo/comandos/tipos';
import { formatarNumero } from '@/cardapios/nucleo/numeros';
import { plural } from '@/cardapios/lib/formato';
import { useCamposDoItem, type CampoDoItemProps } from '../cardapio/campos-do-item';
import { useEditor } from '../cardapio/editor';

const ROTULOS: Record<Exclude<CampoNumeroItem, 'precoUnitario' | 'quantidade'>, string> = {
  porPax: 'Por pessoa',
  pesoUnitario: 'Peso da porção',
  fc: 'Fator de correção',
  embalagem: 'Embalagem',
};

type CampoDaFrase = keyof typeof ROTULOS;

/**
 * "Como a quantidade é calculada" (seção 8, passo 4), em forma de frase com os campos editáveis:
 * convidados × por pessoa × peso da porção × fator de correção ÷ embalagem = quantidade.
 */
export function CalculoDaQuantidade({ item, resultado }: CampoDoItemProps) {
  const { cardapio, indice } = useEditor();
  const campos = useCamposDoItem(item.id);
  const porUnidade = resultado.compraPor === 'unidade';
  const medida = resultado.medida === 'ML' ? 'mL' : 'g';
  const produto = item.produtoId === null ? undefined : indice.produtos.get(item.produtoId);
  const quantidadeFixa = produto?.quantidade.tipo === 'fixa' ? produto.quantidade.valor : null;
  const pesoDaFichaFaltando = resultado.fichaDigitada && item.ajustes.pesoUnitario === undefined;

  const campo = (nome: CampoDaFrase) => {
    const valores: Record<CampoDaFrase, number | null> = {
      porPax: resultado.porPax,
      pesoUnitario: pesoDaFichaFaltando ? null : resultado.pesoUnitario,
      fc: resultado.fc,
      embalagem: resultado.embalagem,
    };
    // Na ficha, o peso é dado da equipe (não um ajuste sobre a base).
    const digitado = resultado.ajustados.includes(nome) && !(resultado.fichaDigitada && nome === 'pesoUnitario');
    return (
      <CampoNumero
        key={nome}
        className="w-[112px]"
        classeDoCampo="border-input bg-card"
        rotulo={`${ROTULOS[nome]} de ${resultado.nome}`}
        valor={valores[nome]}
        vazio="Informe"
        manual={digitado}
        aoRestaurar={campos.restaurar(nome)}
        rotuloRestaurar={`${ROTULOS[nome]} de ${resultado.nome}: voltar ao valor da base`}
        {...campos.numero(nome)}
      />
    );
  };

  const inicio: ReactNode[] = [];
  if (resultado.modoQuantidade === 'porConvidados') {
    inicio.push(
      <b key="convidados">{cardapio.convidados === null ? 'convidados (informe o número)' : plural(cardapio.convidados, 'convidado', 'convidados')}</b>,
      <span key="x1">×</span>,
      campo('porPax'),
      <span key="pp">por pessoa</span>,
    );
  } else if (quantidadeFixa !== null) {
    inicio.push(
      <b key="fixa">{plural(quantidadeFixa, porUnidade ? 'unidade' : 'porção', porUnidade ? 'unidades' : 'porções')}</b>,
      <span key="nota">(quantidade fixa da planilha)</span>,
    );
  }

  return (
    <div className="text-[13px] text-muted-foreground">
      {resultado.modoQuantidade === 'manual' && (
        <p className="mb-1.5">A planilha não traz regra de quantidade para este item: informe a quantidade na tabela.</p>
      )}
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="font-medium text-foreground">Como a quantidade é calculada:</span>
        {inicio}
        {!porUnidade && (
          <>
            {inicio.length > 0 && <span>×</span>}
            {campo('pesoUnitario')}
            <span>{medida} por porção</span>
          </>
        )}
        {(inicio.length > 0 || !porUnidade) && <span>×</span>}
        {campo('fc')}
        <span>fator de correção</span>
        <span>÷</span>
        {campo('embalagem')}
        <span>{porUnidade ? 'un por embalagem' : `${medida} por embalagem`}</span>
        {resultado.modoQuantidade !== 'manual' && (
          <>
            <span>=</span>
            <b className="numeros text-foreground">
              {formatarNumero(resultado.compraAuto)} {resultado.unidade}
            </b>
          </>
        )}
        {resultado.compraManual && (
          <span className="text-primary-forte">
            · você digitou {formatarNumero(resultado.compra)} {resultado.unidade}
          </span>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-fraca">
        {porUnidade && (
          <>
            <span>Cada unidade pesa</span>
            {campo('pesoUnitario')}
            <span>{medida} ·</span>
          </>
        )}
        <span className="numeros">
          Serve {formatarNumero(resultado.porcoes)} {porUnidade ? 'unidades' : 'porções'} · {formatarNumero(resultado.total)} {medida} no total
        </span>
      </div>
    </div>
  );
}
