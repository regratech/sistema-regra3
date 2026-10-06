// "Adicionar oferta do Kirvano", em Configurações, Grupos de acesso, Ofertas.
//
// Plano aprovado pelo dono (05/10/2026): o Kirvano não tem API de ofertas nem
// avisa quando uma oferta é criada, então ela só aparecia na lista depois da
// primeira venda. Aqui o dono cola o link do checkout (pay.kirvano.com/<uuid>),
// a Edge Function guru-ofertas lê o produto, o preço e os order bumps e a
// oferta entra na lista para ele escolher o grupo e o vencimento ANTES de abrir
// as vendas.
//
// O código da oferta sai SEMPRE exato do link: é ele que casa com a venda
// (`kirvano:<uuid>`, a regra do kirvano-webhook) e decide o acesso. O produto
// é o que pode faltar: se a leitura da página falhar, o dono escolhe um produto
// do Kirvano que o sistema JÁ conhece e sem produto nada é gravado. Inventar
// um id de produto criaria um produto que nunca casa com a venda. Se o produto
// escolhido estiver errado, o processador corrige na primeira venda.
//
// Nada é gravado aqui sem o clique em Adicionar e só pela RPC
// guru_oferta_kirvano_adicionar, que nunca mexe em grupo, vencimento nem no
// produto de oferta que já existe.
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import FiltroDropdown from '@/components/FiltroDropdown';
import { TituloComDica } from '@/components/InfoDica';
import {
  adicionarOfertaKirvano, erroDaOfertaKirvano, lerOfertaKirvano, listarProdutosKirvano,
  type LeituraKirvano, type OrderBumpKirvano,
} from '@/lib/guru-admin';

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** O bump pode entrar: foi lido inteiro e ainda não está na lista. */
const bumpPodeEntrar = (b: OrderBumpKirvano) => !b.ja_existe && !!b.produto_id;

