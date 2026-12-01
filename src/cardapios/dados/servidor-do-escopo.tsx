// Cardápios (parte 1, Task 5): liga o servidor do gerador (que roda aqui no navegador) ao escopo do usuário.
// A cada troca de dono (buffet, Regra 3 = nulo, ou o admin vendo como um buffet) monta UM app com UM par de
// repositórios (o repositório guarda as versões lidas, que tornam o 409 entre janelas atômico) e limpa o cache do
// React Query dos cardápios. O próprio componente põe o escopo do admin (`ComEscopoDoAdmin`) em volta.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ComEscopoDoAdmin } from '@/hooks/use-precificacao-escopo';
import { useCardapiosEscopo } from '@/cardapios/dados/escopo-dos-cardapios';
import { criarApp } from '@/cardapios/servidor/app';
import { consultaDoDono } from '@/cardapios/lib/consultas';
import { aguardarPedidos, ligarServidor, ligarUrls } from '@/cardapios/dados/api';
import { repositoriosNoSupabase, resolverUrlsDasFotos } from '@/cardapios/dados/repositorios-supabase';
import { PARTES_DO_CATALOGO, validarCatalogo } from '@/cardapios/nucleo/validar-catalogo';
import type { Catalogo } from '@/cardapios/nucleo/modelo';

/**
 * Os JSON de `src/cardapios/catalogo/`, conferidos como no `carregarCatalogo` do gerador. O import dinâmico põe o
 * catálogo (~690 KB) num pedaço à parte, que só baixa quando os cardápios são abertos.
 */
// eslint-disable-next-line react-refresh/only-export-components -- a Task 5 pede as duas exportações neste arquivo
export async function carregarCatalogoDoCodigo(): Promise<Catalogo> {
  const dados: Record<string, unknown> = {};
  for (const parte of PARTES_DO_CATALOGO) {
    dados[parte] = (await import(`../catalogo/${parte}.json`)).default;
  }
  return validarCatalogo(dados);
}

let catalogoEmCarga: Promise<Catalogo> | null = null;
/** Uma carga só por sessão; se falhar, a próxima tentativa recomeça. */
function catalogoDoCodigo(): Promise<Catalogo> {
  catalogoEmCarga ??= carregarCatalogoDoCodigo().catch((erro) => {
    catalogoEmCarga = null;
    throw erro;
  });
  return catalogoEmCarga;
}

/**
 * De onde vêm os repositórios do servidor. O app usa o Supabase (o padrão abaixo); a prévia (harness-cardapios.html) troca
 * por repositórios em memória, sem rede e sem login, e monta as mesmas telas por cima. MUDANÇA NO REGRA+ (Task 9).
 */
export interface FonteDoServidor {
  /** O app Hono de um dono (nulo = Regra 3). Quem chama guarda o resultado: um app por [catálogo, dono]. */
  criarApp: (catalogo: Catalogo, dono: string | null) => ReturnType<typeof criarApp>;
  /** A url de cada foto guardada (`ligarUrls`). */
  resolverUrls: (arquivos: string[]) => ReturnType<typeof resolverUrlsDasFotos>;
}

const FONTE_DO_SUPABASE: FonteDoServidor = {
  criarApp: (catalogo, dono) => criarApp({ catalogo, ...repositoriosNoSupabase(dono) }),
  resolverUrls: (arquivos) => resolverUrlsDasFotos(arquivos),
};

// eslint-disable-next-line react-refresh/only-export-components -- o contexto mora com o servidor que o lê
export const FonteDoServidorContext = createContext<FonteDoServidor>(FONTE_DO_SUPABASE);

function Spinner() {
  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8">
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    </div>
  );
}

export function ServidorDosCardapios({ children, aoTrocarDeDono }: { children: ReactNode; aoTrocarDeDono?: () => void }) {
  return (
    <ComEscopoDoAdmin>
      <ServidorDoEscopo aoTrocarDeDono={aoTrocarDeDono}>{children}</ServidorDoEscopo>
    </ComEscopoDoAdmin>
  );
}

function ServidorDoEscopo({ children, aoTrocarDeDono }: { children: ReactNode; aoTrocarDeDono?: () => void }) {
  const { dono: empresaId, pronto, erro } = useCardapiosEscopo();
  const qc = useQueryClient();
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [falha, setFalha] = useState<Error | null>(null);
  const [ligado, setLigado] = useState<unknown>(null);
  const fonte = useContext(FonteDoServidorContext);

  useEffect(() => {
    let vivo = true;
    catalogoDoCodigo().then(
      (c) => vivo && setCatalogo(c),
      (e) => vivo && setFalha(e instanceof Error ? e : new Error(String(e))),
    );
    return () => {
      vivo = false;
    };
  }, []);

  // Um app (e um par de repositórios) por [catalogo, dono], nunca por pedido nem por `pronto`. MUDANÇA NO REGRA+
  // (pendência da parte 1): antes `pronto` entrava aqui e um `pronto` que piscava recriava o app e os repositórios (e a
  // versão que eles guardam para o 409). Agora `pronto` só decide se os filhos aparecem.
  const app = useMemo(() => {
    if (!catalogo) return null;
    return fonte.criarApp(catalogo, empresaId);
  }, [catalogo, empresaId, fonte]);

  // O admin trocou de buffet no seletor com algo aberto: as telas já foram desmontadas (abaixo), e quem montou o
  // servidor decide para onde ir. Só conta a troca entre dois donos já prontos (o dono nulo de antes de carregar não é troca).
  const ultimoDono = useRef<{ dono: string | null } | null>(null);
  const aoTrocar = useRef(aoTrocarDeDono);
  useEffect(() => {
    aoTrocar.current = aoTrocarDeDono;
  }, [aoTrocarDeDono]);
  // `donoDasTelas`: de quem são as telas que podem aparecer; só muda depois de `aoTrocar`, para o cardápio do dono
  // anterior não piscar sob o dono novo.
  const [donoDasTelas, setDonoDasTelas] = useState<{ dono: string | null } | null>(null);
  useEffect(() => {
    if (!pronto) return;
    if (ultimoDono.current && ultimoDono.current.dono !== empresaId) aoTrocar.current?.();
    ultimoDono.current = { dono: empresaId };
    setDonoDasTelas({ dono: empresaId });
  }, [pronto, empresaId]);

  // Os filhos só aparecem depois de o app do dono atual estar ligado e o cache do dono anterior, limpo.
  // MUDANÇA NO REGRA+: antes de religar espera os pedidos em andamento (ver `aguardarPedidos`); as telas já saíram.
  useEffect(() => {
    if (!app) return;
    let vivo = true;
    aguardarPedidos().then(() => {
      if (!vivo) return;
      ligarServidor(app);
      ligarUrls(fonte.resolverUrls);
      qc.removeQueries({ predicate: (consulta) => consultaDoDono(consulta.queryKey) }); // MUDANÇA NO REGRA+: todas as consultas do dono (buffet, itens, pastas...), não só a lista
      setLigado(app);
    });
    return () => {
      vivo = false;
    };
  }, [app, qc, fonte]);

  if (erro || falha) {
    return (
      <p className="mx-auto max-w-7xl px-4 py-6 text-sm text-destructive md:px-8">
        Não foi possível abrir os cardápios: {String((erro as Error | null)?.message ?? falha?.message)}
      </p>
    );
  }
  if (!pronto || !app || ligado !== app || donoDasTelas?.dono !== empresaId) return <Spinner />;
  return <>{children}</>;
}
