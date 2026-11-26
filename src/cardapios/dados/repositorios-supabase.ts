/**
 * Os repositórios do gerador de cardápios no Supabase: o mesmo comportamento dos repositórios de arquivo do gerador
 * (`servidor/repositorios-arquivo.ts`), com as tabelas `cardapio_documento`, `cardapio_config` e `cardapio_foto` e o
 * bucket privado `cardapios` (migração 20261126120000_cardapios_base).
 *
 * O dono é `empresa_id`: nulo = Regra 3, um uuid = aquele buffet. Todo pedido filtra o dono (`.is('empresa_id', null)`
 * ou `.eq('empresa_id', dono)`), mesmo para o admin, que pela RLS enxerga todos os donos.
 */
import { db, supabase } from '@/integrations/supabase/client';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import type { DependenciasApi } from '@/cardapios/servidor/app';
import { BIBLIOTECA_VAZIA, bibliotecaDeFormatosSchema } from '@/cardapios/nucleo/formatos';
import { BIBLIOTECA_DE_ITENS_VAZIA, bibliotecaDeItensSchema } from '@/cardapios/nucleo/itens-proprios';
import { cardapioSchema, type Cardapio } from '@/cardapios/nucleo/modelo';
import { PERFIL_DO_BUFFET_VAZIO, perfilDoBuffetSchema } from '@/cardapios/nucleo/meu-buffet';
import { BIBLIOTECA_DE_SERVICOS_VAZIA, bibliotecaDeServicosSchema } from '@/cardapios/nucleo/servicos-proprios';
import { BIBLIOTECA_DE_ADICIONAIS_INICIAL, bibliotecaDeAdicionaisSchema } from '@/cardapios/nucleo/adicionais';
import { BIBLIOTECA_DE_PALETAS_VAZIA, bibliotecaDePaletasSchema } from '@/cardapios/nucleo/paletas-salvas';
import { BIBLIOTECA_DE_PASTAS_VAZIA, bibliotecaDePastasSchema } from '@/cardapios/nucleo/pastas';
import { validar } from '@/cardapios/nucleo/validacao';
import {
  ArquivoInvalido,
  idValido,
  NOME_DE_IMAGEM,
  TIPOS_DE_IMAGEM,
  type CardapioNaLixeira,
  type CardapioRepo,
  type ExtensaoImagem,
  type ImagemRepo,
} from '@/cardapios/servidor/repositorios';

/* eslint-disable @typescript-eslint/no-explicit-any */
// As tabelas cardapio_* não estão nos tipos gerados (que descrevem o calendário); o cast fica contido neste arquivo,
// como em src/lib/produtos-store.ts.
const t = (nome: string) => db().from(nome) as any;

const BUCKET = 'cardapios';
/** Os links das fotos (o bucket é privado) valem 2 horas, como os das fotos das propostas. */
const VALIDADE_DO_LINK = 60 * 60 * 2;
/** O banco devolve no máximo mil linhas por pedido: a lista vai em páginas até acabar. */
const PAGINA = 1000;
/** A `chave` da lixeira é o uuid da linha; outro texto nem chega ao banco (daria erro de tipo, não "não existe"). */
const CHAVE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ChaveDeConfig = 'formatos' | 'itens' | 'pastas' | 'buffet' | 'servicos' | 'adicionais' | 'paletas';

/** Lê todas as páginas de uma consulta (montada de novo a cada página). */
async function todasAsPaginas(montar: () => any): Promise<any[]> {
  const linhas: any[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await montar().range(de, de + PAGINA - 1);
    if (error) throw error;
    const pagina = (data ?? []) as any[];
    linhas.push(...pagina);
    if (pagina.length < PAGINA) return linhas;
  }
}

/** A hora do banco ("…+00:00") no formato do gerador ("…Z"). */
const horaIso = (valor: unknown): string | null => {
  if (typeof valor !== 'string') return null;
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? null : data.toISOString();
};

/** A mensagem do 409 do PUT do gerador (`servidor/app.ts`), a mesma aqui. */
const MUDADO_EM_OUTRA_JANELA = 'Este cardápio foi mudado em outra aba ou janela. Recarregue a página para continuar.';

