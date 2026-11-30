// Cadastro e edição de um material do acervo, com a foto opcional.
//
// O preço guardado é o de COMPRA; o de locação é ele vezes o fator e aparece ao
// vivo. Campo de texto vazio grava null, nunca ''. A foto segue esta ordem:
//   1. a foto nova (se houver) sobe antes; se não subir, nada é gravado;
//   2. a linha é gravada com o caminho; se não gravar, a foto nova sai (para não
//      ficar órfã) e a antiga continua;
//   3. só depois, se trocou ou tirou, a antiga sai do armazenamento, e só quando
//      é da pasta do dono (a cópia de um material da biblioteca aponta para a
//      pasta da Regra 3, que não é do buffet). Se a antiga não sair, a gravação
//      vale do mesmo jeito: fica o aviso no console.
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { toast } from 'sonner';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AreaTexto, Campo, Grade, Secao, Texto } from '@/components/crm/Campos';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { useExcluirAcervo, useSalvarAcervo } from '@/itens/dados/acervo-consultas';
import { enviarFoto, fotoEhDoDono, removerFoto } from '@/itens/dados/acervo-store';
import {
  FATOR_DE_LOCACAO_PADRAO, SUBCATEGORIAS_ACERVO, precoDeLocacao, reais, validarAcervo, type DadosDoAcervo,
  type ItemDeAcervo,
} from '@/itens/dominio/acervo';
import { lerNumero } from '@/itens/dominio/itens';

/** Valor da opção "Outra…" da subcategoria: abre o campo de texto. */
const OUTRA = '__outra';

/** O que o bucket aceita (o banco confere de novo). */
const TIPOS_DA_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
const LIMITE_DA_FOTO = 5 * 1024 * 1024;
const FOTO_RECUSADA = 'A foto precisa ser JPG, PNG ou WEBP de até 5 MB.'; // TEXTO NOVO

interface Rascunho {
  nome: string;
  subcategoria: string; // uma da lista, OUTRA ou ''
  subcategoriaOutra: string;
  preco: string;
  fator: string;
  cor: string;
  material: string;
  medidas: string;
  diametro: string;
  volume: string;
  quantidade: string;
  observacoes: string;
  ativo: boolean;
}

/** Número para o campo, no jeito brasileiro e sem ponto de milhar ("1234,5"). */
const paraTexto = (n: number | null, minimo = 0) =>
  n == null ? '' : n.toLocaleString('pt-BR', { useGrouping: false, minimumFractionDigits: minimo, maximumFractionDigits: 6 });

const VAZIO: Rascunho = {
  nome: '', subcategoria: '', subcategoriaOutra: '', preco: '', fator: paraTexto(FATOR_DE_LOCACAO_PADRAO), cor: '',
  material: '', medidas: '', diametro: '', volume: '', quantidade: '', observacoes: '', ativo: true,
};

function doItem(i: ItemDeAcervo): Rascunho {
  const naLista = (SUBCATEGORIAS_ACERVO as readonly string[]).includes(i.subcategoria);
  return {
    nome: i.nome,
    subcategoria: naLista ? i.subcategoria : i.subcategoria.trim() ? OUTRA : '',
    subcategoriaOutra: naLista ? '' : i.subcategoria,
    preco: paraTexto(i.preco_compra, 2),
    fator: paraTexto(i.fator_locacao_pct),
    cor: i.cor ?? '',
    material: i.material ?? '',
    medidas: i.medidas ?? '',
    diametro: paraTexto(i.diametro_cm),
    volume: paraTexto(i.volume_l),
    quantidade: paraTexto(i.quantidade),
    observacoes: i.observacoes ?? '',
    ativo: i.ativo,
  };
}

/** Vazio = null; o que não for número vira NaN, para a validação recusar com mensagem. */
const lerCampo = (texto: string): number | null => (texto.trim() ? lerNumero(texto) ?? NaN : null);
const textoOuNulo = (texto: string): string | null => texto.trim() || null;

