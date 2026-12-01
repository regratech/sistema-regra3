import { Camera, Pipette, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { useState, type ChangeEvent, type ReactNode } from 'react';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { CampoTextoLongo } from '@/cardapios/componentes/campo-texto-longo';
import { Button } from '@/components/ui/button';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { urlDaImagem } from '@/cardapios/dados/api';
import { useEnviarImagem } from '@/cardapios/lib/consultas';
import { cn } from '@/lib/utils';
import { useCamposDoItem } from '../cardapio/campos-do-item';
import { useEditor } from '../cardapio/editor';
import { idDoCampo } from './proposta';

const TAMANHO_MAXIMO_DA_FOTO = 5 * 1024 * 1024;

/** Rótulo em cima do campo e, se houver, uma dica embaixo. */
export function Rotulado({ rotulo, para, dica, children }: { rotulo: string; para?: string; dica?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={para} className="text-sm font-medium text-muted-foreground">
        {rotulo}
      </label>
      {children}
      {dica && <div className="text-xs text-fraca">{dica}</div>}
    </div>
  );
}

export interface CampoLigadoProps {
  /** Nome do campo nas páginas (`data-campo`): clicar na prévia traz até aqui. */
  campo: string;
  rotulo: string;
  valor: string;
  /** Comando que grava o texto digitado. */
  comando: (valor: string) => Comando;
  dica?: ReactNode;
  vazio?: string;
  /** Mais de 1: texto de várias linhas. */
  linhas?: number;
  /** Texto digitado em campo calculado (uma linha): fica destacado e ganha "voltar ao automático". */
  manual?: boolean;
  aoRestaurar?: () => void;
  /** Arruma o texto a cada tecla (o telefone). */
  mascara?: (texto: string) => string;
  entrada?: 'text' | 'tel' | 'email' | 'numeric';
  /** Confere o texto antes de gravar (o e-mail): com motivo, o texto não é gravado e o campo mostra o motivo. */
  validar?: (texto: string) => string | null;
}

/** Texto ligado a um comando: cada edição do campo é um passo do desfazer. */
export function CampoLigado({ campo, rotulo, valor, comando, dica, vazio, linhas = 1, manual, aoRestaurar, mascara, entrada, validar }: CampoLigadoProps) {
  const { ligar } = useEditor();
  const id = idDoCampo(campo);
  const ligada = ligar(campo, comando);
  const ligacao = validar ? { ...ligada, aoMudar: (texto: string) => validar(texto) ?? ligada.aoMudar(texto) } : ligada;
  return (
    <Rotulado rotulo={rotulo} para={id} dica={dica}>
      {linhas > 1 ? (
        <CampoTextoLongo id={id} rotulo={rotulo} valor={valor} vazio={vazio} linhas={linhas + 1} {...ligacao} />
      ) : (
        <CampoTexto id={id} aparencia="caixa" className="h-12" rotulo={rotulo} valor={valor} vazio={vazio} manual={manual} aoRestaurar={aoRestaurar} mascara={mascara} entrada={entrada} {...ligacao} />
      )}
    </Rotulado>
  );
}

/**
 * Texto da proposta (as chaves de `proposta.textos`). Vazio volta ao padrão. Com `calculado` (o padrão é um valor
 * calculado, ex.: o preço por pessoa), o texto digitado fica destacado e ganha "voltar ao automático".
 */
export function TextoDaProposta(props: Omit<CampoLigadoProps, 'comando' | 'campo' | 'manual' | 'aoRestaurar'> & { chave: string; calculado?: boolean }) {
  const { chave, calculado = false, ...resto } = props;
  const { cardapio, executar } = useEditor();
  const comando = (valor: string): Comando => ({ tipo: 'definirTextoProposta', chave, valor });
  const automatico = calculado ? { manual: cardapio.proposta.textos[chave] !== undefined, aoRestaurar: () => executar(comando('')) } : {};
  return <CampoLigado {...resto} {...automatico} campo={chave} comando={comando} />;
}

export interface CampoDeFotoProps {
  campo: string;
  rotulo: string;
  arquivo: string | null;
  aoMudar: (arquivo: string | null) => void;
  /** Palavra dos botões ("foto", "logo"). */
  oQue?: string;
  /** Endereço da foto do próprio modelo para este espaço: aparece enquanto não há foto enviada. */
  padrao?: string | null;
}

/**
 * Foto enviada do computador (PNG, JPG ou WEBP, até 5 MB). A foto é o principal (pedido de 29/09/2026): um quadro com
 * a miniatura (ou a câmera, sem foto), que se clica para enviar; embaixo, o nome do espaço e trocar e remover.
 */
export function CampoDeFoto({ campo, rotulo, arquivo, aoMudar, oQue = 'foto', padrao = null }: CampoDeFotoProps) {
  /** A imagem do quadro: a enviada ou, sem ela, a do modelo. */
  const imagem = arquivo ? urlDaImagem(arquivo) : padrao;
  const enviar = useEnviarImagem();
  const [erro, setErro] = useState<string | null>(null);

  const trocar = (evento: ChangeEvent<HTMLInputElement>) => {
    const escolhido = evento.target.files?.[0];
    evento.target.value = '';
    if (!escolhido) return;
    if (escolhido.size > TAMANHO_MAXIMO_DA_FOTO) {
      setErro('A imagem passa de 5 MB');
      return;
    }
    setErro(null);
    enviar.mutate(escolhido, {
      onSuccess: ({ arquivo: nome }) => aoMudar(nome),
      onError: (falha) => setErro(falha.message),
    });
  };

  return (
    <div id={idDoCampo(campo)} className="flex w-full min-w-0 max-w-[190px] flex-col gap-1.5">
      <label
        title={imagem ? `Trocar ${oQue}` : `Enviar ${oQue}`}
        className={cn(
          'group relative block aspect-[4/3] cursor-pointer overflow-hidden rounded-lg border bg-muted/50 transition-colors focus-within:ring-2 focus-within:ring-ring',
          imagem ? 'border-border/80' : 'border-dashed border-input hover:border-primary hover:bg-accent/40',
        )}
      >
        {imagem ? (
          <img src={imagem} alt={rotulo} className={cn('h-full w-full', oQue === 'logo' ? 'object-contain p-3' : 'object-cover')} />
        ) : (
          // A câmera fica sempre no centro exato do quadro, em qualquer tamanho
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-fraca group-hover:text-primary-forte">
            <Camera className="block h-6 w-6" strokeWidth={1.5} aria-hidden />
          </span>
        )}
        {imagem && (
          <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-black/55 py-1 text-xs font-medium text-white opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            {enviar.isPending ? 'Enviando…' : `Trocar ${oQue}`}
          </span>
        )}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label={`${imagem ? 'Trocar' : 'Enviar'} ${oQue}: ${rotulo}`}
          onChange={trocar}
          disabled={enviar.isPending}
        />
      </label>
      <div className="flex min-h-7 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={rotulo}>
          {enviar.isPending ? 'Enviando…' : rotulo}
        </span>
        {arquivo && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={`Remover ${oQue}`}
            title={`Remover ${oQue}`}
            onClick={() => aoMudar(null)}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </Button>
        )}
      </div>
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

/** O conta-gotas do navegador (Chrome e Edge têm; os outros, não). */
type ContaGotas = new () => { open: () => Promise<{ sRGBHex: string }> };
const contaGotasDoNavegador = (): ContaGotas | undefined => (window as unknown as { EyeDropper?: ContaGotas }).EyeDropper;

/** Código HEX digitado, com ou sem "#", de 6 ou de 3 dígitos ("#FFF" vale "#ffffff"); null quando não é um código. */
function lerHex(texto: string): string | null {
  const digitos = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(texto.trim())?.[1].toLowerCase();
  if (digitos === undefined) return null;
  return `#${digitos.length === 3 ? [...digitos].map((digito) => digito + digito).join('') : digitos}`;
}

/**
 * Cor de um papel do modelo (verde, texto…), numa linha só (pedido de 29/09/2026): a amostra da cor (clicar abre o
 * quadro de cores), o nome e onde ela aparece, o código HEX, o conta-gotas (pega uma cor de qualquer lugar da tela) e a
 * volta à cor do modelo. As cores valem para a proposta inteira.
 */
export function CampoDeCor({ papel, rotulo, onde, cor, padrao }: { papel: string; rotulo: string; onde?: string; cor: string; padrao: string }) {
  const { ligar, executar } = useEditor();
  const id = idDoCampo(`cor.${papel}`);
  const ligacao = ligar(`cor.${papel}`, (valor: string) => ({ tipo: 'definirCorProposta', papel, cor: valor }));
  const [hex, setHex] = useState<string | null>(null);
  const hexErrado = hex !== null && lerHex(hex) === null;
  const ContaGotasDoNavegador = contaGotasDoNavegador();

  const digitar = (texto: string) => {
    setHex(texto);
    const lido = lerHex(texto);
    if (lido !== null) ligacao.aoMudar(lido);
  };
  const pegarDaTela = async () => {
    if (!ContaGotasDoNavegador) return;
    try {
      const { sRGBHex } = await new ContaGotasDoNavegador().open();
      executar({ tipo: 'definirCorProposta', papel, cor: sRGBHex.toLowerCase() });
    } catch {
      // A pessoa fechou o conta-gotas sem escolher: fica a cor de antes
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <input
        id={id}
        type="color"
        value={cor}
        title="Abrir o quadro de cores"
        onChange={(evento) => ligacao.aoMudar(evento.target.value)}
        onBlur={ligacao.aoTerminar}
        className="amostra-de-cor h-10 w-10 shrink-0 cursor-pointer rounded-full border border-border bg-card p-0.5"
      />
      <div className="min-w-[8rem] flex-1 leading-tight">
        <label htmlFor={id} className="text-sm font-semibold">
          {rotulo}
        </label>
        {onde && <p className="text-xs text-fraca">{onde}</p>}
        {hexErrado && <p className="text-xs text-destructive">Use um código como #A87A2A</p>}
      </div>
      <div className="flex items-center gap-1">
        <input
          aria-label={`Código HEX: ${rotulo}`}
          aria-invalid={hexErrado}
          className="campo-caixa numeros h-9 w-[6.5rem] px-2.5 text-sm uppercase"
          spellCheck={false}
          maxLength={7}
          value={hex ?? cor}
          onChange={(evento) => digitar(evento.target.value)}
          onBlur={() => {
            setHex(null);
            ligacao.aoTerminar();
          }}
        />
        {ContaGotasDoNavegador && (
          <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Conta-gotas: ${rotulo}`} title="Conta-gotas: pegar uma cor da tela" onClick={() => void pegarDaTela()}>
            <Pipette aria-hidden />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className={cn('h-9 w-9', cor === padrao && 'invisible')}
          aria-label="Voltar à cor do modelo"
          aria-hidden={cor === padrao || undefined}
          tabIndex={cor === padrao ? -1 : undefined}
          title="Voltar à cor do modelo"
          onClick={() => executar({ tipo: 'definirCorProposta', papel, cor: null })}
        >
          <Undo2 aria-hidden />
        </Button>
      </div>
    </li>
  );
}

/**
 * Item do cardápio na proposta: nome e descrição (os mesmos da Estrutura). Os selos (veggie, sem glúten, zero lactose,
 * favorito) não se marcam mais aqui (pedido de 29/09/2026); os que já estão marcados continuam na proposta.
 */
export function ItemNoEditor(props: { itemId: string; nome: string; descricao: string }) {
  const { itemId, nome } = props;
  const campos = useCamposDoItem(itemId);
  return (
    <li id={idDoCampo(`item.${itemId}`)} className="flex flex-col py-0.5">
      <CampoTexto className="text-sm" rotulo={`Nome do item: ${nome}`} valor={nome} {...campos.texto('nome')} />
      <CampoTexto
        className="text-xs text-muted-foreground"
        rotulo={`Descrição de ${nome}`}
        valor={props.descricao}
        vazio="Descrição (opcional)"
        {...campos.texto('descricao')}
      />
    </li>
  );
}
