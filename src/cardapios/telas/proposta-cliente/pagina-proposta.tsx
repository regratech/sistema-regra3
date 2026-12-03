import { LayoutTemplate } from 'lucide-react';
import { useEffect, useState, type MouseEvent } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { TrilhaDePassos } from '@/cardapios/componentes/trilha-de-passos';
import { Alerta, Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { useEditor } from '../cardapio/editor';
import { AbrirCardapio, MolduraDoEditor, useIrSalvando } from '../cardapio/pagina-cardapio';
import { RodapeDePassos } from '../cardapio/rodape';
import { useSalvar } from '../cardapio/salvamento';
import { CampoConvidados } from '../cardapio/campo-convidados';
import { Planilha } from '../planilha/etapa-planilha';
import { AbasDaProposta } from '../proposta/etapa-finalizar';
import { GaleriaDeModelos } from '../proposta/etapa-layout';
import { avisosDaProposta, FALTA_O_NOME_DO_CLIENTE, useDadosDaProposta, useModeloEscolhido } from '../proposta/proposta';
import { DadosDoCliente, faltamOsHorarios, HORARIOS_OBRIGATORIOS } from './dados-do-cliente';
import { PassoAdicionais } from './passo-adicionais';
import { PassoResumo } from './passo-resumo';

type Passo = 'cliente' | 'cardapio' | 'adicionais' | 'resumo' | 'visual';

const NOMES_DOS_PASSOS: Record<Passo, string> = { cliente: 'Cliente', cardapio: 'Cardápio', adicionais: 'Adicionais', resumo: 'Resumo', visual: 'Visual e PDF' };

/** O que dizer quando a pessoa tenta seguir sem o número de convidados. */
export const FALTAM_OS_CONVIDADOS = 'Informe a quantidade de convidados para continuar.';

/** Rota /propostas/:id — a tela curta da proposta de um cliente (cópia de um cardápio pronto). */
export function RotaDaProposta() {
  const { id = '' } = useParams();
  // MUDANÇA NO REGRA+ (parte 3, revisão final; defeito também do gerador): "Alterar dados do cliente" (`?dados=cliente`) e o passo
  // a passo têm cada um a sua moldura, com um salvamento novo. Sem abrir o cardápio de novo, a versão de base desse salvamento
  // saía da loja (a hora do computador na última mudança), e toda gravação era recusada como "mudado em outra aba". Com o
  // `dados` na chave, o cardápio é lido de novo, depois do envio que a outra tela fez ao fechar. O `?passo=` fica fora: trocar de
  // passo não troca a moldura.
  const [parametros] = useSearchParams();
  return (
    <AbrirCardapio key={`${id}|${parametros.get('dados') ?? ''}`} id={id}>
      <EditorDaProposta />
    </AbrirCardapio>
  );
}

/**
 * A tela curta da proposta (pedidos de 29/09/2026). Na proposta nova, os passos são Cliente (com o número de
 * convidados, obrigatório), Cardápio, Adicionais (os serviços do banco que o buffet oferece a este cliente, pedido
 * de 02/10/2026), Resumo (o resumo do evento com o total, pedido de 05/10/2026) e Visual e PDF. Na proposta que já tem o cliente e os convidados, o passo Cliente
 * não volta: os dados se mudam por "Alterar dados do cliente", fora do passo a passo (`?dados=cliente`).
 */
function EditorDaProposta() {
  const { cardapio } = useEditor();
  const [parametros, setParametros] = useSearchParams();
  // Vale como a proposta estava ao abrir: preencher o cliente não tira o passo em que a pessoa está
  // (os horários de início e final são obrigatórios desde 06/10/2026: a proposta sem eles abre no passo Cliente)
  const [comCliente] = useState(() => (cardapio.evento.cliente ?? '').trim() !== '' && cardapio.convidados !== null && !faltamOsHorarios(cardapio.evento));
  const [faltamConvidados, setFaltamConvidados] = useState(false);
  const [faltamHorarios, setFaltamHorarios] = useState(false);
  // Um cardápio pronto não tem tela curta: abre nos 6 passos dele.
  if (cardapio.uso !== 'cliente') return <Navigate to={caminhos.cardapio(cardapio.id)} replace />; // MUDANÇA NO REGRA+: o caminho do Regra+
  if (parametros.get('dados') === 'cliente') return <AlterarDadosDoCliente />;

  const passos: Passo[] = comCliente ? ['cardapio', 'adicionais', 'resumo', 'visual'] : ['cliente', 'cardapio', 'adicionais', 'resumo', 'visual'];
  // O endereço pede o passo pelo número ou pelo nome ("visual": a volta da impressão, que não sabe quantos passos há)
  const pedidoTexto = parametros.get('passo') ?? '';
  const pedido = passos.includes(pedidoTexto as Passo) ? passos.indexOf(pedidoTexto as Passo) + 1 : Number(pedidoTexto);
  const doEndereco = Number.isInteger(pedido) && pedido >= 1 && pedido <= passos.length ? pedido : 1;
  // Sem o número de convidados, a proposta fica no passo Cliente, mesmo que o endereço peça outro
  // (nem sem os dois horários, obrigatórios desde 06/10/2026)
  const numero = (cardapio.convidados === null || faltamOsHorarios(cardapio.evento)) && passos[0] === 'cliente' ? 1 : doEndereco;
  const passo = passos[numero - 1];
  const irPara = (destino: number) => {
    // Sem o número de convidados, a proposta não passa do passo Cliente
    const semConvidados = cardapio.convidados === null && passos[destino - 1] !== 'cliente';
    setFaltamConvidados(semConvidados);
    // Nem sem o horário de início e o horário final (pedido da dona de 06/10/2026)
    const semHorarios = passos[0] === 'cliente' && faltamOsHorarios(cardapio.evento) && passos[destino - 1] !== 'cliente';
    setFaltamHorarios(semHorarios);
    if (semConvidados || semHorarios) return;
    setParametros(destino === 1 ? {} : { passo: String(destino) });
    window.scrollTo({ top: 0 });
  };
  return (
    <MolduraDoEditor
      passos={
        <TrilhaDePassos
          rotulo="Passos da proposta"
          passos={passos.map((um, posicao) => ({ numero: posicao + 1, nome: NOMES_DOS_PASSOS[um] }))}
          atual={numero}
          aoEscolher={irPara}
        />
      }
    >
      {faltamConvidados && cardapio.convidados === null && (
        <Alerta tipo="aviso" className="mt-3">
          {FALTAM_OS_CONVIDADOS}
        </Alerta>
      )}
      {faltamHorarios && faltamOsHorarios(cardapio.evento) && (
        <Alerta tipo="aviso" className="mt-3">
          {HORARIOS_OBRIGATORIOS}
        </Alerta>
      )}
      {passo === 'cliente' && <PassoCliente faltamConvidados={faltamConvidados} faltamHorarios={faltamHorarios} />}
      {passo === 'cardapio' && <PassoCardapio />}
      {passo === 'adicionais' && <PassoAdicionais />}
      {passo === 'resumo' && <PassoResumo />}
      {passo === 'visual' && <PassoVisual />}
      <RodapeDePassos passo={numero} total={passos.length} aoIr={irPara} />
    </MolduraDoEditor>
  );
}

/** "Alterar dados do cliente", fora do passo a passo: o mesmo formulário, e a volta para as propostas. */
function AlterarDadosDoCliente() {
  const { cardapio } = useEditor();
  return (
    <MolduraDoEditor passos={null}>
      <section>
        <Cabecalho titulo="Alterar dados do cliente" texto="Os dados do cliente e do evento desta proposta, e o número de convidados." />
        <DadosDoCliente />
        <div className="mt-6 flex flex-wrap gap-2">
          {/* MUDANÇA NO REGRA+: os dois caminhos vêm de `caminhos` (Pronto: Meus cardápios na aba propostas) */}
          <Button asChild>
            <Link to={caminhos.inicio + '?aba=propostas'}>Pronto</Link>
          </Button>
          <AbrirAProposta />
        </div>
      </section>
    </MolduraDoEditor>
  );
}

/**
 * MUDANÇA NO REGRA+ (parte 3, revisão final): a proposta abre lendo o guardado (ver RotaDaProposta), e o aviso de saída não
 * pergunta no mesmo caminho. Com algo por salvar, salva antes, como o "Voltar à tela curta": se não der, fica aqui, com o erro
 * na tela e o que foi escrito.
 */
function AbrirAProposta() {
  const { cardapio } = useEditor();
  const { temMudancas } = useSalvar();
  const irSalvando = useIrSalvando();
  const destino = caminhos.proposta(cardapio.id);
  const aoClicar = (evento: MouseEvent<HTMLAnchorElement>) => {
    if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey || !temMudancas()) return;
    evento.preventDefault();
    void irSalvando(destino);
  };
  return (
    <Button variant="outline" asChild>
      <Link to={destino} onClick={aoClicar}>
        Abrir a proposta
      </Link>
    </Button>
  );
}

