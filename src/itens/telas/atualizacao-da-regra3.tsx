// Os avisos da biblioteca da Regra 3 nas telas do buffet (30/11/2026): o bloco "A Regra 3 atualizou…" dos
// painéis, com o antes → depois e as escolhas; a etiqueta "N atualizados na Regra 3" que filtra a lista; a
// marca da linha; "Trazer todas" / "Manter todas"; e os caminhos para "Copiar da biblioteca".
//
// Só desenho: o que mudou vem pronto do domínio (`diferencas*`, `mudancaDosComponentes`) e as ações, de
// `useAvisosDaRegra3`. Regra do custo: o custo que o buffet digitou vale sempre. Com custo próprio, a mudança de
// custo da Regra 3 aparece à parte e só chega por "Usar o da Regra 3"; sem custo próprio, vem junto com o resto.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Library, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import { cn } from '@/lib/utils';
import { rotuloDosAtualizados, type Diferenca, type MudancaDosComponentes, type TipoDaBiblioteca } from '@/itens/dominio/biblioteca';

const TITULO: Record<TipoDaBiblioteca, string> = {
  item: 'A Regra 3 atualizou este item', // TEXTO NOVO
  ficha: 'A Regra 3 atualizou esta ficha', // TEXTO NOVO
  acervo: 'A Regra 3 atualizou este material', // TEXTO NOVO
};

const SEM_PRECO_NA_REGRA3: Record<TipoDaBiblioteca, string> = {
  item: 'A Regra 3 está sem preço para este item.', // TEXTO NOVO
  ficha: 'A Regra 3 está sem preço para esta ficha.', // TEXTO NOVO
  acervo: 'A Regra 3 está sem preço para este material.', // TEXTO NOVO
};

const temMudanca = (c: MudancaDosComponentes | undefined): c is MudancaDosComponentes =>
  !!c && c.entram.length + c.saem.length + c.mudam.length > 0;

