import { useMemo, useState } from 'react';
import { CartaoDeEscolha, GradeDeCartoes } from '@/cardapios/componentes/cartao-de-escolha';
import { CampoTexto } from '@/cardapios/componentes/campo-texto';
import { Cabecalho } from '@/cardapios/componentes/pagina';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DICAS_BUFFET } from '@/cardapios/nucleo/buffet';
import { produtosDasFontes, type IndiceCatalogo } from '@/cardapios/nucleo/catalogo';
import type { FonteGrupo, Servico } from '@/cardapios/nucleo/modelo';
import { useFormatos } from '@/cardapios/lib/consultas';
import { formatarTelefone, plural } from '@/cardapios/lib/formato';
import { CampoConvidados } from '../cardapio/campo-convidados';
import { useEditor } from '../cardapio/editor';
import { CampoDeFoto, TextoDaProposta } from '../proposta/campos';

/** Produtos que o serviço oferece: os dos grupos dos tipos e os das partes extras. */
function contarProdutos(indice: IndiceCatalogo, servico: Servico): number {
  const fontes: FonteGrupo[] = servico.tiposIds.flatMap((id) => indice.tipos.get(id)?.grupos.flatMap((grupo) => grupo.fontes) ?? []);
  fontes.push(...servico.blocosComplementares.map((blocoId): FonteGrupo => ({ tipo: 'bloco', blocoId })));
  return produtosDasFontes(indice, fontes).length;
}

/**
 * Nome, logo e contatos do buffet deste cardápio (design do buffet por cardápio): cada cardápio é de um cliente,
 * então começam em branco e ficam só nele. São os mesmos campos da Capa e de "Logo e contatos" do passo 6. A cidade
 * da data da carta é a do evento (passo 6, "O evento").
 */
export function BuffetDesteCardapio() {
  const { cardapio, executar } = useEditor();
  const { textos, fotos } = cardapio.proposta;
  return (
    <section aria-labelledby="buffet-deste-cardapio" className="cartao mb-8 flex max-w-[760px] flex-col gap-5 p-6">
      <div>
        <h2 id="buffet-deste-cardapio" className="font-titulo text-lg font-semibold">
          Buffet deste cardápio
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Nome, logo e contatos do buffet que aparece na proposta. Ficam só neste cardápio.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextoDaProposta chave="buffet.nome" rotulo="Nome do buffet ou chef" valor={textos['buffet.nome'] ?? ''} vazio={DICAS_BUFFET.nome} />
        <CampoDeFoto
          campo="foto.logo"
          rotulo="Logo"
          oQue="logo"
          arquivo={fotos.logo ?? null}
          aoMudar={(arquivo) => executar({ tipo: 'definirFotoProposta', espaco: 'logo', arquivo })}
        />
        <TextoDaProposta chave="buffet.instagram" rotulo="Instagram" valor={textos['buffet.instagram'] ?? ''} vazio={DICAS_BUFFET.instagram} />
        <TextoDaProposta chave="buffet.telefone" rotulo="Telefone" valor={textos['buffet.telefone'] ?? ''} vazio="(11) 99999-9999" mascara={formatarTelefone} entrada="tel" />
      </div>
    </section>
  );
}

/** "5 formatos", com o número em destaque. */
function Contagem({ texto }: { texto: string }) {
  const [numero, ...resto] = texto.split(' ');
  return (
    <>
      <b className="numeros font-semibold text-foreground">{numero}</b> {resto.join(' ')}
    </>
  );
}

/** Passo 1: nome, convidados, o buffet deste cardápio e como começar (serviço ou do zero). */
export function EtapaCriar() {
  const { cardapio, indice, executar, ligar } = useEditor();
  const [trocarPara, setTrocarPara] = useState<{ servicoId: string | null; nome: string } | null>(null);
  const formatos = useFormatos();
  const proprios = (servicoId: string) => (formatos.data?.formatos ?? []).filter((formato) => formato.servicoId === servicoId).length;

  const servicos = indice.catalogo.servicos;
  const disponiveis = servicos.filter((servico) => servico.disponivel);
  const contagens = useMemo(
    () => new Map(indice.catalogo.servicos.map((servico) => [servico.id, contarProdutos(indice, servico)])),
    [indice],
  );
  const itensMontados = cardapio.secoes.reduce((total, secao) => total + secao.itens.length, 0);

  const escolher = (servicoId: string | null, nome: string) => {
    if (servicoId === cardapio.servicoId) return;
    if (itensMontados > 0) setTrocarPara({ servicoId, nome });
    else executar({ tipo: 'escolherServico', servicoId });
  };

  const confirmarTroca = () => {
    if (trocarPara) executar({ tipo: 'escolherServico', servicoId: trocarPara.servicoId });
    setTrocarPara(null);
  };

  return (
    <section>
      <Cabecalho titulo="Criar cardápio" texto="Dê um nome e escolha como começar." />
      <div className="cartao mb-6 flex max-w-[760px] flex-wrap gap-4 p-6">
        <h2 className="w-full font-titulo text-lg font-semibold">Informações básicas</h2>
        <label className="flex w-full max-w-[380px] flex-col gap-1.5 text-[13px] font-medium text-muted-foreground">
          Nome do cardápio
          <CampoTexto
            aparencia="caixa"
            rotulo="Nome do cardápio"
            valor={cardapio.nome}
            {...ligar('nome', (nome: string) => ({ tipo: 'renomearCardapio', nome }))}
          />
        </label>
        {/* O número de convidados é do cliente: entra na proposta (pedido de 29/09/2026) */}
        {cardapio.uso === 'cliente' && <CampoConvidados />}
      </div>
      <BuffetDesteCardapio />

      <h2 className="mb-4 font-titulo text-lg font-semibold">Como você quer começar?</h2>
      <GradeDeCartoes>
        {disponiveis.map((servico) => (
          <CartaoDeEscolha
            key={servico.id}
            titulo={servico.nome}
            selecionado={cardapio.servicoId === servico.id}
            aoEscolher={() => escolher(servico.id, servico.nome)}
          >
            <span className="text-sm text-muted-foreground">
              <Contagem texto={plural(servico.tiposIds.length + proprios(servico.id), 'formato', 'formatos')} /> ·{' '}
              <Contagem texto={plural(contagens.get(servico.id) ?? 0, 'produto', 'produtos')} />
            </span>
          </CartaoDeEscolha>
        ))}
        <CartaoDeEscolha mais titulo="Criar do zero" selecionado={cardapio.servicoId === null} aoEscolher={() => escolher(null, 'Criar do zero')}>
          <span className="text-sm text-muted-foreground">Você escolhe as partes</span>
        </CartaoDeEscolha>
      </GradeDeCartoes>

      <Dialog open={trocarPara !== null} onOpenChange={(aberto) => !aberto && setTrocarPara(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Trocar para {trocarPara?.nome}?</DialogTitle>
            <DialogDescription>
              As partes montadas ({plural(itensMontados, 'item', 'itens')}) saem do cardápio. Se mudar de ideia, desfaça com Ctrl+Z.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTrocarPara(null)}>
              Cancelar
            </Button>
            <Button onClick={confirmarTroca}>Trocar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
