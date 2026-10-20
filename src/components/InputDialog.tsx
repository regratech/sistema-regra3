import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import Selecao from '@/components/Selecao';
import { cn } from '@/lib/utils';

interface InputDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  defaultValue?: string;
  onConfirm: (value: string, descricao?: string) => void;
  placeholder?: string;
  type?: 'input' | 'select';
  options?: string[];
  /**
   * Liga um SEGUNDO campo, livre e multilinha, embaixo do primeiro.
   *
   * Nasceu do "criar categoria": batizar um grupo de custo sem dizer o que
   * entra nele empurra a dúvida para a hora do lançamento ("o contador é
   * terceiro ou administrativo?"), quando quem sabia a resposta já saiu da
   * tela. Perguntar as duas coisas de uma vez custa um campo opcional.
   */
  descricao?: { rotulo: string; placeholder?: string; valor?: string };
  /** Aceita confirmar vazio — é como se APAGA uma descrição já escrita. */
  permitirVazio?: boolean;
}

export default function InputDialog({
  open,
  onOpenChange,
  title,
  defaultValue = '',
  onConfirm,
  placeholder = '',
  type = 'input',
  options = [],
  descricao,
  permitirVazio = false,
}: InputDialogProps) {
  const [value, setValue] = useState(defaultValue);
  const [desc, setDesc] = useState(descricao?.valor ?? '');

  /**
   * Ao ABRIR, o campo passa a valer o `defaultValue`.
   *
   * Sem isto, o valor inicializado na montagem (vazio, porque o diálogo nasce
   * fechado) valia para sempre: "Renomear" e "Duplicar" abriam em branco e
   * obrigavam a redigitar o nome inteiro, mesmo passando `defaultValue`.
   */
  useEffect(() => {
    if (!open) return;
    setValue(defaultValue);
    setDesc(descricao?.valor ?? '');
    // Só na abertura: enquanto está aberto, quem manda no campo é quem digita.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Pedido da dona, 16/10/2026: o campo obrigatório vazio fica com a borda
  // vermelha desde a abertura e o Confirmar só libera preenchido.
  const falta = !permitirVazio && !value.trim();

  const handleConfirm = () => {
    if (!permitirVazio && !value.trim()) return;
    onConfirm(value.trim(), desc.trim());
    onOpenChange(false);
    setValue('');
    setDesc('');
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setValue(''); setDesc(''); } }}>
      <DialogContent className="glass-strong sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {type === 'select' ? (
          <Selecao
            value={value}
            onChange={setValue}
            placeholder="Selecione…"
            className={cn('px-4 py-2.5 text-sm font-medium', falta && '!border-destructive')}
            options={options.map((opt) => ({ value: opt, label: opt }))}
          />
        ) : (
          <input
            type="text"
            value={value}
            onChange={e => setValue(e.target.value)}
            placeholder={placeholder}
            className={cn('glass-input w-full rounded-lg px-4 py-2.5 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30', falta && '!border-destructive')}
            onKeyDown={e => { if (e.key === 'Enter') handleConfirm(); }}
            autoFocus
          />
        )}
        {descricao && (
          <label className="flex flex-col gap-1">
            <span className="text-[12.5px] font-medium text-muted-foreground">{descricao.rotulo}</span>
            <textarea
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder={descricao.placeholder}
              rows={3}
              className="glass-input w-full resize-y rounded-lg px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </label>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            onClick={handleConfirm}
            disabled={falta}
            title={falta ? 'Preencha os campos com borda vermelha' : undefined}
          >
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
