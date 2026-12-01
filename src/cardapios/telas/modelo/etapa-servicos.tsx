import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ServicoDoCardapio } from '@/cardapios/nucleo/modelo';
import { PREFIXO_DO_SERVICO_PROPRIO } from '@/cardapios/nucleo/servicos-proprios';
import { useSalvarServicosProprios, useServicosProprios } from '@/cardapios/lib/consultas';
import { plural } from '@/cardapios/lib/formato';
import { CampoConvidados } from '../cardapio/campo-convidados';
import { useEditor } from '../cardapio/editor';
import { useModeloEscolhido } from '../proposta/proposta';
import { servicosParaMarcar } from './servicos-para-marcar';

export { PREFIXO_DO_SERVICO_PROPRIO };

/**
 * Passo 2 (fluxo de 30/09/2026): o nome do cardápio e os serviços que este cardápio usa: os da base (as famílias de
 * formato são serviços, pedido de 02/10/2026), os do modelo que a base não tem e os criados pelo dono do buffet, que
 * ficam guardados para todos os cardápios (dados/servicos.json). O buffet (nome, logos e contatos) é o mesmo em
 * todos: fica em "Meu buffet" (pedido de 01/10/2026). Marcar um serviço não muda o modelo nem a base: só diz o que
 * entra neste cardápio, e cada serviço é uma página dele (pedido de 02/10/2026).
 */
