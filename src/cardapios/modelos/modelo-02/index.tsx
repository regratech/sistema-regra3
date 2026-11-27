import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { paginarCardapio, titulosNaPagina } from '@/cardapios/nucleo/proposta/paginacao';
import { fotosPorTitulo } from '../comum/fotos-do-modelo';
import { semAsDesligadas } from '../comum/paginas-do-modelo';
import type { Paleta } from '../comum/paletas';
import type { ApoioDoModelo, ManifestoModelo, ModeloDeProposta, PaginaDaProposta } from '../tipos';
import { LEIAUTE_EVENTO, LEIAUTE_PAGINA_INTEIRA, LEIAUTE_PAINEIS, PaginaDePaineis, PaginaInteira } from './cardapio';
import { FOTOS_DO_MODELO_02 } from './fotos';
import { Capa, Evento, Investimento, SobreNos } from './paginas';
import './estilo.css';

const manifesto: ManifestoModelo = {
  id: 'modelo-02',
  // Era o "Modelo 02" até 22/09/2026 (a carta do Word virou o 01); o id fica.
  nome: 'Modelo 03',
  descricao: 'A4 vertical, verde-petróleo e dourado',
  // As seções de cardápio do arquivo da Regra 3 (confirmadas pela dona em 30/09/2026)
  servicos: [
    { id: 'servico-coquetel-volante', nome: 'Coquetel volante', familia: 'coquetel' },
    { id: 'servico-ilha-gastronomica', nome: 'Ilha gastronômica', familia: 'ilha-gastronomica' },
    { id: 'servico-jantar', nome: 'Jantar', familia: 'almoco-jantar' },
    { id: 'servico-sobremesas', nome: 'Sobremesas', familia: 'sobremesas' },
    { id: 'servico-saida', nome: 'Saída', familia: null },
    { id: 'servico-bebidas', nome: 'Bebidas', familia: null },
  ],
  formato: { largura: 210, altura: 297 },
  // A página O evento leva o 1º título do cardápio: não se desativa
  opcionais: ['capa', 'investimento', 'adicionais', 'sobreNos'],
  cores: [
    { id: 'fundo', rotulo: 'Fundo', padrao: '#122223' },
    { id: 'destaque', rotulo: 'Dourado', padrao: '#bf9056' },
    { id: 'titulo', rotulo: 'Títulos', padrao: '#ffd9b6' },
    { id: 'texto', rotulo: 'Texto', padrao: '#ffffff' },
    { id: 'textoSobreDestaque', rotulo: 'Texto sobre o dourado', padrao: '#1f1c18' },
    { id: 'icone', rotulo: 'Ícones', padrao: '#000000' },
    { id: 'moldura', rotulo: 'Moldura da colagem', padrao: '#bb9979' },
    { id: 'tituloCapa', rotulo: 'Título da capa', padrao: '#f8f4ef' },
  ],
  fotos: [
    { id: 'capa', rotulo: 'Foto da capa', pagina: 'capa' },
    { id: 'evento', rotulo: 'Foto de O evento', pagina: 'evento' },
    { id: 'investimento', rotulo: 'Foto do investimento', pagina: 'investimento' },
    { id: 'sobreNos', rotulo: 'Foto de Sobre nós', pagina: 'sobreNos' },
  ],
  // A capa do modelo não tem frase.
  fraseNaCapa: false,
  // O cardápio em página inteira tem 5 fotos do momento (colagem de 4 e 1 embaixo); os outros leiautes, 1. O título
  // que continua em outra página mostra nela as fotos seguintes (pedido de 02/10/2026).
  fotosNaContinuacao: true,
  adicionaisQueCabem: 1,
  // O 1º momento vai na página O evento; o 2º, em página inteira; depois, dois por página, em painéis.
  cardapio: [LEIAUTE_EVENTO, LEIAUTE_PAGINA_INTEIRA, LEIAUTE_PAINEIS],
};

/**
 * As vagas do cardápio, página a página, com o lugar da 1ª foto de cada vaga entre as fotos do título (`desde`): o
 * título que continua em outra página mostra nela as fotos seguintes dele, na contagem do leiaute da página
 * (pedido de 02/10/2026: as páginas de continuação também têm foto).
 */
function vagasComFotos(momentos: DadosProposta['momentos']) {
  const usadas = new Map<string, number>();
  return paginarCardapio(momentos, manifesto.cardapio).map((pagina) => {
    const leiaute = manifesto.cardapio.find((l) => l.id === pagina.leiaute);
    return {
      ...pagina,
      vagas: pagina.vagas.map((vaga) => {
        const desde = usadas.get(vaga.momento.id) ?? 0;
        usadas.set(vaga.momento.id, desde + (leiaute?.fotos ?? 0));
        return { vaga, desde };
      }),
    };
  });
}

