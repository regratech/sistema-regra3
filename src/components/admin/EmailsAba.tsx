// Configurações, E-mails: duas subabas, Modelos (o que sai) e Enviados (o que
// saiu).
//
// Aqui a faixa de abas existe dentro da página, ao contrário das outras telas
// de Configurações, que viraram itens do menu lateral: o rail não comporta um
// terceiro nível, e Modelos e Enviados são dois lados da MESMA coisa. É o mesmo
// componente de abas da ficha do cliente no CRM (`Abas`).
//
// A subaba aberta vem da ROTA (/admin/emails e /admin/emails/enviados), como as
// telas das plataformas: dá para recarregar, voltar pelo navegador e mandar o
// link da auditoria para alguém.
import { useNavigate, useParams } from 'react-router-dom';
import { Abas } from '@/components/crm/Campos';
import ModelosDeEmail from '@/components/admin/ModelosDeEmail';
import EmailsEnviados from '@/components/admin/EmailsEnviados';

type Sub = 'modelos' | 'enviados';

const ABAS: { value: Sub; label: string }[] = [
  { value: 'modelos', label: 'Modelos' },
  { value: 'enviados', label: 'Enviados' },
];

export default function EmailsAba() {
  const { secao } = useParams();
  const navigate = useNavigate();
  const sub: Sub = secao === 'enviados' ? 'enviados' : 'modelos';

  return (
    <div className="flex flex-col gap-4">
      <Abas
        abas={ABAS}
        ativa={sub}
        onChange={(v) => navigate(v === 'enviados' ? '/admin/emails/enviados' : '/admin/emails')}
      />

      {/* Modelos fica MONTADO, só escondido, quando se passa para Enviados: o
          rascunho de cada modelo mora no estado do componente, e desmontar
          jogaria fora o HTML digitado e não salvo só por ter ido olhar a
          auditoria. Enviados só monta enquanto está aberta, para não consultar
          o banco à toa de quem só veio editar um modelo. */}
      <div hidden={sub !== 'modelos'}>
        <ModelosDeEmail />
      </div>
      {sub === 'enviados' && <EmailsEnviados />}
    </div>
  );
}
