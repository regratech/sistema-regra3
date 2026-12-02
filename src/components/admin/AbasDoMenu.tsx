// /admin/menu: o admin da Regra 3 liga e desliga as abas do menu lateral.
// Desligada, a aba some do menu de todos (o admin também); o endereço continua
// abrindo para quem tem acesso. A lista segue o menu: um bloco por grupo e as
// abas avulsas em "Sem grupo". Quem não tem linha na tabela segue o padrão.
import { format, parseISO } from 'date-fns';
import { Switch } from '@/components/ui/switch';
import InfoDica from '@/components/InfoDica';
import { useAbasDoMenu, useLigarAba } from '@/hooks/use-abas-do-menu';
import {
  MENU, ITENS_DE_CONFIGURACOES_DO_ADMIN, abaLigada, ehGrupo, type EstadoDaAba, type ItemDoMenu,
} from '@/lib/menu';

const dataDe = (iso: string) => { try { return format(parseISO(iso), 'dd/MM/yyyy'); } catch { return ''; } };

// TEXTO NOVO: as seções da tela, na ordem do menu.
const SECOES: { titulo: string; grupo?: boolean; itens: ItemDoMenu[] }[] = [
  ...MENU.filter(ehGrupo).map((g) => ({ titulo: g.label, grupo: true, itens: g.filhos })),
  { titulo: 'Sem grupo', itens: MENU.filter((e): e is ItemDoMenu => !ehGrupo(e)) },
  { titulo: 'Configurações', itens: ITENS_DE_CONFIGURACOES_DO_ADMIN },
].filter((s) => s.itens.length > 0);

function Situacao({ item, linha }: { item: ItemDoMenu; linha?: EstadoDaAba }) {
  let texto = '';
  if (item.desligavel === false) texto = 'sempre ligada'; // TEXTO NOVO
  else if (linha && !linha.ligada) texto = `desligada desde ${dataDe(linha.atualizado_em)}`; // TEXTO NOVO
  else if (!linha && item.ligadaDePadrao === false) texto = 'desligada (nova)'; // TEXTO NOVO
  return texto ? <span className="text-xs text-muted-foreground">{texto}</span> : null;
}

export default function AbasDoMenu() {
  const { estados, carregando, erro } = useAbasDoMenu();
  const ligar = useLigarAba();

  // Sem leitura de verdade (ou com erro) os interruptores mostrariam padrões: não deixa mexer.
  // Uma só gravação por vez: a mutação é uma só para todas as linhas.
  const travado = carregando || erro || ligar.isPending;
  const trocar = (href: string, ligada: boolean) => ligar.mutate({ href, ligada });

  return (
    <div className="max-w-3xl space-y-6">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        {/* TEXTO NOVO */}
        Abas do menu
        <InfoDica>Desligada, a aba some do menu de todos. O endereço continua abrindo para quem tem acesso.</InfoDica>
      </p>
      {erro && (
        <p role="alert" className="text-xs text-muted-foreground">
          {/* TEXTO NOVO */}
          Não deu para ler as abas agora. Tente de novo em instantes.
        </p>
      )}
      {SECOES.map((secao) => (
        <section key={secao.titulo} aria-label={secao.titulo}>
          <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{secao.titulo}</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {secao.itens.map((item) => {
              const Icone = item.icon;
              return (
                <li key={item.href} data-testid={`aba-${item.href}`} className="flex items-center gap-3 px-4 py-2.5">
                  <Icone className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{item.label}</p>
                    <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span className="truncate">{item.href}</span>
                      <Situacao item={item} linha={estados.get(item.href)} />
                    </p>
                  </div>
                  {item.desligavel !== false && (
                    <Switch
                      aria-label={`Mostrar ${item.label}${secao.grupo ? ` (${secao.titulo})` : ''} no menu`}
                      checked={abaLigada(item, estados)}
                      disabled={travado}
                      onCheckedChange={(v) => trocar(item.href, v)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
