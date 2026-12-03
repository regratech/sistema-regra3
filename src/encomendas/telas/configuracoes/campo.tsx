import { useId, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Rótulo, campo e a mensagem de erro logo abaixo (o `Campo` da origem, sobre o `Input` do Regra+). `className` é do campo. */
export function Campo({ rotulo, erro, id, ...props }: { rotulo: string; erro?: string } & ComponentProps<typeof Input>) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={idCampo}>{rotulo}</Label>
      <Input id={idCampo} aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${idCampo}-erro` : undefined} {...props} />
      {erro && (
        <p id={`${idCampo}-erro`} className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
