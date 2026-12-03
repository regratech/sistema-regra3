// A moldura de todas as telas dos Cardápios (parte 2, Task 3): monta UM ServidorDosCardapios (`ligarServidor` é global),
// o tema (`.tema-cardapios`, mais `body.em-cardapios` para os diálogos e popovers que o Radix desenha fora dela), as
// abas, o seletor de buffet do admin no cabeçalho do app e a tela da rota. Quem só pode ver recebe um aviso no lugar das telas.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { cn } from '@/lib/utils';
import { Alerta } from '@/cardapios/componentes/pagina';
import { AcoesDaMoldura } from '@/cardapios/componentes/acoes-da-moldura';
import { useCardapiosEscopo } from '@/cardapios/dados/escopo-dos-cardapios';
import { ServidorDosCardapios } from '@/cardapios/dados/servidor-do-escopo';
import { caminhos } from './caminhos';

// TEXTO NOVO
const AVISO_SO_LEITURA = 'Seu acesso a Cardápios é só para ver. Peça a quem administra o buffet para liberar a edição.';

export default function LayoutDosCardapios() {
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const aqui = useRef(pathname);
  useEffect(() => {
    aqui.current = pathname;
  }, [pathname]);

  // O tema também vale para os diálogos e popovers, que saem de dentro da moldura (ver tema-cardapios.css).
  useEffect(() => {
    document.body.classList.add('em-cardapios');
    return () => document.body.classList.remove('em-cardapios');
  }, []);

  // O admin trocou de buffet no seletor: o cardápio aberto era do outro buffet, então a troca leva para a lista (MUDANÇA NO
  // REGRA+). As abas do banco e do buffet ficam onde estão. Com um cardápio novo aberto, o seletor já perguntou antes de
  // trocar (`pedirParaSair`, em escopo-dos-cardapios.tsx; parte 3, Task 4): chegar aqui é ter respondido "Sair mesmo assim".
  const aoTrocarDeDono = useCallback(() => {
    const p = aqui.current;
    if (p !== caminhos.inicio && p !== caminhos.bancoDeItens && p !== caminhos.meuBuffet) navegar(caminhos.inicio, { replace: true });
  }, [navegar]);

  return (
    <div className="tema-cardapios">
      <ServidorDosCardapios aoTrocarDeDono={aoTrocarDeDono}>
        <Moldura />
      </ServidorDosCardapios>
    </div>
  );
}

const ABAS = [
  { nome: 'Meus cardápios', caminho: caminhos.inicio },
  { nome: 'Banco de itens', caminho: caminhos.bancoDeItens },
  { nome: 'Meu buffet', caminho: caminhos.meuBuffet },
] as const;

/** A aba que a rota aberta pertence: um cardápio (/cardapios/:id) e as propostas contam como "Meus cardápios". */
function abaDoCaminho(pathname: string): string {
  if (pathname.startsWith(caminhos.bancoDeItens)) return caminhos.bancoDeItens;
  if (pathname.startsWith(caminhos.meuBuffet)) return caminhos.meuBuffet;
  return caminhos.inicio;
}

function Moldura() {
  const { podeEditar, seletor, seletorNoCelular } = useCardapiosEscopo();
  const { pathname } = useLocation();
  const [acaoDaTela, setAcaoDaTela] = useState<ReactNode>(null);

  // O cabeçalho do app tem um lugar só para as ações: o seletor do admin e a ação da tela dividem o lugar (ver
  // acoes-da-moldura.tsx).
  const noCabecalho = useMemo(
    () => (seletor || acaoDaTela ? <>{seletor}{acaoDaTela}</> : null),
    [seletor, acaoDaTela],
  );
  useSetHeaderActions(noCabecalho, [noCabecalho]);

  // A faixa do celular mostra o nome do buffet no seletor (no cabeçalho do app ele já aparece)
  const naFaixa = useMemo(
    () => (seletorNoCelular || acaoDaTela ? <>{seletorNoCelular}{acaoDaTela}</> : null),
    [seletorNoCelular, acaoDaTela],
  );

  if (!podeEditar) {
    return (
      <div className="max-w-7xl px-4 pt-6 md:px-8">
        <Alerta tipo="info">{AVISO_SO_LEITURA}</Alerta>
      </div>
    );
  }

  const ativa = abaDoCaminho(pathname);
  return (
    <div className="max-w-7xl px-4 pb-8 md:px-8">
      <nav aria-label="Cardápios" className="mb-4 flex gap-1 border-b border-border">
        {ABAS.map((aba) => (
          <Link
            key={aba.caminho}
            to={aba.caminho}
            aria-current={ativa === aba.caminho ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
              ativa === aba.caminho ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {aba.nome}
          </Link>
        ))}
      </nav>
      {/* MUDANÇA NO REGRA+: o cabeçalho do app (TopBar) só existe de 1024 px para cima (`hidden lg:flex`); abaixo disso as
          ações (seletor do admin, InfoDica e botões da tela) moram nesta faixa. As duas cópias montam juntas (como EventosPage):
          as ações são botões soltos, sem id, ref nem diálogo dentro; os diálogos ficam nas telas. Limite: um popover (o do seletor, o da InfoDica) deixado aberto enquanto a janela cruza 1024 px perde o ponto de apoio até ser fechado. */}
      {naFaixa && (
        <div data-testid="acoes-no-celular" className="mb-4 flex min-w-0 flex-wrap items-center gap-2 lg:hidden [&>*]:max-w-full">
          {naFaixa}
        </div>
      )}
      <AcoesDaMoldura.Provider value={setAcaoDaTela}>
        <Outlet />
      </AcoesDaMoldura.Provider>
    </div>
  );
}
