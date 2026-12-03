import { Plus, Trash2 } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { emailInvalido } from '@/cardapios/lib/formato';
import { cn } from '@/lib/utils';
import { CONDICOES_PADRAO, DICAS_BUFFET } from '@/cardapios/nucleo/buffet';
import type { ResultadoCardapio } from '@/cardapios/nucleo/calculo/cardapio';
import type { Cardapio, Evento } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro, formatarNumero } from '@/cardapios/nucleo/numeros';
import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import type { ModeloDeProposta, PaginaDaProposta, TipoPagina } from '@/cardapios/modelos/tipos';
import { BIBLIOTECA_DE_ICONES, CHAVE_DOS_ICONES, iconeDaCondicao, iconesEmTexto, iconesEscolhidos } from '@/cardapios/modelos/comum/icones';
import { useEditor } from '../cardapio/editor';
import { CampoDeCor, CampoLigado, TextoDaProposta } from './campos';
import { Paletas } from './paletas';
import { idDaSecao, idDoCampo, useModeloEscolhido } from './proposta';
import { SeletorDeIcone } from './seletor-de-icone';

/** A página escolhida na aba Textos (só a seção dela aparece); fora da aba (null), todas aparecem. */
export const SecaoEscolhida = createContext<TipoPagina | null>(null);

/** O que a seção de cada página mostra além dos textos: as fotos da página e se os textos são fixos do buffet. */
export interface ExtrasDasSecoes {
  /** Página → os campos das fotos dela. */
  fotos: ReadonlyMap<string, ReactNode>;
  /** Páginas com os textos fixos do buffet: na proposta de um cliente, a seção mostra só as fotos. */
  fixas: ReadonlySet<string>;
}
export const ExtrasDasSecoesContexto = createContext<ExtrasDasSecoes>({ fotos: new Map(), fixas: new Set() });

/**
 * Seção do editor da proposta (uma por página, na ordem das páginas), com a página em que ela está. Sem sanfona: os
 * campos ficam sempre abertos, e a aba Textos mostra uma seção por vez. `id` é o `idDaSecao` da página.
 */
export function Secao({ titulo, id, onde, children }: { titulo: string; id: string; onde?: string; children: ReactNode }) {
  const escolhida = useContext(SecaoEscolhida);
  const extras = useContext(ExtrasDasSecoesContexto);
  const tipo = id.replace(/^secao-/, '');
  const aberta = escolhida === null || escolhida === tipo;
  const fotos = extras.fotos.get(tipo);
  const fixa = extras.fixas.has(tipo);
  // Página que o modelo deixa desativar (pedido de 30/09/2026): fica no modelo, só não entra neste cardápio
  const { cardapio, executar } = useEditor();
  const modelo = useModeloEscolhido();
  const podeDesativar = (modelo?.manifesto.opcionais as string[] | undefined)?.includes(tipo) ?? false;
  const desativada = podeDesativar && cardapio.proposta.paginasDesligadas.includes(tipo);
  return (
    <section id={id} data-secao={tipo} aria-label={titulo} hidden={!aberta} className={cn('cartao', !aberta && 'hidden')}>
      <h2 className="flex flex-wrap items-center gap-2 border-b border-border/70 px-5 py-3.5 font-titulo text-base font-semibold">
        {titulo}
        {onde && <span className="rounded-full bg-muted px-2 py-0.5 font-sans text-xs font-normal text-fraca">{onde}</span>}
        {desativada && <span className="rounded-full bg-muted px-2 py-0.5 font-sans text-xs font-normal text-fraca">Desativada</span>}
        {podeDesativar && (
          <label className="ml-auto flex cursor-pointer items-center gap-2 font-sans text-sm font-normal">
            <Checkbox checked={!desativada} onCheckedChange={(marcado) => executar({ tipo: 'ligarPagina', pagina: tipo, ligada: marcado === true })} />
            Página ativa
          </label>
        )}
      </h2>
      <div className="flex flex-col gap-4 px-5 py-5">
        {desativada && (
          <p className="text-sm text-fraca">Esta página está desativada: não aparece neste cardápio. Os textos e as fotos dela continuam guardados; marque "Página ativa" para ela voltar.</p>
        )}
        {fixa ? <p className="text-sm text-fraca">Os textos desta página são do buffet e não mudam de cliente para cliente.</p> : <div className="flex flex-col gap-4">{children}</div>}
        {fotos}
      </div>
    </section>
  );
}

