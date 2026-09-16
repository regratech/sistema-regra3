// Configurações, E-mails, Comunicados: a lista das mensagens prontas que o admin
// escreve para mandar a um grupo de acesso.
//
// Comunicado não se apaga, se ARQUIVA: o lote de envio guarda a cópia do texto,
// mas o nome na auditoria e a volta de uma mensagem sazonal ("matrículas
// abertas") dependem de o comunicado continuar existindo. Arquivado some da
// escolha do "Enviar e-mail" do grupo e fica escondido aqui pelo filtro.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, ArchiveRestore, Loader2, Megaphone, Plus } from 'lucide-react';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica from '@/components/InfoDica';
import ComunicadoEditorDialog from '@/components/admin/ComunicadoEditorDialog';
import { Button } from '@/components/ui/button';
import { dataHoraDeBrasilia } from '@/lib/email-auditoria';
import {
  CHAVE_COMUNICADOS, arquivarComunicado, desarquivarComunicado, listarComunicados, mensagemDeErroDoEnvio,
  type Comunicado,
} from '@/lib/email-grupo';

type Mostrar = '' | 'em_uso' | 'arquivados';

const SEM_COMUNICADOS: Comunicado[] = [];

/** Espaço que não quebra linha. Por código, porque o caractere cru some a olho nu e o eslint recusa. */
const NBSP = String.fromCharCode(160);

