import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { atualizarModelo, copiarModelo } from '@/encomendas/dados/caixa-de-entrada';
import { relerAsEncomendas, useNossosModelos } from '@/encomendas/dados/nossos-modelos';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import type { AcaoDeAtualizarModelo, CaixaDeEntrada } from '@/encomendas/dominio/caixa-de-entrada';
import { NOME_DOS_MODELOS } from '@/encomendas/dominio/nome-dos-modelos';
import { cn } from '@/lib/utils';
import { AbrirModelo } from '../modelos/abrir-modelo';
import type { ItemParaAbrir } from '../modelos/modelos-regras';
import { Alerta } from '../pedidos/alerta';
import { ESTILO_DA_LINHA, TIPO_DO_AVISO_DE_MODELO } from './caixa-regras';

/**
 * O aviso com um produto ou uma receita do Festa salva: o que a loja ainda não tem traz "Ver em Modelos festa salva" e
 * "Copiar para a minha loja" (o servidor confere o aviso); o que ela já tem, "Atualizar com a versão do Festa salva". Quem
 * sabe se a loja tem é a lista de Modelos festa salva; sem ela (fora da lista, ou sem carregar), o aviso "modelo
 * atualizado" fica com o "Atualizar" e os outros, só com o texto. Quem só lê abre o item, sem copiar nem atualizar.
 */
export function AcaoDoModelo({ aviso, acao }: { aviso: CaixaDeEntrada['festaSalva'][number]; acao: AcaoDeAtualizarModelo }) {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const consultas = useQueryClient();
  const modelos = useNossosModelos().data;
  // como estava no clique: copiar pela janela não a troca pela da cópia (nem sai para a página da receita)
  const [aberto, setAberto] = useState<ItemParaAbrir | null>(null);
  const copiar = useMutation({
    mutationFn: () => copiarModelo(aviso.id),
    // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo
    onSuccess: () => relerAsEncomendas(consultas),
  });

  const ehProduto = acao.item === 'produto';
  const doItem = ehProduto ? modelos?.produtos.find((p) => p.id === acao.id) : modelos?.receitas.find((r) => r.id === acao.id);
  const naLoja = aviso.atualizado || doItem?.noBuffet || (!doItem && aviso.tipo === TIPO_DO_AVISO_DE_MODELO);
  const ver = doItem && (
    <Button type="button" variant="outline" size="sm" onClick={() => setAberto({ item: acao.item, id: acao.id, noBuffet: doItem.noBuffet })}>
      {ehProduto ? 'Ver produto' : 'Ver receita'}
    </Button>
  );

  let conteudo: ReactNode = null;
  if (copiar.isSuccess) conteudo = <Feito>Já está na sua loja</Feito>;
  // copiando, a lista relida já diz que a loja tem: só troca quando a cópia termina
  else if (naLoja && !copiar.isPending)
    conteudo = (
      <>
        <AtualizarModelo avisoId={aviso.id} atualizado={aviso.atualizado === true} podeGravar={podeGravar} />
        {ver && <div className={cn(ESTILO_DA_LINHA.aberto, (podeGravar || aviso.atualizado) && '-mt-2')}>{ver}</div>}
      </>
    );
  else if (doItem)
    conteudo = (
      <div className={cn(ESTILO_DA_LINHA.aberto, 'grid gap-2')}>
        {copiar.isError && <Alerta className="mb-0">{copiar.error instanceof Error ? copiar.error.message : 'Não foi possível copiar.'}</Alerta>}
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={`/encomendas/modelos?aba=${ehProduto ? 'produtos' : 'receitas'}`}>Ver em {NOME_DOS_MODELOS}</Link>
          </Button>
          {ver}
          {podeGravar && (
            <Button type="button" size="sm" disabled={copiar.isPending} onClick={() => copiar.mutate()}>
              Copiar para a minha loja
            </Button>
          )}
        </div>
      </div>
    );

  return (
    <>
      {conteudo}
      {aberto && <AbrirModelo aberto={aberto} aoFechar={() => setAberto(null)} />}
    </>
  );
}

function Feito({ children }: { children: ReactNode }) {
  return (
    <p role="status" className={cn(ESTILO_DA_LINHA.aberto, 'flex items-center gap-1 text-[13px] font-semibold text-foreground')}>
      <Check aria-hidden className="h-4 w-4 text-success" />
      {children}
    </p>
  );
}

/**
 * "Atualizar com a versão do Festa salva": o servidor troca a cópia da loja (e marca o aviso); depois, "Atualizado". O erro
 * (a loja não tem mais a cópia, por exemplo) aparece no lugar. Quem só lê vê o "Atualizado", sem o botão.
 */
function AtualizarModelo({ avisoId, atualizado, podeGravar }: { avisoId: string; atualizado: boolean; podeGravar: boolean }) {
  const consultas = useQueryClient();
  const atualizar = useMutation({
    mutationFn: () => atualizarModelo(avisoId),
    // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo (a caixa também)
    onSuccess: () => relerAsEncomendas(consultas),
  });
  if (atualizado || atualizar.isSuccess) return <Feito>Atualizado</Feito>;
  if (!podeGravar) return null;
  return (
    <div className={cn(ESTILO_DA_LINHA.aberto, 'grid gap-2')}>
      {atualizar.isError && <Alerta className="mb-0">{atualizar.error instanceof Error ? atualizar.error.message : 'Não foi possível atualizar.'}</Alerta>}
      <div>
        <Button type="button" size="sm" disabled={atualizar.isPending} onClick={() => atualizar.mutate()}>
          Atualizar com a versão do Festa salva
        </Button>
      </div>
    </div>
  );
}
