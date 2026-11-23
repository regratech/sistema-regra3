// Aviso de que o acesso está para vencer, dentro do sistema.
//
// Aparece nos 7 dias que antecedem o vencimento mais próximo. Prazo vencido =
// sem acesso ao sistema (decisão do dono de 16/09/2026): no instante do
// vencimento a sessão aberta é encerrada e o login passa a dar o recado com a
// data. Este aqui existe justamente para que aquele nunca seja uma surpresa.
//
// Sem nome de grupo, que é um nome interno: o que a pessoa perde é o acesso ao
// sistema, ou parte dele quando outro acesso continua valendo.
//
// Fica no topo do conteúdo (e não flutuando) de propósito: some ao rolar, como
// qualquer outro conteúdo. É um recado para ser lido uma vez por dia, não um
// alarme para ser perseguido pela tela.
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarClock } from 'lucide-react';
import { useAcesso } from '@/hooks/use-acesso';
import { diaDoVencimento } from '@/lib/permissoes';

const DIAS_DE_AVISO = 7;

export default function AvisoDeVencimento() {
  const { expiraEm, diasParaVencer, grupos, isAdmin, loading } = useAcesso();

  if (loading || isAdmin || !expiraEm || diasParaVencer === null) return null;
  if (diasParaVencer > DIAS_DE_AVISO || diasParaVencer < 0) return null;

  // O dia em Brasília, onde o prazo vale até o fim do dia: no fuso do aparelho,
  // 23:59 do último dia podia aparecer como o dia seguinte.
  const quando = format(parseISO(diaDoVencimento(expiraEm)), "dd 'de' MMMM", { locale: ptBR });
  // Quem tem outro acesso que continua perde só uma parte: dizer "seu acesso
  // ao sistema vence" seria mentira para essa pessoa. `grupos` e `expiraEm`
  // vêm de meu_acesso, que desde a migração 20260916121000 só conta grupo que
  // abre alguma tela: um grupo sem tela vigente (o "Nenhum") não segura a
  // sessão no vencimento e por isso não pode virar "o restante".
  const parcial = grupos.some((g) => g.expira_em !== expiraEm);

  const prazo =
    diasParaVencer <= 0 ? 'hoje'
    : diasParaVencer === 1 ? 'amanhã'
    : `em ${diasParaVencer} dias`;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-2 gap-y-1 print:hidden border-b border-amber-300/60 bg-amber-50 px-4 py-2 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <CalendarClock className="h-4 w-4 shrink-0" />
      <span>
        <strong className="font-semibold">
          {parcial ? `Parte do seu acesso vence ${prazo}` : `Seu acesso ao sistema vence ${prazo}`}
        </strong>
        {' '}({quando}).
        {parcial
          ? ' O restante continua valendo.'
          : ' Depois dessa data o sistema fecha, mesmo com a página aberta.'}
        {' '}Para renovar, fale com a Regra 3.
      </span>
    </div>
  );
}
