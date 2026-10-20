// "Perfil do buffet nas propostas" (16/10/2026): o nome, o Instagram, o
// telefone e o logo que as propostas mostram, e os textos de sempre do buffet
// (história, sobre nós, condições, forma de pagamento e validade). A proposta
// de cada cliente usa estes textos quando a equipe não escreve outro nela.
// Vazio, cada texto já vem com o padrão dos modelos, para o buffet só ajustar.
// Desde 16/10/2026 o que o sistema já sabe do buffet entra antes do padrão: o
// nome e a história do robô, os diferenciais no Sobre nós e o WhatsApp conectado.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AreaTexto, Campo, Grade, Texto } from '@/components/crm/Campos';
import { TituloComDica } from '@/components/InfoDica';
import TelefoneInput from '@/components/TelefoneInput';
import { buscarPerfilDoBuffet, PERFIL_VAZIO, salvarPerfilDoBuffet, sugestaoDoPerfil, type PerfilDoBuffet } from '@/lib/proposta-store';
import { textoDaValidade } from '@/lib/proposta-edicao';
import { BUFFET_PADRAO, CONDICOES_PADRAO, SOBRE_NOS_PADRAO } from '@/proposta/nucleo';
import { useEnderecosDasFotos } from '@/hooks/use-proposta';
import { CampoDeFoto } from './CamposDaProposta';
import { EditorDaProposta } from './editor-da-proposta';

/** Os textos de sempre do buffet, na ordem da janela, com o padrão de cada um. */
const TEXTOS_DO_PERFIL: { chave: string; rotulo: string; linhas: number; padrao: string; dica?: string }[] = [
  { chave: 'historia', rotulo: 'História', linhas: 4, padrao: '', dica: 'Como o buffet começou e o que ele valoriza. Aparece nos modelos que têm a página História.' },
  { chave: 'sobreNos.texto', rotulo: 'Sobre nós', linhas: 3, padrao: SOBRE_NOS_PADRAO },
  { chave: 'sobreNos.condicoes', rotulo: 'Condições', linhas: 6, padrao: CONDICOES_PADRAO.join('\n'), dica: 'Uma condição por linha.' },
  { chave: 'investimento.formaPagamento', rotulo: 'Forma de pagamento', linhas: 2, padrao: BUFFET_PADRAO.formaPagamento, dica: 'Ex.: 30% na assinatura do contrato e o restante até 10 dias antes do evento.' },
  { chave: 'investimento.validade', rotulo: 'Validade', linhas: 1, padrao: textoDaValidade(BUFFET_PADRAO.validadeDias) },
];

type Sugestao = Awaited<ReturnType<typeof sugestaoDoPerfil>>;

/** O perfil com o vazio preenchido: primeiro o que o sistema já sabe do buffet, depois o padrão. */
function comPadroes(p: PerfilDoBuffet | null, sugestao?: Sugestao | null): PerfilDoBuffet {
  const base = { ...(p ?? PERFIL_VAZIO) };
  const textos = { ...base.textos };
  if (sugestao) {
    if (!base.nome.trim()) base.nome = sugestao.nome;
    if (!base.telefone.trim()) base.telefone = sugestao.telefone;
    // Sem logo, a foto do buffet no sistema (19/10/2026).
    if (!base.logo && sugestao.logo) base.logo = sugestao.logo;
    if (!textos.historia?.trim() && sugestao.historia) textos.historia = sugestao.historia;
    if (!textos['sobreNos.texto']?.trim() && sugestao.diferenciais) textos['sobreNos.texto'] = sugestao.diferenciais;
  }
  TEXTOS_DO_PERFIL.forEach((t) => { if (!textos[t.chave]?.trim() && t.padrao) textos[t.chave] = t.padrao; });
  return { ...base, textos };
}