type CampoComErro = 'nome' | 'subcategoria' | 'preco' | 'fator' | 'diametro' | 'volume' | 'quantidade' | 'geral';

/** As mensagens de `validarAcervo`, cada uma no campo dela. A que não estiver aqui vai para o rodapé. */
const CAMPO_DA_MENSAGEM: Record<string, CampoComErro> = {
  'Informe o nome.': 'nome',
  'Escolha a subcategoria.': 'subcategoria',
  'O preço precisa ser maior que zero.': 'preco',
  'O fator de locação precisa ser maior que zero.': 'fator',
  'O diâmetro precisa ser maior que zero.': 'diametro',
  'O volume precisa ser maior que zero.': 'volume',
  'A quantidade não pode ser negativa.': 'quantidade',
  'A quantidade precisa ser um número inteiro.': 'quantidade',
};

/** Mexer no campo apaga a mensagem dele. */
const ERRO_DO_CAMPO: Partial<Record<keyof Rascunho, CampoComErro>> = {
  nome: 'nome', subcategoria: 'subcategoria', subcategoriaOutra: 'subcategoria', preco: 'preco', fator: 'fator',
  diametro: 'diametro', volume: 'volume', quantidade: 'quantidade',
};

function Mensagem({ texto }: { texto?: string }) {
  if (!texto) return null;
  return <span className="text-[12px] font-normal text-destructive">{texto}</span>;
}

/** Link local para a prévia do arquivo escolhido; revogado quando o arquivo muda ou a tela sai. */
function usePreviaLocal(arquivo: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!arquivo) { setUrl(null); return; }
    const local = URL.createObjectURL(arquivo);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [arquivo]);
  return url;
}

const CLASSE_DO_DROPDOWN = 'w-full px-3 text-[13.5px] font-normal';

