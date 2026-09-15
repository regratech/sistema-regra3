// Configurações, E-mails, Enviados: a auditoria de cada e-mail que o sistema
// mandou (ou tentou mandar).
//
// DECISÃO DO DONO (14/09/2026): data e hora, destinatário, modelo, origem, quem
// disparou, situação com o motivo da falha, id do provedor e o CORPO como saiu.
// O link de acesso e o código de uso único NÃO são guardados: no corpo eles
// viram um marcador visível. É credencial, e esta tela é lida por gente.
//
// Só lê. Quem grava é o servidor (gancho do Supabase Auth e aviãozinho), e as
// RPCs recusam quem não é admin. Paginado e filtrado no banco, como as listas
// das plataformas: a tabela cresce todo dia e filtrar a página no navegador
// daria a impressão de que o que não está na página não existe.
import { useEffect, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { OrigemDeEmail, SituacaoDeEnvio } from '@/lib/email-envio';
import { MARCADOR_CODIGO, MARCADOR_LINK } from '@/lib/email-envio';
import {
  CHAVE_EMAIL_ENVIOS, ENVIOS_POR_PAGINA, OPCOES_DE_ORIGEM, OPCOES_DE_SITUACAO, ROTULO_DA_SITUACAO,
  dataHoraDeBrasilia, listarEnvios, mensagemDeErroDaAuditoria, rotuloDaOrigem, rotuloDoLink, verEnvio,
  type EnvioDeEmail,
} from '@/lib/email-auditoria';

const CABECALHO =
  'border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground';

/** Quanto a busca espera a pessoa parar de digitar antes de ir ao banco. */
const ESPERA_DA_BUSCA_MS = 300;

/** Quem disparou, ou o porquê de não saber. */
const quemDisparou = (e: EnvioDeEmail): string =>
  e.disparado_por_nome || (e.disparado_por ? 'Conta sem perfil' : 'Sem registro');

/**
 * O selo da situação. O motivo da falha vai no `title` (passar o mouse) e num
 * "i" ao lado (tocar, no celular, onde não existe passar o mouse).
 */
function SeloDaSituacao({ situacao, erro }: { situacao: string; erro: string | null }) {
  const rotulo = ROTULO_DA_SITUACAO[situacao as SituacaoDeEnvio] ?? situacao;
  const cor =
    situacao === 'enviado' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
      : situacao === 'falhou' ? 'bg-destructive/15 text-destructive'
      : 'bg-muted text-muted-foreground';
  const title =
    situacao === 'falhou' ? (erro ? `Motivo: ${erro}` : 'O motivo não foi registrado.')
      : situacao === 'ignorado' ? 'Aviso do Supabase Auth sem modelo no sistema. Nada foi enviado.'
      : 'O provedor aceitou o e-mail.';
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      <span title={title} className={cn('truncate rounded-full px-2 py-0.5 text-[11px] font-semibold', cor)}>
        {rotulo}
      </span>
      {situacao === 'falhou' && erro && (
        <InfoDica compacto rotulo="Motivo da falha">{erro}</InfoDica>
      )}
    </span>
  );
}

