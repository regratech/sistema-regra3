// Valor PADRÃO de uma coluna personalizada, editado no pacote (aba Ações
// padrão de Editar ações de vendas). É o valor com que a ação já nasce no
// evento; o buffet troca lá dentro se quiser.
//
// Mesmo controle do evento (CampoExtra), com uma diferença: o que é DIGITADO
// (texto, número, data) só grava ao sair do campo. No evento a folga é um
// temporizador; aqui cada gravação recarrega o pacote, e esperar o foco sair é
// o que evita uma ida ao banco por tecla. A data entra no grupo porque o
// campo de data também se digita, e cada dígito do ano dispara uma troca
// (0002, 0020, 0202, 2026). Lista e sim/não são um clique só e gravam na hora.
import { useEffect, useState } from 'react';
import CampoExtra from '@/components/CampoExtra';
import type { ColunaPersonalizada } from '@/lib/colunas-store';

type Valor = string | number | boolean | null;

export default function CampoPadrao({
  coluna, valor, onSalvar,
}: {
  coluna: ColunaPersonalizada;
  valor: Valor | undefined;
  onSalvar: (valor: Valor) => void;
}) {
  const [local, setLocal] = useState<Valor>(valor ?? null);
  // O pacote recarregado (ou a troca de subcategoria) traz o valor do banco.
  useEffect(() => { setLocal(valor ?? null); }, [valor]);

  const digitado = coluna.tipo === 'texto' || coluna.tipo === 'numero' || coluna.tipo === 'data';

  return (
    <div onBlur={digitado ? () => { if (local !== (valor ?? null)) onSalvar(local); } : undefined}>
      <CampoExtra
        coluna={coluna}
        valor={local}
        onChange={(v) => {
          setLocal(v);
          if (!digitado) onSalvar(v);
        }}
      />
    </div>
  );
}
