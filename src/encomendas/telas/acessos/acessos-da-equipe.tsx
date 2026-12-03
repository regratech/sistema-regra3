import { AtSign, Loader2, Pencil, Phone, Plus, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { useUsuarios } from '@/encomendas/dados/consultas-das-configuracoes';
import { DEPARTAMENTOS, NOME_DO_DEPARTAMENTO, type ContaDaEquipe, type DadosDaConta } from '@/encomendas/dominio/usuarios';
import { cn } from '@/lib/utils';
import { usePodeGravar } from '../configuracoes/secao-regras';
import { CARTAO } from '../pedido/estilos';
import { Voltar } from '../pedido/voltar';
import { Alerta } from '../pedidos/alerta';
import { motivoDaFalha } from '../pedidos/regras';
import { Janela } from '../producao/janela';
import { ANCORA_DOS_ENTREGADORES, contagemDeAcessos } from './acessos-regras';
import { CadastroDosEntregadores } from './cadastro-dos-entregadores';
import { FormularioDaConta } from './formulario-da-conta';
import { JanelaNovoAcesso } from './novo-acesso';
import { useGravarAcesso } from './usar-gravar-acesso';

/** Os dados da conta para salvar de novo, com outro "ativo" (a senha fica como está). */
const comAtivo = (m: ContaDaEquipe, ativo: boolean): DadosDaConta => ({ id: m.id, nome: m.nome, contato: m.contato, login: m.login, perfil: m.perfil, ativo });

/** Uma conta da Cozinha: o nome, o e-mail e o contato. Sem `acoes`, só para ver. */
function CartaoDaConta({ m, acoes }: { m: ContaDaEquipe; acoes?: { ocupado: boolean; aoEditar(): void; aoAtivar(ativo: boolean): void } }) {
  return (
    <li aria-label={m.nome} className={cn(CARTAO, 'grid min-w-0 grid-cols-1 content-start gap-2.5 p-4 text-sm', !m.ativo && 'opacity-75')}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
          <UserRound className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold">{m.nome}</p>
          {!m.ativo && <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">Desativado</span>}
        </div>
        {acoes && (
          <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Editar ${m.nome}`} onClick={acoes.aoEditar}>
            <Pencil aria-hidden />
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-1 text-muted-foreground">
        <p className="flex min-w-0 items-center gap-1.5">
          <AtSign className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-all">{m.login}</span>
        </p>
        <p className="flex items-center gap-1.5 tabular-nums">
          <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{m.contato}</span>
        </p>
      </div>
      {acoes && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" aria-label={`Redefinir senha de ${m.nome}`} onClick={acoes.aoEditar}>
            Redefinir senha
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`${m.ativo ? 'Desativar' : 'Reativar'} ${m.nome}`}
            disabled={acoes.ocupado}
            onClick={() => acoes.aoAtivar(!m.ativo)}
          >
            {m.ativo ? 'Desativar' : 'Reativar'}
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * Configurações da loja › Acessos da equipe: as contas de quem trabalha na loja, separadas por departamento (Cozinha e
 * Entrega). Na Cozinha, o administrador cadastra (sempre com o e-mail e a senha que ele mesmo cria), edita, redefine a
 * senha e desativa; conta desativada não entra mais. Na Entrega fica o cadastro dos entregadores (os dados e o acesso de
 * cada um): uma conta só por pessoa. As contas não são apagadas, para os pedidos já atribuídos continuarem mostrando o nome
 * de quem levou. O papel de leitura vê tudo, sem os botões que gravam.
 */
export function AcessosDaEquipe() {
  const pode = usePodeGravar();
  const lista = useUsuarios();
  // `null` = fechado; senão, a conta da Cozinha em edição. O cadastro novo é pelo "Novo acesso".
  const [aberto, setAberto] = useState<ContaDaEquipe | null>(null);
  const [novo, setNovo] = useState(false);
  const [aDesativar, setADesativar] = useState<ContaDaEquipe | null>(null);
  const salvar = useGravarAcesso('usuarios');
  const ativar = useGravarAcesso('usuarios');
  const membros = lista.data ?? [];

  function fechar() {
    salvar.reset(); // a senha digitada não fica guardada
    setAberto(null);
  }
  function mudarAtivo(m: ContaDaEquipe, ativo: boolean) {
    if (ativo) return ativar.mutate(comAtivo(m, true));
    ativar.reset();
    setADesativar(m);
  }

  // `#entregadores` no endereço: a Entrega só existe depois que a lista chega, e o navegador já desistiu de procurar
  const { hash } = useLocation();
  const entrega = useRef<HTMLElement>(null);
  const chegou = !!lista.data;
  useEffect(() => {
    if (chegou && hash === `#${ANCORA_DOS_ENTREGADORES}`) entrega.current?.scrollIntoView({ block: 'start' });
  }, [chegou, hash]);

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Voltar destino="/encomendas/configuracoes" />
        {pode && (
          <Button type="button" onClick={() => setNovo(true)}>
            <Plus aria-hidden />
            Novo acesso
          </Button>
        )}
      </div>
      {ativar.isError && <Alerta className="mb-0">{motivoDaFalha(ativar.error)}</Alerta>}
      {lista.isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      ) : lista.isError && !lista.data ? (
        <Alerta className="mb-0">Não foi possível carregar os acessos.</Alerta>
      ) : (
        DEPARTAMENTOS.map((d) => {
          const doDepartamento = membros.filter((m) => m.perfil === d);
          const nome = NOME_DO_DEPARTAMENTO[d];
          const daEntrega = d === 'entregador';
          return (
            <section
              key={d}
              ref={daEntrega ? entrega : undefined}
              id={daEntrega ? ANCORA_DOS_ENTREGADORES : undefined}
              aria-label={nome}
              className="grid min-w-0 scroll-mt-20 grid-cols-1 gap-3"
            >
              <div className="flex flex-wrap items-center gap-2 border-b border-border/80 pb-2">
                <h2 className="text-lg font-semibold">{nome}</h2>
                {daEntrega && (
                  <InfoDica rotulo={`Sobre: ${nome}`}>Quem leva as entregas, da loja ou particular, com os contatos e o acesso à tela do entregador.</InfoDica>
                )}
                <span className="text-[13px] tabular-nums text-muted-foreground">{contagemDeAcessos(doDepartamento.length)}</span>
              </div>
              {daEntrega ? (
                <CadastroDosEntregadores />
              ) : doDepartamento.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum acesso cadastrado neste departamento.</p>
              ) : (
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {doDepartamento.map((m) => (
                    <CartaoDaConta
                      key={m.id}
                      m={m}
                      acoes={pode ? { ocupado: ativar.isPending, aoEditar: () => setAberto(m), aoAtivar: (ativo) => mudarAtivo(m, ativo) } : undefined}
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}

      {aberto && (
        <Janela titulo="Editar acesso" aoFechar={fechar}>
          <FormularioDaConta
            inicial={aberto}
            outros={membros}
            salvando={salvar.isPending}
            erro={salvar.isError ? motivoDaFalha(salvar.error) : undefined}
            aoCancelar={fechar}
            aoSalvar={(d) => salvar.mutate(d, { onSuccess: fechar })}
          />
        </Janela>
      )}

      {novo && <JanelaNovoAcesso aoFechar={() => setNovo(false)} membros={membros} />}

      <ConfirmDialog
        open={!!aDesativar}
        onOpenChange={(o) => !o && setADesativar(null)}
        title={`Desativar ${aDesativar?.nome ?? ''}?`}
        description="A pessoa perde o acesso ao sistema. É possível reativá-la depois."
        confirmLabel="Desativar"
        destrutiva
        fecharAoConfirmar={false}
        confirmDisabled={ativar.isPending}
        // recusado, a janela fecha e o motivo aparece na página
        onConfirm={() => aDesativar && ativar.mutate(comAtivo(aDesativar, false), { onSettled: () => setADesativar(null) })}
      />
    </div>
  );
}
