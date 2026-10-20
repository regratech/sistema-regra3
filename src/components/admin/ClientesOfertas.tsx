// Configurações → Clientes: quem comprou o quê, com o contato ao lado.
//
// UMA LINHA POR OFERTA APROVADA. O mesmo cliente aparece quantas vezes comprou,
// porque é essa a pergunta que a tela responde ("quem tem direito a quê"). A
// lista de uma linha por pessoa ficava na aba Plataformas, que saiu por decisão
// do dono de 16/09/2026.
//
// Só o que foi pago: tentativa recusada não dá direito a nada.
//
// As duas plataformas de venda aparecem JUNTAS, com a coluna Origem dizendo de
// onde veio cada compra. Quem precisa olhar uma só filtra por ela no cabeçalho.
//
// Paginado e ordenado NO BANCO. São milhares de linhas aprovadas e a API REST
// do Supabase corta em 1000 por padrão sem avisar — ordenar no navegador
// ordenaria só a página visível.
import { Fragment, useState } from 'react';
import { useQuery, keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import {
  AlertTriangle, Ban, ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp, ChevronDown, Loader2, Send,
} from 'lucide-react';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import InfoDica from '@/components/InfoDica';
import CampoBusca from '@/components/CampoBusca';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import FiltroDropdown from '@/components/FiltroDropdown';
import BotaoBuscarVendas from '@/components/admin/BotaoBuscarVendas';
import type { Ordem } from '@/components/ThOrd';
import { useIsMobile } from '@/hooks/use-mobile';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import { lerOrdensDaTabela } from '@/lib/ordem-tabelas';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { formatarTelefone } from '@/lib/telefone';
import { CHAVE_EMAIL_ENVIOS, dataHoraDeBrasilia, rotuloDoMotivoDaLista } from '@/lib/email-auditoria';
import {
  MENSAGEM_DO_MOTIVO, motivosQueTravam, validarEndereco,
  type MotivoDoAviaozinho, type ValidacaoDeEndereco,
} from '@/lib/email-envio';
import { rotuloFuncionalidade } from '@/lib/permissoes';
import {
  listarClientesOfertas, enviarEmailPara, previaDeAcesso, nomeDaOrigem, OPCOES_ORIGEM,
  type ClienteOferta, type OrdemClienteOferta, type Origem, type PreviaDeAcesso,
} from '@/lib/guru-admin';

const POR_PAGINA = 50;

/*
  A ORDEM DA LISTA fica guardada (06/10/2026, "admin.clientes-plataformas") e
  continua sendo feita no banco: daqui só sai qual coluna e qual direção. De
  partida, a compra mais nova primeiro, como sempre foi.

  Como em toda tabela do sistema, outra coluna começa crescente e o segundo
  clique inverte (antes cada coluna começava na direção "dela", as datas da
  mais nova para a mais velha). Tela só do admin: o clique grava o padrão e
  não existe "a minha" para apagar, por isso não há o "Voltar à ordem padrão".
*/
const TABELA_DA_ORDEM = 'admin.clientes-plataformas';
const ORDEM_DOS_CLIENTES: Ordem<OrdemClienteOferta> = { campo: 'compra', asc: false };
/** As colunas com cabeçalho que ordena. "conta" é filtro, não ordem. */
const COLUNAS_QUE_ORDENAM: OrdemClienteOferta[] = ['compra', 'inscricao', 'nome', 'produto', 'oferta', 'email'];

// Liberado pelo dono em 17/09/2026 ("tirar todas as travas"): o aviãozinho manda
// de verdade para o comprador, e no convite a conta é criada. Com false ele
// ainda abre a confirmação, porque a prévia é só leitura, e o botão de enviar
// fica travado: é o jeito de desligar de novo sem mexer no resto.
const ENVIO_LIBERADO = true;

/** Lista de nomes de produto em uma linha curta: são nomes longos, e três
 *  bastam para a pessoa reconhecer do que se trata. */
const resumirNomes = (nomes: string[]): string =>
  nomes.length <= 3
    ? nomes.join(', ')
    : `${nomes.slice(0, 3).join(', ')} e mais ${nomes.length - 3}`;

/** Aviso que precisa ser lido antes de confirmar. Âmbar: não é erro, é
 *  "olhe isto". */
function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[12.5px] leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * O que trava o envio. Vermelho, e não âmbar como o `Aviso`: aqui não é "olhe
 * isto", é "não sai". Cada motivo numa linha, na ordem em que o servidor confere.
 */
function Bloqueio({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    // `overflow-wrap:anywhere`: a frase de digitação cita o endereço inteiro, e um
    // endereço comprido vazava da caixa no celular a 375px.
    <div role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-[12.5px] leading-relaxed text-destructive [overflow-wrap:anywhere]">
      <p className="flex items-center gap-1.5 font-semibold">
        <Ban className="h-4 w-4 shrink-0" />
        {titulo}
      </p>
      <div className="mt-1 space-y-1.5 pl-[22px]">{children}</div>
    </div>
  );
}

/**
 * Tudo o que a pessoa comprou tem grupo, mas venceu ou foi revogado. Com o
 * vencimento por oferta (migração 20260915210000) este passa a ser um caso
 * comum. O `sem_grupo` dele pede outra frase: mandar definir grupo não
 * resolve.
 */
const soVencidasOuRevogadas = (previa: PreviaDeAcesso): boolean =>
  !previa.produtos_sem_grupo.length
  && (previa.produtos_vencidos.length > 0 || previa.produtos_revogados.length > 0);

/**
 * O complemento de cada motivo que a frase principal não tem como saber: a data
 * do bloqueio, a hora do último envio, onde se muda o vencimento da oferta.
 */
function complementoDoMotivo(motivo: MotivoDoAviaozinho, previa: PreviaDeAcesso): string | null {
  switch (motivo) {
    case 'endereco_bloqueado':
      return previa.endereco_bloqueado
        // Sem baixar a caixa do rótulo: "Suprimido pelo Resend" tem nome próprio.
        ? `Na lista desde ${dataHoraDeBrasilia(previa.endereco_bloqueado.criado_em)}. ${rotuloDoMotivoDaLista(previa.endereco_bloqueado.motivo)}.`
        : null;
    case 'envio_recente':
      return previa.envio_recente_em ? `Último envio em ${dataHoraDeBrasilia(previa.envio_recente_em)}.` : null;
    case 'sem_grupo':
      // Desde a decisão do dono de 16/09/2026 só a oferta dá grupo: produto
      // ligado deixou de existir e a aba Plataformas saiu. A frase padrão
      // (MENSAGEM_DO_MOTIVO.sem_grupo) já diz onde conferir o grupo e o
      // vencimento; repetir o caminho logo abaixo só fazia o admin ler duas
      // vezes a mesma coisa. Fica só o complemento da frase de vencido ou
      // revogado, que não diz onde se resolve.
      return soVencidasOuRevogadas(previa)
        ? 'A validade de cada oferta se define em Grupos de acesso, Ofertas.'
        : null;
    default:
      return null;
  }
}

/**
 * A frase principal de cada motivo. Só o `sem_grupo` muda conforme o caso: com
 * tudo o que a pessoa comprou já vencido ou revogado, a frase padrão mandaria
 * definir grupo, e isso não resolve.
 *
 * Até 16/09/2026 havia também a frase do produto com grupo e desligado. Saiu
 * com a decisão do dono daquele dia: só a oferta dá grupo e não existe mais
 * produto a ligar.
 */
function mensagemDoMotivo(motivo: MotivoDoAviaozinho, previa: PreviaDeAcesso): string {
  if (motivo === 'sem_grupo' && soVencidasOuRevogadas(previa)) {
    return 'As compras desta pessoa já venceram ou tiveram o acesso revogado, então ela entraria sem ver nada.';
  }
  return MENSAGEM_DO_MOTIVO[motivo];
}

/**
 * O miolo da confirmação do aviãozinho: o que vai acontecer com ESTA pessoa.
 *
 * Existe porque o mesmo clique faz três coisas diferentes conforme a conta
 * (criar conta, criar senha, avisar acesso novo) e pode deixar alguém dentro do
 * sistema sem tela nenhuma. Dizer isso depois do envio não adianta: a conta já
 * foi criada e o e-mail já saiu.
 *
 * DESDE 15/09/2026 A PRÉVIA TRAVA (pedido do dono: evitar e-mail que volta e
 * acesso para quem não devia). Dois lados: o endereço conferido aqui mesmo
 * (`validarEndereco`: formato, domínio de teste, erro de digitação) e os motivos
 * que o banco devolve em `motivos_bloqueio`. O servidor recusa pelos mesmos
 * motivos; a tela só diz antes.
 */
function PreviaDoEnvio({
  previa, carregando, erro, jaEnviadoEm, endereco,
}: {
  previa: PreviaDeAcesso | undefined;
  carregando: boolean;
  erro: unknown;
  jaEnviadoEm: string | null;
  endereco: ValidacaoDeEndereco;
}) {
  // O endereço vem primeiro e não espera o banco: é conta de navegador. O e-mail
  // é o da compra, e não dá para trocar aqui; a sugestão só diz qual deve ser.
  const linhasDoEndereco = !endereco.ok ? (
    <>
      <p>{endereco.mensagem}</p>
      {endereco.sugestao && endereco.motivo !== 'digitacao' && (
        <p>O endereço certo deve ser {endereco.sugestao}.</p>
      )}
      <p className="text-[12px] opacity-90">
        O envio vai sempre para o e-mail da compra. Se o endereço estiver errado, corrija o cadastro no Guru ou na Kirvano.
      </p>
    </>
  ) : null;
  const recadoDoEndereco = linhasDoEndereco ? (
    <Bloqueio titulo="Envio bloqueado">{linhasDoEndereco}</Bloqueio>
  ) : endereco.aviso ? (
    <Aviso>{endereco.aviso}</Aviso>
  ) : null;

  if (carregando) {
    return (
      <div className="space-y-3">
        {recadoDoEndereco}
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Consultando a conta e as compras…
        </p>
      </div>
    );
  }

  // Endereço recusado e a prévia não lida: o banco também recusa endereço sem
  // @, e o segundo recado só repetiria o primeiro em inglês técnico.
  if (!endereco.ok && (erro || !previa)) return recadoDoEndereco;

  if (erro || !previa) {
    // PGRST202 = a função não existe no banco. É o estado enquanto a migração
    // do aviãozinho não foi aplicada, e merece frase própria em vez do texto
    // técnico do PostgREST.
    const e = erro as { code?: string; message?: string } | null;
    return (
      <Aviso>
        {e?.code === 'PGRST202'
          ? 'A prévia ainda não está disponível: falta aplicar no banco a atualização do envio.'
          : `Não foi possível consultar o que vai acontecer${e?.message ? `: ${e.message}` : '.'}`}
        {' '}Sem a prévia o envio fica travado.
      </Aviso>
    );
  }

  // Os motivos que valem para o aviãozinho, que pede sempre o "automatico".
  const motivos = motivosQueTravam('automatico', previa.motivos_bloqueio);
  const bloqueado = !endereco.ok || previa.bloqueado || motivos.length > 0;
  const semGrupo = previa.produtos_sem_grupo;

  // Com o envio bloqueado, "vai receber" seria mentira: fica só o estado da conta.
  const estado = !previa.tem_conta
    ? 'Esta pessoa ainda não tem conta.'
    : !previa.tem_senha
      ? 'Esta pessoa já tem conta, mas ainda não criou a senha.'
      : 'Esta pessoa já tem senha.';
  const efeito = !previa.tem_conta
    ? 'Vai receber um link para criar a conta e a senha.'
    : !previa.tem_senha
      ? 'Vai receber um link para criar a senha.'
      : 'Vai receber um aviso de acesso ampliado com o botão para entrar.';

  return (
    <div className="space-y-3 text-[13px] leading-relaxed">
      {endereco.ok && endereco.aviso && <Aviso>{endereco.aviso}</Aviso>}

      {/* Uma caixa só com TODOS os motivos: o do endereço primeiro e depois os
          do banco. Antes, com o endereço recusado, os do banco sumiam, e o admin
          corrigia o cadastro para só então descobrir que também faltava grupo.
          O banco pode dizer "bloqueado" com um motivo que esta versão da tela
          não conhece: o Enviar trava do mesmo jeito, e a frase é genérica. */}
      {bloqueado && (
        <Bloqueio titulo="Envio bloqueado">
          {linhasDoEndereco}
          {motivos.map((m) => {
            const extra = complementoDoMotivo(m, previa);
            return (
              <p key={m}>
                {mensagemDoMotivo(m, previa)}
                {extra && <span className="block text-[12px] opacity-90">{extra}</span>}
              </p>
            );
          })}
          {endereco.ok && motivos.length === 0 && <p>O servidor não libera o envio para esta pessoa agora.</p>}
        </Bloqueio>
      )}

      <p className="text-foreground">{bloqueado ? estado : `${estado} ${efeito}`}</p>

      {previa.eh_membro_de_equipe ? (
        // Com o motivo na caixa vermelha, o aviso âmbar só repetiria a frase.
        !motivos.includes('membro_de_equipe') && (
          <Aviso>
            Esta pessoa é membro da equipe de outro buffet: o acesso vem do dono da equipe e as compras
            dela não liberam grupo.
          </Aviso>
        )
      ) : (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
            Grupos de acesso que a pessoa vai ter
            <InfoDica compacto rotulo="Como os grupos são calculados">
              Saem das compras pagas desta pessoa, pela mesma regra da liberação automática:
              a oferta comprada precisa ter grupo definido em Grupos de acesso, Ofertas e a
              compra precisa estar dentro da validade da oferta, contada do dia da compra. Compra reembolsada, cancelada ou
              contestada não conta. Acesso revogado não volta pelo envio.
            </InfoDica>
          </p>
          {previa.grupos.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {previa.grupos.map((g) => (
                <span key={g.id}
                  className="rounded-full bg-primary/10 px-2 py-0.5 text-[11.5px] font-medium text-primary">
                  {g.nome}
                </span>
              ))}
            </div>
          ) : motivos.includes('sem_grupo') || motivos.includes('nao_e_comprador') || motivos.includes('compras_canceladas') ? (
            // A caixa vermelha já diz por que não há grupo; aqui fica só o fato.
            <p className="text-[12px] text-muted-foreground">Nenhum.</p>
          ) : (
            <Aviso>
              {/* Só a conta que vai nascer agora certamente não tem grupo
                  nenhum. A que já existe pode ter grupo posto à mão, então a
                  frase fala só do que as compras dão. */}
              {/* Fala da oferta, que é o único lugar que dá grupo desde a
                  decisão do dono de 16/09/2026. */}
              {`Nenhuma oferta que a pessoa comprou tem grupo definido${previa.tem_senha
                ? ': o e-mail não libera acesso novo.'
                : previa.tem_conta
                  ? ': as compras não liberam acesso a nenhuma tela.'
                  : ': a pessoa vai entrar sem acesso a nenhuma tela.'}`}
            </Aviso>
          )}
          {/* Para quem já tem conta, o que muda de verdade: as telas que ela
              ainda não abre e passa a abrir. */}
          {previa.tem_conta && previa.funcionalidades_novas.length > 0 && (
            <p className="text-[12px] text-muted-foreground">
              Telas novas para esta pessoa: {previa.funcionalidades_novas.map(rotuloFuncionalidade).join(', ')}.
            </p>
          )}
        </div>
      )}

      {/* O detalhe do que NÃO libera fica miúdo: é o que o admin precisa para
          corrigir (em Grupos de acesso, Ofertas), não para decidir o envio. */}
      {(semGrupo.length > 0
        || previa.produtos_vencidos.length > 0 || previa.produtos_revogados.length > 0) && (
        <div className="space-y-0.5 text-[12px] text-muted-foreground">
          {semGrupo.length > 0 && (
            <p>Sem grupo definido: {resumirNomes(semGrupo)}.</p>
          )}
          {previa.produtos_vencidos.length > 0 && (
            <p>Prazo de acesso vencido: {resumirNomes(previa.produtos_vencidos)}.</p>
          )}
          {previa.produtos_revogados.length > 0 && (
            <p>Acesso revogado: {resumirNomes(previa.produtos_revogados)}.</p>
          )}
        </div>
      )}

      {jaEnviadoEm && (
        <p className="text-[12px] text-muted-foreground">
          Esta pessoa já recebeu um e-mail nosso em {dia(jaEnviadoEm)}.
        </p>
      )}

      {!ENVIO_LIBERADO && (
        <p className="text-[12px] text-muted-foreground">
          O envio está desligado até ser liberado. Esta janela só mostra o que aconteceria.
        </p>
      )}
    </div>
  );
}

