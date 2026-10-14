// O cartão do contato, aberto ao clicar na foto dele no painel do contato: o
// mais importante de uma vez (quem é, o telefone para copiar, o que o CRM sabe
// dele) e o atalho para o cadastro. Só lê: nada aqui escreve no banco.
//
// Computador: flutua à esquerda do painel, na altura da foto, sem cobrir o
// painel nem sair da tela. Celular: sobe por baixo, na largura da tela, com um
// fundo escuro que fecha no toque. Vai para o <body> (portal): a coluna do
// painel corta o que passa da borda.
//
// Esc e clique fora fecham; o foco vai para o cartão e volta para a foto. Para
// o teclado, o cartão "mora" logo depois da foto: Tab depois do último botão
// segue para o que vem depois dela, e Shift+Tab antes do primeiro volta para
// ela (fechando o cartão).
import {
  useEffect, useLayoutEffect, useRef, type FocusEvent as FocoReact, type KeyboardEvent as TeclaReact,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ExternalLink, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AvatarDoContato from '@/components/conversas/AvatarDoContato';
import { Copiar, Dado, GRADE, SeloCliente, SeloNumeroAnterior } from '@/components/conversas/PecasDoContato';
import { useClienteDaConversa } from '@/hooks/use-cliente-da-conversa';
import { STATUS_CLIENTE, formatData, labelDe, rotuloDaEtapa } from '@/lib/crm';
import {
  diaEHora, doNumeroAnterior, nomeDaConversa, telefoneNaTela, type Conversa,
} from '@/lib/conversas';
import { cn } from '@/lib/utils';

const LARGURA = 320;
const VAO = 8;
const MARGEM = 8;
const CELULAR = 768;

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** O que o Tab alcança dentro de `raiz`, na ordem da página (o escondido fica de fora). */
const focaveis = (raiz: ParentNode) =>
  [...raiz.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);

export default function CartaoDoContato({
  conversa, empresa, ancora, podeVerCliente, telefoneAtual = null, onFechar, agora,
}: {
  conversa: Conversa;
  empresa: string;
  /** A foto que abriu o cartão (o foco volta para ela). */
  ancora: HTMLElement;
  /** Mostra o cadastro do CRM e o atalho (funcionalidade crm). */
  podeVerCliente: boolean;
  telefoneAtual?: string | null;
  onFechar: () => void;
  /** Relógio das datas (os testes fixam). */
  agora?: Date;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fundoRef = useRef<HTMLDivElement>(null);
  // A função mais nova, sem refazer os ouvintes a cada desenho.
  const fechar = useRef(onFechar);
  useEffect(() => { fechar.current = onFechar; }, [onFechar]);
  const crm = useClienteDaConversa(empresa, conversa.cliente_id, podeVerCliente);

  // Posição: medida antes de pintar, e de novo ao rolar, ao mudar o tamanho
  // da tela ou do próprio cartão (o cadastro que chega depois). Mexe direto no
  // estilo, sem redesenhar.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => {
      const larguraTela = window.innerWidth;
      if (larguraTela < CELULAR) {
        // Celular: as classes (por baixo, com 16px de margem) cuidam de tudo.
        el.style.left = '';
        el.style.top = '';
        el.style.width = '';
        return;
      }
      const alturaTela = window.visualViewport?.height ?? window.innerHeight;
      const r = ancora.getBoundingClientRect();
      // A borda esquerda do painel: o cartão encosta nela por fora, para não
      // cobrir o painel.
      const painel = ancora.closest('aside')?.getBoundingClientRect();
      const w = Math.min(LARGURA, larguraTela - 2 * MARGEM);
      el.style.width = `${w}px`;
      const h = el.offsetHeight;
      let left: number;
      let top: number;
      if (painel && painel.left - VAO - w >= MARGEM) {
        left = painel.left - VAO - w;
        top = r.top - 10;
      } else if (r.left - VAO - w >= MARGEM) {
        left = r.left - VAO - w;
        top = r.top - 10;
      } else {
        left = Math.min(Math.max(r.left, MARGEM), larguraTela - w - MARGEM);
        top = r.bottom + VAO;
      }
      top = Math.max(MARGEM, Math.min(top, alturaTela - h - MARGEM));
      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
    };
    medir();
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => medir());
    observador?.observe(el);
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true); // captura: acompanha a rolagem do painel
    return () => {
      observador?.disconnect();
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
    };
  }, [ancora]);

  // Ao fechar, o foco volta para a foto, menos quando a pessoa já o levou
  // para outro lugar (Tab para fora do cartão, outro campo).
  const devolverFoco = useRef(true);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    return () => {
      if (devolverFoco.current && ancora.isConnected) ancora.focus({ preventScroll: true });
    };
  }, [ancora]);

  // Clique fora e Esc fecham. O Esc para aqui (captura): o painel por cima
  // (tablet e celular) não fecha junto. A própria foto não conta como fora:
  // clicar nela de novo fecha pelo clique dela. No celular, o fundo escuro
  // fecha pelo clique (fechar já no toque deixaria o toque cair no que está
  // por baixo).
  useEffect(() => {
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (ref.current?.contains(alvo) || ancora.contains(alvo) || fundoRef.current?.contains(alvo)) return;
      fechar.current();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      fechar.current();
    };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc, true);
    };
  }, [ancora]);

  const nome = nomeDaConversa(conversa);
  const telefone = telefoneNaTela(conversa.telefone);
  const anterior = doNumeroAnterior(conversa, telefoneAtual);
  const { cliente, negocios } = crm;
  // O negócio desta conversa, quando ela está ligada a um; senão o mais recente.
  const negocio = negocios.find((n) => n.id === conversa.lead_id) ?? negocios[0] ?? null;
  const cidade = cliente ? [cliente.cidade, cliente.uf].filter(Boolean).join(' / ') : '';

  // Tab: o cartão fica "logo depois da foto".
  const aoTeclar = (e: TeclaReact<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const el = ref.current;
    if (!el) return;
    const dentro = focaveis(el);
    const ativo = document.activeElement;
    if (e.shiftKey) {
      if (ativo === el || ativo === dentro[0]) {
        e.preventDefault();
        onFechar();
      }
      return;
    }
    if (dentro.length && ativo !== dentro[dentro.length - 1]) return;
    e.preventDefault();
    const pagina = focaveis(document.body).filter((x) => !el.contains(x));
    const i = pagina.indexOf(ancora);
    const proximo = i >= 0 ? pagina[i + 1] : undefined;
    if (proximo) {
      devolverFoco.current = false;
      proximo.focus();
    }
    onFechar();
  };

  // O foco saiu do cartão para outro lugar (que não a foto): fecha sem puxar
  // o foco de volta. Sem destino (troca de janela): fica.
  const aoSairFoco = (e: FocoReact<HTMLDivElement>) => {
    const para = e.relatedTarget as Node | null;
    if (!para || ref.current?.contains(para) || ancora.contains(para)) return;
    devolverFoco.current = false;
    onFechar();
  };

  return createPortal(
    <>
      <div ref={fundoRef} aria-hidden="true" onClick={onFechar} className="fixed inset-0 z-[70] bg-foreground/25 md:hidden" />
      <div
        ref={ref}
        role="dialog"
        aria-label={`Cartão de ${nome}`}
        tabIndex={-1}
        onKeyDown={aoTeclar}
        onBlur={aoSairFoco}
        className={cn(
          'fixed z-[71] flex flex-col overflow-hidden rounded-xl border border-border bg-background text-[12.5px] shadow-2xl outline-none',
          'focus-visible:ring-2 focus-visible:ring-primary/40',
          'max-md:inset-x-4 max-md:bottom-4 max-md:max-h-[calc(100dvh-5rem)] md:max-h-[calc(100dvh-1rem)]',
        )}
      >
        <div className="flex shrink-0 items-start gap-3 p-3">
          <AvatarDoContato conversa={conversa} tamanho="cartao" />
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="truncate text-[14.5px] font-bold leading-tight text-foreground" title={nome}>{nome}</p>
            {cliente && cliente.nome.trim() && cliente.nome.trim() !== nome && (
              <p className="mt-0.5 truncate text-[12px] text-muted-foreground" title={`No CRM: ${cliente.nome}`}>
                No CRM: {cliente.nome}
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {conversa.cliente_id && <SeloCliente />}
              {anterior && <SeloNumeroAnterior />}
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar cartão"
            className="-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto overscroll-contain border-t border-border px-3 py-2">
          <dl className={GRADE}>
            <Dado rotulo="Telefone">
              {telefone ? (
                <>
                  <span className="truncate tabular-nums">{telefone}</span>
                  <Copiar texto={telefone} />
                </>
              ) : (
                <span className="text-muted-foreground">
                  {conversa.lid ? 'Número oculto pelo WhatsApp' : 'Sem telefone'}
                </span>
              )}
            </Dado>
            {cliente && (
              <>
                <Dado rotulo="Situação">{labelDe(STATUS_CLIENTE, cliente.status) || '—'}</Dado>
                {cliente.email && (
                  <Dado rotulo="E-mail"><span className="truncate" title={cliente.email}>{cliente.email}</span></Dado>
                )}
                {cidade && <Dado rotulo="Cidade"><span className="truncate">{cidade}</span></Dado>}
              </>
            )}
            {negocio && (
              <Dado rotulo="Negócio">
                <span className="truncate" title={rotuloDaEtapa(negocio.etapa_funil)}>
                  {rotuloDaEtapa(negocio.etapa_funil)}
                  {negocio.data_desejada ? ` · ${formatData(negocio.data_desejada)}` : ''}
                </span>
              </Dado>
            )}
            <Dado rotulo="Escreveu">
              {conversa.ultima_do_cliente_em ? diaEHora(conversa.ultima_do_cliente_em, agora) : 'Ainda não'}
            </Dado>
          </dl>
          {crm.ligado && crm.erro && (
            <p className="mt-1.5 text-[12px] text-muted-foreground">Não foi possível carregar o cadastro agora.</p>
          )}
        </div>

        {crm.ligado && conversa.cliente_id && (
          <div className="flex shrink-0 justify-end border-t border-border px-3 py-2">
            <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-[12px]">
              <Link to={`/cadastros/clientes/${conversa.cliente_id}`} onClick={onFechar}>
                Abrir cadastro
                <ExternalLink className="h-3 w-3" />
              </Link>
            </Button>
          </div>
        )}
      </div>
    </>,
    document.body,
  );
}
