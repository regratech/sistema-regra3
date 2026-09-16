// Configurações, E-mails: três subabas, Modelos (o que sai), Comunicados (as
// mensagens para um grupo e a fila delas) e Enviados (o que saiu).
//
// Aqui a faixa de abas existe dentro da página, ao contrário das outras telas
// de Configurações, que viraram itens do menu lateral: o rail não comporta um
// terceiro nível, e as subabas são lados da MESMA coisa. É o mesmo componente
// de abas da ficha do cliente no CRM (`Abas`).
//
// A subaba aberta vem da ROTA (/admin/emails, /admin/emails/comunicados e
// /admin/emails/enviados), como as telas das plataformas: dá para recarregar,
// voltar pelo navegador e mandar o link da auditoria para alguém. Comunicados
// fica no meio (15/09/2026) porque é o passo entre escrever e conferir o que
// saiu.
import { useNavigate, useParams } from 'react-router-dom';
import { Abas } from '@/components/crm/Campos';
import ModelosDeEmail from '@/components/admin/ModelosDeEmail';
import ComunicadosAba from '@/components/admin/ComunicadosAba';
import EmailsEnviados from '@/components/admin/EmailsEnviados';

type Sub = 'modelos' | 'comunicados' | 'enviados';

const ABAS: { value: Sub; label: string }[] = [
  { value: 'modelos', label: 'Modelos' },
  { value: 'comunicados', label: 'Comunicados' },
  { value: 'enviados', label: 'Enviados' },
];

/** O endereço de cada subaba. Modelos é a raiz, para o link antigo continuar abrindo nela. */
const ROTA: Record<Sub, string> = {
  modelos: '/admin/emails',
  comunicados: '/admin/emails/comunicados',
  enviados: '/admin/emails/enviados',
};

export default function EmailsAba() {
  const { secao } = useParams();
  const navigate = useNavigate();
  const sub: Sub = secao === 'enviados' || secao === 'comunicados' ? secao : 'modelos';

  return (
    <div className="flex flex-col gap-4">
      <Abas abas={ABAS} ativa={sub} onChange={(v) => navigate(ROTA[v])} />

      {/* Modelos fica MONTADO, só escondido, quando se passa para outra subaba:
          o rascunho de cada modelo mora no estado do componente, e desmontar
          jogaria fora o HTML digitado e não salvo só por ter ido olhar a
          auditoria. As outras duas só montam enquanto estão abertas, para não
          consultar o banco à toa de quem só veio editar um modelo. */}
      <div hidden={sub !== 'modelos'}>
        <ModelosDeEmail />
      </div>
      {sub === 'comunicados' && <ComunicadosAba />}
      {sub === 'enviados' && <EmailsEnviados />}
    </div>
  );
}