/*
  O dia de Brasília, qualquer que seja o fuso de quem abre (06/10/2026). É o
  mesmo dia que o filtro de período usa no banco: com o navegador em outro
  fuso, a compra das 00:30 do dia 6 em Brasília aparecia como dia 5 na coluna
  Compra e só entrava no filtro do dia 6. Data sem hora (aaaa-mm-dd) não tem
  fuso e vai como está.
*/
const DIA_DE_BRASILIA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit',
});
const dia = (iso: string | null) => {
  if (!iso) return '';
  try {
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return format(parseISO(iso), 'dd/MM/yy');
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : DIA_DE_BRASILIA.format(d);
  } catch { return ''; }
};

/**
 * O e-mail com um ponto de quebra antes do @. Na tabela do computador nada é
 * cortado, e sem isto um endereço comprido quebrava no meio do nome da pessoa.
 */
function EmailQuebravel({ email }: { email: string | null }) {
  if (!email) return null;
  const arroba = email.indexOf('@');
  if (arroba <= 0) return <>{email}</>;
  return <>{email.slice(0, arroba)}<wbr />{email.slice(arroba)}</>;
}

/** Uma informação do pop-up: rótulo pequeno em cima, valor embaixo. */
function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{rotulo}</dt>
      <dd className="mt-0.5 text-[13.5px] text-foreground [overflow-wrap:anywhere]">{children || 'Sem informação'}</dd>
    </div>
  );
}

