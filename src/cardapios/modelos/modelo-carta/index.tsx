import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { paginarFluxo } from '@/cardapios/nucleo/proposta/fluxo';
import { corMaisClara, corMaisEscura, type Paleta } from '../comum/paletas';
import { semAsDesligadas } from '../comum/paginas-do-modelo';
import type { ApoioDoModelo, ManifestoModelo, ModeloDeProposta, PaginaDaProposta } from '../tipos';
import { Capa } from './capa';
import { blocosDoFluxo, CAPACIDADE, PaginaDoFluxo } from './fluxo';
import './estilo.css';

const manifesto: ManifestoModelo = {
  id: 'modelo-carta',
  nome: 'Modelo 01',
  descricao: 'A4 vertical, carta com fotos',
  // A carta não traz seções próprias: usa as do modelo A4 branco e verde
  servicos: [
    { id: 'servico-bebidas', nome: 'Bebidas', familia: null },
    { id: 'servico-coquetel-volante', nome: 'Coquetel volante', familia: 'coquetel' },
    { id: 'servico-jantar', nome: 'Jantar', familia: 'almoco-jantar' },
    { id: 'servico-sobremesa', nome: 'Sobremesa', familia: 'sobremesas' },
    { id: 'servico-lanche-da-madrugada', nome: 'Lanche da madrugada', familia: 'lanche-da-madrugada' },
    { id: 'servico-mesa-de-saida', nome: 'Mesa de saída', familia: null },
  ],
  formato: { largura: 210, altura: 297 },
  // A saudação e os adicionais são blocos do fluxo que a equipe pode desligar; não há história.
  // A carta corre num texto só: além da capa, só a saudação e os adicionais se desativam
  opcionais: ['capa', 'saudacao', 'adicionais'],
  cores: [
    { id: 'painel', rotulo: 'Painel da capa', padrao: '#d76f6a' },
    { id: 'textoCapa', rotulo: 'Texto da capa', padrao: '#fffac4' },
    { id: 'titulo', rotulo: 'Título "Cardápio"', padrao: '#eea460' },
    { id: 'momento', rotulo: 'Títulos dos momentos', padrao: '#8496b0' },
    { id: 'parte', rotulo: 'Títulos das partes', padrao: '#7b7b7b' },
    { id: 'rodape', rotulo: 'Frase do rodapé', padrao: '#c45911' },
    { id: 'texto', rotulo: 'Texto', padrao: '#000000' },
  ],
  fotos: [
    { id: 'capa', rotulo: 'Foto da capa', pagina: 'capa' },
    { id: 'evento1', rotulo: 'Foto 1 de O evento', pagina: 'evento' },
    { id: 'evento2', rotulo: 'Foto 2 de O evento', pagina: 'evento' },
    { id: 'evento3', rotulo: 'Foto 3 de O evento', pagina: 'evento' },
    { id: 'fundoCardapio', rotulo: 'Foto de fundo do cardápio', pagina: 'cardapio' },
  ],
  fraseNaCapa: true,
  adicionaisQueCabem: null,
  // O cardápio corre no fluxo da carta, sem os leiautes de página de cardápio (nem fotos dos momentos).
  cardapio: [],
  // O Word não tem contatos, descrição e foto dos adicionais, nem horário, tipo de recepção e cerimonial
  naoMostra: ['contatos', 'adicional.descricao', 'adicional.foto', 'evento.horario', 'evento.horarioFim', 'evento.tipoRecepcao', 'evento.cerimonial'],
  textos: [
    { chave: 'investimento.complemento', rotulo: 'Complemento do investimento', pagina: 'investimento' },
    { chave: 'observacoes.abertura', rotulo: 'Abertura das observações', pagina: 'sobreNos', linhas: 2 },
    { chave: 'fechamento.texto', rotulo: 'Fechamento da carta', pagina: 'sobreNos', linhas: 2 },
    { chave: 'rodape.frase', rotulo: 'Frase do rodapé', pagina: 'contracapa' },
  ],
};

function paginas(dados: DadosProposta, apoio: ApoioDoModelo): PaginaDaProposta[] {
  const lista: PaginaDaProposta[] = [{ chave: 'capa', tipo: 'capa', titulo: 'Capa', conteudo: <Capa dados={dados} apoio={apoio} /> }];
  const paginasDoFluxo = paginarFluxo(blocosDoFluxo(dados, apoio), CAPACIDADE);
  const comTitulo = paginasDoFluxo.findIndex((pagina) => pagina.some((bloco) => bloco.conteudo.chave === 'cardapio.titulo'));
  paginasDoFluxo.forEach((pagina, i) => {
    const pecas = pagina.map((bloco) => bloco.conteudo);
    lista.push({
      chave: `pagina-${i + 2}`,
      // A primeira página do fluxo é a carta (O evento); as outras levam o tipo do que começa nelas.
      tipo: i === 0 ? 'evento' : pecas[0].tipo,
      tipos: [...new Set(pecas.map((peca) => peca.tipo))],
      titulo: `Página ${i + 2}`,
      conteudo: <PaginaDoFluxo dados={dados} apoio={apoio} pecas={pecas} marcaDagua={i === comTitulo} />,
    });
  });
  return semAsDesligadas(manifesto, dados, lista);
}

/** Painel, "Cardápio", momentos e rodapé no destaque; texto e partes na cor mais escura; o texto da capa na mais clara. */
const coresDaPaleta = (paleta: Paleta) => ({
  painel: paleta.destaque,
  titulo: paleta.destaque,
  momento: paleta.destaque,
  rodape: paleta.destaque,
  texto: corMaisEscura(paleta),
  parte: corMaisEscura(paleta),
  textoCapa: corMaisClara(paleta),
});

/** Modelo 01 — A4, carta com fotos, feito do Word "18. Regra-3-Modelo-de-orçamento-com-fotos.docx". */
export const modeloCarta: ModeloDeProposta = { manifesto, paginas, coresDaPaleta };