/**
 * Passo Cardápio: o nome da proposta e a mesma Planilha do passo 4 da criação do cardápio (pedido de 30/09/2026), com
 * as quantidades e os preços, a equipe, os outros custos e o resumo. Aqui só se trocam os itens ("Trocar", em cada item; a lista de troca mostra o preço de
 * cada opção): a troca vale só nesta proposta, e o cardápio pronto não muda. O número de convidados fica aqui também
 * (pedido de 02/10/2026): as quantidades e os custos são por ele.
 */
function PassoCardapio() {
  const { cardapio, ligar } = useEditor();
  return (
    <section>
      <Cabecalho titulo="Cardápio da proposta" texto="Se precisar, troque um item só para este cliente." />
      <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="flex w-full max-w-[420px] flex-col gap-1.5 text-[13px] font-medium text-muted-foreground">
          Nome da proposta
          <CampoTexto aparencia="caixa" rotulo="Nome da proposta" valor={cardapio.nome} {...ligar('nome', (nome: string) => ({ tipo: 'renomearCardapio', nome }))} />
        </label>
        <CampoConvidados />
      </div>
      <Planilha naProposta />
    </section>
  );
}

/** Passo Cliente: os dados do cliente e o número de convidados (obrigatório). */
function PassoCliente({ faltamConvidados, faltamHorarios }: { faltamConvidados: boolean; faltamHorarios: boolean }) {
  return (
    <section>
      <Cabecalho titulo="Dados do cliente" texto="Os dados do cliente e do evento. Os horários do evento e o número de convidados são obrigatórios." />
      <DadosDoCliente faltamConvidados={faltamConvidados} faltamHorarios={faltamHorarios} />
    </section>
  );
}

