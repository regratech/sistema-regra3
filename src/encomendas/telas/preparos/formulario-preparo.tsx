import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ComponentProps, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { invalidarEstoque } from '@/encomendas/dados/consultas-da-producao';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { formatarReais, lerNumero } from '@/encomendas/dominio/dinheiro';
import { validarPreparo, type DadosDoPreparo, type Preparo, type PreparoComCusto } from '@/encomendas/dominio/estoque';
import { UNIDADES, type Unidade } from '@/encomendas/dominio/insumos';
import type { Receita } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { Dado } from '../estoque/estoque-comum';
import { mensagemDoErro, quantidadeComUnidade } from '../estoque/estoque-regras';
import { CampoDeFiltro } from '../pedidos/campo-de-filtro';
import { Janela, ListaDeErros, RodapeDaJanela } from '../producao/janela';
import { textoDoNumero } from '../producao/janela-texto';
import { ROTULO_DO_CUSTO } from './preparos-regras';

/** Um campo de formulário com o nome em cima (o `Campo` da origem sobre o Label e o Input do Regra+). */
function Campo({ rotulo, ...entrada }: { rotulo: string } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} {...entrada} />
    </div>
  );
}

interface PropsDoFormulario {
  inicial?: PreparoComCusto;
  preparos: readonly PreparoComCusto[];
  receitas: readonly Receita[];
  aoFechar(): void;
  aoSalvar(): void;
}

/**
 * Cadastro e edição de um preparo pronto. A receita é o que o produz: uma receita nova (insumos e outros preparos, com
 * rendimento) ou um preparo de uma receita da planilha. Sem receita, o preparo é independente. O custo vem das
 * produções, da receita ou, sem elas, do registrado aqui. O Estoque Mínimo saiu em 04/11/2026 junto com o "Precisa
 * produzir" (pedido da dona).
 */
export function JanelaDoPreparo({ inicial, preparos, receitas, aoFechar, aoSalvar }: PropsDoFormulario) {
  const consultas = useQueryClient();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [unidade, setUnidade] = useState<Unidade | ''>(inicial?.unidade ?? '');
  const [receitaId, setReceitaId] = useState(inicial?.receitaId ?? '');
  const [bloco, setBloco] = useState(inicial?.blocoDaReceita ?? 0);
  const [custo, setCusto] = useState(inicial ? textoDoNumero(inicial.custoUnitario) : '');
  const [armazenamento, setArmazenamento] = useState(inicial?.armazenamento ?? '');
  const [validade, setValidade] = useState(inicial?.validade ?? '');
  const [erros, setErros] = useState<string[]>([]);
  const salvar = useMutation({
    mutationFn: (dados: DadosDoPreparo) => chamarRepositorio<Preparo>('preparos', 'salvar', dados),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      aoSalvar();
    },
  });
  const blocos = receitas.find((r) => r.id === receitaId)?.blocos ?? [];
  const ordenadas = [...receitas].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const custoUnitario = custo.trim() === '' ? undefined : (lerNumero(custo) ?? Number.NaN);
    const dados: DadosDoPreparo = {
      ...(inicial ? { id: inicial.id } : {}),
      nome,
      unidade: unidade as Unidade,
      ...(receitaId ? { receitaId } : {}),
      ...(receitaId && blocos.length > 1 ? { blocoDaReceita: bloco } : {}),
      ...(custoUnitario !== undefined ? { custoUnitario } : {}),
      ...(validade.trim() ? { validade } : {}),
      ...(armazenamento.trim() ? { armazenamento } : {}),
    };
    const recusas = validarPreparo(dados, preparos).map((m) => emFrase(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDoErro(salvar.error, 'Não foi possível salvar o preparo.')] : [];
  return (
    <Janela titulo={inicial ? 'Editar preparo' : 'Novo preparo'} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <Campo rotulo="Nome" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <CampoDeFiltro
          rotulo="Unidade de controle"
          rotuloTodos="Escolha"
          valores={unidade ? [unidade] : []}
          onChange={(v) => setUnidade((v[0] as Unidade | undefined) ?? '')}
          opcoes={UNIDADES.map((u) => ({ value: u, label: u }))}
        />
        <CampoDeFiltro
          rotulo="Receita de origem (opcional)"
          rotuloTodos="Sem receita"
          valores={receitaId ? [receitaId] : []}
          onChange={(v) => {
            setReceitaId(v[0] ?? '');
            setBloco(0);
          }}
          opcoes={ordenadas.map((r) => ({ value: r.id, label: emFrase(r.titulo) }))}
        />
        {blocos.length > 1 && (
          <CampoDeFiltro
            rotulo="Preparo da receita"
            manterEscolha
            semOpcaoTodos
            rotuloTodos="Escolha"
            valores={[String(bloco)]}
            onChange={(v) => v[0] !== undefined && setBloco(Number(v[0]))}
            opcoes={blocos.map((b, i) => ({ value: String(i), label: emFrase(b.nome) }))}
          />
        )}
        {inicial?.custoCalculado && (
          <dl>
            <Dado rotulo={ROTULO_DO_CUSTO[inicial.origemDoCusto ?? 'receita']}>
              {formatarReais(inicial.custoAtual)} / {inicial.unidade}
            </Dado>
          </dl>
        )}
        <Campo rotulo="Custo registrado (R$)" inputMode="decimal" autoComplete="off" value={custo} onChange={(e) => setCusto(e.target.value)} />
        <Campo rotulo="Formato de armazenamento (opcional)" autoComplete="off" value={armazenamento} onChange={(e) => setArmazenamento(e.target.value)} />
        <Campo rotulo="Validade (opcional)" autoComplete="off" value={validade} onChange={(e) => setValidade(e.target.value)} />
        {inicial && (
          <dl>
            <Dado rotulo="Saldo em estoque">{quantidadeComUnidade(inicial.saldo, inicial.unidade)}</Dado>
          </dl>
        )}
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </Janela>
  );
}
