import { PanelBottom, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentProps, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { mascararTelefone } from '@/encomendas/dominio/contas';
import {
  lerContatoPublico,
  lerLinksDoRodape,
  MAXIMO_DE_LINKS_DO_RODAPE,
  MAXIMO_DO_ENDERECO_PUBLICO,
  MAXIMO_DO_NOME_DO_LINK,
  type CampoDoContato,
  type ContatoPublico,
  type LinkDoRodape,
} from '@/encomendas/dominio/vitrine-publica';
import { Alerta } from '../pedidos/alerta';
import { useSalvarConfiguracao } from '../produtos/usar-salvar-configuracao';
import { Campo } from './campo';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { usePodeGravar } from './secao-regras';
import { useConfiguracaoDoCartao } from './usar-configuracao-da-pagina';

type Digitado = Record<CampoDoContato, string>;

/** O contato guardado como a dona lê nos campos (o Instagram com o @). Facebook, TikTok e Site guardados antes ficam de fora. */
const digitadoDe = (c: ContatoPublico | undefined): Digitado => ({
  telefone: c?.telefone ?? '',
  email: c?.email ?? '',
  endereco: c?.endereco ?? '',
  instagram: c?.instagram ? `@${c.instagram}` : '',
});

/**
 * Rodapé da loja (26/10/2026): os contatos que a loja mostra no rodapé, todos opcionais (só os preenchidos aparecem):
 * telefone, e-mail, endereço e Instagram (com ou sem o @, ou o link do perfil) e até 3 links próprios (06/11/2026: o nome
 * e o endereço, aceito sem o https://). O WhatsApp é o do Pagamento. O contato do responsável (o do entregador) continua
 * interno: não aparece na loja.
 */
export function SecaoRodapeDaLoja() {
  const atual = useConfiguracaoDoCartao();
  const pode = usePodeGravar();
  const id = useId();
  const [campos, setCampos] = useState<Digitado>(() => digitadoDe(undefined));
  const [links, setLinks] = useState<LinkDoRodape[]>([]);
  const [erros, setErros] = useState<Partial<Record<CampoDoContato, string>>>({});
  const [errosDosLinks, setErrosDosLinks] = useState<{ nome?: string; endereco?: string }[]>([]);
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  // vem do que está guardado uma vez só: salvar outra parte não apaga o que está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setCampos(digitadoDe(atual.data.contatoPublico));
    setLinks(atual.data.contatoPublico?.links ?? []);
  }, [atual.data]);

  const mudar = (campo: CampoDoContato, valor: string) => {
    setCampos((c) => ({ ...c, [campo]: campo === 'telefone' ? mascararTelefone(valor) : valor }));
    setErros((e) => ({ ...e, [campo]: undefined }));
    setSalvo(false);
  };
  const mudarLinks = (novos: LinkDoRodape[]) => {
    setLinks(novos);
    setErrosDosLinks([]);
    setSalvo(false);
  };
  const mudarLink = (i: number, parte: Partial<LinkDoRodape>) => mudarLinks(links.map((l, j) => (j === i ? { ...l, ...parte } : l)));

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    const lido = lerContatoPublico({ ...campos, links });
    const lidos = lerLinksDoRodape(links);
    setErros(lido.erros);
    setErrosDosLinks(lidos.erros);
    if (Object.keys(lido.erros).length > 0 || lidos.erros.some((l) => l.nome || l.endereco)) return;
    salvar.mutate(
      { contatoPublico: lido.contato },
      {
        onSuccess: () => {
          setCampos(digitadoDe(lido.contato));
          setLinks(lido.contato.links ?? []);
        },
      },
    );
  }

  const campo = (nome: CampoDoContato, rotulo: string, extra: Partial<ComponentProps<typeof Campo>>) => (
    <Campo rotulo={rotulo} value={campos[nome]} onChange={(e) => mudar(nome, e.target.value)} erro={erros[nome]} autoComplete="off" {...extra} />
  );

  return (
    <SecaoDeConfiguracao titulo="Rodapé da loja" icone={PanelBottom}>
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao className="sm:grid-cols-2">
            {campo('telefone', 'Telefone público', { type: 'tel', inputMode: 'tel', className: 'tabular-nums' })}
            {campo('email', 'E-mail público', { type: 'email', inputMode: 'email', maxLength: 120 })}
            <div className="min-w-0 space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-endereco`}>Endereço público</Label>
              <Textarea
                id={`${id}-endereco`}
                rows={2}
                maxLength={MAXIMO_DO_ENDERECO_PUBLICO}
                value={campos.endereco}
                onChange={(e) => mudar('endereco', e.target.value)}
                aria-invalid={erros.endereco ? true : undefined}
                aria-describedby={erros.endereco ? `${id}-endereco-erro` : undefined}
                className="min-h-[4.5rem] text-base md:text-sm"
              />
              {erros.endereco && (
                <p id={`${id}-endereco-erro`} className="text-[13px] text-destructive">
                  {erros.endereco}
                </p>
              )}
            </div>
            {campo('instagram', 'Instagram', { placeholder: '@minhaloja', maxLength: 200 })}
            {/* os links próprios (06/11/2026): até 3, cada um com o nome e o endereço */}
            {(pode || links.length > 0) && (
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:col-span-2">
                {links.length > 0 && (
                  <ul className="grid grid-cols-1 gap-4">
                    {links.map((l, i) => (
                      <li key={i} aria-label={`Link ${i + 1}`} className="flex min-w-0 items-start gap-2">
                        <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                          <Campo
                            rotulo="Nome do link"
                            value={l.nome}
                            maxLength={MAXIMO_DO_NOME_DO_LINK}
                            autoComplete="off"
                            erro={errosDosLinks[i]?.nome}
                            onChange={(e) => mudarLink(i, { nome: e.target.value })}
                          />
                          <Campo
                            rotulo="Endereço do link"
                            type="url"
                            inputMode="url"
                            placeholder="minhaloja.com.br"
                            maxLength={300}
                            autoComplete="off"
                            value={l.endereco}
                            erro={errosDosLinks[i]?.endereco}
                            onChange={(e) => mudarLink(i, { endereco: e.target.value })}
                          />
                        </div>
                        {pode && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="mt-[1.875rem] shrink-0"
                            aria-label={`Remover o link ${i + 1}`}
                            title="Remover"
                            onClick={() => mudarLinks(links.filter((_, j) => j !== i))}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {pode && (
                  <div className="flex flex-wrap items-center gap-3">
                    {links.length < MAXIMO_DE_LINKS_DO_RODAPE && (
                      <Button type="button" variant="outline" size="sm" disabled={!atual.data} onClick={() => mudarLinks([...links, { nome: '', endereco: '' }])}>
                        <Plus aria-hidden />
                        Adicionar link
                      </Button>
                    )}
                    <p className="text-[13px] text-muted-foreground">Até 3 links.</p>
                  </div>
                )}
              </div>
            )}
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar rodapé" salvo={salvo} desabilitado={salvar.isPending || !atual.data} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
