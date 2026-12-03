import { SecaoAvaliacoesNaLoja } from './avaliacoes-na-loja';
import { SecaoContatoDoResponsavel } from './contato-do-responsavel';
import { SecaoNomeDaLoja } from './nome-da-loja';
import { SecaoPagamento } from './pagamento';
import { SecaoRodapeDaLoja } from './rodape-da-loja';
import { SuaVitrine } from './sua-vitrine';
import { SecaoVitrineAberta } from './vitrine-aberta';

/** Configurações da loja › Informações da loja: os cartões na ordem de hoje, cada um com o próprio Salvar. */
export function InformacoesDaLoja() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <SuaVitrine />
      <SecaoVitrineAberta />
      <SecaoAvaliacoesNaLoja />
      <SecaoNomeDaLoja />
      <SecaoPagamento />
      <SecaoRodapeDaLoja />
      <SecaoContatoDoResponsavel />
    </div>
  );
}
