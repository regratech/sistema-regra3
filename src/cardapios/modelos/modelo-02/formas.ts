/** Formas do Modelo 02 (caminhos SVG em mm, no sistema da página A4), medidas no arquivo da Regra 3. */

/** Retângulo de cantos arredondados, no sentido horário: dois no mesmo recorte formam a união. */
function retanguloArredondado(x: number, y: number, largura: number, altura: number, raio: number): string {
  const n = (valor: number) => Number(valor.toFixed(2));
  const canto = `A${raio},${raio} 0 0 1`;
  return [
    `M${n(x + raio)},${n(y)}`,
    `H${n(x + largura - raio)}`,
    `${canto} ${n(x + largura)},${n(y + raio)}`,
    `V${n(y + altura - raio)}`,
    `${canto} ${n(x + largura - raio)},${n(y + altura)}`,
    `H${n(x + raio)}`,
    `${canto} ${n(x)},${n(y + altura - raio)}`,
    `V${n(y + raio)}`,
    `${canto} ${n(x + raio)},${n(y)}`,
    'Z',
  ].join(' ');
}

/** Moldura "escalonada" da foto da capa: a união de um retângulo mais largo e outro mais alto, arredondados. */
export const MOLDURA_DA_CAPA = `${retanguloArredondado(31.93, 50.5, 146.14, 195.88, 8.17)} ${retanguloArredondado(40.25, 41.73, 129.5, 213.57, 7.72)}`;

/** Foto do alto de O evento: sangra pela esquerda; só o canto superior direito é arredondado. */
export const FOTO_DO_EVENTO = 'M0,21.09 H79.75 A25.25,25.25 0 0 1 105,46.34 V130.99 H0 Z';

/** Linhas finas em arco (pêssego a 15%), sempre por baixo das fotos e dos textos. */
export const ARCO_DA_CAPA = 'M3.27,90.41 A132.13,132.13 0 0 0 188.41,0';
export const ARCO_DO_EVENTO_ALTO = 'M209.74,0 A132.07,132.07 0 0 1 0,61.52';
export const ARCO_DO_EVENTO_BAIXO = 'M40.01,297 A162.42,162.42 0 0 1 210,224.81';
export const ARCO_DOS_PAINEIS = 'M125.66,0 A156.58,156.58 0 0 1 0,78.92';

/**
 * Floreio da capa (traço de pincel que sai do "proposta" e desce pela página): contorno preenchido, grosso no
 * começo e fino no resto, com a ponta redonda e a gota do fim.
 */
export const FLOREIO =
  'M40.7,146.04 L37.82,147.97 L35.47,151.17 L33.98,154.26 L32.76,157.29 L31.9,160.31 L31.27,163.31 L30.82,166.31 L30.45,170.04 L30.37,173.77 L30.69,178.98 L31.29,184.19 L32.65,190.14 L34.38,196.09 L36.32,202.03 L38.41,207.97 L40.48,213.91 L42.35,219.84 L43.94,225.76 L45.13,231.7 L45.99,237.63 L46.34,243.57 L46.42,247.72 L46.2,252.47 L45.59,258.4 L44.32,264.33 L42.13,270.24 L40.49,273.19 L38.66,276.08 L37.79,277.22 L38.4,277.64 L39.16,276.39 L40.75,273.34 L42.38,270.35 L44.49,264.38 L45.78,258.43 L46.39,252.48 L46.61,247.72 L46.54,243.56 L46.18,237.61 L45.29,231.67 L44.13,225.72 L42.6,219.77 L40.75,213.82 L38.67,207.87 L36.6,201.93 L34.68,195.99 L32.99,190.05 L31.68,184.13 L31.09,178.94 L30.79,173.76 L30.88,170.06 L31.26,166.37 L31.82,163.42 L32.56,160.48 L33.48,157.56 L34.78,154.65 L36.41,151.8 L38.82,149.06 L41.57,147.42 Z';
export const PONTA_DO_FLOREIO = { cx: 41.14, cy: 146.73, r: 0.8 };
export const GOTA_DO_FLOREIO = { cx: 38.09, cy: 277.43, r: 0.35 };