/**
 * As fotos do arquivo original, para os espaços em que a pessoa não enviou a dela (pelo campo do editor). A página
 * inteira fica com as 5 fotos da colagem do modelo; as outras vagas (a da página O evento e as dos painéis) recebem
 * a foto pelo nome do título e, as que sobram (e as continuações), pela ordem do arquivo (decisão da dona de
 * 02/10/2026: as fotos do modelo continuam preenchendo os espaços; só sem foto sobrando o espaço fica vazio).
 */
function fotosDoModelo(dados: DadosProposta): Record<string, string> {
  const porCampo: Record<string, string> = {};
  for (const [espaco, foto] of Object.entries(FOTOS_DO_MODELO_02.espacos)) porCampo[`foto.${espaco}`] = foto;
  const comUmaFoto: { campo: string; titulo: string }[] = [];
  for (const pagina of vagasComFotos(dados.momentos))
    for (const { vaga, desde } of pagina.vagas) {
      const { id, titulo } = vaga.momento;
      if (pagina.leiaute === LEIAUTE_PAGINA_INTEIRA.id) FOTOS_DO_MODELO_02.colagem.forEach((foto, n) => (porCampo[`momento.${id}.foto.${desde + n}`] = foto));
      // A continuação não vai pelo nome (senão repetiria a foto da 1ª página): fica com uma das que sobram
      else comUmaFoto.push({ campo: `momento.${id}.foto.${desde}`, titulo: vaga.continuacao ? '' : titulo });
    }
  fotosPorTitulo(
    comUmaFoto.map((vaga) => vaga.titulo),
    FOTOS_DO_MODELO_02.cardapio,
  ).forEach((foto, i) => {
    if (foto) porCampo[comUmaFoto[i].campo] = foto;
  });
  const adicional = dados.adicionais?.itens[0];
  if (adicional) porCampo[`adicional.${adicional.id}.foto`] = FOTOS_DO_MODELO_02.adicional;
  return porCampo;
}

function paginas(dados: DadosProposta, apoio: ApoioDoModelo): PaginaDaProposta[] {
  const props = { dados, apoio, padroes: fotosDoModelo(dados) };
  // A 1ª página do cardápio é a própria página O evento, que existe mesmo sem momentos.
  const [doEvento, ...cardapio] = vagasComFotos(dados.momentos);
  const lista: PaginaDaProposta[] = [
    { chave: 'capa', tipo: 'capa', titulo: 'Capa', conteudo: <Capa {...props} /> },
    { chave: 'evento', tipo: 'evento', titulo: 'O evento', conteudo: <Evento {...props} vaga={doEvento?.vagas[0]?.vaga} /> },
  ];
  cardapio.forEach((pagina, i) => {
    lista.push({
      chave: `cardapio-${i + 1}`,
      tipo: 'cardapio',
      titulo: `Cardápio ${i + 1}`,
      titulos: titulosNaPagina(
        pagina.vagas.map((v) => v.vaga),
        pagina.vagas.map((v) => ({ desde: v.desde, quantas: manifesto.cardapio.find((l) => l.id === pagina.leiaute)?.fotos ?? 0 })),
      ),
      conteudo:
        pagina.leiaute === LEIAUTE_PAGINA_INTEIRA.id ? (
          <PaginaInteira vaga={pagina.vagas[0].vaga} desde={pagina.vagas[0].desde} {...props} />
        ) : (
          <PaginaDePaineis vagas={pagina.vagas.map((v) => v.vaga)} desde={pagina.vagas.map((v) => v.desde)} {...props} />
        ),
    });
  });
  // O painel dos adicionais entra na página só quando a proposta tem algum adicional (decisão da dona de 06/10/2026)
  const comAdicionais = (dados.adicionais?.itens.length ?? 0) > 0;
  lista.push({
    chave: 'investimento',
    tipo: 'investimento',
    titulo: comAdicionais ? 'Investimento e adicionais' : 'Investimento',
    conteudo: <Investimento {...props} />,
  });
  lista.push({ chave: 'sobreNos', tipo: 'sobreNos', titulo: 'Sobre nós', conteudo: <SobreNos {...props} /> });
  return semAsDesligadas(manifesto, dados, lista);
}

/** Fundo e texto da paleta; títulos, moldura e o dourado no destaque; o que fica sobre o destaque na cor do fundo. */
const coresDaPaleta = (paleta: Paleta) => ({
  fundo: paleta.fundo,
  destaque: paleta.destaque,
  titulo: paleta.destaque,
  texto: paleta.texto,
  textoSobreDestaque: paleta.fundo,
  icone: paleta.fundo,
  moldura: paleta.destaque,
  tituloCapa: paleta.texto,
});

/** Modelo 03 (id modelo-02) — A4, verde-petróleo e dourado (análise em docs/superpowers/specs/modelos/modelo-02.md). */
export const modelo02: ModeloDeProposta = { manifesto, paginas, fotosDoModelo, coresDaPaleta };
