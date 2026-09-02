// Local do evento: texto livre com um atalho de endereço por CEP.
//
// O campo continua sendo texto livre — em buffet, metade dos eventos acontece
// em "Casa da Dona Marta" ou "Chácara do tio", que não têm CEP e não podem ser
// bloqueados por um formulário de endereço.
//
// O ícone ao lado abre o atalho para o outro caso: evento em salão/endereço,
// onde digitar CEP + número e receber a rua pronta é muito mais rápido (e mais
// confiável) do que escrever tudo à mão.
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
  const comRua = [rua, e.complemento].filter(Boolean).join(' — ');
  const cidade = [e.cidade, e.uf].filter(Boolean).join(' - ');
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

  const set = <K extends keyof Endereco>(k: K, v: Endereco[K]) =>
    setE((atual) => ({ ...atual, [k]: v }));

  const abrir = () => {
    setE(vazio());
    setAviso(null);
    ultimoCep.current = '';
    setAberto(true);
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
        setAviso('CEP não encontrado — dá para preencher à mão abaixo.');
      }
    } catch {
      setAviso('Não foi possível consultar o CEP agora. Preencha à mão.');
    } finally {
      setBuscando(false);
    }
  };

  const usar = () => {
    const texto = montarEndereco({ ...e, cep: mascaraCep(e.cep) });
    if (texto) onChange(texto.slice(0, maxLength));
    setAberto(false);
  };

  const campo =
    'glass-input w-full rounded-lg px-3 py-2 text-[13.5px] text-foreground ' +
    'placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <>
      <div className={cn('flex items-stretch gap-2', className)}>
        <input
          id={id}
          value={value}
          disabled={disabled}
          maxLength={maxLength}
          onChange={(ev) => onChange(ev.target.value)}
          placeholder={placeholder ?? 'Salão, endereço ou "Casa da Dona Marta"'}
          className={cn(campo, 'min-w-0 flex-1')}
        />
        <button
          type="button"
          onClick={abrir}
          disabled={disabled}
          title="Buscar endereço pelo CEP"
          aria-label="Buscar endereço pelo CEP"
          className="glass-input inline-flex shrink-0 items-center justify-center rounded-lg px-2.5 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <MapPin className="h-4 w-4" />
        </button>
      </div>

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

          {aviso && <p className="text-[12px] text-amber-600">{aviso}</p>}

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
