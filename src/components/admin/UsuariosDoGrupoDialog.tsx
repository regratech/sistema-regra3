// Quem está num grupo de acesso: o que abre ao clicar no número de usuários da
// tabela de grupos (Configurações, Grupos de acesso).
//
// Pedido do dono em 15/09/2026, como primeiro passo do envio de e-mail em massa
// para um grupo: antes de mandar qualquer coisa, ver quem está ali e em que pé
// está cada conta (prazo, último acesso, senha, equipe, compras, e-mail
// bloqueado). Daqui sai o "Enviar e-mail" (EnviarParaGrupoDialog), que leva o
// filtro e a busca da lista: o banco refaz a conta e só estreita por ela.
//
// Uma linha por conta dona do vínculo. Membro de equipe herda o grupo do dono e
// aparece no número "equipe" da linha dele, não como linha própria.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { Ban, Copy, Loader2, Mail } from 'lucide-react';
import { toast } from 'sonner';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import { TituloComDica } from '@/components/InfoDica';
import EnviarParaGrupoDialog from '@/components/admin/EnviarParaGrupoDialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { formatarTelefone } from '@/lib/telefone';
import {
  diaDoVencimento, listarUsuariosDoGrupo, type GrupoAcesso, type UsuarioDoGrupo,
} from '@/lib/permissoes';
import { diaNaTela } from '@/lib/ofertas';

type Mostrar = '' | 'vigentes' | 'vencidos';

const dia = (iso: string | null) => {
  if (!iso) return '';
  try { return format(parseISO(iso), 'dd/MM/yy'); } catch { return ''; }
};

/** Selo pequeno da linha. */
function Selo({ children, tom = 'neutro' }: { children: React.ReactNode; tom?: 'neutro' | 'bom' | 'alerta' | 'ruim' }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
      tom === 'neutro' && 'bg-muted text-muted-foreground',
      tom === 'bom' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
      tom === 'alerta' && 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
      tom === 'ruim' && 'bg-destructive/10 text-destructive',
    )}>
      {children}
    </span>
  );
}

function LinhaDoUsuario({ u }: { u: UsuarioDoGrupo }) {
  const prazo = u.data_fim
    ? `${u.vigente ? 'Vale até' : 'Venceu em'} ${diaNaTela(diaDoVencimento(u.data_fim))}`
    : 'Sem prazo';
  return (
    <li className="space-y-1 border-b border-border/60 px-3 py-2.5 last:border-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 text-[13.5px] font-medium text-foreground [overflow-wrap:anywhere]">{u.nome}</span>
        <Selo>{u.origem === 'guru' ? 'Compra' : 'Manual'}</Selo>
        <Selo tom={u.vigente ? (u.data_fim ? 'alerta' : 'bom') : 'ruim'}>{prazo}</Selo>
        {u.endereco_bloqueado && (
          <Selo tom="ruim"><Ban className="h-3 w-3" /> E-mail bloqueado</Selo>
        )}
      </div>
      <p className="text-[12px] tabular-nums text-muted-foreground [overflow-wrap:anywhere]">
        {[u.email, formatarTelefone(u.telefone) || null].filter(Boolean).join(' · ')}
      </p>
      <p className="text-[11.5px] text-muted-foreground">
        {[
          u.ultimo_acesso ? `Último acesso ${dia(u.ultimo_acesso)}` : 'Nunca entrou',
          u.tem_senha ? 'Senha criada' : 'Sem senha',
          u.equipe ? `Equipe de ${u.equipe}` : null,
          u.compras_pagas ? `${u.compras_pagas} ${u.compras_pagas === 1 ? 'compra paga' : 'compras pagas'}` : null,
          u.conta_criada_em ? `Conta desde ${dia(u.conta_criada_em)}` : null,
        ].filter(Boolean).join(' · ')}
      </p>
    </li>
  );
}

