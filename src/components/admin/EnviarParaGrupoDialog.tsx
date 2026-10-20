// Enviar e-mail para quem está num grupo de acesso: abre do botão "Enviar
// e-mail" da lista de usuários do grupo (UsuariosDoGrupoDialog).
//
// DECISÃO DO DONO (15/09/2026): a mensagem é ESCOLHIDA entre as prontas (um
// comunicado escrito em Configurações, E-mails, Comunicados, ou a mensagem de
// acesso, que é o aviãozinho para vários) e só os DONOS das contas recebem.
// Nada sai daqui na hora: "Criar envio" grava um lote que a fila (Edge Function
// email-fila) manda aos poucos, dentro do limite do Resend grátis.
//
// Os NÚMEROS vêm do banco (email_grupo_previa), com a mesma conta que a criação
// do lote faz e nunca da lista da tela: membro de equipe, endereço bloqueado e
// lista de teste só o servidor enxerga direito. A tela manda os user_id visíveis
// só para ESTREITAR (a busca); ao criar, o banco refaz tudo.
//
// A prévia do e-mail roda num `<iframe sandbox>` sem scripts, como em
// Configurações, E-mails, Modelos: o que aparece é o que o cliente de e-mail
// mostraria e o HTML não toca no resto do sistema.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { FlaskConical, Loader2, PauseCircle, Send } from 'lucide-react';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import Selecao, { type OpcaoSelecao } from '@/components/Selecao';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { MARCADOR_LINK, montarComunicado, preencher, valoresDoComunicado } from '@/lib/email-envio';
import { HTML_DE_FABRICA, htmlVigente, listarModelos } from '@/lib/emails';
import {
  CHAVE_COMUNICADOS, CHAVE_ENVIOS_PARA_GRUPOS, criarEnvioParaGrupo, listarComunicados, mensagemDeErroDoEnvio,
  previaDoEnvioParaGrupo,
  type FiltroDoGrupo, type MensagemDoGrupo, type PedidoDeEnvioParaGrupo, type PreviaDoEnvioParaGrupo,
} from '@/lib/email-grupo';
import type { GrupoAcesso } from '@/lib/permissoes';
import molduraBruta from '../../../supabase/emails/moldura/comunicado.html?raw';

/** LF sempre, como em src/lib/emails.ts: no Windows o checkout põe CRLF. */
const MOLDURA = molduraBruta.replace(/\r\n/g, '\n');

/**
 * O endereço do site dentro da prévia. A fila monta os e-mails com o APP_URL do
 * servidor, que é o site no ar; usar a origem da tela mostraria localhost no
 * botão durante o desenvolvimento.
 */
const SITE = 'https://regramais.regra3.com.br';

/** Valor da escolha que quer dizer a mensagem de acesso; o resto é id de comunicado. */
const ACESSO = 'acesso';

type ModeloDeAcesso = 'convite' | 'ampliado';

/** Quem aparece na prévia enquanto a amostra do banco não chega. */
const EXEMPLO = { nome: 'Maria Silva', email: 'maria@exemplo.com.br' };

const ROTULO_DO_FILTRO: Record<FiltroDoGrupo, string> = {
  vigentes: 'com acesso agora',
  vencidos: 'com o acesso vencido',
  todos: 'com acesso ou vencidas',
};

const numero = (n: number) => n.toLocaleString('pt-BR');
const contas = (n: number) => (n === 1 ? '1 conta' : `${numero(n)} contas`);

/** "a, b e c": sem vírgula antes do "e", como pedem as regras de escrita. */
const emFrase = (itens: string[]) =>
  itens.length <= 1 ? (itens[0] ?? '') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;

const quando = (iso: string) => {
  try { return format(parseISO(iso), "dd/MM 'às' HH:mm"); } catch { return ''; }
};

/**
 * Os valores do ASSUNTO, sem escape de HTML: o assunto é texto puro (a fila faz
 * o mesmo) e o React já escapa o que mostra. Escapado, um "&" do nome apareceria
 * como "&amp;".
 */