export function AtualizacaoDaRegra3({
  tipo, diferencas, componentes, custoEhDoBuffet, custoDaRegra3, regra3SemPreco = false, somenteLeitura = false,
  ocupado, onTrazer, onUsarCusto, onManter,
}: {
  tipo: TipoDaBiblioteca;
  diferencas: Diferenca[];
  /** Só a ficha: o que entra, sai e muda nas linhas. */
  componentes?: MudancaDosComponentes;
  /** O custo da cópia é o que o buffet digitou. */
  custoEhDoBuffet: boolean;
  /** O custo da Regra 3, por extenso ("R$ 12,90 a caixa de 1 kg"); sem ele, os valores novos do custo. */
  custoDaRegra3?: string;
  /** A Regra 3 está sem preço: o buffet fica com o dele (nada de "Usar o da Regra 3" para apagar o preço). */
  regra3SemPreco?: boolean;
  /** Quem olha só lê (membro sem edição): vê o aviso, sem os botões. */
  somenteLeitura?: boolean;
  ocupado: boolean;
  /** "Trazer a mudança": tudo, menos o custo próprio do buffet. */
  onTrazer: () => void;
  /** "Usar o da Regra 3": tudo, com o custo da Regra 3. */
  onUsarCusto: () => void;
  /** "Manter o meu" / "Dispensar": para de avisar desta versão. */
  onManter: () => void;
}) {
  const doCusto = diferencas.filter((d) => d.grupo === 'custo');
  const custoAParte = custoEhDoBuffet && doCusto.length > 0;
  const listadas = custoAParte ? diferencas.filter((d) => d.grupo !== 'custo') : diferencas;
  const comLinhas = temMudanca(componentes);
  const soCusto = custoAParte && listadas.length === 0 && !comLinhas;
  // Sem preço na Regra 3, o custo do buffet não tem o que trocar: só se dispensa o aviso.
  const podeUsarCusto = custoAParte && !regra3SemPreco;
  const titulo = TITULO[tipo];
  const custo = custoDaRegra3 ?? doCusto.map((d) => d.depois).join(' · ');
  const linhaDoCusto = regra3SemPreco
    ? SEM_PRECO_NA_REGRA3[tipo]
    : `A Regra 3 tem outro custo: ${custo}`; // TEXTO NOVO

  return (
    <section aria-label={titulo} className="rounded-md border border-primary/25 bg-primary/5 p-3 text-[12.5px]">
      <h3 className="flex items-center gap-1.5 font-semibold text-foreground">
        <RefreshCw className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
        {titulo}
      </h3>

      {listadas.length > 0 && (
        <ul className="mt-2 space-y-1 text-foreground">
          {listadas.map((d) => (
            <li key={d.campo} className="whitespace-pre-line break-words">{`${d.rotulo}: ${d.antes} → ${d.depois}`}</li>
          ))}
        </ul>
      )}

      {comLinhas && (
        <div className="mt-2">
          <p className="font-medium text-foreground">Os ingredientes mudaram{/* TEXTO NOVO */}</p>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {componentes.entram.length > 0 && <li>{`Entram: ${componentes.entram.join(', ')}` /* TEXTO NOVO */}</li>}
            {componentes.saem.length > 0 && <li>{`Saem: ${componentes.saem.join(', ')}` /* TEXTO NOVO */}</li>}
            {componentes.mudam.length > 0 && (
              <li>{`Muda a quantidade: ${componentes.mudam.join(', ')}` /* TEXTO NOVO */}</li>
            )}
          </ul>
        </div>
      )}

      {listadas.length === 0 && !comLinhas && !custoAParte && (
        <p className="mt-2 text-muted-foreground">Nada muda nos dados que vêm da Regra 3.{/* TEXTO NOVO */}</p>
      )}

      {custoAParte && (
        <div className={cn('mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5', !soCusto && 'border-t border-primary/15 pt-2')}>
          <p className="min-w-0 flex-1 text-foreground">{linhaDoCusto}</p>
          {!soCusto && podeUsarCusto && !somenteLeitura && (
            <Button size="sm" variant="outline" className="h-7 px-2.5 text-[12px]" disabled={ocupado} onClick={onUsarCusto}>
              Usar o da Regra 3{/* TEXTO NOVO */}
            </Button>
          )}
        </div>
      )}

      {!somenteLeitura && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {soCusto ? (
            <>
              {podeUsarCusto && (
                <Button size="sm" disabled={ocupado} onClick={onUsarCusto}>Usar o da Regra 3{/* TEXTO NOVO */}</Button>
              )}
              <Button size="sm" variant="outline" disabled={ocupado} onClick={onManter}>Dispensar{/* TEXTO NOVO */}</Button>
            </>
          ) : (
            <>
              <Button size="sm" disabled={ocupado} onClick={onTrazer}>Trazer a mudança{/* TEXTO NOVO */}</Button>
              <Button size="sm" variant="outline" disabled={ocupado} onClick={onManter}>Manter o meu{/* TEXTO NOVO */}</Button>
            </>
          )}
        </div>
      )}
      {!somenteLeitura && custoAParte && !soCusto && (
        <p className="mt-1.5 text-[11.5px] text-muted-foreground">Trazer a mudança mantém o seu custo.{/* TEXTO NOVO */}</p>
      )}
    </section>
  );
}

/** A etiqueta da barra que liga e desliga o filtro dos atualizados. */
export function EtiquetaDosAtualizados({ quantos, ligada, feminino, onClick }: {
  quantos: number;
  ligada: boolean;
  feminino?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={ligada}
      title={ligada ? 'Mostrar todos' : 'Mostrar só o que a Regra 3 atualizou' /* TEXTO NOVO */}
      onClick={onClick}
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition-colors',
        ligada ? 'bg-primary/15 text-primary' : 'bg-primary/10 text-primary hover:bg-primary/15',
      )}
    >
      <RefreshCw className="h-3 w-3" aria-hidden />
      {rotuloDosAtualizados(quantos, feminino)}
    </button>
  );
}

/** A marca da linha que a Regra 3 atualizou. */
export function MarcaDeAtualizado() {
  return (
    <span
      data-atualizado
      title="A Regra 3 atualizou; abra para ver" // TEXTO NOVO
      className="inline-flex h-4 shrink-0 items-center gap-1 rounded-md bg-primary/10 px-1.5 text-[10.5px] font-medium text-primary"
    >
      <RefreshCw className="h-2.5 w-2.5" aria-hidden />
      atualização{/* TEXTO NOVO */}
    </span>
  );
}

/** Os nomes para a pergunta: "3 itens", "1 ficha". */
export interface NomesDoTipo { um: string; varios: string }

const quantosDe = (n: number, nomes: NomesDoTipo) => `${n} ${n === 1 ? nomes.um : nomes.varios}`;

/** "1 fica para você decidir o custo um por um." */
const rotuloDosDeFora = (n: number) =>
  `${n} ${n === 1 ? 'fica' : 'ficam'} para você decidir o custo um por um.`; // TEXTO NOVO

