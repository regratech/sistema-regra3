import { useQueryClient } from '@tanstack/react-query';
import { Store } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ErroDasEncomendas, useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { linkDoNome, salvarNomeDaLoja } from '@/encomendas/dados/consultas-das-configuracoes';
import { relerALojaRenomeada } from '@/encomendas/dados/loja-renomeada';
import { ehLojaRegra3 } from '../produtos/produtos-regras';
import { Campo } from './campo';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { useConfiguracaoDoCartao } from './usar-configuracao-da-pagina';

/** A confirmação antes de salvar um nome que muda o link (o endereço novo, mostrado sem o `https://`). */
const textoDoLinkNovo = (endereco: string) => `O link da vitrine vai mudar para ${endereco.replace(/^https?:\/\//, '')}. O link antigo para de abrir na hora.`;

const limpar = (nome: string) => nome.replace(/\s+/g, ' ').trim();

/** O servidor recusou e nada foi gravado; sem conexão (a resposta pode ter se perdido) e o erro interno não dizem isso. */
const foiRecusa = (falha: unknown): falha is ErroDasEncomendas => falha instanceof ErroDasEncomendas && falha.status >= 400 && falha.status < 500;

/** A recusa do servidor como veio; o resto, a frase dos outros cartões. */
const textoDaFalha = (falha: unknown) => (foiRecusa(falha) ? falha.message : 'Não foi possível salvar.');

/**
 * Mudar nome da loja (pedido da dona de 09/11/2026): o nome oficial (o do cadastro, o que as telas mostram). O link da
 * vitrine muda junto (a mesma regra da criação): a tela pede confirmação mostrando o link novo; salvo, a loja é relida e
 * tudo passa a usar o link novo, sem recarregar. Fora da loja Regra 3 (o nome dela é sempre "Regra 3").
 */
export function SecaoNomeDaLoja() {
  const consultas = useQueryClient();
  const entrada = useEntradaNasEncomendas();
  const lojaId = entrada.data?.loja?.id;
  const atual = useConfiguracaoDoCartao();
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  /** O nome e o link novo (o endereço inteiro) esperando a confirmação. */
  const [aConfirmar, setAConfirmar] = useState<{ nome: string; endereco: string; lojaId: string }>();
  const [ocupado, setOcupado] = useState(false);

  // vem do que está guardado uma vez só: salvar outra parte não apaga o que está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setNome(atual.data.nomeOficial ?? '');
  }, [atual.data]);

  if (!lojaId || ehLojaRegra3(lojaId)) return null;

  async function fazer(acao: () => Promise<void>) {
    setOcupado(true);
    try {
      await acao();
    } catch (falha) {
      setErro(textoDaFalha(falha));
    } finally {
      setOcupado(false);
    }
  }

  /** `daLoja`: a loja em que o nome foi conferido. A conta pode ter passado a outra (em outra aba): não muda o nome dela. */
  async function salvarONome(novo: string, daLoja: string, endereco?: string) {
    const { data } = await entrada.refetch({ throwOnError: true });
    if (data?.loja?.id !== daLoja) throw new Error('a conta é de outra loja');
    try {
      await salvarNomeDaLoja(novo);
    } catch (falha) {
      // o link pode ter mudado mesmo assim (a resposta se perdeu, ou o servidor falhou depois de mudá-lo)
      if (!foiRecusa(falha)) await relerALojaRenomeada(consultas);
      throw falha;
    }
    await relerALojaRenomeada(consultas, { nome: novo, endereco });
    // o nome como foi guardado, se o campo não mudou enquanto salvava
    setNome((n) => (limpar(n) === novo ? novo : n));
    setSalvo(true);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!lojaId) return;
    setSalvo(false);
    setErro(undefined);
    const novo = limpar(nome);
    void fazer(async () => {
      const link = await linkDoNome(novo);
      if (link.erro) setErro(link.erro);
      else if (link.muda && link.endereco) setAConfirmar({ nome: novo, endereco: link.endereco, lojaId });
      else await salvarONome(novo, lojaId);
    });
  }

  return (
    <SecaoDeConfiguracao titulo="Mudar nome da loja" icone={Store}>
      {(id) => (
        <form onSubmit={enviar} noValidate aria-labelledby={id}>
          <CorpoDaSecao>
            <Campo
              rotulo="Nome da loja"
              maxLength={80}
              value={nome}
              onChange={(e) => {
                setNome(e.target.value);
                setErro(undefined);
                setSalvo(false);
              }}
              erro={erro}
            />
            <Dialog open={!!aConfirmar} onOpenChange={(aberta) => !aberta && !ocupado && setAConfirmar(undefined)}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Nome da loja</DialogTitle>
                  <DialogDescription className="break-words">{aConfirmar && textoDoLinkNovo(aConfirmar.endereco)}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setAConfirmar(undefined)} disabled={ocupado}>
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    disabled={ocupado}
                    onClick={() => aConfirmar && void fazer(() => salvarONome(aConfirmar.nome, aConfirmar.lojaId, aConfirmar.endereco).finally(() => setAConfirmar(undefined)))}
                  >
                    Salvar
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar nome" salvo={salvo} desabilitado={ocupado || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
