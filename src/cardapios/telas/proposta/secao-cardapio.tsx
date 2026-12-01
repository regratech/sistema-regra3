import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import type { CampoDoMomento } from '@/cardapios/nucleo/comandos/proposta';
import { momentosDaProposta, type MomentoDaProposta } from '@/cardapios/nucleo/proposta/momentos';
import type { TituloNaPagina } from '@/cardapios/nucleo/proposta/paginacao';
import { descricaoDoModelo } from '@/cardapios/nucleo/proposta/textos-dos-modelos';
import { plural } from '@/cardapios/lib/formato';
import { cn } from '@/lib/utils';
import { useEditor } from '../cardapio/editor';
import { CampoLigado, ItemNoEditor } from './campos';
import { idDaSecao, idDoCampo, ligarTitulos } from './proposta';
import { Secao, type SecaoProps } from './secoes';

/**
 * Cardápio da proposta (pedido de 29/09/2026): a lista dos títulos principais em cima e, embaixo, só o título
 * escolhido, em dois blocos: os textos do título e os itens (nome e descrição). Clicar num texto da prévia escolhe o
 * título dele. As fotos dos títulos ficam no bloco Fotos, logo abaixo. Com a prévia numa página de cardápio, só o que está nessa
 * página aparece: os títulos dela e, de cada um, só as partes e os itens que ela mostra (pedido de 02/10/2026:
 * "aparecer somente o que acompanha aquela página"); nas outras páginas da prévia, o cardápio inteiro.
 */
export function SecaoCardapio({ dados, onde, paginaDaPrevia }: SecaoProps) {
  const { cardapio, indice } = useEditor();
  const momentos = useMemo(() => momentosDaProposta(cardapio, indice), [cardapio, indice]);
  const naProposta = new Set(dados.momentos.map((momento) => momento.id));
  const [escolhido, setEscolhido] = useState<string | null>(null);
  useEffect(() => ligarTitulos((id) => flushSync(() => setEscolhido(id))), []);
  const daPagina = paginaDaPrevia?.pagina.tipo === 'cardapio' ? paginaDaPrevia.pagina.titulos : undefined;
  const nestaPagina = (momentoId: string) => daPagina?.find((titulo) => titulo.momentoId === momentoId);
  // Os títulos sem itens não estão em página nenhuma: continuam na lista, para serem editados
  const visiveis = daPagina ? momentos.filter((momento) => nestaPagina(momento.id) !== undefined || !naProposta.has(momento.id)) : momentos;
  const atual = visiveis.find((momento) => momento.id === escolhido) ?? visiveis.find((momento) => naProposta.has(momento.id)) ?? visiveis[0] ?? momentos[0];

  return (
    <Secao titulo="Cardápio" id={idDaSecao('cardapio')} onde={daPagina && paginaDaPrevia ? `Página ${paginaDaPrevia.numero}` : onde('cardapio')}>
      {momentos.length === 0 ? (
        <p className="text-sm text-muted-foreground">O cardápio ainda não tem partes. Escolha os serviços e os itens nos passos 2 a 4.</p>
      ) : (
        <>
          <div>
            <p className="sobretitulo mb-2">{daPagina ? 'Títulos desta página' : 'Títulos do cardápio'}</p>
            <nav aria-label="Títulos do cardápio" className="flex flex-wrap gap-1.5">
              {visiveis.map((momento) => {
                const ligado = momento.id === atual.id;
                const aparece = naProposta.has(momento.id);
                return (
                  <button
                    key={momento.id}
                    type="button"
                    aria-current={ligado ? 'true' : undefined}
                    title={aparece ? undefined : 'Sem itens: não aparece na proposta'}
                    onClick={() => setEscolhido(momento.id)}
                    className={cn(
                      'rounded-md border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      ligado ? 'border-primary bg-accent font-semibold text-primary-forte' : 'bg-card hover:border-input hover:bg-muted',
                      !aparece && !ligado && 'text-fraca',
                    )}
                  >
                    {momento.titulo}
                  </button>
                );
              })}
            </nav>
            {daPagina && momentos.length > visiveis.length && (
              <p className="mt-2 text-xs text-fraca">Os títulos das outras páginas de cardápio aparecem quando a prévia está nelas.</p>
            )}
          </div>
          {momentos.map((momento) => (
            <EditorDoMomento key={momento.id} momento={momento} aparece={naProposta.has(momento.id)} aberto={momento.id === atual.id} recorte={nestaPagina(momento.id)} />
          ))}
        </>
      )}
    </Secao>
  );
}

