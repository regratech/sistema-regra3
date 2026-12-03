import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Palette } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { useIdentidadeVisual } from '@/encomendas/dados/consultas-das-configuracoes';
import { chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { enderecoDoLogo, MAXIMO_DA_FRASE_DA_VITRINE, type ConjuntoDeCores, type IdentidadeVisual, type NovaIdentidadeVisual } from '@/encomendas/dominio/identidade-visual';
import { Alerta } from '../pedidos/alerta';
import { motivoDaFalha } from '../pedidos/regras';
import { ehLojaRegra3 } from '../produtos/produtos-regras';
import { Campo } from './campo';
import { CampoDoBanner } from './campo-do-banner';
import { CampoDoLogo, QuadroImportarLogo } from './campo-do-logo';
import { EscolhaDoConjunto } from './conjuntos-de-cores';
import { bannerParaEditar, bannerParaGravar, conjuntoEscolhido, conjuntoMarcado, soOQueMudou, useIdentidadeDaConta, type MudancasDaIdentidade } from './identidade-regras';
import { PreviaDaIdentidade } from './previa-da-identidade';
import { SecaoProdutosNaLoja } from './produtos-na-loja';
import { CorpoDaSecao, GrupoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao';
import { usePodeGravar } from './secao-regras';

/** A dica do logo fora da loja Regra 3, no lugar de "aparece o logo do sistema" (05/11/2026). */
const DICA_SEM_LOGO_DOS_OUTROS = 'Sem logo próprio, aparece o nome da loja.';

/**
 * Identidade visual: uma identidade só para todas as telas da loja (pedido da dona de 10/11/2026: as páginas dos clientes,
 * o ADM, a cozinha e o entregador; o Regra+ continua com as cores dele). Os logos, o banner e a frase da vitrine e o
 * conjunto de cores. Escolher muda só a prévia; "Salvar" grava só o que mudou (e o conjunto marcado).
 */
export function SecaoIdentidadeVisual() {
  const consultas = useQueryClient();
  const atual = useIdentidadeVisual();
  const pode = usePodeGravar();
  // a entrada diz qual é a loja; e, quando o endereço dela chega ou muda, os logos são desenhados com o novo
  const loja = useEntradaNasEncomendas().data?.loja;
  const ehRegra3 = ehLojaRegra3(loja?.id);
  // fora da loja Regra 3, sem logo próprio: "Importar logo" (05/11/2026) ou, para quem só vê, o nome escrito
  const semLogo = ehRegra3 ? undefined : pode ? <QuadroImportarLogo /> : <span className="min-w-0 truncate text-[15px] font-semibold">{loja?.nome}</span>;
  const guardado = atual.data;
  const { gravar, guardarNoCache } = useIdentidadeDaConta();
  const [mudancas, setMudancas] = useState<MudancasDaIdentidade>({});
  const gravando = useRef(false);
  const [salvo, setSalvo] = useState(false);
  const [rascunho, setRascunho] = useState<ConjuntoDeCores | null>(null);
  /** O guardado de agora, e não o do desenho em que o arquivo foi escolhido: uma gravação pode ter terminado no meio. */
  const guardadoAgora = () => consultas.getQueryData<IdentidadeVisual>(chavesDasEncomendas.identidade);
  const mudar = (parte: MudancasDaIdentidade | ((m: MudancasDaIdentidade, agora: IdentidadeVisual) => MudancasDaIdentidade)) => {
    const agora = guardadoAgora();
    if (!agora) return;
    // enquanto grava, o guardado vai mudar: voltar atrás também é uma mudança, para o próximo Salvar
    const comparar = !gravando.current;
    setMudancas((m) => {
      const nova = { ...m, ...(typeof parte === 'function' ? parte(m, agora) : parte) };
      return comparar ? soOQueMudou(nova, agora) : nova;
    });
    setSalvo(false);
  };

  const salvar = useMutation({
    mutationFn: ({ mudancas: { logo, logoEscuro, banner, frase }, conjunto }: { mudancas: MudancasDaIdentidade; conjunto: string }) =>
      gravar<IdentidadeVisual>('salvar', {
        conjunto,
        logo,
        logoEscuro,
        banner: banner && bannerParaGravar(banner),
        fraseDaVitrine: frase,
      } satisfies NovaIdentidadeVisual),
    onSuccess: (salva, { mudancas: enviado }) => {
      gravando.current = false;
      guardarNoCache(salva);
      // sai o que foi gravado; o que mudou enquanto gravava continua para o próximo Salvar
      const semOEnviado = (m: MudancasDaIdentidade): MudancasDaIdentidade => ({
        conjunto: m.conjunto === enviado.conjunto ? undefined : m.conjunto,
        logo: m.logo === enviado.logo ? undefined : m.logo,
        logoEscuro: m.logoEscuro === enviado.logoEscuro ? undefined : m.logoEscuro,
        banner: m.banner === enviado.banner ? undefined : m.banner,
        frase: m.frase === enviado.frase ? undefined : m.frase,
      });
      setMudancas((m) => soOQueMudou(semOEnviado(m), salva));
      setSalvo(true);
    },
    onError: () => {
      gravando.current = false;
      const agora = guardadoAgora();
      if (agora) setMudancas((m) => soOQueMudou(m, agora));
    },
  });

  const secao = (conteudo: ReactNode) => (
    <SecaoDeConfiguracao titulo="Identidade visual" icone={Palette}>
      {() => conteudo}
    </SecaoDeConfiguracao>
  );
  if (atual.isLoading)
    return secao(
      <CorpoDaSecao>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
      </CorpoDaSecao>,
    );
  if (!guardado)
    return secao(
      <CorpoDaSecao>
        <Alerta className="mb-0">Não foi possível carregar a identidade visual.</Alerta>
      </CorpoDaSecao>,
    );

  const conjunto = conjuntoEscolhido(mudancas.conjunto, guardado);
  const claro = mudancas.logo === null ? undefined : (mudancas.logo ?? (guardado.logo && enderecoDoLogo(guardado.logo)));
  const escuro = mudancas.logoEscuro === null ? undefined : (mudancas.logoEscuro ?? (guardado.logoEscuro && enderecoDoLogo(guardado.logoEscuro, 'escuro')));
  const frase = mudancas.frase ?? guardado.fraseDaVitrine ?? '';
  const mudou =
    conjunto !== guardado.conjunto ||
    mudancas.logo !== undefined ||
    mudancas.logoEscuro !== undefined ||
    mudancas.banner !== undefined ||
    frase.trim() !== (guardado.fraseDaVitrine ?? '');

  return secao(
    <>
      <CorpoDaSecao className="gap-6">
        <GrupoDaSecao titulo="Logos" descricao="O logo da loja no modo claro e no modo escuro.">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CampoDoLogo
              fundo="claro"
              titulo="Logo para fundo claro"
              dica={claro ? 'Aparece no modo claro.' : `Aparece no modo claro. ${ehRegra3 ? 'Sem logo próprio, aparece o logo do sistema.' : DICA_SEM_LOGO_DOS_OUTROS}`}
              claro={claro}
              escuro={escuro}
              semLogo={semLogo}
              aoEscolher={(logo) => mudar({ logo })}
              // sem logo guardado, tirar o arquivo recém-escolhido é só desistir dele (`soOQueMudou`)
              aoRemover={() => mudar({ logo: null })}
            />
            <CampoDoLogo
              fundo="escuro"
              titulo="Logo para fundo escuro"
              dica={
                escuro
                  ? 'Aparece no modo escuro.'
                  : `Opcional. Aparece no modo escuro. ${claro ? 'Sem ele, o modo escuro usa o logo para fundo claro sobre uma etiqueta clara.' : ehRegra3 ? 'Sem ele, aparece o logo do sistema.' : DICA_SEM_LOGO_DOS_OUTROS}`
              }
              claro={claro}
              escuro={escuro}
              semLogo={semLogo}
              aoEscolher={(logoEscuro) => mudar({ logoEscuro })}
              aoRemover={() => mudar({ logoEscuro: null })}
            />
          </div>
        </GrupoDaSecao>

        <GrupoDaSecao titulo="Cores" descricao="Um só conjunto de cores para a vitrine, o ADM, a cozinha e o entregador.">
          <EscolhaDoConjunto
            marcado={conjunto}
            guardado={guardado}
            aoMarcar={(id) => mudar({ conjunto: id })}
            aoMudarRascunho={setRascunho}
          />
        </GrupoDaSecao>

        <GrupoDaSecao titulo="Prévia" descricao="Como ficam as cores e o logo antes de salvar.">
          <PreviaDaIdentidade conjunto={rascunho ?? conjuntoMarcado(conjunto, guardado.proprios ?? [])} logo={claro} logoEscuro={escuro} semLogo={semLogo} />
          <p className="text-[13px] text-muted-foreground" role="status">
            {rascunho ? 'A prévia mostra o conjunto que você está montando.' : mudou ? 'A prévia mostra a escolha. As telas só mudam ao salvar.' : 'As telas já usam este conjunto e este logo.'}
          </p>
        </GrupoDaSecao>

        <GrupoDaSecao titulo="Banner" descricao="As fotos ou os vídeos do alto da vitrine.">
          <CampoDoBanner
            banner={mudancas.banner ?? bannerParaEditar(guardado)}
            capa={guardado.capa}
            aoMudar={(mudarBanner) => mudar((m, agora) => ({ banner: mudarBanner(m.banner ?? bannerParaEditar(agora)) }))}
          />
        </GrupoDaSecao>

        <GrupoDaSecao titulo="Vitrine" descricao="A frase da capa e do rodapé da vitrine.">
          <div className="grid gap-1.5">
            <Campo rotulo="Frase da vitrine" value={frase} maxLength={MAXIMO_DA_FRASE_DA_VITRINE} onChange={(e) => mudar({ frase: e.target.value })} />
            <p className="text-[12px] text-muted-foreground">Uma frase curta que aparece na vitrine, com até {MAXIMO_DA_FRASE_DA_VITRINE} caracteres.</p>
          </div>
        </GrupoDaSecao>

        {salvar.isError && <Alerta className="mb-0">{motivoDaFalha(salvar.error)}</Alerta>}
      </CorpoDaSecao>
      <RodapeDaSecao
        rotulo="Salvar identidade visual"
        salvo={salvo && !mudou}
        desabilitado={salvar.isPending || !mudou}
        aoClicar={() => {
          gravando.current = true;
          salvar.mutate({ mudancas, conjunto });
        }}
      />
    </>,
  );
}

/** A aba Identidade visual das Configurações da loja: os dois cartões, na ordem de hoje. */
export function IdentidadeVisualDaLoja() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <SecaoIdentidadeVisual />
      <SecaoProdutosNaLoja />
    </div>
  );
}
