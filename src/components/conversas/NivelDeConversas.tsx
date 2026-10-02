// O nível de cada pessoa nas Conversas, dentro da ficha de Minha equipe.
//
// Decisão do dono (30/09/2026): o buffet define quem vê as conversas do
// WhatsApp. Não vê, Vê, Vê e responde, Administra. O dono é sempre
// "Administra" e não aparece na equipe; o admin da equipe que o dono nomeia
// começa em "Administra" e o resto em "Não vê", até alguém mudar. Quem troca o
// papel sem ser o dono não sobe o nível de ninguém (a trava da migração
// 20260930200000 guarda o nível de antes).
//
// A linha só aparece para quem administra as conversas E quando a pessoa da
// ficha é da equipe de quem abriu (a lista vem da RPC, que já confere as duas
// coisas). No painel do admin, que abre a equipe de outro buffet, ela some.
// Grava na hora, como o interruptor de acesso da mesma ficha: o nível mora em
// calendario.members.permissions e só a RPC mexe nele.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import InfoDica from '@/components/InfoDica';
import Selecao from '@/components/Selecao';
import {
  NIVEIS, ROTULO_NIVEL, chavesConversas, definirNivel, mensagemDoErro, meuAcessoConversas, niveisDaEquipe,
  type NivelConversas, type NivelDaPessoa,
} from '@/lib/conversas';

const OPCOES = NIVEIS.map((n) => ({ value: n, label: ROTULO_NIVEL[n] }));

export default function NivelDeConversas({ memberId, temLogin }: { memberId: string; temLogin: boolean }) {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: acesso } = useQuery({
    queryKey: chavesConversas.acesso(user?.id),
    enabled: !!user,
    queryFn: meuAcessoConversas,
    // Sem a central no banco (ou sem a funcionalidade) a linha só não aparece.
    retry: false,
  });
  const administra = acesso?.nivel === 'administra';

  const { data: niveis } = useQuery({
    queryKey: chavesConversas.niveis(user?.id),
    enabled: administra,
    queryFn: niveisDaEquipe,
    // O papel mudou na mesma ficha (admin da equipe começa administrando):
    // cada abertura busca de novo.
    staleTime: 0,
    retry: false,
  });
  const daPessoa = niveis?.find((n) => n.member_id === memberId);

  // O valor escolhido aparece na hora; se o banco recusar, volta ao gravado.
  // Gravado, o nível novo entra direto no cache (a releitura pode demorar ou
  // falhar) e o escolhido só sai depois da releitura: o seletor nunca pisca de
  // volta para o nível velho.
  const [escolhido, setEscolhido] = useState<NivelConversas | null>(null);
  const mSalvar = useMutation({
    mutationFn: (nivel: NivelConversas) => definirNivel(memberId, nivel),
    onSuccess: (_r, nivel) => {
      qc.setQueryData<NivelDaPessoa[]>(chavesConversas.niveis(user?.id), (lista) =>
        lista?.map((p) => (p.member_id === memberId ? { ...p, nivel } : p)));
      toast.success('Nível nas conversas atualizado');
    },
    onError: (e) => toast.error(mensagemDoErro(e, 'Não foi possível mudar o nível nas conversas.')),
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: chavesConversas.niveis(user?.id) });
      setEscolhido(null);
    },
  });

  if (!administra || !daPessoa) return null;

  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
      <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
        Conversas
        <InfoDica compacto rotulo="Sobre o nível nas conversas">
          <span className="block"><strong>Não vê</strong>: a tela de Conversas não abre para esta pessoa.</span>
          <span className="mt-1.5 block"><strong>Vê</strong>: acompanha as conversas do WhatsApp do buffet, sem responder.</span>
          <span className="mt-1.5 block"><strong>Vê e responde</strong>: acompanha e, quando a resposta pelo Regra+ chegar, responde.</span>
          <span className="mt-1.5 block"><strong>Administra</strong>: também conecta o número e define o nível de cada pessoa.</span>
          <span className="mt-1.5 block">Muda na hora, sem precisar salvar. Só vale para quem tem acesso ao sistema.</span>
        </InfoDica>
      </span>
      {temLogin ? (
        <Selecao
          value={escolhido ?? daPessoa.nivel}
          onChange={(v) => {
            const nivel = v as NivelConversas;
            if (nivel === daPessoa.nivel) return;
            setEscolhido(nivel);
            mSalvar.mutate(nivel);
          }}
          disabled={mSalvar.isPending}
          busca={false}
          className="w-auto min-w-[150px] px-2 py-1.5 text-xs font-medium"
          options={OPCOES}
        />
      ) : (
        <span className="text-xs text-muted-foreground">Sem acesso</span>
      )}
    </div>
  );
}
