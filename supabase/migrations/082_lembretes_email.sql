-- 082 — Lembretes da mensalidade por e-mail (FORA da app: permitido pela Google Play e pela App Store)
--
-- A função lembretes_email_pendentes() escolhe as empresas a quem faltam 5 dias, 1 dia, 0 dias
-- ou cuja mensalidade terminou há 3 dias, sem pagamento à espera de confirmação, e devolve o texto
-- com o link pessoal de pagamento. A função do servidor "lembrete-mensalidade" envia (Resend) e
-- marca cada envio em "marcos", para nunca repetir o mesmo lembrete.
-- Corre todos os dias às 07:23 de Maputo. Sem o segredo RESEND_API_KEY não envia nada.

create or replace function public.lembretes_email_pendentes()
returns table (empresa_id uuid, email text, idioma text, marca text, assunto text, texto text, link text)
language plpgsql security definer set search_path = public as $$
declare e perfis%rowtype; d int; m text;
begin
  for e in
    select p.* from perfis p
    where p.type = 'empresa' and coalesce(p.role, 'user') not in ('admin', 'equipa') and not coalesce(p.bloqueado, false)
      and coalesce(p.email, '') like '%_@_%' and p.assinatura_ate is not null
      and dia_maputo(p.assinatura_ate) - hoje_maputo() in (5, 1, 0, -3)
      and not exists (select 1 from pagamentos g where g.empresa_id = p.id and g.estado = 'pendente')
  loop
    d := dia_maputo(e.assinatura_ate) - hoje_maputo();
    m := 'email_mens_' || to_char(dia_maputo(e.assinatura_ate), 'YYYYMMDD') || '_' || d;
    if exists (select 1 from marcos x where x.user_id = e.id and x.tipo = m) then continue; end if;
    empresa_id := e.id; email := e.email; idioma := coalesce(e.idioma, 'pt'); marca := m;
    assunto := case when e.idioma = 'en' then
        case when d < 0 then 'Your Feira Comercial monthly plan has ended'
             when d = 0 then 'Your Feira Comercial monthly plan ends today'
             else 'Your Feira Comercial monthly plan ends in ' || d || case when d = 1 then ' day' else ' days' end end
      else
        case when d < 0 then 'A sua mensalidade da Feira Comercial terminou'
             when d = 0 then 'A sua mensalidade da Feira Comercial termina hoje'
             else 'A sua mensalidade da Feira Comercial termina em ' || d || case when d = 1 then ' dia' else ' dias' end end
      end;
    texto := texto_lembrete_mensalidade(e);
    link := link_pagamento(e.id);
    return next;
  end loop;
end $$;
revoke all on function public.lembretes_email_pendentes() from public, anon, authenticated;
grant execute on function public.lembretes_email_pendentes() to service_role;

-- a tarefa diária usa o mesmo pedido da limpeza automática (mesma chave pública), só muda a função chamada
select cron.schedule('lembrete-mensalidade-email', '23 5 * * *',
  replace((select command from cron.job where jobname = 'limpeza-expirados'), 'limpeza-expirados', 'lembrete-mensalidade'));
