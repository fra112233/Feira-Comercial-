-- 078 — Fechar três entradas de código malicioso (verificação geral de 12/12/2026)
--
-- 1) messages.file_url: só aceita ficheiros guardados no Supabase da Feira Comercial.
--    Antes era possível enviar pela API um "documento" com link javascript:..., que corria
--    na conta de quem tocava nele.
-- 2) pagamentos.comprovativo: só aceita o caminho do ficheiro na pasta da própria empresa
--    (id-da-empresa/nome.ext). Antes aceitava texto qualquer, que ia parar a um botão do
--    painel de administração.
-- 3) candidaturas.cv: o mesmo para o CV (id-do-candidato/nome.ext), sem aspas nem símbolos.
--
-- Todos os registos existentes cumprem estas regras (verificado antes de aplicar).

alter table public.messages
  add constraint messages_file_url_seguro
  check (file_url is null or file_url ~ '^https://bljnkwrhqnpawclybqrw\.supabase\.co/storage/v1/');

alter table public.pagamentos
  add constraint pagamentos_comprovativo_seguro
  check (comprovativo is null or comprovativo ~ ('^' || empresa_id::text || '/[A-Za-z0-9._-]+$'));

alter table public.candidaturas
  add constraint candidaturas_cv_seguro
  check (cv is null or cv ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]+$');
