import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { indexarCatalogo } from '@/cardapios/nucleo/catalogo';
import type { BibliotecaDeFormatos } from '@/cardapios/nucleo/formatos';
import type { BibliotecaDeItens } from '@/cardapios/nucleo/itens-proprios';
import type { PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';
import type { BibliotecaDeServicos } from '@/cardapios/nucleo/servicos-proprios';
import { comEscritaBrasileira, type BibliotecaDeAdicionais } from '@/cardapios/nucleo/adicionais';
import type { BibliotecaDePaletas } from '@/cardapios/nucleo/paletas-salvas';
import type { BibliotecaDePastas } from '@/cardapios/nucleo/pastas';
import { api, ErroApi, prepararImagens } from '@/cardapios/dados/api';

export const chaves = {
  catalogo: ['catalogo'] as const,
  cardapios: ['cardapios'] as const,
  lixeira: ['lixeira'] as const,
  cardapio: (id: string) => ['cardapio', id] as const,
  impressao: (id: string) => ['impressao', id] as const,
  formatos: ['formatos'] as const,
  itens: ['itens'] as const,
  pastas: ['pastas'] as const,
  paletas: ['paletas'] as const,
  buffet: ['buffet'] as const,
  servicos: ['servicos'] as const,
  adicionais: ['adicionais'] as const,
};

/** Catálogo já indexado (não muda enquanto o app está aberto). */
export function useCatalogo() {
  return useQuery({ queryKey: chaves.catalogo, queryFn: async () => indexarCatalogo(await api.catalogo()), staleTime: Infinity });
}

export function useCardapios() {
  return useQuery({ queryKey: chaves.cardapios, queryFn: api.cardapios });
}

/** Cardápio aberto: sempre lido de novo ao abrir, e nunca relido por cima da edição em andamento. */
export function useCardapio(id: string) {
  return useQuery({
    queryKey: chaves.cardapio(id),
    queryFn: () => api.cardapio(id),
    gcTime: 0,
    staleTime: Infinity,
    // Da tela curta para os 6 passos (e de volta) a consulta é a mesma e não é descartada: lê de novo ao abrir.
    refetchOnMount: 'always',
    retry: (tentativas, erro) => !(erro instanceof ErroApi && erro.status === 404) && tentativas < 1,
  });
}

/**
 * Cardápio da impressão da proposta: sempre lido de novo, nunca da cópia da tela do cardápio (que é a de quando
 * ele foi aberto). A leitura espera o envio que a tela fez ao fechar.
 */
export function useCardapioParaImprimir(id: string) {
  return useQuery({ queryKey: chaves.impressao(id), queryFn: () => api.cardapio(id), gcTime: 0, staleTime: 0, retry: false });
}

/** Biblioteca de formatos: os formatos próprios da equipe e os nomes trocados dos formatos da Regra 3. */
export function useFormatos() {
  return useQuery({ queryKey: chaves.formatos, queryFn: api.formatos });
}

export function useCriarCardapio() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: api.criarCardapio,
    onSuccess: () => cliente.invalidateQueries({ queryKey: chaves.cardapios }),
  });
}

/** "Usar para um cliente": cria a proposta do cliente a partir de um cardápio pronto. */
export function useUsarParaCliente() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: api.usarParaCliente,
    onSuccess: () => cliente.invalidateQueries({ queryKey: chaves.cardapios }),
  });
}

/** Renomeia pela lista: lê o cardápio guardado e grava com o nome novo, com a conferência de versão. */
export function useRenomearCardapio() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: ({ id, nome }: { id: string; nome: string }) => api.renomearCardapio(id, nome),
    onSuccess: () => cliente.invalidateQueries({ queryKey: chaves.cardapios }),
  });
}

/** Depois de apagar, restaurar ou apagar de vez, a lista e a Lixeira são lidas de novo. */
function useMudarLixeira(mutationFn: (valor: string) => Promise<void>) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => Promise.all([cliente.invalidateQueries({ queryKey: chaves.cardapios }), cliente.invalidateQueries({ queryKey: chaves.lixeira })]),
  });
}

