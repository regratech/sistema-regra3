import { AtSign, Bike, Car, KeyRound, Loader2, Pencil, Phone, UserRound } from 'lucide-react';
import { useState } from 'react';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { NOME_DO_TIPO_DE_VEICULO, NOME_DO_VINCULO, type DadosDoEntregador, type EntregadorNaTela } from '@/encomendas/dominio/entregadores';
import { cn } from '@/lib/utils';
import { usePodeGravar } from '../configuracoes/secao-regras';
import { useEntregadores } from '../pedido/dados';
import { CARTAO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { motivoDaFalha } from '../pedidos/regras';
import { Janela } from '../producao/janela';
import { FormularioDoEntregador } from './formulario-do-entregador';
import { useGravarAcesso } from './usar-gravar-acesso';

const SELO = 'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold';

/** Os dados do entregador para salvar de novo, com outro "ativo" (o acesso fica como está). */
const comAtivo = (e: EntregadorNaTela, ativo: boolean): DadosDoEntregador => ({
  id: e.id,
  nome: e.nome,
  telefones: e.telefones,
  vinculo: e.vinculo,
  tipoDeVeiculo: e.tipoDeVeiculo ?? '',
  observacoes: e.observacoes ?? '',
  login: e.login ?? '',
  ativo,
});

interface AcoesDoCartao {
  ocupado: boolean;
  aoEditar(): void;
  aoRedefinir(): void;
  aoAtivar(ativo: boolean): void;
}

/** Um entregador na lista: o nome, as marcas (da loja ou particular, veículo de costume) e os contatos. Sem `acoes`, só para ver. */
function CartaoDoEntregador({ e, acoes }: { e: EntregadorNaTela; acoes?: AcoesDoCartao }) {
  const Icone = e.tipoDeVeiculo === 'moto' ? Bike : e.tipoDeVeiculo === 'carro' ? Car : UserRound;
  return (
    <li aria-label={e.nome} className={cn(CARTAO, 'grid min-w-0 grid-cols-1 content-start gap-2.5 p-4 text-sm', !e.ativo && 'opacity-75')}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
          <Icone className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold">{e.nome}</p>
          <p className="mt-1 flex flex-wrap gap-1.5">
            <span className={cn(SELO, 'bg-accent text-accent-foreground')}>{NOME_DO_VINCULO[e.vinculo]}</span>
            {e.tipoDeVeiculo && <span className={cn(SELO, 'bg-muted text-foreground')}>{NOME_DO_TIPO_DE_VEICULO[e.tipoDeVeiculo]}</span>}
            {!e.ativo && <span className={cn(SELO, 'bg-muted text-foreground')}>Desativado</span>}
          </p>
        </div>
        {acoes && (
          <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Editar ${e.nome}`} onClick={acoes.aoEditar}>
            <Pencil aria-hidden />
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-1 text-muted-foreground">
        {e.telefones.map((t, i) => (
          <p key={i} className="flex items-center gap-1.5 tabular-nums">
            <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{t}</span>
            {i === 0 && e.telefones.length > 1 && <span className="text-[11px]">(Principal)</span>}
          </p>
        ))}
        <p className="flex min-w-0 items-center gap-1.5">
          {e.login ? <AtSign className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          <span className={cn('min-w-0', e.login && 'break-all')}>{e.login ?? 'Sem acesso à tela do entregador'}</span>
        </p>
        {e.observacoes && <p className="break-words text-[13px]">{e.observacoes}</p>}
      </div>
      {acoes && (
        <div className="flex flex-wrap gap-2">
          {e.contaId && (
            <Button type="button" variant="outline" size="sm" aria-label={`Redefinir senha de ${e.nome}`} onClick={acoes.aoRedefinir}>
              Redefinir senha
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`${e.ativo ? 'Desativar' : 'Reativar'} ${e.nome}`}
            disabled={acoes.ocupado}
            onClick={() => acoes.aoAtivar(!e.ativo)}
          >
            {e.ativo ? 'Desativar' : 'Reativar'}
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * O cadastro dos entregadores: todos os dados de cada um e o acesso à tela do entregador. O cadastro novo é pelo "Novo
 * acesso" da página; aqui ficam a edição, o "Redefinir senha", desativar e reativar. Ninguém é apagado, para os pedidos já
 * atribuídos continuarem com o nome.
 */
export function CadastroDosEntregadores() {
  const pode = usePodeGravar();
  const lista = useEntregadores();
  // `null` = fechado; senão, o entregador em edição (`senha`: aberto pelo "Redefinir senha")
  const [aberto, setAberto] = useState<{ entregador: EntregadorNaTela; senha: boolean } | null>(null);
  const [aDesativar, setADesativar] = useState<EntregadorNaTela | null>(null);
  const salvar = useGravarAcesso('entregadores');
  const ativar = useGravarAcesso('entregadores');
  // os ativos primeiro, em ordem de nome
  const ordenados = [...(lista.data ?? [])].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR'));

  function fechar() {
    salvar.reset(); // a senha digitada não fica guardada
    setAberto(null);
  }
  function mudarAtivo(e: EntregadorNaTela, ativo: boolean) {
    if (ativo) return ativar.mutate(comAtivo(e, true));
    ativar.reset();
    setADesativar(e);
  }
  const acoesDe = (e: EntregadorNaTela): AcoesDoCartao => ({
    ocupado: ativar.isPending,
    aoEditar: () => setAberto({ entregador: e, senha: false }),
    aoRedefinir: () => setAberto({ entregador: e, senha: true }),
    aoAtivar: (ativo) => mudarAtivo(e, ativo),
  });

  return (
    <>
      {ativar.isError && <Alerta className="mb-0">{motivoDaFalha(ativar.error)}</Alerta>}
      {lista.isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      ) : lista.isError && !lista.data ? (
        <Alerta className="mb-0">Não foi possível carregar os entregadores.</Alerta>
      ) : ordenados.length ? (
        <ul aria-label="Lista de entregadores" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ordenados.map((e) => (
            <CartaoDoEntregador key={e.id} e={e} acoes={pode ? acoesDe(e) : undefined} />
          ))}
        </ul>
      ) : (
        <div className={cn(CARTAO, 'grid place-items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground')}>
          <Bike className="h-6 w-6 text-primary" aria-hidden />
          Nenhum entregador cadastrado.
        </div>
      )}

      {aberto && (
        <Janela titulo={aberto.senha ? 'Redefinir senha' : 'Editar entregador'} aoFechar={fechar} classe="max-w-xl">
          <FormularioDoEntregador
            inicial={aberto.entregador}
            focarSenha={aberto.senha}
            salvando={salvar.isPending}
            erro={salvar.isError ? motivoDaFalha(salvar.error) : undefined}
            aoCancelar={fechar}
            aoSalvar={(d) => salvar.mutate(d, { onSuccess: fechar })}
          />
        </Janela>
      )}

      <ConfirmDialog
        open={!!aDesativar}
        onOpenChange={(o) => !o && setADesativar(null)}
        title={`Desativar ${aDesativar?.nome ?? ''}?`}
        description="Ele sai da lista de entregadores e, se tiver acesso, não poderá mais entrar. É possível reativá-lo depois."
        confirmLabel="Desativar"
        destrutiva
        fecharAoConfirmar={false}
        confirmDisabled={ativar.isPending}
        // recusado, a janela fecha e o motivo aparece na página
        onConfirm={() => aDesativar && ativar.mutate(comAtivo(aDesativar, false), { onSettled: () => setADesativar(null) })}
      />
    </>
  );
}
