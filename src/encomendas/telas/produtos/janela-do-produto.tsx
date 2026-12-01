import { BookOpen, Calculator, Check, ClipboardList, Pencil, Scale, Tag, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ProdutoComCusto } from '@/encomendas/dados/consultas-da-producao';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { PAX_BASE_DA_PLANILHA } from '@/encomendas/dominio/constantes-da-planilha';
import { formatarReais, numeroBR } from '@/encomendas/dominio/dinheiro';
import { linhaDaPlanilha } from '@/encomendas/dominio/precificacao';
import type { Embalagem } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { EscolhaDaEmbalagem } from '../embalagens/escolha-da-embalagem';
import { ESTILO } from '../producao/ordem-regras';
import { CamposDoCadastro } from './cadastro-do-produto';
import { CampoDePreco } from './campo-de-preco';
import { CAMPOS_DE_PRECO, type CampoEditavel } from './campo-de-preco-regras';
import { enderecoDaReceita } from './produtos-regras';
import { useAvisoDeSair, useRascunhoDoProduto } from './rascunho-do-produto';

/** As tabelas das seções da janela (o `ESTILO` da origem que não está no `ESTILO` dos blocos, sobre os tokens do Regra+). */
const TABELA = {
  cabecalho: 'border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground',
  linha: 'border-b border-border/60 last:border-b-0',
  rotulo: 'py-2 pr-3 text-left align-middle font-normal text-muted-foreground',
  valor: 'py-2 text-right align-middle tabular-nums',
  // o total se destaca só pelo negrito: a borda de cima mais grossa, logo abaixo da Embalagem, parecia um risco quebrado
  total: 'border-b border-border/60 font-semibold text-foreground last:border-b-0',
};

