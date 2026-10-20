// A galeria dos modelos da proposta (16/10/2026), trazida do gerador de
// cardápios (src/features/proposta/etapa-layout.tsx): cada cartão mostra a
// capa e uma página de cardápio com o cardápio deste orçamento, como ficaria
// com aquele modelo.
import { useMemo } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  EscalaDaFolha, FolhaDaPagina, MODELOS, useLargura,
  type ApoioDoModelo, type DadosProposta, type ModeloDeProposta, type PaginaDaProposta,
} from '@/proposta/nucleo';
import { avisoDosAdicionais } from './editor-da-proposta';

export default function GaleriaDeModelos({ escolhido, dadosDoModelo, apoio, onEscolher, podeEditar }: {
  escolhido: string | null;
  /** Os dados da proposta como ficariam com este modelo. */
  dadosDoModelo: (modeloId: string) => DadosProposta;
  apoio: ApoioDoModelo;
  onEscolher: (modeloId: string) => void;
  podeEditar: boolean;
}) {
  return (
    // Cada cartão com a altura do seu conteúdo: os A4 não sobram por causa do 16:9.
    <div role="radiogroup" aria-label="Modelos da proposta" className="grid items-start gap-3 md:grid-cols-2">
      {MODELOS.map((modelo) => (
        <CartaoDoModelo key={modelo.manifesto.id} modelo={modelo} escolhido={escolhido === modelo.manifesto.id}
          dadosDoModelo={dadosDoModelo} apoio={apoio} onEscolher={onEscolher} podeEditar={podeEditar} />
      ))}
    </div>
  );
}

function CartaoDoModelo({ modelo, escolhido, dadosDoModelo, apoio, onEscolher, podeEditar }: {
  modelo: ModeloDeProposta;
  escolhido: boolean;
  dadosDoModelo: (modeloId: string) => DadosProposta;
  apoio: ApoioDoModelo;
  onEscolher: (modeloId: string) => void;
  podeEditar: boolean;
}) {
  const { id, nome, descricao, formato } = modelo.manifesto;
  const dados = useMemo(() => dadosDoModelo(id), [dadosDoModelo, id]);
  const paginas = useMemo(() => modelo.paginas(dados, apoio), [modelo, dados, apoio]);
  // A capa e uma página de cardápio; no modelo em que o cardápio corre num fluxo (a carta), a segunda página.
  const amostra = [paginas.find((p) => p.tipo === 'capa'), paginas.find((p) => p.tipo === 'cardapio') ?? paginas[1]]
    .filter((p): p is PaginaDaProposta => p !== undefined);
  const deitado = formato.largura > formato.altura;
  const aviso = avisoDosAdicionais(modelo, dados);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={escolhido}
      aria-label={nome}
      disabled={!podeEditar}
      onClick={() => onEscolher(id)}
      className={cn(
        'flex w-full flex-col gap-2 rounded-md border p-2.5 text-left transition-colors disabled:cursor-default',
        escolhido ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:border-primary/50 hover:bg-muted/40',
      )}
    >
      <span className="flex items-center gap-2">
        <span className="text-[13.5px] font-semibold text-foreground">{nome}</span>
        {escolhido && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">
            <Check className="h-3 w-3" /> Escolhido
          </span>
        )}
      </span>
      <span className="text-[12px] text-muted-foreground">{descricao}</span>
      <span className={cn('grid gap-2 rounded bg-muted/70 p-2', deitado ? 'grid-cols-1' : 'grid-cols-2')}>
        {amostra.map((pagina) => <Miniatura key={pagina.chave} modelo={modelo} dados={dados} pagina={pagina} />)}
      </span>
      {aviso && <span className="text-[12px] text-warning">{aviso}</span>}
    </button>
  );
}

function Miniatura(props: { modelo: ModeloDeProposta; dados: DadosProposta; pagina: PaginaDaProposta }) {
  const [referencia, largura] = useLargura<HTMLSpanElement>();
  return (
    <span ref={referencia} className="block overflow-hidden rounded-sm shadow ring-1 ring-border/70" aria-hidden>
      <EscalaDaFolha manifesto={props.modelo.manifesto} largura={largura}>
        <FolhaDaPagina modelo={props.modelo} dados={props.dados} pagina={props.pagina} />
      </EscalaDaFolha>
    </span>
  );
}
