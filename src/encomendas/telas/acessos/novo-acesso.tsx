import { ArrowLeft, Bike, ChefHat, type LucideIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { ContaDaEquipe, PerfilDaEquipe } from '@/encomendas/dominio/usuarios';
import { SOBRETITULO } from '../pedido/estilos';
import { motivoDaFalha } from '../pedidos/regras';
import { Janela } from '../producao/janela';
import { FormularioDaConta } from './formulario-da-conta';
import { FormularioDoEntregador } from './formulario-do-entregador';
import { useGravarAcesso } from './usar-gravar-acesso';

const TIPOS_DO_NOVO_ACESSO: { perfil: PerfilDaEquipe; nome: string; descricao: string; Icone: LucideIcon }[] = [
  { perfil: 'cozinha', nome: 'Cozinha', descricao: 'Vê as comandas e faz as etapas.', Icone: ChefHat },
  { perfil: 'entregador', nome: 'Entregador', descricao: 'Vê as próprias entregas no celular.', Icone: Bike },
];

/**
 * "Novo acesso": a janela pergunta primeiro o tipo (Cozinha ou Entregador) e depois mostra só os campos daquele perfil: na
 * Cozinha, os da conta (nome, contato, e-mail e senha); no Entregador, o cadastro inteiro dele com o e-mail e a senha
 * obrigatórios. O servidor confere o e-mail (não pode ser de outra conta) e cria o acesso com o papel certo.
 */
export function JanelaNovoAcesso({ aoFechar, membros }: { aoFechar(): void; membros: ContaDaEquipe[] }) {
  const idDaPergunta = useId();
  const [tipo, setTipo] = useState<PerfilDaEquipe | null>(null);
  const daCozinha = useGravarAcesso('usuarios');
  const doEntregador = useGravarAcesso('entregadores');
  /** O que foi enviado (com a senha) e o erro saem da memória. */
  function esquecer() {
    daCozinha.reset();
    doEntregador.reset();
  }
  function fechar() {
    esquecer();
    aoFechar();
  }
  const escolhido = TIPOS_DO_NOVO_ACESSO.find((t) => t.perfil === tipo);

  return (
    <Janela titulo="Novo acesso" aoFechar={fechar} classe={tipo === 'entregador' ? 'max-w-xl' : undefined}>
      {!escolhido ? (
        <div role="group" aria-labelledby={idDaPergunta} className="grid grid-cols-1 gap-3 px-6 py-5">
          <p id={idDaPergunta} className={SOBRETITULO}>
            Que tipo de acesso?
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TIPOS_DO_NOVO_ACESSO.map(({ perfil, nome, descricao, Icone }) => (
              <button
                key={perfil}
                type="button"
                onClick={() => setTipo(perfil)}
                className="grid min-w-0 justify-items-start gap-1.5 rounded-xl border border-border/80 bg-card p-4 text-left text-sm transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icone className="h-5 w-5 text-primary" aria-hidden />
                <span className="font-semibold">{nome}</span>
                <span className="text-muted-foreground">{descricao}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1">
          <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-3">
            <p className="text-sm text-muted-foreground">{escolhido.nome}</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-mr-2"
              onClick={() => {
                esquecer();
                setTipo(null);
              }}
            >
              <ArrowLeft aria-hidden />
              Trocar o tipo
            </Button>
          </div>
          {tipo === 'cozinha' ? (
            <FormularioDaConta
              outros={membros}
              salvando={daCozinha.isPending}
              erro={daCozinha.isError ? motivoDaFalha(daCozinha.error) : undefined}
              aoCancelar={fechar}
              aoSalvar={(d) => daCozinha.mutate(d, { onSuccess: fechar })}
            />
          ) : (
            <FormularioDoEntregador
              novoAcesso
              salvando={doEntregador.isPending}
              erro={doEntregador.isError ? motivoDaFalha(doEntregador.error) : undefined}
              aoCancelar={fechar}
              aoSalvar={(d) => doEntregador.mutate(d, { onSuccess: fechar })}
            />
          )}
        </div>
      )}
    </Janela>
  );
}
