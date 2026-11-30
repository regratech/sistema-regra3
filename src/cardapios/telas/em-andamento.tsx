// Telas que ainda não chegaram (parte 2): a rota já existe e abre este aviso até a tela ser portada.
// As Tasks seguintes trocam, uma a uma, estes componentes pelas telas do gerador.
import { Alerta } from '@/cardapios/componentes/pagina';

export function PropostaPendente() {
  // TEXTO NOVO
  return <Alerta tipo="info">A proposta do cliente chega na próxima etapa.</Alerta>;
}
