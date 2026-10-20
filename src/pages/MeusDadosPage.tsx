import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase, cal } from '@/integrations/supabase/client';
import { sendRecoveryEmail } from '@/lib/supabase-store';
import { chaveDoMeuPerfil, useMeuPerfil, type MeuPerfil } from '@/hooks/use-meu-perfil';
import { invalidarPessoas } from '@/lib/cadastro-sync';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { User, Mail, Lock, CalendarDays, CalendarClock, Eye, EyeOff, Camera, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import InfoDica from '@/components/InfoDica';
import { useAcesso } from '@/hooks/use-acesso';
import { diasDeCalendarioAte, listarMeuAcesso } from '@/lib/permissoes';
import { diaEmSP, diaNaTela } from '@/lib/ofertas';
import DisponibilidadeEditor from '@/components/crm/DisponibilidadeEditor';
import { useMinhaPessoaDoCrm } from '@/hooks/use-disponibilidade';

/**
 * O prazo de um produto: até quando vale, sem prazo, ou quando venceu. O dia é
 * o de Brasília, como o vencimento é gravado (fim do dia), seja qual for o fuso
 * do aparelho.
 */
function PrazoDoAcesso({ fim, vigente }: { fim: string | null; vigente: boolean }) {
  if (!vigente) {
    return <span className="text-[13px] text-destructive">Venceu em {diaNaTela(diaEmSP(fim))}</span>;
  }
  if (!fim) return <span className="text-[13px] text-muted-foreground">Sem prazo</span>;
  const dias = diasDeCalendarioAte(fim);
  const perto = dias <= 7;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] ${
      perto ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-muted-foreground'
    }`}>
      <CalendarDays className="h-3.5 w-3.5" />
      Vale até {diaNaTela(diaEmSP(fim))}
      {perto && ` · ${dias <= 0 ? 'vence hoje' : dias === 1 ? 'amanhã' : `faltam ${dias} dias`}`}
    </span>
  );
}

/**
 * O login guarda uma cópia do nome e da foto (os e-mails do sistema usam o
 * nome dela). Falhar aqui não desfaz o que foi salvo no perfil: quem chama
 * avisa que a cópia ficou para trás.
 */
async function copiarParaOLogin(dados: { nome?: string; avatar_url?: string }): Promise<boolean> {
  try {
    const { error } = await supabase.auth.updateUser({ data: dados });
    return !error;
  } catch {
    return false;
  }
}

export default function MeusDadosPage() {
  const { user } = useAuth();
  const acesso = useAcesso();
  // Pedido da dona, 19/10/2026: cada pessoa define aqui também os horários
  // livres dela para reunião. Só aparece para quem já tem cadastro no Comercial.
  const { data: pessoaDoCrm } = useMinhaPessoaDoCrm(user?.id);
  const qc = useQueryClient();

  const [name, setName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  // A mesma leitura do menu lateral (['profile-me', uid]): salvar aqui acerta
  // os dois na hora. A foto vem dela; o metadata só vale enquanto não chega.
  const { perfil, chegou: perfilChegou, falhou: perfilFalhou, avatarUrl } = useMeuPerfil();
  const nomeDoServidor = perfil?.name || ((user?.user_metadata as { nome?: string } | undefined)?.nome ?? '');
  // O campo se preenche sempre que chega um nome novo do servidor, enquanto a
  // pessoa não mexeu nele. Antes ele se preenchia UMA vez, com o que estivesse
  // no cache: quem voltava à tela via o nome antigo, a releitura era ignorada
  // e um novo Salvar regravava o antigo por cima (29/09/2026). Se a leitura
  // falhar, o nome do login entra como reserva, em vez de o campo ficar vazio.
  const mexeuNoNome = useRef(false);
  // O texto que está no campo: depois da resposta do salvar, diz se a pessoa
  // continuou digitando enquanto gravava.
  const noCampo = useRef('');
  useEffect(() => {
    if (!(perfilChegou || perfilFalhou) || mexeuNoNome.current) return;
    noCampo.current = nomeDoServidor;
    setName(nomeDoServidor);
  }, [perfilChegou, perfilFalhou, nomeDoServidor]);

  /** Grava no cache de ['profile-me'] o que acabou de ser salvo. */
  const guardarNoCache = (patch: Partial<MeuPerfil>) => {
    if (!user) return;
    qc.setQueryData<MeuPerfil | null>(chaveDoMeuPerfil(user.id), (p) => ({
      name: p?.name ?? null,
      avatar_url: p?.avatar_url ?? null,
      ...patch,
    }));
  };

  // Os produtos comprados e o prazo de cada um. `null` = banco ainda sem a
  // função: a seção cai na lista de grupos, como era antes.
  const { data: meuAcesso = null } = useQuery({
    queryKey: ['meu-acesso', user?.id],
    enabled: !!user && !acesso.isAdmin,
    queryFn: listarMeuAcesso,
  });

  const displayName = name || (user?.user_metadata?.nome as string) || user?.email?.split('@')[0] || 'Usuário';
  const initial = displayName.charAt(0).toUpperCase();

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    if (!file.type.startsWith('image/')) { toast.error('Selecione um arquivo de imagem'); return; }
    if (file.size > 3 * 1024 * 1024) { toast.error('Imagem muito grande (máximo 3 MB)'); return; }
    setUploadingPhoto(true);
    try {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const path = `${user.id}/avatar.${ext}`;
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('avatars').getPublicUrl(path);
      const url = `${data.publicUrl}?t=${Date.now()}`;
      // O perfil é a fonte (menu, listas de buffet): se ele recusar, a foto
      // não foi trocada, mesmo com o arquivo já no armazenamento.
      const { error: erroPerfil } = await cal().from('profiles').update({ avatar_url: url }).eq('user_id', user.id);
      if (erroPerfil) throw erroPerfil;
      guardarNoCache({ avatar_url: url });
      invalidarPessoas(qc);
      if (await copiarParaOLogin({ avatar_url: url })) {
        toast.success('Foto atualizada');
      } else {
        toast.warning('A foto foi salva, mas o login ficou com a antiga.', {
          description: 'Envie a foto de novo para tentar outra vez.',
        });
      }
    } catch {
      toast.error('Erro ao enviar a foto');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveName = async () => {
    if (!user || !name.trim()) return;
    const nome = name.trim();
    setSavingName(true);
    try {
      const { error } = await cal().from('profiles').update({ name: nome }).eq('user_id', user.id);
      if (error) throw error;
      // O valor novo entra no cache na hora (esta tela e o menu leem dele) e
      // o campo volta a acompanhar o servidor. Depois, todas as telas que
      // mostram o nome ficam sabendo: o banco já levou a troca para a equipe,
      // o Comercial, o histórico, as ações e o nome do buffet.
      guardarNoCache({ name: nome });
      // Quem continuou digitando enquanto gravava não perde o texto: o campo
      // só volta a acompanhar o servidor se ainda mostra o que foi salvo.
      if (noCampo.current.trim() === nome) {
        mexeuNoNome.current = false;
        noCampo.current = nome;
        setName(nome);
      }
      invalidarPessoas(qc);
      if (await copiarParaOLogin({ nome })) {
        toast.success('Nome atualizado com sucesso');
      } else {
        toast.warning('O nome foi salvo, mas o login ficou com o antigo.', {
          description: 'Os e-mails do sistema podem sair com o nome antigo. Salve de novo para tentar outra vez.',
        });
      }
    } catch (e) {
      // O banco recusa o nome de outra pessoa da mesma equipe (23505, com a
      // mensagem em português da migração 20260929150000): esse motivo aparece.
      // O resto fica no aviso de sempre.
      const erro = e as { code?: string; message?: string } | null;
      if (erro?.code === '23505' && erro.message?.startsWith('Já existe outra pessoa')) {
        toast.error(erro.message);
      } else {
        toast.error('Não foi possível salvar o nome. Tente de novo.');
      }
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async () => {
    if (!user?.email) return;
    if (!currentPassword) { toast.error('Informe a senha atual'); return; }
    if (!newPassword || !confirmPassword) { toast.error('Preencha a nova senha e a confirmação'); return; }
    if (newPassword !== confirmPassword) { toast.error('As senhas não coincidem'); return; }
    if (newPassword.length < 6) { toast.error('A nova senha deve ter no mínimo 6 caracteres'); return; }
    setSavingPassword(true);
    try {
      // Confirma a senha atual reautenticando; se estiver errada, não troca.
      const { error: reauthErr } = await supabase.auth.signInWithPassword({ email: user.email, password: currentPassword });
      if (reauthErr) { toast.error('Senha atual incorreta'); return; }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success('Senha alterada com sucesso');
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
    } catch {
      toast.error('Erro ao alterar senha. Tente novamente.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendReset = async () => {
    if (!user?.email) return;
    setSendingReset(true);
    try {
      await sendRecoveryEmail(user.email, 'meus_dados');
      toast.success('Enviamos um link de redefinição para o seu e-mail.');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao enviar o e-mail');
    } finally {
      setSendingReset(false);
    }
  };

  const memberSince = user?.created_at ? format(parseISO(user.created_at), 'dd/MM/yyyy') : null;

  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <div className="grid gap-6 lg:grid-cols-2">
      <section className="glass-strong rounded-2xl p-6 md:p-8 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground mb-5">
          <User className="h-5 w-5" /> Informações da conta
        </h2>

        {/* Foto de perfil */}
        <div className="mb-6 flex items-center gap-4">
          <div className="relative">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Foto de perfil" className="h-20 w-20 rounded-full object-cover ring-2 ring-border" />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-2xl font-semibold text-primary ring-2 ring-border">
                {initial}
              </div>
            )}
          </div>
          <div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
            <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploadingPhoto}>
              <Camera className="h-4 w-4" /> {uploadingPhoto ? 'Enviando...' : 'Alterar foto'}
            </Button>
            <p className="mt-1.5 text-xs text-muted-foreground">JPG ou PNG, até 3 MB.</p>
          </div>
        </div>

        <div className="space-y-5">
          <div>
            <Label className="flex items-center gap-2 mb-2 text-muted-foreground">
              <Mail className="h-4 w-4" /> E-mail
            </Label>
            <div className="rounded-md border border-input bg-muted/40 px-3 py-2 text-sm text-foreground">{user?.email}</div>
          </div>

          <div>
            <Label className="flex items-center gap-2 mb-2 text-muted-foreground">
              <User className="h-4 w-4" /> Nome
            </Label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={name}
                onChange={(e) => { mexeuNoNome.current = true; noCampo.current = e.target.value; setName(e.target.value); }}
                placeholder="Seu nome" maxLength={100} className="flex-1"
              />
              <Button onClick={handleSaveName} disabled={savingName || !name.trim()}>
                {savingName ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>

          {memberSince && (
            <div>
              <Label className="flex items-center gap-2 mb-2 text-muted-foreground">
                <CalendarDays className="h-4 w-4" /> Membro desde
              </Label>
              <div className="rounded-md border border-input bg-muted/40 px-3 py-2 text-sm text-foreground">{memberSince}</div>
            </div>
          )}

          {/* Até quando o acesso vale. Dentro do card da conta, logo abaixo de
              "Membro desde", porque é a mesma pergunta: o que é a minha conta e
              até quando ela vale. Como seção própria, quebrava o grid de duas
              colunas e deixava "Alterar senha" desalinhada. */}
          {!acesso.isAdmin && !acesso.loading && (
            <div>
              <Label className="mb-2 flex items-center gap-2 text-muted-foreground">
                <KeyRound className="h-4 w-4" /> Meu acesso
                <InfoDica rotulo="Sobre: meu acesso">
                  Aqui estão os produtos que você comprou e até quando cada um
                  vale. Cada produto libera um conjunto de telas, e o que você
                  enxerga é a soma de todos eles. Um produto com prazo deixa de
                  valer no dia seguinte ao vencimento. Os outros continuam.
                </InfoDica>
              </Label>

              {meuAcesso ? (
                // O produto comprado e a data (pedido do dono em 16/09/2026).
                meuAcesso.length === 0 ? (
                  <div className="rounded-md border border-input bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                    Nenhum produto liberado. Fale com a Regra 3.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {meuAcesso.map((item) => (
                      <div key={`${item.tipo}-${item.nome ?? ''}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-input bg-muted/40 px-3 py-2">
                        <span className={`text-sm ${item.vigente ? 'text-foreground' : 'text-muted-foreground'}`}>
                          {item.tipo === 'manual' ? 'Acesso liberado pela Regra 3' : item.nome}
                        </span>
                        <PrazoDoAcesso fim={item.fim} vigente={item.vigente} />
                      </div>
                    ))}
                  </div>
                )
              ) : acesso.grupos.length === 0 ? (
                <div className="rounded-md border border-input bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                  Nenhum produto liberado. Fale com a Regra 3.
                </div>
              ) : (
                // Banco ainda sem a função da migração 20260916100000: o jeito
                // antigo, pelos grupos.
                <div className="flex flex-col gap-2">
                  {acesso.grupos.map((g) => {
                    const dias = g.expira_em ? diasDeCalendarioAte(g.expira_em) : null;
                    const perto = dias !== null && dias <= 7;
                    return (
                      <div key={g.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-input bg-muted/40 px-3 py-2">
                        <span className="text-sm text-foreground">{g.nome}</span>
                        {g.expira_em ? (
                          <span className={`inline-flex items-center gap-1.5 text-[13px] ${
                            perto ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-muted-foreground'
                          }`}>
                            <CalendarDays className="h-3.5 w-3.5" />
                            Vale até {format(parseISO(g.expira_em), 'dd/MM/yyyy')}
                            {perto && dias !== null && ` · ${dias <= 0 ? 'vence hoje' : dias === 1 ? 'amanhã' : `faltam ${dias} dias`}`}
                          </span>
                        ) : (
                          <span className="text-[13px] text-muted-foreground">Sem prazo</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="glass-strong rounded-2xl p-6 md:p-8 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground mb-5">
          <Lock className="h-5 w-5" /> Alterar senha
        </h2>

        <div className="space-y-5">
          <div>
            <Label className="mb-2 block text-muted-foreground">Senha atual</Label>
            <div className="relative">
              <Input type={showCurrent ? 'text' : 'password'} value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)} className="pr-10" placeholder="Sua senha atual" />
              <button type="button" onClick={() => setShowCurrent(!showCurrent)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showCurrent ? 'Esconder senha' : 'Mostrar senha'}>
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <Label className="mb-2 block text-muted-foreground">Nova senha</Label>
            <div className="relative">
              <Input type={showNew ? 'text' : 'password'} value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)} className="pr-10" placeholder="Mínimo de 6 caracteres" />
              <button type="button" onClick={() => setShowNew(!showNew)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showNew ? 'Esconder senha' : 'Mostrar senha'}>
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <Label className="mb-2 block text-muted-foreground">Confirmar nova senha</Label>
            <div className="relative">
              <Input type={showConfirm ? 'text' : 'password'} value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)} className="pr-10" placeholder="Repita a nova senha"
                onKeyDown={(e) => { if (e.key === 'Enter') handleChangePassword(); }} />
              <button type="button" onClick={() => setShowConfirm(!showConfirm)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showConfirm ? 'Esconder senha' : 'Mostrar senha'}>
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button onClick={handleChangePassword} disabled={savingPassword}>
            {savingPassword ? 'Alterando...' : 'Alterar senha'}
          </Button>

          <div className="border-t border-border pt-4">
            <p className="mb-2 text-sm text-muted-foreground">Esqueceu a senha atual? Redefina por e-mail:</p>
            <Button type="button" variant="outline" onClick={handleSendReset} disabled={sendingReset}>
              <Mail className="h-4 w-4" /> {sendingReset ? 'Enviando...' : 'Enviar link de redefinição por e-mail'}
            </Button>
          </div>
        </div>
      </section>

      {pessoaDoCrm && (
        <section className="glass-strong rounded-2xl p-6 md:p-8 shadow-sm lg:col-span-2" aria-label="Minha agenda">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground mb-5">
            <CalendarClock className="h-5 w-5" /> Minha agenda
            <InfoDica rotulo="Sobre a minha agenda">
              Os dias e horários em que você aceita reunião. Fora deles a sua agenda fica trancada em cinza no
              Comercial. O agente do WhatsApp só sugere horário com você se a agenda estiver ligada.
            </InfoDica>
          </h2>
          <div className="max-w-2xl">
            <DisponibilidadeEditor usuarioId={pessoaDoCrm.id} empresaId={pessoaDoCrm.empresa_id} />
          </div>
        </section>
      )}
      </div>
    </div>
  );
}
