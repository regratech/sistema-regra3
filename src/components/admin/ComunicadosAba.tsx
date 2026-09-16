// Configurações, E-mails, Comunicados: tudo do envio de e-mail para um grupo de
// acesso que não mora na lista de usuários do grupo.
//
// DECISÃO DO DONO (15/09/2026): o envio para um grupo escolhe entre mensagens
// prontas, sai aos poucos por uma fila dentro do limite do Resend grátis e, até o
// dono testar e aprovar, só chega aos e-mails de teste. Esta subaba junta as três
// peças, cada uma num cartão:
//   1) a trava do envio em massa, a cota e a lista de teste (EnvioEmMassaTrava);
//   2) os comunicados, as mensagens prontas (ComunicadosLista);
//   3) os envios criados e o andamento de cada um (EnvioEmMassaLotes).
// Criar um envio continua na lista de usuários do grupo (EnviarParaGrupoDialog):
// é olhando quem está no grupo que nasce a decisão de mandar.
import EnvioEmMassaTrava from '@/components/admin/EnvioEmMassaTrava';
import ComunicadosLista from '@/components/admin/ComunicadosLista';
import EnvioEmMassaLotes from '@/components/admin/EnvioEmMassaLotes';

export default function ComunicadosAba() {
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
      <EnvioEmMassaTrava />
      <ComunicadosLista />
      <EnvioEmMassaLotes />
    </div>
  );
}