export default function EmailsEnviados() {
  const [periodo, setPeriodo] = useState<Periodo>(PERIODO_VAZIO);
  const [origem, setOrigem] = useState<'' | OrigemDeEmail>('');
  const [situacao, setSituacao] = useState<'' | SituacaoDeEnvio>('');
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [pagina, setPagina] = useState(0);
  const [aberto, setAberto] = useState<EnvioDeEmail | null>(null);

  // Sem a espera, cada letra digitada virava uma consulta, e a lista piscava
  // mostrando o resultado de "m", "ma", "mar" antes de "maria".
  useEffect(() => {
    const t = setTimeout(() => setBuscaAplicada(busca), ESPERA_DA_BUSCA_MS);
    return () => clearTimeout(t);
  }, [busca]);

  // A chave do React Query leva o filtro inteiro: mudar qualquer filtro já é
  // uma consulta nova. `staleTime: 0` porque é auditoria: quem abre a subaba
  // quer ver o que acabou de sair, e não a foto de um minuto atrás. Sem
  // `retry`: com a RPC ainda não instalada, o recado aparece na hora em vez de
  // depois de tentativas que não vão dar certo.
  const filtro = { periodo, origem, situacao, busca: buscaAplicada };
  const { data, isLoading, isError, error } = useQuery({
    queryKey: [...CHAVE_EMAIL_ENVIOS, 'lista', filtro, pagina],
    queryFn: () => listarEnvios(filtro, pagina),
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
  });

  const linhas = data?.linhas ?? [];
  const total = data?.total ?? 0;
  const ultima = Math.max(0, Math.ceil(total / ENVIOS_POR_PAGINA) - 1);
  const filtrando = !!(origem || situacao || buscaAplicada.trim());

  const abrir = (e: EnvioDeEmail) => setAberto(e);

  return (
    <div className="flex flex-col gap-3">
      {/* Celular: dois controles por linha, como no resto do sistema. A busca
          fica com quase a linha toda (um e-mail não cabe em meia tela) e o
          período vira só o ícone do calendário ao lado dela, como no
          Calendário; com o rótulo inteiro, "Todas as datas" era cortado.
          Do `sm` para cima o `contents` desfaz a caixa e tudo vira uma faixa. */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <div className="col-span-2 flex min-w-0 gap-2 sm:contents">
          <CampoBusca
            value={busca}
            onChange={(v) => { setBusca(v); setPagina(0); }}
            placeholder="Buscar por nome ou e-mail..."
            title="Buscar por nome ou e-mail de quem recebeu"
            className="flex-1 sm:w-72 sm:flex-none"
          />
          <FiltroPeriodo
            valor={periodo}
            onChange={(v) => { setPeriodo(v); setPagina(0); }}
            className="sm:w-48"
          />
        </div>
        <FiltroDropdown
          opcoes={OPCOES_DE_ORIGEM}
          valores={origem ? [origem] : []}
          onChange={(v) => { setOrigem((v.slice(-1)[0] ?? '') as '' | OrigemDeEmail); setPagina(0); }}
          rotuloTodos="Todas as origens"
          rotuloTodosCurto="Origem"
          title="Filtrar pelo ponto do sistema de onde o e-mail saiu"
          classeMenu="w-[250px]"
          className="sm:w-56"
        />
        <FiltroDropdown
          opcoes={OPCOES_DE_SITUACAO}
          valores={situacao ? [situacao] : []}
          onChange={(v) => { setSituacao((v.slice(-1)[0] ?? '') as '' | SituacaoDeEnvio); setPagina(0); }}
          rotuloTodos="Todas as situações"
          rotuloTodosCurto="Situação"
          title="Filtrar pela situação do envio"
          className="sm:w-48"
        />
        {!!total && (
          <span className="self-center whitespace-nowrap text-[12.5px] tabular-nums text-muted-foreground sm:ml-auto">
            {total.toLocaleString('pt-BR')} {total === 1 ? 'e-mail' : 'e-mails'}
          </span>
        )}
      </div>

      {isError && (
        <p className="rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[13px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
          {mensagemDeErroDaAuditoria(error)}
        </p>
      )}
      {isLoading && !linhas.length && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && !isError && !linhas.length && (
        <p className="py-6 text-sm text-muted-foreground">
          {periodo.de
            ? 'Nenhum e-mail enviado neste período.'
            : filtrando
              ? 'Nenhum e-mail com esse filtro.'
              : 'Nenhum e-mail enviado ainda.'}
        </p>
      )}

      {!!linhas.length && (
        // `table-fixed` com largura em % no `<th>`: a tabela vale a largura do
        // pai em qualquer tela e as colunas que não cabem SOMEM por breakpoint
        // (o que elas diziam desce para debaixo do nome). A rolagem lateral
        // fica só como rede de segurança, dentro da própria caixa.
        // A coluna da data precisa de uns 130px ("14/09/2026 20:53" não
        // quebra): com 17% no md e 14% no lg ela ficava com 120px a 125px na
        // borda de cada faixa, e a hora invadia o nome do destinatário. No
        // celular o selo cabe em 30%, e o que sobra vai para o nome e a origem.
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className={CABECALHO}>
                <th className="hidden px-2 py-2.5 sm:px-3 md:table-cell md:w-[20%] lg:w-[15%]">Data e hora</th>
                <th className="w-[70%] px-2 py-2.5 sm:px-3 md:w-[38%] lg:w-[24%]">Destinatário</th>
                <th className="hidden px-2 py-2.5 sm:px-3 lg:table-cell lg:w-[15%]">Modelo</th>
                <th className="hidden px-2 py-2.5 sm:px-3 md:table-cell md:w-[25%] lg:w-[18%]">Origem</th>
                <th className="w-[30%] px-2 py-2.5 sm:px-3 md:w-[17%] lg:w-[12%]">Situação</th>
                <th className="hidden px-2 py-2.5 sm:px-3 lg:table-cell lg:w-[16%]">
                  <span className="inline-flex items-center gap-1">
                    Quem disparou
                    <InfoDica compacto rotulo="Sobre quem disparou">
                      Só fica registrado quando o pedido passa pelo servidor do sistema: o aviãozinho
                      da lista de clientes e o Novo usuário. No esqueci minha senha, no envelope e em
                      Meus dados o navegador pede direto ao Supabase, que não diz quem clicou.
                    </InfoDica>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((e) => (
                <tr
                  key={e.id}
                  tabIndex={0}
                  title="Ver o e-mail"
                  onClick={() => abrir(e)}
                  onKeyDown={(ev) => {
                    // Só quando o foco está na PRÓPRIA linha. Com o foco no "i"
                    // do motivo da falha, o Enter subia até aqui, o
                    // preventDefault matava o clique do "i" e abria o e-mail.
                    if (ev.target !== ev.currentTarget) return;
                    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrir(e); }
                  }}
                  className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-primary/[0.03] focus:bg-primary/[0.04] focus:outline-none"
                >
                  <td className="hidden whitespace-nowrap px-2 py-2.5 align-top tabular-nums text-foreground sm:px-3 md:table-cell">
                    {dataHoraDeBrasilia(e.criado_em)}
                  </td>
                  <td className="px-2 py-2.5 align-top sm:px-3">
                    <span className="block truncate font-medium text-foreground" title={e.para_nome || e.para}>
                      {e.para_nome || e.para}
                    </span>
                    {e.para_nome && (
                      <span className="block truncate text-[11.5px] text-muted-foreground" title={e.para}>
                        {e.para}
                      </span>
                    )}
                    {/* No celular a data e a origem descem para cá: sem elas a
                        linha não diz nem quando nem de onde. */}
                    <span className="block truncate text-[11.5px] tabular-nums text-muted-foreground md:hidden">
                      {dataHoraDeBrasilia(e.criado_em)} · {rotuloDaOrigem(e.origem)}
                    </span>
                  </td>
                  <td className="hidden px-2 py-2.5 align-top text-muted-foreground sm:px-3 lg:table-cell">
                    <span className="block truncate" title={e.modelo_nome || e.modelo || ''}>
                      {e.modelo_nome || e.modelo || 'Nenhum'}
                    </span>
                  </td>
                  <td className="hidden px-2 py-2.5 align-top text-muted-foreground sm:px-3 md:table-cell">
                    <span className="block truncate" title={rotuloDaOrigem(e.origem)}>{rotuloDaOrigem(e.origem)}</span>
                    {/* Entre o md e o lg a coluna Modelo some e o nome dele vem
                        para debaixo da origem. */}
                    <span className="block truncate text-[11.5px] lg:hidden">{e.modelo_nome || e.modelo || ''}</span>
                  </td>
                  <td className="px-2 py-2.5 align-top sm:px-3">
                    <SeloDaSituacao situacao={e.situacao} erro={e.erro} />
                  </td>
                  <td className="hidden px-2 py-2.5 align-top sm:px-3 lg:table-cell">
                    <span className={cn('block truncate', e.disparado_por_nome ? 'text-foreground' : 'text-muted-foreground')}>
                      {quemDisparou(e)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > ENVIOS_POR_PAGINA && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[12px] tabular-nums text-muted-foreground">
            {pagina * ENVIOS_POR_PAGINA + 1} a {Math.min((pagina + 1) * ENVIOS_POR_PAGINA, total)} de {total.toLocaleString('pt-BR')}
          </span>
          <div className="flex gap-1">
            <button type="button" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}
              title="Página anterior"
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" disabled={pagina >= ultima} onClick={() => setPagina(pagina + 1)}
              title="Próxima página"
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <DetalheDoEnvio envio={aberto} onFechar={() => setAberto(null)} />
    </div>
  );
}

/** Um par rótulo e valor no detalhe do envio. */
function Dado({ rotulo, children, largo = false }: { rotulo: string; children: React.ReactNode; largo?: boolean }) {
  return (
    <div className={cn('min-w-0', largo && 'col-span-2')}>
      <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</dt>
      <dd className="break-words text-[12.5px] text-foreground">{children}</dd>
    </div>
  );
}

/**
 * O detalhe de um envio, com o corpo.
 *
 * Os dados da linha aparecem na hora (já vieram da lista) e o corpo chega
 * depois, por `email_ver_envio`: a lista não traz o HTML porque ele pesa e só se
 * abre um por vez.
 *
 * O corpo roda num `<iframe sandbox="">` via `srcdoc`: sem scripts, sem
 * formulários, sem navegação e SEM `allow-same-origin`, então o HTML não
 * enxerga a sessão do sistema. É HTML que passou por variáveis preenchidas com
 * dado de fora (nome digitado pela pessoa), e o isolamento sai de graça.
 */
function DetalheDoEnvio({ envio, onFechar }: { envio: EnvioDeEmail | null; onFechar: () => void }) {
  // O último envio aberto fica guardado enquanto o diálogo FECHA. Sem isto, no
  // clique do X o `envio` virava null na hora, a consulta perdia a chave e,
  // durante a animação de saída, o diálogo piscava "(Sem assunto)" e "O corpo
  // deste e-mail não foi guardado." sobre um e-mail que tinha corpo.
  const [mostrado, setMostrado] = useState<EnvioDeEmail | null>(envio);
  if (envio && envio !== mostrado) setMostrado(envio);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: [...CHAVE_EMAIL_ENVIOS, 'ver', mostrado?.id],
    queryFn: () => verEnvio(mostrado!.id),
    enabled: !!envio,
    staleTime: 0,
    retry: false,
  });

  const linha = data ?? mostrado;

  return (
    <Dialog open={!!envio} onOpenChange={(o) => { if (!o) onFechar(); }}>
      {/* Altura fixa, como na pré-visualização dos modelos: o `flex-1` do
          iframe precisa de uma altura para dividir, senão ele cai nos 150px
          padrão e o e-mail vira uma fatia. */}
      {/* Sem foco automático: o primeiro elemento focável é o "i" do título, e
          o anel de foco nele parecia um aviso aceso ao abrir. O foco continua
          preso no diálogo, e o Tab chega a ele normalmente. */}
      <DialogContent
        className="glass-strong flex h-[90dvh] flex-col sm:max-w-3xl"
        onOpenAutoFocus={(ev) => ev.preventDefault()}
      >
        <DialogHeader>
          <TituloComDica
            className="pr-6 text-base font-semibold leading-snug text-foreground"
            dica={
              <>
                Por segurança, o link de acesso e os códigos de uso único não são guardados. No corpo
                abaixo eles aparecem como <strong>{MARCADOR_LINK}</strong> e <strong>{MARCADOR_CODIGO}</strong>.
                O resto é o e-mail como saiu.
              </>
            }
          >
            {/* `whitespace-normal` porque o DialogTitle vem com `truncate`: o
                assunto comprido não quebrava, passava por cima do "i" e era
                cortado. Aqui o assunto inteiro importa, então ele quebra. */}
            <span className="min-w-0 whitespace-normal break-words">{linha?.assunto || '(Sem assunto)'}</span>
          </TituloComDica>
        </DialogHeader>

        {linha && (
          // Rola por dentro quando a tela é baixa: o corpo do e-mail é o que
          // mais importa aqui e não pode ser espremido pelos dados.
          <dl className="grid max-h-[38%] shrink-0 grid-cols-2 gap-x-4 gap-y-2 overflow-y-auto sm:grid-cols-4">
            <Dado rotulo="Data e hora">{dataHoraDeBrasilia(linha.criado_em)}</Dado>
            <Dado rotulo="Situação"><SeloDaSituacao situacao={linha.situacao} erro={linha.erro} /></Dado>
            <Dado rotulo="Destinatário" largo>
              {linha.para_nome && <span className="block">{linha.para_nome}</span>}
              <span className={cn('block break-all', linha.para_nome && 'text-muted-foreground')}>{linha.para}</span>
            </Dado>
            <Dado rotulo="Modelo">{linha.modelo_nome || linha.modelo || 'Nenhum'}</Dado>
            <Dado rotulo="Origem">{rotuloDaOrigem(linha.origem)}</Dado>
            <Dado rotulo="Quem disparou">{quemDisparou(linha)}</Dado>
            <Dado rotulo="Botão do e-mail">{rotuloDoLink(linha.link_tipo)}</Dado>
            {linha.tipo_auth && <Dado rotulo="Pedido do Supabase Auth"><span className="font-mono">{linha.tipo_auth}</span></Dado>}
            <Dado rotulo="Provedor" largo={!linha.tipo_auth}>
              {linha.provedor || 'Nenhum'}
              {linha.provedor_id && <span className="block font-mono text-[11.5px] text-muted-foreground">{linha.provedor_id}</span>}
            </Dado>
            {linha.situacao === 'falhou' && (
              <div className="col-span-2 min-w-0 sm:col-span-4">
                <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">Motivo da falha</dt>
                <dd className="break-words text-[12.5px] text-destructive">{linha.erro || 'O motivo não foi registrado.'}</dd>
              </div>
            )}
          </dl>
        )}

        {isLoading ? (
          <p className="py-6 text-sm text-muted-foreground">Carregando o corpo do e-mail…</p>
        ) : isError ? (
          <p className="py-6 text-sm text-muted-foreground">{mensagemDeErroDaAuditoria(error)}</p>
        ) : data === null ? (
          <p className="py-6 text-sm text-muted-foreground">Este envio não foi encontrado.</p>
        ) : data?.html ? (
          <iframe
            title="Corpo do e-mail enviado"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={data.html}
            className="min-h-0 w-full flex-1 rounded-lg border border-border bg-white"
          />
        ) : (
          <p className="py-6 text-sm text-muted-foreground">
            {linha?.situacao === 'ignorado'
              ? 'Nada foi enviado, então não há corpo para mostrar.'
              : 'O corpo deste e-mail não foi guardado.'}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