export default function UsuariosDoGrupoDialog({
  grupo, onOpenChange,
}: {
  grupo: GrupoAcesso | null;
  onOpenChange: (aberto: boolean) => void;
}) {
  // Abre nas contas que têm o acesso agora, que é o número que a tabela mostra.
  const [mostrar, setMostrar] = useState<Mostrar>('vigentes');
  const [busca, setBusca] = useState('');
  const [enviando, setEnviando] = useState(false);

  const { data: usuarios = [], isLoading, isError, error } = useQuery({
    queryKey: ['grupo-usuarios', grupo?.id],
    queryFn: () => listarUsuariosDoGrupo(grupo!.id),
    enabled: !!grupo,
    staleTime: 0,
  });

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return usuarios.filter((u) => {
      if (mostrar === 'vigentes' && !u.vigente) return false;
      if (mostrar === 'vencidos' && u.vigente) return false;
      if (termo && !`${u.nome} ${u.email} ${u.telefone ?? ''}`.toLowerCase().includes(termo)) return false;
      return true;
    });
  }, [usuarios, mostrar, busca]);
  // Memorizado junto da lista: a chave da prévia do envio leva estes ids.
  const idsVisiveis = useMemo(() => visiveis.map((u) => u.user_id), [visiveis]);

  const copiar = async () => {
    // Sem os bloqueados: é para colar num envio, e esses endereços não recebem.
    const enderecos = [...new Set(visiveis.filter((u) => !u.endereco_bloqueado).map((u) => u.email))];
    try {
      await navigator.clipboard.writeText(enderecos.join(', '));
      toast.success(enderecos.length === 1 ? '1 e-mail copiado' : `${enderecos.length} e-mails copiados`, {
        description: visiveis.some((u) => u.endereco_bloqueado) ? 'Os bloqueados ficaram de fora.' : undefined,
      });
    } catch {
      toast.error('Não foi possível copiar. Tente de novo.');
    }
  };

  return (
    <Dialog open={!!grupo} onOpenChange={(o) => { if (!o) { setBusca(''); setMostrar('vigentes'); setEnviando(false); } onOpenChange(o); }}>
      <DialogContent className="glass-strong flex max-h-[90dvh] flex-col sm:max-w-2xl" onOpenAutoFocus={(ev) => ev.preventDefault()}>
        <DialogHeader>
          <TituloComDica
            className="pr-6"
            dica={
              <>
                As contas que têm este grupo de acesso, com o prazo, o último acesso e a situação de cada uma.
                Membros de equipe herdam o grupo do dono e aparecem no número da equipe dele. Compra quer dizer que
                o acesso veio de uma venda; manual, que foi dado por um administrador.
              </>
            }
          >
            {grupo ? `Usuários de ${grupo.name}` : 'Usuários'}
          </TituloComDica>
        </DialogHeader>

        {/* Celular: a busca e o filtro na linha de cada um e os dois botões juntos
            embaixo; lado a lado do `sm` para cima. */}
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar nome, e-mail ou telefone..."
            className="col-span-2 sm:flex-1"
          />
          <FiltroDropdown
            opcoes={[
              { value: 'vigentes', label: 'Com acesso agora' },
              { value: 'vencidos', label: 'Acesso vencido' },
            ]}
            valores={mostrar ? [mostrar] : []}
            onChange={(v) => setMostrar((v.slice(-1)[0] ?? '') as Mostrar)}
            rotuloTodos="Todas as contas"
            rotuloTodosCurto="Todas"
            title="Mostrar quem tem o acesso agora, quem venceu ou todas"
            className="col-span-2 sm:w-48"
          />
          <Button variant="outline" size="sm" className="h-10 gap-1.5" onClick={copiar} disabled={!visiveis.length}
            title="Copiar os e-mails da lista, sem os bloqueados">
            <Copy className="h-4 w-4 shrink-0" />
            Copiar e-mails
          </Button>
          <Button variant="outline" size="sm" className="h-10 gap-1.5" onClick={() => setEnviando(true)} disabled={!visiveis.length}
            title="Enviar uma mensagem pronta para os donos das contas da lista">
            <Mail className="h-4 w-4 shrink-0" />
            Enviar e-mail
          </Button>
        </div>

        <p className="shrink-0 text-[12.5px] tabular-nums text-muted-foreground">
          {visiveis.length === 1 ? '1 conta' : `${visiveis.length} contas`}
          {visiveis.length !== usuarios.length && ` de ${usuarios.length}`}
        </p>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {isLoading && (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
            </p>
          )}
          {isError && (
            <p className="rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[13px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
              {(error as { code?: string })?.code === 'PGRST202'
                ? 'A lista ainda não está disponível: falta aplicar no banco a atualização dos grupos.'
                : (error as Error)?.message || 'Não foi possível carregar os usuários.'}
            </p>
          )}
          {!isLoading && !isError && !visiveis.length && (
            <p className="py-6 text-sm text-muted-foreground">
              {busca.trim()
                ? 'Ninguém com essa busca.'
                : mostrar === 'vencidos'
                  ? 'Ninguém com o acesso vencido neste grupo.'
                  : mostrar === 'vigentes'
                    ? 'Ninguém tem este acesso agora.'
                    : 'Ninguém neste grupo.'}
            </p>
          )}
          {!!visiveis.length && (
            <ul className="rounded-xl border border-border">
              {visiveis.map((u) => <LinhaDoUsuario key={u.user_id} u={u} />)}
            </ul>
          )}
        </div>

        {/* Dentro do conteúdo, e não ao lado do Dialog: assim o Radix empilha
            as duas caixas e o Esc fecha só a de cima. */}
        <EnviarParaGrupoDialog
          grupo={grupo}
          filtro={mostrar || 'todos'}
          userIds={idsVisiveis}
          open={enviando && !!grupo}
          onOpenChange={setEnviando}
        />
      </DialogContent>
    </Dialog>
  );
}
