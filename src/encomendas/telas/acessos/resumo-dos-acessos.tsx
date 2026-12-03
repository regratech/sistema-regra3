import { Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useUsuarios } from '@/encomendas/dados/consultas-das-configuracoes';
import { DEPARTAMENTOS, NOME_DO_DEPARTAMENTO } from '@/encomendas/dominio/usuarios';
import { cn } from '@/lib/utils';
import { CorpoDaSecao, SecaoDeConfiguracao } from '../configuracoes/secao';
import { LINK, SOBRETITULO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { CAMINHO_DOS_ACESSOS, contagemDeAcessos } from './acessos-regras';

/**
 * Configurações da loja › Acessos da equipe: o resumo por departamento (Cozinha e Entrega) e o caminho para a página onde
 * o administrador cria o e-mail e a senha de cada responsável. Não grava nada: `livre`.
 */
export function SecaoAcessosDaEquipe() {
  const lista = useUsuarios();
  const ativos = (lista.data ?? []).filter((m) => m.ativo);
  return (
    <SecaoDeConfiguracao titulo="Acessos da equipe" icone={Users} livre>
      {() => (
        <CorpoDaSecao>
          {lista.isError && !lista.data ? (
            <Alerta className="mb-0">Não foi possível carregar os acessos.</Alerta>
          ) : (
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {DEPARTAMENTOS.map((d) => (
                <div key={d} className="min-w-0 rounded-md border border-border/80 px-3 py-2">
                  <dt className={SOBRETITULO}>{NOME_DO_DEPARTAMENTO[d]}</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums">{lista.isLoading ? '…' : contagemDeAcessos(ativos.filter((m) => m.perfil === d).length)}</dd>
                </div>
              ))}
            </dl>
          )}
          <Link to={CAMINHO_DOS_ACESSOS} className={cn(LINK, 'w-fit text-sm focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
            Gerenciar acessos
          </Link>
        </CorpoDaSecao>
      )}
    </SecaoDeConfiguracao>
  );
}
