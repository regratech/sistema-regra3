import { useLocation } from 'react-router-dom';
import { useHeaderActions } from '@/contexts/HeaderActionsContext';
import { getPageTitle } from '@/lib/page-title';

// Header superior (desktop): título da página à esquerda e os botões de ação
// da página à direita (ex.: "Novo evento"). A conta do usuário fica no rodapé
// da barra lateral. No mobile o título fica na barra da marca (Sidebar).
export default function TopBar() {
  const location = useLocation();
  const actions = useHeaderActions();
  const pageTitle = getPageTitle(location.pathname);

  return (
    <header className="fixed right-0 top-0 z-30 hidden h-11 items-center border-b border-border bg-background/85 backdrop-blur lg:flex lg:left-[48px]">
      {/* Conteúdo limitado à mesma largura/alinhamento dos cards (mx-auto max-w-7xl à
          esquerda), para o botão de ação não grudar no canto em telas largas. */}
      <div className="flex h-full w-full mx-auto max-w-7xl items-center justify-between gap-3 px-4 md:px-8">
        <h1 className="truncate text-xl font-bold text-foreground">{pageTitle}</h1>
        {/*
          Os botões de ação vêm prontos de cada tela, no tamanho que usam também
          no celular. Aqui eles são encolhidos num lugar só: com a barra em 44px,
          um botão de 40px enchia a faixa inteira e virava o elemento mais
          pesado do topo — quem manda na hierarquia é o título.
        */}
        <div className="flex items-center gap-2 [&_button]:h-8 [&_button]:px-3 [&_button]:text-[13px] [&_svg]:h-3.5 [&_svg]:w-3.5">
          {actions}
        </div>
      </div>
    </header>
  );
}