const naoAchou = (erro: any): boolean =>
  String(erro?.statusCode ?? erro?.status ?? '') === '404' || /not.?found/i.test(String(erro?.message ?? ''));

/**
 * Os repositórios do dono para o `criarApp` do gerador. `dono` nulo = Regra 3 (o admin); com um uuid, aquele buffet.
 */
export function repositoriosNoSupabase(dono: string | null): Omit<DependenciasApi, 'catalogo' | 'agora' | 'novoId'> {
  /** O filtro do dono, em todo pedido. */
  const doDono = (consulta: any) => (dono === null ? consulta.is('empresa_id', null) : consulta.eq('empresa_id', dono));

  // ------------------------------------------------------------ Cardápios

  /** O documento conferido pelo esquema, como o `ler` do gerador (o nome do arquivo é `<id>.json`). */
  const conferir = (cardapioId: string, doc: unknown): Cardapio => {
    const validado = validar(cardapioSchema, doc);
    if (validado.ok === false) throw new ArquivoInvalido(`O cardápio ${cardapioId}.json está inválido: ${validado.erro}`);
    return validado.dados;
  };

  /** A linha do cardápio na lista (fora da lixeira). */
  const naLista = (consulta: any, id: string) => doDono(consulta).eq('cardapio_id', id).is('na_lixeira_em', null);
  /** A linha guardada na lixeira. */
  const naLixeira = (consulta: any, chave: string) => doDono(consulta).eq('chave', chave).not('na_lixeira_em', 'is', null);

  /** Grava por cima do que está na lista; false quando não há linha do id na lista. */
  const atualizar = async (cardapio: Cardapio): Promise<boolean> => {
    const { data, error } = await naLista(t('cardapio_documento').update({ doc: cardapio }), cardapio.id).select('chave');
    if (error) throw error;
    return (data ?? []).length > 0;
  };

  /**
   * A versão (`atualizadoEm`) que `obter` leu de cada cardápio. O PUT do gerador faz obter → compara a
   * `X-Versao-Base` → gravar, e só serializa dentro de uma janela (o `umaPorVez` é por app). Entre janelas, o
   * `gravar` que vem depois de um `obter` só grava se a linha ainda estiver na versão lida (update condicional no
   * banco): se outra janela gravou no meio, nenhuma linha muda e o PUT recebe o 409 do gerador, sem gravar por cima.
   *
   * Resta uma brecha pequena: um GET do mesmo cardápio, na mesma janela, que caia entre o `obter` e o `gravar` do
   * PUT (o GET não passa pelo `umaPorVez`) troca a versão lembrada pela mais nova.
   */
  const versaoLida = new Map<string, string>();

  const cardapios: CardapioRepo = {
    async listar() {
      const linhas = await todasAsPaginas(() =>
        doDono(t('cardapio_documento').select('cardapio_id, doc')).is('na_lixeira_em', null).order('cardapio_id'),
      );
      const lista: Cardapio[] = [];
      const problemas: string[] = [];
      for (const linha of linhas) {
        try {
          lista.push(conferir(linha.cardapio_id, linha.doc));
        } catch (erro) {
          if (!(erro instanceof ArquivoInvalido)) throw erro;
          problemas.push(erro.message);
        }
      }
      return { cardapios: lista, problemas };
    },

    async obter(id) {
      if (!idValido(id)) return null;
      // Só lembra a versão quando leu com sucesso. Cardápio não achado ou inválido NÃO apaga a versão lembrada: a
      // entrada velha falha seguro (409 no gravar); apagá-la deixaria um gravar posterior seguir o caminho
      // incondicional e ressuscitar um cardápio arquivado por outra janela.
      const { data, error } = await naLista(t('cardapio_documento').select('cardapio_id, doc'), id).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const cardapio = conferir(data.cardapio_id, data.doc);
      versaoLida.set(id, cardapio.atualizadoEm);
      return cardapio;
    },

    /**
     * O upsert por (dono, cardapio_id) fora da lixeira. O índice único é parcial e de expressão, e o `on_conflict` do
     * PostgREST não o alcança: atualiza a linha da lista e, sem ela, insere. Se outra janela inseriu no meio (23505),
     * atualiza a linha que ela criou.
     *
     * Depois de um `obter` (o PUT), só o update condicional à versão lida: nada de insert. Sem linha nessa versão, 409.
     */
    async gravar(cardapio) {
      if (!idValido(cardapio.id)) throw new Error(`id de cardápio inválido: ${cardapio.id}`);
      const base = versaoLida.get(cardapio.id);
      versaoLida.delete(cardapio.id);
      if (base !== undefined) {
        const { data, error } = await naLista(t('cardapio_documento').update({ doc: cardapio }), cardapio.id)
          .eq('doc->>atualizadoEm', base)
          .select('chave');
        if (error) throw error;
        if ((data ?? []).length === 0) throw new HTTPException(409, { message: MUDADO_EM_OUTRA_JANELA });
        return;
      }
      if (await atualizar(cardapio)) return;
      const { error } = await t('cardapio_documento').insert({ empresa_id: dono, cardapio_id: cardapio.id, doc: cardapio });
      if (!error) return;
      if (error.code === '23505' && (await atualizar(cardapio))) return;
      throw error;
    },

    async arquivar(id) {
      if (!idValido(id)) return false;
      // A linha sai da lista: a versão lembrada não vale mais (um gravar depois disto é um cardápio novo).
      versaoLida.delete(id);
      const { data, error } = await naLista(t('cardapio_documento').update({ na_lixeira_em: new Date().toISOString() }), id).select('chave');
      if (error) throw error;
      return (data ?? []).length > 0;
    },

    async listarLixeira() {
      const linhas = await todasAsPaginas(() =>
        doDono(t('cardapio_documento').select('chave, cardapio_id, doc, na_lixeira_em')).not('na_lixeira_em', 'is', null).order('chave'),
      );
      const guardados: CardapioNaLixeira[] = [];
      for (const linha of linhas) {
        try {
          guardados.push({ chave: linha.chave, apagadoEm: horaIso(linha.na_lixeira_em), cardapio: conferir(linha.cardapio_id, linha.doc) });
        } catch (erro) {
          // Como no gerador: o guardado que não dá para ler não aparece na Lixeira.
          if (!(erro instanceof ArquivoInvalido)) throw erro;
        }
      }
      return guardados;
    },

    async restaurar(chave) {
      if (!CHAVE_UUID.test(chave)) return 'naoExiste';
      const { data, error } = await naLixeira(t('cardapio_documento').select('cardapio_id, doc'), chave).maybeSingle();
      if (error) throw error;
      if (!data) return 'naoExiste';
      let cardapio: Cardapio;
      try {
        cardapio = conferir(data.cardapio_id, data.doc);
      } catch (erro) {
        if (erro instanceof ArquivoInvalido) return 'naoExiste';
        throw erro;
      }
      if (!idValido(cardapio.id)) return 'naoExiste';
      const existe = await naLista(t('cardapio_documento').select('chave'), cardapio.id);
      if (existe.error) throw existe.error;
      if ((existe.data ?? []).length > 0) return 'jaExiste';
      const volta = await naLixeira(t('cardapio_documento').update({ na_lixeira_em: null }), chave).select('chave');
      // Outra janela pôs o mesmo id na lista no meio: o índice único recusa, como o "já existe".
      if (volta.error?.code === '23505') return 'jaExiste';
      if (volta.error) throw volta.error;
      return (volta.data ?? []).length > 0 ? 'ok' : 'naoExiste';
    },

    async apagarDeVez(chave) {
      if (!CHAVE_UUID.test(chave)) return false;
      const { data, error } = await naLixeira(t('cardapio_documento').delete(), chave).select('chave');
      if (error) throw error;
      return (data ?? []).length > 0;
    },
  };

  // ------------------------------------------------------------ Configurações (uma linha por dono e chave)

  /** Sem linha, o valor vazio ou inicial do núcleo; linha fora do esquema aponta o motivo, como o arquivo do gerador. */
  function configuracao<T extends z.ZodTypeAny>(chave: ChaveDeConfig, esquema: T, vazia: z.output<T>) {
    return {
      async obter(): Promise<z.output<T>> {
        const { data, error } = await doDono(t('cardapio_config').select('doc')).eq('chave', chave).maybeSingle();
        if (error) throw error;
        if (!data) return structuredClone(vazia);
        const validado = validar(esquema, data.doc);
        if (validado.ok === false) throw new ArquivoInvalido(`O arquivo ${chave}.json está inválido: ${validado.erro}`);
        return validado.dados;
      },
      async gravar(biblioteca: z.output<T>) {
        const { error } = await t('cardapio_config').upsert({ empresa_id: dono, chave, doc: biblioteca }, { onConflict: 'empresa_id,chave' });
        if (error) throw error;
      },
    };
  }

  // ------------------------------------------------------------ Imagens (logo e fotos)

  const imagens: ImagemRepo = {
    /** A linha de cardapio_foto vai ANTES do objeto: é ela que deixa o dono subir o objeto (RLS do Storage). */
    async salvar(bytes, extensao) {
      const nome = `${crypto.randomUUID()}.${extensao}`;
      const tipo = TIPOS_DE_IMAGEM[extensao];
      const linha = await t('cardapio_foto').insert({ arquivo: nome, empresa_id: dono });
      if (linha.error) throw linha.error;
      const { error } = await supabase.storage.from(BUCKET).upload(nome, new Blob([bytes], { type: tipo }), { contentType: tipo, upsert: false });
      if (error) {
        // O upload falhou: desfaz na ordem da migração, o objeto (se chegou a ficar) ANTES da linha, para não sobrar
        // objeto sem linha (ele travaria o nome). O erro que sobe é o do upload.
        await supabase.storage.from(BUCKET).remove([nome]).catch(() => undefined);
        const desfeito = await doDono(t('cardapio_foto').delete()).eq('arquivo', nome);
        if (desfeito.error) console.error(`Não deu para tirar a linha da foto ${nome} depois do upload que falhou:`, desfeito.error);
        throw error;
      }
      return nome;
    },

    async obter(nome) {
      const partes = NOME_DE_IMAGEM.exec(nome);
      if (!partes) return null;
      const { data: linha, error: erroDaLinha } = await doDono(t('cardapio_foto').select('arquivo')).eq('arquivo', nome).maybeSingle();
      if (erroDaLinha) throw erroDaLinha;
      if (!linha) return null;
      const { data, error } = await supabase.storage.from(BUCKET).download(nome);
      if (error) {
        if (naoAchou(error)) return null;
        throw error;
      }
      return { bytes: new Uint8Array(await data.arrayBuffer()), tipo: TIPOS_DE_IMAGEM[partes[1] as ExtensaoImagem] };
    },
  };

  return {
    cardapios,
    formatos: configuracao('formatos', bibliotecaDeFormatosSchema, BIBLIOTECA_VAZIA),
    itens: configuracao('itens', bibliotecaDeItensSchema, BIBLIOTECA_DE_ITENS_VAZIA),
    pastas: configuracao('pastas', bibliotecaDePastasSchema, BIBLIOTECA_DE_PASTAS_VAZIA),
    paletas: configuracao('paletas', bibliotecaDePaletasSchema, BIBLIOTECA_DE_PALETAS_VAZIA),
    buffet: configuracao('buffet', perfilDoBuffetSchema, PERFIL_DO_BUFFET_VAZIO),
    servicos: configuracao('servicos', bibliotecaDeServicosSchema, BIBLIOTECA_DE_SERVICOS_VAZIA),
    adicionais: configuracao('adicionais', bibliotecaDeAdicionaisSchema, BIBLIOTECA_DE_ADICIONAIS_INICIAL),
    imagens,
  };
}

/** Os links assinados (2 h) das fotos do bucket `cardapios`, por nome do arquivo. Nome repetido vai uma vez só. */
export async function resolverUrlsDasFotos(arquivos: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  const nomes = [...new Set(arquivos)];
  if (nomes.length === 0) return urls;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(nomes, VALIDADE_DO_LINK);
  if (error) throw error;
  (data ?? []).forEach((d) => {
    if (d.path && d.signedUrl) urls.set(d.path, d.signedUrl);
  });
  return urls;
}
