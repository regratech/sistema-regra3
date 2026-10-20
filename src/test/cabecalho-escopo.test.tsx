// O seletor de buffet no cabeçalho do app (14/10/2026). O cabeçalho (TopBar)
// fica fora da casca do CRM: sem a ponte do escopo, o seletor que a casca manda
// para lá não achava o admin e sumia da tela inteira.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HeaderActionsProvider, useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { PonteDoEscopo, useEscopo } from '@/contexts/CrmEscopoContext';
import TopBar from '@/components/TopBar';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: () => false }) }));

type Escopo = ReturnType<typeof useEscopo>;
const ESCOPO_DO_ADMIN = { isAdmin: true, nomeEscopo: 'Casa de Arte' } as Escopo;

/** O que o seletor de buffet faz: só aparece para quem o escopo diz que é admin. */
function QuemSouEu() {
  const { isAdmin, nomeEscopo } = useEscopo();
  return isAdmin ? <span>Buffet: {nomeEscopo}</span> : null;
}

function Casca({ comPonte }: { comPonte: boolean }) {
  useSetHeaderActions(
    comPonte ? <PonteDoEscopo valor={ESCOPO_DO_ADMIN}><QuemSouEu /></PonteDoEscopo> : <QuemSouEu />,
    [comPonte],
  );
  return null;
}

const montar = (comPonte: boolean) => render(
  <MemoryRouter initialEntries={['/comercial/agenda']}>
    <HeaderActionsProvider>
      <TopBar />
      <Casca comPonte={comPonte} />
    </HeaderActionsProvider>
  </MemoryRouter>,
);

describe('o seletor de buffet no cabeçalho', () => {
  it('com a ponte do escopo, aparece no cabeçalho com o nome do buffet', () => {
    montar(true);
    expect(screen.getByText('Buffet: Casa de Arte')).toBeInTheDocument();
  });

  it('sem a ponte, o cabeçalho não enxerga o escopo (o defeito de antes)', () => {
    montar(false);
    expect(screen.queryByText(/Buffet:/)).not.toBeInTheDocument();
  });
});