export interface SecaoProps {
  modelo: ModeloDeProposta;
  dados: DadosProposta;
  /** "Página 3" ou "Páginas 5–7": onde as páginas desses tipos estão na prévia ('' quando o modelo não as tem). */
  onde: (...tipos: TipoPagina[]) => string;
  /** A página aberta na prévia e o número dela (a partir de 1): a seção Cardápio mostra só os títulos dela. */
  paginaDaPrevia?: { pagina: PaginaDaProposta; numero: number };
}

/** Campos dos textos próprios do modelo que ficam na seção de uma página (ex.: os textos do Word no Modelo 01). */
function TextosDoModelo({ modelo, dados, pagina }: Pick<SecaoProps, 'modelo' | 'dados'> & { pagina: TipoPagina }) {
  return (modelo.manifesto.textos ?? [])
    .filter((texto) => texto.pagina === pagina)
    .map((texto) => <TextoDaProposta key={texto.chave} chave={texto.chave} rotulo={texto.rotulo} valor={dados.textos[texto.chave] ?? ''} linhas={texto.linhas} />);
}

export function SecaoCapa({ modelo, dados, onde }: SecaoProps) {
  return (
    <Secao titulo="Capa" id={idDaSecao('capa')} onde={onde('capa')}>
      {modelo.manifesto.fraseNaCapa && <TextoDaProposta chave="capa.frase" rotulo="Frase" valor={dados.capa.frase} linhas={2} />}
    </Secao>
  );
}

/** Texto de uma página que nem todo modelo tem (História, Saudação). */
function SecaoDeTexto(props: SecaoProps & { pagina: 'historia' | 'saudacao'; titulo: string; dica?: string; linhas: number }) {
  const { cardapio } = useEditor();
  if (!props.modelo.manifesto.opcionais.includes(props.pagina)) return null;
  return (
    <Secao titulo={props.titulo} id={idDaSecao(props.pagina)} onde={props.onde(props.pagina)}>
      <TextoDaProposta chave={props.pagina} rotulo="Texto" valor={cardapio.proposta.textos[props.pagina] ?? ''} linhas={props.linhas} dica={props.dica} />
    </Secao>
  );
}

export function SecaoHistoria(props: SecaoProps) {
  return <SecaoDeTexto {...props} pagina="historia" titulo="História" dica={DICAS_BUFFET.historia} linhas={6} />;
}

export function SecaoSaudacao(props: SecaoProps) {
  return <SecaoDeTexto {...props} pagina="saudacao" titulo="Saudação" dica={DICAS_BUFFET.saudacao} linhas={7} />;
}

const CAMPOS_DO_EVENTO: readonly [Exclude<keyof Evento, 'data'>, string][] = [
  ['cliente', 'Cliente'],
  ['telefone', 'Telefone'],
  ['email', 'E-mail'],
  ['tipoEvento', 'Tipo de evento'],
];

const MAIS_CAMPOS_DO_EVENTO: readonly [Exclude<keyof Evento, 'data'>, string][] = [
  ['horario', 'Horário de início'],
  ['horarioFim', 'Horário final'],
  ['local', 'Local'],
  ['tipoRecepcao', 'Tipo de recepção'],
  ['cerimonial', 'Cerimonial'],
  ['cidade', 'Cidade'],
];

/** O modelo escolhido não mostra este campo (o aviso fica junto do campo, que continua editável). */
export const naoMostra = (modelo: ModeloDeProposta, campo: string): boolean => modelo.manifesto.naoMostra?.includes(campo) ?? false;

const ROTULOS_DO_EVENTO: Record<string, string> = { horario: 'Horário de início', horarioFim: 'Horário final', tipoRecepcao: 'Tipo de recepção', cerimonial: 'Cerimonial' };

