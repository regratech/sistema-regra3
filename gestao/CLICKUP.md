# ClickUp — Gestão de Demandas de Desenvolvimento · Regra 3

> Especificação da estrutura do ClickUp para receber, triar e executar demandas
> (sistema, análises de dados, assistentes de IA).
> Plano: Business · Equipe: 2–5 pessoas · Atualizado: 16/jul/2026
>
> **Modelo adotado:** completar a estrutura que já existe no workspace
> (pasta "Criação de ferramentas", criada pelo administrador), onde **cada
> etapa é uma lista** e a demanda anda de lista em lista.

---

## 1. A lógica da estrutura

| Conceito do processo | No ClickUp | Situação |
|---|---|---|
| **Demanda** ("Sistema para alunos", "Calendário") | **Tarefa** que percorre as listas | ✅ funcionando |
| **Etapa** (Briefing, Fluxo, Dados…) | **Lista** dentro da pasta "Criação de ferramentas" — mover a tarefa de lista = avançar de etapa | ✅ criado (8 listas) |
| **Sub-etapa** (Para fazer, Em andamento…) | **Status** (mesmo conjunto em todas as listas) | ✅ criado (7 status) |
| **Responsável por etapa** | Trocar o responsável ao mover a tarefa para a lista da etapa | ✅ possível já |
| **Tipo de demanda** (etapas diferentes) | Campo dropdown + a tarefa **pula as listas que não se aplicam** | ⚙️ falta o campo |
| **Briefing do solicitante** | Campos personalizados + formulário | ⚙️ falta criar |

### O que já existe (montado pelo administrador) ✅

```
Pasta: Criação de ferramentas
├── Briefing & Planejamento   ├── Criação de fluxo   ├── Dados
├── Construção                ├── Front-end          ├── Teste técnico
├── Validação interna         └── Finalizado
```

**Status (sub-etapas), iguais em todas as listas:**
PARA FAZER → EM ANDAMENTO → EM REVISÃO → EM APROVAÇÃO → EM ALTERAÇÃO & AJUSTE → AGUARDANDO INFORMAÇÃO → FINALIZADA

> ⚠️ Ajuste recomendado: **"AGUARDANDO INFORMAÇÃO" está na categoria "Feito" (Done)**.
> O correto é a categoria **"Ativo"** — como está, tarefas aguardando informação podem
> sumir de filtros de "trabalho aberto" e inflar métricas de conclusão.

### Fluxo operacional

```
Formulário → tarefa nasce em "Briefing & Planejamento" (PARA FAZER, prioridade Normal)
  → Triagem: define Tipo de demanda, responsável e prazo da etapa
  → Trabalho anda pelos status DENTRO da lista (sub-etapas)
  → Etapa FINALIZADA → move a tarefa para a lista da próxima etapa
    (troca responsável/prazo se necessário; pula listas que não se aplicam ao tipo)
  → Chegou em "Finalizado" → status FINALIZADA. Fim.
```

**Caminhos por tipo de demanda:**
- 🧩 **Funcionalidade de sistema**: todas as 8 listas
- 📊 **Análise de dados**: Briefing → Dados → Validação interna → Finalizado
- 🤖 **Assistente de IA**: Briefing → Criação de fluxo → Dados → Construção → Teste técnico → Validação interna → Finalizado

---

## 2. Pendências — exigem o ADMINISTRADOR do workspace

> A conta atual (regra3aulas@gmail.com) é **convidada (guest)** no workspace:
> edita tarefas, mas **não pode criar campos, formulários, automações nem visões**
> (testado em 16/jul/2026 — "Você não tem permissão para realizar esta ação").
> **Primeiro passo: pedir ao admin para elevar a conta a MEMBRO** — ou o próprio
> admin executa os itens abaixo (~30 min).

### 2.1 Campos personalizados (criar na PASTA "Criação de ferramentas")

Criar no nível da **pasta** (não da lista), para o valor acompanhar a tarefa ao mudar de etapa:

| Campo | Tipo | Opções |
|---|---|---|
| 🧭 Tipo de demanda | Dropdown | Funcionalidade de sistema · Análise de dados · Assistente de IA · Outro |
| 🙋 Solicitante | Texto curto | — |
| ✉️ E-mail do solicitante | E-mail | — |
| 📅 Data desejada | Data | Desejo do solicitante; o prazo oficial é o Due Date, definido pelo responsável |
| 🎯 Objetivo | Texto longo | — |
| ⚙️ Funcionalidades esperadas | Texto longo | — |
| 🎨 Layout / referências | Texto longo | — |
| 📍 Onde e como será usado | Texto longo | — |

*(Os campos existentes — Cliente, Copywriter, Designer etc. — são da operação de
conteúdo e ficam como estão.)*

