import { LayoutGrid, LayoutList, Monitor, Smartphone, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { useSalvarConfiguracao } from '../produtos/usar-salvar-configuracao';
import { Alerta } from '../pedidos/alerta';
import { COMO_MOSTRAR_TODAS_PADRAO, comoMostrarTodasDe, OPCOES_DE_TODAS, type ComoMostrarTodas } from '@/encomendas/dominio/todas-na-vitrine';
import { MODO_DA_VITRINE_PADRAO, MODOS_DE_EXIBICAO, modoDaVitrineDe, type ModoDaVitrine, type ModoDeExibicao } from '@/encomendas/dominio/vitrine-publica';
import { cn } from '@/lib/utils';
import { useConfiguracaoDoCartao } from './usar-configuracao-da-pagina';

const ICONES: Record<ModoDeExibicao, LucideIcon> = { lista: LayoutList, cartoes: LayoutGrid };
const TELAS: { id: keyof ModoDaVitrine; nome: string; icone: LucideIcon }[] = [
  { id: 'computador', nome: 'No computador', icone: Monitor },
  { id: 'celular', nome: 'No celular', icone: Smartphone },
];

/**
 * Parte de Identidade visual (26/10/2026): como a loja mostra os produtos, à parte no computador e no celular: "Lista"
 * (as linhas de sempre) ou "Cartões" (a grade com foto). Fica na configuração da loja e vale para a loja na hora.
 * Desde 12/11/2026, também "Como mostrar os produtos" em "Todas": com "Ver todas" (o padrão) ou o cardápio completo.
 */
export function SecaoProdutosNaLoja() {
  const atual = useConfiguracaoDoCartao();
  const id = useId();
  const [modo, setModo] = useState<ModoDaVitrine>(MODO_DA_VITRINE_PADRAO);
  const [todas, setTodas] = useState<ComoMostrarTodas>(COMO_MOSTRAR_TODAS_PADRAO);
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setModo(modoDaVitrineDe(atual.data.modoDaVitrine));
    setTodas(comoMostrarTodasDe(atual.data.comoMostrarTodas));
  }, [atual.data]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    salvar.mutate({ modoDaVitrine: modo, comoMostrarTodas: todas });
  }

  return (
    <SecaoDeConfiguracao titulo="Produtos na loja" icone={LayoutGrid}>
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao className="sm:grid-cols-2">
            {TELAS.map((tela) => (
              <fieldset key={tela.id} className="grid min-w-0 gap-2">
                <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <tela.icone className="h-4 w-4 text-fraca" aria-hidden />
                  {tela.nome}
                </legend>
                <div role="radiogroup" aria-label={tela.nome} className="grid grid-cols-2 gap-2">
                  {MODOS_DE_EXIBICAO.map((m) => {
                    const Icone = ICONES[m.id];
                    const escolhido = modo[tela.id] === m.id;
                    return (
                      <label
                        key={m.id}
                        className={cn(
                          'relative flex cursor-pointer flex-col items-center gap-1.5 rounded-md border bg-card px-3 py-3 text-center transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground',
                          escolhido ? 'border-primary ring-1 ring-primary' : 'border-input hover:border-primary/50',
                        )}
                      >
                        <input
                          type="radio"
                          name={`${id}-${tela.id}`}
                          className="sr-only"
                          checked={escolhido}
                          onChange={() => {
                            setModo((atualModo) => ({ ...atualModo, [tela.id]: m.id }));
                            setSalvo(false);
                          }}
                        />
                        <Icone className={cn('h-6 w-6', escolhido ? 'text-primary-forte' : 'text-fraca')} aria-hidden />
                        <span className="text-[14px] font-semibold">{m.nome}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            {/* "Todas" na vitrine (12/11/2026): com "Ver todas" (os 4 primeiros) ou o cardápio completo */}
            <fieldset className="grid min-w-0 gap-2 sm:col-span-2">
              <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
                <LayoutGrid className="h-4 w-4 text-fraca" aria-hidden />
                Como mostrar os produtos
              </legend>
              <div role="radiogroup" aria-label="Como mostrar os produtos" className="grid gap-2 sm:grid-cols-2">
                {OPCOES_DE_TODAS.map((o) => {
                  const escolhido = todas === o.id;
                  return (
                    <label
                      key={o.id}
                      className={cn(
                        'relative flex cursor-pointer flex-col gap-0.5 rounded-md border bg-card px-3 py-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground',
                        escolhido ? 'border-primary ring-1 ring-primary' : 'border-input hover:border-primary/50',
                      )}
                    >
                      <input
                        type="radio"
                        name={`${id}-todas`}
                        className="sr-only"
                        checked={escolhido}
                        onChange={() => {
                          setTodas(o.id);
                          setSalvo(false);
                        }}
                      />
                      <span className="text-[14px] font-semibold">{o.nome}</span>
                      <span className="text-[13px] text-muted-foreground">{o.detalhe}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar produtos na loja" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
