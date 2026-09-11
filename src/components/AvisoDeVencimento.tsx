// Aviso de que o acesso está para vencer, dentro do sistema.
//
// Aparece nos 7 dias que antecedem o vencimento mais próximo. Depois que vence,
// a pessoa não entra mais — o recado passa a ser dado na tela de login, com a
// data. Este aqui existe justamente para que aquele nunca seja uma surpresa.
//
// Fica no topo do conteúdo (e não flutuando) de propósito: some ao rolar, como
// qualquer outro conteúdo. É um recado para ser lido uma vez por dia, não um
// alarme para ser perseguido pela tela.
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarClock } from 'lucide-react';
import { useAcesso } from '@/hooks/use-acesso';

const DIAS_DE_AVISO = 7;

export default function AvisoDeVencimento() {
  const { expiraEm, diasParaVencer, grupos, isAdmin, loading } = useAcesso();

  if (loading || isAdmin || !expiraEm || diasParaVencer === null) return null;
  if (diasParaVencer > DIAS_DE_AVISO || diasParaVencer < 0) return null;

  const quando = format(parseISO(expiraEm), "dd 'de' MMMM", { locale: ptBR });
  // Quem tem mais de um grupo perde só o que vence — dizer "seu acesso vence"
  // seria mentira para quem continua com os outros.
  const oQueVence = grupos.filter((g) => g.expira_em === expiraEm);
  const nomes = oQueVence.map((g) => g.nome).join(', ');
  const parcial = grupos.length > oQueVence.length;

  const prazo =
    diasParaVencer <= 0 ? 'hoje'
    : diasParaVencer === 1 ? 'amanhã'
    : `em ${diasParaVencer} dias`;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-amber-300/60 bg-amber-50 px-4 py-2 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <CalendarClock className="h-4 w-4 shrink-0" />
      <span>
        <strong className="font-semibold">
          {nomes ? `Seu acesso a ${nomes} vence ${prazo}` : `Seu acesso vence ${prazo}`}
        </strong>
        {' '}({quando}).
        {parcial
          ? ' Os outros produtos que você tem continuam valendo.'
          : ' Depois dessa data você não conseguirá entrar no sistema.'}
        {' '}Para renovar, fale com a Regra 3.
      </span>
    </div>
  );
}
