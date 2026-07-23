# Módulo 12 — Integrações

> O sistema não vive numa ilha: conecta-se ao WhatsApp, aos bancos, ao fisco e às ferramentas que o buffet já usa. Cada integração elimina uma digitação dupla — e digitação dupla é fonte de erro.

---

## WhatsApp Business API

A integração mais importante — o WhatsApp é onde o cliente de buffet vive:

- **Envio de notificações**: propostas, lembretes de pagamento, confirmações de visita, pesquisa NPS, convocação de freelancers.
- **Recebimento**: mensagens de leads viram registros no CRM (M2).
- **Base do assistente de IA** (M11) na Fase 4.
- Templates de mensagem aprovados (exigência da API oficial) já prontos na Biblioteca Regra 3.
- Número dedicado do buffet — as conversas são da empresa, não do celular do vendedor que pode ir embora.

---

## Gateways de pagamento

- **Pix, boleto e cartão** (à vista e recorrente) via provedores como Asaas, Mercado Pago, Pagar.me ou Stripe.
- Link de pagamento nas cobranças (M7) e no portal do cliente (M10).
- **Baixa automática**: pagamento caiu → parcela quitada no sistema, sem conferência manual.
- Split de pagamento (futuro): repasse automático de comissão a parceiros.

---

## Emissores de nota fiscal

- **NFS-e** (nota de serviço — o caso típico de buffet) integrada às prefeituras via provedores como eNotas/Focus NFe.
- NF-e de produto para os casos de venda de itens físicos.
- Emissão individual ou em lote a partir do financeiro (M7); PDF/XML anexados e disponíveis ao cliente no portal.

---

## Bancos (open finance / OFX)

- Conexão via **open finance** para importar extratos automaticamente (conciliação, M7).
- Fallback por arquivo OFX para bancos sem conexão direta.
- Múltiplas contas e múltiplos bancos por empresa.

---

## Google Agenda

- Sincronização dos eventos e compromissos comerciais com a agenda pessoal do gestor e dos vendedores.
- Mão dupla configurável: compromisso pessoal marcado no Google pode bloquear horário comercial no sistema.

---

## Exportação contábil

- Relatórios e lançamentos exportáveis nos formatos que o contador usa (CSV/Excel padronizado; layouts Domínio/Contmatic como evolução).
- Pacote mensal do contador: DRE, movimentações, notas emitidas, folha de diárias — gerado em um clique.

**Ataca:** a maratona de fim de mês juntando papel para o contador.

---

## Assinatura eletrônica

- Integrada aos contratos e aditivos (M2) via provedores como Clicksign/ZapSign/D4Sign.
- Validade jurídica, trilha de auditoria da assinatura, documento final arquivado no sistema.

---

## API pública (futuro)

- Para buffets grandes e parceiros: consulta de agenda, leads, eventos e indicadores via API.
- Webhooks de eventos-chave (contrato assinado, pagamento recebido, evento concluído) para integrar com ferramentas próprias.
- Abre caminho para ecossistema: cerimonialistas, plataformas de eventos e marketplaces conectados ao sistema.

---

## Princípios das integrações

1. **Nada digitado duas vezes** — se o dado existe em algum lugar, integra-se.
2. **Fornecedores substituíveis** — cada integração atrás de uma camada própria, para trocar de provedor sem refazer o sistema.
3. **Falha visível** — integração fora do ar aparece no painel; erro silencioso de integração vira erro de operação.
