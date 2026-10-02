// Aba de documentos — serve cliente e fornecedor.
//
// Guarda tipo, número e validade, mais o arquivo em si num bucket privado.
// O que muda entre os dois donos é só a lista de tipos oferecida.
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Paperclip, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Campo, Grade, Secao, Selecao, Texto } from './Campos';
import { useDocumentos } from '@/hooks/use-crm';
import {
  salvarDocumento, excluirDocumento, enviarArquivoDocumento, urlDoDocumento,
} from '@/lib/crm-store';
import { AbaBloqueada, abrirEmNovaAba } from '@/lib/abrir-arquivo';
import {
  TIPOS_DOCUMENTO, TIPOS_DOCUMENTO_CLIENTE, TIPOS_DOCUMENTO_FORNECEDOR,
  formatData, formatTamanho, labelDe, type DonoDocumento, type TipoDocumento,
} from '@/lib/crm';

export default function Documentos({
  empresaId, dono, podeEditar = true,
}: {
  empresaId: string;
  dono: DonoDocumento;
  podeEditar?: boolean;
}) {
  const ehCliente = 'clienteId' in dono;
  const tiposOferecidos = ehCliente ? TIPOS_DOCUMENTO_CLIENTE : TIPOS_DOCUMENTO_FORNECEDOR;

  const qc = useQueryClient();
  const { data: docs } = useDocumentos(dono);
  const [tipo, setTipo] = useState<TipoDocumento>(tiposOferecidos[0].value);
  const [numero, setNumero] = useState('');
  const [validade, setValidade] = useState('');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const inputArquivo = useRef<HTMLInputElement>(null);

  const chave = ehCliente ? dono.clienteId : dono.fornecedorId;
  const recarregar = () => qc.invalidateQueries({ queryKey: ['crm', 'documentos', chave] });

  const limpar = () => {
    setNumero(''); setValidade(''); setArquivo(null);
    if (inputArquivo.current) inputArquivo.current.value = '';
  };

  async function adicionar() {
    setEnviando(true);
    try {
      // Sobe o arquivo antes: se o upload falhar, não fica documento sem anexo.
      const anexo = arquivo
        ? await enviarArquivoDocumento(empresaId, dono, arquivo)
        : {};

      await salvarDocumento({
        empresa_id: empresaId,
        ...(ehCliente ? { cliente_id: dono.clienteId } : { fornecedor_id: dono.fornecedorId }),
        tipo, numero: numero || null, validade: validade || null,
        ...anexo,
      });
      limpar();
      recarregar();
      toast.success(arquivo ? 'Documento e arquivo anexados.' : 'Documento adicionado.');
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  // A aba abre já no toque e recebe o endereço depois: é o que o Safari do
  // iPhone aceita (abrirEmNovaAba).
  async function abrir(caminho: string) {
    try {
      await abrirEmNovaAba(() => urlDoDocumento(caminho));
    } catch (e) {
      if (e instanceof AbaBloqueada) {
        // O botão do aviso é outro toque: nele o navegador deixa abrir.
        toast('O navegador bloqueou a aba nova', {
          action: { label: 'Abrir arquivo', onClick: () => window.open(e.url, '_blank', 'noopener') },
        });
        return;
      }
      toast.error('Não foi possível abrir o arquivo', { description: (e as Error).message });
    }
  }

  const hoje = new Date().toISOString().slice(0, 10);

  return (
    <Secao>
      {podeEditar && (
        <>
          <Grade cols={3}>
            <Campo label="Tipo">
              <Selecao
                value={tipo}
                onChange={(v) => setTipo(v as TipoDocumento)}
                options={tiposOferecidos}
              />
            </Campo>
            <Campo label="Número">
              <Texto value={numero} onChange={(e) => setNumero(e.target.value)} />
            </Campo>
            <Campo label="Validade">
              <Texto type="date" value={validade} onChange={(e) => setValidade(e.target.value)} />
            </Campo>
          </Grade>

          <Campo label="Arquivo" dica="PDF ou foto, até 10 MB (opcional)">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={inputArquivo}
                type="file"
                accept="application/pdf,image/*"
                onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
                className="min-w-0 flex-1 text-[13px] file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-primary hover:file:bg-primary/20"
              />
              {arquivo && (
                <button
                  type="button"
                  onClick={() => { setArquivo(null); if (inputArquivo.current) inputArquivo.current.value = ''; }}
                  className="text-[12.5px] text-muted-foreground underline hover:text-foreground"
                >
                  Remover
                </button>
              )}
            </div>
          </Campo>

          <Button variant="outline" onClick={adicionar} disabled={enviando}>
            {enviando ? 'Enviando…' : 'Adicionar documento'}
          </Button>
        </>
      )}

      {!docs?.length ? (
        <p className="text-[13px] text-muted-foreground">Nenhum documento cadastrado.</p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border">
          {docs.map((d) => {
            const vencido = d.validade && d.validade < hoje;
            return (
              <div key={d.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                <div className="min-w-0 flex-1">
                  <span>
                    {labelDe(TIPOS_DOCUMENTO, d.tipo)}
                    {d.numero && ` · ${d.numero}`}
                    {d.validade && (
                      <span className={vencido ? 'ml-2 font-medium text-destructive' : 'ml-2 text-muted-foreground'}>
                        {vencido ? 'vencido em ' : 'válido até '}{formatData(d.validade)}
                      </span>
                    )}
                  </span>
                  {d.arquivo_url ? (
                    <button
                      type="button"
                      onClick={() => abrir(d.arquivo_url!)}
                      className="mt-0.5 flex min-w-0 items-center gap-1 text-[12.5px] text-primary hover:underline"
                    >
                      <Paperclip className="h-3 w-3 shrink-0" />
                      <span className="truncate">{d.arquivo_nome || 'Arquivo'}</span>
                      {d.arquivo_tamanho ? (
                        <span className="shrink-0 text-muted-foreground">({formatTamanho(d.arquivo_tamanho)})</span>
                      ) : null}
                    </button>
                  ) : (
                    <p className="mt-0.5 text-[12px] text-muted-foreground">Sem arquivo anexado</p>
                  )}
                </div>
                {podeEditar && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0"
                    onClick={async () => { await excluirDocumento(d); recarregar(); }}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Secao>
  );
}
