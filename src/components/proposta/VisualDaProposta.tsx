// O passo "Visual e PDF" da proposta (16/10/2026): o "Layout" e o "Finalizar"
// do gerador de cardápios (src/features/proposta/etapa-layout.tsx,
// etapa-finalizar.tsx, abas.tsx, secoes.tsx, secao-cardapio.tsx, fotos.tsx,
// paletas.tsx e textos.tsx) num passo só, sobre o PropostaVisual do Regra+.
//
//   * sem modelo, a galeria; com modelo, a galeria fica atrás do "Trocar
//     modelo" (trocar guarda o que a equipe já escreveu);
//   * à esquerda as abas "Textos e fotos" (uma página por vez, com as fotos
//     dela, e a página ativa ou não) e "Cores" (paleta e cada cor);
//   * à direita a prévia página a página. Clicar num texto ou foto da prévia
//     abre o campo dele; andar pela prévia escolhe a página aqui.
// As outras seções ficam montadas e escondidas, para o clique na prévia achar
// o campo.
//
// Pedido da dona, 19/10/2026: em cima, "O que vai para o cliente": a proposta
// com o layout ou o resumo do evento (PropostaVisual.documento).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeftRight, Building2, Eye, FileDown, Loader2, Palette, Plus, Printer, Trash2, Type } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Campo, Texto } from '@/components/crm/Campos';
import InfoDica from '@/components/InfoDica';
import { cn } from '@/lib/utils';
import type { ItemDoOrcamento } from '@/lib/precificacao';
import type { PerfilDoBuffet, PropostaVisual, Selo } from '@/lib/proposta-store';
import {
  alternarSelo, definirAdicional, definirCor, escolherDocumento, definirFoto, definirTexto, ligarPagina, mudarMomento, naPosicao, trocarCores,
} from '@/lib/proposta-edicao';
import { adicionaisDaProposta, momentosDoOrcamento } from '@/proposta/montar';
import {
  BIBLIOTECA_DE_ICONES, CHAVE_DOS_ICONES, CONDICOES_PADRAO, IconeDoSelo, NOMES_DOS_SELOS, PALETAS, SELOS,
  descricaoDoModelo, iconeDaCondicao, iconesEmTexto, iconesEscolhidos, paginarCardapio,
  type ApoioDoModelo, type DadosProposta, type LeiauteDoModelo, type ModeloDeProposta, type PaginaDaProposta, type TipoPagina,
} from '@/proposta/nucleo';
import { CampoDeCor, CampoDeFoto, CampoDeTexto, SeletorDeIcone } from './CamposDaProposta';
import { EditorDaProposta, avisoDosAdicionais, idDoCampo } from './editor-da-proposta';
import GaleriaDeModelos from './GaleriaDeModelos';
import { PreviaDaProposta } from './PreviaDaProposta';

export interface VisualDaPropostaProps {
  modelo: ModeloDeProposta | null;
  visual: PropostaVisual;
  onMudar: (visual: PropostaVisual) => void;
  /** A proposta montada com o visual de agora. */
  dados: DadosProposta;
  /** A proposta como ficaria com outro modelo (a galeria). */
  dadosDoModelo: (modeloId: string) => DadosProposta;
  apoio: ApoioDoModelo;
  itens: ItemDoOrcamento[];
  convidados: number;
  perfil: PerfilDoBuffet | null;
  empresaId: string | null;
  podeEditar: boolean;
  onEscolherModelo: (modeloId: string) => void;
  /** Abre o perfil do buffet nas propostas (o orçamento da Regra 3 não tem). */
  onDadosDoBuffet?: () => void;
  onBaixarPdf: () => void;
  /** Por que o PDF não sai agora (null = sai). */
  pdfTravado?: string | null;
  /** Enquanto o PDF é gerado. */
  baixando?: boolean;
  /** Abre a proposta pronta para imprimir (o caminho de antes, se o arquivo não sair). */
  onImprimir?: () => void;
  /** Gera o PDF e mostra numa janela, sem baixar nem registrar (16/10/2026). */
  onVerPdf?: () => void;
  /** Enquanto a prévia é gerada. */
  gerandoPrevia?: boolean;
  /**
   * O resumo do evento como o cliente recebe (o mesmo da aba Resumo), mostrado
   * quando o que vai para o cliente é o resumo (19/10/2026). Os botões do PDF
   * passam a ser os do resumo: quem chama troca o onBaixarPdf e os outros.
   */
  resumo?: ReactNode;
}

/** Nome de cada tipo de página no editor. */
const NOMES: Record<TipoPagina, string> = {
  capa: 'Capa', historia: 'História', saudacao: 'Saudação', evento: 'O evento', cardapio: 'Cardápio',
  investimento: 'Investimento', adicionais: 'Adicionais', sobreNos: 'Sobre nós', contracapa: 'Última página',
};

/** Onde cada cor dos modelos aparece (pelo papel da cor no modelo). */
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

const ROTULOS_DO_EVENTO: Record<string, string> = {
  horario: 'Horário de início', horarioFim: 'Horário final', tipoRecepcao: 'Tipo de recepção', cerimonial: 'Cerimonial',
};

const naoMostra = (modelo: ModeloDeProposta, campo: string) => modelo.manifesto.naoMostra?.includes(campo) ?? false;
const tiposDa = (p: PaginaDaProposta): TipoPagina[] => p.tipos ?? [p.tipo];

/** "Página 3" ou "Páginas 5 a 7": onde as páginas desses tipos estão na prévia. */
const ondeNaPrevia = (paginas: readonly PaginaDaProposta[], ...tipos: TipoPagina[]): string => {
  const posicoes = paginas.flatMap((p, i) => (tiposDa(p).some((t) => tipos.includes(t)) ? [i + 1] : []));
  if (posicoes.length === 0) return '';
  const [primeira, ultima] = [posicoes[0], posicoes[posicoes.length - 1]];
  return primeira === ultima ? `Página ${primeira}` : `Páginas ${primeira} a ${ultima}`;
};

