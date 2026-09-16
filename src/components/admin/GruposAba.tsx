// Configurações, Grupos de acesso: duas subabas, Grupos (o que cada grupo abre)
// e Ofertas (quais ofertas das plataformas dão cada grupo, com o vencimento).
//
// Mesmo arranjo de E-mails (EmailsAba): a faixa fica dentro da página porque o
// menu lateral não comporta um terceiro nível, e a subaba aberta vem da ROTA
// (/admin/grupos e /admin/grupos/ofertas), para recarregar e mandar o link.
//
// Ofertas nasceu de um pedido do dono em 15/09/2026: ver numa tabela só todas as
// ofertas com o grupo e o vencimento de cada uma, em vez de abrir grupo por grupo.
// Desde 16/09/2026 a tabela grava na hora, então não há rascunho a guardar aqui.
import { useNavigate, useParams } from 'react-router-dom';
import { Abas } from '@/components/crm/Campos';
import GruposAcesso from '@/components/admin/GruposAcesso';
import OfertasDosGrupos from '@/components/admin/OfertasDosGrupos';

type Sub = 'grupos' | 'ofertas';

const ABAS: { value: Sub; label: string }[] = [
  { value: 'grupos', label: 'Grupos' },
  { value: 'ofertas', label: 'Ofertas' },
];

export default function GruposAba() {
  const { secao } = useParams();
  const navigate = useNavigate();
  const sub: Sub = secao === 'ofertas' ? 'ofertas' : 'grupos';

  return (
    <div className="flex flex-col gap-4">
      <Abas
        abas={ABAS}
        ativa={sub}
        onChange={(v) => navigate(v === 'ofertas' ? '/admin/grupos/ofertas' : '/admin/grupos')}
      />
      {/* Só a aberta fica montada: a lista de ofertas agrega todas as vendas, o
          que não vale pagar para quem só veio ligar uma funcionalidade. */}
      {sub === 'grupos' ? <GruposAcesso /> : <OfertasDosGrupos />}
    </div>
  );
}
