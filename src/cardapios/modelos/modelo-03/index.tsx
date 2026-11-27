import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { paginarCardapio, titulosNaPagina } from '@/cardapios/nucleo/proposta/paginacao';
import { fotosPorTitulo } from '../comum/fotos-do-modelo';
import type { Paleta } from '../comum/paletas';
import { semAsDesligadas } from '../comum/paginas-do-modelo';
import type { ApoioDoModelo, ManifestoModelo, ModeloDeProposta, PaginaDaProposta } from '../tipos';
import { itensDaCaixaVeggie, LEIAUTE_COLUNAS, LEIAUTE_DESTAQUE, PaginaDeColunas, PaginaDeDestaque } from './cardapio';
import { ALTURA, LARGURA } from './formas';
import { FOTOS_DO_MODELO_03 } from './fotos';
import { Capa, Evento, Investimento, SobreNos } from './paginas';
import './estilo.css';

const manifesto: ManifestoModelo = {
  id: 'modelo-03',
  // Era o "Modelo 03" até 22/09/2026 (a carta do Word virou o 01); o id fica.
  nome: 'Modelo 04',
  descricao: 'Horizontal 16:9, preto e branco',
  // As seções de cardápio do arquivo da Regra 3 (páginas 4 a 6)
  servicos: [
    { id: 'servico-coquetel-volante', nome: 'Coquetel volante', familia: 'coquetel' },
    { id: 'servico-ilha-gastronomica', nome: 'Ilha gastronômica', familia: 'ilha-gastronomica' },
    { id: 'servico-jantar', nome: 'Jantar', familia: 'almoco-jantar' },
    { id: 'servico-sobremesa', nome: 'Sobremesa', familia: 'sobremesas' },
    { id: 'servico-lanche-da-madrugada', nome: 'Lanche da madrugada', familia: 'lanche-da-madrugada' },
    { id: 'servico-saida', nome: 'Saída', familia: null },
    { id: 'servico-bebidas', nome: 'Bebidas', familia: null },
  ],
  formato: { largura: LARGURA, altura: ALTURA },
  // O modelo não tem história, saudação nem adicionais (o editor avisa que os adicionais não aparecem).
  opcionais: ['capa', 'evento', 'investimento', 'sobreNos'],
  cores: [
    { id: 'destaque', rotulo: 'Preto', padrao: '#000000' },
    { id: 'texto', rotulo: 'Texto', padrao: '#2b2b2b' },
    { id: 'fundo', rotulo: 'Fundo', padrao: '#ffffff' },
    { id: 'textoSobreDestaque', rotulo: 'Texto sobre o preto', padrao: '#ffffff' },
  ],
  fotos: [
    { id: 'capa', rotulo: 'Foto da capa', pagina: 'capa' },
    { id: 'evento', rotulo: 'Foto de O evento', pagina: 'evento' },
  ],
  fraseNaCapa: true,
  // A 1ª página de cardápio tem duas fotos com legenda para o 1º momento; nas colunas, uma foto por momento.
  adicionaisQueCabem: 0,
  cardapio: [LEIAUTE_DESTAQUE, LEIAUTE_COLUNAS],
};

/**
 * As fotos do arquivo original, para os espaços em que a pessoa não enviou a dela (pelo campo do editor): uma foto por
 * título, pelo nome e, para os que sobram, pela ordem; o 1º título (a página de destaque, com duas fotos) ganha a
 * segunda foto do arquivo (decisão da dona de 02/10/2026: as fotos do modelo continuam preenchendo os espaços).
 */
function fotosDoModelo(dados: DadosProposta): Record<string, string> {
  const porCampo: Record<string, string> = {};
  for (const [espaco, foto] of Object.entries(FOTOS_DO_MODELO_03.espacos)) porCampo[`foto.${espaco}`] = foto;
  fotosPorTitulo(
    dados.momentos.map((momento) => momento.titulo),
    FOTOS_DO_MODELO_03.cardapio,
  ).forEach((foto, i) => {
    if (foto) porCampo[`momento.${dados.momentos[i].id}.foto.0`] = foto;
  });
  if (dados.momentos[0]) porCampo[`momento.${dados.momentos[0].id}.foto.1`] = FOTOS_DO_MODELO_03.segundaDoDestaque;
  return porCampo;
}

function paginas(dados: DadosProposta, apoio: ApoioDoModelo): PaginaDaProposta[] {
  const props = { dados, apoio, padroes: fotosDoModelo(dados) };
  const lista: PaginaDaProposta[] = [
    { chave: 'capa', tipo: 'capa', titulo: 'Capa', conteudo: <Capa {...props} /> },
    { chave: 'evento', tipo: 'evento', titulo: 'O evento', conteudo: <Evento {...props} /> },
  ];
  paginarCardapio(dados.momentos, manifesto.cardapio).forEach((pagina, i) => {
    lista.push({
      chave: `cardapio-${i + 1}`,
      tipo: 'cardapio',
      titulo: `Cardápio ${i + 1}`,
      titulos: titulosNaPagina(pagina.vagas, pagina.vagas.map(() => ({ desde: 0, quantas: (pagina.leiaute === LEIAUTE_DESTAQUE.id ? LEIAUTE_DESTAQUE : LEIAUTE_COLUNAS).fotos }))),
      conteudo:
        pagina.leiaute === LEIAUTE_DESTAQUE.id ? (
          <PaginaDeDestaque vaga={pagina.vagas[0]} {...props} />
        ) : (
          <PaginaDeColunas vagas={pagina.vagas} {...props} />
        ),
    });
  });
  lista.push({ chave: 'investimento', tipo: 'investimento', titulo: 'Investimento', conteudo: <Investimento {...props} /> });
  lista.push({ chave: 'sobreNos', tipo: 'sobreNos', titulo: 'Sobre nós', conteudo: <SobreNos {...props} /> });
  return semAsDesligadas(manifesto, dados, lista);
}

/** Aviso do passo 6: os itens veggie que não cabem na caixa "VEGGIE" da 1ª página de cardápio. */
function avisos(dados: DadosProposta): string[] {
  const { itens, fora } = itensDaCaixaVeggie(dados.momentos);
  if (fora.length === 0) return [];
  const nomes = fora.map((item) => item.nome).join(', ');
  return [`A caixa VEGGIE do ${manifesto.nome} mostra ${itens.length === 1 ? '1 item' : `${itens.length} itens`}: ${nomes} ${fora.length === 1 ? 'fica' : 'ficam'} de fora.`];
}

/** Fundo, texto e destaque da paleta (o "preto"); o que fica sobre o destaque na cor do fundo. */
const coresDaPaleta = (paleta: Paleta) => ({
  destaque: paleta.destaque,
  texto: paleta.texto,
  fundo: paleta.fundo,
  textoSobreDestaque: paleta.fundo,
});

/** Modelo 04 (id modelo-03) — 16:9, preto e branco (análise em docs/superpowers/specs/modelos/modelo-03.md). */
export const modelo03: ModeloDeProposta = { manifesto, paginas, fotosDoModelo, avisos, coresDaPaleta };
