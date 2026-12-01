import { useState } from 'react';
import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useEditor } from '../cardapio/editor';
import { FormatosDoServico, PartesDoZero } from './etapa-tipo';

/** O formato único do cardápio de antes, na lista dos serviços. */
const DO_CARDAPIO = '(cardapio)';

/**
 * Passo 3 (fluxo de 30/09/2026): o formato de cada serviço usado no cardápio. O formato diz as partes do serviço e
 * quantos itens entram em cada uma; é isso que o passo 4 (Itens) cobra. Os formatos criados aqui ficam guardados e
 * servem a outros cardápios; o cardápio guarda uma cópia, então mudar algo só nele não muda o formato guardado.
 * Cada serviço só vê os formatos da família dele (pedido de 01/10/2026): os de Almoço/Jantar não servem ao Coquetel.
 * O cardápio de antes do fluxo novo continua com o formato único dele (o do serviço da base).
 */
export function EtapaFormatos() {
  const { cardapio, indice, executar } = useEditor();
  const [aberto, setAberto] = useState<string | null>(null);
  const daBase = cardapio.servicoId === null ? undefined : indice.servicos.get(cardapio.servicoId);

  // No chip, o formato do serviço; sem ele, "a escolher" quando a família tem formatos (pedido de 02/10/2026: "sem formato"
  // parecia dizer que não havia formatos) e "sem formato" quando não há o que escolher
  const temFormatos = (familia: string | null) => familia !== null && indice.servicos.get(familia)?.disponivel === true;
  const lista = [
    ...(daBase ? [{ id: DO_CARDAPIO, nome: daBase.nome, formato: cardapio.formatoProprio?.nome ?? indice.tipos.get(cardapio.tipoId ?? '')?.nome ?? '', familia: daBase.id }] : []),
    ...cardapio.servicos.map((servico) => ({ id: servico.id, nome: servico.nome, formato: servico.formatoNome, familia: servico.familia })),
  ];

  if (lista.length === 0) {
    // O cardápio do zero de antes do fluxo novo escolhe as partes
    if (cardapio.secoes.length > 0) return <PartesDoZero />;
    return (
      <section>
        <Cabecalho titulo="Formato de cada serviço" />
        <Alerta tipo="info">
          Escolha os serviços deste cardápio no passo 2 para definir o formato de cada um.{' '}
          <Button variant="link" className="h-auto p-0" onClick={() => executar({ tipo: 'irParaEtapa', etapa: 2 }, { semHistorico: true })}>
            Ir para Serviços
          </Button>
        </Alerta>
      </section>
    );
  }
  const atual = lista.some((item) => item.id === aberto) ? aberto : lista[0].id;
  const alvo = cardapio.servicos.find((servico) => servico.id === atual);
  // A família do serviço: o serviço da base cujos formatos servem a ele (pedido de 01/10/2026)
  const familia = alvo?.familia ? indice.servicos.get(alvo.familia) : undefined;

  return (
    <section>
      <Cabecalho
        titulo="Formato de cada serviço"
        texto="O formato diz as partes do serviço e quantos itens entram em cada uma. Os formatos que você cria ficam guardados para os outros cardápios."
      />
      <nav aria-label="Serviços do cardápio" className="mb-6 flex flex-wrap gap-1.5">
        {lista.map((item) => {
          const ligado = item.id === atual;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={ligado ? 'true' : undefined}
              onClick={() => setAberto(item.id)}
              className={cn(
                'rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligado ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'bg-card hover:border-input hover:bg-muted',
              )}
            >
              {item.nome}
              <span className={cn('ml-1.5 text-xs font-normal', ligado ? 'text-primary-foreground/85' : 'text-fraca')}>{item.formato || (temFormatos(item.familia) ? 'a escolher' : 'sem formato')}</span>
            </button>
          );
        })}
      </nav>
      {atual === DO_CARDAPIO && daBase && <FormatosDoServico servico={daBase} />}
      {alvo && familia && <FormatosDoServico key={alvo.id} servico={familia} alvo={alvo} />}
      {alvo && !familia && (
        <Alerta tipo="info">
          {alvo.nome} ainda não tem uma família de formatos: as categorias dele se escolhem no passo 4, com &quot;Adicionar categoria&quot;.
        </Alerta>
      )}
    </section>
  );
}
