import { useNavigate, useParams } from 'react-router-dom';
import EventoForm from '@/components/EventoForm';

// Página de evento (rota /eventos/novo e edição). O "Novo evento" do calendário
// abre o mesmo formulário num modal; esta página segue valendo para links diretos.
export default function EventoFormPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const voltar = () => navigate('/eventos');

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 md:px-8 animate-fade-in">
      <div className="glass-strong max-w-2xl rounded-2xl p-6 md:p-8">
        <h1 className="mb-6 text-2xl font-bold text-foreground">
          {id ? 'Editar evento' : 'Novo evento'}
        </h1>
        <EventoForm id={id} onSaved={voltar} onCancel={voltar} />
      </div>
    </div>
  );
}
