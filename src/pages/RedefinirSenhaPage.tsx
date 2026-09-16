import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Lock, Eye, EyeOff } from 'lucide-react';
import InfoDica from '@/components/InfoDica';

// Página de destino de dois e-mails: o de recuperação de senha e o convite de
// boas-vindas (usuário novo criado pelo admin, pelo Guru ou pela Kirvano). O
// supabase-js processa o token da URL (detectSessionInUrl) e cria a sessão;
// aqui a pessoa define a senha.
//
// O que muda entre os dois é só o texto: o link do convite traz `type=invite`
// (ou `?tipo=convite`, que sobrevive ao link vencido), e a conta convidada tem
// a marca `precisa_definir_senha`. É isso que a gente lê para não dar
// "redefinir" a quem nunca teve senha.
//
// O hash não dá para ler direto da URL: quando este componente monta, o
// supabase-js já trocou o token por sessão e limpou a URL. Por isso o
// `index.html` guarda o endereço original em `window.__authHash` e
// `window.__authSearch` antes de o app subir.
//
// O FORMULÁRIO SÓ APARECE PARA A SESSÃO QUE VEIO DO LINK (ou para conta que
// ainda não tem senha). Com link vencido ou já usado, o supabase-js mantém de
// propósito a sessão que já estava aberta no navegador, e a tela antiga
// oferecia trocar a senha dela: o admin que testasse o convite no próprio
// navegador trocaria a senha dele achando que criou a do cliente.

const SUPORTE = 'suporte@regra3.com.br';

// Guarda, por aba, de qual conta veio o link já validado. Sem isto um F5 depois
// de abrir o link de recuperação escondia o formulário (o hash já foi limpo).
const CHAVE_LINK = 'r3.senhaPeloLink';
const lembrarLink = (userId: string) => {
  try { sessionStorage.setItem(CHAVE_LINK, userId); } catch { /* sem storage: vale só até o F5 */ }
};
const linkLembrado = (userId: string): boolean => {
  try { return sessionStorage.getItem(CHAVE_LINK) === userId; } catch { return false; }
};
const esquecerLink = () => {
  try { sessionStorage.removeItem(CHAVE_LINK); } catch { /* nada a limpar */ }
};

// As mensagens do GoTrue chegam em inglês; quem lê esta tela é o cliente.
function traduzErro(msg: string): string {
  const m = (msg || '').toLowerCase();
  if (m.includes('different from the old password')) return 'Escolha uma senha diferente da anterior.';
  if (m.includes('should be at least') || m.includes('too short')) return 'A senha é curta demais (mínimo de 6 caracteres).';
  if (m.includes('weak') || m.includes('pwned')) return 'Essa senha é fácil de adivinhar. Escolha outra.';
  if (m.includes('expired') || m.includes('invalid')) return `O link expirou. Peça um novo ou escreva para ${SUPORTE}.`;
  if (m.includes('same_password')) return 'Escolha uma senha diferente da anterior.';
  // Sessão do link encerrada no meio (saiu em outra aba, venceu): sem isto o
  // cliente lia "Auth session missing!".
  if (m.includes('session missing') || m.includes('session_not_found') || m.includes('session not found')) {
    return `A conexão do link terminou. Abra o link do e-mail de novo ou escreva para ${SUPORTE}.`;
  }
  return msg || 'Erro ao salvar a senha';
}

type UrlDoLink = {
  hash: URLSearchParams;
  query: URLSearchParams;
};