/**
 * As informações de uma linha, sem corte. Servem ao pop-up (computador) e à
 * linha aberta do celular, para os dois mostrarem a mesma coisa.
 *
 * `noCelular`: a linha aberta fica debaixo do nome truncado, então o e-mail
 * entra inteiro; e a conta no Regra+ já está na coluna do lado, não repete.
 */
function DadosDoCliente({ linha, noCelular = false }: { linha: ClienteOferta; noCelular?: boolean }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
      {noCelular && (
        <div className="col-span-2">
          <Campo rotulo="E-mail">{linha.email}</Campo>
        </div>
      )}
      <div className="col-span-2">
        <Campo rotulo="Telefone">{linha.telefone ? <span className="tabular-nums">{formatarTelefone(linha.telefone)}</span> : null}</Campo>
      </div>
      <div className="col-span-2">
        <Campo rotulo="Produto">{linha.produto_nome}</Campo>
      </div>
      <div className="col-span-2">
        <Campo rotulo="Oferta">{linha.oferta_nome}</Campo>
      </div>
      {/* Sem o valor (pedido do dono em 16/09/2026): na venda da Kirvano ele
          saía "Sem informação". */}
      <Campo rotulo="Origem">{nomeDaOrigem(linha.origem)}</Campo>
      <Campo rotulo="Compra">{dia(linha.comprada_em)}</Campo>
      <Campo rotulo="Inscrição">{dia(linha.cadastro_guru)}</Campo>
      {!noCelular && <Campo rotulo="Conta no Regra+">{linha.tem_conta ? 'Sim' : 'Não'}</Campo>}
      <Campo rotulo="E-mail de acesso">
        {linha.email_enviado_em ? `Enviado em ${dia(linha.email_enviado_em)}` : 'Nunca enviado'}
      </Campo>
    </dl>
  );
}