/** Apagar: o cardápio vai para a Lixeira. */
export const useArquivarCardapio = () => useMudarLixeira(api.arquivarCardapio);

/** Os cardápios apagados. */
export function useLixeira() {
  return useQuery({ queryKey: chaves.lixeira, queryFn: api.lixeira });
}

export const useRestaurarCardapio = () => useMudarLixeira(api.restaurarCardapio);
export const useApagarDeVez = () => useMudarLixeira(api.apagarDeVez);

/**
 * Muda a biblioteca de formatos: a mudança vale sobre a biblioteca guardada agora (não sobre a que a tela tem), uma
 * mudança por vez; assim, o que outra janela gravou não se perde.
 */
export function useSalvarFormatos() {
  const cliente = useQueryClient();
  return useMutation({
    scope: { id: 'formatos' },
    mutationFn: async (mudar: (atual: BibliotecaDeFormatos) => BibliotecaDeFormatos) => api.salvarFormatos(mudar(await api.formatos())),
    onSuccess: (biblioteca) => cliente.setQueryData(chaves.formatos, biblioteca),
  });
}

/** Itens cadastrados pela equipe no Banco de itens. */
export function useItensProprios() {
  return useQuery({ queryKey: chaves.itens, queryFn: api.itens });
}

/** Muda os itens da equipe sobre os guardados agora (não sobre os que a tela tem), uma mudança por vez, como nos formatos. */
export function useSalvarItensProprios() {
  const cliente = useQueryClient();
  return useMutation({
    scope: { id: 'itens' },
    mutationFn: async (mudar: (atual: BibliotecaDeItens) => BibliotecaDeItens) => api.salvarItens(mudar(await api.itens())),
    onSuccess: (biblioteca) => cliente.setQueryData(chaves.itens, biblioteca),
  });
}

/** Pastas de Meus cardápios. */
export function usePastas() {
  return useQuery({ queryKey: chaves.pastas, queryFn: api.pastas });
}

/** Muda as pastas sobre as guardadas agora (não sobre as que a tela tem), uma mudança por vez, como nos formatos. */
export function useSalvarPastas() {
  const cliente = useQueryClient();
  return useMutation({
    scope: { id: 'pastas' },
    mutationFn: async (mudar: (atual: BibliotecaDePastas) => BibliotecaDePastas) => api.salvarPastas(mudar(await api.pastas())),
    onSuccess: (biblioteca) => cliente.setQueryData(chaves.pastas, biblioteca),
  });
}

// MUDANÇA NO REGRA+: depois do envio, a url assinada da imagem nova é preparada (`prepararImagens`) antes de a mutação
// terminar. No gerador o servidor servia /api/uploads/<arquivo> e a url já existia; aqui o bucket é privado e a url vem
// de `resolverUrlsDasFotos`, então sem isto a foto ou o logo recém-enviados ficavam sem imagem até recarregar.
// Se preparar falhar, o envio já deu certo: a imagem fica sem url até a próxima abertura, e o envio não é dado como falho.
export function useEnviarImagem() {
  return useMutation({
    mutationFn: async (arquivo: File) => {
      const enviada = await api.enviarImagem(arquivo);
      await prepararImagens([enviada.arquivo]).catch(() => undefined);
      return enviada;
    },
  });
}

/** Meu buffet: o nome, os contatos e os logos, os mesmos em todos os cardápios (pedido de 01/10/2026). */
// MUDANÇA NO REGRA+: ao abrir o buffet, a url do logo guardado é preparada antes de a tela desenhar (o bucket é privado e
// a url assinada vence em 2 h; cada leitura renova). Sem a url, o logo some como num buffet sem logo.
export function useBuffet() {
  return useQuery({
    queryKey: chaves.buffet,
    queryFn: async () => {
      const perfil = await api.buffet();
      if (perfil.logoClaro) await prepararImagens([perfil.logoClaro]).catch(() => undefined);
      return perfil;
    },
    staleTime: 60_000,
  });
}

