import type { FotoDeSecao } from '../comum/fotos-do-modelo';
import barDeCoqueteis from '../modelo-01/fotos/adicionais-2-slide-12.jpg';
import bebidas from '../modelo-01/fotos/corpo-slide-05.jpg';
import coquetel from '../modelo-02/fotos/o-evento-2-slide-02.jpg';
import drinks from '../modelo-03/fotos/final-3-slide-05.jpg';

/**
 * Fotos do Modelo Bar (27/10/2026): a dona não mandou arquivo próprio para o bar, então o modelo reaproveita as fotos de
 * bebidas dos arquivos dela já no sistema (o bar de coquetéis e as bebidas do Modelo 02, o coquetel do Modelo 03 e as
 * bebidas do Modelo 04). Elas entram pelo nome do título e, para os que sobram, pela ordem; sem foto, o espaço fica
 * vazio, com a câmera.
 */
export const FOTOS_DO_MODELO_BAR = {
  /** Espaço de foto do modelo → imagem: a capa com o bar de coquetéis. */
  espacos: { capa: barDeCoqueteis } as Readonly<Record<string, string>>,
  cardapio: [
    { pagina: 'Bar', palavras: ['bar', 'caipirinha', 'chope', 'cerveja'], foto: drinks },
    { pagina: 'Coquetéis', palavras: ['coquetel', 'drink'], foto: coquetel },
    { pagina: 'Bebidas', palavras: ['bebida', 'suco', 'agua', 'refrigerante'], foto: bebidas },
  ] as readonly FotoDeSecao[],
  adicionais: [] as readonly FotoDeSecao[],
};
