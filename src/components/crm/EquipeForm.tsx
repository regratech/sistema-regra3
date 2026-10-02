// Cadastro/edição de uma pessoa da equipe de evento.
//
// É o cadastro de quem trabalha na festa e quase nunca tem login: garçom,
// bartender, copeiro. Formulário curto de propósito, numa tela só: o cadastro
// costuma ser feito no meio da correria de montar a escala, e um formulário
// com abas faria o buffet deixar a pessoa de fora.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AreaTexto, Campo, Grade, ListaChips, Secao, Texto } from './Campos';
import TelefoneInput from '@/components/TelefoneInput';
import CampoDinheiro from '@/components/CampoDinheiro';
import { useCrm } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { salvarPessoaEquipe } from '@/lib/crm-store';
import { invalidarPessoas } from '@/lib/cadastro-sync';
import { FUNCOES_EQUIPE, funcoesLimpas, telefoneValidoOuVazio, type PessoaEquipe } from '@/lib/crm';

type FormState = Partial<PessoaEquipe> & { nome: string; funcoes: string[]; ativo: boolean };

const vazio = (): FormState => ({ nome: '', funcoes: [], ativo: true });

export default function EquipeForm({
  aberto, onFechar, pessoa,
}: {
  aberto: boolean;
  onFechar: () => void;
  pessoa?: PessoaEquipe | null;
}) {
  const qc = useQueryClient();
  const { empresaId } = useCrm();
  const { empresaAlvo } = useEscopo();
  const [f, setF] = useState<FormState>(vazio());
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setF(pessoa ? { ...pessoa, funcoes: pessoa.funcoes ?? [], ativo: pessoa.ativo } : vazio());
  }, [aberto, pessoa]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  // Ao editar, grava na empresa DO REGISTRO — nunca na de quem está mexendo.
  const empresaDoRegistro = pessoa?.empresa_id ?? empresaAlvo ?? empresaId;

  async function salvar() {
    if (!empresaDoRegistro) return;
    if (!f.nome.trim()) { toast.error('Informe o nome.'); return; }
    // Mesma regra de telefone do resto do sistema: país + DDD + número.
    if (!telefoneValidoOuVazio(f.telefone)) {
      toast.error('O telefone não é um número válido.', { description: 'Confira o DDD e o número.' });
      return;
    }

    setSalvando(true);
    try {
      await salvarPessoaEquipe({
        ...f,
        empresa_id: empresaDoRegistro,
        nome: f.nome.trim(),
        sobrenome: f.sobrenome?.trim() || null,
        // O telefone já chega em E.164 do próprio campo.
        telefone: f.telefone || null,
        email: f.email?.trim() || null,
        // "garcom" digitado à mão vira "Garçom": é o que faz o filtro por
        // função achar a pessoa depois.
        funcoes: funcoesLimpas(f.funcoes),
        // Zero vale como "não informado": é o que o campo mostra ao perder o
        // foco, e gravar 0 deixava "R$ 0,00" na lista sem jeito de apagar.
        diaria: f.diaria || null,
        observacoes: f.observacoes?.trim() || null,
        ativo: f.ativo,
      });
      // A lista da equipe (['crm', 'equipe']) e as outras telas de pessoas.
      invalidarPessoas(qc);
      toast.success(pessoa ? 'Cadastro atualizado.' : 'Pessoa cadastrada.');
      onFechar();
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{pessoa ? 'Editar pessoa da equipe' : 'Nova pessoa da equipe'}</DialogTitle>
        </DialogHeader>

        <Secao>
          <Grade>
            <Campo label="Nome *">
              <Texto value={f.nome} autoFocus onChange={(e) => set('nome', e.target.value)} />
            </Campo>
            <Campo label="Sobrenome">
              <Texto value={f.sobrenome ?? ''} onChange={(e) => set('sobrenome', e.target.value)} />
            </Campo>
            <Campo label="Telefone" dica="Com DDD. É por ele que a escala é combinada no WhatsApp." className="col-span-2">
              <TelefoneInput value={f.telefone ?? ''} onChange={(v) => set('telefone', v)} />
            </Campo>
            <Campo label="E-mail" className="col-span-2">
              <Texto type="email" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} />
            </Campo>
            <Campo
              label="O que faz"
              dica="Pode marcar mais de uma: a mesma pessoa é bartender num evento e garçom no outro. Dá para digitar uma função que não esteja na lista."
              className="col-span-2"
            >
              <ListaChips
                itens={f.funcoes}
                onChange={(v) => set('funcoes', v)}
                sugestoes={FUNCOES_EQUIPE}
                placeholder="Ex.: Garçom"
              />
            </Campo>
            <Campo label="Valor da diária" dica="Quanto a pessoa recebe por evento">
              <CampoDinheiro
                valor={f.diaria ?? 0}
                onChange={(v) => set('diaria', v)}
                onVaziar={() => set('diaria', null)}
              />
            </Campo>
            <div className="flex items-center justify-between self-end rounded-lg border border-border px-3 py-2.5">
              <span className="text-[13.5px] text-foreground">Ativo</span>
              <Switch checked={f.ativo} onCheckedChange={(v) => set('ativo', v)} />
            </div>
            <Campo label="Observações" dica="Disponibilidade, preferências, o que deu certo ou errado no último evento" className="col-span-2">
              <AreaTexto value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} />
            </Campo>
          </Grade>
        </Secao>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
