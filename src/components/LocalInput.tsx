// Local do evento: CEP na frente e texto livre do lado.
//
// O texto continua livre — em buffet, metade dos eventos acontece em "Casa da
// Dona Marta" ou "Chácara do tio", que não têm CEP e não podem ser bloqueados
// por um formulário de endereço.
//
// O CEP ficava escondido atrás do ícone, e quem não conhecia o ícone digitava
// o endereço inteiro à mão. Agora ele é o primeiro campo: digitou os oito
// dígitos, a rua, o bairro e a cidade entram na linha sozinhos, depois do nome
// do espaço que já estiver escrito.
//
// Ao lado do CEP vem o número (28/09/2026, pedido do dono): é a única coisa
// que o CEP não sabe. Achado o CEP, o cursor vai para ele, e o número entra no
// endereço logo depois da rua.
//
// O ícone ao lado continua abrindo o formulário completo, para quando o evento
// precisa de complemento.
import * as React from 'react';
import { MapPin, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { buscarCep } from '@/lib/cep';
import { mascaraCep, soDigitos } from '@/lib/crm';

interface Endereco {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
}

const vazio = (): Endereco => ({
  cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '',
});

/** Monta a linha única que vai para o campo. */
export function montarEndereco(e: Endereco): string {
  const rua = [e.logradouro, e.numero].filter(Boolean).join(', ');
  const comRua = [rua, e.complemento].filter(Boolean).join(', ');
  const cidade = [e.cidade, e.uf].filter(Boolean).join('/');
  return [comRua, e.bairro, cidade, e.cep].filter(Boolean).join(', ');
}

export default function LocalInput({
  value, onChange, className, placeholder, maxLength = 160, disabled, id,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  id?: string;
}) {
  const [aberto, setAberto] = React.useState(false);
  const [e, setE] = React.useState<Endereco>(vazio());
  const [buscando, setBuscando] = React.useState(false);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const refNumero = React.useRef<HTMLInputElement>(null);
  const ultimoCep = React.useRef('');
  // O CEP da linha (fora do diálogo) tem estado próprio: ele não é gravado,
  // serve para buscar o endereço e completar o texto do local.
  const [cepLinha, setCepLinha] = React.useState('');
  const [buscandoLinha, setBuscandoLinha] = React.useState(false);
  const [avisoLinha, setAvisoLinha] = React.useState<string | null>(null);
  const ultimoCepLinha = React.useRef('');
  // O número da linha e o endereço que o último CEP trouxe (sem o número):
  // digitar o número depois do CEP remonta o trecho do endereço com ele.
  const [numeroLinha, setNumeroLinha] = React.useState('');
  const numeroRef = React.useRef('');
  const enderecoDaLinha = React.useRef<Endereco | null>(null);
  const refNumeroLinha = React.useRef<HTMLInputElement>(null);
  /**
   * O valor ATUAL do campo, espelhado numa ref.
   *
   * A busca do CEP é assíncrona: lendo `value` direto, o que chegasse ao fim
   * da consulta seria o texto de quando a tecla foi digitada — e o nome do
   * espaço escrito ENQUANTO o CEP carregava seria apagado pela resposta.
   */
  const valorRef = React.useRef(value);
  valorRef.current = value;
  /** O trecho que o último CEP acrescentou: corrigir o CEP TROCA esse pedaço,
   *  em vez de empilhar dois endereços na mesma linha. */
  const trechoDoCep = React.useRef('');

  /** O texto sem o endereço que o CEP anterior colou no fim. */
  const semOCepAnterior = (texto: string) => {
    const atual = texto.trim();
    if (!trechoDoCep.current || !atual.endsWith(trechoDoCep.current)) return atual;
    return atual.slice(0, atual.length - trechoDoCep.current.length).replace(/,\s*$/, '').trim();
  };

  const set = <K extends keyof Endereco>(k: K, v: Endereco[K]) =>
    setE((atual) => ({ ...atual, [k]: v }));

  /** O endereço do CEP da linha com o número digitado (número só com rua). */
  const trechoComNumero = (end: Endereco, numero: string) =>
    montarEndereco({ ...end, numero: end.logradouro ? numero.trim() : '' });

  /** Põe o trecho do endereço no fim do texto, no lugar do anterior. */
  const aplicarTrecho = (trecho: string): boolean => {
    const base = semOCepAnterior(valorRef.current);
    if (base.includes(trecho)) return true;   // já está escrito ali
    const novo = base ? `${base}, ${trecho}` : trecho;
    if (novo.length > maxLength) {
      // Cortar no meio deixaria o CEP pela metade no fim da linha, e ninguém
      // veria: o campo é estreito e o fim do texto fica fora da vista.
      setAvisoLinha('O endereço não cabe junto do nome do espaço. Use o ícone ao lado.');
      return false;
    }
    onChange(novo);
    trechoDoCep.current = trecho;
    return true;
  };

  /**
   * O número digitado na linha. Com um endereço já trazido pelo CEP (e ainda
   * no fim do texto), o trecho é remontado com ele; sem CEP ainda, o número
   * fica guardado e entra quando o CEP chegar.
   */
  const digitarNumeroLinha = (v: string) => {
    setNumeroLinha(v);
    numeroRef.current = v;
    const end = enderecoDaLinha.current;
    if (!end || !trechoDoCep.current) return;
    // A pessoa mexeu no fim do texto depois do CEP: não dá para saber onde
    // o endereço está, e reescrever apagaria o que ela digitou.
    if (!valorRef.current.trim().endsWith(trechoDoCep.current)) return;
    aplicarTrecho(trechoComNumero(end, v));
  };

  /**
   * CEP digitado na linha: busca sozinho nos oito dígitos e ACRESCENTA o
   * endereço ao que já está escrito, em vez de apagar. O nome do espaço
   * ("Chácara do tio") é o que o buffet reconhece; o endereço vem depois dele.
   */
  const digitarCepLinha = async (bruto: string) => {
    setCepLinha(mascaraCep(bruto));
    setAvisoLinha(null);

    const d = soDigitos(bruto);
    // Apagou um dígito: solta o freio, senão redigitar o MESMO CEP não busca.
    if (d.length < 8) { ultimoCepLinha.current = ''; return; }
    if (d === ultimoCepLinha.current) return;
    ultimoCepLinha.current = d;

    setBuscandoLinha(true);
    try {
      const end = await buscarCep(d);
      if (!end) {
        setAvisoLinha('CEP não encontrado');
        ultimoCepLinha.current = '';
        return;
      }
      const achado: Endereco = {
        ...vazio(), logradouro: end.logradouro, bairro: end.bairro,
        cidade: end.cidade, uf: end.uf, cep: mascaraCep(d),
      };
      enderecoDaLinha.current = achado;
      // Tira o endereço do CEP anterior antes de pôr o novo: corrigir um CEP
      // digitado errado troca o endereço, não acrescenta o segundo.
      if (!aplicarTrecho(trechoComNumero(achado, numeroRef.current))) return;
      // O número é a única coisa que o CEP não sabe: o cursor vai para ele.
      if (achado.logradouro && !numeroRef.current.trim()) refNumeroLinha.current?.focus();
      // O mesmo CEP pode ser usado de novo (a pessoa limpou a linha, por
      // exemplo); quem evita a duplicata é a conta acima, não o freio.
      ultimoCepLinha.current = '';
    } catch {
      setAvisoLinha('Não foi possível consultar o CEP agora');
      // Solta o freio: o mesmo CEP precisa poder ser tentado de novo.
      ultimoCepLinha.current = '';
    } finally {
      setBuscandoLinha(false);
    }
  };

  // O diálogo abre já com o CEP que a pessoa digitou na linha, e busca sozinho.
  const abrir = () => {
    setE({ ...vazio(), cep: cepLinha });
    setAviso(null);
    ultimoCep.current = '';
    setAberto(true);
    if (soDigitos(cepLinha).length === 8) void digitarCep(cepLinha);
  };

  /** Busca sozinho assim que os 8 dígitos entram — ninguém quer clicar "buscar". */
  const digitarCep = async (bruto: string) => {
    set('cep', bruto);
    setAviso(null);

    const d = soDigitos(bruto);
    if (d.length !== 8 || d === ultimoCep.current) return;
    ultimoCep.current = d;

    setBuscando(true);
    try {
      const end = await buscarCep(d);
      if (end) {
        setE((atual) => ({
          ...atual,
          logradouro: end.logradouro,
          bairro: end.bairro,
          cidade: end.cidade,
          uf: end.uf,
        }));
        // O número é a única coisa que o CEP não sabe: o cursor vai direto pra lá.
        refNumero.current?.focus();
      } else {
        setAviso('CEP não encontrado. Dá para preencher à mão abaixo.');
      }
    } catch {
      setAviso('Não foi possível consultar o CEP agora. Preencha à mão.');
    } finally {
      setBuscando(false);
    }
  };

  // O nome do espaço ("Chácara do tio") sobrevive ao endereço confirmado aqui:
  // é por ele que o buffet reconhece o evento, e substituir a linha inteira o
  // apagava logo depois de o CEP da linha tê-lo preservado.
  const usar = () => {
    const texto = montarEndereco({ ...e, cep: mascaraCep(e.cep) });
    if (texto) {
      const base = semOCepAnterior(valorRef.current);
      const novo = base && !base.includes(texto) ? `${base}, ${texto}` : texto;
      onChange(novo.slice(0, maxLength));
      trechoDoCep.current = texto;
    }
    setAberto(false);
  };

  const campo =
    'glass-input w-full rounded-lg px-3 py-2 text-[13.5px] text-foreground ' +
    'placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <>
      {/* No celular o CEP fica em CIMA: lado a lado, sobravam 130px para o
          nome do espaço e o texto sumia. No computador os dois cabem na
          mesma linha. */}
      <div className={cn('flex flex-col gap-2 sm:flex-row sm:items-stretch', className)}>
        {/* O CEP vem ANTES do local: é ele que preenche o endereço. */}
        {/* CEP e número juntos, também no celular (lado a lado em cima). */}
        <div className="flex gap-2 sm:shrink-0">
          {/* Largura para "00000-000" inteiro. O espaço do ícone à direita só
              existe enquanto busca: reservado o tempo todo, ele comia o último
              dígito. */}
          <div className="relative min-w-0 flex-1 sm:w-[8.75rem] sm:flex-none">
            <input
              value={cepLinha}
              disabled={disabled}
              inputMode="numeric"
              onChange={(ev) => digitarCepLinha(ev.target.value)}
              placeholder="CEP"
              aria-label="CEP do local do evento"
              title="Digite o CEP para completar o endereço"
              className={cn(campo, 'tabular-nums', buscandoLinha && 'pr-8')}
            />
            {buscandoLinha && (
              <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary" />
            )}
          </div>
          {/* Texto, e não número: há "123A", "s/n" e "km 12". */}
          <input
            ref={refNumeroLinha}
            value={numeroLinha}
            disabled={disabled}
            maxLength={12}
            onChange={(ev) => digitarNumeroLinha(ev.target.value)}
            placeholder="Nº"
            aria-label="Número do local do evento"
            title="O número entra no endereço logo depois da rua"
            className={cn(campo, 'w-[4.75rem] shrink-0')}
          />
        </div>
        <div className="flex min-w-0 flex-1 items-stretch gap-2">
          {/* Nome próprio: com o CEP na frente, o rótulo do formulário passou a
              apontar para ELE (o primeiro campo dentro do <label>), e este aqui
              ficaria sem nome para o leitor de tela. */}
          <input
            id={id}
            value={value}
            disabled={disabled}
            maxLength={maxLength}
            aria-label="Local do evento"
            onChange={(ev) => onChange(ev.target.value)}
            placeholder={placeholder ?? 'Salão, endereço ou "Casa da Dona Marta"'}
            className={cn(campo, 'min-w-0 flex-1')}
          />
          <button
            type="button"
            onClick={abrir}
            disabled={disabled}
            title="Endereço completo, com número e complemento"
            aria-label="Endereço completo, com número e complemento"
            className="glass-input inline-flex shrink-0 items-center justify-center rounded-lg px-2.5 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MapPin className="h-4 w-4" />
          </button>
        </div>
      </div>
      {avisoLinha && <p className="mt-1 text-[11.5px] text-warning">{avisoLinha}</p>}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Endereço do evento</DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground sm:col-span-1">
              CEP
              <div className="relative">
                <input
                  autoFocus
                  inputMode="numeric"
                  value={mascaraCep(e.cep)}
                  onChange={(ev) => digitarCep(ev.target.value)}
                  placeholder="00000-000"
                  className={cn(campo, 'pr-9')}
                />
                {buscando && (
                  <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary" />
                )}
              </div>
            </label>

            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground">
              Número
              <input
                ref={refNumero}
                inputMode="numeric"
                value={e.numero}
                onChange={(ev) => set('numero', ev.target.value)}
                placeholder="123"
                className={campo}
              />
            </label>

            <label className="col-span-2 flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground">
              Logradouro
              <input value={e.logradouro} onChange={(ev) => set('logradouro', ev.target.value)} className={campo} />
            </label>

            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground">
              Complemento
              <input
                value={e.complemento}
                onChange={(ev) => set('complemento', ev.target.value)}
                placeholder="Salão 2, bloco B…"
                className={campo}
              />
            </label>

            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground">
              Bairro
              <input value={e.bairro} onChange={(ev) => set('bairro', ev.target.value)} className={campo} />
            </label>

            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground">
              Cidade
              <input value={e.cidade} onChange={(ev) => set('cidade', ev.target.value)} className={campo} />
            </label>

            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground">
              UF
              <input
                value={e.uf}
                maxLength={2}
                onChange={(ev) => set('uf', ev.target.value.toUpperCase())}
                className={campo}
              />
            </label>
          </div>

          {aviso && <p className="text-[12px] text-warning">{aviso}</p>}

          {/* Prévia: o usuário vê a linha exata que vai para o campo antes de
              confirmar, em vez de descobrir depois que ficou torta. */}
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-[12.5px] text-muted-foreground">
            {montarEndereco({ ...e, cep: mascaraCep(e.cep) }) || 'Preencha o CEP para montar o endereço.'}
          </p>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button onClick={usar} disabled={!montarEndereco({ ...e, cep: mascaraCep(e.cep) })}>
              Usar este endereço
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