/**
 * Passo Visual e PDF: primeiro o layout (escolhido aqui mesmo, sem sair da proposta); depois, os textos, as fotos e as
 * cores, com a prévia ao lado e o PDF.
 */
function PassoVisual() {
  const { cardapio, executar } = useEditor();
  const modelo = useModeloEscolhido();
  const dados = useDadosDaProposta();
  const navegar = useNavigate();
  const { salvar } = useSalvar();
  const [faltaCliente, setFaltaCliente] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  // Escolhido o layout, a tela segue direto para a edição dele
  const escolhido = cardapio.proposta.templateId;
  useEffect(() => setEscolhendo(false), [escolhido]);
  const semCliente = dados.evento.cliente.trim() === '';
  // Concluir salva a proposta; baixar o PDF também (o PDF é feito do que está guardado)
  const concluir = async () => {
    setFaltaCliente(semCliente);
    if (semCliente || executar({ tipo: 'concluir' }) !== null) return;
    // Salva, a tela fecha e volta para a lista das propostas (pedido de 30/09/2026)
    if (await salvar()) navegar(caminhos.inicio + '?aba=propostas'); // MUDANÇA NO REGRA+: o caminho do Regra+
  };
  const baixarPdf = async () => {
    if (await salvar()) navegar(caminhos.impressao(cardapio.id)); // MUDANÇA NO REGRA+: o caminho do Regra+
  };

  if (!modelo || escolhendo) {
    return (
      <section>
        <Cabecalho
          titulo="Visual e PDF"
          texto="Escolha o layout da proposta. Depois de escolher, você edita os textos, as fotos e as cores dele."
          acao={
            modelo ? (
              <Button variant="outline" onClick={() => setEscolhendo(false)}>
                Voltar à edição
              </Button>
            ) : undefined
          }
        />
        <GaleriaDeModelos aoEscolher={() => setEscolhendo(false)} />
      </section>
    );
  }

  return (
    <section>
      <Cabecalho
        titulo="Visual e PDF"
        texto={`${modelo.manifesto.nome} · ${modelo.manifesto.descricao}. Aqui fica só o que muda neste cliente: os textos e as fotos de cada página, e as cores.`}
        acao={
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setEscolhendo(true)}>
              <LayoutTemplate aria-hidden /> Trocar layout
            </Button>
            <Button variant="outline" onClick={() => void baixarPdf()}>
              Baixar PDF
            </Button>
            <Button onClick={() => void concluir()}>Salvar e concluir</Button>
          </div>
        }
      />
      {faltaCliente && semCliente && <Alerta tipo="aviso">{FALTA_O_NOME_DO_CLIENTE}</Alerta>}
      {avisosDaProposta(modelo, dados).map((aviso) => (
        <Alerta key={aviso} tipo="aviso">
          {aviso}
        </Alerta>
      ))}
      <AbasDaProposta modelo={modelo} dados={dados} />
    </section>
  );
}
