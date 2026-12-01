import { useEffect, useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/cardapios/componentes/pagina';
import { Input } from '@/components/ui/input';
import type { PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';
import { useBuffet, useSalvarBuffet } from '@/cardapios/lib/consultas';
import { formatarTelefone } from '@/cardapios/lib/formato';
import { CampoDeFoto } from '../proposta/campos';

type CampoDeTexto = 'nome' | 'instagram' | 'telefone';

const CAMPOS: { campo: CampoDeTexto; rotulo: string; vazio: string }[] = [
  { campo: 'nome', rotulo: 'Nome do buffet ou chef', vazio: 'Nome do buffet/chef' },
  { campo: 'instagram', rotulo: 'Instagram', vazio: '@seuinstagram' },
  { campo: 'telefone', rotulo: 'Telefone', vazio: '(11) 99999-9999' },
];

/**
 * Tela "Meu buffet" (pedido de 01/10/2026): o nome, o Instagram, o telefone e o logo do buffet, guardados uma vez e
 * usados em todos os cardápios e propostas. Cada campo grava ao sair dele; o logo, ao enviar. É um logo só (decisão
 * da dona de 06/10/2026), em todas as páginas.
 */
export function MeuBuffet() {
  const consulta = useBuffet();
  const salvar = useSalvarBuffet();
  const [perfil, setPerfil] = useState<PerfilDoBuffet | null>(null);
  useEffect(() => {
    if (consulta.data && perfil === null) setPerfil(consulta.data);
  }, [consulta.data, perfil]);

  if (consulta.error) return <Alerta>Não deu para abrir os dados do buffet: {consulta.error.message}</Alerta>;
  if (!perfil) return <Carregando texto="Abrindo o buffet…" />;

  const gravar = (mudanca: Partial<PerfilDoBuffet>) => {
    const novo = { ...perfil, ...mudanca };
    setPerfil(novo);
    salvar.mutate(novo);
  };

  return (
    <section>
      <Cabecalho titulo="Meu buffet" texto="O nome, os contatos e o logo que aparecem em todos os cardápios e propostas. O que muda de um para outro é só o cliente." />
      {salvar.error && <Alerta>Não deu para guardar: {salvar.error.message}</Alerta>}
      <div className="cartao flex max-w-[760px] flex-col gap-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {CAMPOS.map(({ campo, rotulo, vazio }) => (
            <label key={campo} className="flex min-w-0 flex-col gap-1.5 text-[13px] font-medium text-muted-foreground">
              {rotulo}
              <Input
                value={perfil[campo]}
                placeholder={vazio}
                inputMode={campo === 'telefone' ? 'tel' : undefined}
                onChange={(evento) => setPerfil({ ...perfil, [campo]: campo === 'telefone' ? formatarTelefone(evento.target.value) : evento.target.value })}
                onBlur={() => {
                  if (perfil[campo] !== consulta.data?.[campo]) gravar({});
                }}
              />
            </label>
          ))}
        </div>
        <div className="border-t border-border/70 pt-5">
          <h2 className="font-titulo text-base font-semibold">Logo</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">O logo entra em todas as páginas dos cardápios e das propostas.</p>
          <div className="mt-4">
            <CampoDeFoto campo="buffet.logoClaro" rotulo="Logo" oQue="logo" arquivo={perfil.logoClaro} aoMudar={(arquivo) => gravar({ logoClaro: arquivo })} />
          </div>
        </div>
      </div>
    </section>
  );
}