export default function ComunicadosLista() {
  const qc = useQueryClient();
  // Lê TODOS (arquivados inclusive) e filtra aqui: a lista é curta (dezenas)
  // e o filtro troca sem ir ao banco. A chave fica debaixo de CHAVE_COMUNICADOS
  // para o Salvar e o Arquivar invalidarem também a lista do "Enviar e-mail".
  const { data: comunicados = SEM_COMUNICADOS, isLoading, isError, error } = useQuery({
    queryKey: [...CHAVE_COMUNICADOS, 'com-arquivados'],
    queryFn: () => listarComunicados(true),
    retry: false,
  });

  const [mostrar, setMostrar] = useState<Mostrar>('em_uso');
  /** O comunicado no editor: 'novo', um existente ou nenhum. */
  const [editando, setEditando] = useState<Comunicado | 'novo' | null>(null);
  const [arquivando, setArquivando] = useState<string | null>(null);

  const visiveis = useMemo(() => comunicados.filter((c) =>
    mostrar === 'em_uso' ? !c.arquivado_em : mostrar === 'arquivados' ? !!c.arquivado_em : true), [comunicados, mostrar]);
  const arquivadosEscondidos = mostrar === 'em_uso' ? comunicados.filter((c) => c.arquivado_em).length : 0;

  const alternarArquivo = async (c: Comunicado) => {
    if (arquivando) return;
    setArquivando(c.id);
    try {
      if (c.arquivado_em) await desarquivarComunicado(c.id);
      else await arquivarComunicado(c.id);
      toast.success(c.arquivado_em ? 'Comunicado de volta à lista' : 'Comunicado arquivado', {
        description: c.arquivado_em ? undefined : 'Ele não aparece mais na escolha do envio para grupos.',
      });
    } catch (e) {
      toast.error(mensagemDeErroDoEnvio(e));
    } finally {
      setArquivando(null);
      qc.invalidateQueries({ queryKey: CHAVE_COMUNICADOS });
    }
  };

  return (
    <section className="glass-strong flex flex-col gap-3 rounded-2xl p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="flex items-center gap-1.5 text-base font-semibold text-foreground">
            Comunicados
            <InfoDica rotulo="Sobre os comunicados">
              Mensagens prontas para mandar a um grupo de acesso: na lista de usuários do grupo, em Configurações,
              Grupos de acesso, escolha Enviar e-mail. Cada comunicado sai na moldura dos e-mails do sistema, com
              o nome de cada pessoa.
              <br /><br />
              Arquivar tira o comunicado da escolha do envio sem apagar nada. Os envios já criados guardam a
              cópia do texto e não mudam.
            </InfoDica>
          </h2>
        </div>
        <Button size="sm" className="h-9 gap-1.5" onClick={() => setEditando('novo')}>
          <Plus className="h-4 w-4" /> Novo
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
        <FiltroDropdown
          opcoes={[
            { value: 'em_uso', label: 'Em uso' },
            { value: 'arquivados', label: 'Arquivados' },
          ]}
          valores={mostrar ? [mostrar] : []}
          onChange={(v) => setMostrar((v.slice(-1)[0] ?? '') as Mostrar)}
          rotuloTodos="Todos os comunicados"
          rotuloTodosCurto="Todos"
          title="Mostrar os comunicados em uso, os arquivados ou todos"
          className="sm:w-52"
        />
        {/* No celular a contagem fica na meia coluna do grid e "12 comunicados · 10
            arquivados" não cabe: quebra linha, mas só em volta do ponto, porque o
            espaço fixo (NBSP) segura número e palavra juntos. */}
        {!!comunicados.length && (
          <span className="min-w-0 self-center text-right text-[12.5px] tabular-nums text-muted-foreground sm:ml-auto sm:whitespace-nowrap">
            {visiveis.length === 1 ? `1${NBSP}comunicado` : `${visiveis.length}${NBSP}comunicados`}
            {arquivadosEscondidos > 0 && ` · ${arquivadosEscondidos}${NBSP}${arquivadosEscondidos === 1 ? 'arquivado' : 'arquivados'}`}
          </span>
        )}
      </div>

      {isLoading && (
        <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
        </p>
      )}
      {isError && (
        <p className="rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[13px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
          {mensagemDeErroDoEnvio(error)}
        </p>
      )}
      {!isLoading && !isError && !visiveis.length && (
        <p className="py-4 text-sm text-muted-foreground">
          {!comunicados.length
            ? 'Nenhum comunicado ainda.'
            : mostrar === 'arquivados'
              ? 'Nenhum comunicado arquivado.'
              : 'Nenhum comunicado em uso.'}
        </p>
      )}

      {!!visiveis.length && (
        <ul className="rounded-xl border border-border">
          {visiveis.map((c) => (
            <li key={c.id}
              className="flex items-start gap-2 border-b border-border/60 px-3 py-2.5 last:border-0">
              {/* A linha inteira abre o editor; o arquivar fica fora do botão
                  para um clique nele não abrir o comunicado junto. */}
              <button
                type="button"
                onClick={() => setEditando(c)}
                title="Editar o comunicado"
                className="min-w-0 flex-1 space-y-0.5 rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="min-w-0 text-[13.5px] font-medium text-foreground [overflow-wrap:anywhere]">{c.nome}</span>
                  {c.arquivado_em && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                      Arquivado
                    </span>
                  )}
                  {!c.com_botao && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                      Sem botão
                    </span>
                  )}
                </span>
                <span className="block text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">{c.assunto}</span>
                <span className="block text-[11.5px] tabular-nums text-muted-foreground">
                  Atualizado em {dataHoraDeBrasilia(c.atualizado_em)}
                </span>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 shrink-0 gap-1.5 px-2 text-[12.5px] text-muted-foreground"
                disabled={arquivando === c.id}
                onClick={() => alternarArquivo(c)}
                aria-label={c.arquivado_em ? `Desarquivar ${c.nome}` : `Arquivar ${c.nome}`}
                title={c.arquivado_em ? 'Devolver à lista de comunicados em uso' : 'Arquivar: sai da escolha do envio para grupos'}
              >
                {arquivando === c.id
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : c.arquivado_em ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                {/* No celular só o ícone: o nome e o assunto precisam da largura. */}
                <span className="hidden sm:inline">{c.arquivado_em ? 'Desarquivar' : 'Arquivar'}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}

      {/* Monta só aberto, com chave por comunicado: cada abertura começa do
          gravado, sem sobra do rascunho de outro. */}
      {editando && (
        <ComunicadoEditorDialog
          key={editando === 'novo' ? 'novo' : editando.id}
          comunicado={editando === 'novo' ? null : editando}
          onFechar={() => setEditando(null)}
        />
      )}
    </section>
  );
}