export function EtapaServicos() {
  const { cardapio, indice, executar, ligar } = useEditor();
  const modelo = useModeloEscolhido();
  const [paraTirar, setParaTirar] = useState<ServicoDoCardapio | null>(null);
  const [novoNome, setNovoNome] = useState('');
  const [faltaNome, setFaltaNome] = useState(false);
  const biblioteca = useServicosProprios();
  const salvarServicos = useSalvarServicosProprios();
  const proprios = biblioteca.data?.servicos ?? [];
  const lista = servicosParaMarcar(modelo?.manifesto.servicos ?? [], indice.catalogo.servicos, proprios);
  const ordem = lista.map((servico) => servico.id);
  // Os serviços usados que não estão na lista: os de um modelo escolhido antes e os seus que saíram da lista
  const deFora = cardapio.servicos.filter((servico) => !ordem.includes(servico.id));
  const proprio = (id: string) => id.startsWith(PREFIXO_DO_SERVICO_PROPRIO);
  // Serviço do dono do buffet (pedido de 01/10/2026): entra neste cardápio e fica guardado para os outros (02/10/2026),
  // sem família de formato (ela saiu do passo 2 a pedido dela): as categorias dele se escolhem no passo 4
  const criarServico = () => {
    const nome = novoNome.trim();
    if (nome === '') {
      setFaltaNome(true);
      return;
    }
    const servico = { id: `${PREFIXO_DO_SERVICO_PROPRIO}${crypto.randomUUID()}`, nome, familia: null };
    if (executar({ tipo: 'usarServico', servicoId: servico.id, nome, usar: true, ordem: [...ordem, servico.id], familia: servico.familia }) === null) {
      salvarServicos.mutate((atual) => ({ servicos: [...atual.servicos, servico] }));
      setNovoNome('');
      setFaltaNome(false);
    }
  };
  /** Tira um serviço seu da lista: os cardápios que já o usam (este também) continuam como estão. */
  const excluirDaLista = (id: string) => salvarServicos.mutate((atual) => ({ servicos: atual.servicos.filter((servico) => servico.id !== id) }));
  const usado = (id: string) => cardapio.servicos.find((servico) => servico.id === id);
  /** Os itens já escolhidos no serviço (nas partes do título dele). */
  const itensDe = (servicoId: string): number => {
    const partes = new Set(cardapio.proposta.momentos.find((momento) => momento.id === servicoId)?.secoesIds ?? []);
    return cardapio.secoes.filter((secao) => partes.has(secao.id)).reduce((total, secao) => total + secao.itens.length, 0);
  };
  const alternar = (servico: { id: string; nome: string; familia: string | null }, usar: boolean) => {
    const atual = usado(servico.id);
    if (!usar && atual && itensDe(servico.id) > 0) {
      setParaTirar(atual);
      return;
    }
    executar({ tipo: 'usarServico', servicoId: servico.id, nome: servico.nome, usar, ordem, familia: servico.familia });
  };
  // O cardápio de antes do fluxo novo tem o serviço da base (Almoço/Jantar, Coffee break) e as partes dele
  const servicoDaBase = cardapio.servicoId === null ? undefined : indice.servicos.get(cardapio.servicoId);

  return (
    <section>
      <Cabecalho titulo="Dados e serviços" texto="Dê um nome ao cardápio e marque os serviços que ele usa." />
      <div className="cartao mb-6 flex max-w-[760px] flex-wrap gap-4 p-6">
        <h2 className="w-full font-titulo text-lg font-semibold">Informações básicas</h2>
        <label className="flex w-full max-w-[380px] flex-col gap-1.5 text-[13px] font-medium text-muted-foreground">
          Nome do cardápio
          <CampoTexto aparencia="caixa" rotulo="Nome do cardápio" valor={cardapio.nome} {...ligar('nome', (nome: string) => ({ tipo: 'renomearCardapio', nome }))} />
        </label>
        {/* O número de convidados é do cliente: entra na proposta (pedido de 29/09/2026) */}
        {cardapio.uso === 'cliente' && <CampoConvidados />}
      </div>

      <section aria-labelledby="servicos-do-cardapio" className="cartao max-w-[760px] p-6">
        <h2 id="servicos-do-cardapio" className="font-titulo text-lg font-semibold">
          Serviços deste cardápio
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Marque os serviços que entram neste cardápio.</p>
        {!modelo && (
          <Alerta tipo="info" className="mt-3">
            Escolha o modelo no passo 1 para ver também os serviços dele.{' '}
            <Button variant="link" className="h-auto p-0" onClick={() => executar({ tipo: 'irParaEtapa', etapa: 1 }, { semHistorico: true })}>
              Ir para Modelo
            </Button>
          </Alerta>
        )}
        {biblioteca.error && <Alerta className="mt-3">Não deu para abrir os seus serviços: {biblioteca.error.message}</Alerta>}
        {salvarServicos.error && <Alerta className="mt-3">Não deu para guardar os seus serviços: {salvarServicos.error.message}</Alerta>}
        <ul aria-label="Serviços do modelo" className="mt-4 grid gap-2 sm:grid-cols-2">
          {[...lista, ...deFora.map((servico) => ({ ...servico, origem: 'fora' as const }))].map((servico) => {
            const marcado = usado(servico.id) !== undefined;
            const itens = marcado ? itensDe(servico.id) : 0;
            return (
              <li key={servico.id}>
                <label
                  className={
                    marcado
                      ? 'flex cursor-pointer items-center gap-3 rounded-lg border border-primary bg-accent/50 px-4 py-3'
                      : 'flex cursor-pointer items-center gap-3 rounded-lg border border-border/80 bg-card px-4 py-3 hover:border-input'
                  }
                >
                  <Checkbox checked={marcado} onCheckedChange={(valor) => alternar(servico, valor === true)} aria-label={servico.nome} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{servico.nome}</span>
                    {marcado && (
                      <span className="block text-xs text-fraca">
                        {usado(servico.id)?.formatoNome ? `Formato: ${usado(servico.id)?.formatoNome}` : 'Ainda sem formato'}
                        {itens > 0 ? ` · ${plural(itens, 'item', 'itens')}` : ''}
                      </span>
                    )}
                    {servico.origem === 'proprio' && <span className="block text-xs text-fraca">Serviço seu</span>}
                    {servico.origem === 'fora' && <span className="block text-xs text-fraca">{proprio(servico.id) ? 'Serviço seu, fora da lista' : 'Não está na lista de agora'}</span>}
                  </span>
                  {/* A lixeira fica dentro do cartão do serviço seu (pedido de 02/10/2026); o clique nela não marca a caixa */}
                  {servico.origem === 'proprio' && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="-mr-2 shrink-0 text-fraca"
                      aria-label={`Excluir ${servico.nome} da lista`}
                      onClick={(evento) => {
                        evento.preventDefault();
                        evento.stopPropagation();
                        excluirDaLista(servico.id);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
        <form
          aria-label="Criar serviço"
          className="mt-4 flex flex-wrap items-end gap-2 border-t border-border/70 pt-4"
          onSubmit={(evento) => {
            evento.preventDefault();
            criarServico();
          }}
        >
          <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-[13px] font-medium text-muted-foreground">
            Outro serviço (fica para todos os cardápios)
            <Input
              value={novoNome}
              placeholder="Ex.: Mesa de frios"
              aria-invalid={faltaNome && novoNome.trim() === ''}
              onChange={(evento) => {
                setNovoNome(evento.target.value);
                setFaltaNome(false);
              }}
            />
          </label>
          <Button type="submit" variant="outline">
            <Plus /> Adicionar serviço
          </Button>
          {faltaNome && novoNome.trim() === '' && (
            <p role="alert" className="w-full text-xs text-destructive">
              Dê um nome ao serviço.
            </p>
          )}
        </form>
        {servicoDaBase && cardapio.secoes.length > 0 && (
          <p className="mt-4 text-sm text-fraca">Este cardápio também tem as partes de {servicoDaBase.nome}, montadas antes; elas continuam no cardápio.</p>
        )}
      </section>

      <Dialog open={paraTirar !== null} onOpenChange={(aberto) => !aberto && setParaTirar(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deixar de usar {paraTirar?.nome}?</DialogTitle>
            <DialogDescription>
              As partes deste serviço ({plural(paraTirar ? itensDe(paraTirar.id) : 0, 'item', 'itens')}) saem deste cardápio. O serviço continua na lista. Se mudar
              de ideia, desfaça com Ctrl+Z.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setParaTirar(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                if (paraTirar) executar({ tipo: 'usarServico', servicoId: paraTirar.id, nome: paraTirar.nome, usar: false, ordem });
                setParaTirar(null);
              }}
            >
              Deixar de usar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
