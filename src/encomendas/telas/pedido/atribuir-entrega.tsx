import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  APLICATIVOS_DE_ENTREGA,
  atribuicaoLida,
  MAXIMO_DAS_OBSERVACOES_DA_ENTREGA,
  MODALIDADES_DE_ENTREGA,
  NOME_DA_MODALIDADE,
  type ModalidadeDeEntrega,
  type NovaAtribuicao,
} from '@/encomendas/dominio/atribuicao';
import { NOME_DO_TIPO_DE_VEICULO, NOME_DO_VINCULO, TIPOS_DE_VEICULO, type EntregadorNaTela, type TipoDeVeiculo } from '@/encomendas/dominio/entregadores';
import { numeroDoPedido, type Pedido } from '@/encomendas/dominio/pedidos';
import { MENSAGEM_VEICULO_SEM_TIPO, rotuloDoVeiculo, veiculosDoTipo, type Veiculo } from '@/encomendas/dominio/veiculos';
import { CAMINHO_DOS_ACESSOS } from '../acessos/acessos-regras';
import { Alerta } from '../pedidos/alerta';
import { CampoDeFiltro } from '../pedidos/campo-de-filtro';
import { motivoDaFalha } from '../pedidos/regras';
import { useAtribuirEntrega, useEntregadores, useVeiculos } from './dados';
import { LINK } from './estilos';

const OUTRO = 'Outro';

