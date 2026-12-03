import { useState, type FormEvent } from 'react';
import InfoDica from '@/components/InfoDica';
import { mascararTelefone } from '@/encomendas/dominio/contas';
import { errosDaConta, MINIMO_DA_SENHA, type ContaDaEquipe, type DadosDaConta, type ErrosDaConta, type PerfilDaEquipe } from '@/encomendas/dominio/usuarios';
import { Campo } from '../configuracoes/campo';
import { Alerta } from '../pedidos/alerta';
import { RodapeDaJanela } from '../producao/janela';

/** O cadastro (ou a edição) de uma conta da Cozinha: nome, contato e o acesso (e-mail e senha). */
export function FormularioDaConta(props: {
  inicial?: ContaDaEquipe;
  outros: ContaDaEquipe[];
  salvando: boolean;
  erro?: string;
  aoSalvar(d: DadosDaConta): void;
  aoCancelar(): void;
}) {
  const { inicial, outros, salvando, erro, aoSalvar, aoCancelar } = props;
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [contato, setContato] = useState(inicial?.contato ?? '');
  const [login, setLogin] = useState(inicial?.login ?? '');
  // os acessos novos daqui são da Cozinha; a conta que já existe fica com o perfil dela
  const perfil: PerfilDaEquipe = inicial?.perfil ?? 'cozinha';
  const [senha, setSenha] = useState('');
  const [erros, setErros] = useState<ErrosDaConta>({});

  function enviar(e: FormEvent) {
    e.preventDefault();
    const dados: DadosDaConta = { ...(inicial && { id: inicial.id }), nome, contato, login, perfil, ...(senha && { senha }) };
    const novos = errosDaConta(dados, outros);
    setErros(novos);
    if (Object.keys(novos).length === 0) aoSalvar(dados);
  }

  return (
    <form onSubmit={enviar} noValidate className="grid grid-cols-1 gap-4 px-6 pt-4">
      <Campo rotulo="Nome" value={nome} erro={erros.nome} autoComplete="off" onChange={(e) => setNome(e.target.value)} />
      <Campo
        rotulo="Contato"
        value={contato}
        erro={erros.contato}
        type="tel"
        inputMode="tel"
        className="tabular-nums"
        placeholder="(11) 91234-5678"
        autoComplete="off"
        onChange={(e) => setContato(mascararTelefone(e.target.value))}
      />
      <div className="relative">
        <Campo rotulo="E-mail" type="email" value={login} erro={erros.login} autoCapitalize="none" autoComplete="off" onChange={(e) => setLogin(e.target.value)} />
        <InfoDica rotulo="Sobre: E-mail" className="absolute right-0 top-0">
          O e-mail e a senha abaixo são o acesso desta pessoa à tela dela.
        </InfoDica>
      </div>
      <Campo
        rotulo={inicial ? 'Nova senha' : 'Senha'}
        type="password"
        value={senha}
        erro={erros.senha}
        autoComplete="new-password"
        placeholder={inicial ? 'Em branco, a senha continua a mesma' : `Pelo menos ${MINIMO_DA_SENHA} caracteres`}
        onChange={(e) => setSenha(e.target.value)}
      />
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      <RodapeDaJanela aoCancelar={aoCancelar} acao="Salvar" ocupado={salvando} />
    </form>
  );
}
