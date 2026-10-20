// "WhatsApp do buffet": conectar, acompanhar e desligar o número do buffet.
//
// Só quem administra as conversas abre este diálogo (a Edge Function confere
// de novo: o nível vem do banco, nunca da tela). O caminho:
//   1. o checklist: número exclusivo do buffet, saudação e ausência do
//      WhatsApp Business desligadas, IA da Meta pausada, ciência de que a
//      equipe vê as conversas e de que a conexão não é oficial. A saudação e
//      a ausência chegam como se fossem da equipe e confundiriam o robô;
//   2. o QR, lido no celular do buffet. Enquanto ele está na tela, o status é
//      consultado a cada 5 s e o QR é trocado a cada 40 s (ele vence em 45);
//      quem prefere digita o número e recebe um código de pareamento;
//   3. conectado: o número, "Trocar de número", "Desconectar" e, só para o
//      dono, "Apagar conexão", que apaga também as conversas guardadas no
//      Regra+.
//
// Trocar de número (01/10/2026, decisão do dono): o buffet conecta e troca
// de número quantas vezes quiser, por qualquer número. As conversas do número
// que sai ficam guardadas, separadas, e aparecem no filtro de número da
// lista. Não existe mais a trava que desfazia a conexão de um número
// diferente.
//   O checklist vale para cada número novo (decisão do dono, 01/10/2026): a
// troca solta o celular atual e zera o aceite (ação trocar_numero), o diálogo
// cai no checklist do número novo e, confirmado, no QR, agora lido no outro
// celular (o conectar recusa sem o aceite). Quando outro celular conecta sem
// passar pelo botão (alguém desconectou e leu o QR com outro aparelho), o
// servidor zera o aceite e não derruba nada: o diálogo mostra o aviso "Número
// novo conectado sem o checklist" e o checklist com "Confirmar checklist"
// (aceitar_checklist com o número conectado), sem QR.
//
// A lógica do QR e da sondagem veio do antigo painel do admin (WhatsAppAdmin),
// que saiu junto com o agente antigo.
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { KeyRound, Loader2, QrCode, RefreshCw, Repeat, Trash2, Unplug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import TelefoneInput from '@/components/TelefoneInput';
import { cn } from '@/lib/utils';
import StatusDoNumero from '@/components/conversas/StatusDoNumero';
import { telefoneEmDigitos, telefoneValido } from '@/lib/telefone';
import {
  chavesConversas, invocarNumero, srcDoQr, statusNaTela, telefoneNaTela, trocarNumero,
  type NumeroWhatsApp, type RespostaDoConectar, type RespostaDoStatus,
} from '@/lib/conversas';

/** Consulta do status enquanto o QR está na tela. */
const SONDAGEM_MS = 5_000;
/** O QR vence em 45 s: um novo sai um pouco antes. */
const QR_NOVO_MS = 40_000;
/** A troca automática que falhou tenta de novo logo (o QR na tela está vencendo)... */
const QR_DE_NOVO_MS = 5_000;
/** ...até este tanto de falhas seguidas; depois o QR sai da tela e volta o botão. */
const FALHAS_DO_QR = 3;

const CHECKLIST = [
  { id: 'exclusivo', texto: 'Este número é exclusivo e profissional do buffet' },
  { id: 'saudacao', texto: 'A mensagem de saudação do WhatsApp Business está desligada' },
  { id: 'ausencia', texto: 'A mensagem de ausência está desligada' },
  { id: 'meta_ia', texto: 'A IA da Meta está pausada neste número' },
  { id: 'equipe_ve', texto: 'Estou ciente de que toda conversa deste número aparece para a equipe com permissão' },
  {
    id: 'nao_oficial',
    texto: 'Estou ciente de que a conexão não é oficial e pode levar ao bloqueio do número e de que o número é do buffet',
  },
];

const dataHora = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : format(d, "dd/MM/yyyy 'às' HH:mm");
};