export function SecaoEvento({ modelo, dados, onde }: SecaoProps) {
  const { cardapio, ligar } = useEditor();
  const campo = ([nome, rotulo]: readonly [Exclude<keyof Evento, 'data'>, string]) => (
    <CampoLigado
      key={nome}
      campo={`evento.${nome}`}
      rotulo={rotulo}
      valor={cardapio.evento[nome] ?? ''}
      comando={(valor) => ({ tipo: 'definirEvento', campo: nome, valor: nome === 'email' ? valor.trim() : valor })}
      {...(nome === 'email' ? { validar: emailInvalido, entrada: 'email' as const } : {})}
    />
  );
  const data = ligar('evento.data', (valor: string) => ({ tipo: 'definirEvento', campo: 'data', valor }));
  // Na proposta de um cliente, os dados dele já foram preenchidos (passo Cliente) e não se pedem de novo (pedido de
  // 29/09/2026): mudam por "Alterar dados do cliente", na lista das propostas. Ficam aqui só os campos que o passo
  // Cliente não tem.
  if (cardapio.uso === 'cliente') {
    return (
      <Secao titulo="O evento" id={idDaSecao('evento')} onde={onde('evento')}>
        <p className="text-sm text-fraca">
          Os dados do cliente e o número de convidados já foram preenchidos. Para mudar, use &quot;Alterar dados do cliente&quot;, na lista das propostas.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">{MAIS_CAMPOS_DO_EVENTO.filter(([nome]) => nome === 'tipoRecepcao' || nome === 'cerimonial').map(campo)}</div>
        <TextoDaProposta
          calculado
          chave="evento.linhaData"
          rotulo="Linha de data"
          valor={dados.evento.linhaData}
          dica="Cidade do evento e a data de hoje. Apague o texto para voltar a ela."
        />
      </Secao>
    );
  }
  return (
    <Secao titulo="O evento" id={idDaSecao('evento')} onde={onde('evento')}>
      <div className="grid gap-4 sm:grid-cols-2">
        {CAMPOS_DO_EVENTO.map(campo)}
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={idDoCampo('evento.data')} className="text-sm font-medium text-muted-foreground">
            Data
          </label>
          <input
            id={idDoCampo('evento.data')}
            type="date"
            className="campo-caixa"
            value={cardapio.evento.data ?? ''}
            onChange={(evento) => data.aoMudar(evento.target.value)}
            onBlur={data.aoTerminar}
          />
        </div>
        {MAIS_CAMPOS_DO_EVENTO.map(campo)}
      </div>
      <p id={idDoCampo('evento.convidados')} className="text-sm text-muted-foreground">
        Convidados: {cardapio.convidados === null ? 'não informado' : formatarNumero(cardapio.convidados)} (o número do cardápio).
      </p>
      <TextoDaProposta
        calculado
        chave="evento.linhaData"
        rotulo="Linha de data"
        valor={dados.evento.linhaData}
        dica="Cidade do evento e a data de hoje. Apague o texto para voltar a ela."
      />
      {Object.keys(ROTULOS_DO_EVENTO).some((campo) => naoMostra(modelo, `evento.${campo}`)) && (
        <p className="text-sm text-fraca">
          O {modelo.manifesto.nome} não mostra: {Object.entries(ROTULOS_DO_EVENTO).filter(([campo]) => naoMostra(modelo, `evento.${campo}`)).map(([, rotulo]) => rotulo).join(', ')}.
        </p>
      )}
    </Secao>
  );
}

export function SecaoInvestimento({ modelo, dados, onde }: SecaoProps) {
  const { cardapio, resultado } = useEditor();
  const calculado = (valor: string) => `Calculado: ${valor}. Apague o texto para voltar ao calculado.`;
  return (
    <Secao titulo="Investimento" id={idDaSecao('investimento')} onde={onde('investimento')}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextoDaProposta
          calculado
          chave="investimento.porPessoa"
          rotulo="Preço por pessoa"
          valor={dados.investimento.porPessoa}
          dica={calculado(formatarDinheiro(resultado.resumo.porConvidado))}
        />
        <TextoDaProposta
          calculado
          chave="investimento.total"
          rotulo="Total"
          valor={dados.investimento.total}
          dica={calculado(formatarDinheiro(resultado.resumo.preco))}
        />
        <TextoDaProposta
          calculado
          chave="investimento.convidados"
          rotulo="Convidados"
          valor={dados.investimento.convidados}
          dica={cardapio.convidados === null ? undefined : calculado(formatarNumero(cardapio.convidados))}
        />
      </div>
      <p className="text-xs text-fraca">
        Encargos fiscais: {formatarNumero(cardapio.percentuais.impostoPct)}% (o imposto do Resumo, na Planilha). Com 0%, a frase dos encargos não
        aparece.
      </p>
      <TextoDaProposta
        chave="investimento.formaPagamento"
        rotulo="Forma de pagamento"
        valor={dados.investimento.formaPagamento}
        linhas={3}
        dica={DICAS_BUFFET.formaPagamento}
      />
      <TextoDaProposta chave="investimento.validade" rotulo="Validade" valor={dados.investimento.validade} />
      <TextosDoModelo modelo={modelo} dados={dados} pagina="investimento" />
    </Secao>
  );
}