export function FormularioDoAcervo({
  item, fotoUrl, aberto, onFechar,
}: {
  /** null = material novo. */
  item: ItemDeAcervo | null;
  /** Link assinado da foto atual do material (para a prévia ao editar). */
  fotoUrl: string | undefined;
  aberto: boolean;
  onFechar: () => void;
}) {
  const escopo = useProdutosEscopo();
  const gravar = useSalvarAcervo(escopo);
  const apagar = useExcluirAcervo(escopo);
  const entradaDaFoto = useRef<HTMLInputElement>(null);
  const [f, setF] = useState<Rascunho>(VAZIO);
  const [erros, setErros] = useState<Partial<Record<CampoComErro, string>>>({});
  // A foto: um arquivo novo escolhido, ou "tirar" a atual; nenhum dos dois = fica como está.
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [tirar, setTirar] = useState(false);
  const [erroDaFoto, setErroDaFoto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const previa = usePreviaLocal(arquivo);

  useEffect(() => {
    // Fechar solta o arquivo escolhido: a prévia local é revogada junto.
    setArquivo(null);
    setTirar(false);
    setErroDaFoto(null);
    if (!aberto) return;
    setF(item ? doItem(item) : VAZIO);
    setErros({});
  }, [aberto, item]);

  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => {
    setF((atual) => ({ ...atual, [k]: v }));
    const campo = ERRO_DO_CAMPO[k];
    if (campo) setErros((atual) => ({ ...atual, [campo]: undefined, geral: undefined }));
  };

  const titulo = item ? 'Editar material' : 'Novo material'; // TEXTO NOVO
  const naBiblioteca = !item && escopo.isAdmin;
  const opcoesDeSubcategoria = [
    ...SUBCATEGORIAS_ACERVO.map((c) => ({ value: c, label: c })),
    { value: OUTRA, label: 'Outra…' }, // TEXTO NOVO
  ];

  const fotoAtual = !tirar ? item?.foto_caminho ?? null : null;
  const temFoto = !!arquivo || !!fotoAtual;
  const fotoMostrada = previa ?? (fotoAtual ? fotoUrl : undefined);
  const locacao = precoDeLocacao({ preco_compra: lerCampo(f.preco), fator_locacao_pct: lerCampo(f.fator) ?? NaN });

  function escolherFoto(e: ChangeEvent<HTMLInputElement>) {
    const escolhido = e.target.files?.[0];
    e.target.value = ''; // escolher o mesmo arquivo de novo também dispara a troca
    if (!escolhido) return;
    if (!TIPOS_DA_FOTO.includes(escolhido.type) || escolhido.size > LIMITE_DA_FOTO) {
      // A escolha anterior sai também (e a prévia é revogada): o que aparece é o que vai subir.
      setArquivo(null);
      setErroDaFoto(FOTO_RECUSADA);
      return;
    }
    setErroDaFoto(null);
    setArquivo(escolhido);
  }

  function tirarFoto() {
    setArquivo(null);
    setTirar(true);
    setErroDaFoto(null);
  }

  async function salvar() {
    const subcategoria = (f.subcategoria === OUTRA ? f.subcategoriaOutra : f.subcategoria).trim();
    const preco = lerCampo(f.preco);
    // Ao editar, grava no dono DO REGISTRO; o novo nasce no escopo (null = biblioteca).
    const empresaId = item ? item.empresa_id : escopo.empresaId;
    // A fonte do preço de base só vem da carga: preço mudado ou apagado deixa de ser o dela.
    const mesmoPreco = !!item && preco === item.preco_compra;
    const dados: DadosDoAcervo = {
      ...(item ? { id: item.id } : {}),
      empresa_id: empresaId,
      nome: f.nome.trim(),
      subcategoria,
      preco_compra: preco,
      fator_locacao_pct: lerCampo(f.fator) ?? NaN,
      cor: textoOuNulo(f.cor),
      material: textoOuNulo(f.material),
      medidas: textoOuNulo(f.medidas),
      diametro_cm: lerCampo(f.diametro),
      volume_l: lerCampo(f.volume),
      quantidade: lerCampo(f.quantidade),
      foto_caminho: fotoAtual,
      preco_base_fonte: item && mesmoPreco ? item.preco_base_fonte : null,
      preco_base_data: item && mesmoPreco ? item.preco_base_data : null,
      observacoes: textoOuNulo(f.observacoes),
      ativo: f.ativo,
    };

    const novos: Partial<Record<CampoComErro, string>> = {};
    for (const msg of validarAcervo(dados)) {
      const campo = CAMPO_DA_MENSAGEM[msg] ?? 'geral';
      novos[campo] ??= msg;
    }
    // A foto só sobe quando o resto está certo.
    if (Object.keys(novos).length > 0) { setErros(novos); return; }

    setSalvando(true);
    try {
      let enviada: string | null = null;
      if (arquivo) {
        try {
          enviada = await enviarFoto(empresaId, arquivo);
        } catch (e) {
          toast.error('Não foi possível enviar a foto', { description: (e as Error).message }); // TEXTO NOVO
          return;
        }
        dados.foto_caminho = enviada;
      }

      try {
        await gravar.mutateAsync(dados);
      } catch (e) {
        if (enviada) {
          try {
            await removerFoto(enviada);
          } catch (erro) {
            console.warn(`O material não foi gravado e a foto nova ficou no armazenamento (${enviada}):`, erro); // TEXTO NOVO
          }
        }
        toast.error('Não foi possível salvar', { description: (e as Error).message }); // TEXTO NOVO
        return;
      }

      const antiga = item?.foto_caminho;
      if (item && antiga && antiga !== dados.foto_caminho && fotoEhDoDono(item.empresa_id, antiga)) {
        try {
          await removerFoto(antiga);
        } catch (e) {
          console.warn(`O material foi gravado, mas a foto antiga não saiu do armazenamento (${antiga}):`, e); // TEXTO NOVO
        }
      }
      toast.success(item ? 'Material atualizado.' : 'Material cadastrado.'); // TEXTO NOVO
      onFechar();
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!item) return;
    try {
      await apagar.mutateAsync(item);
      toast.success('Material excluído.'); // TEXTO NOVO
      setConfirmarExclusao(false);
      onFechar();
    } catch (e) {
      toast.error('Não foi possível excluir', { description: (e as Error).message }); // TEXTO NOVO
    }
  }

  const excluindo = apagar.isPending;

  return (
    <>
      {/* Enquanto salva (a foto pode demorar a subir), o diálogo não fecha: um fechar atrasado pegaria outro material. */}
      <Dialog open={aberto} onOpenChange={(v) => { if (!v && !salvando) onFechar(); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <TituloComDica
              dica={naBiblioteca
                ? 'Entra na biblioteca da Regra 3, que todos os buffets enxergam.' // TEXTO NOVO
                : 'O preço guardado é o de compra; o de locação é ele vezes o fator.' /* TEXTO NOVO */}
            >
              {titulo}
            </TituloComDica>
          </DialogHeader>

          <div className="scroll-fino -mx-1.5 max-h-[calc(100dvh-13rem)] overflow-y-auto px-1.5 py-2">
            <Secao>
              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
                  Foto
                  <InfoDica rotulo="Sobre: Foto">Opcional. JPG, PNG ou WEBP, até 5 MB.{/* TEXTO NOVO */}</InfoDica>
                </span>
                <div className="flex items-center gap-3">
                  {temFoto ? (
                    fotoMostrada ? (
                      <img
                        src={fotoMostrada}
                        alt="Prévia da foto" // TEXTO NOVO
                        className="h-20 w-20 shrink-0 rounded-md border border-border object-cover"
                      />
                    ) : (
                      <span aria-hidden className="h-20 w-20 shrink-0 rounded-md border border-border bg-muted" />
                    )
                  ) : (
                    <button
                      type="button"
                      aria-hidden
                      tabIndex={-1}
                      onClick={() => entradaDaFoto.current?.click()}
                      className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-muted/40 text-muted-foreground transition-colors hover:bg-muted"
                    >
                      <ImagePlus className="h-5 w-5" />
                    </button>
                  )}
                  <input
                    ref={entradaDaFoto}
                    type="file"
                    accept={TIPOS_DA_FOTO.join(',')}
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden
                    onChange={escolherFoto}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => entradaDaFoto.current?.click()}>
                      {temFoto ? 'Trocar' : 'Escolher foto' /* TEXTO NOVO */}
                    </Button>
                    {temFoto && (
                      <Button type="button" variant="ghost" size="sm" onClick={tirarFoto}>
                        Tirar{/* TEXTO NOVO */}
                      </Button>
                    )}
                  </div>
                </div>
                {erroDaFoto && <p role="alert" className="text-[12px] text-destructive">{erroDaFoto}</p>}
              </div>

              <Grade>
                <Campo label="Nome *" className="col-span-2" falta={!!erros.nome}>
                  <Texto value={f.nome} onChange={(e) => set('nome', e.target.value)} maxLength={200} autoFocus />
                  <Mensagem texto={erros.nome} />
                </Campo>
                <Campo label="Subcategoria *" className="col-span-2" falta={!!erros.subcategoria}>
                  <FiltroDropdown
                    opcoes={opcoesDeSubcategoria}
                    valores={f.subcategoria ? [f.subcategoria] : []}
                    onChange={(v) => set('subcategoria', v[0] ?? '')}
                    rotuloTodos="Escolha"
                    title="Escolher a subcategoria" // TEXTO NOVO
                    semOpcaoTodos
                    manterEscolha
                    className={CLASSE_DO_DROPDOWN}
                  />
                  {f.subcategoria === OUTRA && (
                    <Texto
                      value={f.subcategoriaOutra}
                      onChange={(e) => set('subcategoriaOutra', e.target.value)}
                      placeholder="Nome da subcategoria" // TEXTO NOVO
                      maxLength={80}
                    />
                  )}
                  <Mensagem texto={erros.subcategoria} />
                </Campo>
                <Campo label="Preço de compra" dica="Vazio = sem preço." falta={!!erros.preco}>
                  <Texto inputMode="decimal" value={f.preco} onChange={(e) => set('preco', e.target.value)} placeholder="R$" />
                  <Mensagem texto={erros.preco} />
                </Campo>
                <Campo
                  label="Fator de locação (%)"
                  dica={`Quanto do preço de compra é cobrado na locação. O padrão é ${FATOR_DE_LOCACAO_PADRAO}%.`} // TEXTO NOVO
                  falta={!!erros.fator}
                >
                  <Texto inputMode="decimal" value={f.fator} onChange={(e) => set('fator', e.target.value)} />
                  <Mensagem texto={erros.fator} />
                </Campo>
                <div
                  data-preco-locacao
                  className="col-span-2 flex items-center justify-between rounded-lg bg-secondary px-3 py-2"
                >
                  <span className="text-[12.5px] font-medium text-muted-foreground">Preço para locação</span>
                  {locacao == null ? (
                    <span className="text-[13.5px] font-medium text-warning">sem preço</span>
                  ) : (
                    <span className="text-[13.5px] font-semibold tabular-nums text-foreground">{reais(locacao)}</span>
                  )}
                </div>
                <Campo label="Cor">
                  <Texto value={f.cor} onChange={(e) => set('cor', e.target.value)} maxLength={60} />
                </Campo>
                <Campo label="Material">
                  <Texto value={f.material} onChange={(e) => set('material', e.target.value)} maxLength={60} />
                </Campo>
                <Campo label="Medidas">
                  <Texto
                    value={f.medidas}
                    onChange={(e) => set('medidas', e.target.value)}
                    placeholder="Ex.: 30 x 20 cm" // TEXTO NOVO
                    maxLength={120}
                  />
                </Campo>
                <Campo label="Diâmetro (cm)" falta={!!erros.diametro}>
                  <Texto inputMode="decimal" value={f.diametro} onChange={(e) => set('diametro', e.target.value)} />
                  <Mensagem texto={erros.diametro} />
                </Campo>
                <Campo label="Volume (L)" falta={!!erros.volume}>
                  <Texto inputMode="decimal" value={f.volume} onChange={(e) => set('volume', e.target.value)} />
                  <Mensagem texto={erros.volume} />
                </Campo>
                <Campo label="Quantidade" dica="Quantas unidades o buffet tem." falta={!!erros.quantidade}>
                  <Texto inputMode="numeric" value={f.quantidade} onChange={(e) => set('quantidade', e.target.value)} />
                  <Mensagem texto={erros.quantidade} />
                </Campo>
                <Campo label="Observações" className="col-span-2">
                  <AreaTexto value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
                </Campo>
              </Grade>

              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <span className="text-[13.5px] text-foreground">Ativo</span>
                <Switch aria-label="Ativo" checked={f.ativo} onCheckedChange={(v) => set('ativo', v)} />
              </div>
              <Mensagem texto={erros.geral} />
            </Secao>
          </div>

          <DialogFooter className="gap-2 sm:justify-between sm:space-x-0">
            {item ? (
              <Button
                variant="ghost"
                className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setConfirmarExclusao(true)}
                disabled={salvando || excluindo}
              >
                <Trash2 className="h-4 w-4" />
                Excluir
              </Button>
            ) : <span className="hidden sm:block" />}
            <div className="flex gap-2 sm:justify-end">
              <Button variant="ghost" className="flex-1 sm:flex-none" onClick={onFechar} disabled={salvando}>Cancelar</Button>
              <Button className="flex-1 sm:flex-none" onClick={salvar} disabled={salvando || excluindo}>
                {salvando ? 'Salvando…' : 'Salvar'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {item && (
        <ConfirmDialog
          open={confirmarExclusao}
          onOpenChange={(v) => { if (!excluindo) setConfirmarExclusao(v); }}
          title={`Excluir "${item.nome}"?`} // TEXTO NOVO
          description="O material sai da lista, com a foto, e não dá para desfazer." // TEXTO NOVO
          confirmLabel="Excluir"
          destrutiva
          confirmDisabled={excluindo}
          fecharAoConfirmar={false}
          onConfirm={excluir}
        />
      )}
    </>
  );
}
