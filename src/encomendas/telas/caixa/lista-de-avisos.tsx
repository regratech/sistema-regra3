import { Paperclip } from 'lucide-react';
import { useState } from 'react';
import { anexosDoAviso } from '@/encomendas/dominio/anexos-do-aviso';
import { ehAcaoDeAtualizarModelo, type CaixaDeEntrada } from '@/encomendas/dominio/caixa-de-entrada';
import { cn } from '@/lib/utils';
import { AcaoDoModelo } from './acao-do-modelo';
import { AnexosDoAviso } from './anexos-do-aviso';
import { comAnexos, ESTILO_DA_LINHA, quando } from './caixa-regras';

type Aviso = CaixaDeEntrada['festaSalva'][number];

/** Os avisos do Festa salva: o título; abrir mostra o texto, os anexos e, no que traz um produto ou uma receita, o que fazer com ele. */
export function ListaDeAvisos({ avisos, aoAbrir }: { avisos: Aviso[]; aoAbrir(a: Aviso): void }) {
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  function abrirOuFechar(a: Aviso) {
    const novo = new Set(abertos);
    if (!novo.delete(a.id)) {
      novo.add(a.id);
      aoAbrir(a);
    }
    setAbertos(novo);
  }
  return (
    <ul aria-label="Festa salva" className="grid grid-cols-1 gap-2">
      {avisos.map((a) => {
        const aberto = abertos.has(a.id);
        const anexos = anexosDoAviso(a);
        const acao = ehAcaoDeAtualizarModelo(a.acao) ? a.acao : undefined;
        return (
          <li key={a.id} className={ESTILO_DA_LINHA.cartao}>
            <button type="button" aria-expanded={aberto} onClick={() => abrirOuFechar(a)} className={ESTILO_DA_LINHA.linha}>
              <span aria-hidden className={cn(ESTILO_DA_LINHA.ponto, a.lida ? 'bg-transparent' : 'bg-primary')} />
              <span className="min-w-0 flex-1">
                <MarcaDoAviso conteudo={!!acao} />
                <span className={cn('block break-words', a.lida ? 'font-medium' : 'font-semibold')}>{a.titulo}</span>
                <span className="block text-[13px] tabular-nums text-muted-foreground">{quando(a.em)}</span>
                {anexos.length > 0 && (
                  <span className="flex items-center gap-1 text-[13px] text-muted-foreground">
                    <Paperclip className="h-3.5 w-3.5" aria-hidden />
                    {comAnexos(anexos.length)}
                  </span>
                )}
              </span>
            </button>
            {aberto && (
              <>
                <p className={cn(ESTILO_DA_LINHA.aberto, 'whitespace-pre-line break-words text-[15px] leading-snug')}>{a.texto}</p>
                <AnexosDoAviso avisoId={a.id} anexos={anexos} className={ESTILO_DA_LINHA.aberto} />
                {acao && <AcaoDoModelo aviso={a} acao={acao} />}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A marca do aviso (proposta 10c, 10/11/2026): "Conteúdo" (traz um produto ou uma receita, para copiar ou atualizar) ou
 * "Aviso" (só a mensagem).
 */
function MarcaDoAviso({ conteudo }: { conteudo: boolean }) {
  return (
    <span className={cn('mb-1 inline-block rounded-full px-2 py-px text-[11px] font-semibold leading-4', conteudo ? 'bg-accent/15 text-foreground' : 'bg-muted text-muted-foreground')}>
      {conteudo ? 'Conteúdo' : 'Aviso'}
    </span>
  );
}