/** Uma seção da janela: o ícone no círculo, o título e a tabela de duas colunas (item · valor). */
function Secao({ titulo, icone: Icone, children }: { titulo: string; icone: LucideIcon; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={ESTILO.bloco}>
      <h3 id={id} className={ESTILO.tituloDoBloco}>
        <span className={ESTILO.icone}>
          <Icone aria-hidden />
        </span>
        {titulo}
      </h3>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className={TABELA.cabecalho}>
            <th scope="col" className="pb-2 pr-3 font-semibold">
              Item
            </th>
            <th scope="col" className="pb-2 text-right font-semibold">
              Valor
            </th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

/** Linha só de leitura. `total`: a linha de total, em negrito (com a mesma linha fina das outras). */
function Linha({ rotulo, children, total }: { rotulo: ReactNode; children: ReactNode; total?: boolean }) {
  return (
    <tr className={total ? TABELA.total : TABELA.linha}>
      <th scope="row" className={cn(TABELA.rotulo, total && 'font-semibold text-foreground')}>
        {rotulo}
      </th>
      <td className={TABELA.valor}>{children}</td>
    </tr>
  );
}

/** Rótulo de linha editável: o nome ligado ao campo e o lápis (só para quem grava). */
function RotuloEditavel({ para, comLapis, children }: { para: string; comLapis: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <label htmlFor={para} className="font-medium text-foreground">
        {children}
      </label>
      {comLapis && <Pencil className="h-3 w-3 text-muted-foreground" aria-hidden />}
    </span>
  );
}

/** Linha com campo (✎): compacto, à direita; o valor fica no rascunho até Salvar. Em leitura, o campo fica desligado. */
function LinhaEditavel({ campo, rascunho: r, somenteLeitura }: { campo: CampoEditavel; rascunho: ReturnType<typeof useRascunhoDoProduto>; somenteLeitura: boolean }) {
  const id = useId();
  return (
    <tr className={TABELA.linha}>
      <th scope="row" className={TABELA.rotulo}>
        <RotuloEditavel para={id} comLapis={!somenteLeitura}>
          {CAMPOS_DE_PRECO[campo].nome}
        </RotuloEditavel>
      </th>
      <td className="py-1.5 text-right align-middle">
        <span className="inline-flex flex-col items-end">
          <CampoDePreco id={id} compacto desligado={somenteLeitura} campo={campo} texto={r.textos[campo]} aoMudar={r.mudar(campo)} erro={r.erros[campo]} mostrarErro={r.mostrarErros} />
        </span>
      </td>
    </tr>
  );
}

/**
 * A janela de um produto na aba Produtos: primeiro o cadastro (nome, descrição, fotos, vídeo, disponibilidade, preço de
 * venda…) e, nos produtos da planilha, as informações da planilha em três seções (Por Pax, Peso Unitário, % De Venda e
 * embalagem editáveis). Tudo fica num rascunho (os valores calculados acompanham) e só se grava em Salvar. Fechar com
 * mudanças pergunta. Um produto cadastrado à mão não tem as seções da planilha. Quem só lê (papel `leitura`) vê tudo,
 * sem Salvar, sem enviar foto, sem mexer na embalagem e com os campos desligados.
 */
export function JanelaDoProduto({ produto: guardado, embalagens, aoFechar }: { produto: ProdutoComCusto; embalagens: Embalagem[]; aoFechar(): void }) {
  const somenteLeitura = usePapelNasEncomendas() !== 'adm';
  const r = useRascunhoDoProduto(guardado);
  const { pedirParaSair, aviso } = useAvisoDeSair(r.mudou);
  const p = r.produto;
  const idDaEmbalagem = useId();
  const idDoCadastro = useId();
  const daPlanilha = !guardado.criadoNoAdm;
  const l = linhaDaPlanilha(p, embalagens.find((e) => e.id === p.embalagemId));
  const qtdeTotal = PAX_BASE_DA_PLANILHA * p.porPax;
  const fechar = () => pedirParaSair(aoFechar);
  // Por peso o preço é o do kg: custo, margem e valor sugerido são números por unidade e não se aplicam.
  const porPeso = r.cadastro.porPeso;

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && fechar()}>
      <DialogContent aria-describedby={undefined} className={cn(ESTILO.janela, 'max-w-3xl')}>
        <div className={ESTILO.conteudo}>
          {/* as margens do cabeçalho na medida do espaço desta janela (p-5): com as de sempre (-mx-6) ele passava 4px
              para fora e a janela ganhava uma rolagem para o lado (como na janela do pedido) */}
          <DialogHeader className="gap-1 pr-10 text-left sm:-top-5 sm:-mx-5 sm:-mt-5 sm:px-5 sm:pr-12">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{guardado.categoria}</p>
            <DialogTitle className="text-2xl leading-tight">{emFrase(p.nome)}</DialogTitle>
            {r.erroAoSalvar && (
              <p role="alert" className="text-[12px] text-destructive">
                {r.erroAoSalvar}
              </p>
            )}
          </DialogHeader>

          <section aria-labelledby={idDoCadastro} className={ESTILO.bloco}>
            <h3 id={idDoCadastro} className={ESTILO.tituloDoBloco}>
              <span className={ESTILO.icone}>
                <ClipboardList aria-hidden />
              </span>
              Cadastro
            </h3>
            <CamposDoCadastro
              rascunho={r.cadastro}
              aoMudar={r.mudarCadastro}
              erros={r.errosDoCadastro}
              mostrarErros={r.mostrarErros}
              criadoNoAdm={!daPlanilha}
              embalagem={daPlanilha ? undefined : { embalagens, valor: r.embalagemId, aoMudar: r.mudarEmbalagem }}
              precoDaPlanilha={daPlanilha ? l.valorTotalUnitario : undefined}
              aoLer={r.aoLerArquivo}
              somenteLeitura={somenteLeitura}
            />
          </section>

          {daPlanilha && (
            <>
              <Secao titulo="Quantidades" icone={Scale}>
                <Linha rotulo="UND">{p.unidade}</Linha>
                <LinhaEditavel campo="porPax" rascunho={r} somenteLeitura={somenteLeitura} />
                <Linha rotulo={`Qtde total (PAX ${PAX_BASE_DA_PLANILHA})`}>{numeroBR(qtdeTotal, 2)}</Linha>
                <LinhaEditavel campo="pesoUnitario" rascunho={r} somenteLeitura={somenteLeitura} />
                <Linha rotulo="Total">{numeroBR(qtdeTotal * p.pesoUnitario, 0)} g</Linha>
                <Linha rotulo="FC">1</Linha>
                <Linha rotulo="Peso da receita">{numeroBR(p.pesoReceita, 0)} g</Linha>
                <Linha rotulo="Rendimento por pessoas">{numeroBR(l.rendimento, 1)}</Linha>
              </Secao>

              {!porPeso && (
              <Secao titulo="Custo e margem" icone={Calculator}>
                <Linha
                  rotulo={
                    <>
                      Custo <span className="ml-1 rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground">{p.origemDoCusto === 'receita' ? 'da receita' : 'da planilha'}</span>
                    </>
                  }
                >
                  {formatarReais(l.custo)}
                </Linha>
                <Linha rotulo="Mark up">{l.markup === null ? 'Sem valor' : numeroBR(l.markup, 2, 2)}</Linha>
                <LinhaEditavel campo="percentualVenda" rascunho={r} somenteLeitura={somenteLeitura} />
                <Linha rotulo="Lucro por item">{formatarReais(l.lucro)}</Linha>
              </Secao>
              )}

              <Secao titulo="Venda" icone={Tag}>
                <Linha rotulo="Custo sem embalagem">{formatarReais(l.custoSemEmbalagem)}</Linha>
                <tr className={TABELA.linha}>
                  <th scope="row" className={TABELA.rotulo}>
                    <RotuloEditavel para={idDaEmbalagem} comLapis={!somenteLeitura}>
                      Embalagem
                    </RotuloEditavel>
                  </th>
                  <td className="py-1.5 text-right align-middle">
                    <EscolhaDaEmbalagem id={idDaEmbalagem} compacto embalagens={embalagens} valor={r.embalagemId} aoMudar={r.mudarEmbalagem} somenteLeitura={somenteLeitura} />
                  </td>
                </tr>
                <Linha rotulo="Valor total unitário" total>
                  {formatarReais(l.valorTotalUnitario)}
                </Linha>
                <Linha rotulo={`Valor por pessoa (PAX ${PAX_BASE_DA_PLANILHA})`}>{formatarReais(l.valorPorPessoa)}</Linha>
                {!porPeso && <Linha rotulo="Valor sugerido de venda">{formatarReais(l.valorSugerido)}</Linha>}
              </Secao>
            </>
          )}
        </div>

        {/* no celular a janela não tem espaço por dentro (p-0): sem as margens negativas de sempre o rodapé não passa da
            borda e o Salvar não fica cortado */}
        <DialogFooter className={cn(ESTILO.rodape, 'mx-0 mb-0')}>
          {p.receitaId ? (
            <Button asChild variant="ghost">
              {/* a tela de Receitas ainda é a do sistema de sempre: abre em outra aba */}
              <a href={enderecoDaReceita(p.receitaId)} target="_blank" rel="noopener noreferrer">
                <BookOpen aria-hidden /> Abrir receita
              </a>
            </Button>
          ) : (
            <span />
          )}
          <span className="flex items-center gap-2">
            {/* o aviso de que gravou fica ao lado do Salvar, à vista (pedido da dona de 16/10/2026: com a foto, o botão só apagava) */}
            {!somenteLeitura && (
              <span role="status" className="inline-flex items-center gap-1 text-[13px] font-semibold text-success">
                {r.salvo && (
                  <>
                    <Check aria-hidden className="h-4 w-4" />
                    Salvo
                  </>
                )}
              </span>
            )}
            <Button variant="outline" onClick={fechar}>
              Fechar
            </Button>
            {!somenteLeitura && (
              <Button onClick={r.salvar} disabled={!r.mudou || r.salvando}>
                {r.salvando ? 'Salvando…' : 'Salvar'}
              </Button>
            )}
          </span>
        </DialogFooter>
        {aviso}
      </DialogContent>
    </Dialog>
  );
}
