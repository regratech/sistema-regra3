import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { paginarCardapio, titulosNaPagina } from '@/cardapios/nucleo/proposta/paginacao';
import { fotosDoModeloNaProposta } from '../comum/fotos-do-modelo';
import { semAsDesligadas } from '../comum/paginas-do-modelo';
import { corMaisEscura, type Paleta } from '../comum/paletas';
import type { ApoioDoModelo, ManifestoModelo, ModeloDeProposta, PaginaDaProposta } from '../tipos';
import { LEIAUTE_CARDAPIO_01, PaginaDeCardapio } from './cardapio';
import { FOTOS_DO_MODELO_01 } from './fotos';
import { Adicionais, Capa, Evento, Historia, Investimento, Saudacao, SobreNos } from './paginas';
import './estilo.css';

const manifesto: ManifestoModelo = {
  id: 'modelo-01',
  // Era o "Modelo 01" até 22/09/2026, quando a carta do Word virou o 01; o id fica (os cardápios gravados).
  nome: 'Modelo 02',
  descricao: 'A4 vertical, branco e verde',
  // As páginas de cardápio do arquivo da Regra 3 (confirmadas pela dona em 30/09/2026)
  servicos: [
    { id: 'servico-bebidas', nome: 'Bebidas', familia: null },
    { id: 'servico-coquetel-volante', nome: 'Coquetel volante', familia: 'coquetel' },
    { id: 'servico-jantar', nome: 'Jantar', familia: 'almoco-jantar' },
    { id: 'servico-sobremesa', nome: 'Sobremesa', familia: 'sobremesas' },
    { id: 'servico-lanche-da-madrugada', nome: 'Lanche da madrugada', familia: 'lanche-da-madrugada' },
    { id: 'servico-mesa-de-saida', nome: 'Mesa de saída', familia: null },
  ],
  formato: { largura: 210, altura: 297 },
  opcionais: ['capa', 'historia', 'saudacao', 'evento', 'investimento', 'adicionais', 'sobreNos'],
  cores: [
    { id: 'destaque', rotulo: 'Verde', padrao: '#8da757' },
    { id: 'texto', rotulo: 'Texto', padrao: '#000000' },
    { id: 'icones', rotulo: 'Ícones', padrao: '#606060' },
  ],
  fotos: [
    { id: 'capa', rotulo: 'Foto da capa', pagina: 'capa' },
    { id: 'historia', rotulo: 'Foto da história', pagina: 'historia' },
    { id: 'saudacao1', rotulo: 'Foto 1 da saudação', pagina: 'saudacao' },
    { id: 'saudacao2', rotulo: 'Foto 2 da saudação', pagina: 'saudacao' },
    { id: 'saudacao3', rotulo: 'Foto 3 da saudação', pagina: 'saudacao' },
    { id: 'evento', rotulo: 'Foto de O evento', pagina: 'evento' },
    { id: 'investimento', rotulo: 'Foto do investimento', pagina: 'investimento' },
    { id: 'sobreNos', rotulo: 'Foto de Sobre nós', pagina: 'sobreNos' },
  ],
  fraseNaCapa: true,
  adicionaisQueCabem: null,
  cardapio: [LEIAUTE_CARDAPIO_01],
};

/** Adicionais por página (dois, em zigue-zague). */
const ADICIONAIS_POR_PAGINA = 2;

/** As fotos do arquivo original, para os espaços em que a pessoa não enviou a dela. */
const fotosDoModelo = (dados: DadosProposta) => fotosDoModeloNaProposta(FOTOS_DO_MODELO_01, dados);

function paginas(dados: DadosProposta, apoio: ApoioDoModelo): PaginaDaProposta[] {
  const props = { dados, apoio, padroes: fotosDoModelo(dados) };
  const lista: PaginaDaProposta[] = [{ chave: 'capa', tipo: 'capa', titulo: 'Capa', conteudo: <Capa {...props} /> }];
  if (dados.historia !== null) lista.push({ chave: 'historia', tipo: 'historia', titulo: 'História', conteudo: <Historia {...props} /> });
  if (dados.saudacao !== null) lista.push({ chave: 'saudacao', tipo: 'saudacao', titulo: 'Saudação', conteudo: <Saudacao {...props} /> });
  lista.push({ chave: 'evento', tipo: 'evento', titulo: 'O evento', conteudo: <Evento {...props} /> });
  paginarCardapio(dados.momentos, manifesto.cardapio).forEach((pagina, i) => {
    lista.push({
      chave: `cardapio-${i + 1}`,
      tipo: 'cardapio',
      titulo: `Cardápio ${i + 1}`,
      titulos: titulosNaPagina(pagina.vagas, pagina.vagas.map(() => ({ desde: 0, quantas: LEIAUTE_CARDAPIO_01.fotos }))),
      conteudo: <PaginaDeCardapio vaga={pagina.vagas[0]} {...props} />,
    });
  });
  lista.push({ chave: 'investimento', tipo: 'investimento', titulo: 'Investimento', conteudo: <Investimento {...props} /> });
  // A página Adicionais só entra quando a proposta tem algum adicional (decisão da dona de 06/10/2026: o cardápio
  // pronto não a tem; ela aparece na proposta do cliente ao escolher um adicional)
  const adicionais = dados.adicionais?.itens ?? [];
  for (let inicio = 0; inicio < adicionais.length; inicio += ADICIONAIS_POR_PAGINA) {
    const numero = inicio / ADICIONAIS_POR_PAGINA + 1;
    lista.push({
      chave: `adicionais-${numero}`,
      tipo: 'adicionais',
      titulo: numero === 1 ? 'Adicionais' : `Adicionais ${numero}`,
      conteudo: <Adicionais {...props} itens={adicionais.slice(inicio, inicio + ADICIONAIS_POR_PAGINA)} primeira={inicio === 0} />,
    });
  }
  // A última página é "Sobre nós", como no arquivo da Regra 3 (a contracapa verde saiu em 30/09/2026)
  lista.push({ chave: 'sobreNos', tipo: 'sobreNos', titulo: 'Sobre nós', conteudo: <SobreNos {...props} /> });
  return semAsDesligadas(manifesto, dados, lista);
}

/** Página branca (o modelo não tem cor de fundo): o texto e os ícones ficam com a cor mais escura da paleta. */
const coresDaPaleta = (paleta: Paleta) => ({ destaque: paleta.destaque, texto: corMaisEscura(paleta), icones: corMaisEscura(paleta) });

/** Modelo 02 (id modelo-01) — A4, branco e verde (análise em docs/superpowers/specs/modelos/modelo-01.md). */
export const modelo01: ModeloDeProposta = { manifesto, paginas, fotosDoModelo, coresDaPaleta };