### 2.2 Formulário "Solicitação de Demanda — Regra 3" ✅ NO AR (versão 1)

**Criado e publicado em 16/jul/2026** (pela conta membro RT) como visão Form na lista
Briefing & Planejamento. **Link público para divulgar:**

> **https://forms.clickup.com/9017076391/f/8cqban7-20497/LGX4B8H4V84HE03WR4**

**Versão atual — v2 de 17/jul/2026 (todas as perguntas obrigatórias):**
1. Nome da demanda (título curto)* → nome da tarefa
2. Briefing da demanda* → descrição da tarefa (orienta a responder: nome/e-mail,
   tipo, objetivo, funcionalidades, layout, onde/como)
3. Anexos — prints, planilhas, exemplos* → anexos da tarefa
4. Para quando você gostaria? (data desejada)* → **Data Inicial** da tarefa, com
   **calendário** (convenção: Data Inicial = desejo do solicitante; Due Date = prazo oficial)

**Bloqueado por permissão do workspace (testado com as contas Aline/guest e RT/membro):**
criar campos personalizados E criar etiquetas. Por isso ainda não há perguntas
individuais de texto nem dropdown de "Tipo de demanda" (uma pergunta de Etiquetas
chegou a ser criada, mas foi removida — sem permissão de criar etiquetas, o seletor
ficaria vazio e, sendo obrigatório, travaria o envio).

**Destrave (1 minuto do admin):** Configurações do Workspace → Segurança e
Permissões → Permissões avançadas → papel "Membro" → ativar **"Criar campos
personalizados"** e **"Criar etiquetas"**. Com isso liberado, migrar o form para:

**Upgrade quando o admin liberar campos personalizados** (Configurações do workspace →
permissões de campos, ou o próprio admin edita o form): substituir a pergunta única de
briefing pelas perguntas individuais mapeadas aos campos da tabela abaixo:

| Pergunta | Mapeia para | Obrig. |
|---|---|---|
| Seu nome | Solicitante | ✅ |
| Seu e-mail | E-mail do solicitante | ✅ |
| Nome da demanda (título curto) | Nome da tarefa | ✅ |
| Tipo de demanda | Tipo de demanda | — |
| Qual o objetivo? O que precisa resolver? | Objetivo | ✅ |
| Quais funcionalidades você espera? | Funcionalidades esperadas | — |
| Layout: referências, exemplos, links | Layout / referências | — |
| Onde e como será usado? | Onde e como será usado | — |
| Anexos | Attachments da tarefa | — |
| Para quando você gostaria? | Data desejada | — |

**Texto de abertura:** *"Conte para a gente o que você precisa. Quanto mais detalhes
no objetivo e nas funcionalidades, mais rápida é a triagem. Importante: a data
desejada é uma referência — o prazo oficial será definido pelo responsável após o
briefing."*

### 2.3 Automações (na pasta)

| # | Gatilho | Ações |
|---|---|---|
| 1 | Tarefa criada em "Briefing & Planejamento" | Prioridade = Normal · atribuir triador · comentário "Demanda recebida — em triagem" |
| 2 | Tarefa movida para qualquer lista da pasta | Comentário "➡️ Demanda avançou para: [lista]" (notifica observadores/solicitante) |
| 3 | Tarefa movida para "Finalizado" | Status = FINALIZADA |
| 4 | Status mudou para AGUARDANDO INFORMAÇÃO | Notificar triador |

### 2.4 Ajustes finos

- Corrigir a categoria do status **AGUARDANDO INFORMAÇÃO**: Feito → **Ativo**.
- **Visão Board da pasta** agrupada por Lista (o pipeline de etapas em colunas).
- Solicitante acompanha: adicionar como **observador** da tarefa (recebe os
  comentários da automação 2) e/ou **link público** da visão Board da pasta.

---

## 3. Convenções

- **Nome da demanda:** `[emoji do tipo] Nome claro` — ex.: `🧩 Calendário do sistema
  de alunos`, `📊 Análise de churn`, `🤖 SDR WhatsApp`.
- **Novo tipo de demanda:** adicionar opção no dropdown + definir o caminho de listas
  + registrar aqui.
- **Prioridade:** Normal (média) por padrão; triador ajusta.
- **Prazo oficial** = Due Date definido pelo responsável da etapa, nunca a data
  desejada do solicitante.

## 4. Primeira demanda real (já criada ✅)

**🧩 Sistema para alunos — Plataforma de gestão Regra 3** — criada em 16/jul/2026 na
lista Briefing & Planejamento (tarefa #86e2c3kxh), prioridade Normal, com o briefing
completo na descrição (objetivo, funcionalidades prioritárias, layout, stack e
referências aos documentos do projeto).
