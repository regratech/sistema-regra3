import { Plus, Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useUsuarios } from '@/encomendas/dados/consultas-das-configuracoes';
import { mascararTelefone } from '@/encomendas/dominio/contas';
import {
  errosDoEntregador,
  MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR,
  MAXIMO_DE_TELEFONES_DO_ENTREGADOR,
  NOME_DO_TIPO_DE_VEICULO,
  NOME_DO_VINCULO,
  temErros,
  TIPOS_DE_VEICULO,
  VINCULOS,
  type DadosDoEntregador,
  type EntregadorNaTela,
  type ErrosDoEntregador,
  type TipoDeVeiculo,
  type VinculoDoEntregador,
} from '@/encomendas/dominio/entregadores';
import { MINIMO_DA_SENHA } from '@/encomendas/dominio/usuarios';
import { Campo } from '../configuracoes/campo';
import { SOBRETITULO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { CampoDeFiltro } from '../pedidos/campo-de-filtro';
import { RodapeDaJanela } from '../producao/janela';

/** "Telefone principal", "Telefone 2", "Telefone 3"… */
const rotuloDoTelefone = (i: number) => (i === 0 ? 'Telefone principal' : `Telefone ${i + 1}`);

/**
 * O cadastro (ou a edição) de um entregador: os dados dele e, embaixo, o acesso à tela do entregador. `novoAcesso`
 * ("Novo acesso › Entregador"): o e-mail e a senha são obrigatórios. `focarSenha`: aberto pelo "Redefinir senha", o
 * cursor já fica na senha nova.
 */
export function FormularioDoEntregador(props: {
  inicial?: EntregadorNaTela;
  salvando: boolean;
  erro?: string;
  novoAcesso?: boolean;
  focarSenha?: boolean;
  aoSalvar(d: DadosDoEntregador): void;
  aoCancelar(): void;
}) {
  const { inicial, salvando, erro, novoAcesso = false, focarSenha = false, aoSalvar, aoCancelar } = props;
  const idDosDados = useId();
  const idDoAcesso = useId();
  const contas = useUsuarios();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [telefones, setTelefones] = useState<string[]>(inicial?.telefones.length ? inicial.telefones : ['']);
  const [vinculo, setVinculo] = useState<VinculoDoEntregador>(inicial?.vinculo ?? 'buffet');
  const [tipo, setTipo] = useState<TipoDeVeiculo | ''>(inicial?.tipoDeVeiculo ?? '');
  const [observacoes, setObservacoes] = useState(inicial?.observacoes ?? '');
  const [login, setLogin] = useState(inicial?.login ?? '');
  const [senha, setSenha] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [erros, setErros] = useState<ErrosDoEntregador>({});
  const temAcesso = !!inicial?.contaId;

  function enviar(e: FormEvent) {
    e.preventDefault();
    const dados: DadosDoEntregador = {
      ...(inicial && { id: inicial.id }),
      nome: nome.trim(),
      telefones,
      vinculo,
      tipoDeVeiculo: tipo,
      observacoes: observacoes.trim(),
      login: login.trim(),
      ...(senha && { senha }),
      ...(!inicial && { ativo }),
    };
    const novos = errosDoEntregador(dados, contas.data ?? [], inicial?.contaId, novoAcesso);
    setErros(novos);
    if (!temErros(novos)) aoSalvar(dados);
  }

  function mudarTelefones(lista: string[]) {
    setTelefones(lista);
    setErros((e) => ({ ...e, telefones: undefined, porTelefone: undefined }));
  }

  return (
    <form onSubmit={enviar} noValidate className="grid grid-cols-1 gap-5 px-6 pt-4">
      <div role="group" aria-labelledby={idDosDados} className="grid min-w-0 grid-cols-1 gap-4">
        <p id={idDosDados} className={SOBRETITULO}>
          Dados do entregador
        </p>
        <Campo rotulo="Nome" value={nome} erro={erros.nome} autoComplete="off" onChange={(e) => setNome(e.target.value)} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <CampoDeFiltro
            rotulo="Da loja ou particular"
            rotuloTodos="Da loja ou particular"
            semOpcaoTodos
            manterEscolha
            valores={[vinculo]}
            onChange={(v) => v[0] && setVinculo(v[0] as VinculoDoEntregador)}
            opcoes={VINCULOS.map((v) => ({ value: v, label: NOME_DO_VINCULO[v] }))}
          />
          <CampoDeFiltro
            rotulo="Veículo de costume"
            rotuloTodos="Moto ou carro"
            manterEscolha
            valores={tipo ? [tipo] : []}
            onChange={(v) => setTipo((v[0] as TipoDeVeiculo | undefined) ?? '')}
            opcoes={TIPOS_DE_VEICULO.map((t) => ({ value: t, label: NOME_DO_TIPO_DE_VEICULO[t] }))}
          />
        </div>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {telefones.map((telefone, i) => (
            <li key={i} className="flex min-w-0 items-start gap-2">
              <div className="min-w-0 flex-1">
                <Campo
                  rotulo={rotuloDoTelefone(i)}
                  type="tel"
                  inputMode="tel"
                  className="tabular-nums"
                  placeholder="(11) 91234-5678"
                  autoComplete="off"
                  value={telefone}
                  erro={erros.porTelefone?.[i] ?? (i === 0 ? erros.telefones : undefined)}
                  onChange={(e) => mudarTelefones(telefones.map((t, j) => (j === i ? mascararTelefone(e.target.value) : t)))}
                />
              </div>
              {telefones.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  // na altura do campo, embaixo do rótulo
                  className="mt-[1.875rem] shrink-0"
                  aria-label={`Remover o ${rotuloDoTelefone(i)}`}
                  title="Remover"
                  onClick={() => mudarTelefones(telefones.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {telefones.length < MAXIMO_DE_TELEFONES_DO_ENTREGADOR && (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => mudarTelefones([...telefones, ''])}>
            <Plus aria-hidden />
            Adicionar telefone
          </Button>
        )}
        <Campo
          rotulo="Observações (opcional)"
          value={observacoes}
          erro={erros.observacoes}
          maxLength={MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR}
          placeholder="Ex.: só à tarde, conhece a zona sul"
          onChange={(e) => setObservacoes(e.target.value)}
        />
      </div>

      <div role="group" aria-labelledby={idDoAcesso} className="grid min-w-0 grid-cols-1 gap-4 rounded-lg border border-border/80 bg-muted/30 p-4">
        <div className="flex items-center gap-1.5">
          <p id={idDoAcesso} className={SOBRETITULO}>
            Acesso à tela do entregador
          </p>
          <InfoDica rotulo="Sobre: Acesso à tela do entregador">
            {temAcesso
              ? 'Com este e-mail e a senha, a pessoa vê as próprias entregas. Senha em branco continua a mesma.'
              : novoAcesso
                ? 'Com este e-mail e a senha, a pessoa entra e vê as próprias entregas no celular.'
                : 'Opcional. Preencha para a pessoa ver as próprias entregas no celular.'}
          </InfoDica>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo rotulo="E-mail" type="email" value={login} erro={erros.login} autoCapitalize="none" autoComplete="off" onChange={(e) => setLogin(e.target.value)} />
          <Campo
            rotulo={temAcesso ? 'Nova senha' : 'Senha'}
            type="password"
            autoFocus={focarSenha}
            value={senha}
            erro={erros.senha}
            autoComplete="new-password"
            placeholder={temAcesso ? 'Em branco, a senha continua a mesma' : `Pelo menos ${MINIMO_DA_SENHA} caracteres`}
            onChange={(e) => setSenha(e.target.value)}
          />
        </div>
      </div>

      {!inicial && (
        <label className="inline-flex w-fit cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={ativo} onCheckedChange={(v) => setAtivo(v === true)} />
          Ativo (pode receber entregas e entrar)
        </label>
      )}

      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <RodapeDaJanela aoCancelar={aoCancelar} acao="Salvar" ocupado={salvando} />
    </form>
  );
}
