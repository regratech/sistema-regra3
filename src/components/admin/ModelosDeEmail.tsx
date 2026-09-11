// Configurações → E-mails: o admin edita o HTML e vê o resultado antes de valer.
//
// Por que HTML cru e não um editor visual: e-mail não é página. O que funciona
// no Gmail e no Outlook é tabela aninhada com estilo em atributo, e qualquer
// editor de arrastar produz markup que quebra num dos dois. Quem mexe aqui
// mexe no que vai ser enviado, sem camada no meio.
//
// A pré-visualização roda num `<iframe sandbox>` sem scripts: é o mesmo
// isolamento que o cliente de e-mail dá, então o que aparece aqui é o que ele
// vai ver — e nada do HTML colado consegue tocar no resto do sistema.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Mail, Eye, RotateCcw, Save, ChevronDown, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import InfoDica from '@/components/InfoDica';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import {
  Dialog, DialogContent, DialogHeader,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  listarModelos, salvarModelo, htmlVigente, comExemplos, HTML_DE_FABRICA, VARIAVEIS,
  nuncaSalvo, foiEditado,
  type ModeloDeEmail,
} from '@/lib/emails';

/** O que está no formulário para um modelo, antes de salvar. */
type Rascunho = { assunto: string; html: string };

export default function ModelosDeEmail() {
  const qc = useQueryClient();
  const { data: modelos = [], isLoading } = useQuery({
    queryKey: ['email-modelos'], queryFn: listarModelos,
  });

  const [chave, setChave] = useState<string>('convite');
  const [salvando, setSalvando] = useState(false);
  const [vendo, setVendo] = useState(false);
  /**
   * Rascunho por modelo, e não um par de campos só.
   *
   * Com um par único, trocar de modelo no meio da edição jogava fora o HTML
   * digitado sem avisar. Guardando por chave, sair e voltar devolve o texto
   * como estava — e nenhum diálogo de "quer descartar?" precisa existir.
   */
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho>>({});

  const atual: ModeloDeEmail | undefined = useMemo(
    () => modelos.find((m) => m.chave === chave) ?? modelos[0],
    [modelos, chave],
  );

  const salvo: Rascunho = atual
    ? { assunto: atual.assunto, html: htmlVigente(atual) }
    : { assunto: '', html: '' };
  const rascunho: Rascunho = (atual && rascunhos[atual.chave]) ?? salvo;
  const { assunto, html } = rascunho;

  const editar = (patch: Partial<Rascunho>) => {
    if (!atual) return;
    setRascunhos((r) => ({ ...r, [atual.chave]: { ...rascunho, ...patch } }));
  };

  const deFabrica = atual ? (HTML_DE_FABRICA[atual.chave] ?? '') : '';
  const mudou = assunto !== salvo.assunto || html !== salvo.html;
  const igualAoDeFabrica = html === deFabrica;
  /**
   * Salvar continua ativo mesmo sem edição enquanto o modelo nunca foi salvo.
   *
   * Sem isso a tela ficava num impasse: o texto de fábrica aparecia no editor,
   * o banco continuava vazio, o envio recusava por "modelo sem conteúdo" — e o
   * botão que resolveria estava desabilitado exatamente porque nada mudara.
   */
  const naoPublicado = !!atual && nuncaSalvo(atual);
  const podeSalvar = mudou || naoPublicado;

  const salvar = async () => {
    if (!atual) return;
    setSalvando(true);
    try {
      // Grava o HTML INTEIRO, sempre — inclusive quando é igual ao de fábrica.
      // A versão anterior gravava vazio nesse caso, para o modelo "seguir o
      // padrão": ficava bonito na tela e deixava o envio sem corpo, porque
      // quem envia lê o banco e não o repositório.
      await salvarModelo(atual.chave, { assunto, html });
      await qc.invalidateQueries({ queryKey: ['email-modelos'] });
      // O rascunho sai de cena: o que está gravado passa a ser a verdade.
      setRascunhos((r) => {
        const { [atual.chave]: _fora, ...resto } = r;
        return resto;
      });
      toast.success('Modelo salvo. Agora ele está disponível para envio.');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar');
    } finally {
      setSalvando(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="flex items-center gap-1.5 text-base font-semibold text-foreground">
        <Mail className="h-5 w-5 shrink-0 text-primary" />
        Modelos de e-mail
        <InfoDica rotulo="Sobre os modelos de e-mail">
          O que a pessoa recebe quando ganha acesso. Edite o HTML e use
          <strong> Visualizar</strong> para ver o resultado antes de salvar.
          As variáveis entre chaves são trocadas na hora do envio.
          <br /><br />
          <strong>O de recuperar senha é enviado pelo Supabase</strong>, não por nós:
          editar aqui não muda o que sai. Para valer, o HTML precisa ser colado em
          Authentication → Email Templates no painel do Supabase.
        </InfoDica>
      </h2>

      {/* Dropdown em vez de uma faixa de botões: são três nomes compridos, que
          quebravam em duas linhas e empurravam o formulário para baixo. */}
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="Escolher o modelo"
              className="glass-input flex h-10 min-w-0 items-center justify-between gap-2 rounded-lg px-4 text-sm font-medium text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 sm:w-80"
            >
              <span className="truncate">{atual?.nome ?? 'Modelo'}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[min(340px,90vw)]">
            {modelos.map((m) => (
              <DropdownMenuItem
                key={m.chave}
                onSelect={() => setChave(m.chave)}
                className={cn('gap-2', m.chave === atual?.chave && 'text-primary')}
              >
                <Check className={cn('h-4 w-4 shrink-0', m.chave === atual?.chave ? 'opacity-100' : 'opacity-0')} />
                <span className="min-w-0 flex-1 truncate">{m.nome}</span>
                {/* Dois selos com significados diferentes: "editado" é o que
                    está gravado diferente do padrão; "não salvo" é o que está
                    na tela e ainda não foi para o banco. */}
                {rascunhos[m.chave] && (
                  <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-400">
                    não salvo
                  </span>
                )}
                {!rascunhos[m.chave] && foiEditado(m) && (
                  <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10.5px] font-semibold text-muted-foreground">
                    editado
                  </span>
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {mudou && (
          <span className="text-[12px] text-amber-700 dark:text-amber-400">
            Alterações não salvas.
          </span>
        )}
        {!mudou && naoPublicado && (
          <span className="text-[12px] text-amber-700 dark:text-amber-400">
            Ainda não publicado — o envio precisa que você salve uma vez.
          </span>
        )}
      </div>

      {atual && (
        <>
          <p className="text-[12.5px] text-muted-foreground">{atual.descricao}</p>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Assunto</label>
            <Input value={assunto} onChange={(e) => editar({ assunto: e.target.value })} maxLength={160} />
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-muted-foreground">HTML</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {VARIAVEIS.map((v) => (
                  <span key={v.token} title={v.descricao}
                    className="cursor-help rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {v.token}
                  </span>
                ))}
              </div>
            </div>
            <textarea
              value={html}
              onChange={(e) => editar({ html: e.target.value })}
              spellCheck={false}
              rows={18}
              className="glass-input w-full rounded-lg p-3 font-mono text-[12px] leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setVendo(true)} variant="outline" className="gap-2">
              <Eye className="h-4 w-4" /> Visualizar
            </Button>
            <Button onClick={salvar} disabled={!podeSalvar || salvando} className="gap-2">
              <Save className="h-4 w-4" /> {salvando ? 'Salvando…' : 'Salvar'}
            </Button>
            {!igualAoDeFabrica && (
              <Button variant="ghost" className="gap-2 text-muted-foreground"
                onClick={() => editar({ html: deFabrica })}>
                <RotateCcw className="h-4 w-4" /> Voltar ao padrão
              </Button>
            )}
          </div>
        </>
      )}

      <Dialog open={vendo} onOpenChange={setVendo}>
        {/* Altura FIXA, não `max-h`: o `flex-1` do iframe precisa de uma altura
            para dividir. Com a caixa se ajustando ao conteúdo, o iframe caía no
            padrão dele (150px) e a pré-visualização virava uma fatia de e-mail
            com barra de rolagem própria. */}
        <DialogContent className="glass-strong flex h-[86dvh] flex-col sm:max-w-3xl">
          <DialogHeader>
            <span className="text-base font-semibold text-foreground">{assunto || '(sem assunto)'}</span>
          </DialogHeader>
          {/* `sandbox` vazio: sem scripts, sem formulários, sem navegação. O
              HTML aqui é do admin, mas o isolamento é de graça e o resultado é
              mais fiel ao cliente de e-mail, que também não roda script. */}
          <iframe
            title="Pré-visualização do e-mail"
            sandbox=""
            srcDoc={comExemplos(html)}
            className="min-h-0 w-full flex-1 rounded-lg border border-border bg-white"
          />
          <p className="text-[11.5px] text-muted-foreground">
            As variáveis aparecem preenchidas com exemplos. No envio, valem os dados reais.
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
