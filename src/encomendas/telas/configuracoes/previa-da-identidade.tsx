import type { CSSProperties, ReactNode } from 'react';
import { CORES_FIXAS, cssDoConjunto, type ConjuntoDeCores } from '@/encomendas/dominio/identidade-visual';
import { cn } from '@/lib/utils';
import { LogoNoFundo } from './campo-do-logo';
import type { FundoDoLogo } from './identidade-regras';

const SELETOR_DA_PREVIA = '[data-previa-da-identidade]';
const FOCO = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--destaque))]';
// `!`: a trava de quem só vê clareia os campos desabilitados, e aqui o apagado é só o do botão "Desativado"
const BOTAO = `inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-semibold transition-colors ${FOCO}`;
const PRINCIPAL = 'bg-[hsl(var(--destaque))] text-[hsl(var(--sobre-destaque))]';

/**
 * Um pedaço de tela da loja (topo com o logo, botões, selo, link e cartão) num dos modos. As classes são só daqui, ligadas
 * às variáveis da loja: as de destaque (`cssDoConjunto`) e os fundos e textos fixos de cada modo (`CORES_FIXAS`). O Regra+
 * não usa nenhuma delas, e nenhuma classe de cor do Regra+ entra aqui.
 */
function Caixa({ conjunto, modo, nome, logo, logoEscuro, semLogo }: { conjunto: ConjuntoDeCores; modo: FundoDoLogo; nome: string; logo?: string; logoEscuro?: string; semLogo?: ReactNode }) {
  const fixas = CORES_FIXAS[modo];
  const cores = { '--fundo': fixas.fundo, '--folha': fixas.folha, '--suave': fixas.suave, '--tinta': fixas.tinta } as CSSProperties;
  const borda = 'border-[hsl(var(--tinta)/0.16)]';
  const textoFraco = 'text-[hsl(var(--tinta)/0.75)]';
  return (
    <div
      data-previa-da-identidade={conjunto.id}
      role="group"
      aria-label={nome}
      style={cores}
      className={cn('min-w-0 overflow-hidden rounded-lg border bg-[hsl(var(--fundo))] text-[hsl(var(--tinta))]', borda)}
    >
      <div className={cn('flex h-14 items-center gap-2 border-b bg-[hsl(var(--folha))] px-4', borda)}>
        <LogoNoFundo fundo={modo} claro={logo} escuro={logoEscuro} altura={22} semLogo={semLogo} />
        <span className={cn('ml-auto shrink-0 text-[13px] font-medium', textoFraco)}>Meus pedidos</span>
      </div>
      <div className="grid grid-cols-1 gap-3 p-4">
        <div className={cn('grid grid-cols-1 gap-2 rounded-lg border bg-[hsl(var(--folha))] p-4', borda)}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Exemplo de cartão</p>
            <span className="rounded-full bg-[hsl(var(--destaque-suave))] px-2.5 py-0.5 text-[12px] font-semibold text-[hsl(var(--destaque-forte))]">Selo de exemplo</span>
          </div>
          <p className={cn('text-sm', textoFraco)}>
            Assim ficam os textos, com um{' '}
            <a href="#previa" onClick={(e) => e.preventDefault()} className={cn('rounded-sm font-semibold text-[hsl(var(--destaque-forte))] underline-offset-4 hover:underline', FOCO)}>
              Link de exemplo
            </a>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={cn(BOTAO, PRINCIPAL, '!opacity-100 hover:bg-[hsl(var(--destaque-forte))]')}>
            Botão principal
          </button>
          <button type="button" className={cn(BOTAO, 'border bg-[hsl(var(--folha))] !opacity-100 hover:border-[hsl(var(--destaque)/0.5)] hover:bg-[hsl(var(--suave))]', borda)}>
            Botão secundário
          </button>
          <button type="button" disabled className={cn(BOTAO, PRINCIPAL, '!opacity-50')}>
            Desativado
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A prévia do conjunto ESCOLHIDO nos dois modos da loja, lado a lado: na origem, o escuro aparecia trocando o tema da tela,
 * que o Regra+ não tem. As cores valem só dentro das caixas; a loja continua com o conjunto salvo até o "Salvar".
 */
export function PreviaDaIdentidade(props: { conjunto: ConjuntoDeCores; logo?: string; logoEscuro?: string; semLogo?: ReactNode }) {
  return (
    <div role="group" aria-label="Prévia" className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
      <style>{cssDoConjunto(props.conjunto, SELETOR_DA_PREVIA)}</style>
      <Caixa {...props} modo="claro" nome="Modo claro" /* TEXTO NOVO (só para o leitor de tela) */ />
      {/* a classe `dark` só em volta desta caixa: é ela que liga as cores do escuro no `cssDoConjunto` */}
      <div className="dark min-w-0">
        <Caixa {...props} modo="escuro" nome="Modo escuro" /* TEXTO NOVO (só para o leitor de tela) */ />
      </div>
    </div>
  );
}