export function useSalvarBuffet() {
  const cliente = useQueryClient();
  return useMutation({
    scope: { id: 'buffet' },
    mutationFn: (perfil: PerfilDoBuffet) => api.salvarBuffet(perfil),
    onSuccess: (perfil) => cliente.setQueryData(chaves.buffet, perfil),
  });
}

/** Serviços criados pelo dono do buffet, para marcar em qualquer cardápio (pedido de 02/10/2026). */
export function useServicosProprios() {
  return useQuery({ queryKey: chaves.servicos, queryFn: api.servicos, staleTime: 60_000 });
}

/** Muda os serviços do dono sobre os guardados agora (não sobre os que a tela tem), uma mudança por vez, como nos formatos. */
export function useSalvarServicosProprios() {
  const cliente = useQueryClient();
  return useMutation({
    scope: { id: 'servicos' },
    mutationFn: async (mudar: (atual: BibliotecaDeServicos) => BibliotecaDeServicos) => api.salvarServicos(mudar(await api.servicos())),
    onSuccess: (biblioteca) => cliente.setQueryData(chaves.servicos, biblioteca),
  });
}

/** Banco de adicionais da proposta do cliente (pedido de 02/10/2026). */
export function useAdicionais() {
  // Os textos no padrão brasileiro (pedido da dona de 26/10/2026), mesmo num banco gravado antes
  return useQuery({ queryKey: chaves.adicionais, queryFn: api.adicionais, staleTime: 60_000, select: (banco) => ({ ...banco, adicionais: banco.adicionais.map(comEscritaBrasileira) }) });
}

/** Muda o banco de adicionais sobre o guardado agora (não sobre o que a tela tem), uma mudança por vez, como nos formatos. */
export function useSalvarAdicionais() {
  const cliente = useQueryClient();
  return useMutation({
    scope: { id: 'adicionais' },
    mutationFn: async (mudar: (atual: BibliotecaDeAdicionais) => BibliotecaDeAdicionais) => api.salvarAdicionais(mudar(await api.adicionais())),
    onSuccess: (biblioteca) => cliente.setQueryData(chaves.adicionais, biblioteca),
  });
}

/** Conjuntos de cores salvos pela equipe. */
export function usePaletasSalvas() {
  return useQuery({ queryKey: chaves.paletas, queryFn: api.paletas });
}

/** Muda os conjuntos de cores sobre os guardados agora, uma mudança por vez, como nas pastas. */
export function useSalvarPaletas() {
  const cliente = useQueryClient();
  return useMutation({
    scope: { id: 'paletas' },
    mutationFn: async (mudar: (atual: BibliotecaDePaletas) => BibliotecaDePaletas) => api.salvarPaletas(mudar(await api.paletas())),
    onSuccess: (biblioteca) => cliente.setQueryData(chaves.paletas, biblioteca),
  });
}

// MUDANÇA NO REGRA+: o QueryClient é o do app inteiro, então a troca de dono não pode apagar tudo. Estas são as consultas dos
// Cardápios que dependem do dono (tudo menos o catálogo, que é o mesmo para todos). O Regra+ também usa ['itens', tipo]
// (duas posições), por isso as chaves de uma posição só valem com uma posição.
const CHAVES_DO_DONO = ['cardapios', 'lixeira', 'formatos', 'itens', 'pastas', 'paletas', 'buffet', 'servicos', 'adicionais'];
const CHAVES_DO_DONO_COM_ID = ['cardapio', 'impressao', 'capa-do-cartao'];

/** A consulta é dos Cardápios e guarda dados do dono atual (some quando o dono muda). */
export function consultaDoDono(chave: readonly unknown[]): boolean {
  const [primeira] = chave;
  if (typeof primeira !== 'string') return false;
  return (chave.length === 1 && CHAVES_DO_DONO.includes(primeira)) || CHAVES_DO_DONO_COM_ID.includes(primeira);
}
