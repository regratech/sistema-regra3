# Módulo 1 — Fundação / Core

> A base sobre a qual todos os outros módulos funcionam: conta, usuários, permissões, configurações e o primeiro contato do aluno com o sistema.

---

## Onboarding guiado

O primeiro acesso do gestor é um assistente passo a passo que deixa o sistema pronto para uso real em menos de uma hora, em vez de uma tela vazia que assusta.

**Etapas do assistente:**
1. **Dados da empresa** — razão social, CNPJ, logo, endereço, contatos.
2. **Perfil do buffet** — tipo (eventos, infantil, catering a domicílio), tipos de evento atendidos, capacidade média, raio de atendimento.
3. **Espaços** — para buffets com salão próprio: cadastro de cada espaço com capacidade (permite controlar agenda por espaço).
4. **Cardápios base** — importação da Biblioteca Regra 3 (fichas técnicas e cardápios prontos do método) para o gestor adaptar, em vez de cadastrar do zero.
5. **Equipe inicial** — sócios e funcionários-chave, com convite por e-mail/WhatsApp.
6. **Financeiro inicial** — contas bancárias, saldo inicial, custos fixos mensais (aluguel, salários) — já habilita o ponto de equilíbrio.

- Barra de progresso visível; etapas podem ser puladas e retomadas depois.
- Checklist de "conta 100% configurada" fica no painel até tudo estar completo.

**Ataca:** o abandono do sistema nos primeiros dias — principal causa de churn em software de gestão.

---

## Multiempresa / multiunidade

Estrutura de conta em três níveis: **conta do gestor → empresas (CNPJs) → unidades**.

- Gestor com mais de um buffet (ou buffet + confeitaria, por exemplo) opera tudo com um único login.
- **Visão consolidada**: faturamento, margem e indicadores somados de todas as unidades no painel do dono.
- **Visão individual**: cada unidade tem agenda, estoque, equipe e financeiro próprios.
- Permissões por unidade: o gerente da unidade A não vê os dados da unidade B.
- Transferência entre unidades (estoque, equipamentos) registrada com custo.

---

## Usuários e permissões

- **Perfis prontos** (baseados na operação real de um buffet): Dono, Gerente, Comercial/Vendas, Chef/Cozinha, Logística, Financeiro, Freelancer (acesso mínimo: só escala e checklists dele).
- **Permissões por módulo e por ação**: ver / criar / editar / excluir, configuráveis tela a tela quando o perfil pronto não basta.
- **Alçadas de aprovação**: regras como "desconto acima de X% exige aprovação do dono" ou "compra acima de R$ Y exige segunda aprovação" — o sistema trava e notifica o aprovador.
- Convite de usuário por e-mail/WhatsApp com perfil pré-definido.

**Ataca:** erros por acesso indevido (vendedor alterando preço de custo, freelancer vendo financeiro) e descontos que destroem a margem sem o dono saber.

---

## Configurações do negócio

Central única de parametrização — o que se configura aqui vale para todos os módulos:

- **Tipos de evento** com características padrão (duração típica, per capita padrão, margem-alvo).
- **Taxas padrão**: deslocamento por km, taxa de serviço, taxa de rolha, horas extras de evento.
- **Modelos de documento**: proposta, contrato, ordem de serviço e recibo com a marca, cores e cláusulas do buffet.
- **Regras comerciais**: validade padrão de proposta, percentual de sinal para reserva de data, política de cancelamento.
- **Numeração**: sequências de orçamento, contrato e OS.

---

## Auditoria

Registro imutável de alterações em dados críticos: **quem alterou, quando, valor antes e valor depois**.

- Cobre: preços de fichas técnicas e cardápios, orçamentos e descontos, contratos, lançamentos financeiros, ajustes de estoque, exclusões.
- Filtro por usuário, período e tipo de registro.
- Relatório de exceções: descontos acima do padrão, ajustes de estoque frequentes pelo mesmo usuário.

**Ataca:** erros internos e fraudes silenciosas — no buffet, ajuste de estoque sem controle é sinônimo de desvio.

---

## Acesso mobile (app / PWA)

A operação de um buffet acontece longe do computador. Funcionalidades pensadas para o celular:

- Checklists do evento (com foto de evidência).
- Romaneio de saída e retorno (conferência item a item).
- Escala e convocação de freelancers (aceite pelo próprio freela).
- Consulta rápida de agenda e OS do dia.
- Lançamento de desperdício e quebra na hora em que acontece (com foto).
- **Funciona offline no evento** (salão sem sinal) e sincroniza depois — requisito real da operação.

---

## Central de notificações

- Notificações por perfil e por canal (push no app, e-mail, WhatsApp).
- Exemplos: "proposta vence amanhã", "parcela em atraso", "insumo vence em 3 dias", "freelancer recusou convocação", "margem do orçamento abaixo do mínimo".
- Cada usuário controla o que quer receber e por onde.

---

## Conexões com outros módulos

| Fornece para | O quê |
|---|---|
| Todos | usuários, permissões, alçadas, parâmetros do negócio |
| CRM (M2) | tipos de evento, taxas, modelos de proposta/contrato, disponibilidade de espaços |
| Precificação (M3) | margens-alvo por tipo de evento, custos fixos para rateio |
| BI (M9) | trilha de auditoria, dados consolidados multiunidade |
