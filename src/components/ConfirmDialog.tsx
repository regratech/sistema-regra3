import type { ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  onConfirm: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  /**
   * A ação joga trabalho fora (apagar, resetar, excluir).
   *
   * Pinta o botão de vermelho e põe o triângulo no título. Sem isto, a
   * confirmação de apagar um mês inteiro saía com o botão âmbar da marca —
   * o mesmo de "Salvar" —, e o destaque visual recomendava justamente a ação
   * que não tem volta.
   */
  destrutiva?: boolean;
  /**
   * Conteúdo entre o texto e os botões, para a confirmação que precisa mostrar
   * mais que uma frase (a prévia do aviãozinho da lista de clientes: grupos,
   * avisos, carregando). Quem só confirma continua usando `description`.
   */
  children?: ReactNode;
  /**
   * Trava o botão da ação sem fechar a caixa. Serve para a confirmação que
   * ainda está carregando o que a pessoa precisa ler antes de decidir, ou cuja
   * ação está desligada; Cancelar continua sempre ativo.
   */
  confirmDisabled?: boolean;
  /**
   * false: o botão da ação NÃO fecha a caixa; quem chama fecha quando a ação
   * terminar. Para a gravação que demora e precisa mostrar "Salvando…" com a
   * caixa aberta (tabela de ofertas). Padrão: fecha no clique, como sempre.
   */
  fecharAoConfirmar?: boolean;
}

/**
 * Confirmação de ação. Construído sobre o Dialog (e não sobre o AlertDialog do
 * Radix) de propósito: o AlertDialog ignora clique fora por design — desliga os
 * eventos do resto da página — e no sistema todo popup fecha clicando fora.
 * Cancelar é o padrão seguro aqui, então fechar sem confirmar não perde nada.
 */
export default function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  destrutiva = false,
  children,
  confirmDisabled = false,
  fecharAoConfirmar = true,
}: ConfirmDialogProps) {
  /*
    O primeiro parágrafo é a CONSEQUÊNCIA; o resto é a ressalva.

    Vinham os dois com o mesmo peso, separados por uma linha em branco que
    abria um buraco no meio da caixa. Aqui o primeiro fica ao lado do ícone,
    no corpo do texto, e o resto desce miúdo — que é a ordem em que a pessoa
    lê antes de decidir: "o que acontece" e depois "o que NÃO acontece".
  */
  const [principal, ...ressalvas] = (description ?? '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <div className="flex items-start gap-3">
            {/* O ícone num disco claro, e não solto: solto ele competia com o
                título pela primeira leitura; no disco ele vira o selo do tipo
                da caixa, que é o papel dele. */}
            {destrutiva && (
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <AlertTriangle className="h-[18px] w-[18px]" />
              </span>
            )}
            <div className="min-w-0 space-y-1">
              <DialogTitle>{title}</DialogTitle>
              {principal && (
                <DialogDescription className="leading-relaxed [overflow-wrap:anywhere]">{principal}</DialogDescription>
              )}
            </div>
          </div>
        </DialogHeader>

        {ressalvas.length > 0 && (
          <p className="text-[12.5px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
            {ressalvas.join(' ')}
          </p>
        )}
        {children}
        {/* LADO A LADO também no celular (o padrão do rodapé empilha em
            coluna): Cancelar à esquerda, a ação à direita, dividindo a
            largura — dois alvos grandes na mesma linha. */}
        <DialogFooter className="flex-row gap-2">
          {/*
            CANCELAR com borda (e não fantasma) e com o foco ao abrir.

            Fantasma, ele parecia texto ao lado de um botão cheio, e a saída
            segura ficava menos visível que a ação sem volta. O foco inicial
            nele é o que faz Enter e Esc terminarem no mesmo lugar — antes o
            foco caía no "x" do canto, que abria a caixa já com um anel de foco
            no lugar mais estranho da tela.

            `flex-1` no celular: os dois dividem a linha em alvos do mesmo
            tamanho; no desktop voltam à largura natural, alinhados à direita.
          */}
          <Button
            variant="outline"
            autoFocus
            className="flex-1 sm:flex-none"
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={destrutiva ? 'destructive' : 'default'}
            className={cn('flex-1 sm:flex-none', destrutiva && 'gap-1.5')}
            disabled={confirmDisabled}
            onClick={() => { onConfirm(); if (fecharAoConfirmar) onOpenChange(false); }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
