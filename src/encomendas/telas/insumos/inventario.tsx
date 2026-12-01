import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { memo, useCallback, useDeferredValue, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { invalidarEstoque } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { lerNumero } from '@/encomendas/dominio/dinheiro';
import { buscarInsumos, insumoAtivo, type Insumo } from '@/encomendas/dominio/insumos';
import type { LinhaDoInventario } from '@/encomendas/dominio/inventario';
import { emFrase } from '@/encomendas/dominio/titulo';
import { useMeuPerfil } from '@/hooks/use-meu-perfil';
import { mensagemDoErro } from '../estoque/estoque-regras';
import { Alerta } from '../pedidos/alerta';
import { ListaDeErros, RodapeDaJanela } from '../producao/janela';
import { saldoDaContagem } from './insumos-regras';
import { JanelaDeFormulario } from './janela-de-formulario';

/** O resumo que o servidor devolve: quantos itens foram ajustados e as linhas que a regra recusou, com o motivo. */
interface ResumoDoInventario {
  ajustados: number;
  iguais: number;
  recusados: { insumoId: string; erro: string }[];
}

/**
 * O Inventário (pedido da dona de 03/11/2026): a contagem do estoque digitada na tela, aberta pelo botão da página
 * Insumos (só o administrador a abre). Lista os insumos ativos e sem "Não uso", com o Saldo atual e o campo Contado em
 * branco: em branco não mexe no item; 0 diz que não tem. Salvar lança, para cada item contado, um ajuste até o contado (o
 * motivo é "Inventário", na unidade do insumo). As linhas salvas saem do formulário; a recusada fica, com a mensagem
 * dela. O id do inventário é sorteado ao salvar quando a contagem mudou desde o último envio (e depois de cada
 * gravação): tentar de novo depois de uma falha, sem mexer, é o mesmo inventário e não lança duas vezes; uma contagem
 * corrigida depois da falha é outro (o ajuste vai até o contado, então não dobra o estoque) e nunca é ignorada. Depois de
 * gravar, o saldo e os alertas da Lista de compras são relidos (`invalidarEstoque`). O responsável é quem entrou.
 */
export function JanelaDoInventario({ insumos, aoFechar }: { insumos: readonly Insumo[]; aoFechar(): void }) {
  const consultas = useQueryClient();
  // quem entrou: o nome do perfil do Regra+ (o `useNomeDoAdm` da origem); sem nome, o digitado é a reserva
  const { nome, carregando: lendoOPerfil } = useMeuPerfil();
  const nomeDaSessao = nome.trim() || undefined;
  const idDoResponsavel = useId();
  const lista = useRef<HTMLUListElement>(null);
  const inventarioId = useRef('');
  // a contagem mudou desde o último envio: o próximo envio sorteia outro id
  const mudou = useRef(true);
  const [busca, setBusca] = useState('');
  const [contados, setContados] = useState<Record<string, string>>({});
  const [recusas, setRecusas] = useState<Record<string, string>>({});
  const [responsavel, setResponsavel] = useState('');
  const [vazio, setVazio] = useState(false);
  const [aviso, setAviso] = useState('');
  const contaveis = useMemo(() => buscarInsumos(insumos.filter((i) => insumoAtivo(i) && !i.naoUso), ''), [insumos]);
  // com quase dois mil insumos, o campo de busca responde na hora e a lista acompanha logo depois
  const buscaDaLista = useDeferredValue(busca);
  const visiveis = useMemo(() => buscarInsumos(contaveis, buscaDaLista), [contaveis, buscaDaLista]);

  const salvar = useMutation({
    mutationFn: ({ id, linhas }: { id: string; linhas: LinhaDoInventario[] }) =>
      chamarRepositorio<ResumoDoInventario>('estoque', 'inventario', { inventarioId: id, linhas, responsavel: (nomeDaSessao ?? responsavel).trim() }),
    onSuccess: async (resumo, { linhas }) => {
      const recusadas = new Map(resumo.recusados.map((r) => [r.insumoId, r.erro]));
      const enviadas = new Set(linhas.map((l) => l.insumoId));
      setContados((atuais) => Object.fromEntries(Object.entries(atuais).filter(([id]) => !enviadas.has(id) || recusadas.has(id))));
      setRecusas(Object.fromEntries(recusadas));
      // as linhas recusadas, com a mensagem, ficam à vista mesmo se a busca as escondia
      if (recusadas.size) setBusca('');
      mudou.current = true;
      setAviso(`Inventário salvo: ${resumo.ajustados} itens ajustados.`);
      // o saldo, as movimentações e os alertas da Lista de compras
      await invalidarEstoque(consultas);
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    setAviso('');
    const linhas = contaveis
      .filter((i) => (contados[i.id] ?? '').trim() !== '')
      // um texto que não é número segue como inválido: a regra recusa a linha e diz o motivo nela
      .map((i) => ({ insumoId: i.id, contado: lerNumero(contados[i.id]) ?? Number.NaN, unidade: i.unidade }));
    setVazio(!linhas.length);
    if (!linhas.length) return;
    if (mudou.current) {
      inventarioId.current = globalThis.crypto.randomUUID();
      mudou.current = false;
    }
    salvar.mutate({ id: inventarioId.current, linhas });
  }
  // estáveis: digitar numa linha só redesenha essa linha (a lista tem quase dois mil insumos)
  const digitar = useCallback((id: string, texto: string) => {
    setContados((atuais) => ({ ...atuais, [id]: texto }));
    mudou.current = true;
    setRecusas((atuais) => {
      if (!(id in atuais)) return atuais;
      const { [id]: _antes, ...resto } = atuais;
      return resto;
    });
    setVazio(false);
  }, []);
  /** Enter passa para o próximo Contado (como o Tab), sem salvar. */
  const proximo = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const campos = [...(lista.current?.querySelectorAll<HTMLInputElement>('input[data-contado]') ?? [])];
    campos[campos.indexOf(e.currentTarget) + 1]?.focus();
  }, []);

  return (
    <JanelaDeFormulario titulo="Inventário" aoFechar={aoFechar} larga>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar por nome ou código"
            placeholder="Buscar por nome ou código"
            className="h-10 pl-9"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        {aviso && (
          <p role="status" className="rounded-md border border-success/20 bg-success/10 px-3 py-2 text-[13px] font-medium text-success">
            {aviso}
          </p>
        )}
        {!visiveis.length ? (
          <p className="py-6 text-center text-muted-foreground">Nenhum insumo encontrado.</p>
        ) : (
          // durante a gravação os campos ficam travados: o que fosse digitado agora sumiria com as linhas salvas
          <fieldset disabled={salvar.isPending} className="m-0 min-w-0 overflow-hidden rounded-lg border border-border/70 p-0">
            <div className="grid grid-cols-2 gap-3 border-b border-border bg-card px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid-cols-[minmax(0,1fr)_7rem_7rem]">
              {/* no celular o nome fica numa linha só dele: o cabeçalho mostra só as duas colunas de baixo */}
              <span className="hidden sm:block">Insumo</span>
              <span className="text-right">Saldo atual</span>
              <span>Contado</span>
            </div>
            <ul ref={lista} aria-label="Inventário">
              {visiveis.map((i) => (
                <LinhaDaContagem key={i.id} insumo={i} valor={contados[i.id] ?? ''} recusa={recusas[i.id]} aoDigitar={digitar} aoTeclar={proximo} />
              ))}
            </ul>
          </fieldset>
        )}
        {/* enquanto o perfil é lido, o campo não pisca na tela */}
        {!nomeDaSessao && !lendoOPerfil && (
          <div className="grid gap-1.5">
            <Label htmlFor={idDoResponsavel}>Responsável</Label>
            <Input id={idDoResponsavel} autoComplete="name" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
          </div>
        )}
        {vazio && <Alerta className="mb-0">Preencha a quantidade contada de pelo menos um item.</Alerta>}
        {salvar.isError && <ListaDeErros erros={[mensagemDoErro(salvar.error, 'Não foi possível salvar.')]} />}
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar inventário'} ocupado={salvar.isPending} />
      </form>
    </JanelaDeFormulario>
  );
}

/** Uma linha da contagem: o nome (no celular, numa linha só dele), o Saldo atual e o campo Contado, e a recusa embaixo. */
const LinhaDaContagem = memo(function LinhaDaContagem({
  insumo: i,
  valor,
  recusa,
  aoDigitar,
  aoTeclar,
}: {
  insumo: Insumo;
  valor: string;
  recusa: string | undefined;
  aoDigitar(id: string, texto: string): void;
  aoTeclar(e: KeyboardEvent<HTMLInputElement>): void;
}) {
  return (
    <li className="grid grid-cols-2 items-center gap-x-3 gap-y-1 border-b border-border/60 px-4 py-2 [content-visibility:auto] last:border-b-0 sm:grid-cols-[minmax(0,1fr)_7rem_7rem]">
      <span data-nome title={i.nome} className="col-span-2 min-w-0 truncate text-[14px] font-medium sm:col-span-1">
        {emFrase(i.nome)}
      </span>
      <span className="text-right text-[13.5px] tabular-nums text-muted-foreground">{saldoDaContagem(i)}</span>
      <Input
        data-contado
        aria-label={`Contado: ${i.nome}`}
        inputMode="decimal"
        autoComplete="off"
        aria-invalid={recusa ? true : undefined}
        className="h-9 text-right tabular-nums"
        value={valor}
        onChange={(e) => aoDigitar(i.id, e.target.value)}
        onKeyDown={aoTeclar}
      />
      {recusa && (
        <p role="alert" className="col-span-2 text-[12.5px] leading-snug text-destructive sm:col-span-3">
          {emFrase(recusa)}
        </p>
      )}
    </li>
  );
});
