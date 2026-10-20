// Importação de lista (CSV/XLSX) com conferência antes de gravar.
//
// O fluxo tem três estados: escolher arquivo → ver a conferência → importar.
// Nada vai para o banco antes de o usuário ver quantas linhas entram, quantas
// têm erro e o porquê de cada uma.
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  baixarModelo, conferirArquivo, marcarRepetidas, textoDoValor, type Coluna, type Conferencia,
} from '@/lib/importacao';

export default function ImportarDialog({
  aberto, onFechar, titulo, colunas, nomeModelo, chaveExistente, chaveDaLinha, rotuloDaChave, onImportar,
}: {
  aberto: boolean;
  onFechar: () => void;
  titulo: string;
  colunas: Coluna[];
  nomeModelo: string;
  /**
   * Chaves já cadastradas, para apontar repetição antes de gravar. No Map, o
   * valor é o nome de quem já tem a chave, e a conferência diz com quem bate.
   */
  chaveExistente: Set<string> | Map<string, string>;
  /** A chave da linha, ou as chaves (telefone e documento, por exemplo). */
  chaveDaLinha: (dados: Record<string, unknown>) => string | (string | null)[] | null;
  /** O nome da chave no motivo da linha pulada ("WhatsApp"). */
  rotuloDaChave?: (chave: string) => string;
  onImportar: (linhas: Record<string, unknown>[]) => Promise<void>;
}) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [conf, setConf] = useState<Conferencia | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [importando, setImportando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const limpar = () => {
    setArquivo(null);
    setConf(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const fechar = () => { limpar(); onFechar(); };

  const escolher = async (f: File | null) => {
    setArquivo(f);
    setConf(null);
    if (!f) return;
    setConferindo(true);
    try {
      const r = await conferirArquivo(f, colunas);
      // Repetidas contra o cadastro e contra o próprio arquivo (ver marcarRepetidas).
      marcarRepetidas(r.linhas, chaveExistente, chaveDaLinha, rotuloDaChave);
      setConf(r);
    } finally {
      setConferindo(false);
    }
  };

  const validas = (conf?.linhas ?? []).filter((l) => l.erros.length === 0 && !l.duplicada);
  const comErro = (conf?.linhas ?? []).filter((l) => l.erros.length > 0);
  const repetidas = (conf?.linhas ?? []).filter((l) => l.duplicada && l.erros.length === 0);
  const jaCadastradas = repetidas.filter((l) => !l.repetidaNoArquivo);
  const repetidasNoArquivo = repetidas.filter((l) => l.repetidaNoArquivo);

  const importar = async () => {
    if (validas.length === 0) return;
    setImportando(true);
    try {
      await onImportar(validas.map((l) => l.dados));
      toast.success(`${validas.length} registro(s) importado(s).`);
      fechar();
    } catch (e) {
      toast.error('Não foi possível importar', { description: (e as Error).message });
    } finally {
      setImportando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && fechar()}>
      <DialogContent className="max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{titulo}</DialogTitle></DialogHeader>

        <div className="space-y-4">
          {/* Modelo: começar pelo arquivo certo evita quase todo erro depois.
              O porquê do modelo é o "i" colado no botão (padrão do sistema). */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                baixarModelo(colunas, nomeModelo).catch(() =>
                  toast.error('Não foi possível gerar o modelo.'));
              }}
            >
              <Download className="mr-1.5 h-4 w-4" /> Baixar modelo
            </Button>
            <InfoDica rotulo="Sobre o modelo">
              Não sabe o formato? Baixe o modelo, preencha e suba de volta.
            </InfoDica>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => escolher(e.target.files?.[0] ?? null)}
              // Pedido da dona, 16/10/2026: obrigatório com borda vermelha
              // desde a abertura; o Importar já só libera com linhas prontas.
              aria-invalid={!arquivo || undefined}
              aria-label="Arquivo para importar"
              className={cn(
                'min-w-0 flex-1 rounded-lg border p-1 text-[13px]',
                arquivo ? 'border-transparent' : 'border-destructive',
                'file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-primary hover:file:bg-primary/20',
              )}
            />
            <InfoDica rotulo="Sobre o arquivo">
              Aceita .csv e .xlsx. A primeira linha precisa ser o cabeçalho.
            </InfoDica>
          </div>

          {conferindo && <p className="text-[13px] text-muted-foreground">Conferindo o arquivo…</p>}

          {conf?.erroGeral && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[13px] text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">{conf.erroGeral}</p>
                {conf.colunasFaltando.length > 0 && (
                  <p className="mt-1 text-muted-foreground">
                    Confira se a primeira linha tem exatamente estes títulos. O modelo já vem com eles.
                  </p>
                )}
              </div>
            </div>
          )}

          {conf && !conf.erroGeral && (
            <>
              <div className="grid gap-2 sm:grid-cols-3">
                <Resumo icone={CheckCircle2} cor="text-success" n={validas.length} rotulo="Prontas para importar" />
                <Resumo icone={AlertTriangle} cor="text-destructive" n={comErro.length} rotulo="Com erro" />
                <Resumo icone={FileSpreadsheet} cor="text-warning" n={repetidas.length} rotulo="Repetidas (serão puladas)" />
              </div>

              {(conf.exemplosIgnorados ?? 0) > 0 && (
                <p className="rounded-lg border border-border px-3 py-2 text-[12.5px] text-muted-foreground">
                  A linha de exemplo do modelo foi reconhecida e <strong className="text-foreground">não será importada</strong>.
                </p>
              )}

              {conf.colunasIgnoradas.length > 0 && (
                <p className="rounded-lg border border-border px-3 py-2 text-[12.5px] text-muted-foreground">
                  Colunas do arquivo que o sistema não usa e vai ignorar:{' '}
                  <strong className="text-foreground">{conf.colunasIgnoradas.join(', ')}</strong>
                </p>
              )}

              {comErro.length > 0 && (
                <div className="rounded-lg border border-destructive/30">
                  <p className="border-b border-destructive/20 bg-destructive/5 px-3 py-2 text-[12.5px] font-semibold text-destructive">
                    Estas linhas não serão importadas
                  </p>
                  <ul className="max-h-44 divide-y divide-border overflow-y-auto">
                    {comErro.slice(0, 30).map((l) => (
                      <li key={l.linha} className="px-3 py-1.5 text-[12.5px]">
                        <span className="font-medium text-foreground">Linha {l.linha}</span>
                        <span className="text-muted-foreground"> · {l.erros.join(' · ')}</span>
                      </li>
                    ))}
                  </ul>
                  {comErro.length > 30 && (
                    <p className="px-3 py-1.5 text-[12px] text-muted-foreground">
                      …e mais {comErro.length - 30}.
                    </p>
                  )}
                </div>
              )}

              {repetidas.length > 0 && (
                <div className="rounded-lg border border-warning/40">
                  <p className="border-b border-warning/25 bg-warning/5 px-3 py-2 text-[12.5px] text-warning">
                    {repetidas.length} linha(s) serão puladas para não duplicar
                    {jaCadastradas.length > 0 && (
                      <>: <strong>{jaCadastradas.length}</strong> já {jaCadastradas.length === 1 ? 'está' : 'estão'} no cadastro</>
                    )}
                    {repetidasNoArquivo.length > 0 && (
                      <>{jaCadastradas.length > 0 ? ' e' : ':'} <strong>{repetidasNoArquivo.length}</strong> {repetidasNoArquivo.length === 1 ? 'se repete' : 'se repetem'} dentro do próprio arquivo (a primeira entra)</>
                    )}
                    . O resto é importado normalmente.
                  </p>
                  {/* Linha a linha, como as com erro: quem vai corrigir a
                      planilha precisa saber qual linha e com quem ela bate. */}
                  <ul className="max-h-44 divide-y divide-border overflow-y-auto">
                    {repetidas.slice(0, 30).map((l) => (
                      <li key={l.linha} className="px-3 py-1.5 text-[12.5px]">
                        <span className="font-medium text-foreground">Linha {l.linha}</span>
                        <span className="text-muted-foreground">
                          {' · '}{l.motivo ?? (l.repetidaNoArquivo ? 'Repete outra linha do arquivo' : 'Já está no cadastro')}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {repetidas.length > 30 && (
                    <p className="px-3 py-1.5 text-[12px] text-muted-foreground">
                      …e mais {repetidas.length - 30}.
                    </p>
                  )}
                </div>
              )}

              {validas.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-[12.5px]">
                    <thead className="bg-muted/40 text-left text-muted-foreground">
                      <tr>
                        {conf.colunasEncontradas.slice(0, 5).map((t) => (
                          <th key={t} className="whitespace-nowrap px-3 py-1.5 font-semibold">{t}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {validas.slice(0, 5).map((l) => (
                        <tr key={l.linha}>
                          {colunas
                            .filter((c) => conf.colunasEncontradas.includes(c.titulo))
                            .slice(0, 5)
                            .map((c) => (
                              <td key={c.campo} className="whitespace-nowrap px-3 py-1.5">
                                {textoDoValor(c, l.dados[c.campo])}
                              </td>
                            ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {validas.length > 5 && (
                    <p className="px-3 py-1.5 text-[12px] text-muted-foreground">
                      Mostrando 5 de {validas.length}.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={fechar}>Cancelar</Button>
          <Button
            onClick={importar}
            disabled={importando || validas.length === 0}
            title={!importando && !arquivo ? 'Preencha os campos com borda vermelha' : undefined}
          >
            <Upload className="mr-1.5 h-4 w-4" />
            {importando ? 'Importando…' : `Importar ${validas.length || ''}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Resumo({
  icone: Icone, cor, n, rotulo,
}: {
  icone: React.ComponentType<{ className?: string }>;
  cor: string;
  n: number;
  rotulo: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
      <Icone className={`h-4 w-4 shrink-0 ${cor}`} />
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-foreground">{n}</p>
        <p className="truncate text-[11.5px] text-muted-foreground">{rotulo}</p>
      </div>
    </div>
  );
}