/**
 * `aparece` = o momento tem itens e está na proposta; `aberto` = é o título escolhido na lista; `recorte` = o que do
 * título está na página aberta na prévia (só essas partes e itens aparecem).
 */
function EditorDoMomento(props: { momento: MomentoDaProposta; aparece: boolean; aberto: boolean; recorte?: TituloNaPagina }) {
  const { momento, aparece, aberto, recorte } = props;
  const { executar } = useEditor();
  const campo = (nome: CampoDoMomento) => `momento.${momento.id}.${nome}`;
  const comando = (nome: CampoDoMomento) => (valor: string) => ({ tipo: 'definirMomento', momentoId: momento.id, campo: nome, valor }) as const;
  const textoDoModelo = descricaoDoModelo(momento.titulo);

  return (
    <div
      id={idDoCampo(`momento.${momento.id}`)}
      role="group"
      aria-label={momento.titulo}
      data-titulo={momento.id}
      hidden={!aberto}
      className={cn('min-w-0 flex-col gap-5', aberto ? 'flex' : 'hidden')}
    >
      {!aparece && <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">Sem itens: este título não aparece na proposta.</p>}
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="sobretitulo mb-2">Textos do título</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoLigado campo={campo('titulo')} rotulo="Título" valor={momento.titulo} comando={comando('titulo')} />
          <CampoLigado campo={campo('chamada')} rotulo="Frase de destaque" valor={momento.chamada} comando={comando('chamada')} />
        </div>
        <CampoLigado campo={campo('horario')} rotulo="Horário" valor={momento.horario} linhas={2} comando={comando('horario')} />
        <CampoLigado
          campo={campo('descricao')}
          rotulo="Descrição"
          valor={momento.descricao}
          linhas={3}
          comando={comando('descricao')}
          vazio={textoDoModelo ?? undefined}
          dica={
            textoDoModelo !== null && textoDoModelo !== momento.descricao ? (
              <>
                {momento.descricao === '' && 'Sem texto aqui, a página mostra o texto do modelo. '}
                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => executar(comando('descricao')(textoDoModelo))}>
                  Usar o texto do modelo
                </Button>
              </>
            ) : undefined
          }
        />
        <CampoLigado campo={campo('observacao')} rotulo="Observação" valor={momento.observacao} comando={comando('observacao')} />
      </fieldset>
      <PartesDoMomento momento={momento} recorte={recorte} />
    </div>
  );
}

/**
 * As partes do título e os itens: nome e descrição. As partes com itens vêm primeiro; as sem itens (que não aparecem
 * na proposta) ficam numa linha, no fim. Com `recorte` (a prévia numa página de cardápio), só as partes e os itens
 * que estão naquela página.
 */
function PartesDoMomento({ momento, recorte }: { momento: MomentoDaProposta; recorte?: TituloNaPagina }) {
  const { resultado } = useEditor();
  const secoes = new Map(resultado.secoes.map((secao) => [secao.id, secao]));
  const partes = recorte
    ? recorte.partes.flatMap((parte) => {
        const secao = secoes.get(parte.id);
        return secao ? [{ ...secao, itens: secao.itens.filter((item) => parte.itensIds.includes(item.id)) }] : [];
      })
    : momento.secoesIds.flatMap((secaoId) => {
        const secao = secoes.get(secaoId);
        return secao ? [secao] : [];
      });
  const comItens = partes.filter((secao) => secao.itens.length > 0);
  const semItens = recorte ? [] : partes.filter((secao) => secao.itens.length === 0);

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="sobretitulo mb-2">{recorte ? 'Itens desta página: nome e descrição' : 'Itens: nome e descrição'}</legend>
      {comItens.map((secao) => (
        <div key={secao.id} role="group" aria-label={`Itens de ${secao.titulo}`} className="rounded-lg border border-border/70 px-3 pb-2 pt-2.5">
          <p className="text-sm font-semibold">
            {secao.titulo} <span className="font-normal text-fraca">· {plural(secao.itens.length, 'item', 'itens')}</span>
          </p>
          <ul className="mt-1 flex flex-col divide-y divide-border/60">
            {secao.itens.map((item) => (
              <ItemNoEditor key={item.id} itemId={item.id} nome={item.nome} descricao={item.descricao} />
            ))}
          </ul>
        </div>
      ))}
      {semItens.length > 0 && (
        <p className="text-xs text-fraca">
          Sem itens (não aparecem na proposta): {semItens.map((secao) => secao.titulo).join(', ')}. Os itens entram no passo 4, Itens.
        </p>
      )}
    </fieldset>
  );
}