function lerUrlDoLink(): UrlDoLink {
  const w = window as { __authHash?: string; __authSearch?: string };
  return {
    hash: new URLSearchParams((w.__authHash || window.location.hash || '').replace(/^#/, '')),
    query: new URLSearchParams(w.__authSearch ?? window.location.search ?? ''),
  };
}

function ehConvite({ hash, query }: UrlDoLink): boolean {
  return hash.get('type') === 'invite' || query.get('type') === 'invite' || query.get('tipo') === 'convite';
}

/** Tira parâmetros de credencial da barra de endereço (não ficam no histórico). */
function limparDaUrl(...nomes: string[]) {
  const url = new URL(window.location.href);
  nomes.forEach((n) => url.searchParams.delete(n));
  window.history.replaceState(window.history.state, '', url.toString());
}

type Estado =
  | 'carregando'
  | 'formulario'
  | 'sem-link';   // link vencido, já usado, inválido ou tela aberta sem link

export default function RedefinirSenhaPage() {
  const navigate = useNavigate();
  const [convite, setConvite] = useState(() => ehConvite(lerUrlDoLink()));
  const [estado, setEstado] = useState<Estado>('carregando');
  const [session, setSession] = useState<Session | null>(null);
  // Veio um link e ele não virou sessão: muda o recado de "abra o link" para
  // "o link expirou".
  const [linkFalhou, setLinkFalhou] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  // No modo estrito do React o efeito roda duas vezes; a troca do `code` é de
  // uso único e não pode ir duas vezes ao servidor.
  const iniciou = useRef(false);

  /**
   * Link vencido ou já usado: a sessão que já estava aberta neste navegador é
   * encerrada (só neste navegador), para a tela não mostrar alguém "conectado"
   * como se o link tivesse entrado na conta (pedido do dono em 16/09/2026).
   *
   * A exceção é a conta que ainda NÃO tem senha: quase sempre é a própria
   * pessoa do convite clicando no e-mail pela segunda vez, e encerrar a sessão
   * dela a deixaria sem como criar a senha.
   */
  const encerrarSessaoSeTemSenha = async (s: Session | null): Promise<Session | null> => {
    if (!s || s.user?.user_metadata?.precisa_definir_senha === true) return s;
    esquecerLink();
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return null;
  };

  const decidir = (s: Session | null, veioDoLink: boolean) => {
    setSession(s);
    // A marca do convite é mais confiável que a URL: sobrevive a um refresh e
    // a um link aberto em outra aba.
    const semSenha = s?.user?.user_metadata?.precisa_definir_senha === true;
    if (semSenha) setConvite(true);
    // Conta sem senha também vê o formulário: é a própria conta dela, e o
    // ProtectedRoute manda essa conta para cá, então esconder a prenderia aqui.
    if (s && (veioDoLink || semSenha || linkLembrado(s.user.id))) {
      lembrarLink(s.user.id);
      setEstado('formulario');
    } else {
      setEstado('sem-link');
    }
  };

  useEffect(() => {
    if (iniciou.current) return;
    iniciou.current = true;

    (async () => {
      const url = lerUrlDoLink();
      const erroNoLink = !!(url.hash.get('error') || url.hash.get('error_code') || url.hash.get('error_description')
        || url.query.get('error') || url.query.get('error_code') || url.query.get('error_description'));
      const tokenDoHash = url.hash.get('access_token');
      const codeOriginal = url.query.get('code');
      const codeNaUrl = new URLSearchParams(window.location.search).get('code');
      const tokenHash = url.query.get('token_hash');
      const tipoOtp = url.query.get('type');

      // getSession espera o supabase-js terminar de ler o link da URL.
      const { data } = await supabase.auth.getSession();
      let s = data.session;
      let veioDoLink = false;
      let falhou = false;
      const marcarFalha = () => { falhou = true; setLinkFalhou(true); };

      if (erroNoLink) {
        // Vencido ou já usado. Nunca oferece o formulário por causa do link,
        // mesmo com outra sessão aberta no navegador.
        marcarFalha();
      } else if (tokenDoHash) {
        // Fluxo implícito (o nosso): a sessão do link tem exatamente o token do
        // hash. Qualquer outra é uma sessão que já estava aberta antes.
        veioDoLink = !!s && s.access_token === tokenDoHash;
        if (!veioDoLink) marcarFalha();
      } else if (codeOriginal) {
        if (!codeNaUrl && s) {
          // O supabase-js (fluxo pkce) já trocou o code e apagou da URL.
          veioDoLink = true;
        } else {
          // Fluxo implícito não troca `?code=` sozinho. Tenta aqui; só dá certo
          // se este navegador guardou o verificador quando pediu o e-mail.
          const r = await supabase.auth.exchangeCodeForSession(codeOriginal)
            .catch(() => ({ data: { session: null } }));
          limparDaUrl('code');
          if (r.data?.session) {
            s = r.data.session;
            veioDoLink = true;
          } else {
            marcarFalha();
          }
        }
      } else if (tokenHash && tipoOtp) {
        // Link no formato `?token_hash=`: conferido na hora, sem a tela de
        // "Continuar" que havia antes (o dono pediu para tirar em 15/09/2026:
        // quem clica no e-mail quer ir direto para a senha). O preço: um robô de
        // antivírus que abre o link com navegador de verdade gasta o token, e a
        // pessoa cai no recado de link vencido, com o caminho para pedir outro.
        await confirmarLink();
        return;
      }

      if (falhou) s = await encerrarSessaoSeTemSenha(s);
      decidir(s, veioDoLink);
    })();
    // Roda uma vez só, ao abrir (a trava `iniciou` garante): o token é de uso
    // único, e reconferir quando `confirmarLink` muda de identidade gastaria a
    // chamada à toa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirmarLink = async () => {
    const { query } = lerUrlDoLink();
    const tokenHash = query.get('token_hash');
    const tipo = query.get('type');
    if (!tokenHash || (tipo !== 'invite' && tipo !== 'recovery')) {
      setLinkFalhou(true);
      setEstado('sem-link');
      return;
    }
    setConfirmando(true);
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo })
      .catch((e: Error) => ({ data: { session: null }, error: e }));
    setConfirmando(false);
    limparDaUrl('token_hash', 'type');
    if (error || !data.session) {
      setLinkFalhou(true);
      // Sem sessão do link: a que estava aberta não ganha o formulário (e,
      // se tem senha, é encerrada).
      const anterior = (await supabase.auth.getSession()).data.session;
      decidir(await encerrarSessaoSeTemSenha(anterior), false);
      return;
    }
    decidir(data.session, true);
  };

  const sairDestaConta = async () => {
    esquecerLink();
    await supabase.auth.signOut();
    setSession(null);
    setEstado('sem-link');
  };

  const handleSubmit = async () => {
    if (pw.length < 6) { toast.error('A senha deve ter ao menos 6 caracteres'); return; }
    if (pw !== pw2) { toast.error('As senhas não coincidem'); return; }
    setSaving(true);
    try {
      // Salva a senha e, na mesma chamada, libera a conta (tira a marca que
      // prende o convidado nesta tela).
      const { error } = await supabase.auth.updateUser({
        password: pw,
        data: { precisa_definir_senha: false },
      });
      if (error) throw error;
      esquecerLink();
      // Nos dois casos a sessão do link é encerrada: quem abriu o e-mail entra
      // no sistema pela porta da frente, com a senha que acabou de escolher.
      await supabase.auth.signOut();
      toast.success(
        convite
          ? 'Senha criada! Entre com o seu e-mail e a senha que você acabou de escolher.'
          : 'Senha redefinida! Você já pode entrar.'
      );
      navigate('/login', { replace: true });
    } catch (e) {
      toast.error(traduzErro((e as Error).message));
    } finally {
      setSaving(false);
    }
  };

  const linkSuporte = (
    <a href={`mailto:${SUPORTE}`} className="font-medium text-primary underline-offset-2 hover:underline">
      {SUPORTE}
    </a>
  );

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <div className="glass-strong rounded-2xl p-6 shadow-sm md:p-8">
        <h1 className="mb-1 flex items-center gap-2 text-xl font-bold text-foreground">
          <Lock className="h-5 w-5" /> {convite ? 'Bem-vindo(a) à Regra 3' : 'Redefinir senha'}
        </h1>

        {estado === 'carregando' && (
          <p className="text-sm text-muted-foreground">{confirmando ? 'Conferindo o link…' : 'Carregando…'}</p>
        )}

        {/* Curto de propósito (pedido do dono em 16/09/2026): uma frase, o que
            fazer e o botão. O porquê do link vencido e a regra de segurança
            ficam no "i". */}
        {estado === 'sem-link' && (
          <div className="mt-2 space-y-4 text-sm text-muted-foreground">
            <p className="flex items-start gap-1.5">
              <span>
                {linkFalhou
                  ? `${convite ? 'Este link de convite' : 'Este link'} expirou ou já foi usado.`
                  : `Para ${convite ? 'criar' : 'trocar'} a senha, abra o link que chegou no seu e-mail.`}
              </span>
              <InfoDica compacto rotulo="Sobre o link do e-mail" className="mt-0.5">
                O link do e-mail vale por pouco tempo e uma vez só. Às vezes o próprio programa de e-mail abre o
                link antes da pessoa, e ele chega aqui já usado. Por segurança, esta tela só troca a senha pelo
                link. {session ? 'Se o link era para outra pessoa, saia desta conta e peça um link novo para ela. ' : ''}
                Em caso de dúvida, escreva para {linkSuporte}.
              </InfoDica>
            </p>

            {session?.user?.email ? (
              <>
                <p>
                  Conectado como <span className="font-medium text-foreground">{session.user.email}</span>.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button variant="outline" className="flex-1" onClick={sairDestaConta}>Sair desta conta</Button>
                  <Button className="flex-1" onClick={() => navigate('/', { replace: true })}>Voltar ao sistema</Button>
                </div>
              </>
            ) : (
              <>
                <p>
                  {convite
                    ? <>Peça um novo convite para {linkSuporte}. Se já criou a senha, é só entrar.</>
                    : <>Peça outro em {'"Esqueci minha senha"'}, na tela de entrada.</>}
                </p>
                <Button className="w-full" onClick={() => navigate('/login', { replace: true })}>
                  Ir para a tela de entrada
                </Button>
              </>
            )}
          </div>
        )}

        {estado === 'formulario' && (
          <>
            {linkFalhou && (
              // Só chega aqui com link vencido quando a conta aberta no navegador
              // ainda não tem senha. Pode não ser de quem clicou (computador
              // dividido), por isso o aviso e a conta escrita logo abaixo.
              <p className="mb-3 mt-2 text-sm text-muted-foreground">
                O link que você abriu expirou ou já foi usado. Este navegador já estava conectado na conta abaixo.
              </p>
            )}
            <p className="mb-5 text-sm text-muted-foreground">
              {convite
                ? 'Sua conta já está criada. Escolha a senha que você vai usar para entrar.'
                : 'Escolha uma nova senha para a sua conta.'}
              {session?.user?.email && (
                <>
                  {' '}Conta: <span className="font-medium text-foreground">{session.user.email}</span>
                </>
              )}
            </p>
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {convite ? 'Sua senha' : 'Nova senha'}
                </label>
                <div className="relative">
                  <Input type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)}
                    placeholder="Mínimo de 6 caracteres" className="pr-10" autoComplete="new-password" />
                  <button type="button" onClick={() => setShow(!show)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                    aria-label={show ? 'Esconder senha' : 'Mostrar senha'}>
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {convite ? 'Confirmar senha' : 'Confirmar nova senha'}
                </label>
                <Input type={show ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)}
                  placeholder="Repita a senha" autoComplete="new-password"
                  onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }} />
              </div>
              <Button onClick={handleSubmit} disabled={saving} className="w-full">
                {saving ? 'Salvando…' : convite ? 'Criar minha senha' : 'Salvar nova senha'}
              </Button>
              {/* Saída da tela. Conta sem senha não abre nenhuma outra rota (o
                  ProtectedRoute devolve para cá e o /login devolve para dentro),
                  então sem "Sair" quem caiu na conta de outra pessoa ficaria
                  preso aqui ou criaria a senha dela. Quem só veio trocar a senha
                  pode desistir e voltar ao sistema. */}
              <div className="flex flex-col gap-1 pt-1 sm:flex-row sm:justify-center">
                <Button type="button" variant="ghost" size="sm" onClick={sairDestaConta} disabled={saving}>
                  Não é a sua conta? Sair
                </Button>
                {!convite && (
                  <Button type="button" variant="ghost" size="sm" disabled={saving}
                    onClick={() => { esquecerLink(); navigate('/', { replace: true }); }}>
                    Voltar ao sistema
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