/** O modelo tem a seção Adicionais neste cardápio: há adicionais (e o modelo os mostra) ou o modelo traz os de exemplo. */
/** A seção Adicionais só existe com algum adicional na proposta (decisão da dona de 06/10/2026) e num modelo que os mostra. */
export const temSecaoDeAdicionais = (modelo: ModeloDeProposta, quantos: number): boolean => modelo.manifesto.adicionaisQueCabem !== 0 && quantos > 0;

/** Os adicionais da proposta no editor: as partes marcadas como adicional e os do banco escolhidos (pedido de 02/10/2026). */
export function adicionaisNoEditor(cardapio: Cardapio, resultado: ResultadoCardapio): { id: string; titulo: string; calculado: number }[] {
  return [
    ...resultado.adicionais.map((adicional) => ({
      id: adicional.secaoId,
      titulo: cardapio.secoes.find((secao) => secao.id === adicional.secaoId)?.titulo ?? adicional.titulo,
      calculado: adicional.porConvidado,
    })),
    ...resultado.adicionaisEscolhidos.map((adicional) => ({ id: adicional.id, titulo: adicional.nome, calculado: adicional.porConvidado })),
  ];
}

export function SecaoAdicionais({ modelo, onde }: SecaoProps) {
  const { cardapio, resultado } = useEditor();
  const quantos = adicionaisNoEditor(cardapio, resultado).length;
  if (!temSecaoDeAdicionais(modelo, quantos)) return null;
  return (
    <Secao titulo="Adicionais" id={idDaSecao('adicionais')} onde={onde('adicionais') || onde('investimento')}>
      <AdicionaisDoCardapio modelo={modelo} />
    </Secao>
  );
}

/** Os campos dos adicionais marcados no cardápio. */
function AdicionaisDoCardapio({ modelo }: Pick<SecaoProps, 'modelo'>) {
  const { cardapio, resultado, executar } = useEditor();
  const { proposta } = cardapio;
  return (
    <>
      {naoMostra(modelo, 'adicional.descricao') && <p className="text-sm text-fraca">O {modelo.manifesto.nome} mostra só o nome e o preço de cada adicional (sem a descrição nem a foto).</p>}
      <TextoDaProposta chave="adicionais.abertura" rotulo="Abertura" valor={proposta.textos['adicionais.abertura'] ?? ''} linhas={3} />
      {adicionaisNoEditor(cardapio, resultado).map((adicional) => {
        const { id, titulo } = adicional;
        const calculado = formatarDinheiro(adicional.calculado);
        return (
          <fieldset key={id} id={idDoCampo(`adicional.${id}`)} className="flex min-w-0 flex-col gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-semibold">{titulo}</legend>
            <CampoLigado
              campo={`adicional.${id}.descricao`}
              rotulo="Descrição"
              valor={proposta.adicionais[id]?.descricao ?? ''}
              linhas={3}
              comando={(valor) => ({ tipo: 'definirAdicionalProposta', secaoId: id, campo: 'descricao', valor })}
            />
            <TextoDaProposta
              calculado
              chave={`adicional.${id}.porPessoa`}
              rotulo="Preço por pessoa"
              valor={proposta.textos[`adicional.${id}.porPessoa`] ?? calculado}
              dica={`Calculado: ${calculado}. Apague o texto para voltar ao calculado.`}
            />
          </fieldset>
        );
      })}
    </>
  );
}

/** O ícone de uma condição que já existe: só para ver (ele é escolhido ao criar a condição). */
function IconeFixo({ condicao, textos }: { condicao: string; textos: Record<string, string> }) {
  const { nome, Icone } = iconeDaCondicao(condicao, textos);
  return (
    <span title={nome} className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted/70 text-primary-forte">
      <Icone className="h-5 w-5" strokeWidth={1.5} aria-hidden />
    </span>
  );
}

/** Condições guardadas (uma por linha): as da Regra 3 marcadas e as escritas pela equipe. */
function lerCondicoes(texto: string) {
  const linhas = texto
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha !== '');
  return {
    marcadas: new Set(linhas.filter((linha) => CONDICOES_PADRAO.includes(linha))),
    daEquipe: linhas.filter((linha) => !CONDICOES_PADRAO.includes(linha)),
  };
}

