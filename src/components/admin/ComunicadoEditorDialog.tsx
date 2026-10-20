// O editor de um comunicado (Configurações, E-mails, Comunicados): nome,
// assunto, texto, o botão de entrar e a prévia do e-mail.
//
// O admin escreve TEXTO, e não HTML, ao contrário da subaba Modelos: o
// comunicado vai para o grupo inteiro de uma vez, e a moldura dos e-mails do
// sistema (supabase/emails/moldura/comunicado.html) é que garante que ele sai
// igual no Gmail e no Outlook. A prévia usa as MESMAS funções do envio
// (montarComunicado e preencher, do espelho em src/lib/email-envio.ts): o que
// aparece aqui é o que a Edge Function email-fila monta.
//
// As regras de `validarComunicado` são as dos CHECKs da tabela: a tela avisa
// enquanto se digita, em vez de o banco recusar no Salvar.
import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  LIMITES_DO_COMUNICADO, VARIAVEIS_DO_COMUNICADO, montarComunicado, preencher, validarComunicado,
  valoresDoComunicado,
} from '@/lib/email-envio';
import {
  CHAVE_COMUNICADOS, criarComunicado, mensagemDeErroDoEnvio, salvarComunicado,
  type Comunicado, type DadosDoComunicado,
} from '@/lib/email-grupo';
import molduraBruta from '../../../supabase/emails/moldura/comunicado.html?raw';

/**
 * A moldura com quebra LF, como o git guarda e como a cópia gerada para a Edge
 * Function sai. Numa cópia de trabalho no Windows o `?raw` traz CRLF (ver
 * src/lib/emails.ts), e a prévia não deve diferir do envio nem nisso.
 */
const MOLDURA = molduraBruta.replace(/\r\n/g, '\n');

/** A pessoa de exemplo da prévia. */
const EXEMPLO = { nome: 'Maria Silva', email: 'maria@exemplo.com.br' };

/** O que cada variável vira, para o `title` do botão que a insere. */
const DESCRICAO_DA_VARIAVEL: Record<(typeof VARIAVEIS_DO_COMUNICADO)[number], string> = {
  Nome: 'Nome de quem recebe. Sem nome no cadastro, sai "cliente".',
  PrimeiroNome: 'Só o primeiro nome de quem recebe. Sem nome no cadastro, sai "cliente".',
  Email: 'E-mail de quem recebe.',
  SiteURL: 'Endereço do sistema, sem barra no fim.',
};

const VAZIO: DadosDoComunicado = { nome: '', assunto: '', texto: '', com_botao: true };

/** Endereço do sistema na prévia: o do próprio site no ar, o de produção fora dele. */
const siteDaPrevia = () =>
  (typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? window.location.origin
    : 'https://regramais.regra3.com.br');

