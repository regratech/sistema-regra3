import { useLocation } from 'react-router-dom';
import { useHeaderActions, useTelaLarga } from '@/contexts/HeaderActionsContext';
import { useNomeDoTitulo } from '@/lib/nome-no-titulo';
import { getPageTitle } from '@/lib/page-title';
import { cn } from '@/lib/utils';
import AtalhoAgenda from './AtalhoAgenda';
import SinoDasEncomendas from './SinoDasEncomendas';

// Header superior (desktop): título da página à esquerda e os botões de ação
// da página à direita (ex.: "Novo evento"). A conta do usuário fica no rodapé
// da barra lateral. No mobile o título fica na barra da marca (Sidebar).
export default function TopBar() {
  const location = useLocation();
  const actions = useHeaderActions();
  const pageTitle = getPageTitle(location.pathname, useNomeDoTitulo());
  const larga = useTelaLarga();

  return (
    <header className="fixed right-0 top-0 z-30 hidden h-11 items-center border-b border-border bg-background/85 backdrop-blur lg:flex lg:left-[48px] print:hidden">
      {/* Mesma largura e alinhamento do conteúdo (ver useSetTelaLarga): o
          título encosta na esquerda e o botão de ação fica na borda direita
          das telas, sem grudar no canto da janela em telas largas. */}
      <div className={cn('flex h-full w-full items-center justify-between gap-3 px-4 md:px-8', !larga && 'max-w-7xl')}>
        <h1 className="truncate text-xl font-bold text-foreground">{pageTitle}</h1>
        {/*
          Os botões de ação vêm prontos de cada tela, no tamanho que usam também
          no celular. Aqui eles são encolhidos num lugar só: com a barra em 44px,
          um botão de 40px enchia a faixa inteira e virava o elemento mais
          pesado do topo — quem manda na hierarquia é o título.
        */}
        <div className="flex items-center gap-2">
          {/* O sino e o atalho da Agenda ficam fora do bloco das ações: aquele
              bloco encolhe os botões de cada tela, e os dois têm tamanho próprio.
              O sino vem antes: quando ele aparece, a Agenda não muda de lugar. */}
          <SinoDasEncomendas
            className="h-8 w-8 text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
          />
          <AtalhoAgenda
            className="h-8 w-8 text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
          />
          <div className="flex items-center gap-2 [&_button]:h-8 [&_button]:px-3 [&_button]:text-[13px] [&_svg]:h-3.5 [&_svg]:w-3.5">
            {actions}
          </div>
        </div>
      </div>
    </header>
  );
}