export default function DialogoDoNumero({
  aberto, onFechar, empresa, numero, ehDono,
}: {
  aberto: boolean;
  onFechar: () => void;
  empresa: string;
  numero: NumeroWhatsApp | null | undefined;
  ehDono: boolean;
}) {
  const qc = useQueryClient();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [qr, setQr] = useState<RespostaDoConectar | null>(null);
  const [comCodigo, setComCodigo] = useState(false);
  const [telefone, setTelefone] = useState('');
  const [codigo, setCodigo] = useState<string | null>(null);
  const [confirmaDesconectar, setConfirmaDesconectar] = useState(false);
  const [confirmaApagar, setConfirmaApagar] = useState(false);
  const [confirmaTrocar, setConfirmaTrocar] = useState(false);
  // Soltou o celular para ler o QR com outro: muda a instrução do QR e o
  // checklist confirmado segue direto para o QR.
  const [trocando, setTrocando] = useState(false);
  // O aceite que a tela já sabe antes de o número relido chegar: a troca
  // acabou de zerar ('pendente') ou a pessoa acabou de confirmar ('aceito').
  // Sem isso, o número ainda em cache (com o aceite antigo) pularia o
  // checklist do número novo. Sai quando o número relido traz outro aceite.
  const [aceiteNaTela, setAceiteNaTela] = useState<'pendente' | 'aceito' | null>(null);
  useEffect(() => { setAceiteNaTela(null); }, [numero?.checklist_aceito_em]);
  // Falhas seguidas da troca automática do QR (zera a cada QR novo).
  const [falhasDoQr, setFalhasDoQr] = useState(0);

  // O número e a lista dos números do buffet andam juntos: a troca muda os dois.
  const atualizarNumero = () => Promise.all([
    qc.invalidateQueries({ queryKey: chavesConversas.numero(empresa) }),
    qc.invalidateQueries({ queryKey: chavesConversas.numeros(empresa) }),
  ]);

  // A resposta que chega com o diálogo fechado (a pessoa fechou enquanto o
  // create demorava) é ignorada: senão, ao reabrir, aparecia um QR vencido.
  const abertoAgora = useRef(aberto);

  // Abrir e fechar zeram o que era da conexão em andamento: reabrir começa limpo.
  useEffect(() => {
    abertoAgora.current = aberto;
    setQr(null);
    setComCodigo(false);
    setCodigo(null);
    setFalhasDoQr(0);
    setTrocando(false);
    setAceiteNaTela(null);
    if (!aberto) setMarcados(new Set());
  }, [aberto]);

  // Ao abrir, pergunta à Evolution como o número está de verdade (o banco
  // pode estar atrasado se um aviso de conexão se perdeu).
  const mStatus = useMutation({
    mutationFn: () => invocarNumero<RespostaDoStatus>('status'),
    onSettled: () => { void atualizarNumero(); },
  });
  const pediuStatus = useRef(false);
  useEffect(() => {
    if (!aberto) { pediuStatus.current = false; return; }
    if (pediuStatus.current || !numero) return;
    pediuStatus.current = true;
    mStatus.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, numero?.id]);

  // `renovar` é a troca automática do QR: a função só pede o QR de novo, sem
  // refazer o webhook (trocar o segredo a cada 40 s arriscaria perder os
  // avisos que chegam logo depois da leitura). Os botões fazem o caminho
  // completo, que também conserta um webhook que ficou pela metade.
  const mConectar = useMutation({
    mutationFn: (renovar: boolean | void) =>
      invocarNumero<RespostaDoConectar>('conectar', renovar === true ? { renovar_qr: true } : {}),
    onSuccess: (r) => {
      void atualizarNumero();
      if (!abertoAgora.current) return;
      setFalhasDoQr(0);
      if (r?.status === 'conectado') {
        setQr(null);
        setTrocando(false);
        toast.success('WhatsApp conectado');
        return;
      }
      // Sem QR na resposta: o status e o motivo aparecem no topo do diálogo,
      // sem um QR girando.
      if (r?.status === 'aguardando_qr' && !r.qr_base64) {
        setQr(null);
        toast.error('O WhatsApp não devolveu o QR. Tente de novo');
        return;
      }
      setQr(r?.status === 'aguardando_qr' ? r : null);
    },
    onError: (e, renovar) => {
      if (!abertoAgora.current) return;
      // A troca automática que falhou (a Evolution ocupada, a função fria)
      // tenta de novo logo; depois de algumas, o QR vencido sai da tela e
      // volta o botão "Mostrar o QR".
      if (renovar === true) {
        if (falhasDoQr + 1 < FALHAS_DO_QR) {
          setFalhasDoQr((f) => f + 1);
          return;
        }
        setQr(null);
        setFalhasDoQr(0);
      }
      toast.error((e as Error).message || 'Não foi possível gerar o QR');
    },
  });

  // O checklist confirmado segue direto para o QR, na primeira conexão e na
  // troca de número (pedido do dono, 05/10/2026: aceitar e ainda clicar em
  // "Conectar" era um passo sobrando). Com o número conectado (o checklist que
  // ficou pendente), só grava o aceite: a conexão não muda.
  const mAceitar = useMutation({
    mutationFn: () => invocarNumero<RespostaDoStatus>('aceitar_checklist'),
    onSuccess: (r) => {
      void atualizarNumero();
      if (!abertoAgora.current) return;
      setAceiteNaTela('aceito');
      setMarcados(new Set());
      if (r?.status === 'conectado') toast.success('Checklist confirmado');
      else mConectar.mutate();
    },
    onError: (e) => toast.error((e as Error).message || 'Não foi possível registrar o checklist'),
  });

  const mCodigo = useMutation({
    mutationFn: () => invocarNumero<{ codigo?: string; status?: string }>(
      'codigo_pareamento', { telefone: telefoneEmDigitos(telefone) },
    ),
    onSuccess: (r) => {
      if (!abertoAgora.current) return;
      // O aparelho já estava conectado: a função devolve o status, não o código.
      if (r?.status === 'conectado') {
        setQr(null);
        setComCodigo(false);
        toast.success('WhatsApp conectado');
        void atualizarNumero();
        return;
      }
      if (!r?.codigo) { toast.error('O WhatsApp não devolveu o código. Tente o QR'); return; }
      setCodigo(r.codigo);
    },
    onError: (e) => toast.error((e as Error).message || 'Não foi possível gerar o código'),
  });

  const mDesconectar = useMutation({
    mutationFn: () => invocarNumero('desconectar'),
    onSuccess: () => { void atualizarNumero(); toast.success('WhatsApp desconectado'); },
    onError: (e) => toast.error((e as Error).message || 'Não foi possível desconectar'),
  });

  // Solta o celular atual e cai no checklist do número novo (a função zerou o
  // aceite); confirmado, o QR para o outro celular (mAceitar).
  const mTrocar = useMutation({
    mutationFn: trocarNumero,
    onSuccess: () => {
      void atualizarNumero();
      if (!abertoAgora.current) return;
      setTrocando(true);
      setAceiteNaTela('pendente');
      setMarcados(new Set());
      setQr(null);
      setComCodigo(false);
      setCodigo(null);
    },
    onError: (e) => toast.error((e as Error).message || 'Não foi possível trocar de número'),
  });

  const mApagar = useMutation({
    mutationFn: () => invocarNumero('apagar'),
    onSuccess: () => {
      // Foi tudo junto (número, conversas e arquivos): a tela inteira busca de novo.
      void qc.invalidateQueries({ queryKey: chavesConversas.doBuffet(empresa) });
      toast.success('Conexão apagada');
      onFechar();
    },
    onError: (e) => toast.error((e as Error).message || 'Não foi possível apagar a conexão'),
  });

  const esperandoLeitura = !!(qr || codigo);

  // Com o QR (ou o código) na tela, consulta o status a cada 5 s: conectou,
  // a tela sai sozinha do QR. O QR recusado várias vezes também encerra.
  useEffect(() => {
    if (!aberto || !esperandoLeitura) return;
    const timer = setInterval(async () => {
      try {
        const r = await invocarNumero<RespostaDoStatus>('status');
        if (r?.status === 'conectado') {
          setQr(null);
          setCodigo(null);
          setComCodigo(false);
          setTrocando(false);
          toast.success('WhatsApp conectado');
          void atualizarNumero();
        } else if (r?.status === 'recusado') {
          setQr(null);
          setCodigo(null);
          void atualizarNumero();
        }
      } catch { /* silencioso: tenta de novo no próximo tique */ }
    }, SONDAGEM_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, esperandoLeitura]);

  // O QR vence em 45 s: troca antes, enquanto ele está na tela. Com o código
  // na tela não: pedir outro QR abre outra tentativa na Evolution e o código
  // que a pessoa está digitando deixaria de valer. Depois de uma troca que
  // falhou, a próxima sai logo (falhasDoQr muda e reagenda).
  useEffect(() => {
    if (!aberto || !qr?.qr_base64 || comCodigo) return;
    const timer = setTimeout(() => mConectar.mutate(true), falhasDoQr > 0 ? QR_DE_NOVO_MS : QR_NOVO_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, qr, comCodigo, falhasDoQr]);

  /** Volta do código para o QR: o que estava guardado pode ter vencido, então sai um novo. */
  const voltarParaOQr = () => {
    setComCodigo(false);
    setCodigo(null);
    mConectar.mutate();
  };

  // `numero_diferente` (a trava antiga) aparece como desconectado.
  const status = statusNaTela(numero?.status);
  // Na troca, o QR do outro celular vem antes de o número relido dizer
  // "desconectado": o painel de conectado não pode cobrir o QR nesse meio.
  const conectado = status === 'conectado' && !trocando;
  const aceitou = aceiteNaTela ? aceiteNaTela === 'aceito' : !!numero?.checklist_aceito_em;
  // Outro celular conectou sem passar pelo "Trocar de número": o número segue
  // recebendo e o checklist dele fica para confirmar, sem QR.
  const pendenteConectado = conectado && !aceitou;
  const tudoMarcado = marcados.size === CHECKLIST.length;
  const qrSrc = srcDoQr(qr?.qr_base64);
  // Apagar só faz sentido quando já houve conexão (ou tentativa).
  const podeApagar = ehDono && !!numero && (!!numero.telefone || status !== 'nao_conectado');

  const alternar = (id: string, marcado: boolean) => setMarcados((atual) => {
    const novo = new Set(atual);
    if (marcado) novo.add(id); else novo.delete(id);
    return novo;
  });

  return (
    <>
      <Dialog open={aberto} onOpenChange={(o) => { if (!o) onFechar(); }}>
        <DialogContent className="glass-strong overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <TituloComDica dica="Conecte o número do buffet para as conversas aparecerem no Regra+ ao vivo. Só quem administra as conversas vê esta janela.">
              WhatsApp do buffet
            </TituloComDica>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusDoNumero numero={numero} />
              {mStatus.isPending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Consultando" />}
            </div>
            {numero?.status_motivo && !conectado && numero.status !== 'numero_diferente' && (
              <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[12.5px] text-foreground">
                {numero.status_motivo}
              </p>
            )}
            {pendenteConectado && (
              <p className="flex items-center gap-1.5 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[12.5px] font-medium text-foreground">
                Número novo conectado sem o checklist
                <InfoDica compacto rotulo="Sobre o checklist pendente">
                  Outro celular foi conectado sem usar o botão Trocar de número. As conversas dele continuam chegando
                  ao Regra+. Cada número novo passa pelo checklist: confirme os itens deste número ou desconecte.
                </InfoDica>
              </p>
            )}

            {!aceitou ? (
              /* 1. O checklist, antes de qualquer QR (e de novo a cada número novo). */
              <div className="space-y-3">
                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                  {pendenteConectado ? 'Checklist deste número' : trocando ? 'Antes de conectar o número novo' : 'Antes de conectar'}
                  <InfoDica compacto rotulo="Por que o checklist">
                    A saudação e a ausência do WhatsApp Business chegam como se fossem mensagens da equipe e
                    atrapalhariam o robô quando ele chegar. A conexão usa o WhatsApp Web, que não é oficial: o número
                    precisa ser do buffet, nunca um pessoal. Por isso o checklist vale para cada número novo.
                  </InfoDica>
                </p>
                <ul className="space-y-2">
                  {CHECKLIST.map((item) => (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug text-foreground">
                        {/* Pedido da dona, 16/10/2026: obrigatório com borda
                            vermelha desde a abertura e o botão só libera com
                            tudo marcado. */}
                        <Checkbox
                          checked={marcados.has(item.id)}
                          onCheckedChange={(v) => alternar(item.id, v === true)}
                          aria-invalid={!marcados.has(item.id) || undefined}
                          className={cn('mt-0.5', !marcados.has(item.id) && 'border-destructive')}
                        />
                        <span>{item.texto}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <Button
                  className="w-full"
                  disabled={!tudoMarcado || mAceitar.isPending}
                  onClick={() => mAceitar.mutate()}
                  title={tudoMarcado ? undefined : 'Marque todos os itens para continuar'}
                >
                  {mAceitar.isPending ? 'Registrando…' : pendenteConectado ? 'Confirmar checklist' : 'Aceitar e continuar'}
                </Button>
                {/* O número que não é do buffet sai daqui mesmo, sem confirmar. */}
                {pendenteConectado && (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setConfirmaDesconectar(true)}
                    disabled={mDesconectar.isPending || mAceitar.isPending}
                  >
                    <Unplug className="h-4 w-4" />
                    {mDesconectar.isPending ? 'Desconectando…' : 'Desconectar'}
                  </Button>
                )}
              </div>
            ) : conectado ? (
              /* 3. Conectado. */
              <div className="space-y-3">
                <div className="divide-y divide-border/60 rounded-lg border border-border text-[13px]">
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">Número</span>
                    <span className="font-medium tabular-nums text-foreground">{telefoneNaTela(numero?.telefone) || 'Não informado'}</span>
                  </div>
                  {numero?.nome_perfil && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <span className="text-muted-foreground">Nome no WhatsApp</span>
                      <span className="truncate font-medium text-foreground">{numero.nome_perfil}</span>
                    </div>
                  )}
                  {numero?.status_em && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <span className="text-muted-foreground">Desde</span>
                      <span className="font-medium text-foreground">{dataHora(numero.status_em)}</span>
                    </div>
                  )}
                </div>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => setConfirmaTrocar(true)}
                  disabled={mTrocar.isPending || mDesconectar.isPending}
                >
                  <Repeat className="h-4 w-4" />
                  {mTrocar.isPending ? 'Soltando o celular…' : 'Trocar de número'}
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => setConfirmaDesconectar(true)}
                  disabled={mDesconectar.isPending || mTrocar.isPending}
                >
                  <Unplug className="h-4 w-4" />
                  {mDesconectar.isPending ? 'Desconectando…' : 'Desconectar'}
                </Button>
              </div>
            ) : qr || comCodigo ? (
              /* 2. Lendo o QR ou digitando o código. */
              <div className="space-y-3">
                {!comCodigo ? (
                  <>
                    <p className="text-[13px] text-foreground">
                      {trocando
                        ? 'No celular do número novo: WhatsApp, Aparelhos conectados, Conectar um aparelho.'
                        : 'No celular do buffet: WhatsApp, Aparelhos conectados, Conectar um aparelho.'}
                    </p>
                    <div className="flex justify-center">
                      {qrSrc ? (
                        // Fundo branco de propósito: QR em tema escuro não escaneia.
                        <img src={qrSrc} alt="QR code para conectar o WhatsApp" className="h-60 w-60 rounded-lg bg-white p-2" />
                      ) : (
                        <div className="flex h-60 w-60 items-center justify-center rounded-lg bg-muted">
                          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => mConectar.mutate()} disabled={mConectar.isPending}>
                        <RefreshCw className={mConectar.isPending ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
                        Gerar novo QR
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => { setComCodigo(true); setCodigo(null); }}>
                        <KeyRound className="h-4 w-4" />
                        Conectar com código
                      </Button>
                    </div>
                  </>
                ) : codigo ? (
                  <>
                    <p className="text-[13px] text-foreground">
                      {trocando
                        ? 'No celular do número novo: WhatsApp, Aparelhos conectados, Conectar um aparelho, Conectar com número de telefone. Digite o código:'
                        : 'No celular do buffet: WhatsApp, Aparelhos conectados, Conectar um aparelho, Conectar com número de telefone. Digite o código:'}
                    </p>
                    <p className="select-all rounded-lg bg-muted py-3 text-center font-mono text-2xl font-bold tracking-[0.3em] text-foreground">
                      {codigo}
                    </p>
                    <Button variant="ghost" size="sm" className="w-full" onClick={voltarParaOQr}>
                      <QrCode className="h-4 w-4" />
                      Voltar para o QR
                    </Button>
                  </>
                ) : (
                  <>
                    {/* Pedido da dona, 16/10/2026: obrigatório com borda
                        vermelha desde a abertura e o Gerar só libera
                        preenchido. */}
                    <label className={cn(
                      'block text-[13px] font-medium text-foreground',
                      !telefoneValido(telefone) && '[&_div.glass-input]:!border-destructive',
                    )}>
                      <span className="mb-1 flex items-center gap-1.5">
                        Número do WhatsApp do buffet *
                        <InfoDica compacto rotulo="Sobre o código">
                          O WhatsApp manda um código de 8 letras para digitar no celular, no lugar de ler o QR.
                        </InfoDica>
                      </span>
                      <TelefoneInput value={telefone} onChange={setTelefone} rotulo="Número do WhatsApp do buffet" />
                    </label>
                    <div className="flex gap-2">
                      <Button variant="outline" className="flex-1" onClick={voltarParaOQr}>
                        <QrCode className="h-4 w-4" />
                        Usar o QR
                      </Button>
                      <Button
                        className="flex-1"
                        disabled={!telefoneValido(telefone) || mCodigo.isPending}
                        title={!telefoneValido(telefone) && !mCodigo.isPending ? 'Preencha os campos com borda vermelha' : undefined}
                        onClick={() => mCodigo.mutate()}
                      >
                        {mCodigo.isPending ? 'Gerando…' : 'Gerar código'}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              /* Aceito e ainda não conectado (ou caiu): conectar. */
              <Button className="w-full" onClick={() => mConectar.mutate()} disabled={mConectar.isPending}>
                <QrCode className="h-4 w-4" />
                {mConectar.isPending
                  ? 'Gerando o QR…'
                  : status === 'nao_conectado' ? 'Conectar'
                    : status === 'aguardando_qr' ? 'Mostrar o QR' : 'Conectar de novo'}
              </Button>
            )}

            {podeApagar && (
              <Button
                variant="outline"
                className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setConfirmaApagar(true)}
                disabled={mApagar.isPending}
              >
                <Trash2 className="h-4 w-4" />
                {mApagar.isPending ? 'Apagando…' : 'Apagar conexão'}
              </Button>
            )}
          </div>

          {/* O aviso de que a central usa a Evolution API (condição da licença
              dela) fica só para os administradores da Regra 3, no "i" da
              funcionalidade Conversas em Grupos de acesso: os buffets não
              precisam saber a tecnologia (pedido do dono, 05/10/2026). */}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmaDesconectar}
        onOpenChange={setConfirmaDesconectar}
        title="Desconectar o WhatsApp do buffet?"
        description="As conversas param de chegar ao Regra+ até alguém ler o QR de novo. O que já chegou continua aqui."
        confirmLabel="Desconectar"
        onConfirm={() => mDesconectar.mutate()}
      />

      <ConfirmDialog
        open={confirmaTrocar}
        onOpenChange={setConfirmaTrocar}
        title="Trocar o número do WhatsApp?"
        description="As conversas do número atual ficam guardadas e aparecem no filtro de número. Depois você confirma o checklist do número novo e lê o QR."
        confirmLabel="Trocar de número"
        onConfirm={() => mTrocar.mutate()}
      />

      <ConfirmDialog
        open={confirmaApagar}
        onOpenChange={setConfirmaApagar}
        destrutiva
        title="Apagar a conexão do WhatsApp?"
        description="O número sai do Regra+ e todas as conversas e arquivos guardados aqui são apagados. No celular nada muda. Essa ação não pode ser desfeita."
        confirmLabel="Apagar conexão"
        onConfirm={() => mApagar.mutate()}
      />
    </>
  );
}
