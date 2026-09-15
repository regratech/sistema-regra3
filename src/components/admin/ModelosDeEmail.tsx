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
//
// É a subaba "Modelos" de Configurações, E-mails (EmailsAba). O título da tela
// mora no cabeçalho do sistema e o nome da subaba já diz o que é, por isso
// aqui não há título próprio: a explicação ficou no "i" ao lado do seletor.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Eye, RotateCcw, Save, ChevronDown, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import {
  Dialog, DialogContent, DialogHeader,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  listarModelos, salvarModelo, htmlVigente, comExemplos, HTML_DE_FABRICA, variaveisDoModelo,
  foiEditado,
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
   * Salvar só acende quando algo mudou.
   *
   * Antes ele ficava aceso também no modelo nunca salvo, porque o envio lia só
   * o banco e recusava o modelo vazio. Desde o gancho de envio do Auth (14/09/2026)
   * as Edge Functions usam a cópia de fábrica quando o banco está vazio, então
   * não existe mais "publicar" um modelo: o padrão já sai como está.
   */
  const podeSalvar = mudou;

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
      toast.success('Modelo salvo. Os próximos envios já saem com esta versão.');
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
      {/* Dropdown em vez de uma faixa de botões: são cinco nomes compridos, que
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
                    Não salvo
                  </span>
                )}
                {!rascunhos[m.chave] && foiEditado(m) && (
                  <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10.5px] font-semibold text-muted-foreground">
                    Editado
                  </span>
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* O recado do gancho mora aqui, e não num texto solto: é a pergunta
            que o admin faz ao editar ("isto muda o que sai?"), e a resposta
            depende de uma chave que só existe no painel do Supabase. */}
        {/* A descrição do modelo aberto também mora aqui: antes era um
            parágrafo solto embaixo do seletor, contra o padrão do "i". */}
        <InfoDica rotulo="Sobre os modelos de e-mail">
          {atual?.descricao && (
            <>
              <strong>{atual.nome}</strong>: {atual.descricao}
              <br /><br />
            </>
          )}
          O que a pessoa recebe do sistema. Edite o HTML e use
          <strong> Visualizar</strong> para ver o resultado antes de salvar.
          As variáveis entre chaves são trocadas na hora do envio. O modelo
          que nunca foi salvo sai com o texto padrão.
          <br /><br />
          <strong>Com o gancho de envio do Supabase Auth ligado, são estes modelos que saem de verdade</strong>:
          convite de usuário, esqueci minha senha, reenvio pelo envelope, Meus dados e troca de e-mail.
          Até o gancho ser ligado no painel do Supabase, o convite e a recuperação de senha ainda saem
          dos modelos de lá. O aviãozinho da lista de clientes já sai daqui.
          <br /><br />
          Cada envio fica registrado na subaba Enviados.
        </InfoDica>

        {mudou && (
          <span className="text-[12px] text-amber-700 dark:text-amber-400">
            Alterações não salvas.
          </span>
        )}
      </div>

      {atual && (
        <>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Assunto</label>
            <Input value={assunto} onChange={(e) => editar({ assunto: e.target.value })} maxLength={160} />
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-muted-foreground">HTML</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {variaveisDoModelo(atual.chave).map((v) => (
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
        {/* Sem foco automático, como no detalhe da subaba Enviados: o primeiro
            focável passou a ser o "i" do título, e o anel de foco nele ao abrir
            parecia um aviso aceso. */}
        <DialogContent
          className="glass-strong flex h-[86dvh] flex-col sm:max-w-3xl"
          onOpenAutoFocus={(ev) => ev.preventDefault()}
        >
          {/* Título de diálogo de verdade (o Radix avisa quando falta um) e o
              recado dos exemplos no "i", em vez da linha solta que ficava
              embaixo da pré-visualização. `whitespace-normal` porque o
              DialogTitle trunca, e o assunto comprido passava por cima do "i". */}
          <DialogHeader>
            <TituloComDica
              className="pr-6 text-base font-semibold leading-snug text-foreground"
              dica="As variáveis aparecem preenchidas com exemplos. No envio, valem os dados reais."
            >
              <span className="min-w-0 whitespace-normal break-words">{assunto || '(Sem assunto)'}</span>
            </TituloComDica>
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
        </DialogContent>
      </Dialog>
    </div>
  );
}
