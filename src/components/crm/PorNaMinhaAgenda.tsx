// "Pôr na minha agenda": copia UM compromisso para a agenda da pessoa.
//
// Dois caminhos: o Google Agenda abre a tela de novo evento já preenchida (link
// modelo, em nova aba) e o arquivo .ics serve para a Apple e para o Outlook.
// É cópia, e o "i" diz isso: remarcar no Regra+ não muda o que foi copiado.
// Para acompanhar sozinho existe o link do celular (LigarCelularDialog).
//
// Aberto do cliente de uma coletiva, copia a DEGUSTAÇÃO (um evento com quantos
// clientes, com o UID de cópia dela): quem conduz a coletiva de 03/10 e copia
// de três clientes ganha um evento só, como no celular assinado. Enquanto a
// degustação não chega do banco o botão espera: cair na cópia do cliente seria
// justamente o evento a mais que se quer evitar.
import { CalendarPlus, ChevronDown, Download } from 'lucide-react';
import { toast } from 'sonner';
import InfoDica from '@/components/InfoDica';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useDegustacao } from '@/hooks/use-crm';
import { ehDaColetiva, type Compromisso } from '@/lib/agenda';
import {
  arquivoIcsDaDegustacao, arquivoIcsDeUm, baixarIcs, descricaoDaCopia, descricaoDaCopiaDaDegustacao,
  linkGoogleModelo, nomeDoArquivoIcs, tituloDaCopiaDaDegustacao,
} from '@/lib/agenda-celular';

export default function PorNaMinhaAgenda({ compromisso, titulo }: { compromisso: Compromisso; titulo: string }) {
  const daColetiva = ehDaColetiva(compromisso);
  // Só a coletiva pergunta pela degustação: com id nulo a consulta nem sai.
  const { data, isError } = useDegustacao(daColetiva ? compromisso.degustacao_id : null);
  const degustacao = daColetiva ? data ?? null : null;
  const esperando = daColetiva && !degustacao;

  const abrirGoogle = () => {
    const url = degustacao
      ? linkGoogleModelo(degustacao, tituloDaCopiaDaDegustacao(degustacao), descricaoDaCopiaDaDegustacao(degustacao))
      : linkGoogleModelo(compromisso, titulo, descricaoDaCopia(compromisso));
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const baixar = () => {
    try {
      if (degustacao) {
        baixarIcs(arquivoIcsDaDegustacao(degustacao), nomeDoArquivoIcs(degustacao, 'degustacao-coletiva'));
      } else {
        baixarIcs(arquivoIcsDeUm(compromisso, titulo), nomeDoArquivoIcs(compromisso));
      }
    } catch {
      toast.error('Não foi possível gerar o arquivo. Tente de novo.');
    }
  };

  return (
    <span className="inline-flex items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={esperando}>
          <button
            type="button"
            disabled={esperando}
            aria-busy={esperando && !isError}
            title={esperando ? (isError ? 'Não foi possível ler a degustação' : 'Lendo a degustação') : undefined}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-primary" />
            Pôr na minha agenda
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        {/* pointer-events-auto: dentro de um Dialog o Radix desliga os eventos
            do body, e o menu vai para um portal fora dele. */}
        <DropdownMenuContent align="start" className="pointer-events-auto w-[min(260px,90vw)]">
          <DropdownMenuItem onSelect={abrirGoogle} className="gap-2">
            <CalendarPlus className="h-4 w-4 text-muted-foreground" />
            Google Agenda
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={baixar} className="gap-2">
            <Download className="h-4 w-4 text-muted-foreground" />
            Arquivo para Apple ou Outlook
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <InfoDica compacto rotulo="Sobre: pôr na minha agenda">
        {daColetiva ? (
          <>
            É uma cópia da degustação coletiva inteira, com quantos clientes ela tem agora: um evento só, não
            um por cliente. Se ela for remarcada ou cancelada no Regra+, a cópia não muda. O que vai para a
            agenda do Google, da Apple ou da Microsoft passa a ficar também com essa empresa. Para a agenda do
            celular acompanhar sozinha, use Ligar ao meu celular, no menu da Agenda.
          </>
        ) : (
          <>
            É uma cópia do compromisso como ele está agora: se for remarcado ou cancelado no Regra+, a cópia
            não muda. O que vai para a agenda do Google, da Apple ou da Microsoft passa a ficar também com essa
            empresa. Para a agenda do celular acompanhar sozinha, use Ligar ao meu celular, no menu da Agenda.
          </>
        )}
      </InfoDica>
    </span>
  );
}