/**
 * "Sobre nós": abertura e condições. As 8 condições da Regra 3 têm caixinha (só as marcadas entram, na ordem delas);
 * depois vêm as condições escritas pela equipe. A condição nova entra por uma linha só: o texto, o ícone e
 * "Adicionar". O ícone é escolhido ao criar a condição e depois não muda (pedidos de 29/09/2026).
 */
export function SecaoSobreNos({ modelo, dados, onde }: SecaoProps) {
  const { cardapio, executar } = useEditor();
  const { textos } = cardapio.proposta;
  const [nova, setNova] = useState('');
  /** Ícone da condição que está sendo escrita. */
  const [icone, setIcone] = useState('visto');
  const { marcadas, daEquipe } = lerCondicoes(textos['sobreNos.condicoes'] ?? '');
  const icones = iconesEscolhidos(textos[CHAVE_DOS_ICONES]);
  /** Guarda o ícone escolhido de cada condição (só muda o texto quando os ícones mudam). */
  const gravarIcones = (escolhidos: ReadonlyMap<string, string>, proprias: readonly string[]) => {
    const valor = iconesEmTexto(escolhidos, [...CONDICOES_PADRAO, ...proprias]);
    if (valor !== (textos[CHAVE_DOS_ICONES] ?? '')) executar({ tipo: 'definirTextoProposta', chave: CHAVE_DOS_ICONES, valor });
  };

  const gravar = (padrao: ReadonlySet<string>, proprias: readonly string[]) =>
    executar({
      tipo: 'definirTextoProposta',
      chave: 'sobreNos.condicoes',
      valor: [...CONDICOES_PADRAO.filter((condicao) => padrao.has(condicao)), ...proprias].join('\n'),
    });
  const alternar = (condicao: string) => {
    const novas = new Set(marcadas);
    if (novas.has(condicao)) novas.delete(condicao);
    else novas.add(condicao);
    gravar(novas, daEquipe);
  };
  const acrescentar = () => {
    const texto = nova.trim();
    if (texto === '') return;
    // Uma condição da Regra 3 escrita de novo é marcada no lugar dela, sem repetir.
    if (CONDICOES_PADRAO.includes(texto)) gravar(new Set([...marcadas, texto]), daEquipe);
    else {
      gravarIcones(new Map([...icones, [texto, icone]]), [...daEquipe, texto]);
      gravar(marcadas, [...daEquipe, texto]);
    }
    setNova('');
    setIcone('visto');
  };
  const tirar = (posicao: number) => {
    const ficam = daEquipe.filter((_, outra) => outra !== posicao);
    gravarIcones(icones, ficam);
    gravar(marcadas, ficam);
  };
  const doIcone = (id: string) => BIBLIOTECA_DE_ICONES.flatMap((grupo) => grupo.icones).find((um) => um.id === id) ?? iconeDaCondicao('', {});

  return (
    <Secao titulo="Sobre nós" id={idDaSecao('sobreNos')} onde={onde('sobreNos')}>
      <TextoDaProposta chave="sobreNos.texto" rotulo="Abertura" valor={textos['sobreNos.texto'] ?? ''} linhas={4} />
      {/* Clicar numa condição da prévia leva ao grupo (e não a uma caixinha, que o Espaço marcaria). */}
      <fieldset id={idDoCampo('sobreNos.condicoes')} tabIndex={-1} className="flex min-w-0 flex-col">
        <legend className="mb-1 text-sm font-medium text-muted-foreground">Condições</legend>
        <ul className="divide-y divide-border/70">
          {CONDICOES_PADRAO.map((condicao, posicao) => {
            const id = `condicao-da-regra3-${posicao}`;
            return (
              <li key={condicao} className={cn('flex items-center gap-3 py-2 text-sm', !marcadas.has(condicao) && 'text-muted-foreground')}>
                <IconeFixo condicao={condicao} textos={textos} />
                <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer leading-snug">
                  {condicao}
                </label>
                <Checkbox id={id} checked={marcadas.has(condicao)} onCheckedChange={() => alternar(condicao)} />
              </li>
            );
          })}
          {daEquipe.map((condicao, posicao) => (
            <li key={posicao} className="flex items-center gap-3 py-2 text-sm">
              <IconeFixo condicao={condicao} textos={textos} />
              <span className="min-w-0 flex-1 leading-snug">{condicao}</span>
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`Tirar a condição: ${condicao}`} title="Tirar" onClick={() => tirar(posicao)}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center gap-2">
          <Input
            className="min-w-0 flex-1"
            aria-label="Nova condição"
            placeholder="Escreva outra condição"
            value={nova}
            onChange={(evento) => setNova(evento.target.value)}
            onKeyDown={(evento) => {
              if (evento.key === 'Enter') acrescentar();
            }}
          />
          <SeletorDeIcone rotulo="Ícone da nova condição" escolhido={doIcone(icone)} aoEscolher={setIcone} acima />
          <Button variant="outline" className="shrink-0" aria-label="Acrescentar condição" onClick={acrescentar}>
            <Plus className="h-4 w-4" aria-hidden /> Adicionar
          </Button>
        </div>
        <p className="mt-2 text-xs text-fraca">Só as marcadas entram na proposta.</p>
      </fieldset>
      <TextosDoModelo modelo={modelo} dados={dados} pagina="sobreNos" />
    </Secao>
  );
}

/** Onde cada cor dos modelos aparece, para a linha da cor dizer (pelo papel da cor no modelo). */
const ONDE_A_COR_APARECE: Record<string, string> = {
  fundo: 'Fundo das páginas',
  texto: 'Textos das páginas',
  destaque: 'Cor de destaque: faixas, formas e detalhes',
  titulo: 'Títulos das páginas',
  textoSobreDestaque: 'Textos em cima da cor de destaque',
  icone: 'Ícones das páginas',
  icones: 'Ícones das páginas',
  moldura: 'Moldura das fotos',
  tituloCapa: 'Título da capa',
  painel: 'Painel da capa',
  textoCapa: 'Textos da capa',
  momento: 'Títulos principais do cardápio',
  parte: 'Títulos das categorias do cardápio',
  rodape: 'Frase do rodapé das páginas',
};

/**
 * Aba Cores, em dois passos (pedido de 29/09/2026): 1. uma paleta pronta (as do app e as salvas pela equipe), que troca
 * tudo de uma vez; 2. cada cor do modelo, numa linha, com o nome, onde ela aparece e a cor de agora.
 */
export function Cores({ modelo, dados }: SecaoProps) {
  if (modelo.manifesto.cores.length === 0) return <p className="text-sm text-muted-foreground">Este modelo não tem cores para trocar.</p>;
  const mudadas = modelo.manifesto.cores.filter((papel) => (dados.cores[papel.id] ?? papel.padrao) !== papel.padrao).length;
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Paleta pronta" className="cartao px-5 py-4">
        <h2 className="font-titulo text-base font-semibold">1. Escolha uma paleta</h2>
        <p className="mb-3 text-[13px] text-fraca">Troca todas as cores do modelo de uma vez.</p>
        <Paletas modelo={modelo} dados={dados} />
      </section>
      <section aria-label="Cores do modelo" className="cartao px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-titulo text-base font-semibold">2. Ajuste cada cor</h2>
          <span className="text-xs text-fraca">{mudadas === 0 ? 'Todas como no modelo' : `${mudadas} de ${modelo.manifesto.cores.length} mudadas`}</span>
        </div>
        <p className="text-[13px] text-fraca">Clique na bolinha para escolher a cor, ou digite o código. A prévia mostra na hora.</p>
        <ul className="mt-1 divide-y divide-border/70">
          {modelo.manifesto.cores.map((papel) => {
            const onde = ONDE_A_COR_APARECE[papel.id];
            return (
              <CampoDeCor
                key={papel.id}
                papel={papel.id}
                rotulo={papel.rotulo}
                onde={onde !== undefined && onde.toLowerCase() !== papel.rotulo.toLowerCase() ? onde : undefined}
                cor={dados.cores[papel.id] ?? papel.padrao}
                padrao={papel.padrao}
              />
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/**
 * Textos próprios do modelo na última página (o rodapé da carta). O nome, o logo e os contatos do buffet não se editam
 * aqui (pedido de 29/09/2026): são do passo 1.
 */
export function SecaoUltimaPagina({ modelo, dados, onde }: SecaoProps) {
  return (
    <Secao titulo="Última página" id={idDaSecao('contracapa')} onde={onde('contracapa')}>
      <TextosDoModelo modelo={modelo} dados={dados} pagina="contracapa" />
    </Secao>
  );
}
