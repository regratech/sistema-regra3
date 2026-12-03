import { Loader2, MapPin, Palette, Store, TicketPercent, Truck, Users, type LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { useSearchParams } from 'react-router-dom';
import InfoDica from '@/components/InfoDica';
import { SecaoAcessosDaEquipe } from '@/encomendas/telas/acessos/resumo-dos-acessos';
import { SecaoCuponsDeDesconto } from '@/encomendas/telas/configuracoes/cupons';
import { SecaoFrete } from '@/encomendas/telas/configuracoes/frete';
import { IdentidadeVisualDaLoja } from '@/encomendas/telas/configuracoes/identidade-visual';
import { InformacoesDaLoja } from '@/encomendas/telas/configuracoes/informacoes-da-loja';
import { Retirada } from '@/encomendas/telas/configuracoes/retirada';
import { useConfiguracaoDaPagina } from '@/encomendas/telas/configuracoes/usar-configuracao-da-pagina';
import { Alerta } from '@/encomendas/telas/pedidos/alerta';
import { AbasDasSecoes } from '@/encomendas/telas/produtos/abas-das-secoes';

/**
 * As páginas das Configurações, na ordem combinada com a dona (16/10/2026); `id` é o nome no endereço (`?aba=`) e
 * `antigos`, os das abas de antes: os links antigos continuam abrindo a página certa.
 */
const PAGINAS: { id: string; titulo: string; icone: LucideIcon; Conteudo: ComponentType; antigos?: string[] }[] = [
  { id: 'informacoes-do-buffet', titulo: 'Informações da loja', icone: Store, Conteudo: InformacoesDaLoja, antigos: ['pagamento', 'contato-do-responsavel-pelo-buffet'] },
  { id: 'retirada', titulo: 'Retirada', icone: MapPin, Conteudo: Retirada, antigos: ['endereco-de-retirada', 'horario-de-funcionamento-para-retirada'] },
  { id: 'frete', titulo: 'Frete', icone: Truck, Conteudo: SecaoFrete },
  { id: 'cupons-de-desconto', titulo: 'Cupons de desconto', icone: TicketPercent, Conteudo: SecaoCuponsDeDesconto },
  { id: 'acessos-da-equipe', titulo: 'Acessos da equipe', icone: Users, Conteudo: SecaoAcessosDaEquipe },
  { id: 'identidade-visual', titulo: 'Identidade visual', icone: Palette, Conteudo: IdentidadeVisualDaLoja },
];

const paginaDaAba = (aba: string | null) => (PAGINAS.find((p) => p.id === aba || p.antigos?.includes(aba ?? '')) ?? PAGINAS[0]).id;

/**
 * `/encomendas/configuracoes`: as páginas das configurações numa lista na vertical, à esquerda (o título da tela vem do
 * cabeçalho do Regra+). Cada parte continua com o próprio cartão e o próprio Salvar. As páginas fora de vista continuam
 * montadas, só escondidas (`hidden` e a classe `hidden`): trocar de página não perde o que está sendo digitado.
 */
export default function ConfiguracoesDaLojaPage() {
  const atual = useConfiguracaoDaPagina();
  const [busca, setBusca] = useSearchParams();
  const ativa = paginaDaAba(busca.get('aba'));
  const escolher = (id: string) =>
    setBusca(
      (b) => {
        const nova = new URLSearchParams(b);
        if (id === PAGINAS[0].id) nova.delete('aba');
        else nova.set('aba', id);
        return nova;
      },
      { replace: true },
    );

  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <div className="mb-3 flex items-center">
        {/* TEXTO NOVO: o nome do botão do "i" */}
        <InfoDica rotulo="Sobre: Configurações da loja">Os dados da loja que aparecem para os clientes e para a equipe.</InfoDica>
      </div>
      {/* a coluna das páginas só a partir de xl: antes disso ela apertaria os campos */}
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[14rem_minmax(0,1fr)] xl:items-start xl:gap-8">
        <AbasDasSecoes partes={PAGINAS} ativa={ativa} aoEscolher={escolher} />
        <div className="min-w-0 max-w-3xl">
          {atual.isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
          ) : !atual.data ? (
            // só sem nada lido: a releitura que falha não tira da tela os cartões nem o que está digitado neles
            <Alerta>Não foi possível carregar.</Alerta>
          ) : (
            PAGINAS.map(({ id, Conteudo }) => (
              <div key={id} role="tabpanel" id={`painel-${id}`} aria-labelledby={`aba-${id}`} hidden={id !== ativa} className={id === ativa ? 'min-w-0' : 'hidden'}>
                <Conteudo />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