export default function OfertaKirvanoDialog({
  open, onOpenChange, onAdicionou,
}: {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
  /**
   * Alguma oferta entrou (mesmo que a gravação tenha parado no meio). A tabela
   * usa para soltar a lista parada durante a edição: sem isso a oferta nova
   * não aparecia, mesmo com o aviso de "adicionada".
   */
  onAdicionou?: () => void;
}) {
  const qc = useQueryClient();
  const [link, setLink] = useState('');
  const [lendo, setLendo] = useState(false);
  const [leitura, setLeitura] = useState<LeituraKirvano | null>(null);
  const [nome, setNome] = useState('');
  const [produtoEscolhido, setProdutoEscolhido] = useState('');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [gravando, setGravando] = useState(false);
  // A leitura em curso. Fechar o diálogo ou mudar o link descarta a resposta
  // que ainda vai chegar: ela seria do link de antes.
  const leituraAtual = useRef(0);
  const campoDoLink = useRef<HTMLInputElement>(null);

  const descartarLeitura = () => {
    leituraAtual.current += 1;
    setLendo(false);
    setLeitura(null);
    setNome('');
    setProdutoEscolhido('');
    setMarcados(new Set());
  };

  // Ao fechar, zera tudo: reabrir começa do link vazio.
  useEffect(() => {
    if (!open) {
      descartarLeitura();
      setLink('');
      setGravando(false);
    }
  }, [open]);

  const oferta = leitura?.ok ? leitura.oferta : undefined;
  // Lida = o Kirvano deu o produto, com o nome (produto novo sem nome o banco
  // recusa). Sem ele, o dono escolhe na lista.
  const lida = !!(leitura?.ok && leitura.lida && oferta?.produto_id && oferta.produto_nome);
  const precisaEscolher = !!oferta && !lida && !oferta.ja_existe;
  const bumps = (leitura?.ok ? leitura.order_bumps : undefined) ?? [];

  const produtos = useQuery({
    queryKey: ['guru-produtos-kirvano'],
    queryFn: listarProdutosKirvano,
    enabled: open && precisaEscolher,
    retry: false,
  });
  const opcoesDeProduto = (produtos.data ?? []).map((p) => ({ value: p.produto_id, label: p.nome || p.produto_id }));

  const produtoDaPrincipal = lida ? oferta!.produto_id : (produtoEscolhido || null);
  const nomeDoProduto = lida
    ? oferta!.produto_nome
    : (produtos.data ?? []).find((p) => p.produto_id === produtoEscolhido)?.nome || null;
  const gravaPrincipal = !!oferta && !oferta.ja_existe && !!produtoDaPrincipal;
  const bumpsParaGravar = bumps.filter((b) => marcados.has(b.oferta_uuid) && bumpPodeEntrar(b));
  const podeGravar = !!oferta && !lendo && !gravando && (gravaPrincipal || bumpsParaGravar.length > 0);

  const mudarLink = (v: string) => {
    setLink(v);
    // O que foi lido era de outro texto: some, para não gravar a oferta errada.
    if (leitura || lendo) descartarLeitura();
  };

  const ler = async () => {
    const texto = link.trim();
    if (!texto || lendo || gravando) return;
    const minha = ++leituraAtual.current;
    setLendo(true);
    setLeitura(null);
    const r = await lerOfertaKirvano(texto);
    if (minha !== leituraAtual.current) return;
    setLeitura(r);
    setNome('');
    setProdutoEscolhido('');
    // Os bumps que podem entrar já vêm marcados: o caso comum é querer todos.
    setMarcados(new Set((r.ok ? r.order_bumps ?? [] : []).filter(bumpPodeEntrar).map((b) => b.oferta_uuid)));
    setLendo(false);
  };

  const alternarBump = (uuid: string, marcado: boolean) => {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (marcado) novo.add(uuid); else novo.delete(uuid);
      return novo;
    });
  };

  const gravar = async () => {
    if (!podeGravar || !oferta) return;
    setGravando(true);
    const nomeDigitado = nome.replace(/\s+/g, ' ').trim();
    const nomeDaOferta = nomeDigitado || nomeDoProduto || oferta.oferta_id;
    let escreveu = false;
    let principalGravada = false;
    let principalNova = false;
    let principalJaEstava = false;
    let bumpsGravados = 0;
    const bumpsQueEntraram = new Set<string>();
    try {
      // Em sequência e parando no primeiro erro: o aviso diz exatamente o que
      // entrou e um clique de novo não duplica nada (a RPC é idempotente).
      if (gravaPrincipal) {
        const r = await adicionarOfertaKirvano({
          oferta: oferta.oferta_uuid,
          produto_id: produtoDaPrincipal!,
          produto_nome: oferta.produto_nome,
          nome: nomeDigitado || null,
          valor: oferta.valor,
        });
        escreveu = true;
        principalGravada = true;
        if (r.ja_existia) principalJaEstava = true; else principalNova = true;
      }
      for (const b of bumpsParaGravar) {
        await adicionarOfertaKirvano({
          oferta: b.oferta_uuid,
          produto_id: b.produto_id!,
          produto_nome: b.produto_nome,
          nome: b.produto_nome ? `${b.produto_nome} (order bump)` : null,
          valor: b.valor,
        });
        escreveu = true;
        bumpsGravados += 1;
        bumpsQueEntraram.add(b.oferta_uuid);
      }
    } catch (e) {
      // O diálogo continua aberto para tentar de novo. O que já entrou aparece
      // na lista atrás dele e sai do que falta gravar: a nova tentativa manda
      // só o resto, e o aviso não diz "já estava na lista" da oferta que este
      // mesmo clique acabou de pôr lá.
      if (escreveu) {
        qc.invalidateQueries({ queryKey: ['guru-ofertas-catalogo'] });
        onAdicionou?.();
        setLeitura((atual) => (atual?.ok && atual.oferta ? {
          ...atual,
          oferta: principalGravada ? { ...atual.oferta, ja_existe: true } : atual.oferta,
          order_bumps: (atual.order_bumps ?? [])
            .map((b) => (bumpsQueEntraram.has(b.oferta_uuid) ? { ...b, ja_existe: true } : b)),
        } : atual));
        setMarcados((atual) => {
          const resto = new Set(atual);
          bumpsQueEntraram.forEach((u) => resto.delete(u));
          return resto;
        });
      }
      toast.error(erroDaOfertaKirvano(e, 'adicionar'));
      setGravando(false);
      return;
    }

    qc.invalidateQueries({ queryKey: ['guru-ofertas-catalogo'] });
    if (escreveu) onAdicionou?.();
    setGravando(false);
    onOpenChange(false);
    if (principalJaEstava) toast.info('Esta oferta do Kirvano já estava na lista.');
    if (principalNova) {
      toast.success(
        bumpsGravados === 0 ? 'Oferta do Kirvano adicionada.'
          : bumpsGravados === 1 ? 'Oferta do Kirvano adicionada com 1 order bump.'
            : `Oferta do Kirvano adicionada com ${bumpsGravados} order bumps.`,
        { description: nomeDaOferta },
      );
    } else if (bumpsGravados > 0) {
      toast.success(
        bumpsGravados === 1 ? '1 order bump do Kirvano adicionado.' : `${bumpsGravados} order bumps do Kirvano adicionados.`,
        { description: nomeDaOferta },
      );
    }
  };

  const campoDoNome = oferta && !oferta.ja_existe && (
    <div className="space-y-1.5">
      <Label htmlFor="kirvano-nome-da-oferta">Nome da oferta</Label>
      <Input
        id="kirvano-nome-da-oferta"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        maxLength={200}
        placeholder={(lida ? oferta.produto_nome : nomeDoProduto) ?? undefined}
        disabled={gravando}
      />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(aberto) => { if (aberto || !gravando) onOpenChange(aberto); }}>
      <DialogContent
        className="glass-strong overflow-y-auto sm:max-w-lg"
        onOpenAutoFocus={(ev) => { ev.preventDefault(); campoDoLink.current?.focus(); }}
      >
        <DialogHeader>
          <TituloComDica dica="O Kirvano não avisa quando uma oferta é criada. Cole o link do checkout (pay.kirvano.com) e a oferta entra na lista antes da primeira venda, para você escolher o grupo de acesso e o vencimento. O produto e o preço são lidos da página do checkout. Os order bumps da oferta podem entrar junto.">
            Adicionar oferta do Kirvano
          </TituloComDica>
        </DialogHeader>

        {/* aria-live: o resultado do "Ler link" (produto, preço, order bumps
            ou o pedido para escolher o produto) aparece sem mudar o foco; o
            leitor de tela anuncia o que entrou. */}
        <div className="space-y-4 text-[13px] leading-relaxed" aria-live="polite">
          <div className="space-y-1.5">
            <Label htmlFor="kirvano-link-do-checkout">Link do checkout</Label>
            <div className="flex gap-2">
              <Input
                id="kirvano-link-do-checkout"
                ref={campoDoLink}
                value={link}
                onChange={(e) => mudarLink(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void ler(); } }}
                placeholder="https://pay.kirvano.com/..."
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                disabled={gravando}
                className="min-w-0 flex-1"
              />
              <Button type="button" variant="outline" className="h-10 shrink-0"
                onClick={() => { void ler(); }} disabled={!link.trim() || lendo || gravando}>
                {lendo ? 'Lendo…' : 'Ler link'}
              </Button>
            </div>
            {leitura && !leitura.ok && (
              <p role="alert" className="text-[12.5px] text-destructive [overflow-wrap:anywhere]">{leitura.erro}</p>
            )}
          </div>

          {oferta && lida && (
            <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Produto</p>
                <p className="text-[13.5px] font-medium text-foreground [overflow-wrap:anywhere]">
                  {oferta.produto_nome || oferta.produto_id}
                  {oferta.valor != null && ` · ${reais(oferta.valor)}`}
                </p>
              </div>
              {oferta.ja_existe && <p className="text-[12.5px] text-muted-foreground">Esta oferta já está na lista.</p>}
              {campoDoNome}
              {bumps.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Order bumps desta oferta</p>
                  {bumps.map((b) => {
                    const pode = bumpPodeEntrar(b);
                    const id = `kirvano-bump-${b.oferta_uuid}`;
                    const nota = b.ja_existe ? ' (já está na lista)' : !b.produto_id ? ' (não foi possível ler este order bump)' : '';
                    return (
                      <div key={b.oferta_uuid} className="flex items-start gap-2">
                        <Checkbox id={id} className="mt-0.5"
                          checked={pode && marcados.has(b.oferta_uuid)}
                          disabled={!pode || gravando}
                          onCheckedChange={(v) => alternarBump(b.oferta_uuid, v === true)} />
                        <Label htmlFor={id} className="text-[13px] font-normal leading-snug [overflow-wrap:anywhere]">
                          {b.produto_nome ?? b.nome ?? b.oferta_id}
                          {b.valor != null && ` · ${reais(b.valor)}`}
                          {nota && <span className="text-muted-foreground">{nota}</span>}
                        </Label>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {oferta && !lida && (
            <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
              {/* Já está na lista: não há produto a escolher, então a frase
                  que manda escolher não aparece. */}
              {oferta.ja_existe ? (
                <p className="text-[12.5px] text-muted-foreground">Esta oferta já está na lista.</p>
              ) : (
                <>
                  <p className="text-[12.5px] text-warning">
                    {leitura?.ok && leitura.motivo
                      ? leitura.motivo
                      : 'Não foi possível ler a página do Kirvano. Escolha o produto desta oferta.'}
                  </p>
                  {/* O código que vai ser gravado: é ele que casa com a venda.
                      Se não for o do checkout, o dono vê antes de gravar. */}
                  <p className="text-[12px] text-muted-foreground [overflow-wrap:anywhere]">
                    Código da oferta: <span className="font-mono text-foreground">{oferta.oferta_id}</span>
                  </p>
                </>
              )}
              {precisaEscolher && (
                produtos.isError ? (
                  <p className="text-[12.5px] text-destructive">Não foi possível carregar os produtos do Kirvano.</p>
                ) : produtos.isLoading ? (
                  <p className="text-[12.5px] text-muted-foreground">Carregando…</p>
                ) : !opcoesDeProduto.length ? (
                  <p className="text-[12.5px] text-muted-foreground">
                    Nenhum produto do Kirvano no sistema ainda. Tente ler o link de novo mais tarde.
                  </p>
                ) : (
                  <FiltroDropdown
                    opcoes={opcoesDeProduto}
                    valores={produtoEscolhido ? [produtoEscolhido] : []}
                    onChange={(v) => setProdutoEscolhido(v[0] ?? '')}
                    rotuloTodos="Escolha o produto"
                    title="O produto do Kirvano desta oferta"
                    envolverTexto
                    className="w-full"
                  />
                )
              )}
              {campoDoNome}
            </div>
          )}
        </div>

        <DialogFooter className="flex-row gap-2">
          <Button variant="outline" className="flex-1 sm:flex-none" disabled={gravando} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button className="flex-1 sm:flex-none" disabled={!podeGravar} onClick={() => { void gravar(); }}>
            {gravando ? 'Adicionando…' : 'Adicionar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
