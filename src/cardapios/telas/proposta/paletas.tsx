import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Alerta } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { adicionarPaleta, excluirPaleta, type PaletaSalva } from '@/cardapios/nucleo/paletas-salvas';
import { usePaletasSalvas, useSalvarPaletas } from '@/cardapios/lib/consultas';
import { cn } from '@/lib/utils';
import { PALETAS, type Paleta } from '@/cardapios/modelos/comum/paletas';
import { useEditor } from '../cardapio/editor';
import type { SecaoProps } from './secoes';

/** As três cores de um conjunto, na ordem da tela. */
const CORES_DO_CONJUNTO = [
  ['fundo', 'Fundo'],
  ['texto', 'Texto'],
  ['destaque', 'Destaque'],
] as const;

type TresCores = Pick<Paleta, 'fundo' | 'texto' | 'destaque'>;

/** A amostra de um conjunto: as cores lado a lado. */
function Amostra({ cores }: { cores: readonly string[] }) {
  return (
    <span aria-hidden className="flex overflow-hidden rounded-sm border">
      {cores.map((cor, indice) => (
        <span key={indice} className="h-4 w-3" style={{ backgroundColor: cor }} />
      ))}
    </span>
  );
}

/**
 * Formulário "Novo conjunto de cores" (pedido de 28/09/2026): fundo, texto e destaque, como as paletas do app, e um
 * nome. Salvo, o conjunto vale para todos os cardápios, propostas e modelos.
 */
function NovoConjunto({ inicio, aoSalvar, aoCancelar }: { inicio: TresCores; aoSalvar: (paleta: PaletaSalva) => Promise<void>; aoCancelar: () => void }) {
  const [cores, setCores] = useState<TresCores>(inicio);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  /** Um salvamento por vez, também com dois Enter seguidos (o estado só muda na próxima pintura). */
  const ocupado = useRef(false);

  const salvar = async () => {
    if (ocupado.current) return;
    if (nome.trim() === '') return setErro('Dê um nome ao conjunto de cores.');
    ocupado.current = true;
    setErro(null);
    setSalvando(true);
    try {
      await aoSalvar({ id: crypto.randomUUID(), nome: nome.trim(), ...cores });
    } catch (falha) {
      const mensagem = falha instanceof Error ? falha.message : String(falha);
      setErro(`Não deu para salvar: ${mensagem}${/[.?!]$/.test(mensagem) ? '' : '.'}`);
      ocupado.current = false;
      setSalvando(false);
    }
  };

  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-lg border border-dashed border-primary px-4 py-3">
      <legend className="px-1 text-sm font-semibold">Novo conjunto de cores</legend>
      <div className="flex flex-wrap gap-4">
        {CORES_DO_CONJUNTO.map(([chave, rotulo]) => (
          <label key={chave} className="flex flex-col gap-1 text-sm">
            {rotulo}
            <input
              type="color"
              value={cores[chave]}
              onChange={(evento) => setCores({ ...cores, [chave]: evento.target.value.toLowerCase() })}
              className="h-9 w-16 cursor-pointer rounded-md border bg-card p-0.5"
            />
          </label>
        ))}
        <div className="flex flex-col gap-1 text-sm">
          <span>Como fica</span>
          <span aria-hidden className="flex h-9 items-center gap-2 rounded-md border px-3 font-titulo" style={{ backgroundColor: cores.fundo, color: cores.texto }}>
            Texto <span style={{ color: cores.destaque }}>Destaque</span>
          </span>
        </div>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Nome do conjunto
        <Input
          value={nome}
          onChange={(evento) => setNome(evento.target.value)}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter') void salvar();
          }}
        />
      </label>
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void salvar()} disabled={salvando}>
          Salvar conjunto
        </Button>
        <Button variant="outline" onClick={aoCancelar} disabled={salvando}>
          Cancelar
        </Button>
      </div>
      <p className="text-xs text-fraca">O conjunto fica salvo para todos os cardápios e modelos.</p>
    </fieldset>
  );
}

/**
 * Paletas da aba Cores: "Cores originais" do modelo, as 4 do protótipo aprovado e os conjuntos salvos pela equipe. Um
 * clique troca todas as cores do modelo (num passo só do desfazer); os campos de cada cor continuam para o ajuste
 * fino. A paleta marcada é a que está igual às cores de agora; mexendo numa cor, nenhuma fica marcada.
 */
