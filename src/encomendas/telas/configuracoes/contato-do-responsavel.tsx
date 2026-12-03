import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PhoneCall, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useContatoDoBuffet } from '@/encomendas/dados/consultas-das-configuracoes';
import { chamarRepositorio, chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { MAXIMO_DE_TELEFONES_DO_BUFFET, type ContatoDoBuffet } from '@/encomendas/dominio/atribuicao';
import { mascararTelefone } from '@/encomendas/dominio/contas';
import { Alerta } from '../pedidos/alerta';
import { Campo } from './campo';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { usePodeGravar } from './secao-regras';

/** "Telefone principal", "Telefone reserva 1", "Telefone reserva 2"… */
const rotuloDoTelefone = (i: number) => (i === 0 ? 'Telefone principal' : `Telefone reserva ${i}`);
const digitos = (t: string) => t.replace(/\D/g, '').length;

/**
 * O contato do responsável pela loja, que o entregador vê para chamar quando não encontra o cliente. Aceita mais de um
 * telefone: o primeiro é o principal e os outros, reserva (a ordem fica). Tem o próprio Salvar e fica guardado à parte
 * (não mexe na configuração). Vazio: a tela do entregador avisa que o contato não está configurado.
 */
export function SecaoContatoDoResponsavel() {
  const consultas = useQueryClient();
  const atual = useContatoDoBuffet();
  const pode = usePodeGravar();
  const [nome, setNome] = useState('');
  const [telefones, setTelefones] = useState<string[]>(['']);
  const [erros, setErros] = useState<{ nome?: string; telefones?: (string | undefined)[] }>({});
  const [salvo, setSalvo] = useState(false);
  // `null` é um contato lido e ainda não configurado; sem leitura, salvar apagaria o guardado
  const semLeitura = atual.data === undefined;

  // vem do que está guardado uma vez só: uma releitura não apaga o que está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (atual.data === undefined || carregado.current) return;
    carregado.current = true;
    setNome(atual.data?.nome ?? '');
    setTelefones(atual.data?.telefones.length ? atual.data.telefones : ['']);
  }, [atual.data]);

  const salvar = useMutation({
    mutationFn: (contato: ContatoDoBuffet) => chamarRepositorio<void>('contatoDoBuffet', 'salvar', contato),
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: chavesDasEncomendas.contatoDoBuffet });
    },
  });

  function mudar(lista: string[]) {
    setTelefones(lista);
    setErros({});
    setSalvo(false);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // um telefone de reserva em branco não conta; o principal em branco, só se tudo estiver vazio
    const preenchidos = telefones.filter((t, i) => i === 0 || digitos(t) > 0);
    const vazio = !nome.trim() && preenchidos.every((t) => digitos(t) === 0);
    const novos = vazio
      ? {}
      : {
          nome: nome.trim() ? undefined : 'Informe o nome.',
          telefones: preenchidos.map((t) => ([10, 11].includes(digitos(t)) ? undefined : 'Telefone com DDD.')),
        };
    if (preenchidos.length !== telefones.length) setTelefones(preenchidos);
    setErros(novos);
    if (novos.nome || novos.telefones?.some(Boolean)) return;
    salvar.mutate({ nome: nome.trim(), telefones: vazio ? [] : preenchidos });
  }

  return (
    <SecaoDeConfiguracao titulo="Contato do responsável pela loja" icone={PhoneCall}>
      {(id) => (
        <form onSubmit={enviar} noValidate aria-labelledby={id}>
          <CorpoDaSecao>
            {atual.isError && <Alerta className="mb-0">Não foi possível carregar o contato.</Alerta>}
            <div className="min-w-0 sm:max-w-[calc(50%-0.5rem)]">
              <Campo
                rotulo="Nome do responsável"
                value={nome}
                erro={erros.nome}
                disabled={semLeitura}
                onChange={(e) => {
                  setNome(e.target.value);
                  setSalvo(false);
                }}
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
                      value={telefone}
                      erro={erros.telefones?.[i]}
                      disabled={semLeitura}
                      onChange={(e) => mudar(telefones.map((t, j) => (j === i ? mascararTelefone(e.target.value) : t)))}
                    />
                  </div>
                  {pode && telefones.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-[1.875rem] shrink-0"
                      aria-label={`Remover o ${rotuloDoTelefone(i)}`}
                      title="Remover"
                      onClick={() => mudar(telefones.filter((_, j) => j !== i))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {pode && telefones.length < MAXIMO_DE_TELEFONES_DO_BUFFET && (
              <div>
                <Button type="button" variant="outline" size="sm" disabled={semLeitura} onClick={() => mudar([...telefones, ''])}>
                  <Plus aria-hidden />
                  Adicionar telefone
                </Button>
              </div>
            )}
            {salvar.isError && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar contato" textoSalvo="Contato salvo" salvo={salvo} desabilitado={salvar.isPending || semLeitura} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
