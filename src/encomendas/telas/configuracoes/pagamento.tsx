import { Wallet } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { mascararTelefone } from '@/encomendas/dominio/contas';
import { linkDoWhatsApp } from '@/encomendas/dominio/pagamentos';
import { Alerta } from '../pedidos/alerta';
import { useSalvarConfiguracao } from '../produtos/usar-salvar-configuracao';
import { Campo } from './campo';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { useConfiguracaoDoCartao } from './usar-configuracao-da-pagina';

/**
 * Pagamento: o titular, a chave PIX e o WhatsApp que o cliente vê. O "Titular do PIX" é só uma informação de pagamento, o
 * nome de quem recebe o PIX (decisão da dona de 09/11/2026): nunca muda o nome da loja nem o link da vitrine (isso é o
 * cartão "Mudar nome da loja").
 */
export function SecaoPagamento() {
  const atual = useConfiguracaoDoCartao();
  const [titular, setTitular] = useState('');
  const [chavePix, setChavePix] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  // os campos vêm do que está guardado uma vez só: salvar a outra parte não apaga o que ainda está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setTitular(atual.data.nomeDoBuffet ?? '');
    setChavePix(atual.data.chavePix ?? '');
    setWhatsapp(atual.data.whatsapp ? mascararTelefone(atual.data.whatsapp) : '');
  }, [atual.data]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // Vazio é permitido (não configurado); preenchido precisa ser um número com DDD.
    const whatsappRuim = whatsapp !== '' && linkDoWhatsApp(whatsapp, '') === null;
    setErro(whatsappRuim ? 'WhatsApp com DDD.' : undefined);
    if (whatsappRuim) return;
    salvar.mutate({ nomeDoBuffet: titular.replace(/\s+/g, ' ').trim(), chavePix: chavePix.trim(), whatsapp });
  }

  return (
    <SecaoDeConfiguracao titulo="Pagamento" icone={Wallet}>
      {(id) => (
        <form onSubmit={enviar} noValidate aria-labelledby={id}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2">
              <Campo
                rotulo="Titular do PIX"
                maxLength={80}
                value={titular}
                onChange={(e) => {
                  setTitular(e.target.value);
                  setSalvo(false);
                }}
              />
            </div>
            <Campo
              rotulo="Chave PIX"
              value={chavePix}
              onChange={(e) => {
                setChavePix(e.target.value);
                setSalvo(false);
              }}
            />
            <Campo
              rotulo="WhatsApp para contato"
              type="tel"
              inputMode="tel"
              className="tabular-nums"
              value={whatsapp}
              onChange={(e) => {
                setWhatsapp(mascararTelefone(e.target.value));
                setSalvo(false);
              }}
              erro={erro}
            />
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          {/* sem a configuração lida, os campos estão vazios: salvar apagaria a chave PIX guardada */}
          <RodapeDaSecao rotulo="Salvar pagamento" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