export function Paletas({ modelo, dados }: Pick<SecaoProps, 'modelo' | 'dados'>) {
  const { executar } = useEditor();
  const salvas = usePaletasSalvas();
  const salvar = useSalvarPaletas();
  const [criando, setCriando] = useState(false);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const papeis = modelo.manifesto.cores;
  const corDeAgora = (papel: { id: string; padrao: string }) => dados.cores[papel.id] ?? papel.padrao;
  const daPaleta = (paleta: Paleta, salva: boolean) => ({
    id: paleta.id,
    nome: paleta.nome,
    cores: modelo.coresDaPaleta(paleta),
    amostra: [paleta.fundo, paleta.texto, paleta.destaque],
    paleta,
    salva,
  });
  const opcoes = [
    { id: 'originais', nome: 'Cores originais', cores: {} as Record<string, string>, amostra: papeis.slice(0, 3).map((papel) => papel.padrao), paleta: null, salva: false },
    ...PALETAS.map((paleta) => daPaleta(paleta, false)),
    ...(salvas.data?.paletas ?? []).map((paleta) => daPaleta(paleta, true)),
  ];
  const marcada = (cores: Record<string, string>) => papeis.every((papel) => corDeAgora(papel) === (cores[papel.id] ?? papel.padrao));
  // O conjunto novo começa das cores da paleta marcada (ou da primeira do app)
  const inicio: TresCores = opcoes.find((opcao) => opcao.paleta && marcada(opcao.cores))?.paleta ?? PALETAS[0];
  const aExcluir = opcoes.find((opcao) => opcao.salva && opcao.id === excluindo);

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Paletas" className="flex flex-wrap gap-2">
        {opcoes.map((opcao) => {
          const ligada = marcada(opcao.cores);
          return (
            <span key={opcao.id} className={cn('flex items-stretch rounded-md border transition-colors', ligada ? 'border-primary bg-accent text-primary-forte' : 'hover:border-input')}>
              <button
                type="button"
                aria-pressed={ligada}
                onClick={() => executar({ tipo: 'trocarCoresProposta', cores: opcao.cores })}
                className={cn(
                  'flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  !ligada && 'hover:bg-muted',
                )}
              >
                <Amostra cores={opcao.amostra} />
                {opcao.nome}
              </button>
              {opcao.salva && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-auto w-8 shrink-0 rounded-l-none text-fraca"
                  aria-label={`Excluir o conjunto ${opcao.nome}`}
                  title="Excluir este conjunto salvo"
                  onClick={() => setExcluindo(opcao.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </Button>
              )}
            </span>
          );
        })}
      </div>
      {aExcluir && (
        <div role="group" aria-label={`Excluir o conjunto ${aExcluir.nome}?`} className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">Excluir o conjunto {aExcluir.nome}? As propostas que já usam essas cores não mudam.</span>
          <Button
            variant="outline"
            size="sm"
            autoFocus
            onClick={() => {
              salvar.mutate((atual) => excluirPaleta(atual, aExcluir.id));
              setExcluindo(null);
            }}
          >
            Excluir
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setExcluindo(null)}>
            Cancelar
          </Button>
        </div>
      )}
      {salvas.error && <Alerta className="mb-0">Não deu para ler os conjuntos de cores salvos: {salvas.error.message}</Alerta>}
      {!criando && salvar.error && <Alerta className="mb-0">Não deu para mudar os conjuntos de cores: {salvar.error.message}</Alerta>}
      {criando ? (
        <NovoConjunto
          inicio={{ fundo: inicio.fundo, texto: inicio.texto, destaque: inicio.destaque }}
          aoCancelar={() => {
            salvar.reset();
            setCriando(false);
          }}
          aoSalvar={async (paleta) => {
            await salvar.mutateAsync((atual) => adicionarPaleta(atual, paleta));
            executar({ tipo: 'trocarCoresProposta', cores: modelo.coresDaPaleta(paleta) });
            setCriando(false);
          }}
        />
      ) : (
        <div>
          <Button
            variant="outline"
            onClick={() => {
              salvar.reset();
              setCriando(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden /> Novo conjunto de cores
          </Button>
        </div>
      )}
    </div>
  );
}