function Formulario({ pedido: p, aoFechar }: { pedido: Pedido; aoFechar(): void }) {
  const idDoAplicativo = useId();
  const idDasObservacoes = useId();
  const cadastro = useEntregadores();
  const veiculos = useVeiculos();
  const atribuir = useAtribuirEntrega();
  // o carro e a moto do buffet de antes abrem como Entregador Particular, já com o tipo
  const a = atribuicaoLida(p.atribuicao);
  const [modalidade, setModalidade] = useState<ModalidadeDeEntrega | ''>(a?.modalidade ?? '');
  const [entregadorId, setEntregadorId] = useState(a?.modalidade === 'entregador' ? (a.entregadorId ?? '') : '');
  const [tipo, setTipo] = useState<TipoDeVeiculo | ''>(a?.modalidade === 'entregador' ? (a.tipoDeVeiculo ?? '') : '');
  const daLista = a?.modalidade === 'aplicativo' && (APLICATIVOS_DE_ENTREGA as readonly string[]).includes(a.aplicativo);
  const [aplicativo, setAplicativo] = useState<string>(a?.modalidade !== 'aplicativo' ? APLICATIVOS_DE_ENTREGA[0] : daLista ? a.aplicativo : OUTRO);
  const [outroAplicativo, setOutroAplicativo] = useState(a?.modalidade === 'aplicativo' && !daLista ? a.aplicativo : '');
  const [observacoes, setObservacoes] = useState(a?.modalidade === 'aplicativo' ? (a.observacoes ?? '') : '');
  const [veiculoId, setVeiculoId] = useState(p.veiculoId ?? '');
  const [erro, setErro] = useState('');

  // só os ativos; o que já leva este pedido continua na lista mesmo desativado (para aparecer escolhido)
  const entregadores = (cadastro.data ?? []).filter((e: EntregadorNaTela) => e.ativo || e.id === entregadorId);
  const todosOsVeiculos: Veiculo[] = veiculos.data ?? [];
  // só os veículos com o tipo (o sem tipo não aparece até ganhar o tipo em Veículos)
  const doTipo = tipo ? veiculosDoTipo(todosOsVeiculos, tipo) : todosOsVeiculos.filter((v) => v.tipo);
  const veiculoRemovido = !!veiculoId && !!veiculos.data && !todosOsVeiculos.some((v) => v.id === veiculoId);
  const veiculoSemTipo = !!veiculoId && todosOsVeiculos.some((v) => v.id === veiculoId && !v.tipo);
  const veiculoDeOutroTipo = !!veiculoId && !veiculoRemovido && !veiculoSemTipo && !doTipo.some((v) => v.id === veiculoId);

  function escolherEntregador(id: string) {
    setEntregadorId(id);
    setErro('');
    // o tipo de costume do entregador já vem escolhido (dá para trocar)
    const habitual = entregadores.find((e) => e.id === id)?.tipoDeVeiculo;
    if (!tipo && habitual) setTipo(habitual);
  }

  function nova(): NovaAtribuicao | string {
    if (modalidade === '') return null;
    if (modalidade === 'entregador') {
      if (!entregadorId) return 'Escolha o entregador.';
      if (!tipo) return 'Escolha o tipo de veículo: moto ou carro.';
      if (veiculoSemTipo) return MENSAGEM_VEICULO_SEM_TIPO;
      if (veiculoDeOutroTipo) return 'O veículo não é do tipo escolhido.';
      // o veículo removido do cadastro continua no pedido se ninguém trocar
      return { modalidade, entregadorId, tipoDeVeiculo: tipo, veiculoId: veiculoRemovido ? undefined : veiculoId || null };
    }
    const nome = aplicativo === OUTRO ? outroAplicativo.trim() : aplicativo;
    return nome ? { modalidade, aplicativo: nome, observacoes: observacoes.trim() } : 'Informe o nome do aplicativo.';
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    const atribuicao = nova();
    if (typeof atribuicao === 'string') return setErro(atribuicao);
    setErro('');
    atribuir.mutate({ id: p.id, atribuicao }, { onSuccess: aoFechar });
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <CampoDeFiltro
        rotulo="Modalidade"
        rotuloTodos="Sem atribuição"
        manterEscolha
        valores={modalidade ? [modalidade] : []}
        onChange={(v) => {
          setModalidade((v[0] as ModalidadeDeEntrega | undefined) ?? '');
          setErro('');
        }}
        opcoes={MODALIDADES_DE_ENTREGA.map((m) => ({ value: m, label: NOME_DA_MODALIDADE[m] }))}
      />

      {modalidade === 'entregador' && (
        <>
          <div className="space-y-1.5">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <CampoDeFiltro
                  rotulo="Entregador"
                  rotuloTodos="Escolha o entregador"
                  manterEscolha
                  disabled={cadastro.isLoading}
                  valores={entregadorId ? [entregadorId] : []}
                  onChange={(v) => escolherEntregador(v[0] ?? '')}
                  opcoes={entregadores.map((m) => ({ value: m.id, label: `${m.nome} · ${NOME_DO_VINCULO[m.vinculo]}${m.ativo ? '' : ' (desativado)'}` }))}
                />
              </div>
              <InfoDica rotulo="Sobre o entregador" className="mb-2.5">
                Vale para o entregador da loja e para o de fora. Quem tem acesso vê o pedido na própria tela.
              </InfoDica>
            </div>
            {cadastro.isError && <p className="text-[13px] text-destructive">Não foi possível carregar os entregadores.</p>}
            {cadastro.data && entregadores.length === 0 && (
              // padrão-dos-textos: manter (nome de tela)
              <p className="text-[13px] text-muted-foreground">
                Nenhum entregador cadastrado. Cadastre em{' '}
                <Link to={CAMINHO_DOS_ACESSOS} onClick={aoFechar} className={LINK}>
                  Configurações › Acessos da equipe
                </Link>
                .
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoDeFiltro
              rotulo="Tipo de veículo"
              rotuloTodos="Escolha moto ou carro"
              manterEscolha
              valores={tipo ? [tipo] : []}
              onChange={(v) => (setTipo((v[0] as TipoDeVeiculo | undefined) ?? ''), setErro(''))}
              opcoes={TIPOS_DE_VEICULO.map((t) => ({ value: t, label: NOME_DO_TIPO_DE_VEICULO[t] }))}
            />
            <CampoDeFiltro
              rotulo="Veículo (opcional)"
              rotuloTodos="Sem veículo do cadastro"
              manterEscolha
              disabled={veiculos.isLoading}
              valores={veiculoId ? [veiculoId] : []}
              onChange={(v) => (setVeiculoId(v[0] ?? ''), setErro(''))}
              opcoes={[
                // o veículo do pedido que não serve (excluído, sem tipo ou de outro tipo) aparece marcado, mas não dá para guardar com ele
                ...(veiculoRemovido || veiculoSemTipo || veiculoDeOutroTipo
                  ? [{ value: veiculoId, label: veiculoRemovido ? 'Veículo excluído' : veiculoSemTipo ? 'Veículo sem tipo' : 'Veículo de outro tipo' }]
                  : []),
                ...doTipo.map((v) => ({ value: v.id, label: v.motorista ? `${rotuloDoVeiculo(v)} · ${v.motorista}` : rotuloDoVeiculo(v) })),
              ]}
            />
          </div>
          {veiculos.data && todosOsVeiculos.length > 0 && doTipo.length === 0 && (
            <p className="-mt-2 text-[13px] text-muted-foreground">
              <Link to="/encomendas/entregas?veiculos=1" onClick={aoFechar} className={LINK}>
                {/* padrão-dos-textos: manter (nome de tela) */}
                Defina o tipo em Veículos.
              </Link>
            </p>
          )}
          {veiculos.data && todosOsVeiculos.length === 0 && (
            <p className="-mt-2 text-[13px] text-muted-foreground">
              Nenhum veículo cadastrado. Cadastre em{' '}
              <Link to="/encomendas/entregas?veiculos=1" onClick={aoFechar} className={LINK}>
                Entregas › Veículos
              </Link>
              .
            </p>
          )}
        </>
      )}

      {modalidade === 'aplicativo' && (
        <>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <CampoDeFiltro
                rotulo="Aplicativo ou empresa"
                rotuloTodos={aplicativo}
                manterEscolha
                semOpcaoTodos
                valores={[aplicativo]}
                onChange={(v) => (setAplicativo(v[0] ?? aplicativo), setErro(''))}
                opcoes={[...APLICATIVOS_DE_ENTREGA, OUTRO].map((nome) => ({ value: nome, label: nome }))}
              />
            </div>
            <InfoDica rotulo="Sobre o serviço de entrega" className="mb-2.5">
              Apenas registro: o sistema não aciona o aplicativo.
            </InfoDica>
          </div>
          {aplicativo === OUTRO && (
            <div className="space-y-1.5">
              <Label htmlFor={idDoAplicativo}>Nome do aplicativo</Label>
              <Input id={idDoAplicativo} value={outroAplicativo} maxLength={40} onChange={(e) => (setOutroAplicativo(e.target.value), setErro(''))} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={idDasObservacoes}>Observações</Label>
            <Input
              id={idDasObservacoes}
              value={observacoes}
              maxLength={MAXIMO_DAS_OBSERVACOES_DA_ENTREGA}
              placeholder="Ex.: código de rastreio, nome do motorista"
              onChange={(e) => setObservacoes(e.target.value)}
            />
          </div>
        </>
      )}

      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      {atribuir.isError && <Alerta className="mb-0">{motivoDaFalha(atribuir.error)}</Alerta>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={atribuir.isPending}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Janela "Quem leva a entrega?": o administrador escolhe entre Entregador particular (do cadastro de Entregadores, com o
 * tipo de veículo e, se quiser, um veículo do cadastro desse tipo) e Serviço de entrega (Uber, 99 ou outro). Fechar ou
 * "Cancelar" não muda nada. `pedido` nulo = fechada.
 */
export function AtribuirEntrega({ pedido, aoFechar }: { pedido: Pedido | null; aoFechar(): void }) {
  return (
    <Dialog open={!!pedido} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>Quem leva a entrega?</DialogTitle>
          <DialogDescription>
            Pedido <span className="tabular-nums">{pedido && numeroDoPedido(pedido.numero)}</span>
            {pedido && ` · ${pedido.dados.nomeCompleto}`}
          </DialogDescription>
        </DialogHeader>
        {pedido && <Formulario key={pedido.id} pedido={pedido} aoFechar={aoFechar} />}
      </DialogContent>
    </Dialog>
  );
}