/** "Os outros custos da Regra 3 em 3 itens também são dispensados." */
const rotuloDosCustosDispensados = (n: number, nomes: NomesDoTipo) => (n === 1
  ? `O outro custo da Regra 3 em ${quantosDe(n, nomes)} também é dispensado.` // TEXTO NOVO
  : `Os outros custos da Regra 3 em ${quantosDe(n, nomes)} também são dispensados.`); // TEXTO NOVO

/**
 * "Trazer todas" e "Manter todas" para os atualizados da lista, cada um com a confirmação. O custo próprio do
 * buffet que a Regra 3 mudou fica de fora do lote (`ficamDeFora`): esses o buffet decide um por um.
 */
export function AcoesDosAtualizados({ quantos, nomes, ficamDeFora, ocupado, onTrazerTodas, onManterTodas }: {
  /** Quantos atualizados há na lista. */
  quantos: number;
  nomes: NomesDoTipo;
  /** Quantos deles têm o custo do buffet e a Regra 3 mudou o custo: ficam fora do "Trazer todas". */
  ficamDeFora: number;
  ocupado: boolean;
  onTrazerTodas: () => void;
  onManterTodas: () => void;
}) {
  const [pergunta, setPergunta] = useState<'trazer' | 'manter' | null>(null);
  if (quantos === 0) return null;
  const qtd = quantosDe(quantos, nomes);
  const trazidos = quantos - ficamDeFora;

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-[12.5px]">
      <span className="min-w-0 flex-1 text-foreground">{`${qtd} com mudança da Regra 3` /* TEXTO NOVO */}</span>
      <Button size="sm" disabled={ocupado || trazidos === 0} onClick={() => setPergunta('trazer')}>
        Trazer todas{/* TEXTO NOVO */}
      </Button>
      <Button size="sm" variant="outline" disabled={ocupado} onClick={() => setPergunta('manter')}>
        Manter todas{/* TEXTO NOVO */}
      </Button>
      <ConfirmDialog
        open={pergunta === 'trazer'}
        onOpenChange={(aberto) => { if (!aberto) setPergunta(null); }}
        title={`Trazer a mudança da Regra 3 em ${quantosDe(trazidos, nomes)}?` /* TEXTO NOVO */}
        description={ficamDeFora > 0 ? rotuloDosDeFora(ficamDeFora) : undefined}
        confirmLabel="Trazer todas" // TEXTO NOVO
        onConfirm={onTrazerTodas}
      />
      <ConfirmDialog
        open={pergunta === 'manter'}
        onOpenChange={(aberto) => { if (!aberto) setPergunta(null); }}
        title={`Manter o seu em ${qtd}?` /* TEXTO NOVO */}
        description={ficamDeFora > 0
          ? `A Regra 3 para de avisar destas mudanças. ${rotuloDosCustosDispensados(ficamDeFora, nomes)}` // TEXTO NOVO
          : 'A Regra 3 para de avisar destas mudanças.' /* TEXTO NOVO */}
        confirmLabel="Manter todas" // TEXTO NOVO
        onConfirm={onManterTodas}
      />
    </div>
  );
}

/** O que abre na biblioteca (`/itens/biblioteca?tipo=…`). */
export type TipoNaBiblioteca = 'alimento' | 'bebida' | 'suprimento' | 'acervo' | 'preparo' | 'prato';

const paraBiblioteca = (tipo: TipoNaBiblioteca) => `/itens/biblioteca?tipo=${tipo}`;

/** O botão do cabeçalho, ao lado do "Novo …". */
export function BotaoCopiarDaBiblioteca({ tipo }: { tipo: TipoNaBiblioteca }) {
  return (
    <Button asChild variant="outline" className="shrink-0 px-2.5 sm:px-4">
      <Link to={paraBiblioteca(tipo)} title="Copiar da biblioteca" aria-label="Copiar da biblioteca" /* TEXTO NOVO */>
        <Library className="h-4 w-4" />
        <span className="hidden sm:inline">Copiar da biblioteca{/* TEXTO NOVO */}</span>
      </Link>
    </Button>
  );
}

/** O caminho na lista vazia. */
export function LinkCopiarDaBiblioteca({ tipo }: { tipo: TipoNaBiblioteca }) {
  return (
    <Link to={paraBiblioteca(tipo)} className="mt-2 inline-block rounded-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      Copiar da biblioteca →{/* TEXTO NOVO */}
    </Link>
  );
}