export default function ComunicadoEditorDialog({
  comunicado, onFechar,
}: {
  /** null = comunicado novo. */
  comunicado: Comunicado | null;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const original: DadosDoComunicado = comunicado
    ? { nome: comunicado.nome, assunto: comunicado.assunto, texto: comunicado.texto, com_botao: comunicado.com_botao }
    : VAZIO;
  const [form, setForm] = useState<DadosDoComunicado>(original);
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [descartando, setDescartando] = useState(false);
  /** Onde o clique numa variável escreve: o último campo de texto que teve foco. */
  const [campoDaVariavel, setCampoDaVariavel] = useState<'assunto' | 'texto'>('texto');
  const refAssunto = useRef<HTMLInputElement>(null);
  const refTexto = useRef<HTMLTextAreaElement>(null);

  const editar = (parcial: Partial<DadosDoComunicado>) => setForm((f) => ({ ...f, ...parcial }));

  const mudou = form.nome !== original.nome || form.assunto !== original.assunto
    || form.texto !== original.texto || form.com_botao !== original.com_botao;
  const erros = validarComunicado(form);
  // Num comunicado novo, "dê um nome" logo ao abrir soaria como bronca: os
  // erros aparecem depois da primeira mudança ou da tentativa de salvar.
  const mostrarErros = (mudou || tentouSalvar) && erros.length > 0;
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. A borda é só para o que falta
  // ou passa do limite; a lista de erros acima continua esperando a primeira
  // mudança, para não abrir com bronca escrita.
  const faltaNome = !form.nome.trim() || form.nome.trim().length > LIMITES_DO_COMUNICADO.nome;
  const faltaAssunto = !form.assunto.trim() || form.assunto.trim().length > LIMITES_DO_COMUNICADO.assunto;
  const faltaTexto = !form.texto.trim() || form.texto.trim().length > LIMITES_DO_COMUNICADO.texto;
  const faltaCampo = faltaNome || faltaAssunto || faltaTexto;

  const valores = useMemo(() => valoresDoComunicado({ ...EXEMPLO, siteUrl: siteDaPrevia() }), []);
  const html = useMemo(
    () => preencher(montarComunicado(MOLDURA, { assunto: form.assunto, texto: form.texto, comBotao: form.com_botao }), valores),
    [form.assunto, form.texto, form.com_botao, valores],
  );
  // No assunto os valores entram como texto da tela, e o nome de exemplo não
  // tem nada que o escape mudaria.
  const assuntoDaPrevia = preencher(form.assunto.trim(), valores);

  const inserir = (variavel: string) => {
    const token = `{{ .${variavel} }}`;
    const el = campoDaVariavel === 'assunto' ? refAssunto.current : refTexto.current;
    const atual = form[campoDaVariavel];
    // Entra onde está o cursor (ou por cima do que está selecionado); sem
    // cursor conhecido, no fim.
    const inicio = el?.selectionStart ?? atual.length;
    const fim = el?.selectionEnd ?? atual.length;
    editar({ [campoDaVariavel]: atual.slice(0, inicio) + token + atual.slice(fim) });
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(inicio + token.length, inicio + token.length);
    });
  };

  const pedirFechar = () => {
    if (salvando) return;
    if (mudou) setDescartando(true);
    else onFechar();
  };

  const salvar = async () => {
    setTentouSalvar(true);
    if (erros.length || salvando) return;
    setSalvando(true);
    try {
      if (comunicado) await salvarComunicado(comunicado.id, form);
      else await criarComunicado(form);
      // Sem esperar a lista voltar: se a releitura falhar, o comunicado já
      // está gravado e o diálogo não pode ficar preso aberto por isso.
      qc.invalidateQueries({ queryKey: CHAVE_COMUNICADOS });
      toast.success(comunicado ? 'Comunicado salvo' : 'Comunicado criado');
      onFechar();
    } catch (e) {
      toast.error(mensagemDeErroDoEnvio(e));
      setSalvando(false);
    }
  };

  // Fora do <label>: dentro dele o leitor de tela anunciaria "Nome 0/80".
  const contador = (n: number, limite: number) => (
    <span aria-hidden="true" className={cn('text-[11px] tabular-nums', n > limite ? 'text-destructive' : 'text-muted-foreground/70')}>
      {n.toLocaleString('pt-BR')}/{limite.toLocaleString('pt-BR')}
    </span>
  );

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!o) pedirFechar(); }}>
        {/* Sem foco automático: o primeiro focável é o "i" do título, e o anel
            de foco nele ao abrir parecia um aviso aceso. */}
        <DialogContent
          className="glass-strong flex max-h-[92dvh] flex-col sm:max-w-5xl"
          onOpenAutoFocus={(ev) => ev.preventDefault()}
        >
          <DialogHeader>
            <TituloComDica
              className="pr-6"
              dica={
                <>
                  O comunicado é uma mensagem pronta para mandar a um grupo de acesso, na lista de usuários do
                  grupo. Escreva o texto normal: linha em branco separa parágrafos. As variáveis são trocadas
                  pelos dados de cada pessoa no envio.
                  <br /><br />
                  Comunicado não leva link de acesso nem código: para quem precisa criar a senha, use a
                  mensagem de acesso. Editar não muda os envios já criados, que guardam a cópia do texto.
                </>
              }
            >
              {comunicado ? 'Editar comunicado' : 'Novo comunicado'}
            </TituloComDica>
          </DialogHeader>

          {/* Rola por dentro, com o rodapé sempre à vista. No `lg` o formulário
              e a prévia ficam lado a lado; antes disso a prévia desce. */}
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-3">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="comunicado-nome" className="text-xs font-medium text-muted-foreground">Nome *</label>
                    {contador(form.nome.trim().length, LIMITES_DO_COMUNICADO.nome)}
                  </div>
                  <Input id="comunicado-nome" value={form.nome} onChange={(e) => editar({ nome: e.target.value })}
                    aria-invalid={faltaNome || undefined}
                    className={cn(faltaNome && 'border-destructive')}
                    placeholder="Ex.: Aviso das aulas de outubro" />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="comunicado-assunto" className="text-xs font-medium text-muted-foreground">Assunto do e-mail *</label>
                    {contador(form.assunto.trim().length, LIMITES_DO_COMUNICADO.assunto)}
                  </div>
                  <Input id="comunicado-assunto" ref={refAssunto} value={form.assunto}
                    aria-invalid={faltaAssunto || undefined}
                    className={cn(faltaAssunto && 'border-destructive')}
                    onFocus={() => setCampoDaVariavel('assunto')}
                    onChange={(e) => editar({ assunto: e.target.value })}
                    placeholder="Ex.: {{ .PrimeiroNome }}, as aulas de outubro já estão no ar" />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="comunicado-texto" className="text-xs font-medium text-muted-foreground">Texto *</label>
                    {contador(form.texto.trim().length, LIMITES_DO_COMUNICADO.texto)}
                  </div>
                  <Textarea id="comunicado-texto" ref={refTexto} value={form.texto} rows={12}
                    onFocus={() => setCampoDaVariavel('texto')}
                    onChange={(e) => editar({ texto: e.target.value })}
                    aria-invalid={faltaTexto || undefined}
                    className={cn('glass-input text-[13.5px] leading-relaxed', faltaTexto && '!border-destructive')} />
                </div>

                {/* As variáveis viram botões: digitar `{{ .PrimeiroNome }}` à mão
                    é onde nasce o `{{ PrimeiroNome }}` sem ponto que sairia cru. */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    Inserir
                    <InfoDica compacto rotulo="Sobre as variáveis">
                      Clique para inserir no assunto ou no texto, onde estiver o cursor. No envio, cada uma vira o
                      dado de quem recebe.
                    </InfoDica>
                  </span>
                  {VARIAVEIS_DO_COMUNICADO.map((v) => (
                    <button
                      key={v}
                      type="button"
                      // Sem roubar o foco: o cursor continua no campo onde a
                      // variável vai entrar.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => inserir(v)}
                      title={DESCRICAO_DA_VARIAVEL[v]}
                      aria-label={`Inserir a variável ${v}`}
                      className="rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                    >
                      {`{{ .${v} }}`}
                    </button>
                  ))}
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-foreground">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                    checked={form.com_botao}
                    onChange={(e) => editar({ com_botao: e.target.checked })}
                  />
                  Mostrar o botão Entrar no sistema
                </label>

                {mostrarErros && (
                  <ul aria-live="polite" className="space-y-0.5 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[12.5px] text-destructive [overflow-wrap:anywhere]">
                    {erros.map((e) => <li key={e}>{e}</li>)}
                  </ul>
                )}
              </div>

              <div className="flex min-w-0 flex-col gap-2">
                <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  Prévia
                  <InfoDica compacto rotulo="Sobre a prévia">
                    As variáveis aparecem com os dados de uma pessoa de exemplo, {EXEMPLO.nome}. No envio, valem
                    os dados de cada pessoa do grupo.
                  </InfoDica>
                </p>
                <p className="text-[13px] text-foreground [overflow-wrap:anywhere]">
                  <span className="text-muted-foreground">Assunto: </span>
                  {assuntoDaPrevia || <span className="text-muted-foreground">(sem assunto)</span>}
                </p>
                {/* `sandbox` vazio: sem scripts, sem formulários e sem a sessão
                    do sistema, como o cliente de e-mail. Altura fixa: o iframe
                    não cresce com o conteúdo e cairia nos 150px padrão. */}
                <iframe
                  title="Prévia do comunicado"
                  sandbox=""
                  referrerPolicy="no-referrer"
                  srcDoc={html}
                  className="h-[480px] w-full rounded-lg border border-border bg-white lg:h-[560px]"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={pedirFechar} disabled={salvando}>
              Cancelar
            </Button>
            <Button className="flex-1 gap-2 sm:flex-none" onClick={salvar}
              disabled={salvando || (!!comunicado && !mudou) || erros.length > 0}
              title={salvando ? undefined
                : faltaCampo ? 'Preencha os campos com borda vermelha'
                  : erros.length ? erros[0] : undefined}>
              {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
              {salvando ? 'Salvando…' : comunicado ? 'Salvar' : 'Criar comunicado'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={descartando}
        onOpenChange={setDescartando}
        title="Descartar o que foi escrito?"
        description="As mudanças deste comunicado ainda não foram salvas e se perdem ao fechar."
        confirmLabel="Descartar"
        cancelLabel="Continuar editando"
        destrutiva
        onConfirm={onFechar}
      />
    </>
  );
}
