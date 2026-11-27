// Telas que ainda não chegaram (parte 2, Task 3): as rotas já existem e abrem estes avisos até cada tela ser portada.
// As Tasks seguintes trocam, uma a uma, estes componentes pelas telas do gerador.
import { Alerta } from '@/cardapios/componentes/pagina';

export function TelaEmAndamento() {
  // TEXTO NOVO
  return <Alerta tipo="info">Esta tela chega nas próximas etapas.</Alerta>;
}

export function PropostaPendente() {
  // TEXTO NOVO
  return <Alerta tipo="info">A proposta do cliente chega na próxima etapa.</Alerta>;
}
