// Controle de edição de UMA coluna personalizada, no tipo que o admin escolheu.
//
// Visual espelhado nos controles nativos das tabelas de ações (inputs
// transparentes que ganham borda no hover), para a coluna nova não parecer um
// enxerto ao lado das originais.
import { Switch } from '@/components/ui/switch';
import type { ColunaPersonalizada } from '@/lib/colunas-store';
import Selecao from '@/components/Selecao';

const estiloInput =
  'w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-foreground transition-colors placeholder:text-muted-foreground/40 hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60';

export default function CampoExtra({
  coluna, valor, disabled, onChange,
}: {
  coluna: ColunaPersonalizada;
  valor: string | number | boolean | null | undefined;
  disabled?: boolean;
  onChange: (valor: string | number | boolean | null) => void;
}) {
  switch (coluna.tipo) {
    case 'sim_nao':
      return (
        <Switch
          checked={valor === true}
          disabled={disabled}
          onCheckedChange={(v) => onChange(v)}
          className="data-[state=checked]:bg-success scale-75"
        />
      );

    case 'dropdown':
      return (
        <Selecao
          value={typeof valor === 'string' ? valor : ''}
          disabled={disabled}
          onChange={(v) => onChange(v || null)}
          vazio="Nenhum"
          className={estiloInput}
          options={coluna.opcoes.map((o) => ({ value: o, label: o }))}
        />
      );

    case 'data':
      return (
        <input
          type="date"
          value={typeof valor === 'string' ? valor : ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value || null)}
          className={estiloInput}
        />
      );

    case 'numero':
      return (
        <input
          type="number"
          value={typeof valor === 'number' ? valor : ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          className={`${estiloInput} text-center`}
        />
      );

    default: // texto
      return (
        <input
          type="text"
          value={typeof valor === 'string' ? valor : ''}
          disabled={disabled}
          maxLength={200}
          onChange={(e) => onChange(e.target.value || null)}
          className={estiloInput}
        />
      );
  }
}
