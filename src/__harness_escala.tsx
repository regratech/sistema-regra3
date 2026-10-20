// Harness temporário: confere o layout da escala e do filtro sem precisar
// entrar logado. Apagado logo depois.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import EscalaDoEvento from '@/components/crm/EscalaDoEvento';
import FiltroDropdown from '@/components/FiltroDropdown';
import type { PessoaEquipe } from '@/lib/crm';
import './index.css';

const p = (id: string, nome: string, sobrenome: string, funcoes: string[], diaria: number | null, ativo = true): PessoaEquipe => ({
  id, nome, sobrenome, funcoes, diaria, ativo, empresa_id: 'emp-1',
  telefone: null, email: null, observacoes: null,
  criado_em: '2026-09-23T12:00:00Z', atualizado_em: '2026-09-23T12:00:00Z',
});

const PESSOAS = [
  p('p1', 'Wesley', 'Amorim', ['Garçom', 'Bartender'], 220),
  p('p2', 'Sandra', 'Vilela', ['Copeiro', 'Apoio'], 180),
  p('p3', 'Cleber', 'Nogueira', ['Bartender'], null),
  p('p4', 'Tatiane', 'Rezende', ['Maître', 'Coordenador'], 320),
  p('p5', 'Neide Aparecida', 'Campos', ['Cozinheiro'], 400),
  p('p6', 'Fábio', 'Drummond', ['Garçom'], 200, false),
];

function App() {
  const [escala, setEscala] = useState<string[]>(['p1', 'p4']);
  const [situacao, setSituacao] = useState<string[]>([]);
  return (
    <div className="min-h-screen bg-background p-8 text-foreground">
      <div className="mx-auto max-w-2xl space-y-8">
        <div>
          <p className="mb-2 text-[13px] font-medium uppercase tracking-wide text-muted-foreground">Equipe deste evento</p>
          <EscalaDoEvento pessoas={PESSOAS} valor={escala} onChange={setEscala} />
          <p className="mt-3 text-[12px] text-muted-foreground">estado: [{escala.join(', ')}]</p>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium uppercase tracking-wide text-muted-foreground">Filtro de situação</p>
          <div className="w-[220px]">
            <FiltroDropdown
              multi
              tudoEhTodos
              opcoes={[{ value: 'ativo', label: 'Ativo' }, { value: 'inativo', label: 'Inativo' }]}
              valores={situacao}
              onChange={setSituacao}
              rotuloTodos="Ativos e inativos"
            />
          </div>
          <p className="mt-3 text-[12px] text-muted-foreground">estado: [{situacao.join(', ')}]</p>
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
