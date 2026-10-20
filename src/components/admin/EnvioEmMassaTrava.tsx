// Configurações, E-mails, Comunicados: a trava do envio em massa, a cota do
// Resend e a lista de e-mails de teste.
//
// O convite da compra (migração 20260917130000, decisão do dono de 17/09/2026)
// NÃO passa por esta trava: ele sai sozinho para quem compra depois do corte
// `convites_desde`, que esta tela só mostra. A trava continua valendo só para o
// envio para grupo.
//
// REGRA DA CASA (15/09/2026): nada sai para cliente real até o dono testar e
// aprovar. A trava mora NO SERVIDOR (email_config, migração 20260915235000):
// enquanto ela não for liberada, o lote nasce em modo teste e a fila só entrega
// aos endereços da lista de teste. Esta tela só mostra e muda a chave; quem
// garante é o banco e a Edge Function email-fila.
//
// Liberar pede digitar a frase: é a única ação desta tela que faz e-mail sair
// para cliente, e um clique distraído não pode bastar. Travar é o caminho
// seguro e fica numa confirmação simples.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Lock, LockOpen, Pause, Plus, RotateCcw, Save, ShieldCheck, X } from 'lucide-react';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { validarEndereco } from '@/lib/email-envio';
import { dataHoraDeBrasilia } from '@/lib/email-auditoria';
import {
  CHAVE_CONFIG_ENVIO, FRASE_DE_LIBERAR, lerConfigDoEnvio, liberarEnvioEmMassa, mensagemDeErroDoEnvio,
  salvarConfigDoEnvio, type ConfigDoEnvioEmMassa,
} from '@/lib/email-grupo';

/** O mesmo teto que `email_config_salvar` aplica. */
const MAXIMO_DE_EMAILS_DE_TESTE = 20;

/** O que está no formulário antes de salvar. Números como texto: o campo pode estar no meio da digitação. */
type Rascunho = { emails: string[]; reserva: string; porExecucao: string };

const numero = (n: number) => n.toLocaleString('pt-BR');

/** Inteiro sem sinal, ou NaN: "1,5", "-2" e vazio não passam. */
const inteiro = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN);

const rascunhoDaConfig = (c: ConfigDoEnvioEmMassa): Rascunho => ({
  emails: c.emails_de_teste,
  reserva: String(c.reserva_transacional),
  porExecucao: String(c.por_execucao),
});

/** Um número da cota, com o rótulo em cima. */
function Numero({
  rotulo, valor, de, dica, destaque = false,
}: {
  rotulo: string;
  valor: number;
  de?: number;
  dica?: React.ReactNode;
  destaque?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border px-3 py-2">
      <dt className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="truncate">{rotulo}</span>
        {dica && <InfoDica compacto rotulo={`Sobre: ${rotulo.toLowerCase()}`}>{dica}</InfoDica>}
      </dt>
      <dd className={cn('text-[17px] font-semibold tabular-nums', destaque ? 'text-primary' : 'text-foreground')}>
        {numero(valor)}
        {de != null && <span className="text-[12px] font-normal text-muted-foreground"> de {numero(de)}</span>}
      </dd>
    </div>
  );
}