export default function PerfilDoBuffetDialog({ aberto, onFechar, empresaId, nomeDoCadastro, podeEditar = true }: {
  aberto: boolean;
  onFechar: () => void;
  empresaId: string;
  /** O nome do buffet no cadastro: a sugestão quando o perfil ainda não tem nome. */
  nomeDoCadastro?: string;
  podeEditar?: boolean;
}) {
  const qc = useQueryClient();
  const perfilQ = useQuery({ queryKey: ['prec', 'perfil-buffet', empresaId], enabled: aberto, queryFn: () => buscarPerfilDoBuffet(empresaId) });
  const sugestaoQ = useQuery({ queryKey: ['prec', 'perfil-buffet', 'sugestao', empresaId], enabled: aberto, queryFn: () => sugestaoDoPerfil(empresaId) });
  const [p, setP] = useState<PerfilDoBuffet | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (!aberto) setP(null); }, [aberto]);
  useEffect(() => {
    // Espera também a sugestão (que nunca falha: cada leitura ruim só fica vazia).
    if (!aberto || !perfilQ.isSuccess || sugestaoQ.isLoading || p !== null) return;
    const inicial = comPadroes(perfilQ.data, sugestaoQ.data);
    setP(inicial.nome.trim() || !nomeDoCadastro ? inicial : { ...inicial, nome: nomeDoCadastro });
  }, [aberto, perfilQ.isSuccess, perfilQ.data, sugestaoQ.isLoading, sugestaoQ.data, p, nomeDoCadastro]);
  const fotos = useEnderecosDasFotos(p?.logo ? [p.logo] : []);

  const faltaNome = !!p && !p.nome.trim();
  const set = <K extends keyof PerfilDoBuffet>(k: K, v: PerfilDoBuffet[K]) => setP((a) => (a ? { ...a, [k]: v } : a));
  const setTexto = (chave: string, v: string) => setP((a) => (a ? { ...a, textos: { ...a.textos, [chave]: v } } : a));

  async function salvar() {
    if (!p || faltaNome) return;
    setSalvando(true);
    try {
      const textos = Object.fromEntries(Object.entries(p.textos).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v !== ''));
      await salvarPerfilDoBuffet(empresaId, { ...p, nome: p.nome.trim(), instagram: p.instagram.trim(), textos });
      await qc.invalidateQueries({ queryKey: ['prec', 'perfil-buffet', empresaId] });
      toast.success('Perfil do buffet salvo. As propostas já mostram os dados novos.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-3 sm:max-w-2xl [&_.glass-input]:!rounded [&_input.glass-input]:h-8 [&_input.glass-input]:py-1 [&_input.glass-input]:text-[13px] [&_textarea.glass-input]:text-[13px] [&_label>span]:text-[12px]">
        <DialogHeader>
          <TituloComDica dica="O nome, os contatos e o logo que as propostas mostram, e os textos de sempre do buffet. Cada proposta pode trocar os textos só para aquele cliente.">
            Perfil do buffet nas propostas
          </TituloComDica>
        </DialogHeader>
        {!p ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <EditorDaProposta.Provider value={{ empresaId, urlDaFoto: fotos.urlDaFoto, podeEditar }}>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-[13px]">
              <div className="flex flex-col gap-3 sm:flex-row">
                <div className="min-w-0 flex-1">
                  <Grade>
                    <Campo label="Nome *" falta={faltaNome} className="col-span-2">
                      <Texto value={p.nome} disabled={!podeEditar} onChange={(e) => set('nome', e.target.value)} aria-label="Nome" />
                    </Campo>
                    <Campo label="Instagram">
                      <Texto value={p.instagram} disabled={!podeEditar} placeholder="@meubuffet" onChange={(e) => set('instagram', e.target.value)} aria-label="Instagram" />
                    </Campo>
                    <Campo label="Telefone">
                      <TelefoneInput value={p.telefone} disabled={!podeEditar} onChange={(v) => set('telefone', v)} rotulo="Telefone" />
                    </Campo>
                  </Grade>
                </div>
                <div className="shrink-0">
                  <span className="mb-1 block text-[12px] font-medium text-muted-foreground">Logo</span>
                  <CampoDeFoto campo="perfil.logo" rotulo="Logo" oQue="logo" prefixo="logo" arquivo={p.logo} onMudar={(a) => set('logo', a)} />
                </div>
              </div>
              <div className="space-y-3">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Textos de sempre</p>
                {TEXTOS_DO_PERFIL.map((t) => (
                  <Campo key={t.chave} label={t.rotulo} dica={t.dica}>
                    {t.linhas > 1
                      ? <AreaTexto value={p.textos[t.chave] ?? ''} disabled={!podeEditar} rows={t.linhas} onChange={(e) => setTexto(t.chave, e.target.value)} aria-label={t.rotulo} />
                      : <Texto value={p.textos[t.chave] ?? ''} disabled={!podeEditar} onChange={(e) => setTexto(t.chave, e.target.value)} aria-label={t.rotulo} />}
                  </Campo>
                ))}
              </div>
            </div>
          </EditorDaProposta.Provider>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>{podeEditar ? 'Cancelar' : 'Fechar'}</Button>
          {podeEditar && (
            <Button onClick={() => void salvar()} disabled={!p || salvando || faltaNome}
              title={p && !salvando && faltaNome ? 'Preencha os campos com borda vermelha' : undefined}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
