// Os acessos de um buffet: quais grupos ele tem, até quando cada um vale, e o
// que isso soma na prática.
//
// Antes existia um seletor só, porque o banco guardava um grupo por pessoa. Com
// cada compra dando um grupo (pela oferta, desde a decisão do dono de
// 16/09/2026), a segunda compra apagaria a primeira. Por isso agora são
// vários, e o que a pessoa enxerga é a UNIÃO de todos os vigentes. Esta tela
// mostra essa união explicitamente ("Acesso efetivo"), porque é a pergunta que
// o admin realmente faz: *o que essa pessoa está vendo hoje?*
//
// Acesso de compra (origem 'guru') é só de leitura aqui desde a decisão do dono
// de 07/10/2026: sem lixeira e sem campo de prazo. Ele muda pelo grupo e pela
// validade da oferta (Configurações, Grupos de acesso, Ofertas), por reembolso
// ou pela sincronização. O acesso manual continua livre.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { CalendarClock, CalendarDays, History, Plus, ShoppingCart, Trash2, UserCog } from 'lucide-react';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import CampoData from '@/components/CampoData';
import GrupoPicker from '@/components/admin/GrupoPicker';
import {
  adicionarGrupo, definirDataFim, diaDoVencimento, getHistoricoDoUsuario,
  ONDE_MUDA_O_ACESSO_DE_COMPRA, removerGrupo, rotuloFuncionalidade, unirFuncionalidades,
  vinculoDeCompra, vinculoVigente, type GrupoAcesso, type Vinculo,
} from '@/lib/permissoes';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  nome: string;
  grupos: GrupoAcesso[];
  vinculos: Vinculo[];
  onCriarNovoGrupo: () => void;
}

const dataCurta = (iso: string) => format(parseISO(iso), "dd/MM/yyyy", { locale: ptBR });

/** O prazo como texto, no dia de Brasília (o mesmo que o CampoData mostraria). */
const prazoEmTexto = (dataFim: string | null): string => {
  if (!dataFim) return 'Sem prazo';
  const [ano, mes, dia] = diaDoVencimento(dataFim).split('-');
  return `${dia}/${mes}/${ano}`;
};