/** Título pequeno em maiúsculas, como os blocos do orçamento. */
const Sobretitulo = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn('text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground', className)}>{children}</p>
);

export default function VisualDaProposta(props: VisualDaPropostaProps) {
  const { modelo, visual, onMudar, dados, apoio, podeEditar, empresaId } = props;
  const [trocando, setTrocando] = useState(false);
  const contexto = useMemo(() => ({ empresaId, urlDaFoto: apoio.urlDaFoto, podeEditar }), [empresaId, apoio, podeEditar]);

  const escolher = (id: string) => { props.onEscolherModelo(id); setTrocando(false); };
  const ocupado = !!props.baixando || !!props.gerandoPrevia;
  // Pedido da dona, 19/10/2026: "escolher o modelo de layout que ele vai usar
  // ou se vai usar o resumido". Com o resumo, os botões do PDF são os do
  // resumo e a área mostra o resumo como o cliente recebe; o modelo escolhido
  // fica guardado para quando voltar à proposta com layout.
  const comResumo = visual.documento === 'resumo';
  const comPdf = comResumo || !!modelo;
  const escolhaDoDocumento = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground">
        O que vai para o cliente
        <InfoDica compacto rotulo="Sobre o que vai para o cliente">
          A proposta com o layout do modelo escolhido ou o resumo do evento, o mesmo da aba Resumo. Baixar PDF, Ver o PDF e
          Imprimir seguem esta escolha. Trocar não apaga o que já foi escrito no modelo.
        </InfoDica>
      </span>
      <div role="radiogroup" aria-label="O que vai para o cliente" className="inline-flex rounded border border-border p-0.5">
        {([['modelo', 'Proposta com layout'], ['resumo', 'Resumo do evento']] as const).map(([valor, rotulo]) => {
          const marcado = (valor === 'resumo') === comResumo;
          return (
            <button key={valor} type="button" role="radio" aria-checked={marcado} disabled={!podeEditar}
              onClick={() => { if (!marcado) { onMudar(escolherDocumento(visual, valor)); setTrocando(false); } }}
              className={cn('h-7 rounded-sm px-3 text-[12.5px] transition-colors disabled:cursor-not-allowed',
                marcado ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted disabled:hover:bg-transparent')}>
              {rotulo}
            </button>
          );
        })}
      </div>
    </div>
  );
  const cabecalho = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex min-w-0 items-center gap-1.5">
        {comResumo ? (
          <>
            <Sobretitulo>Resumo do evento</Sobretitulo>
            <InfoDica compacto rotulo="Sobre o resumo">
              O resumo completo do evento, como o cliente recebe no PDF: o buffet, o evento, o cardápio, os adicionais, os
              valores e as condições.
            </InfoDica>
          </>
        ) : (
          <>
            <Sobretitulo>{modelo ? modelo.manifesto.nome : 'Escolha o modelo'}</Sobretitulo>
            {modelo
              ? <span className="truncate text-[12px] text-muted-foreground">{modelo.manifesto.descricao}</span>
              : <InfoDica compacto rotulo="Sobre os modelos">Cada modelo mostra a capa e uma página de cardápio com o cardápio deste orçamento. Dá para trocar depois sem perder o que já foi escrito.</InfoDica>}
          </>
        )}
      </span>
      <span className="ml-auto flex flex-wrap items-center gap-1.5">
        {!comResumo && modelo && podeEditar && (
          <Button variant="outline" size="sm" className="h-8" onClick={() => setTrocando((t) => !t)} aria-expanded={trocando}>
            <ArrowLeftRight className="h-3.5 w-3.5" /> {trocando ? 'Voltar ao editor' : 'Trocar modelo'}
          </Button>
        )}
        {props.onDadosDoBuffet && (
          <Button variant="outline" size="sm" className="h-8" onClick={props.onDadosDoBuffet} title="Nome, contatos, logo e os textos de sempre do buffet">
            <Building2 className="h-3.5 w-3.5" /> Dados do buffet
          </Button>
        )}
        {comPdf && props.onImprimir && (
          <Button variant="outline" size="sm" className="h-8" onClick={props.onImprimir} disabled={!!props.pdfTravado || ocupado}
            title={props.pdfTravado ?? (comResumo ? 'Abre o resumo pronto para imprimir' : 'Abre a proposta pronta para imprimir')}>
            <Printer className="h-3.5 w-3.5" /> Imprimir
          </Button>
        )}
        {comPdf && props.onVerPdf && (
          <Button variant="outline" size="sm" className="h-8" onClick={props.onVerPdf} disabled={!!props.pdfTravado || ocupado}
            title={props.pdfTravado ?? 'Mostra o PDF antes de baixar, sem registrar nada'}>
            {props.gerandoPrevia ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
            {props.gerandoPrevia ? 'Gerando a prévia…' : 'Ver o PDF'}
          </Button>
        )}
        {comPdf && (
          <Button size="sm" className="h-8" onClick={props.onBaixarPdf} disabled={!!props.pdfTravado || ocupado}
            title={props.pdfTravado ?? `Baixa ${comResumo ? 'o resumo' : 'a proposta'} em PDF e registra no histórico`}>
            {props.baixando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            {props.baixando ? 'Gerando…' : 'Baixar PDF'}
          </Button>
        )}
      </span>
    </div>
  );

  return (
    <EditorDaProposta.Provider value={contexto}>
      <div className="space-y-3">
        {escolhaDoDocumento}
        {cabecalho}
        {comResumo ? (
          <div className="overflow-x-auto rounded bg-muted/40 p-2 sm:p-4">{props.resumo}</div>
        ) : (!modelo || trocando) ? (
          <GaleriaDeModelos escolhido={visual.modelo_id} dadosDoModelo={props.dadosDoModelo} apoio={apoio}
            onEscolher={escolher} podeEditar={podeEditar} />
        ) : (
          <Editor {...props} modelo={modelo} onMudar={onMudar} />
        )}
      </div>
    </EditorDaProposta.Provider>
  );
}

// ── O editor do modelo escolhido ────────────────────────────────────────────

type Aba = 'textos' | 'cores';

function Editor(props: VisualDaPropostaProps & { modelo: ModeloDeProposta }) {
  const { modelo, dados, apoio, visual, onMudar } = props;
  const paginas = useMemo(() => modelo.paginas(dados, apoio), [modelo, dados, apoio]);
  const [aba, setAba] = useState<Aba>('textos');
  const [secao, setSecao] = useState<TipoPagina>('capa');
  const [momentoId, setMomentoId] = useState<string | null>(null);
  // A página da prévia fica a mesma quando outras entram ou saem; se ela sair, o mesmo lugar.
  const [escolhida, setEscolhida] = useState({ chave: '', posicao: 0 });
  const pelaChave = paginas.findIndex((p) => p.chave === escolhida.chave);
  const atual = Math.max(0, pelaChave >= 0 ? pelaChave : Math.min(escolhida.posicao, paginas.length - 1));
  const paginaDaPrevia = paginas[atual];
  const mostrar = (posicao: number) => { if (paginas[posicao]) setEscolhida({ chave: paginas[posicao].chave, posicao }); };
  // Andar pela prévia escolhe aqui a página dela (quando ela tem seção).
  const irPara = (posicao: number) => {
    mostrar(posicao);
    const tipo = paginas[posicao] ? tiposDa(paginas[posicao])[0] : null;
    if (tipo && secoes.some((s) => s.tipo === tipo)) setSecao(tipo);
  };
  // Escolher a página na lista mostra a primeira página dela na prévia.
  const verPaginaDe = (tipo: TipoPagina) => {
    setSecao(tipo);
    const posicao = paginas.findIndex((p) => tiposDa(p).includes(tipo));
    if (posicao >= 0) mostrar(posicao);
  };

  // O campo clicado na prévia: abre a aba, a seção e o título dele e põe o cursor nele.
  const [alvo, setAlvo] = useState<string | null>(null);
  const irParaCampo = (campo: string) => {
    for (let nome = campo; nome !== ''; nome = nome.includes('.') ? nome.slice(0, nome.lastIndexOf('.')) : '') {
      const el = document.getElementById(idDoCampo(nome));
      if (!el) continue;
      const comAba = el.closest<HTMLElement>('[data-aba]')?.dataset.aba as Aba | undefined;
      const comSecao = el.closest<HTMLElement>('[data-secao]')?.dataset.secao as TipoPagina | undefined;
      const comTitulo = el.closest<HTMLElement>('[data-titulo]')?.dataset.titulo;
      if (comAba) setAba(comAba);
      if (comSecao) setSecao(comSecao);
      if (comTitulo) setMomentoId(comTitulo);
      setAlvo(nome);
      return;
    }
  };
  useEffect(() => {
    if (!alvo) return;
    const el = document.getElementById(idDoCampo(alvo));
    setAlvo(null);
    if (!el) return;
    el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    const foco = el.matches('input, textarea, button, [tabindex]') ? el : el.querySelector<HTMLElement>('input, textarea, button');
    foco?.focus({ preventScroll: true });
  }, [alvo]);

  const { manifesto } = modelo;
  const adicionais = adicionaisDaProposta(visual, props.convidados);
  const fotosDaPagina = (tipo: TipoPagina) => manifesto.fotos.filter((f) => f.pagina === tipo);
  const temTextosEm = (pagina: string) => (manifesto.textos ?? []).some((t) => t.pagina === pagina);
  const secoes: { tipo: TipoPagina; tem: boolean }[] = [
    { tipo: 'capa', tem: true },
    { tipo: 'historia', tem: manifesto.opcionais.includes('historia') },
    { tipo: 'saudacao', tem: manifesto.opcionais.includes('saudacao') },
    { tipo: 'evento', tem: manifesto.opcionais.includes('evento') || fotosDaPagina('evento').length > 0 },
    { tipo: 'cardapio', tem: true },
    { tipo: 'investimento', tem: true },
    { tipo: 'adicionais', tem: manifesto.adicionaisQueCabem !== 0 && adicionais.length > 0 },
    { tipo: 'sobreNos', tem: true },
    { tipo: 'contracapa', tem: temTextosEm('contracapa') || fotosDaPagina('contracapa').length > 0 },
  ].filter((s) => s.tem) as { tipo: TipoPagina; tem: boolean }[];
  const secaoAtual = secoes.some((s) => s.tipo === secao) ? secao : 'capa';
  const desligada = (tipo: string) => (manifesto.opcionais as string[]).includes(tipo) && visual.paginas_desligadas.includes(tipo);

  // Fotos do próprio modelo: aparecem enquanto a equipe não envia a dela.
  const padroes = useMemo(() => modelo.fotosDoModelo?.(dados) ?? {}, [modelo, dados]);
  const texto = (chave: string) => dados.textos[chave] ?? '';
  const mudarTexto = (chave: string) => (valor: string | null) => onMudar(definirTexto(visual, chave, valor));

  const comum: SecaoComum = {
    modelo, visual, onMudar, padroes, desligada,
    onde: (...tipos) => ondeNaPrevia(paginas, ...tipos),
  };
  // Funções e não componentes: um componente criado a cada render remontaria
  // os campos e o cursor sairia do texto a cada tecla.
  const fotosDe = (tipo: TipoPagina) => <FotosDoModelo {...comum} espacos={fotosDaPagina(tipo)} />;
  const textosDoModelo = (pagina: 'investimento' | 'sobreNos' | 'contracapa') =>
    (manifesto.textos ?? []).filter((t) => t.pagina === pagina).map((t) => (
      <CampoDeTexto key={t.chave} campo={t.chave} rotulo={t.rotulo} valor={texto(t.chave)} linhas={t.linhas} onMudar={mudarTexto(t.chave)} />
    ));

  const avisos = [avisoDosAdicionais(modelo, dados), ...(modelo.avisos?.(dados) ?? [])].filter((a): a is string => !!a);

  const telaDeTextos = (
    <>
      <nav aria-label="Páginas dos textos" className="flex flex-wrap gap-1">
        {secoes.map(({ tipo }) => (
          <button key={tipo} type="button" aria-current={tipo === secaoAtual ? 'true' : undefined}
            title={desligada(tipo) ? 'Página desativada: não aparece nesta proposta' : undefined}
            onClick={() => verPaginaDe(tipo)}
            className={cn('rounded-full border px-2.5 py-0.5 text-[12.5px] transition-colors',
              tipo === secaoAtual ? 'border-primary bg-primary font-medium text-primary-foreground' : 'border-border bg-card hover:bg-muted',
              desligada(tipo) && 'line-through opacity-70')}>
            {NOMES[tipo]}
          </button>
        ))}
      </nav>
      <Secao {...comum} tipo="capa" aberta={secaoAtual === 'capa'}>
        {manifesto.fraseNaCapa && <CampoDeTexto campo="capa.frase" rotulo="Frase" valor={dados.capa.frase} linhas={2} onMudar={mudarTexto('capa.frase')} />}
        {fotosDe('capa')}
      </Secao>
      {manifesto.opcionais.includes('historia') && (
        <Secao {...comum} tipo="historia" aberta={secaoAtual === 'historia'}>
          <CampoDeTexto campo="historia" rotulo="Texto" valor={texto('historia')} linhas={6} onMudar={mudarTexto('historia')}
            dica="Como o buffet começou e o que ele valoriza. Vazio, vale o texto do perfil do buffet." />
          {fotosDe('historia')}
        </Secao>
      )}
      {manifesto.opcionais.includes('saudacao') && (
        <Secao {...comum} tipo="saudacao" aberta={secaoAtual === 'saudacao'}>
          <CampoDeTexto campo="saudacao" rotulo="Texto" valor={texto('saudacao')} linhas={7} onMudar={mudarTexto('saudacao')}
            dica="{cliente} vira o nome do cliente na proposta." />
          {fotosDe('saudacao')}
        </Secao>
      )}
      {secoes.some((s) => s.tipo === 'evento') && (
        <Secao {...comum} tipo="evento" aberta={secaoAtual === 'evento'}>
          <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            Dados do evento <InfoDica compacto rotulo="Sobre os dados do evento">O cliente, a data e os convidados ficam na aba Orçamento; os horários e o local, na aba Evento.</InfoDica>
          </p>
          {Object.keys(ROTULOS_DO_EVENTO).some((c) => naoMostra(modelo, `evento.${c}`)) && (
            <p className="text-[12px] text-muted-foreground">
              O {manifesto.nome} não mostra: {Object.entries(ROTULOS_DO_EVENTO).filter(([c]) => naoMostra(modelo, `evento.${c}`)).map(([, r]) => r.toLowerCase()).join(', ')}.
            </p>
          )}
          {fotosDe('evento')}
        </Secao>
      )}
      <Secao {...comum} tipo="cardapio" aberta={secaoAtual === 'cardapio'}
        ondeProprio={paginaDaPrevia?.tipo === 'cardapio' && paginaDaPrevia.titulos ? `Página ${atual + 1}` : undefined}>
        <SecaoCardapio {...comum} dados={dados} itens={props.itens} paginaDaPrevia={paginaDaPrevia}
          escolhido={momentoId} onEscolher={setMomentoId} />
      </Secao>
      <Secao {...comum} tipo="investimento" aberta={secaoAtual === 'investimento'}>
        <CampoDeTexto campo="investimento.formaPagamento" rotulo="Forma de pagamento" valor={dados.investimento.formaPagamento} linhas={3}
          onMudar={mudarTexto('investimento.formaPagamento')} placeholder="Ex.: 30% na assinatura e o restante até 10 dias antes do evento" />
        <CampoDeTexto campo="investimento.validade" rotulo="Validade" valor={dados.investimento.validade} onMudar={mudarTexto('investimento.validade')} />
        {textosDoModelo('investimento')}
        {fotosDe('investimento')}
      </Secao>
      {secoes.some((s) => s.tipo === 'adicionais') && (
        <Secao {...comum} tipo="adicionais" aberta={secaoAtual === 'adicionais'} ondeProprio={ondeNaPrevia(paginas, 'adicionais') || ondeNaPrevia(paginas, 'investimento')}>
          {naoMostra(modelo, 'adicional.descricao') && (
            <p className="text-[12px] text-muted-foreground">O {manifesto.nome} mostra só o nome e o preço de cada adicional.</p>
          )}
          <CampoDeTexto campo="adicionais.abertura" rotulo="Abertura" valor={texto('adicionais.abertura')} linhas={3} onMudar={mudarTexto('adicionais.abertura')} />
          {adicionais.map(({ adicional }) => {
            const naProposta = dados.adicionais?.itens.find((a) => a.id === adicional.id);
            return (
              <fieldset key={adicional.id} id={idDoCampo(`adicional.${adicional.id}`)} className="flex min-w-0 flex-col gap-2 rounded-md border border-border/70 p-2.5">
                <legend className="px-1 text-[12.5px] font-semibold">{adicional.nome}</legend>
                {!naoMostra(modelo, 'adicional.descricao') && (
                  <CampoDeTexto campo={`adicional.${adicional.id}.descricao`} rotulo="Descrição" linhas={2}
                    valor={visual.adicionais[adicional.id]?.descricao ?? naProposta?.descricao ?? ''}
                    onMudar={(v) => onMudar(definirAdicional(visual, adicional.id, 'descricao', v))} />
                )}
                {!naoMostra(modelo, 'adicional.foto') && (
                  <CampoDeFoto campo={`adicional.${adicional.id}.foto`} rotulo="Foto" prefixo="adicional"
                    arquivo={visual.adicionais[adicional.id]?.foto ?? null} padrao={padroes[`adicional.${adicional.id}.foto`]}
                    onMudar={(a) => onMudar(definirAdicional(visual, adicional.id, 'foto', a))} />
                )}
              </fieldset>
            );
          })}
          {fotosDe('adicionais')}
        </Secao>
      )}
      <Secao {...comum} tipo="sobreNos" aberta={secaoAtual === 'sobreNos'}>
        <CampoDeTexto campo="sobreNos.texto" rotulo="Abertura" valor={texto('sobreNos.texto')} linhas={4} onMudar={mudarTexto('sobreNos.texto')} />
        <Condicoes textos={dados.textos} onTexto={(chave, valor) => onMudar(definirTexto(visual, chave, valor))}
          onDois={(a, b) => onMudar(definirTexto(definirTexto(visual, a[0], a[1]), b[0], b[1]))} />
        {textosDoModelo('sobreNos')}
        {fotosDe('sobreNos')}
      </Secao>
      {secoes.some((s) => s.tipo === 'contracapa') && (
        <Secao {...comum} tipo="contracapa" aberta={secaoAtual === 'contracapa'}>
          {textosDoModelo('contracapa')}
          {fotosDe('contracapa')}
        </Secao>
      )}
    </>
  );

  const abas: { id: Aba; nome: string; icone: typeof Type; conteudo: ReactNode }[] = [
    { id: 'textos', nome: 'Textos e fotos', icone: Type, conteudo: telaDeTextos },
    { id: 'cores', nome: 'Cores', icone: Palette, conteudo: <Cores modelo={modelo} visual={visual} onMudar={onMudar} /> },
  ];

  return (
    <div className="space-y-3">
      {avisos.map((a) => (
        <p key={a} className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px] text-warning">{a}</p>
      ))}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-3">
          <div role="tablist" aria-label="Partes da proposta" className="flex gap-1 border-b border-border/80">
            {abas.map((a) => (
              <button key={a.id} type="button" role="tab" id={`aba-${a.id}`} aria-selected={a.id === aba} aria-controls={`painel-${a.id}`}
                onClick={() => setAba(a.id)}
                className={cn('-mb-px flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-[13px] font-medium transition-colors',
                  a.id === aba ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                <a.icone className="h-3.5 w-3.5" aria-hidden /> {a.nome}
              </button>
            ))}
          </div>
          {abas.map((a) => (
            <div key={a.id} role="tabpanel" id={`painel-${a.id}`} aria-labelledby={`aba-${a.id}`} data-aba={a.id}
              hidden={a.id !== aba} className={cn('flex-col gap-3', a.id === aba ? 'flex' : 'hidden')}>
              {a.conteudo}
            </div>
          ))}
        </div>
        <div className="min-w-0 rounded-md border border-border/80 bg-muted/60 p-3 lg:sticky lg:top-16">
          <PreviaDaProposta modelo={modelo} dados={dados} paginas={paginas} atual={atual} irPara={irPara} aoClicarNoCampo={irParaCampo} />
        </div>
      </div>
    </div>
  );
}

// ── Seções ──────────────────────────────────────────────────────────────────

interface SecaoComum {
  modelo: ModeloDeProposta;
  visual: PropostaVisual;
  onMudar: (v: PropostaVisual) => void;
  /** Foto do modelo por campo ("foto.capa", "momento.x.foto.0"). */
  padroes: Record<string, string>;
  desligada: (tipo: string) => boolean;
  onde: (...tipos: TipoPagina[]) => string;
}

/** A seção de uma página: o nome, onde ela está na prévia e, se o modelo deixa, a página ativa ou não. */
function Secao({ tipo, aberta, ondeProprio, children, modelo, visual, onMudar, desligada, onde }: SecaoComum & {
  tipo: TipoPagina;
  aberta: boolean;
  ondeProprio?: string;
  children: ReactNode;
}) {
  const podeDesativar = (modelo.manifesto.opcionais as string[]).includes(tipo);
  const fora = desligada(tipo);
  const local = ondeProprio ?? onde(tipo);
  return (
    <section id={`secao-${tipo}`} data-secao={tipo} aria-label={NOMES[tipo]} hidden={!aberta}
      className={cn('rounded-md border border-border/70', !aberta && 'hidden')}>
      <h3 className="flex flex-wrap items-center gap-2 border-b border-border/70 px-3 py-2 text-[13px] font-semibold">
        {NOMES[tipo]}
        {local && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">{local}</span>}
        {fora && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">Desativada</span>}
        {podeDesativar && (
          <EditorDaProposta.Consumer>
            {({ podeEditar }) => (
              <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[12.5px] font-normal">
                <Checkbox checked={!fora} disabled={!podeEditar} onCheckedChange={(m) => onMudar(ligarPagina(visual, tipo, m === true))} />
                Página ativa
                <InfoDica compacto rotulo="Sobre a página ativa">Desativada, a página não entra nesta proposta. Os textos e as fotos dela ficam guardados para quando ela voltar.</InfoDica>
              </label>
            )}
          </EditorDaProposta.Consumer>
        )}
      </h3>
      <div className="flex flex-col gap-3 p-3">{children}</div>
    </section>
  );
}

/** Os espaços de foto do modelo numa página. */
function FotosDoModelo({ espacos, visual, onMudar, padroes }: SecaoComum & { espacos: { id: string; rotulo: string }[] }) {
  if (espacos.length === 0) return null;
  const enviadas = espacos.filter((e) => visual.fotos[e.id]).length;
  return (
    <div className="border-t border-border/70 pt-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <Sobretitulo>Fotos</Sobretitulo>
        <span className="text-[11.5px] text-muted-foreground">{enviadas} de {espacos.length} enviadas</span>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
        {espacos.map((e) => (
          <CampoDeFoto key={e.id} campo={`foto.${e.id}`} rotulo={e.rotulo} prefixo={e.id}
            arquivo={visual.fotos[e.id] ?? null} padrao={padroes[`foto.${e.id}`]}
            onMudar={(a) => onMudar(definirFoto(visual, e.id, a))} />
        ))}
      </div>
    </div>
  );
}

/**
 * Cardápio da proposta: a lista dos títulos (um por serviço do orçamento) e,
 * embaixo, só o título escolhido: os textos dele, as fotos do leiaute em que
 * ele cai e os selos de cada prato. Com a prévia numa página de cardápio, só
 * os títulos dessa página.
 */
function SecaoCardapio(props: SecaoComum & {
  dados: DadosProposta;
  itens: ItemDoOrcamento[];
  paginaDaPrevia: PaginaDaProposta | undefined;
  escolhido: string | null;
  onEscolher: (id: string) => void;
}) {
  const { modelo, visual, onMudar, dados, itens, paginaDaPrevia } = props;
  const momentos = momentosDoOrcamento(itens, visual);
  // O leiaute em que cada título começa (diz se as fotos têm legenda) e quantas fotos ele mostra.
  const leiautes = useMemo(() => {
    const porMomento = new Map<string, { leiaute: LeiauteDoModelo; fotos: number }>();
    if (modelo.manifesto.cardapio.length === 0) return porMomento;
    for (const pagina of paginarCardapio(dados.momentos, modelo.manifesto.cardapio)) {
      const leiaute = modelo.manifesto.cardapio.find((l) => l.id === pagina.leiaute);
      if (!leiaute) continue;
      for (const vaga of pagina.vagas) {
        const doMomento = porMomento.get(vaga.momento.id);
        if (!vaga.continuacao) porMomento.set(vaga.momento.id, { leiaute, fotos: leiaute.fotos });
        else if (doMomento && modelo.manifesto.fotosNaContinuacao) doMomento.fotos += leiaute.fotos;
      }
    }
    return porMomento;
  }, [dados.momentos, modelo]);

  if (momentos.length === 0) {
    return <p className="text-[12.5px] text-muted-foreground">O orçamento ainda não tem pratos.</p>;
  }
  const daPagina = paginaDaPrevia?.tipo === 'cardapio' ? paginaDaPrevia.titulos : undefined;
  const visiveis = daPagina ? momentos.filter((m) => daPagina.some((t) => t.momentoId === m.id)) : momentos;
  const lista = visiveis.length ? visiveis : momentos;
  const atual = lista.find((m) => m.id === props.escolhido) ?? lista[0];
  const receitas = new Set(itens.map((i) => i.receita_id).filter(Boolean));
  const mudar = (id: string, patch: Partial<typeof atual>) => onMudar(mudarMomento(visual, itens, id, (m) => ({ ...m, ...patch })));

  return (
    <>
      <div>
        <Sobretitulo className="mb-1.5">{daPagina ? 'Títulos desta página' : 'Títulos do cardápio'}</Sobretitulo>
        <nav aria-label="Títulos do cardápio" className="flex flex-wrap gap-1">
          {lista.map((m) => (
            <button key={m.id} type="button" aria-current={m.id === atual.id ? 'true' : undefined} onClick={() => props.onEscolher(m.id)}
              className={cn('rounded border px-2.5 py-1 text-[12.5px] transition-colors',
                m.id === atual.id ? 'border-primary bg-primary/10 font-medium text-foreground' : 'border-border bg-card hover:bg-muted')}>
              {m.titulo || 'Sem título'}
            </button>
          ))}
        </nav>
      </div>
      {momentos.map((m) => {
        const aberto = m.id === atual.id;
        const textoDoModelo = descricaoDoModelo(m.titulo);
        const doMomento = leiautes.get(m.id);
        const naProposta = dados.momentos.find((x) => x.id === m.id);
        const campo = (nome: string) => `momento.${m.id}.${nome}`;
        return (
          <div key={m.id} id={idDoCampo(`momento.${m.id}`)} role="group" aria-label={m.titulo} data-titulo={m.id}
            hidden={!aberto} className={cn('min-w-0 flex-col gap-3', aberto ? 'flex' : 'hidden')}>
            <EditorDaProposta.Consumer>
              {({ podeEditar }) => (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo label="Título">
                      <Texto id={idDoCampo(campo('titulo'))} value={m.titulo} disabled={!podeEditar} onChange={(e) => mudar(m.id, { titulo: e.target.value })} />
                    </Campo>
                    <Campo label="Frase de destaque">
                      <Texto id={idDoCampo(campo('chamada'))} value={m.chamada} disabled={!podeEditar} onChange={(e) => mudar(m.id, { chamada: e.target.value })} />
                    </Campo>
                    <Campo label="Horário">
                      <Texto id={idDoCampo(campo('horario'))} value={m.horario} disabled={!podeEditar} placeholder="Ex.: das 20h às 22h" onChange={(e) => mudar(m.id, { horario: e.target.value })} />
                    </Campo>
                    <Campo label="Observação">
                      <Texto id={idDoCampo(campo('observacao'))} value={m.observacao} disabled={!podeEditar} onChange={(e) => mudar(m.id, { observacao: e.target.value })} />
                    </Campo>
                  </div>
                  <CampoDeTexto campo={campo('descricao')} rotulo="Descrição" valor={m.descricao} linhas={3}
                    placeholder={textoDoModelo ?? undefined}
                    dica={textoDoModelo !== null && m.descricao === '' ? 'Sem texto aqui, a página mostra o texto do modelo.' : undefined}
                    onMudar={(v) => mudar(m.id, { descricao: v ?? '' })} />
                  {textoDoModelo !== null && textoDoModelo !== m.descricao && podeEditar && (
                    <button type="button" className="-mt-2 self-start text-[12px] font-medium text-primary hover:underline"
                      onClick={() => mudar(m.id, { descricao: textoDoModelo })}>
                      Usar o texto do modelo
                    </button>
                  )}
                  {modelo.manifesto.cardapio.length > 0 && (
                    <label className="flex cursor-pointer items-center gap-2 text-[12.5px]">
                      <Checkbox checked={m.paginaPropria} disabled={!podeEditar} onCheckedChange={(v) => mudar(m.id, { paginaPropria: v === true })} />
                      Página própria
                      <InfoDica compacto rotulo="Sobre a página própria">O título fica sozinho numa página (e nas que continuam).</InfoDica>
                    </label>
                  )}
                  {doMomento && doMomento.fotos > 0 && (
                    <div className="border-t border-border/70 pt-3">
                      <Sobretitulo className="mb-2">Fotos</Sobretitulo>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
                        {Array.from({ length: doMomento.fotos }, (_, posicao) => (
                          <div key={posicao} className="flex min-w-0 flex-col gap-1.5">
                            <CampoDeFoto campo={campo(`foto.${posicao}`)} prefixo="momento"
                              rotulo={doMomento.fotos > 1 ? `Foto ${posicao + 1}` : 'Foto'}
                              arquivo={m.fotos[posicao] || null} padrao={props.padroes[campo(`foto.${posicao}`)]}
                              onMudar={(a) => mudar(m.id, { fotos: naPosicao(m.fotos, posicao, a ?? '') })} />
                            {doMomento.leiaute.legendas && (
                              <Texto id={idDoCampo(campo(`legenda.${posicao}`))} aria-label={`Legenda da foto ${posicao + 1}`} placeholder="Legenda"
                                value={m.legendas[posicao] ?? ''} disabled={!podeEditar}
                                onChange={(e) => mudar(m.id, { legendas: naPosicao(m.legendas, posicao, e.target.value) })} />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="border-t border-border/70 pt-3">
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <Sobretitulo>Pratos e selos</Sobretitulo>
                      <InfoDica compacto rotulo="Sobre os selos">Os ícones ao lado do nome do prato na proposta: veggie, sem glúten, zero lactose e favorito.</InfoDica>
                    </div>
                    {(naProposta?.partes ?? []).map((parte) => (
                      <div key={parte.id} className="mb-2">
                        <p className="text-[12px] font-semibold text-muted-foreground">{parte.titulo}</p>
                        <ul className="divide-y divide-border/60">
                          {parte.itens.map((item) => (
                            <li key={item.id} id={idDoCampo(`item.${item.id}`)} className="flex items-center gap-2 py-1">
                              <span className="min-w-0 flex-1 truncate text-[12.5px]">{item.nome}</span>
                              {receitas.has(item.id) && SELOS.map((selo) => (
                                <BotaoDoSelo key={selo} selo={selo} ligado={item.selos.includes(selo)} desligado={!podeEditar}
                                  rotulo={`${NOMES_DOS_SELOS[selo]}: ${item.nome}`}
                                  onClick={() => onMudar(alternarSelo(visual, item.id, selo))} />
                              ))}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </EditorDaProposta.Consumer>
          </div>
        );
      })}
    </>
  );
}

function BotaoDoSelo({ selo, ligado, onClick, rotulo, desligado }: { selo: Selo; ligado: boolean; onClick: () => void; rotulo: string; desligado: boolean }) {
  return (
    <button type="button" aria-pressed={ligado} aria-label={rotulo} title={NOMES_DOS_SELOS[selo]} disabled={desligado} onClick={onClick}
      className={cn('grid h-7 w-7 shrink-0 place-items-center rounded border transition-colors disabled:cursor-default',
        ligado ? 'border-primary bg-primary/10 text-primary' : 'border-transparent text-muted-foreground/60 hover:border-input hover:text-foreground')}>
      <IconeDoSelo selo={selo} tamanho="15px" />
    </button>
  );
}

/** Condições guardadas (uma por linha): as da Regra 3 marcadas e as escritas pela equipe. */
function lerCondicoes(texto: string) {
  const linhas = texto.split('\n').map((l) => l.trim()).filter((l) => l !== '');
  return {
    marcadas: new Set(linhas.filter((l) => CONDICOES_PADRAO.includes(l))),
    daEquipe: linhas.filter((l) => !CONDICOES_PADRAO.includes(l)),
  };
}

/**
 * As condições de "Sobre nós": as 8 de sempre com caixinha (só as marcadas
 * entram, na ordem delas) e as escritas pela equipe, cada uma com o ícone
 * escolhido ao criar.
 */
function Condicoes({ textos, onTexto, onDois }: {
  textos: Readonly<Record<string, string>>;
  onTexto: (chave: string, valor: string) => void;
  /** Duas mudanças de uma vez (as condições e os ícones delas). */
  onDois: (a: [string, string], b: [string, string]) => void;
}) {
  const [nova, setNova] = useState('');
  const [icone, setIcone] = useState('visto');
  const { marcadas, daEquipe } = lerCondicoes(textos['sobreNos.condicoes'] ?? '');
  const icones = iconesEscolhidos(textos[CHAVE_DOS_ICONES]);
  const juntar = (padrao: ReadonlySet<string>, proprias: readonly string[]) =>
    [...CONDICOES_PADRAO.filter((c) => padrao.has(c)), ...proprias].join('\n');
  const doIcone = (id: string) => BIBLIOTECA_DE_ICONES.flatMap((g) => g.icones).find((i) => i.id === id) ?? iconeDaCondicao('', {});
  const alternar = (c: string) => {
    const novas = new Set(marcadas);
    if (novas.has(c)) novas.delete(c); else novas.add(c);
    onTexto('sobreNos.condicoes', juntar(novas, daEquipe));
  };
  const acrescentar = () => {
    const t = nova.trim();
    if (!t) return;
    // Uma das 8 escrita de novo é marcada no lugar dela, sem repetir.
    if (CONDICOES_PADRAO.includes(t)) onTexto('sobreNos.condicoes', juntar(new Set([...marcadas, t]), daEquipe));
    else {
      const proprias = [...daEquipe, t];
      onDois(['sobreNos.condicoes', juntar(marcadas, proprias)],
        [CHAVE_DOS_ICONES, iconesEmTexto(new Map([...icones, [t, icone]]), [...CONDICOES_PADRAO, ...proprias])]);
    }
    setNova('');
    setIcone('visto');
  };
  const tirar = (posicao: number) => {
    const ficam = daEquipe.filter((_, i) => i !== posicao);
    onDois(['sobreNos.condicoes', juntar(marcadas, ficam)], [CHAVE_DOS_ICONES, iconesEmTexto(icones, [...CONDICOES_PADRAO, ...ficam])]);
  };
  const IconeFixo = ({ condicao }: { condicao: string }) => {
    const { nome, Icone } = iconeDaCondicao(condicao, textos as Record<string, string>);
    return <span title={nome} className="grid h-7 w-7 shrink-0 place-items-center rounded bg-muted/70 text-primary"><Icone className="h-4 w-4" strokeWidth={1.5} aria-hidden /></span>;
  };
  return (
    <EditorDaProposta.Consumer>
      {({ podeEditar }) => (
        <fieldset id={idDoCampo('sobreNos.condicoes')} tabIndex={-1} className="flex min-w-0 flex-col">
          <legend className="mb-1 flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
            Condições <InfoDica compacto rotulo="Sobre as condições">Só as marcadas entram na proposta.</InfoDica>
          </legend>
          <ul className="divide-y divide-border/70">
            {CONDICOES_PADRAO.map((c, i) => (
              <li key={c} className={cn('flex items-center gap-2 py-1.5 text-[12.5px]', !marcadas.has(c) && 'text-muted-foreground')}>
                <IconeFixo condicao={c} />
                <label htmlFor={`condicao-${i}`} className="min-w-0 flex-1 cursor-pointer leading-snug">{c}</label>
                <Checkbox id={`condicao-${i}`} checked={marcadas.has(c)} disabled={!podeEditar} onCheckedChange={() => alternar(c)} />
              </li>
            ))}
            {daEquipe.map((c, i) => (
              <li key={`${i}-${c}`} className="flex items-center gap-2 py-1.5 text-[12.5px]">
                <IconeFixo condicao={c} />
                <span className="min-w-0 flex-1 leading-snug">{c}</span>
                {podeEditar && (
                  <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`Tirar a condição: ${c}`} title="Tirar" onClick={() => tirar(i)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {podeEditar && (
            <div className="mt-2 flex items-center gap-1.5">
              <Texto className="min-w-0 flex-1" aria-label="Nova condição" placeholder="Escreva outra condição" value={nova}
                onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); acrescentar(); } }} />
              <SeletorDeIcone rotulo="Ícone da nova condição" escolhido={doIcone(icone)} onEscolher={setIcone} acima />
              <Button variant="outline" size="sm" className="h-8 shrink-0" aria-label="Acrescentar condição" onClick={acrescentar}>
                <Plus className="h-3.5 w-3.5" aria-hidden /> Adicionar
              </Button>
            </div>
          )}
        </fieldset>
      )}
    </EditorDaProposta.Consumer>
  );
}

/**
 * Aba Cores, em dois passos: 1. uma paleta pronta, que troca tudo de uma vez;
 * 2. cada cor do modelo numa linha, com onde ela aparece.
 */
function Cores({ modelo, visual, onMudar }: { modelo: ModeloDeProposta; visual: PropostaVisual; onMudar: (v: PropostaVisual) => void }) {
  const papeis = modelo.manifesto.cores;
  if (papeis.length === 0) return <p className="text-[12.5px] text-muted-foreground">Este modelo não tem cores para trocar.</p>;
  const corDeAgora = (p: { id: string; padrao: string }) => visual.cores[p.id] ?? p.padrao;
  const opcoes = [
    { id: 'originais', nome: 'Cores originais', cores: {} as Record<string, string>, amostra: papeis.slice(0, 3).map((p) => p.padrao) },
    ...PALETAS.map((p) => ({ id: p.id, nome: p.nome, cores: modelo.coresDaPaleta(p), amostra: [p.fundo, p.texto, p.destaque] })),
  ];
  const marcada = (cores: Record<string, string>) => papeis.every((p) => corDeAgora(p) === (cores[p.id] ?? p.padrao));
  const mudadas = papeis.filter((p) => corDeAgora(p) !== p.padrao).length;
  return (
    <EditorDaProposta.Consumer>
      {({ podeEditar }) => (
        <div className="flex flex-col gap-3">
          <section aria-label="Paleta pronta" className="rounded-md border border-border/70 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold">
              1. Escolha uma paleta <InfoDica compacto rotulo="Sobre as paletas">Troca todas as cores do modelo de uma vez. As cores valem para a proposta inteira.</InfoDica>
            </p>
            <div role="group" aria-label="Paletas" className="flex flex-wrap gap-1.5">
              {opcoes.map((o) => {
                const ligada = marcada(o.cores);
                return (
                  <button key={o.id} type="button" aria-pressed={ligada} disabled={!podeEditar} onClick={() => onMudar(trocarCores(visual, o.cores))}
                    className={cn('flex items-center gap-1.5 rounded border px-2.5 py-1 text-[12.5px] transition-colors disabled:cursor-default',
                      ligada ? 'border-primary bg-primary/10 text-foreground' : 'border-border hover:bg-muted')}>
                    <span aria-hidden className="flex overflow-hidden rounded-sm border">
                      {o.amostra.map((cor, i) => <span key={i} className="h-3.5 w-2.5" style={{ backgroundColor: cor }} />)}
                    </span>
                    {o.nome}
                  </button>
                );
              })}
            </div>
          </section>
          <section aria-label="Cores do modelo" className="rounded-md border border-border/70 p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold">
                2. Ajuste cada cor <InfoDica compacto rotulo="Sobre as cores">Clique na bolinha para escolher a cor, ou digite o código. A prévia mostra na hora.</InfoDica>
              </p>
              <span className="text-[11.5px] text-muted-foreground">{mudadas === 0 ? 'Todas como no modelo' : `${mudadas} de ${papeis.length} mudadas`}</span>
            </div>
            <ul className="mt-1 divide-y divide-border/70">
              {papeis.map((p) => {
                const onde = ONDE_A_COR_APARECE[p.id];
                return (
                  <CampoDeCor key={p.id} papel={p.id} rotulo={p.rotulo} cor={corDeAgora(p)} padrao={p.padrao}
                    onde={onde !== undefined && onde.toLowerCase() !== p.rotulo.toLowerCase() ? onde : undefined}
                    onMudar={(cor) => onMudar(definirCor(visual, p.id, cor))} />
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </EditorDaProposta.Consumer>
  );
}
