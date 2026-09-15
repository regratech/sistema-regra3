-- Linha de suporte nos modelos de e-mail (convite, recuperar, ampliado).
--
-- Pedido do dono: todo e-mail aponta para suporte@regra3.com.br quando a
-- pessoa precisar de ajuda. Entra um bloco próprio no fim do cartão branco,
-- logo antes da assinatura "mensagem automática, não responda" (que continua
-- valendo: não é para responder o e-mail, é para escrever para o suporte):
--
--   Precisa de ajuda? Fale com a nossa equipe pelo e-mail suporte@regra3.com.br.
--
-- No convite (e no "ampliado", que nasce dele) a frase "peça um novo para a
-- equipe da Regra 3" vira "peça um novo pelo e-mail de suporte logo abaixo",
-- para não falar de "equipe" duas vezes seguidas com dois caminhos diferentes.
--
-- POR QUE UM REPLACE E NÃO O HTML INTEIRO: a tela compara o `html` gravado com
-- o arquivo de fábrica byte a byte (src/lib/emails.ts, `foiEditado`). Os
-- arquivos supabase/emails/convite-boas-vindas.html e recuperar-senha.html
-- receberam exatamente as trocas abaixo. Gravar o arquivo inteiro por cima
-- apagaria qualquer edição que o admin tenha feito no banco; o replace mexe só
-- nesses trechos e preserva o resto.
--
-- ORDEM COM A 20260911200000_regras_de_escrita_textos: aquela troca travessões
-- em outros trechos do mesmo HTML. As duas mexem em pedaços que não se cruzam,
-- então o resultado é o mesmo em qualquer ordem. Com AS DUAS aplicadas o md5
-- bate com os arquivos (conferido em ensaio com begin/rollback em 14/09/2026).
-- Só esta, sem a outra, o banco fica certo mas a tela mostra "editado", porque
-- o arquivo já tem as trocas de travessão.
--
-- Estado em 14/09/2026 (SELECT): as três linhas tinham o html IGUAL ao arquivo
-- do último commit (md5 448185c9... no convite e no ampliado, 96899c33... no
-- recuperar). Nenhuma edição de verdade no html; só os assuntos do convite e do
-- recuperar foram salvos pela tela nesse dia, e assunto aqui não se toca.
--
-- A quebra de linha vai como \n explícito (E'...'): o arquivo desta migração
-- pode ser salvo com CRLF no Windows, e um texto de várias linhas entre aspas
-- levaria o \r junto e não casaria com o html do banco, que é LF.

update calendario.email_modelos
   set html = replace(
         replace(html,
           'peça um novo para a equipe da Regra 3.',
           'peça um novo pelo e-mail de suporte logo abaixo.'),
         -- Âncora: o fim do cartão branco e o começo da assinatura. Existe uma
         -- vez só em cada modelo, com ou sem as trocas de travessão.
         E'        </tr>\n'
      || E'      </table>\n'
      || E'\n'
      || E'      <p style="margin:20px 0 0;',
         E'        </tr>\n'
      || E'\n'
      || E'        <!-- Ajuda -->\n'
      || E'        <tr>\n'
      || E'          <td style="padding:0 32px 28px;">\n'
      || E'            <table width="100%" cellpadding="0" cellspacing="0" border="0">\n'
      || E'              <tr>\n'
      || E'                <td style="border-top:1px solid #eee7dc;padding-top:18px;font-size:13px;line-height:1.6;color:#6b7280;">\n'
      || E'                  Precisa de ajuda? Fale com a nossa equipe pelo e-mail <a href="mailto:suporte@regra3.com.br" style="color:#b7791f;font-weight:600;text-decoration:none;">suporte@regra3.com.br</a>.\n'
      || E'                </td>\n'
      || E'              </tr>\n'
      || E'            </table>\n'
      || E'          </td>\n'
      || E'        </tr>\n'
      || E'      </table>\n'
      || E'\n'
      || E'      <p style="margin:20px 0 0;')
 where chave in ('convite', 'recuperar', 'ampliado')
   and html <> ''
   and html not like '%suporte@regra3.com.br%';

-- Travessões do comentário do topo. O comentário não aparece no e-mail, mas
-- aparece na tela: Configurações, E-mails mostra o HTML inteiro no editor, e ali
-- vale a regra de escrita. A 20260911200000 trocou só a linha "Assunto:" dele;
-- as outras três linhas com travessão ficaram, e os arquivos já receberam as
-- mesmas trocas abaixo. Update separado do de cima de propósito: aquele só roda
-- em quem ainda não tem a linha de suporte (senão a âncora, que continua
-- existindo depois da troca, colaria o bloco duas vezes), e este é inofensivo
-- se repetido. Se o admin reescreveu o comentário, o replace não casa e nada muda.
update calendario.email_modelos
   set html = replace(replace(replace(replace(html,
         '  REGRA 3 — E-mail de boas-vindas (convite de novo usuário)',
         '  Regra 3: e-mail de boas-vindas (convite de novo usuário)'),
         '  REGRA 3 — Template do e-mail de recuperação de senha',
         '  Regra 3: template do e-mail de recuperação de senha'),
         '  ferramenta de marketing — é credencial de uso único.',
         '  ferramenta de marketing: é credencial de uso único.'),
         '  precisa conter https://regramais.regra3.com.br/** — é o que faz o',
         '  precisa conter https://regramais.regra3.com.br/**, porque é o que faz o')
 where chave in ('convite', 'recuperar', 'ampliado')
   and html like '%—%';

-- Trava: se algum modelo salvo ficou sem a linha, o admin mexeu justo na
-- estrutura do rodapé e a âncora não casou. Melhor a migração falhar inteira
-- (e alguém olhar aquele HTML) do que passar calada com um e-mail sem suporte.
-- `html` vazio fica de fora de propósito: vale o de fábrica, que já tem a linha.
do $$
declare
  faltando text;
begin
  select string_agg(chave, ', ') into faltando
    from calendario.email_modelos
   where chave in ('convite', 'recuperar', 'ampliado')
     and html <> ''
     and html not like '%suporte@regra3.com.br%';
  if faltando is not null then
    raise exception 'Linha de suporte não entrou em: %. Confira o HTML desses modelos à mão.', faltando;
  end if;
end $$;

-- CONFERÊNCIA DEPOIS DE APLICAR (rodar à mão, nada aqui executa)
-- Com esta E a 20260911200000 aplicadas:
-- select chave, md5(html) from calendario.email_modelos order by chave;
--   ampliado   ac4396f4884644cdec9f258b3835bf9a  (= convite-boas-vindas.html)
--   convite    ac4396f4884644cdec9f258b3835bf9a  (= convite-boas-vindas.html)
--   recuperar  ad03e6d4140ff781e1da58e184b54507  (= recuperar-senha.html)
-- Só esta, sem a 20260911200000:
--   ampliado e convite 8d3947bb1194454fbc6b6068139ee36c, recuperar 35e853d47c9ed18d01726f91eabb250e
-- (conferido em ensaio com begin/rollback em 14/09/2026, nas duas ordens)
-- A seção 13 da 20260911200000 ainda cita os md5 de antes desta migração
-- (06f006c9..., ceec8f19...): valem os daqui.
-- (md5 dos arquivos com quebra de linha LF, como o git guarda)
