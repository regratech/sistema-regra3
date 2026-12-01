import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { paginarCardapio, titulosNaPagina } from '@/cardapios/nucleo/proposta/paginacao';
import { fotosDoModeloNaProposta } from '../comum/fotos-do-modelo';
import { corMaisClara, corMaisEscura, type Paleta } from '../comum/paletas';
import { semAsDesligadas } from '../comum/paginas-do-modelo';
import type { ApoioDoModelo, ManifestoModelo, ModeloDeProposta, PaginaDaProposta } from '../tipos';
import { LEIAUTE_BAR, PaginaDeBar } from './cardapio';
import { FOTOS_DO_MODELO_BAR } from './fotos';
import { Capa, Evento, Investimento, SobreNos } from './paginas';
import { ALTURA, LARGURA } from './pecas';
import './estilo.css';

/**
 * Modelo Bar (pedido da dona de 27/10/2026): um modelo só para o bar, separado dos outros. O serviço é o Bar (família
 * Coquetel, para ter formatos como "3 caipirinhas, 1 chope, 1 coquetel"); cada formato diz as partes e quantas bebidas
 * cada uma pede, e o cardápio escolhe as bebidas. A4 vertical, fundo escuro, cobre e texto claro.
 */
const manifesto: ManifestoModelo = {
  id: 'modelo-bar',
  nome: 'Modelo Bar',
  descricao: 'A4 vertical, bar: fundo escuro e cobre',
  servicos: [{ id: 'servico-bar', nome: 'Bar', familia: 'coquetel' }],
  formato: { largura: LARGURA, altura: ALTURA },
  // A página O evento leva os dados do evento; o bar não tem história, saudação nem adicionais.
  opcionais: ['capa', 'evento', 'investimento', 'sobreNos'],
  cores: [
    { id: 'fundo', rotulo: 'Fundo', padrao: '#15161a' },
    { id: 'destaque', rotulo: 'Cobre', padrao: '#c98a3a' },
    { id: 'texto', rotulo: 'Texto', padrao: '#f3ede3' },
    { id: 'textoSobreDestaque', rotulo: 'Texto sobre o cobre', padrao: '#15161a' },
  ],
  fotos: [
    { id: 'capa', rotulo: 'Foto da capa', pagina: 'capa' },
    { id: 'evento', rotulo: 'Foto de O evento', pagina: 'evento' },
  ],
  fraseNaCapa: true,
  adicionaisQueCabem: 0,
  cardapio: [LEIAUTE_BAR],
};

const fotosDoModelo = (dados: DadosProposta) => fotosDoModeloNaProposta(FOTOS_DO_MODELO_BAR, dados);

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
      titulos: titulosNaPagina(pagina.vagas, pagina.vagas.map(() => ({ desde: 0, quantas: LEIAUTE_BAR.fotos }))),
      conteudo: <PaginaDeBar vaga={pagina.vagas[0]} {...props} />,
    });
  });
  lista.push({ chave: 'investimento', tipo: 'investimento', titulo: 'Investimento', conteudo: <Investimento {...props} /> });
  lista.push({ chave: 'sobreNos', tipo: 'sobreNos', titulo: 'Sobre nós', conteudo: <SobreNos {...props} /> });
  return semAsDesligadas(manifesto, dados, lista);
}

/** O fundo é a cor mais escura da paleta; o texto, a mais clara; o cobre é o destaque. */
const coresDaPaleta = (paleta: Paleta) => ({
  fundo: corMaisEscura(paleta),
  texto: corMaisClara(paleta),
  destaque: paleta.destaque,
  textoSobreDestaque: corMaisEscura(paleta),
});

export const modeloBar: ModeloDeProposta = { manifesto, paginas, fotosDoModelo, coresDaPaleta };
