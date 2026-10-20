// Os campos do editor da proposta (16/10/2026), trazidos do gerador de
// cardápios (src/features/proposta/campos.tsx e seletor-de-icone.tsx) no jeito
// do Regra+: texto que volta ao padrão quando fica vazio, a foto que se clica
// para enviar (a do modelo aparece até a equipe mandar a dela), a cor de cada
// papel do modelo e a biblioteca de ícones das condições.
import { useContext, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, ChevronDown, Loader2, Pipette, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AreaTexto, Campo, Texto } from '@/components/crm/Campos';
import { cn } from '@/lib/utils';
import { enviarFotoDaProposta } from '@/lib/proposta-store';
import { BIBLIOTECA_DE_ICONES, type IconeDaBiblioteca } from '@/proposta/nucleo';
import { EditorDaProposta, idDoCampo, lerHex } from './editor-da-proposta';

/**
 * Texto da proposta. Vazio volta ao padrão (o do buffet ou o do modelo) quando
 * o campo perde o foco: enquanto se digita, a prévia mostra o campo vazio.
 */
export function CampoDeTexto({
  campo, rotulo, valor, onMudar, linhas = 1, dica, placeholder, className,
}: {
  campo: string;
  rotulo: string;
  valor: string;
  /** null = voltar ao padrão. */
  onMudar: (valor: string | null) => void;
  linhas?: number;
  dica?: string;
  placeholder?: string;
  className?: string;
}) {
  const { podeEditar } = useContext(EditorDaProposta);
  const props = {
    id: idDoCampo(campo),
    value: valor,
    placeholder,
    disabled: !podeEditar,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onMudar(e.target.value),
    onBlur: (e: { target: { value: string } }) => { if (e.target.value.trim() === '') onMudar(null); },
  };
  return (
    <Campo label={rotulo} dica={dica} className={className}>
      {linhas > 1 ? <AreaTexto {...props} rows={linhas} /> : <Texto {...props} />}
    </Campo>
  );
}

/**
 * Foto enviada do computador (JPG, PNG ou WEBP, até 8 MB). O quadro com a
 * miniatura (ou a câmera, sem foto) se clica para enviar; embaixo, o nome do
 * espaço e o remover. Sem foto enviada, mostra a do modelo.
 */
