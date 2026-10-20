// Casca do módulo CRM: seletor de buffet (admin), filtros da tela e a sub-tela.
//
// As sub-abas (Funil, Clientes, Fornecedores, Parceiros) saíram daqui e viraram
// submenu na barra lateral: aba dentro da página é navegação escondida — quem
// estava em outro módulo não via que o funil existia.
import { Outlet } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useCrm } from '@/hooks/use-crm-empresa';
import { CrmEscopoProvider, PonteDoEscopo, useEscopo } from '@/contexts/CrmEscopoContext';
import { CrmFiltrosProvider, useCrmFiltros } from '@/contexts/CrmFiltrosContext';
import { useSetHeaderActions, useTelaLarga } from '@/contexts/HeaderActionsContext';
import BuffetPicker from '@/components/crm/BuffetPicker';
import BarraFixa from '@/components/BarraFixa';

export default function CrmLayout() {
  return (
    <CrmEscopoProvider>
      <CrmFiltrosProvider>
        <Conteudo />
      </CrmFiltrosProvider>
    </CrmEscopoProvider>
  );
}

function Conteudo() {
  const { loading, error } = useCrm();
  const escopo = useEscopo();
  const { isAdmin } = escopo;
  const { filtros, busca, acao, compacto, onMembro, membroFiltrado } = useCrmFiltros();
  const seletor = <BuffetPicker compacto onMembro={onMembro} membroFiltrado={membroFiltrado} />;
  const larga = useTelaLarga();

  // O botão principal do CRM sobe para o cabeçalho do app no desktop, como já
  // acontece em Calendário e Operações — mesmo lugar, mesmo tamanho, mesma cor.
  // No celular não há cabeçalho com ações, então ele fica na barra de filtros.
  // O seletor de buffet do admin vai junto, com a foto e o nome do buffet
  // (14/10/2026). O aviso "Editando o CRM de..." saiu: o seletor já diz de
  // quem é o CRM aberto. O cabeçalho fica FORA da casca, então o seletor vai
  // com a ponte do escopo: sem ela, ele não achava o admin e sumia.
  useSetHeaderActions(
    isAdmin || acao
      ? <PonteDoEscopo valor={escopo}>{isAdmin && seletor}{acao}</PonteDoEscopo>
      : null,
    [acao, escopo, onMembro, membroFiltrado],
  );

  return (
    // O quadro do funil vai até a borda da tela; o resto para em `max-w-7xl`.
    <div className={cn('px-4 pb-4 md:px-8 md:pb-6', !larga && 'max-w-7xl')}>
      {/* A mesma faixa fixa das outras telas (Calendário, Operações): assim a
          barra de filtros encosta embaixo do cabeçalho, sem a fresta que
          sobrava quando o CRM tinha o próprio `top-14` no desktop. */}
      <BarraFixa className="mb-4">
        {/* Aviso de leitura, seletor de buffet e os filtros da tela dividem a
            mesma linha no desktop. No celular os filtros caem para a linha
            de baixo (ordem `last`), sem duplicar os campos no DOM. */}
        <div className="flex flex-wrap items-center gap-2">
          {filtros && (
            <div
              className={
                compacto
                  // Cabe ao lado do seletor: uma linha só, inclusive no celular.
                  ? 'min-w-0 flex-1'
                  : 'order-last w-full min-w-0 lg:order-none lg:w-auto lg:flex-1'
              }
            >
              {filtros}
            </div>
          )}

          {/* Nada de `shrink-0` neste grupo: em tela estreita ele precisa poder
              ceder e truncar, senão empurra o seletor para fora e a página
              passa a rolar de lado. */}
          {/* Só no celular: no computador o seletor de buffet e os botões
              estão no cabeçalho do app, como em Calendário e Operações. */}
          <div className="ml-auto flex min-w-0 items-center gap-2 lg:hidden">
            {seletor}
            {acao}
          </div>
        </div>

        {/* A BUSCA em linha própria, colada embaixo: é o campo mais usado da
            tela e o único que precisa de largura de verdade. */}
        {/* Na tela larga a busca não acompanha: um campo de 2.000px não ajuda
            ninguém a digitar. Ela para na largura que teria nas outras telas. */}
        {busca && <div className={cn('pt-2', larga && 'max-w-[76rem]')}>{busca}</div>}
      </BarraFixa>

      {/* A animação fica no conteúdo, nunca no wrapper: `transform` em um
          ancestral quebra o `position: sticky` da faixa acima. */}
      <div className="animate-fade-in">
      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
          Não foi possível abrir o CRM: {(error as Error).message}
        </p>
      ) : loading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <Outlet />
      )}
      </div>
    </div>
  );
}
