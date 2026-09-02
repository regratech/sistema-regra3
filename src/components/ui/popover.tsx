import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";

import { cn } from "@/lib/utils";
import { useAlturaTeclado } from "@/hooks/use-altura-teclado";

const Popover = PopoverPrimitive.Root;

const PopoverTrigger = PopoverPrimitive.Trigger;

// Âncora: posiciona o popover por um elemento que NÃO é o gatilho — usado
// quando quem abre a lista é o foco/digitação num campo, e não um clique.
const PopoverAnchor = PopoverPrimitive.Anchor;

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = "center", sideOffset = 4, onWheel, style, ...props }, ref) => {
  // O teclado do celular vira área proibida: com ele aberto, o Radix vira a
  // lista para cima do campo em vez de colocá-la atrás do teclado.
  const teclado = useAlturaTeclado();
  // useMemo obrigatório: o Radix usa este objeto como dependência de efeito.
  // Passando um literal novo a cada render, ele recalcula a posição, isso
  // dispara outro render, e o componente entra em laço ("Maximum update depth").
  const margens = React.useMemo(
    () => ({ top: 8, right: 8, left: 8, bottom: 8 + teclado }),
    [teclado],
  );
  return (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={margens}
      // --r3-espaco-menu: quanto sobra de tela para a LISTA, já descontando a
      // caixa de busca. O Radix recalcula `available-height` a cada resize —
      // inclusive quando o teclado do celular abre —, então a lista encolhe em
      // vez de continuar do tamanho de antes e vazar para fora da tela.
      style={{
        ["--r3-espaco-menu" as string]:
          "calc(var(--radix-popover-content-available-height, 100vh) - 4rem)",
        ...style,
      }}
      // Roda do mouse dentro do popover: quando ele abre de dentro de um Dialog,
      // o trava-rolagem do diálogo (react-remove-scroll) escuta 'wheel' no
      // document e dá preventDefault em tudo que acontece fora dele — e este
      // conteúdo vive num portal, fora. Barrar o evento aqui faz o navegador
      // rolar a lista normalmente; a rolagem em cadeia (página atrás) não muda,
      // porque ela não depende da propagação do evento.
      onWheel={(e) => {
        onWheel?.(e);
        e.stopPropagation();
      }}
      className={cn(
        "superficie-menu z-50 w-72 rounded-lg p-4 text-popover-foreground outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1",
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
  );
});
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export { Popover, PopoverTrigger, PopoverAnchor, PopoverContent };