export function CampoDeFoto({
  campo, rotulo, arquivo, onMudar, prefixo, oQue = 'foto', padrao = null,
}: {
  campo: string;
  rotulo: string;
  /** Caminho no bucket da foto enviada. */
  arquivo: string | null;
  onMudar: (arquivo: string | null) => void;
  /** Começo do nome do arquivo no bucket ("capa", "momento"…). */
  prefixo: string;
  oQue?: 'foto' | 'logo';
  padrao?: string | null;
}) {
  const { empresaId, urlDaFoto, podeEditar } = useContext(EditorDaProposta);
  const [enviando, setEnviando] = useState(false);
  const imagem = arquivo ? urlDaFoto(arquivo) : padrao;
  // O caminho ainda sem link assinado não é imagem: fica a câmera até o link chegar.
  const mostravel = !!imagem && /^(https?:|data:|blob:|\/)/.test(imagem);

  const trocar = async (e: ChangeEvent<HTMLInputElement>) => {
    const escolhido = e.target.files?.[0];
    e.target.value = '';
    if (!escolhido) return;
    setEnviando(true);
    try {
      onMudar(await enviarFotoDaProposta(empresaId, escolhido, prefixo));
    } catch (falha) {
      toast.error('Não foi possível enviar a foto', { description: (falha as Error).message });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div id={idDoCampo(campo)} className="flex w-full min-w-0 max-w-[170px] flex-col gap-1">
      <label
        title={!podeEditar ? rotulo : imagem ? `Trocar ${oQue}` : `Enviar ${oQue}`}
        className={cn(
          'group relative block aspect-[4/3] overflow-hidden rounded-md border bg-muted/50 transition-colors focus-within:ring-2 focus-within:ring-primary/30',
          podeEditar && 'cursor-pointer',
          mostravel ? 'border-border/80' : 'border-dashed border-input',
          podeEditar && !mostravel && 'hover:border-primary hover:bg-accent/40',
        )}
      >
        {mostravel ? (
          <img src={imagem!} alt={rotulo} className={cn('h-full w-full', oQue === 'logo' ? 'object-contain p-2' : 'object-cover')} />
        ) : (
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-muted-foreground">
            {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" strokeWidth={1.5} aria-hidden />}
          </span>
        )}
        {mostravel && podeEditar && (
          <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-foreground/60 py-0.5 text-[11px] font-medium text-background opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <RefreshCw className="h-3 w-3" aria-hidden />
            {enviando ? 'Enviando…' : `Trocar ${oQue}`}
          </span>
        )}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label={`${imagem ? 'Trocar' : 'Enviar'} ${oQue}: ${rotulo}`}
          onChange={(e) => void trocar(e)}
          disabled={enviando || !podeEditar}
        />
      </label>
      <div className="flex min-h-6 items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-[12px] font-medium" title={rotulo}>
          {enviando ? 'Enviando…' : rotulo}
        </span>
        {arquivo && podeEditar && (
          <Button
            variant="ghost" size="icon"
            className="h-6 w-6 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={`Remover ${oQue}: ${rotulo}`} title={`Remover ${oQue}`}
            onClick={() => onMudar(null)}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}

/** O conta-gotas do navegador (Chrome e Edge têm; os outros, não). */
type ContaGotas = new () => { open: () => Promise<{ sRGBHex: string }> };
const contaGotasDoNavegador = (): ContaGotas | undefined => (window as unknown as { EyeDropper?: ContaGotas }).EyeDropper;

/**
 * Cor de um papel do modelo numa linha: a amostra (abre o quadro de cores), o
 * nome e onde ela aparece, o código HEX, o conta-gotas e a volta à cor do modelo.
 */
export function CampoDeCor({
  papel, rotulo, onde, cor, padrao, onMudar,
}: {
  papel: string;
  rotulo: string;
  onde?: string;
  cor: string;
  padrao: string;
  /** null = a cor do modelo. */
  onMudar: (cor: string | null) => void;
}) {
  const { podeEditar } = useContext(EditorDaProposta);
  const id = idDoCampo(`cor.${papel}`);
  const [hex, setHex] = useState<string | null>(null);
  const hexErrado = hex !== null && lerHex(hex) === null;
  const ContaGotasDoNavegador = contaGotasDoNavegador();
  const pegarDaTela = async () => {
    if (!ContaGotasDoNavegador) return;
    try {
      const { sRGBHex } = await new ContaGotasDoNavegador().open();
      onMudar(sRGBHex.toLowerCase());
    } catch {
      // Fechou o conta-gotas sem escolher: fica a cor de antes.
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 py-2">
      <input
        id={id} type="color" value={cor} disabled={!podeEditar} title="Abrir o quadro de cores"
        onChange={(e) => onMudar(e.target.value)}
        className="h-8 w-8 shrink-0 cursor-pointer rounded-full border border-border bg-card p-0.5 disabled:cursor-default"
      />
      <div className="min-w-[8rem] flex-1 leading-tight">
        <label htmlFor={id} className="text-[13px] font-medium">{rotulo}</label>
        {onde && <p className="text-[11.5px] text-muted-foreground">{onde}</p>}
        {hexErrado && <p className="text-[11.5px] text-destructive">Use um código como #A87A2A</p>}
      </div>
      <div className="flex items-center gap-0.5">
        <Texto
          aria-label={`Código HEX: ${rotulo}`} aria-invalid={hexErrado} spellCheck={false} maxLength={7}
          disabled={!podeEditar}
          className={cn('h-8 w-[6rem] px-2 text-[12.5px] uppercase tabular-nums', hexErrado && '!border-destructive')}
          value={hex ?? cor}
          onChange={(e) => {
            setHex(e.target.value);
            const lido = lerHex(e.target.value);
            if (lido !== null) onMudar(lido);
          }}
          onBlur={() => setHex(null)}
        />
        {ContaGotasDoNavegador && podeEditar && (
          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Conta-gotas: ${rotulo}`} title="Conta-gotas: pegar uma cor da tela" onClick={() => void pegarDaTela()}>
            <Pipette className="h-4 w-4" aria-hidden />
          </Button>
        )}
        <Button
          variant="ghost" size="icon"
          className={cn('h-8 w-8', (cor === padrao || !podeEditar) && 'invisible')}
          aria-label={`Voltar à cor do modelo: ${rotulo}`} title="Voltar à cor do modelo"
          tabIndex={cor === padrao ? -1 : undefined}
          onClick={() => onMudar(null)}
        >
          <Undo2 className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </li>
  );
}

/**
 * O ícone escolhido num botão pequeno; o clique abre a biblioteca de ícones,
 * por assunto. Fecha ao escolher, com Esc ou ao clicar fora.
 */
export function SeletorDeIcone({ rotulo, escolhido, onEscolher, acima, desligado }: {
  rotulo: string;
  escolhido: IconeDaBiblioteca;
  onEscolher: (id: string) => void;
  /** A biblioteca abre para cima (no fim da lista). */
  acima?: boolean;
  desligado?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);
  return (
    <div
      ref={caixa}
      className="relative shrink-0"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !aberto) return;
        e.stopPropagation();
        setAberto(false);
        botao.current?.focus();
      }}
    >
      <button
        ref={botao} type="button" disabled={desligado}
        aria-haspopup="dialog" aria-expanded={aberto} aria-label={`${rotulo}: ${escolhido.nome}`}
        title={`Ícone: ${escolhido.nome}. Clique para trocar`}
        onClick={() => setAberto(!aberto)}
        className={cn(
          'flex h-8 items-center gap-0.5 rounded border bg-card pl-1.5 pr-1 text-primary transition-colors disabled:opacity-50',
          aberto ? 'border-primary' : 'border-input hover:border-primary/60',
        )}
      >
        <escolhido.Icone className="h-4 w-4" strokeWidth={1.5} aria-hidden />
        <ChevronDown className="h-3 w-3 text-muted-foreground" aria-hidden />
      </button>
      {aberto && (
        <div role="dialog" aria-label={rotulo}
          className={cn('absolute z-30 w-[276px] max-w-[80vw] rounded-md border bg-popover shadow-lg', acima ? 'bottom-full right-0 mb-1' : 'left-0 top-full mt-1')}>
          <p className="flex items-center gap-1.5 border-b border-border/70 px-3 py-1.5 text-[12.5px]">
            <escolhido.Icone className="h-4 w-4 text-primary" strokeWidth={1.5} aria-hidden />
            <span className="text-muted-foreground">Escolhido:</span> <b className="font-semibold">{escolhido.nome}</b>
          </p>
          <div role="radiogroup" aria-label={rotulo} className="max-h-60 overflow-y-auto px-2.5 pb-2.5 pt-1">
            {BIBLIOTECA_DE_ICONES.map(({ grupo, icones }) => (
              <div key={grupo}>
                <p className="pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{grupo}</p>
                <div className="grid grid-cols-7 gap-1">
                  {icones.map(({ id, nome, Icone }) => (
                    <button
                      key={id} type="button" role="radio" aria-checked={escolhido.id === id} aria-label={nome} title={nome}
                      onClick={() => { onEscolher(id); setAberto(false); botao.current?.focus(); }}
                      className={cn(
                        'grid h-8 w-8 place-items-center rounded border transition-colors',
                        escolhido.id === id ? 'border-primary bg-accent text-primary' : 'border-transparent text-muted-foreground hover:border-input hover:text-foreground',
                      )}
                    >
                      <Icone className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