/**
 * Tudo o que a linha tem, sem corte, no computador: um clique na linha abre
 * isto (pedido do dono em 15/09/2026). No celular a linha abre embaixo dela
 * mesma, com as mesmas informações (pedido de 16/09/2026).
 */
function DetalheDoCliente({ linha, onOpenChange }: {
  linha: ClienteOferta | null;
  onOpenChange: (aberto: boolean) => void;
}) {
  return (
    <Dialog open={!!linha} onOpenChange={onOpenChange}>
      {/* O foco vai para a própria caixa, e não para o X: sem foco nenhum lá
          dentro, o Radix não prendia o Tab e ele saía para o Enviar da linha
          que ficou atrás do pop-up. */}
      <DialogContent className="overflow-y-auto focus:outline-none sm:max-w-lg" onOpenAutoFocus={(ev) => {
        ev.preventDefault();
        (ev.currentTarget as HTMLElement | null)?.focus();
      }}>
        {linha && (
          <>
            <DialogHeader className="pr-6 text-left">
              <DialogTitle className="[overflow-wrap:anywhere]">{linha.nome || 'Cliente sem nome'}</DialogTitle>
              <DialogDescription className="[overflow-wrap:anywhere]">
                {linha.email || 'Sem e-mail'}
              </DialogDescription>
            </DialogHeader>
            <DadosDoCliente linha={linha} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const CABECALHO =
  'border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground';

/** Cabeçalho que ordena. A seta some quando a coluna não é a ativa, mas o
 *  espaço dela fica: sem isso a largura da coluna dança a cada clique. */
function Th({
  campo, atual, asc, onOrdenar, children, className = '',
}: {
  campo?: OrdemClienteOferta;
  atual?: OrdemClienteOferta;
  asc?: boolean;
  onOrdenar?: (campo: OrdemClienteOferta) => void;
  children: React.ReactNode;
  className?: string;
}) {
  if (!campo || !onOrdenar) return <th className={`px-2 py-2.5 sm:px-3 ${className}`}>{children}</th>;
  const ativa = atual === campo;
  const Seta = !ativa ? ChevronsUpDown : asc ? ChevronUp : ChevronDown;
  return (
    <th className={`px-2 py-2.5 sm:px-3 ${className}`}>
      <button
        type="button"
        onClick={() => onOrdenar(campo)}
        title={`Ordenar por ${String(children).toLowerCase()}`}
        className={`flex items-center gap-1 rounded transition-colors hover:text-foreground ${
          ativa ? 'text-foreground' : ''
        }`}
      >
        {children}
        <Seta className={`h-3 w-3 shrink-0 ${ativa ? 'opacity-100' : 'opacity-35'}`} />
      </button>
    </th>
  );
}

/**
 * Filtro que mora no PRÓPRIO cabeçalho da coluna.
 *
 * Fica aqui, e não no `FiltroDropdown` da barra de cima, por dois motivos: o
 * filtro pertence à coluna que ele filtra (menos um controle solto para
 * procurar), e são três opções fixas — o campo de busca que o dropdown padrão
 * traz no topo só faria sentido numa lista comprida.
 */
function FiltroDaColuna({
  rotulo, opcoes, valor, onChange, className = '',
  rotuloNoTitulo = rotulo, valoresProprios = false,
}: {
  rotulo: string;
  opcoes: Array<{ value: string; label: string }>;
  valor: string;
  onChange: (v: string) => void;
  className?: string;
  /**
   * Como o nome da coluna entra na frase "Filtrar por ...". Existe por causa da
   * regra de escrita do dono: maiúscula só na primeira palavra, salvo nome
   * próprio. "Origem" precisa virar "origem" no meio da frase; "Regra+" fica
   * como está, porque é nome próprio.
   */
  rotuloNoTitulo?: string;
  /**
   * Os valores são nomes próprios e NÃO podem ser rebaixados para minúsculas em
   * "Filtrando: ...". Vale para Guru e Kirvano; Sim e Não continuam minúsculos.
   */
  valoresProprios?: boolean;
}) {
  const marcada = opcoes.find((o) => o.value === valor);
  return (
    <th className={`px-2 py-2.5 sm:px-3 ${className}`}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title={marcada
              ? `Filtrando: ${valoresProprios ? marcada.label : marcada.label.toLowerCase()}`
              : `Filtrar por ${rotuloNoTitulo}`}
            className={cn(
              'flex items-center gap-1 rounded transition-colors hover:text-foreground',
              marcada && 'text-foreground',
            )}
          >
            {/* Só o nome da coluna, sem ": Sim". O sufixo alargava o cabeçalho
                de 87 para 119px quando o filtro ligava — ou seja, FILTRAR
                piorava o transbordo. O estado se anuncia pela cor, pela seta e
                pelo `title`; os valores estão nas próprias linhas. */}
            {rotulo}
            <ChevronDown className={cn('h-3 w-3 shrink-0', marcada ? 'opacity-100' : 'opacity-35')} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[130px]">
          {/* "Todos" primeiro: lista vazia quer dizer "mostra tudo" em todas as
              telas do sistema. */}
          <DropdownMenuCheckboxItem checked={!valor} onCheckedChange={() => onChange('')}>
            Todos
          </DropdownMenuCheckboxItem>
          {opcoes.map((o) => (
            <DropdownMenuCheckboxItem
              key={o.value}
              checked={valor === o.value}
              onCheckedChange={() => onChange(o.value)}
            >
              {o.label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </th>
  );
}

export default function ClientesOfertas() {
  const [busca, setBusca] = useState('');
  const [conta, setConta] = useState<'' | 'sim' | 'nao'>('');
  // A plataforma que vendeu. A lista mistura Guru e Kirvano de propósito: é uma
  // base só, e a pergunta "quem comprou o quê" não muda de acordo com o
  // checkout. Quem precisa separar, separa aqui.
  const [origem, setOrigem] = useState<'' | Origem>('');
  // O período da COMPRA (pedido do dono em 06/10/2026, "filtro por data
  // entre"). É a data da coluna Compra, pelo dia de Brasília; quem filtra é o
  // banco, então o contador e as páginas acompanham.
  const [periodo, setPeriodo] = useState<Periodo>(PERIODO_VAZIO);
  const [pagina, setPagina] = useState(0);
  const { ordem, ordenar: ordenarTabela } = useOrdemTabela<OrdemClienteOferta>(
    TABELA_DA_ORDEM, ORDEM_DOS_CLIENTES, { validas: COLUNAS_QUE_ORDENAM },
  );
  const { campo, asc } = ordem;
  /*
    A lista espera a ordem guardada chegar.

    A ordem é feita no banco: pedida antes, a lista vinha na ordem do sistema
    e logo depois era pedida de novo na guardada, uma consulta pesada repetida
    e a tela trocando de ordem sozinha na frente do admin. Esta é a MESMA
    consulta do useOrdemTabela (mesma chave): o React Query junta as duas e
    não sai pedido a mais. Na falha, a lista não espera a nova tentativa: vai
    na ordem que houver.
  */
  const { isFetched: ordemLida, failureCount: falhasDaOrdem } = useQuery({
    queryKey: ['ordem-tabela', TABELA_DA_ORDEM],
    queryFn: () => lerOrdensDaTabela(TABELA_DA_ORDEM),
    staleTime: 5 * 60_000,
  });
  const ordemPronta = ordemLida || falhasDaOrdem > 0;
  /**
   * Quem está para receber e-mail, esperando confirmação.
   *
   * Com confirmação de propósito: é cliente real do outro lado, e um clique
   * errado numa lista de milhares de linhas não tem desfazer.
   */
  const [enviarPara, setEnviarPara] = useState<ClienteOferta | null>(null);
  /** A linha aberta no pop-up de detalhes (computador). */
  const [detalhe, setDetalhe] = useState<ClienteOferta | null>(null);
  /**
   * A linha aberta embaixo dela mesma (celular). No celular só cabem nome,
   * Regra+ e Enviar (pedido do dono em 16/09/2026); o resto aparece ao abrir.
   * Uma por vez: duas abertas empurram a lista para longe.
   */
  const celular = useIsMobile();
  const [aberta, setAberta] = useState<string | null>(null);
  const abrirLinha = (l: ClienteOferta) => {
    if (celular) setAberta((a) => (a === l.transacao_id ? null : l.transacao_id));
    else setDetalhe(l);
  };
  const [enviando, setEnviando] = useState<string | null>(null);
  const qc = useQueryClient();

  /**
   * A prévia de quem está na confirmação: conta, senha, grupos, avisos.
   *
   * Busca de novo a cada abertura (`staleTime: 0`): entre um clique e outro a
   * pessoa pode ter criado a senha, ou o admin pode ter posto grupo na oferta,
   * e a janela precisa dizer o que vai acontecer AGORA. Sem `retry`: se a função
   * não existe no banco, o erro amigável aparece na hora em vez de três tentativas
   * depois.
   */
  const previa = useQuery({
    queryKey: ['guru-previa-acesso', enviarPara?.email],
    queryFn: () => previaDeAcesso(enviarPara?.email ?? ''),
    enabled: !!enviarPara?.email,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const confirmarEnvio = async () => {
    const alvo = enviarPara;
    setEnviarPara(null);
    if (!ENVIO_LIBERADO || !alvo?.email) return;
    // A mesma trava do botão, conferida de novo no clique: o botão desabilitado
    // é só apresentação, e um Enter ou um clique duplo no meio da troca de
    // estado não pode passar por cima do bloqueio. O servidor recusa também.
    if (!validarEndereco(alvo.email).ok || !previa.data || previa.data.bloqueado
      || motivosQueTravam('automatico', previa.data?.motivos_bloqueio ?? []).length > 0) return;
    setEnviando(alvo.email);
    try {
      // "automatico": a Edge Function escolhe o e-mail pelo estado da conta, o
      // mesmo que a prévia mostrou (convite para quem não tem senha, acesso
      // ampliado para quem tem) e libera o acesso pelas compras.
      const r = await enviarEmailPara(alvo.email, alvo.nome ?? '', 'automatico');
      if (!r.ok && r.bloqueado) {
        // O servidor recusou antes de gerar link, criar conta ou gastar cota
        // (algo mudou entre a prévia e o clique, ou só ele sabia: o domínio no
        // DNS). A frase principal vai no título; os outros motivos e a sugestão
        // vão embaixo. A prévia é consultada de novo na próxima abertura.
        const outros = (r.motivos ?? []).slice(1).map((m) => m.mensagem).join(' ');
        toast.error(r.erro ?? 'Envio bloqueado', {
          description: [r.sugestao && r.codigo !== 'digitacao' ? `O endereço certo deve ser ${r.sugestao}.` : '', outros]
            .filter(Boolean).join(' ') || undefined,
          duration: 10_000,
        });
        qc.invalidateQueries({ queryKey: ['guru-previa-acesso'] });
        return;
      }
      if (!r.ok) {
        toast.error(r.erro ?? 'Não foi possível enviar', { description: r.recado });
        // O provedor pode ter falhado DEPOIS de criar a conta ou de liberar o
        // acesso (que liga o comprador à conta): a coluna Regra+ muda mesmo sem
        // e-mail. `acesso_liberado` presente, true ou false, é sinal de que a
        // liberação rodou.
        if (r.conta_criada || r.acesso_liberado !== undefined) {
          await qc.invalidateQueries({ queryKey: ['guru-clientes-ofertas'] });
        }
        if (r.acesso_liberado === false) toast.warning('O acesso não foi liberado', { description: r.motivo });
        return;
      }
      await qc.invalidateQueries({ queryKey: ['guru-clientes-ofertas'] });
      // `link: 'convite'` volta nos DOIS casos de quem não tem senha: a conta
      // criada agora (convite do Auth) e a conta que já existia sem senha (link
      // de recuperação com ?tipo=convite). Quem separa um do outro é
      // `conta_criada`; sem ela o toast dizia "criar a conta" para quem já tinha.
      const feito = r.link === 'login'
        ? 'Aviso de acesso ampliado enviado'
        : r.conta_criada
          ? 'Link para criar a conta e a senha enviado'
          : 'Link para criar a senha enviado';
      toast.success(`${feito} para ${alvo.email}.`, {
        description: r.grupos?.length ? `Grupos de acesso: ${r.grupos.join(', ')}.` : undefined,
      });
      // Aviso separado do sucesso: o e-mail saiu, mas a pessoa pode entrar e não
      // encontrar tela nenhuma, e isso não pode passar escondido na descrição.
      if (r.acesso_liberado === false) {
        toast.warning('O acesso não foi liberado', { description: r.motivo });
      }
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao enviar');
    } finally {
      setEnviando(null);
      // Todo clique vira uma linha na auditoria (Configurações, E-mails,
      // Enviados), inclusive o que falhou: a lista de lá não pode ficar com a
      // foto de antes do envio.
      qc.invalidateQueries({ queryKey: CHAVE_EMAIL_ENVIOS });
    }
  };

  // A chave do React Query é este objeto inteiro, então o filtro novo já
  // invalida a consulta sozinho.
  // No calendário, o primeiro clique já filtra aquele dia e o segundo fecha o
  // período (como no Funil e na Agenda): sem o último dia, o fim é o próprio
  // primeiro dia. Vazio, nenhum dos dois vai para o banco.
  const filtro = {
    busca, conta, origem,
    de: periodo.de,
    ate: periodo.de ? periodo.ate || periodo.de : '',
  };

  // O endereço de quem está na confirmação, conferido no navegador. Junto com os
  // motivos da prévia, é o que trava o Enviar: deixou de ser só aviso.
  const endereco = validarEndereco(enviarPara?.email);
  const envioBloqueado = !endereco.ok || !!previa.data?.bloqueado
    || motivosQueTravam('automatico', previa.data?.motivos_bloqueio ?? []).length > 0;

  const { data, isLoading: buscando } = useQuery({
    queryKey: ['guru-clientes-ofertas', filtro, campo, asc, pagina],
    queryFn: () => listarClientesOfertas(filtro, pagina, campo, asc),
    placeholderData: keepPreviousData,
    enabled: ordemPronta,
  });
  // Esperando a ordem também é "carregando": desligada, a consulta não conta
  // como carregando, e a tela diria "Nenhuma compra aprovada ainda".
  const isLoading = buscando || !ordemPronta;

  const linhas = data?.linhas ?? [];
  const total = data?.total ?? 0;
  // Sem dado e sem estar carregando, a consulta falhou: a tela diz isso, em
  // vez de "nenhuma compra". O caso que mais pesa é o período escolhido com o
  // banco ainda sem p_de e p_ate (site publicado antes, ou o ROLLBACK rodado
  // com o site novo no ar): o PostgREST recusa e a lista vinha vazia.
  const falhou = !isLoading && !data;
  const ultima = Math.max(0, Math.ceil(total / POR_PAGINA) - 1);

  // Ordem nova volta à primeira página: a página 7 de outra ordem não é
  // continuação de nada.
  const ordenar = (novo: OrdemClienteOferta) => {
    ordenarTabela(novo);
    setPagina(0);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* O contador é indivisível (`shrink-0 whitespace-nowrap`): sem isso ele
          era o primeiro a ser espremido quando faltava espaço, e colado na
          borda direita era o primeiro a ser cortado. */}
      {/* No celular, busca, Origem e o ícone de atualizar dividem a primeira
          linha (pedido do dono em 15/09/2026), o período fica com a segunda
          inteira e o contador desce sozinho. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:flex sm:flex-wrap">
        <CampoBusca
          value={busca}
          onChange={(v) => { setBusca(v); setPagina(0); }}
          placeholder="Buscar por nome, e-mail, telefone, produto ou oferta..."
          className="sm:min-w-[220px] sm:max-w-96 sm:flex-1"
        />
        {/* No computador o período vem logo depois da busca, junto dos outros
            filtros. No celular o `order` o leva para a linha de baixo: sem
            ele, o período no meio da grade empurrava a Origem e o atualizar
            para fora da primeira linha. Com o rótulo inteiro (`compacto`
            desligado), porque lá a linha é só dele. */}
        <FiltroPeriodo
          valor={periodo}
          onChange={(v) => { setPeriodo(v); setPagina(0); }}
          compacto={false}
          // A tabela tem duas datas (Compra e Inscrição): a dica diz qual é.
          titulo="data da compra"
          className="order-1 col-span-3 sm:order-none sm:w-48 sm:shrink-0"
        />
        {/* O filtro de plataforma fica À VISTA, e não só no cabeçalho da coluna
            Origem: no celular a coluna some e o filtro sumia junto. As opções
            são fixas (o Kirvano aparece antes da primeira venda dele). */}
        <FiltroDropdown
          opcoes={OPCOES_ORIGEM}
          valores={origem ? [origem] : []}
          onChange={(v) => { setOrigem((v.slice(-1)[0] ?? '') as '' | Origem); setPagina(0); }}
          rotuloTodos="Origem"
          // A opção que limpa se chama "Todos" (pedido do dono em 16/09/2026).
          rotuloOpcaoTodos="Todos"
          title="Filtrar pela plataforma onde a pessoa comprou"
          // Largura fixa também no celular, do tamanho do "Kirvano" (o nome
          // mais comprido): com a largura vinda do texto, escolher Guru
          // encolhia o botão e a busca ao lado mudava de tamanho (16/09/2026).
          className="w-28 sm:w-32"
        />
        <BotaoBuscarVendas compacto />
        {!!total && (
          // `ml-auto` empurra para a direita; `shrink-0 whitespace-nowrap`
          // garante que ele não é espremido nem quebrado ao chegar lá — sem os
          // dois, colado na borda, era o primeiro a ser cortado.
          <span className="order-2 col-span-3 shrink-0 whitespace-nowrap text-[12.5px] tabular-nums text-muted-foreground sm:order-none sm:ml-auto">
            {total.toLocaleString('pt-BR')} {total === 1 ? 'compra aprovada' : 'compras aprovadas'}
          </span>
        )}
      </div>

      {isLoading && !linhas.length && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {falhou && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-[13px] text-destructive">
          Não foi possível carregar as compras.
        </p>
      )}
      {!isLoading && !falhou && !linhas.length && (
        <p className="py-6 text-sm text-muted-foreground">
          {/* A origem entra no teste: filtrar por Kirvano sem venda nenhuma
              dizia "Nenhuma compra aprovada ainda", que é mentira sobre a base
              inteira. O período também: um dia sem venda não é base vazia.
              Só com o período a frase fala dele; com mais algum filtro junto,
              pode haver compra no período que o outro filtro tirou. */}
          {busca || conta || origem
            ? 'Ninguém com esse filtro.'
            : periodo.de
              ? 'Nenhuma compra aprovada neste período.'
              : 'Nenhuma compra aprovada ainda.'}
        </p>
      )}

      {/* Duas regras de largura, uma por tela.

          Celular: `table-fixed` com largura em % no `<th>`. São só três
          colunas (Nome, Regra+ e Enviar) e elas somam 100%: a tabela vale a
          largura da tela e não rola para o lado.

          Do `md` para cima: `table-auto` e NADA cortado (pedido do dono em
          16/09/2026, "conseguir ver completo as infos"). Datas, telefone,
          origem e as duas colunas de ação não quebram e ficam do tamanho
          delas; nome, e-mail, produto e oferta quebram linha e dividem o que
          sobra na proporção do texto de cada um. Antes a largura era em % fixo
          com o texto cortado em uma ou duas linhas; a largura pelo conteúdo
          tinha sido abandonada porque, com o texto sem quebrar, a tabela
          pedia ~1140px. Quebrando, o mínimo dela fica bem abaixo disso.

          Largura no `<th>` e não em `<colgroup>` porque aqui as colunas somem
          por breakpoint: o `<col>` não some junto com o `hidden` da célula e o
          mapeamento coluna→célula desanda. */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full table-fixed text-sm md:table-auto">
          <thead>
            <tr className={CABECALHO}>
              <Th campo="compra" atual={campo} asc={asc} onOrdenar={ordenar}
                className="hidden whitespace-nowrap md:table-cell">Compra</Th>
              {/* Inscrição só do lg: num tablet (768px) os 90px dela deixavam o
                  produto com 130px e até sete linhas. Ela continua no pop-up. */}
              <Th campo="inscricao" atual={campo} asc={asc} onOrdenar={ordenar}
                className="hidden whitespace-nowrap lg:table-cell">Inscrição</Th>
              {/* No celular são só três colunas (Nome, Regra+ e Enviar) e elas
                  somam 100%. Produto saiu de lá: com ele os rótulos Regra+ e
                  Enviar ficavam um em cima do outro. */}
              <Th campo="nome" atual={campo} asc={asc} onOrdenar={ordenar}
                className="w-[48%] whitespace-nowrap md:w-auto xl:w-[12%]">Nome</Th>
              {/* E-mail e telefone numa coluna só. Com tudo inteiro (sem
                  cortar), os 130px do telefone numa coluna própria faziam o
                  e-mail quebrar em até cinco linhas. Abaixo do xl os dois
                  ficam debaixo do nome. */}
              <Th className="hidden whitespace-nowrap xl:table-cell xl:w-[17%]">Contato</Th>
              <Th campo="produto" atual={campo} asc={asc} onOrdenar={ordenar}
                className="hidden whitespace-nowrap md:table-cell xl:w-[18%]">Produto</Th>
              <Th campo="oferta" atual={campo} asc={asc} onOrdenar={ordenar}
                className="hidden whitespace-nowrap xl:table-cell xl:w-[18%]">Oferta</Th>
              {/* Origem fecha o bloco do que foi comprado (Produto, Oferta,
                  Origem) e deixa Regra+ e Enviar juntas no fim, que são as duas
                  de ação. Não ordena: ordenar por plataforma não responde
                  pergunta nenhuma. O filtro dela mora na barra de cima, à vista
                  também no celular, onde a coluna some e a origem aparece ao
                  abrir a linha. */}
              <Th className="hidden whitespace-nowrap md:table-cell">Origem</Th>
              <FiltroDaColuna
                rotulo="Regra+"
                opcoes={[{ value: 'sim', label: 'Sim' }, { value: 'nao', label: 'Não' }]}
                valor={conta}
                onChange={(v) => { setConta(v as '' | 'sim' | 'nao'); setPagina(0); }}
                className="w-[26%] whitespace-nowrap md:w-auto"
              />
              {/* 26% no celular: o rótulo "Enviar" mais a seta de ordenação
                  precisam de uns 70px, e com menos escapavam pela direita (em 320px, 26% dá 75px). */}
              <Th campo="email" atual={campo} asc={asc} onOrdenar={ordenar}
                className="w-[26%] whitespace-nowrap md:w-auto">Enviar</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              // A chave é a transação: o mesmo cliente repete de propósito, uma
              // linha por oferta comprada.
              <Fragment key={l.transacao_id}>
              <tr
                onClick={() => abrirLinha(l)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirLinha(l); } }}
                tabIndex={0}
                title={celular ? undefined : 'Ver os dados completos'}
                aria-expanded={celular ? aberta === l.transacao_id : undefined}
                className={cn(
                  'cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-primary/[0.03] focus:outline-none focus-visible:bg-primary/[0.05]',
                  celular && aberta === l.transacao_id && 'border-b-0 bg-primary/[0.04]',
                )}>
                {/* A data da COMPRA é a que sempre existe, e é por ela que a
                    lista abre ordenada — "quem comprou por último" é a pergunta
                    do dia. A inscrição pode estar vazia: ela vem do cadastro do
                    contato no Guru, que é outra chamada. */}
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 align-top tabular-nums text-foreground md:table-cell">
                  {dia(l.comprada_em)}
                </td>
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 align-top tabular-nums text-muted-foreground lg:table-cell">
                  {dia(l.cadastro_guru)}
                </td>
                <td className="px-2 py-2.5 sm:px-3 align-top">
                  <span className="flex items-start gap-1.5">
                    {/* A seta só existe no celular: é o sinal de que a linha
                        abre. No computador o clique abre o pop-up. */}
                    <ChevronRight aria-hidden className={cn(
                      'mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform md:hidden',
                      aberta === l.transacao_id && 'rotate-90',
                    )} />
                    <span className="min-w-0 flex-1">
                      {/* Aberta, o nome quebra em vez de cortar: no celular não
                          há pop-up nem `title` que o toque mostre, e era o único
                          lugar em que o nome inteiro não aparecia. */}
                      {/* Do md para cima nada é cortado (16/09/2026). */}
                      <span className={cn(
                        'block font-medium text-foreground',
                        celular && aberta === l.transacao_id
                          ? '[overflow-wrap:anywhere]'
                          : 'truncate md:min-w-[9rem] md:overflow-visible md:whitespace-normal md:break-words',
                      )} title={l.nome ?? ''}>
                        {l.nome || ''}
                      </span>
                      {/* O e-mail volta para debaixo do nome quando a coluna dele
                          sai. */}
                      <span className="block truncate text-[11.5px] text-muted-foreground md:overflow-visible md:whitespace-normal md:[overflow-wrap:anywhere] xl:hidden"
                        title={l.email ?? ''}>
                        <EmailQuebravel email={l.email} />
                      </span>
                      {/* E o telefone também, entre o md e o xl. */}
                      {l.telefone && (
                        <span className="hidden whitespace-nowrap text-[11.5px] tabular-nums text-muted-foreground md:block xl:hidden">
                          {formatarTelefone(l.telefone)}
                        </span>
                      )}
                    </span>
                  </span>
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 align-top text-muted-foreground xl:table-cell">
                  {/* Largura mínima: o e-mail comum cabe em uma linha e o
                      comprido quebra antes do @, não no meio do nome. */}
                  {/* Fonte menor que a do nome (pedido do dono em 16/09/2026),
                      no tamanho da oferta. */}
                  <span className="block min-w-[12rem] text-[12px] leading-[15px] [overflow-wrap:anywhere]">
                    <EmailQuebravel email={l.email} />
                  </span>
                  {l.telefone && (
                    <span className="mt-0.5 block whitespace-nowrap text-[11.5px] leading-[14px] tabular-nums">
                      {formatarTelefone(l.telefone)}
                    </span>
                  )}
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 align-top md:table-cell">
                  {/* Fonte do tamanho do contato (16/09/2026): produto como o
                      e-mail, oferta como o telefone.
                      Inteiro, quebrando linha: o que distingue um produto do
                      outro mora no FIM do nome (o ano, o lote, o BLACK), e os
                      campeões de venda dividem os primeiros ~40 caracteres. Cortado
                      em duas linhas, dezenas de linhas diziam a mesma coisa. */}
                  <span className="block break-words text-[12px] leading-[15px] text-foreground">
                    {l.produto_nome || ''}
                  </span>
                  <span className="mt-0.5 block break-words text-[11.5px] leading-[14px] text-muted-foreground xl:hidden">
                    {l.oferta_nome || ''}
                  </span>
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 align-top text-muted-foreground xl:table-cell">
                  <span className="block break-words text-[11.5px] leading-[14px]">
                    {l.oferta_nome || ''}
                  </span>
                </td>
                {/* A plataforma que vendeu. Texto simples, sem selo: ela não é
                    um estado bom ou ruim, é só de onde a compra veio. */}
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 align-top text-muted-foreground md:table-cell">
                  {nomeDaOrigem(l.origem)}
                </td>
                <td className="px-2 py-2.5 sm:px-3 align-top">
                  {/* Conta no Regra+. Hoje é "não" para todo mundo: a importação
                      é só de dado, e promover comprador a usuário é ação
                      explícita e posterior. */}
                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    l.tem_conta
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-muted text-muted-foreground'
                  }`}>
                    {l.tem_conta ? 'Sim' : 'Não'}
                  </span>
                </td>
                {/* Verde = esta pessoa já recebeu e-mail nosso; cinza = nunca.
                    O estado vem de `guru_envio_email`, casado pelo e-mail — e
                    não pelo id de usuário, que é nulo para quem ainda não tem
                    conta, ou seja, para todo mundo hoje. */}
                <td className="px-2 py-2.5 sm:px-3 align-top">
                  {/* Habilitado para quem tem e para quem NÃO tem conta: o envio
                      automático cria a conta com o acesso das compras. Com o
                      envio desligado ele continua abrindo a confirmação, que só
                      mostra a prévia e trava o botão de enviar. */}
                  <button
                    type="button"
                    // Sem o `stopPropagation` o clique subia para a linha e
                    // abria o pop-up de detalhes junto com a confirmação.
                    onClick={(e) => { e.stopPropagation(); setEnviarPara(l); }}
                    onKeyDown={(e) => e.stopPropagation()}
                    disabled={!l.email || enviando === l.email}
                    title={!ENVIO_LIBERADO
                      ? 'Envio desligado até ser liberado. Clique para ver o que seria enviado.'
                      : l.email_enviado_em
                        ? `Já enviado em ${dia(l.email_enviado_em)}. Clique para enviar de novo.`
                        // Sem distinguir por `tem_conta`: ela vem do comprador
                        // ligado (`guru_compradores.user_id`), e uma conta que
                        // existe sem estar ligada ganharia a promessa errada de
                        // "criar a conta". Quem diz o que sai é a prévia.
                        : 'Enviar o e-mail de acesso'}
                    className={`rounded-md p-1.5 transition-colors disabled:opacity-40 ${
                      l.email_enviado_em
                        ? 'text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400'
                        : 'text-muted-foreground hover:bg-primary/10 hover:text-primary'
                    }`}
                  >
                    <Send className={`h-4 w-4 ${enviando === l.email ? 'animate-pulse' : ''}`} />
                  </button>
                </td>
              </tr>
              {/* Só no celular, onde a tabela tem três colunas: o colSpan
                  precisa ser esse número. Com table-fixed, um colSpan maior que
                  as colunas visíveis cria colunas vazias que roubam largura das
                  de verdade (o mesmo defeito que a lista de usuários teve). */}
              {celular && aberta === l.transacao_id && (
                <tr className="border-b border-border/60 bg-primary/[0.04] last:border-0">
                  <td colSpan={3} className="px-3 pb-3 pt-0">
                    <div className="rounded-lg border border-border/60 bg-background p-3">
                      <DadosDoCliente linha={l} noCelular />
                    </div>
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {total > POR_PAGINA && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[12px] tabular-nums text-muted-foreground">
            {pagina * POR_PAGINA + 1} a {Math.min((pagina + 1) * POR_PAGINA, total)} de {total.toLocaleString('pt-BR')}
          </span>
          <div className="flex gap-1">
            <button type="button" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" disabled={pagina >= ultima} onClick={() => setPagina(pagina + 1)}
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <DetalheDoCliente linha={detalhe} onOpenChange={(o) => { if (!o) setDetalhe(null); }} />

      {/* O nome e o e-mail no texto de propósito: quem confirma precisa ver
          para QUEM vai, não só que "vai enviar um e-mail". O resto é a prévia,
          e o botão só destrava com ela carregada: o aviso de "sem acesso" tem
          de ser lido antes do clique. */}
      <ConfirmDialog
        open={!!enviarPara}
        onOpenChange={(o) => { if (!o) setEnviarPara(null); }}
        title="Enviar acesso por e-mail"
        description={`${enviarPara?.nome || 'Cliente sem nome'} · ${enviarPara?.email ?? ''}`}
        confirmLabel="Enviar agora"
        confirmDisabled={!ENVIO_LIBERADO || !previa.data || previa.isFetching || previa.isError || envioBloqueado}
        onConfirm={confirmarEnvio}
      >
        {enviarPara && (
          <PreviaDoEnvio
            endereco={endereco}
            previa={previa.data}
            // Reabrir a mesma pessoa traz a prévia antiga do cache enquanto a
            // nova chega. Mostrar a antiga nesse meio tempo diria "ela ainda
            // não tem conta" de alguém que acabou de ganhar uma; o botão já
            // fica travado, e a tela diz que está consultando.
            carregando={previa.isFetching || (!previa.data && !previa.isError)}
            erro={previa.error}
            jaEnviadoEm={enviarPara.email_enviado_em}
          />
        )}
      </ConfirmDialog>
    </div>
  );
}