export default function GruposDoUsuarioDialog({
  open, onOpenChange, userId, nome, grupos, vinculos, onCriarNovoGrupo,
}: Props) {
  const qc = useQueryClient();
  const [novoGrupo, setNovoGrupo] = useState('');
  const [novoPrazo, setNovoPrazo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [removendo, setRemovendo] = useState<Vinculo | null>(null);
  const [verHistorico, setVerHistorico] = useState(false);

  const { data: historico = [] } = useQuery({
    queryKey: ['historico-acesso', userId],
    enabled: open && verHistorico,
    queryFn: () => getHistoricoDoUsuario(userId),
  });

  const porId = new Map(grupos.map((g) => [g.id, g]));
  const vigentes = vinculos.filter(vinculoVigente);
  const vencidos = vinculos.filter((v) => !vinculoVigente(v));
  const efetivas = unirFuncionalidades(vinculos, grupos);
  const jaTem = new Set(vinculos.map((v) => v.group_id));
  const disponiveis = grupos.filter((g) => !jaTem.has(g.id));

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['user-access-groups'] });
    qc.invalidateQueries({ queryKey: ['historico-acesso', userId] });
  };

  const acrescentar = async () => {
    if (!novoGrupo) return;
    setOcupado(true);
    try {
      await adicionarGrupo(userId, novoGrupo, novoPrazo);
      setNovoGrupo(''); setNovoPrazo('');
      recarregar();
      toast.success('Acesso acrescentado');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao acrescentar o acesso');
    } finally {
      setOcupado(false);
    }
  };

  // Só a linha manual chega aqui: a de compra não tem campo de prazo.
  // Recarrega também no erro: "nada mudou" quer dizer que a lista daqui estava
  // velha (outro admin tirou a linha), como no "tirar todo o acesso".
  const mudarPrazo = async (v: Vinculo, dia: string) => {
    try {
      await definirDataFim(userId, v.group_id, dia);
      toast.success(dia ? `Vale até ${format(parseISO(dia), 'dd/MM/yyyy')}` : 'Passou a não expirar');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao mudar o prazo');
    } finally {
      recarregar();
    }
  };

  const confirmarRemocao = async () => {
    if (!removendo) return;
    try {
      await removerGrupo(userId, removendo.group_id);
      toast.success('Acesso removido');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao remover o acesso');
    } finally {
      recarregar();
      setRemovendo(null);
    }
  };

  const linhaDeVinculo = (v: Vinculo, vigente: boolean) => {
    const g = porId.get(v.group_id);
    const deCompra = vinculoDeCompra(v);
    return (
      <div
        key={v.group_id}
        className={`flex flex-wrap items-center gap-2 rounded-lg border border-border/70 px-3 py-2.5 ${
          vigente ? 'bg-card' : 'bg-muted/40'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`truncate text-[13.5px] font-semibold ${vigente ? 'text-foreground' : 'text-muted-foreground'}`}>
              {g?.name ?? 'Grupo removido'}
            </span>
            {/* De onde veio: o sincronizador só mexe nas linhas de compra,
                então a diferença importa para quem está olhando.
                O texto NÃO diz mais "no Guru": aqui a origem 'guru' significa
                "veio de uma compra", venha ela do Guru ou da Kirvano. A
                plataforma de verdade fica onde ela é sempre inequívoca, na
                venda, porque duas compras de plataformas diferentes podem dar
                o mesmo grupo e esta linha é uma só. */}
            <span
              title={v.origem === 'guru' ? 'Veio de uma compra' : 'Dado à mão pelo admin'}
              className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[10.5px] font-semibold text-muted-foreground"
            >
              {v.origem === 'guru'
                ? <><ShoppingCart className="h-2.5 w-2.5" /> Compra</>
                : <><UserCog className="h-2.5 w-2.5" /> Manual</>}
            </span>
          </div>
          <span className="text-[11.5px] text-muted-foreground">
            {g ? `${g.features.length} funcionalidade${g.features.length === 1 ? '' : 's'}` : ''}
            {!vigente && v.data_fim && ` · venceu em ${dataCurta(v.data_fim)}`}
          </span>
        </div>

        {deCompra ? (
          <>
            {/* Compra: o prazo é o da oferta e aparece só como texto, no lugar
                e na largura do campo, para as linhas continuarem alinhadas. */}
            <div
              title={v.data_fim ? `Vale até: ${prazoEmTexto(v.data_fim)}` : 'Sem prazo'}
              data-prazo-de-compra=""
              className="flex w-[150px] shrink-0 items-center gap-2 px-3 py-2 text-[13.5px] font-medium text-muted-foreground"
            >
              <CalendarDays className="h-4 w-4 shrink-0" />
              <span className="truncate">{prazoEmTexto(v.data_fim)}</span>
            </div>
            {/* O "i" fica no lugar da lixeira, na mesma largura. */}
            <span className="flex w-7 shrink-0 justify-center">
              <InfoDica rotulo="Sobre: acesso de compra">
                {ONDE_MUDA_O_ACESSO_DE_COMPRA} Aqui ele não se tira nem muda de prazo.
              </InfoDica>
            </span>
          </>
        ) : (
          <>
            <CampoData
              valor={diaDoVencimento(v.data_fim)}
              onChange={(dia) => mudarPrazo(v, dia)}
              title="Vale até"
              placeholder="Sem prazo"
              compacto={false}
              className="w-[150px] shrink-0"
            />

            <button
              type="button"
              title={`Remover o acesso ao grupo ${g?.name ?? ''}`}
              onClick={() => setRemovendo(v)}
              className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    );
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <TituloComDica dica="Cada oferta comprada libera um grupo e o que a pessoa enxerga é a soma de todos os grupos vigentes. Comprar uma oferta menor nunca tira o que uma maior já liberou. Um grupo com prazo deixa de contar no dia seguinte ao vencimento, sozinho. O acesso de compra só muda pela oferta: aqui se acrescenta, muda ou tira só o acesso manual.">
              Acessos de {nome}
            </TituloComDica>
          </DialogHeader>

          {/* O que o admin realmente quer saber, e por isso vem primeiro. */}
          <div className="rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">
              Acesso efetivo hoje
            </span>
            {efetivas.size === 0 ? (
              <p className="mt-1 text-[13px] text-muted-foreground">
                Sem acesso a nada. Ao entrar, esta pessoa vê o recado de acesso
                encerrado e não abre o sistema.
              </p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[...efetivas].map((f) => (
                  <span key={f} className="rounded-full bg-primary/10 px-2 py-0.5 text-[11.5px] font-medium text-primary">
                    {rotuloFuncionalidade(f)}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            {vigentes.length === 0 && vencidos.length === 0 && (
              <p className="py-2 text-[13px] text-muted-foreground">
                Nenhum grupo atribuído ainda.
              </p>
            )}
            {vigentes.map((v) => linhaDeVinculo(v, true))}

            {vencidos.length > 0 && (
              <>
                <span className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Vencidos
                </span>
                {/* Ficam à vista de propósito: é por eles que se renova, e o
                    cliente que ligar perguntando está falando destes. */}
                {vencidos.map((v) => linhaDeVinculo(v, false))}
              </>
            )}
          </div>

          {/* Acrescentar */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2.5">
            <GrupoPicker
              grupos={disponiveis}
              value={novoGrupo}
              onChange={setNovoGrupo}
              onCriarNovo={onCriarNovoGrupo}
              placeholder={disponiveis.length ? 'Acrescentar grupo…' : 'Todos os grupos já foram dados'}
              disabled={!disponiveis.length}
              className="min-w-[180px] flex-1"
            />
            <CampoData
              valor={novoPrazo} onChange={setNovoPrazo}
              title="Vale até" placeholder="Sem prazo" compacto={false}
              className="w-[150px]"
            />
            <Button type="button" size="sm" onClick={acrescentar} disabled={!novoGrupo || ocupado}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Acrescentar
            </Button>
          </div>

          {/* Histórico */}
          <div>
            <button
              type="button"
              onClick={() => setVerHistorico((v) => !v)}
              className="flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <History className="h-3.5 w-3.5" />
              {verHistorico ? 'Esconder o histórico' : 'Ver o histórico de acesso'}
            </button>

            {verHistorico && (
              <div className="mt-2 flex flex-col gap-1 border-l-2 border-border pl-3">
                {historico.length === 0 && (
                  <span className="text-[12.5px] text-muted-foreground">Nada registrado ainda.</span>
                )}
                {historico.map((h) => (
                  <div key={h.id} className="flex flex-wrap items-baseline gap-x-2 text-[12.5px]">
                    <span className="tabular-nums text-muted-foreground">
                      {format(parseISO(h.ocorrido_em), 'dd/MM/yy HH:mm', { locale: ptBR })}
                    </span>
                    <span className="font-medium text-foreground">
                      {h.evento === 'concedido' && 'ganhou'}
                      {h.evento === 'alterado' && 'mudou o prazo de'}
                      {h.evento === 'removido' && 'perdeu'}
                      {h.evento === 'expirado' && 'venceu'}
                    </span>
                    <span className="text-foreground">{h.grupo_slug ?? ''}</span>
                    {h.origem === 'guru' && <span className="text-muted-foreground">(compra)</span>}
                    {h.data_fim && (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <CalendarClock className="h-3 w-3" /> até {dataCurta(h.data_fim)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!removendo}
        onOpenChange={(o) => !o && setRemovendo(null)}
        title="Remover este acesso?"
        description={
          removendo
            ? `${nome} deixa de ter as funcionalidades do grupo "${porId.get(removendo.group_id)?.name ?? ''}". O que outros grupos liberarem continua valendo, e o histórico guarda que esse acesso existiu.`
            : ''
        }
        confirmLabel="Remover"
        destrutiva
        onConfirm={confirmarRemocao}
      />
    </>
  );
}