export default function EnvioEmMassaTrava() {
  const qc = useQueryClient();
  // Sem cache e sem nova tentativa: a cota muda a cada envio, e com a migração
  // ainda não aplicada o recado aparece na hora.
  const { data: config, isLoading, isError, error } = useQuery({
    queryKey: CHAVE_CONFIG_ENVIO,
    queryFn: lerConfigDoEnvio,
    staleTime: 0,
    retry: false,
  });

  /** null = o formulário mostra o gravado. */
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [novoEmail, setNovoEmail] = useState('');
  const [erroDoEmail, setErroDoEmail] = useState<{ mensagem: string; sugestao?: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmando, setConfirmando] = useState<'liberar' | 'travar' | 'retomar' | null>(null);
  const [frase, setFrase] = useState('');
  const [mudando, setMudando] = useState(false);

  if (isLoading) {
    return (
      <section className="glass-strong rounded-2xl p-4 shadow-sm sm:p-6">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando o envio em massa…
        </p>
      </section>
    );
  }
  if (isError || !config) {
    return (
      <section className="glass-strong rounded-2xl p-4 shadow-sm sm:p-6">
        <h2 className="mb-3 text-base font-semibold text-foreground">Envio em massa</h2>
        <p className="rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[13px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
          {mensagemDeErroDoEnvio(error)}
        </p>
      </section>
    );
  }

  const gravado = rascunhoDaConfig(config);
  const form = rascunho ?? gravado;
  const editar = (parcial: Partial<Rascunho>) => setRascunho({ ...form, ...parcial });

  const reserva = inteiro(form.reserva);
  const porExecucao = inteiro(form.porExecucao);
  const erroDaReserva = Number.isNaN(reserva)
    ? 'Use um número inteiro.'
    : config.cota_24h > 0 && reserva >= config.cota_24h
      ? `Precisa ficar abaixo da cota de ${numero(config.cota_24h)} por dia.`
      : '';
  const erroDoPorExecucao = Number.isNaN(porExecucao) || porExecucao < 1 || porExecucao > 100
    ? 'Use um número de 1 a 100.'
    : '';
  const mudou = form.reserva.trim() !== gravado.reserva
    || form.porExecucao.trim() !== gravado.porExecucao
    || form.emails.join('\n') !== gravado.emails.join('\n');

  const pausado = !!config.pausado_ate && new Date(config.pausado_ate).getTime() > Date.now();
  const liberado = config.massa_liberada;
  // Banco sem a migração 20260917130000 não manda a chave: vale 0.
  const convites = Number(config.convites_pendentes) || 0;

  const adicionarEmail = () => {
    // A mesma conferência do resto do sistema (espelho do servidor): endereço
    // que com certeza volta nem entra na lista, para o teste não gastar cota
    // e reputação à toa.
    const v = validarEndereco(novoEmail);
    if (!v.ok) { setErroDoEmail({ mensagem: v.mensagem, sugestao: v.sugestao }); return; }
    if (form.emails.includes(v.email)) { setErroDoEmail({ mensagem: 'Este endereço já está na lista.' }); return; }
    if (form.emails.length >= MAXIMO_DE_EMAILS_DE_TESTE) {
      setErroDoEmail({ mensagem: `A lista de teste aceita até ${MAXIMO_DE_EMAILS_DE_TESTE} endereços.` });
      return;
    }
    editar({ emails: [...form.emails, v.email] });
    setNovoEmail('');
    setErroDoEmail(null);
  };

  const salvar = async () => {
    if (!mudou || erroDaReserva || erroDoPorExecucao || salvando) return;
    setSalvando(true);
    try {
      const c = await salvarConfigDoEnvio({
        emailsDeTeste: form.emails, reservaTransacional: reserva, porExecucao,
      });
      qc.setQueryData(CHAVE_CONFIG_ENVIO, c);
      setRascunho(null);
      toast.success('Configuração do envio salva');
    } catch (e) {
      toast.error(mensagemDeErroDoEnvio(e));
    } finally {
      setSalvando(false);
    }
  };

  const fecharConfirmacao = () => { setConfirmando(null); setFrase(''); };

  const mudarTrava = async (liberar: boolean) => {
    if (mudando) return;
    if (liberar && frase.trim() !== FRASE_DE_LIBERAR) return;
    setMudando(true);
    try {
      const c = await liberarEnvioEmMassa(liberar, liberar ? frase.trim() : undefined);
      qc.setQueryData(CHAVE_CONFIG_ENVIO, c);
      fecharConfirmacao();
      toast.success(liberar ? 'Envio em massa liberado' : 'Envio em massa travado', {
        description: liberar
          ? 'Os envios para grupos passam a sair para os clientes.'
          : 'Só os e-mails da lista de teste recebem.',
      });
    } catch (e) {
      toast.error(mensagemDeErroDoEnvio(e));
    } finally {
      setMudando(false);
      qc.invalidateQueries({ queryKey: CHAVE_CONFIG_ENVIO });
    }
  };

  const retomarFila = async () => {
    if (mudando) return;
    setMudando(true);
    try {
      // Com os valores GRAVADOS, e não os do formulário: retomar a fila não
      // pode salvar de carona uma lista de teste que ainda está sendo editada.
      const c = await salvarConfigDoEnvio({
        emailsDeTeste: config.emails_de_teste,
        reservaTransacional: config.reserva_transacional,
        porExecucao: config.por_execucao,
        limparPausa: true,
      });
      qc.setQueryData(CHAVE_CONFIG_ENVIO, c);
      fecharConfirmacao();
      toast.success('Fila retomada');
    } catch (e) {
      toast.error(mensagemDeErroDoEnvio(e));
    } finally {
      setMudando(false);
    }
  };

  return (
    <section className="glass-strong flex flex-col gap-4 rounded-2xl p-4 shadow-sm sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 shrink-0 text-primary" />
        <h2 className="flex items-center gap-1.5 text-base font-semibold text-foreground">
          Envio em massa
          <InfoDica rotulo="Sobre a trava do envio em massa">
            Os envios para grupos saem da lista de usuários de um grupo, em Configurações, Grupos de acesso.
            <br /><br />
            <strong>Travado</strong>, cada envio só chega aos endereços da lista de teste, mesmo que o grupo
            tenha centenas de clientes. É assim que se confere o e-mail de verdade antes de mandar para alguém.
            A trava é conferida no servidor a cada e-mail, não só nesta tela.
            <br /><br />
            <strong>Liberado</strong>, os envios saem para os donos das contas do grupo. Para liberar é preciso
            digitar {FRASE_DE_LIBERAR}.
            <br /><br />
            O convite das compras não passa por esta trava: veja a linha dele logo abaixo.
            <br /><br />
            Os e-mails ficam na fila e saem aos poucos cada vez que ela roda: no Processar agora ou pelo
            agendador, de hora em hora para os grupos e de 5 em 5 minutos para os convites. Tudo fica dentro do
            limite do Resend grátis (100 por dia e 3.000 por mês), dividido com os e-mails de senha.
          </InfoDica>
        </h2>
      </div>

      {/* A situação e a chave juntas: quem olha "Travado" já tem o botão ao lado. */}
      <div className={cn(
        'flex flex-col gap-2 rounded-lg border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between',
        liberado
          ? 'border-emerald-300/60 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-950/20'
          : 'border-amber-300/60 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-950/20',
      )}>
        <div className="min-w-0 space-y-0.5">
          <p className="flex flex-wrap items-center gap-2 text-[13.5px] text-foreground">
            <span className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
              liberado
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
            )}>
              {liberado ? <LockOpen className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {liberado ? 'Liberado' : 'Travado'}
            </span>
            {liberado ? 'Os clientes dos grupos recebem.' : 'Só os e-mails da lista de teste recebem.'}
          </p>
          {liberado && config.liberado_em && (
            <p className="text-[11.5px] text-muted-foreground">
              Liberado{config.liberado_por_nome ? ` por ${config.liberado_por_nome}` : ''} em {dataHoraDeBrasilia(config.liberado_em)}.
            </p>
          )}
        </div>
        {liberado ? (
          <Button variant="outline" size="sm" className="h-9 gap-1.5 self-start sm:self-center"
            disabled={mudando} onClick={() => setConfirmando('travar')}>
            <Lock className="h-4 w-4" /> Travar
          </Button>
        ) : (
          <Button size="sm" className="h-9 gap-1.5 self-start sm:self-center"
            disabled={mudando} onClick={() => setConfirmando('liberar')}>
            <LockOpen className="h-4 w-4" /> Liberar
          </Button>
        )}
      </div>

      {/* O convite automático das compras: só mostra o estado. Ligar e desligar
          é pelo SQL, na publicação (migração 20260917130000). */}
      <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted-foreground">
        <span className="font-medium text-foreground">Convite das compras:</span>
        {config.convites_desde
          ? `ligado para as compras feitas desde ${dataHoraDeBrasilia(config.convites_desde)}.`
          : 'desligado.'}
        <InfoDica compacto rotulo="Sobre o convite das compras">
          Quem compra no Guru ou na Kirvano uma oferta com grupo de acesso recebe o e-mail de acesso sozinho,
          alguns minutos depois da compra: o convite para criar a senha, se ainda não tem senha, ou o aviso de
          acesso ampliado, se já tem. Vale só para as compras feitas depois que o convite foi ligado: compras
          anteriores, renovações de assinatura e a mesma venda voltando não recebem nada sozinhas. Não depende da
          trava do envio em massa.
        </InfoDica>
      </p>

      {pausado && (
        <div role="status" className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-[12.5px] text-destructive sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="flex items-center gap-1.5 font-semibold">
              <Pause className="h-4 w-4 shrink-0" />
              Fila pausada até {dataHoraDeBrasilia(config.pausado_ate)}
            </p>
            {config.pausa_motivo && <p className="mt-0.5">Motivo: {config.pausa_motivo}.</p>}
          </div>
          <Button variant="outline" size="sm" className="h-9 gap-1.5 self-start sm:self-center"
            disabled={mudando} onClick={() => setConfirmando('retomar')}>
            <RotateCcw className="h-4 w-4" /> Retomar
          </Button>
        </div>
      )}

      {/* Dois por linha no celular, os quatro lado a lado do `sm` para cima. */}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Numero
          rotulo="Disponível agora"
          valor={config.cota_disponivel}
          destaque
          dica={
            <>
              Quantos e-mails a fila ainda pode mandar agora: a cota de {numero(config.cota_24h)} por dia, menos a
              reserva de {numero(config.reserva_transacional)} para os e-mails de senha e o que saiu nas últimas 24
              horas, sem passar da cota de {numero(config.cota_mensal)} por mês menos a reserva
              de {numero(config.reserva_mensal)}.
            </>
          }
        />
        <Numero rotulo="Usados em 24 h" valor={config.usados_24h} de={config.cota_24h} />
        <Numero rotulo="Usados no mês" valor={config.usados_mes} de={config.cota_mensal} />
        <Numero
          rotulo="Pendentes"
          valor={config.pendentes}
          dica={
            <>
              E-mails que ainda esperam a vez na fila: {numero(Math.max(0, config.pendentes - convites))}
              {' '}dos envios para grupos ativos e {numero(convites)} {convites === 1 ? 'convite' : 'convites'} das
              {' '}compras.
            </>
          }
        />
      </dl>

      <div className="flex flex-col gap-3">
        <div>
          <div className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <span>E-mails de teste</span>
            <InfoDica compacto rotulo="Sobre os e-mails de teste">
              Enquanto o envio em massa estiver travado, só estes endereços recebem os envios para grupos, e só se
              estiverem no grupo escolhido. Coloque aqui os seus e-mails e os de quem vai conferir a mensagem. Até
              {' '}{MAXIMO_DE_EMAILS_DE_TESTE} endereços.
            </InfoDica>
          </div>
          {form.emails.length ? (
            <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="E-mails de teste">
              {form.emails.map((e) => (
                <li key={e} className="inline-flex max-w-full items-center gap-0.5 rounded-full bg-muted py-0.5 pl-2.5 pr-0.5 text-[12.5px] text-foreground">
                  <span className="min-w-0 break-all">{e}</span>
                  <button
                    type="button"
                    onClick={() => editar({ emails: form.emails.filter((x) => x !== e) })}
                    aria-label={`Tirar ${e} da lista de teste`}
                    title={`Tirar ${e} da lista de teste`}
                    className="shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-2 text-[12.5px] text-muted-foreground">Nenhum e-mail de teste.</p>
          )}
          <div className="flex gap-2">
            <Input
              type="email"
              inputMode="email"
              autoComplete="off"
              value={novoEmail}
              onChange={(e) => { setNovoEmail(e.target.value); setErroDoEmail(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarEmail(); } }}
              placeholder="nome@empresa.com.br"
              aria-label="Novo e-mail de teste"
              className="min-w-0 flex-1 sm:max-w-sm"
            />
            <Button type="button" variant="outline" className="shrink-0 gap-1.5 px-3" onClick={adicionarEmail}
              disabled={!novoEmail.trim()}>
              <Plus className="h-4 w-4" /> Adicionar
            </Button>
          </div>
          {erroDoEmail && (
            <p className="mt-1 text-[12px] text-destructive [overflow-wrap:anywhere]">
              {erroDoEmail.mensagem}
              {erroDoEmail.sugestao && (
                <>
                  {' '}
                  <button type="button" className="font-semibold underline underline-offset-2"
                    onClick={() => { setNovoEmail(erroDoEmail.sugestao!); setErroDoEmail(null); }}>
                    Usar {erroDoEmail.sugestao}
                  </button>
                </>
              )}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <span className="truncate">Reserva diária</span>
              <InfoDica compacto rotulo="Sobre a reserva diária">
                Quantos e-mails por dia ficam guardados para os e-mails de senha (convite, esqueci minha senha,
                aviãozinho). O envio para grupos nunca usa essa parte da cota, para ninguém ficar sem conseguir
                entrar por causa de um comunicado. O convite das compras também é e-mail de acesso e pode usar a
                reserva, mas sempre deixa uma sobra de até 10 por dia para os e-mails de senha.
              </InfoDica>
            </div>
            <Input inputMode="numeric" value={form.reserva} aria-label="Reserva diária"
              onChange={(e) => editar({ reserva: e.target.value })} />
            {erroDaReserva && <p className="mt-1 text-[12px] text-destructive">{erroDaReserva}</p>}
          </div>
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <span className="truncate">Por execução</span>
              <InfoDica compacto rotulo="Sobre os e-mails por execução">
                O máximo de e-mails de envios para grupos que a fila manda cada vez que roda (no Processar agora
                ou pelo agendador). Um número menor espalha o envio pelo dia. Os convites das compras não entram
                nessa conta.
              </InfoDica>
            </div>
            <Input inputMode="numeric" value={form.porExecucao} aria-label="E-mails por execução"
              onChange={(e) => editar({ porExecucao: e.target.value })} />
            {erroDoPorExecucao && <p className="mt-1 text-[12px] text-destructive">{erroDoPorExecucao}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={salvar} disabled={!mudou || !!erroDaReserva || !!erroDoPorExecucao || salvando} className="gap-2">
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
          {mudou && (
            <Button variant="ghost" className="gap-2 text-muted-foreground" disabled={salvando}
              onClick={() => { setRascunho(null); setNovoEmail(''); setErroDoEmail(null); }}>
              <RotateCcw className="h-4 w-4" /> Desfazer
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmando === 'liberar'}
        onOpenChange={(o) => { if (!o && !mudando) fecharConfirmacao(); }}
        title="Liberar o envio em massa?"
        description={
          'Os envios para grupos passam a sair para os clientes de verdade, não só para a lista de teste.\n\n' +
          'Envios para clientes que ficaram parados na fila pela trava voltam a sair nas próximas rodadas.'
        }
        confirmLabel={mudando ? 'Liberando…' : 'Liberar'}
        // Vermelho de propósito: o que não tem volta aqui é e-mail chegando na
        // caixa de cliente.
        destrutiva
        confirmDisabled={mudando || frase.trim() !== FRASE_DE_LIBERAR}
        fecharAoConfirmar={false}
        onConfirm={() => mudarTrava(true)}
      >
        <div className="space-y-1.5">
          <label htmlFor="frase-de-liberar" className="block text-[12.5px] text-foreground">
            Para confirmar, digite <strong className="font-mono">{FRASE_DE_LIBERAR}</strong>
          </label>
          <Input
            id="frase-de-liberar"
            value={frase}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setFrase(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); mudarTrava(true); } }}
            // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde
            // a abertura; o Liberar já só acende com a frase certa.
            aria-invalid={frase.trim() !== FRASE_DE_LIBERAR || undefined}
            className={cn(frase.trim() !== FRASE_DE_LIBERAR && 'border-destructive')}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmando === 'travar'}
        onOpenChange={(o) => { if (!o && !mudando) fecharConfirmacao(); }}
        title="Travar o envio em massa?"
        description={
          'Os envios para grupos voltam a sair só para os e-mails da lista de teste.\n\n' +
          'Os envios para clientes que ainda têm pendentes ficam parados na fila até liberar de novo. O que já saiu não volta.'
        }
        confirmLabel={mudando ? 'Travando…' : 'Travar'}
        confirmDisabled={mudando}
        fecharAoConfirmar={false}
        onConfirm={() => mudarTrava(false)}
      />

      <ConfirmDialog
        open={confirmando === 'retomar'}
        onOpenChange={(o) => { if (!o && !mudando) fecharConfirmacao(); }}
        title="Retomar a fila agora?"
        description={
          `A fila volta a mandar nas próximas rodadas.${config.pausa_motivo ? `\n\nMotivo da pausa: ${config.pausa_motivo}. Confira antes de retomar.` : ''}`
        }
        confirmLabel={mudando ? 'Retomando…' : 'Retomar'}
        confirmDisabled={mudando}
        fecharAoConfirmar={false}
        onConfirm={retomarFila}
      />
    </section>
  );
}
