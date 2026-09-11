// Ações ao vivo: a outra aba (e o colega) veem a mudança sem apertar F5.
//
// Depois da correção do "360", mudar o status num lugar já marcava as telas
// irmãs como velhas — e isso resolve quem ABRE a tela depois. Não resolvia quem
// já estava com ela aberta: outra aba do mesmo usuário, ou duas pessoas olhando
// o mesmo buffet. Era a reclamação literal: "atualização só aparece em outra
// página se eu atualizar ela".
//
// Aqui o app assina os avisos do Supabase Realtime para as duas tabelas de
// ação. O aviso não traz a tela pronta: ele só diz "mexeram em ação", e quem
// busca de novo é o React Query, com a RLS de sempre. Por isso ninguém passa a
// enxergar dado de outro buffet — o Realtime aplica as mesmas políticas antes
// de entregar o aviso, e a busca que vem depois aplica de novo.
//
// UM ouvinte para o app inteiro (montado no App.tsx), não um por tela: são
// dezenas de telas e a conexão é uma só.
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { invalidarAcoesDeCampanha, invalidarAcoesDeOperacao } from '@/lib/acoes-sync';
import { digitandoAgora, esperaDaRajada, FOLGA_DIGITACAO_MS } from '@/lib/acoes-ao-vivo';

/** O que o Realtime manda; só olhamos o necessário. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Aviso = { eventType: string; new?: any; old?: any };

export function useAcoesAoVivo(ligado: boolean) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!ligado) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let inicioDaRajada = 0;
    let temCampanha = false;
    let temOperacao = false;
    let mudouResponsavel = false;
    let jaConectou = false;

    function atualizar() {
      // Escrevendo? O aviso ESPERA. Buscar agora traria o texto do servidor
      // (ainda sem as últimas teclas) por cima do que está sendo digitado.
      // Nada se perde: continua pendente e sai quando a pessoa parar.
      if (digitandoAgora()) {
        timer = setTimeout(atualizar, FOLGA_DIGITACAO_MS);
        return;
      }
      const campanha = temCampanha;
      const operacao = temOperacao;
      const responsavel = mudouResponsavel;
      temCampanha = temOperacao = mudouResponsavel = false;
      inicioDaRajada = 0;
      if (campanha) {
        invalidarAcoesDeCampanha(qc, { refazerAgora: true, responsavelMudou: responsavel });
      }
      if (operacao) invalidarAcoesDeOperacao(qc, { refazerAgora: true });
    }

    function agendar() {
      if (!inicioDaRajada) inicioDaRajada = Date.now();
      clearTimeout(timer);
      timer = setTimeout(atualizar, esperaDaRajada(Date.now() - inicioDaRajada));
    }

    const receberCampanha = (aviso: Aviso) => {
      temCampanha = true;
      // Trocar o responsável mexe no filtro "minhas campanhas", que é uma
      // consulta à parte. Dá para saber exatamente porque a tabela guarda a
      // linha inteira no log (replica identity full) — sem isso teríamos de
      // derrubar esse filtro a cada aviso, por via das dúvidas.
      if (aviso.eventType !== 'UPDATE' || aviso.old?.responsible !== aviso.new?.responsible) {
        mudouResponsavel = true;
      }
      agendar();
    };

    const receberOperacao = () => {
      temOperacao = true;
      agendar();
    };

    const canal = supabase
      .channel('acoes-ao-vivo')
      .on(
        'postgres_changes' as never,
        { event: '*', schema: 'calendario', table: 'actions' } as never,
        receberCampanha as never,
      )
      .on(
        'postgres_changes' as never,
        { event: '*', schema: 'calendario', table: 'operacao_acoes' } as never,
        receberOperacao as never,
      )
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        // RECONEXÃO. Enquanto o socket esteve fora do ar (celular bloqueado,
        // wi-fi trocado), os avisos daquele intervalo não ficam guardados: eles
        // simplesmente não chegam. Então, ao voltar, tratamos como se tudo
        // tivesse mudado. Na PRIMEIRA conexão não: a tela acabou de buscar.
        if (jaConectou) {
          temCampanha = temOperacao = mudouResponsavel = true;
          agendar();
        }
        jaConectou = true;
      });

    return () => {
      clearTimeout(timer);
      supabase.removeChannel(canal);
    };
  }, [ligado, qc]);
}