function valoresDoAssunto(p: { nome: string | null; email: string }): Record<string, string> {
  const nome = (p.nome ?? '').trim().replace(/\s+/g, ' ');
  return {
    Nome: nome || 'cliente',
    PrimeiroNome: nome ? nome.split(' ')[0] : 'cliente',
    Email: (p.email ?? '').trim(),
    SiteURL: SITE,
    ConfirmationURL: MARCADOR_LINK,
  };
}

export default function EnviarParaGrupoDialog({
  grupo, filtro, userIds, open, onOpenChange,
}: {
  grupo: GrupoAcesso | null;
  filtro: FiltroDoGrupo;
  /** Os user_id visíveis na lista, que já refletem a busca. */
  userIds: string[];
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
}) {
  const qc = useQueryClient();
  const [escolha, setEscolha] = useState('');
  /** null: o seletor da prévia de acesso segue o que a maioria recebe. */
  const [modeloVisto, setModeloVisto] = useState<ModeloDeAcesso | null>(null);
  const [criando, setCriando] = useState(false);

  // Chave própria dentro de CHAVE_COMUNICADOS: a subaba Comunicados pode guardar
  // a lista com os arquivados na chave base e aqui só entram os ativos. Quem
  // invalida a chave base atualiza as duas.
  const comunicados = useQuery({
    queryKey: [...CHAVE_COMUNICADOS, 'ativos'],
    queryFn: () => listarComunicados(false),
    enabled: open,
    staleTime: 0,
  });
  const ativos = useMemo(() => (comunicados.data ?? []).filter((c) => !c.arquivado_em), [comunicados.data]);

  const comunicado = escolha && escolha !== ACESSO ? ativos.find((c) => c.id === escolha) ?? null : null;
  const mensagem: MensagemDoGrupo | null = escolha === ACESSO ? 'acesso' : comunicado ? 'comunicado' : null;

  const pedido: PedidoDeEnvioParaGrupo | null = grupo && mensagem
    ? { groupId: grupo.id, filtro, mensagem, comunicadoId: comunicado?.id ?? null, userIds }
    : null;

  // Sem cache, como a prévia das ofertas: entre uma abertura e outra alguém
  // pode ter entrado no grupo ou gasto a cota. A chave leva o pedido inteiro,
  // então trocar a mensagem refaz a conta e o que se cria é o que se viu.
  const previa = useQuery({
    queryKey: ['email-grupo-previa', pedido],
    queryFn: () => previaDoEnvioParaGrupo(pedido!),
    enabled: open && !!pedido,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  // O modelo de acesso que vale hoje: o salvo em Configurações, E-mails, ou o de
  // fábrica enquanto ninguém salvou. Mesma chave da tela de modelos.
  const modelos = useQuery({
    queryKey: ['email-modelos'],
    queryFn: listarModelos,
    enabled: open && mensagem === 'acesso',
  });

  const dados = previa.data;
  const carregandoPrevia = !!pedido && (previa.isFetching || (!dados && !previa.isError));
  const modeloDeAcesso: ModeloDeAcesso =
    modeloVisto ?? (dados && dados.convite === 0 && dados.ampliado > 0 ? 'ampliado' : 'convite');
  const pessoa = dados?.amostra[0] ?? EXEMPLO;

  const email = useMemo(() => {
    if (mensagem === 'comunicado' && comunicado) {
      return {
        assunto: preencher(comunicado.assunto.trim(), valoresDoAssunto(pessoa)),
        html: preencher(
          montarComunicado(MOLDURA, { assunto: comunicado.assunto, texto: comunicado.texto, comBotao: comunicado.com_botao }),
          valoresDoComunicado({ nome: pessoa.nome, email: pessoa.email, siteUrl: SITE }),
        ),
      };
    }
    // Com a leitura dos modelos falhando não há prévia de acesso: cair no HTML de
    // fábrica mostraria um e-mail diferente do que a fila manda (ela usa o SALVO).
    if (mensagem === 'acesso' && !modelos.isLoading && !modelos.isError) {
      const salvo = modelos.data?.find((m) => m.chave === modeloDeAcesso);
      const html = salvo ? htmlVigente(salvo) : (HTML_DE_FABRICA[modeloDeAcesso] ?? '');
      // O link de exemplo não é credencial: no envio de verdade o convite leva um
      // link novo por pessoa e o aviso de acesso ampliado leva a tela de login.
      const link = modeloDeAcesso === 'convite' ? `${SITE}/redefinir-senha#exemplo-de-link` : `${SITE}/login`;
      return {
        assunto: salvo ? preencher(salvo.assunto, valoresDoAssunto(pessoa)) : '',
        html: preencher(html, {
          ...valoresDoComunicado({ nome: pessoa.nome, email: pessoa.email, siteUrl: SITE }),
          ConfirmationURL: link,
        }),
      };
    }
    return null;
  }, [mensagem, comunicado, modelos.isLoading, modelos.isError, modelos.data, modeloDeAcesso, pessoa]);

  // Na mensagem de acesso o que se cria tem de ser o que se viu: sem o modelo
  // carregado (ou com a leitura falhando) o botão fica travado.
  const modeloPendente = mensagem === 'acesso' && (modelos.isLoading || modelos.isError);
  const podeCriar = !!pedido && !!dados && !previa.isFetching && !previa.isError && dados.recebem > 0
    && !modeloPendente && !criando;
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Criar só libera preenchido.
  const faltaMensagem = !mensagem;

  const fechar = (aberto: boolean) => {
    // Enquanto grava, a caixa fica aberta: fechar no meio deixaria sem saber se
    // o envio foi criado.
    if (!aberto && criando) return;
    if (!aberto) { setEscolha(''); setModeloVisto(null); }
    onOpenChange(aberto);
  };

  const criar = async () => {
    if (!pedido || !podeCriar) return;
    setCriando(true);
    try {
      const r = await criarEnvioParaGrupo(pedido);
      qc.invalidateQueries({ queryKey: [...CHAVE_ENVIOS_PARA_GRUPOS] });
      // Verdade com a fila publicada ou não: o lote fica guardado e sai quando a
      // fila rodar (agendador ou "Processar agora"). A lista dos envios fica na
      // subaba Comunicados de Configurações, E-mails.
      const prazo = r.dias_previstos > 1
        ? `Fica na fila e sai aos poucos, em cerca de ${r.dias_previstos} dias de envio.`
        : 'Fica na fila e sai aos poucos.';
      toast.success(r.total === 1 ? 'Envio criado para 1 pessoa' : `Envio criado para ${numero(r.total)} pessoas`, {
        description: `${r.modo === 'teste' ? 'Modo teste: só os e-mails de teste recebem. ' : ''}${prazo} Acompanhe em Configurações, E-mails, Comunicados.`,
      });
      setCriando(false);
      setEscolha('');
      setModeloVisto(null);
      onOpenChange(false);
    } catch (e) {
      toast.error(mensagemDeErroDoEnvio(e));
      setCriando(false);
    }
  };

  const opcoes: OpcaoSelecao[] = [
    ...ativos.map((c) => ({ value: c.id, label: c.nome })),
    { value: ACESSO, label: 'Acesso: convite para criar a senha ou aviso de acesso ampliado' },
  ];

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent className="glass-strong flex max-h-[90dvh] flex-col sm:max-w-2xl" onOpenAutoFocus={(ev) => ev.preventDefault()}>
        <DialogHeader>
          <TituloComDica
            className="pr-6"
            dica={
              <>
                Escolha uma mensagem pronta e crie o envio. Nada sai na hora: o envio fica na fila e os e-mails saem
                aos poucos quando ela roda, dentro do limite do Resend. Só os donos das contas recebem, nunca membro
                de equipe. Antes de cada e-mail o servidor confere de novo se a pessoa continua no grupo, se o
                endereço pode receber e, na mensagem de acesso, se o grupo ainda dá acesso a ela.
              </>
            }
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {grupo ? `Enviar e-mail para ${grupo.name}` : 'Enviar e-mail'}
            </span>
          </TituloComDica>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto text-[13px] leading-relaxed">
          <div className="space-y-1.5">
            {/* span e não label: um label envolvendo o "i" faria o clique na
                palavra abrir a dica em vez de ir para o seletor. */}
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              Mensagem *
              <InfoDica compacto rotulo="De onde vêm as mensagens">
                Os comunicados são escritos em Configurações, E-mails, Comunicados. A mensagem de acesso manda o
                convite para criar a senha a quem ainda não tem senha e o aviso de acesso ampliado, com o botão para
                entrar, a quem já tem. A mensagem de acesso só sai para quem tem acesso ao sistema por este grupo
                agora: vínculo vencido ou grupo sem tela ficam de fora. O comunicado não passa por essa regra.
              </InfoDica>
            </span>
            <Selecao
              value={mensagem ? escolha : ''}
              onChange={(v) => { setEscolha(v); setModeloVisto(null); }}
              options={opcoes}
              placeholder={comunicados.isLoading ? 'Carregando mensagens…' : 'Escolha a mensagem'}
              title="Escolher a mensagem"
              disabled={criando}
              className={cn(faltaMensagem && '!border-destructive')}
            />
            {comunicados.isError && (
              <p className="text-[12px] text-amber-700 dark:text-amber-400">
                Os comunicados não carregaram: {mensagemDeErroDoEnvio(comunicados.error)}
              </p>
            )}
            {!comunicados.isLoading && !comunicados.isError && !ativos.length && (
              <p className="text-[12px] text-muted-foreground">
                Nenhum comunicado criado ainda. Dá para enviar a mensagem de acesso.
              </p>
            )}
            <p className="text-[12px] tabular-nums text-muted-foreground">
              Para {contas(userIds.length)} da lista, {ROTULO_DO_FILTRO[filtro]}.
            </p>
          </div>

          {pedido && (
            <NumerosDoEnvio
              dados={dados}
              carregando={carregandoPrevia}
              erro={previa.isError ? previa.error : null}
              mensagem={pedido.mensagem}
            />
          )}

          {mensagem && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  Prévia do e-mail
                  <InfoDica compacto rotulo="Sobre a prévia do e-mail">
                    Com os dados de {pessoa === EXEMPLO ? 'uma pessoa de exemplo' : 'uma das pessoas que recebem'}. Cada
                    pessoa recebe com o próprio nome.
                    {mensagem === 'acesso' && ' O link do convite aqui é de exemplo: no envio, cada pessoa recebe um link próprio.'}
                  </InfoDica>
                </span>
                {mensagem === 'acesso' && (
                  <div role="group" aria-label="Qual e-mail de acesso ver" className="flex rounded-lg border border-border p-0.5">
                    {([
                      ['convite', 'Ver o convite'],
                      ['ampliado', 'Ver o aviso de acesso ampliado'],
                    ] as const).map(([valor, rotulo]) => (
                      <button
                        key={valor}
                        type="button"
                        aria-pressed={modeloDeAcesso === valor}
                        onClick={() => setModeloVisto(valor)}
                        className={cn(
                          'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
                          modeloDeAcesso === valor ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted',
                        )}
                      >
                        {rotulo}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {mensagem === 'acesso' && modelos.isError ? (
                <div className="space-y-1.5 rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[12.5px] text-amber-800 [overflow-wrap:anywhere] dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
                  <p>
                    O modelo do e-mail não carregou e sem ele o envio fica travado: {mensagemDeErroDoEnvio(modelos.error)}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-[12px]"
                    onClick={() => { void modelos.refetch(); }}
                    disabled={modelos.isFetching}
                  >
                    {modelos.isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Tentar de novo
                  </Button>
                </div>
              ) : !email ? (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Carregando o modelo…
                </p>
              ) : (
                <>
                  {email.assunto && (
                    <p className="text-[12.5px] text-foreground [overflow-wrap:anywhere]">
                      <span className="text-muted-foreground">Assunto: </span>{email.assunto}
                    </p>
                  )}
                  {/* `sandbox` vazio: sem scripts, sem formulários, sem navegação. */}
                  <iframe
                    title="Prévia do e-mail"
                    sandbox=""
                    srcDoc={email.html}
                    className="h-[420px] w-full rounded-lg border border-border bg-white"
                  />
                </>
              )}
            </div>
          )}
        </div>

        {/* Lado a lado também no celular, como na confirmação da casa. */}
        <DialogFooter className="shrink-0 flex-row gap-2">
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => fechar(false)} disabled={criando}>
            Cancelar
          </Button>
          <Button className="flex-1 gap-1.5 sm:flex-none" onClick={criar} disabled={!podeCriar}
            title={faltaMensagem && !criando ? 'Preencha os campos com borda vermelha' : undefined}>
            {criando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {criando ? 'Criando…' : 'Criar envio'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Quantos recebem, quem fica de fora e por quê, quanto tempo leva, a trava do
 * modo teste e a pausa. Tudo como o banco calculou.
 */
function NumerosDoEnvio({
  dados, carregando, erro, mensagem,
}: {
  dados: PreviaDoEnvioParaGrupo | undefined;
  carregando: boolean;
  erro: unknown;
  mensagem: MensagemDoGrupo;
}) {
  if (carregando) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Calculando quem recebe…
      </p>
    );
  }
  if (erro || !dados) {
    return (
      <p className="rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[12.5px] text-amber-800 [overflow-wrap:anywhere] dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
        {mensagemDeErroDoEnvio(erro)} Sem a prévia o envio fica travado.
      </p>
    );
  }

  // Os campos mais novos do jsonb podem faltar (banco com a migração antiga):
  // ausente vale 0 e fica de fora da frase.
  const ex = dados.excluidos as Partial<PreviaDoEnvioParaGrupo['excluidos']>;
  const qtd = (v: number | undefined) => Number(v ?? 0) || 0;
  // Na ordem do banco (email_grupo_candidatos). As três do acesso só aparecem
  // na mensagem de acesso: quem este grupo não deixa entrar no sistema agora
  // (decisão do dono de 16/09/2026). ja_na_fila: quem já está num lote igual
  // que ainda não terminou (ativo ou pausado), para ninguém receber duas vezes.
  const itensFora: Array<[number, (n: number) => string]> = [
    [qtd(ex.membro_de_equipe), (n) => (n === 1 ? '1 membro de equipe' : `${numero(n)} membros de equipe`)],
    [qtd(ex.sem_email), (n) => `${numero(n)} sem e-mail`],
    [qtd(ex.grupo_sem_tela), (n) => (n === 1
      ? '1 conta neste grupo, que não abre nenhuma tela'
      : `${numero(n)} contas neste grupo, que não abre nenhuma tela`)],
    // O vínculo com ESTE grupo venceu (a conta pode entrar por outro). Singular e
    // plural são iguais: "1 com o prazo vencido neste grupo".
    [qtd(ex.conta_acesso_vencido), (n) => `${numero(n)} com o prazo vencido neste grupo`],
    [qtd(ex.conta_sem_acesso), (n) => `${numero(n)} sem acesso ao sistema`],
    [qtd(ex.endereco_bloqueado), (n) => `${numero(n)} com e-mail bloqueado`],
    [qtd(ex.fora_da_lista_de_teste), (n) => `${numero(n)} fora da lista de teste`],
    [qtd(ex.ja_na_fila), (n) => (n === 1
      ? '1 já está num envio igual que ainda não terminou'
      : `${numero(n)} já estão num envio igual que ainda não terminou`)],
  ];
  const presentes = itensFora.filter(([n]) => n > 0);
  const fora = presentes.map(([n, frase]) => frase(n));
  // O verbo concorda com quantas pessoas ficam de fora: "Não recebe: 1 sem e-mail."
  const quantosFora = presentes.reduce((soma, [n]) => soma + n, 0);
  const naoRecebem = Math.max(0, dados.total - dados.recebem);
  const pausadaAte = dados.pausado_ate && new Date(dados.pausado_ate).getTime() > Date.now() ? dados.pausado_ate : null;

  return (
    <div className="space-y-3">
      {/* A trava do servidor em destaque: é a diferença entre testar e mandar
          para cliente real. */}
      {dados.modo === 'teste' && (
        <div role="alert" className="rounded-lg border border-amber-400/70 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900 [overflow-wrap:anywhere] dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="flex items-start gap-1.5 font-semibold">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0">
              O envio em massa ainda está travado: só recebem os e-mails de teste
              <InfoDica compacto rotulo="Sobre a trava do envio em massa" className="ml-1 text-amber-800/80 dark:text-amber-300/80">
                A lista de teste e a liberação ficam em Configurações, E-mails, Comunicados. Um envio criado agora
                continua só com os e-mails de teste, mesmo depois de liberar.
              </InfoDica>
            </span>
          </p>
          {dados.emails_de_teste.length ? (
            <ul className="mt-1.5 space-y-0.5 pl-6">
              {dados.emails_de_teste.map((e) => <li key={e}>{e}</li>)}
            </ul>
          ) : (
            <p className="mt-1.5 pl-6">A lista de teste está vazia: ninguém recebe.</p>
          )}
        </div>
      )}

      {pausadaAte && (
        <p className="flex items-start gap-1.5 rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[12.5px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
          <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            A fila está pausada até {quando(pausadaAte)}. O envio fica guardado e só pode começar a sair depois
            que a pausa acabar.
          </span>
        </p>
      )}

      {/* No celular cada caixa tem uns 80px: o rótulo em caixa alta com
          reticências virava "NÃO RECEB…". Lá ele fica em caixa normal e quebra
          linha; o número vai para o pé da caixa para os três ficarem alinhados. */}
      <div className="grid grid-cols-3 gap-2">
        {([
          ['Recebem', dados.recebem],
          ['Não recebem', naoRecebem],
          ['Dias previstos', dados.dias_previstos],
        ] as const).map(([rotulo, valor]) => (
          <div key={rotulo} className="flex min-w-0 flex-col justify-between gap-0.5 rounded-lg border border-border px-2.5 py-2">
            <p className="text-[11.5px] font-semibold leading-tight text-muted-foreground sm:text-[11px] sm:uppercase sm:tracking-wider">
              {rotulo}
            </p>
            <p className="text-lg font-semibold tabular-nums text-foreground">{numero(valor)}</p>
          </div>
        ))}
      </div>

      <div className="space-y-1 text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">
        {dados.recebem === 0 && (
          <p className="font-medium text-amber-700 dark:text-amber-400">Ninguém da lista recebe esta mensagem.</p>
        )}
        {fora.length > 0 && <p>{`${quantosFora === 1 ? 'Não recebe' : 'Não recebem'}: ${emFrase(fora)}.`}</p>}
        {mensagem === 'acesso' && dados.recebem > 0 && (
          <>
            {dados.convite > 0 && (
              <p>
                {contas(dados.convite)} sem senha {dados.convite === 1 ? 'recebe' : 'recebem'} o convite para criar a senha.
              </p>
            )}
            {dados.ampliado > 0 && (
              <p>
                {contas(dados.ampliado)} com senha {dados.ampliado === 1 ? 'recebe' : 'recebem'} o aviso de acesso ampliado
                com o botão para entrar.
              </p>
            )}
          </>
        )}
        {dados.recebem > 0 && (
          <p>
            {dados.dias_previstos <= 1
              ? `Cabe no limite de um dia: até ${numero(dados.por_dia)} por dia.`
              : `Leva cerca de ${dados.dias_previstos} dias de envio: até ${numero(dados.por_dia)} por dia.`}
          </p>
        )}
        <p className="flex items-center gap-1.5">
          Disponível agora no limite do Resend: {dados.cota_disponivel === 1 ? '1 e-mail' : `${numero(dados.cota_disponivel)} e-mails`}.
          <InfoDica compacto rotulo="Sobre o limite de envio">
            O plano grátis do Resend manda 100 e-mails por dia e 3.000 por mês, divididos com os e-mails de senha. Uma
            parte fica guardada para eles. O que não couber hoje fica na fila para os dias seguintes.
          </InfoDica>
        </p>
      </div>
    </div>
  );
}
