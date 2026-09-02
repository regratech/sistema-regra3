// CPF / CNPJ com máscara, validação de dígito e busca automática do CNPJ.
//
// A validação é do dígito verificador: "444.444.444-44" tem o formato certo e
// é um número inexistente — sem a conta, ele entra no cadastro e só aparece no
// dia da nota fiscal.
//
// Quando o campo é CNPJ e quem chamou passou `onDadosCnpj`, o cadastro da
// Receita é buscado sozinho assim que os 14 dígitos entram: razão social,
// endereço e telefone chegam prontos. É atalho, não obrigação — serviço fora
// do ar não pode travar o cadastro.
import * as React from 'react';
import { Loader2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  buscarCnpj, cnpjValido, cpfValido, soDigitos, type DadosCnpj,
} from '@/lib/documento';

type Tipo = 'pf' | 'pj';

/** Máscara conforme o tipo (o cliente PF/PJ usa um campo só). */
export function mascaraDoc(valor: string, tipo: Tipo): string {
  const d = soDigitos(valor);
  if (tipo === 'pf') {
    const c = d.slice(0, 11);
    return c
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1-$2');
  }
  const c = d.slice(0, 14);
  return c
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export default function DocumentoInput({
  value, onChange, tipo, onDadosCnpj, className, disabled, autoFocus, id,
}: {
  value: string;
  onChange: (v: string) => void;
  tipo: Tipo;
  /** Recebe o cadastro da Receita. Sem isto, não há busca — só validação. */
  onDadosCnpj?: (dados: DadosCnpj) => void;
  className?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  id?: string;
}) {
  const [tocado, setTocado] = React.useState(false);
  const [buscando, setBuscando] = React.useState(false);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const ultimo = React.useRef('');

  const digitos = soDigitos(value);
  const completo = tipo === 'pf' ? digitos.length === 11 : digitos.length === 14;
  const valido = tipo === 'pf' ? cpfValido(digitos) : cnpjValido(digitos);
  const invalido = tocado && !!digitos && !valido;

  const buscar = React.useCallback(async (d: string) => {
    if (!onDadosCnpj || tipo !== 'pj' || !cnpjValido(d) || d === ultimo.current) return;
    ultimo.current = d;
    setBuscando(true);
    setAviso(null);
    try {
      const dados = await buscarCnpj(d);
      if (dados) {
        onDadosCnpj(dados);
        if (dados.situacao && dados.situacao.toUpperCase() !== 'ATIVA') {
          setAviso(`Atenção: na Receita este CNPJ está "${dados.situacao}".`);
        }
      } else {
        setAviso('CNPJ não encontrado na Receita. Preencha os dados à mão.');
      }
    } catch {
      setAviso('Consulta de CNPJ indisponível agora. Preencha os dados à mão.');
    } finally {
      setBuscando(false);
    }
  }, [onDadosCnpj, tipo]);

  const digitar = (bruto: string) => {
    const d = soDigitos(bruto).slice(0, tipo === 'pf' ? 11 : 14);
    onChange(d);
    setAviso(null);
    if (tipo === 'pj' && d.length === 14) buscar(d);
  };

  const podeBuscar = tipo === 'pj' && !!onDadosCnpj && completo && valido;

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="relative">
        <input
          id={id}
          inputMode="numeric"
          disabled={disabled}
          autoFocus={autoFocus}
          value={mascaraDoc(value, tipo)}
          onChange={(e) => digitar(e.target.value)}
          onBlur={() => setTocado(true)}
          placeholder={tipo === 'pf' ? '000.000.000-00' : '00.000.000/0000-00'}
          className={cn(
            'glass-input w-full rounded-lg px-3 py-2 text-[13.5px] text-foreground',
            'placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30',
            // `!` porque `.glass-input` é declarada depois das utilities do
            // Tailwind e a borda cinza dela ganharia do vermelho.
            invalido && '!border-destructive/60 focus:ring-destructive/25',
            (buscando || podeBuscar) && 'pr-9',
          )}
        />
        {buscando ? (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary" />
        ) : podeBuscar ? (
          <button
            type="button"
            title="Buscar os dados deste CNPJ na Receita"
            aria-label="Buscar os dados deste CNPJ"
            onClick={() => { ultimo.current = ''; buscar(digitos); }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {invalido && (
        <p className="text-[11.5px] text-destructive">
          {tipo === 'pf' ? 'CPF inválido' : 'CNPJ inválido'} — confira os números.
        </p>
      )}
      {!invalido && aviso && <p className="text-[11.5px] text-amber-600">{aviso}</p>}
    </div>
  );
}
