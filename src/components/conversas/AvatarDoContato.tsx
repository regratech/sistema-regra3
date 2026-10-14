// A foto do contato: na lista, no topo da conversa aberta, no painel do
// contato e no cartão dele.
//
// A foto é o endereço do próprio WhatsApp (o servidor procura e guarda; o
// arquivo não passa pelo Regra+). Duas coisas no <img>:
//   - referrerPolicy no-referrer: o endereço da tela (com o id da conversa)
//     não vai junto para o servidor de fotos do WhatsApp a cada foto;
//   - loading lazy: numa lista de cem conversas, só baixa a foto da linha que
//     aparece.
// Sem foto (o contato esconde, ainda não foi buscada ou o endereço venceu)
// vale o círculo com as iniciais do nome, ou os dois últimos dígitos do
// telefone. Se o endereço falhar ao carregar (venceu antes da hora), o
// círculo volta e quem chama pode pedir a foto de novo (onFotoFalhou).
import { useState } from 'react';
import { UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fotoValida, iniciaisDoContato, type Conversa } from '@/lib/conversas';

const TAMANHO = {
  lista: 'h-10 w-10 text-[14px]',
  cabecalho: 'h-9 w-9 text-[13px]',
  painel: 'h-10 w-10 text-[14px]',
  cartao: 'h-14 w-14 text-[18px]',
} as const;

export default function AvatarDoContato({
  conversa, tamanho = 'lista', onFotoFalhou, className,
}: {
  conversa: Pick<Conversa, 'nome_contato' | 'telefone' | 'foto_url' | 'foto_expira_em'>;
  tamanho?: keyof typeof TAMANHO;
  /** O endereço da foto não carregou: quem chama pede ao servidor uma nova. */
  onFotoFalhou?: () => void;
  className?: string;
}) {
  // Guarda o endereço que falhou, e não um sim ou não: a foto nova que chegar
  // depois (outro endereço) tenta de novo sozinha.
  const [falhou, setFalhou] = useState<string | null>(null);
  const url = fotoValida(conversa) ? conversa.foto_url ?? null : null;
  const comFoto = !!url && falhou !== url;
  const iniciais = iniciaisDoContato(conversa.nome_contato, conversa.telefone);

  return (
    <span
      className={cn(
        // Petróleo da paleta: neutro o bastante para não parecer selo nem aviso.
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-petrol/15 font-semibold text-petrol',
        TAMANHO[tamanho],
        className,
      )}
      data-avatar={comFoto ? 'foto' : 'iniciais'}
    >
      {comFoto ? (
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
          onError={() => {
            setFalhou(url);
            onFotoFalhou?.();
          }}
        />
      ) : iniciais ? (
        <span aria-hidden="true">{iniciais}</span>
      ) : (
        <UserRound className="h-5 w-5" aria-hidden="true" />
      )}
    </span>
  );
}
