-- ════════════════════════════════════════════════════════════════════════════
-- Categoria de custo ganha DESCRIÇÃO
-- ════════════════════════════════════════════════════════════════════════════
-- "Administrativos", "Recursos Humanos", "Contratação de terceiros" — os quatro
-- grupos do método são claros para quem deu a aula e opacos para quem está
-- lançando a primeira conta. A dúvida real é sempre a mesma: "o contador é
-- terceiro ou é administrativo?", "freelancer de evento entra em RH?". Errar aí
-- não muda o total, mas embaralha o relatório por categoria, que é justamente a
-- leitura que o método propõe.
--
-- A descrição vira o "i" ao lado do nome do grupo na tela. Editável: cada buffet
-- tem os seus contornos, e um grupo criado pelo próprio gestor ("Frota",
-- "Manutenção") nasce sem descrição nenhuma até ele escrever a sua.

alter table public.fin_categoria_custo
  add column if not exists descricao text;

comment on column public.fin_categoria_custo.descricao is
  'O que entra neste grupo, em uma frase. Vira o "i" ao lado do nome na tela. '
  'Nulo = grupo sem explicação (o "i" não aparece).';

-- Os quatro do método ganham a descrição de fábrica. Só onde ainda está vazio:
-- quem já escreveu a sua não pode ser sobrescrito por uma migration.
update public.fin_categoria_custo set descricao =
  'A estrutura funcionando: aluguel e condomínio, contas de consumo (água, luz, '
  'telefone, internet), IPTU, transporte, tarifas bancárias e da maquininha, '
  'financiamentos. É o que se paga para a porta abrir — com evento ou sem nenhum.'
 where sistema and descricao is null and nome = 'Administrativos';

update public.fin_categoria_custo set descricao =
  'O que a equipe FIXA custa por mês: salários, pró-labore dos sócios, FGTS e a '
  'multa provisionada, a reserva de férias e 13º, VT, VR e plano de saúde. '
  'Freelancer de evento não entra aqui — ele varia com a festa, então é custo do '
  'evento e não da estrutura.'
 where sistema and descricao is null and nome = 'Recursos Humanos';

update public.fin_categoria_custo set descricao =
  'Serviço recorrente de quem não é da casa: contabilidade, TI, advogado, '
  'agência de marketing. São contratos que chegam todo mês independentemente de '
  'haver evento — por isso são despesa fixa, e não custo do evento.'
 where sistema and descricao is null and nome = 'Contratação de terceiros';

update public.fin_categoria_custo set descricao =
  'O que o buffet investe em conhecimento: cursos, treinamento de equipe, '
  'consultoria, especializações. Costuma vir parcelado — e pesa na despesa fixa '
  'enquanto as parcelas durarem, saindo sozinho depois da última.'
 where sistema and descricao is null and nome = 'Desenvolvimento interno';

-- ── O seed passa a nascer com elas ────────────────────────────────────────
-- Mesma função de antes, com a descrição junto do nome no bloco de valores. O
-- resto (idempotência, itens, ordem) fica idêntico.
create or replace function public.fin_seed_empresa(p_empresa_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_cat uuid;
  v_g   record;
  v_i   text;
  v_ord integer;
begin
  insert into public.fin_config (empresa_id) values (p_empresa_id)
  on conflict (empresa_id) do nothing;

  if exists (select 1 from public.fin_categoria_custo where empresa_id = p_empresa_id) then
    return;
  end if;

  for v_g in
    select * from (values
      (10, 'Administrativos',
       'A estrutura funcionando: aluguel e condomínio, contas de consumo (água, luz, telefone, internet), IPTU, transporte, tarifas bancárias e da maquininha, financiamentos. É o que se paga para a porta abrir — com evento ou sem nenhum.',
       array[
        'Telefone e Internet', 'Celular', 'Energia Elétrica', 'Aluguel e Condomínio',
        'Água', 'IPTU', 'Gasolina', 'Estacionamento',
        'Transporte particular (táxi, Uber, 99)', 'Tarifas Bancárias',
        'Aluguel e tarifas da Operadora de Cartão', 'DOC/TED',
        'Outros custos com despesas financeiras', 'Financiamento', 'Empréstimo',
        'Investimento'
      ]),
      (20, 'Recursos Humanos',
       'O que a equipe FIXA custa por mês: salários, pró-labore dos sócios, FGTS e a multa provisionada, a reserva de férias e 13º, VT, VR e plano de saúde. Freelancer de evento não entra aqui — ele varia com a festa, então é custo do evento e não da estrutura.',
       array[
        'Salário de Funcionários', 'Férias e 13º (reserva mensal)',
        'FGTS (reserva mensal)', 'FGTS Multa (reserva mensal)', 'VT e VR',
        'INSS parte empresa', 'Pró-labore (retirada dos sócios)', 'Plano de Saúde'
      ]),
      (30, 'Contratação de terceiros',
       'Serviço recorrente de quem não é da casa: contabilidade, TI, advogado, agência de marketing. São contratos que chegam todo mês independentemente de haver evento — por isso são despesa fixa, e não custo do evento.',
       array[
        'Contabilidade', 'TI', 'Advogado', 'Empresa de Marketing'
      ]),
      (40, 'Desenvolvimento interno',
       'O que o buffet investe em conhecimento: cursos, treinamento de equipe, consultoria, especializações. Costuma vir parcelado — e pesa na despesa fixa enquanto as parcelas durarem, saindo sozinho depois da última.',
       array[
        'Cursos', 'Treinamento de equipe', 'Consultoria'
      ])
    ) as g(ordem, nome, descricao, itens)
  loop
    insert into public.fin_categoria_custo (empresa_id, nome, descricao, ordem, sistema)
    values (p_empresa_id, v_g.nome, v_g.descricao, v_g.ordem, true)
    returning id into v_cat;

    v_ord := 0;
    foreach v_i in array v_g.itens loop
      v_ord := v_ord + 10;
      insert into public.fin_item_custo (empresa_id, categoria_id, nome, ordem, sistema)
      values (p_empresa_id, v_cat, v_i, v_ord, true);
    end loop;
  end loop;
end;
$$;
revoke execute on function public.fin_seed_empresa(uuid) from public, anon, authenticated;
