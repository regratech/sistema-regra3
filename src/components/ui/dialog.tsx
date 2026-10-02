import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        // grid-cols-[minmax(0,1fr)]: sem isto a coluna do grid cresce até o
        // max-content do filho mais largo (uma faixa de abas, por exemplo) e
        // estoura a caixa do diálogo em tela estreita.
        //
        // max-h em dvh: no celular a barra do navegador entra e sai, e `vh`
        // conta a tela inteira — um popup de 90vh ficava com o rodapé embaixo
        // da barra. `dvh` é a altura que existe de verdade agora.
        // w-[calc(100vw-1.5rem)]: no celular o popup era exatamente da largura
        // da tela — encostava nas duas bordas e o conteúdo parecia cortado.
        // Agora sobram 12px de cada lado. No desktop volta a ser `w-full`
        // limitado pelo `max-w` de quem chama.
        // overflow-hidden: o cabeçalho e o rodapé pintam até a borda (margem
        // negativa) e o canto deles não fica exatamente sobre a curva do
        // diálogo — sobrava uma lasca clara para fora do arredondamento. Aqui
        // tudo é recortado pela própria curva da caixa. Quem precisa rolar no
        // DialogContent passa `overflow-y-auto`, que continua valendo (o
        // recorte fica só no eixo X).
        "fixed left-[50%] top-[50%] z-50 grid max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-lg grid-cols-[minmax(0,1fr)] translate-x-[-50%] translate-y-[-50%] gap-3 overflow-hidden rounded-lg border bg-background p-4 shadow-lg duration-200 sm:w-full sm:p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] sm:rounded-lg",
        className,
      )}
      {...props}
    >
      {/*
        O "X" mora dentro do DialogHeader (que é sticky), e não aqui.
        Aqui ele seria um FILHO A MAIS do grid: os diálogos que declaram as
        próprias faixas (`grid-rows-[...]`) teriam tudo deslocado uma linha —
        foi o que fez as abas caírem por cima do primeiro campo.
      */}
      {children}
    </DialogPrimitive.Content>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

/*
  Título e botões ficam PARADOS quando o conteúdo rola.
  As margens negativas (`-mx-4 -mt-4`) cancelam o padding do diálogo para o
  fundo pintar de borda a borda; o padding de volta (`px-4 pt-4`) mantém o
  texto exatamente onde estava. Sem o fundo opaco, o conteúdo passaria por
  baixo e ficaria legível através do título.
  Em diálogo que não rola, `sticky` não faz nada — nada muda de lugar.
*/
const DialogHeader = ({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      // Compacto: `pt-3 pb-2` no celular. O cabeçalho antigo gastava quase
      // 70px de altura só para dizer "Novo parceiro" — numa tela de 6" isso
      // é um campo e meio de formulário.
      // rounded-t-lg: as margens negativas levam este fundo até a borda do
      // diálogo, e sem o mesmo arredondamento ele pintava um retângulo branco
      // por cima dos cantos redondos do topo — era a "linha branca" fora da
      // margem. O fundo agora acompanha a forma da caixa.
      // `-top-4` (e não `top-0`): `sticky` mede a partir da borda do PADDING do
      // diálogo, então com `top-0` o cabeçalho era empurrado 16px para baixo e
      // sobrava uma faixa por onde o conteúdo passava rolando por cima. O
      // deslocamento tem que ser igual ao `-mt`, para o ponto onde ele gruda
      // coincidir com onde ele já estava parado.
      "sticky -top-4 z-20 -mx-4 -mt-4 flex flex-col space-y-1 rounded-t-lg bg-background px-4 pb-2 pr-12 pt-3 text-left sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pr-12 sm:pt-3",
      className,
    )}
    {...props}
  >
    {children}
    {/* O "X" vive aqui dentro: como o cabeçalho é sticky, ele fica à vista
        durante toda a rolagem — e não vira uma linha extra no grid. */}
    {/* Centralizado na LINHA DO TÍTULO, não no alto da caixa: `top-3` é o
        mesmo `pt-3` do cabeçalho, e o `p-1.5` cresce o alvo de toque para
        ~28px sem tirar o ícone do lugar. */}
    {/* focus-visible, e não focus: ao abrir, o Radix põe o foco no primeiro
        botão, que é este. Com `focus:` o anel dourado acendia no X a cada
        diálogo aberto com o mouse; agora só aparece para quem usa o teclado. */}
    <DialogPrimitive.Close className="absolute right-3 top-1 rounded-md p-1.5 text-muted-foreground opacity-80 transition-colors hover:bg-muted hover:text-foreground hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none sm:right-4 sm:top-2">
      <X className="h-4 w-4" />
      <span className="sr-only">Fechar</span>
    </DialogPrimitive.Close>
  </div>
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      // rounded-b-lg pelo mesmo motivo do cabeçalho: este fundo vai até a
      // borda do diálogo e pintaria por cima dos cantos redondos de baixo.
      /*
        O rodapé NÃO é sticky, ao contrário do cabeçalho.
        `sticky` se ancora no elemento que rola, e nos diálogos deste app quem
        rola nem sempre é o DialogContent — em vários (operação, cliente,
        fornecedor) quem rola é um miolo interno, e o rodapé é irmão dele. Com
        `sticky` ele se ancorava na janela e ia parar no MEIO do popup, por
        cima dos campos. Esses diálogos já mantêm o rodapé sempre visível pela
        própria estrutura (a faixa dele é fixa no grid/flex); nos outros ele
        rola junto com o conteúdo, que é o comportamento esperado.
      */
      "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-lg border-t border-border/60 bg-background px-4 py-3 sm:-mx-6 sm:-mb-6 sm:flex-row sm:justify-end sm:px-6",
      className,
    )}
    {...props}
  />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    // Menor no celular: título de popup não precisa competir com o título da
    // página, e cada pixel aqui é altura tirada do formulário.
    className={cn("truncate text-[15px] font-semibold leading-tight tracking-tight sm:text-lg", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
