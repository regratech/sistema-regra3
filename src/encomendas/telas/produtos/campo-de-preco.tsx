import { useId, useState } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Input } from '@/components/ui/input';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import type { Embalagem } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { CAMPOS_DE_PRECO, type CampoEditavel } from './campo-de-preco-regras';

interface CampoDePrecoProps {
  campo: CampoEditavel;
  /** O texto do rascunho (quem usa guarda e só grava ao Salvar). */
  texto: string;
  aoMudar(texto: string): void;
  /** Mensagem do texto inválido; aparece depois de sair do campo ou com `mostrarErro`. */
  erro?: string;
  /** Mostra o erro mesmo sem ter saído do campo (por exemplo, depois de tentar salvar). */
  mostrarErro?: boolean;
  /** id do campo, para um `<label htmlFor>` de fora. */
  id?: string;
  /** Versão baixa e estreita, para a janela do produto. */
  compacto?: boolean;
  /** Papel `leitura`: o valor aparece, sem editar. */
  desligado?: boolean;
}

/** Campo de número de um rascunho: quem usa guarda o texto, valida (`lerCampoDePreco`) e grava ao Salvar. */
export function CampoDePreco({ campo, texto, aoMudar, erro, mostrarErro, id: idDeFora, compacto, desligado }: CampoDePrecoProps) {
  const regra = CAMPOS_DE_PRECO[campo];
  const proprio = useId();
  const id = idDeFora ?? proprio;
  const [saiu, setSaiu] = useState(false);
  const visivel = erro && (saiu || mostrarErro) ? erro : undefined;

  const tamanho = compacto ? 'h-8 w-20 px-2 text-[13px]' : 'h-9 w-28 text-sm';
  const recuo = regra.sufixo ? (compacto ? 'pr-6' : 'pr-7') : compacto ? 'pr-2' : 'pr-2.5';
  return (
    <>
      <span className="relative inline-flex">
        <Input
          id={id}
          type="number"
          step={regra.passo}
          min={0}
          max={regra.maximo}
          value={texto}
          disabled={desligado}
          onChange={(e) => aoMudar(e.target.value)}
          onBlur={() => setSaiu(true)}
          aria-invalid={visivel ? true : undefined}
          aria-describedby={visivel ? `${id}-erro` : undefined}
          className={cn('text-right tabular-nums', tamanho, recuo)}
        />
        {regra.sufixo && (
          <span className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground ${compacto ? 'right-2' : 'right-2.5'}`}>{regra.sufixo}</span>
        )}
      </span>
      {visivel && (
        <p id={`${id}-erro`} className={compacto ? 'mt-1 max-w-[7.5rem] whitespace-normal text-left text-[11px] leading-snug text-destructive' : 'mt-1 text-[12px] text-destructive'}>
          {visivel}
        </p>
      )}
    </>
  );
}

interface SeletorDeEmbalagemProps {
  embalagens: Embalagem[];
  valor: string;
  aoMudar(id: string): void;
  /** O id do botão da escolha, para um `<label htmlFor>` de fora (o "Valor embalagem" da página). */
  id?: string;
  compacto?: boolean;
  classeDoContorno?: string;
}

/** A escolha da embalagem: cada opção "Nome · R$ x" e, por último, "Sem embalagem" (id vazio). */
export function SeletorDeEmbalagem({ embalagens, valor, aoMudar, id, compacto, classeDoContorno }: SeletorDeEmbalagemProps) {
  const opcoes = [...embalagens.map((e) => ({ value: e.id, label: `${emFrase(e.nome)} · ${formatarReais(e.custo)}` })), { value: '', label: 'Sem embalagem' }];
  return (
    <FiltroDropdown
      id={id}
      opcoes={opcoes}
      valores={[valor]}
      onChange={(v) => aoMudar(v[0] ?? '')}
      rotuloTodos="Sem embalagem"
      semOpcaoTodos
      manterEscolha
      className={cn(compacto && 'h-8 px-2 text-[13px]', classeDoContorno)}
    />
  );
}
