-- 083 — WhatsApp sem links (proteção contra burlas)
--
-- As pessoas sofrem muito com burlas feitas com links. A Feira Comercial passa a NUNCA enviar links
-- de pagamento por WhatsApp: a mensagem traz os dados para pagar (valor, número/NIB, referência)
-- e a empresa responde com o código da transação. A Equipa regista e confirma no painel
-- (admin_registar_pagamento). Assim pode-se ensinar: "mensagem da Feira com link para pagar = burla".
--
-- admin_texto_lembrete(p_empresa, p_canal):
--   'whatsapp' (por omissão) → texto com os dados de pagamento, sem link;
--   'app'                    → texto para o chat da app: sem link e sem dados de pagamento (regras das lojas).

-- dados de pagamento configurados, em linhas prontas para a mensagem
create or replace function public.dados_pagamento_texto(p_en boolean default false)
returns text language sql stable security definer set search_path = public as $$
  with c as (select chave, btrim(coalesce(valor, '')) v from config
             where chave in ('mpesa_numero', 'mpesa_nome', 'emola_numero', 'emola_nome', 'banco_nome', 'banco_titular', 'banco_nib')),
  x as (select
    (select v from c where chave = 'mpesa_numero') mp, (select v from c where chave = 'mpesa_nome') mpn,
    (select v from c where chave = 'emola_numero') em, (select v from c where chave = 'emola_nome') emn,
    (select v from c where chave = 'banco_nome') bn, (select v from c where chave = 'banco_titular') bt,
    (select regexp_replace(regexp_replace(v, '\D', '', 'g'), '(\d{4})(?=\d)', '\1 ', 'g') from c where chave = 'banco_nib') nib)
  select concat_ws(chr(10),
    case when coalesce(mp, '') <> '' then '📱 M-Pesa: ' || mp || case when coalesce(mpn, '') <> '' then ' (' || mpn || ')' else '' end end,
    case when coalesce(em, '') <> '' then '📱 e-Mola: ' || em || case when coalesce(emn, '') <> '' then ' (' || emn || ')' else '' end end,
    case when coalesce(nib, '') <> '' then '🏦 ' || case when p_en then 'Bank transfer' else 'Transferência bancária' end ||
      coalesce(' · ' || nullif(bn, ''), '') || chr(10) || '    NIB: ' || nib ||
      coalesce(chr(10) || '    ' || case when p_en then 'Account holder: ' else 'Titular: ' end || nullif(bt, ''), '') end)
  from x;
$$;
revoke all on function public.dados_pagamento_texto(boolean) from public, anon, authenticated;

create or replace function public.texto_lembrete_whatsapp(e perfis)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  preco text := coalesce(nullif((select valor from config where chave = 'mensalidade_valor'), ''), '100');
  nome text := left(trim(coalesce(e.full_name, '')), 60);
  d int := case when e.assinatura_ate is null then null else dia_maputo(e.assinatura_ate) - hoje_maputo() end;
  acabou boolean := e.assinatura_ate is null or e.assinatura_ate <= now();
  data text := to_char(e.assinatura_ate at time zone 'Africa/Maputo', 'DD/MM/YYYY');
  ref text := 'FC-' || upper(left(replace(e.id::text, '-', ''), 6));
begin
  if e.idioma = 'en' then
    return 'Hello' || case when nome <> '' then ' ' || nome else '' end || '! 👋' || chr(10) || chr(10) ||
      case when acabou then 'Your Feira Comercial monthly plan has ended' || case when data is not null then ' (' || data || ')' else '' end || '.'
           when d = 0 then 'Your Feira Comercial monthly plan ends today.'
           when d = 1 then 'Your Feira Comercial monthly plan ends tomorrow (' || data || ').'
           else 'Your Feira Comercial monthly plan ends on ' || data || '.' end ||
      ' To keep posting, running ads and Lives, pay *' || preco || ' MT* to:' || chr(10) || chr(10) ||
      dados_pagamento_texto(true) || chr(10) || chr(10) ||
      '🔖 Reference: *' || ref || '* (write it in the transfer description)' || chr(10) || chr(10) ||
      '✅ After paying, reply to this message with the transaction code (from the SMS) or the transfer number. We confirm it and your plan is up to date.' || chr(10) || chr(10) ||
      '🔒 Feira Comercial never sends payment links on WhatsApp and never asks for your password. If you get a message like that in our name, it is a scam.' || chr(10) || chr(10) ||
      'Feira Comercial Team · BITWEB, SU, LDA';
  end if;
  return 'Olá' || case when nome <> '' then ' ' || nome else '' end || '! 👋' || chr(10) || chr(10) ||
    case when acabou then 'A sua mensalidade da Feira Comercial terminou' || case when data is not null then ' (' || data || ')' else '' end || '.'
         when d = 0 then 'A sua mensalidade da Feira Comercial termina hoje.'
         when d = 1 then 'A sua mensalidade da Feira Comercial termina amanhã (' || data || ').'
         else 'A sua mensalidade da Feira Comercial termina a ' || data || '.' end ||
    ' Para continuar a publicar, fazer anúncios e Lives, pague *' || preco || ' MT* para:' || chr(10) || chr(10) ||
    dados_pagamento_texto(false) || chr(10) || chr(10) ||
    '🔖 Referência: *' || ref || '* (escreva-a no descritivo da transferência)' || chr(10) || chr(10) ||
    '✅ Depois de pagar, responda a esta mensagem com o código da transação (vem na SMS) ou o número da operação. Nós confirmamos e a mensalidade fica em dia.' || chr(10) || chr(10) ||
    '🔒 A Feira Comercial nunca envia links de pagamento por WhatsApp nem pede a sua palavra-passe. Se receber uma mensagem assim em nosso nome, é burla.' || chr(10) || chr(10) ||
    'Equipa Feira Comercial · BITWEB, SU, LDA';
end $$;
revoke all on function public.texto_lembrete_whatsapp(perfis) from public, anon, authenticated;

-- o painel escolhe o canal: WhatsApp (dados de pagamento, sem link) ou chat da app (sem link nem dados)
drop function if exists public.admin_texto_lembrete(uuid);
create function public.admin_texto_lembrete(p_empresa uuid, p_canal text default 'whatsapp')
returns text language plpgsql stable security definer set search_path = public as $$
declare e perfis%rowtype;
begin
  if not (sou_admin() or (sou_suporte() and exists (select 1 from cobrancas where empresa_id = p_empresa and responsavel = auth.uid()))) then
    raise exception 'Esta empresa não está atribuída a si.' using errcode = 'P0001';
  end if;
  select * into e from perfis where id = p_empresa;
  return case when p_canal = 'app' then texto_lembrete_app(e) else texto_lembrete_whatsapp(e) end;
end $$;
revoke all on function public.admin_texto_lembrete(uuid, text) from public, anon;
grant execute on function public.admin_texto_lembrete(uuid, text) to authenticated;

-- a empresa respondeu no WhatsApp com o código: a Equipa regista e confirma de uma vez
-- (confirmar só depois de ver o dinheiro na conta / no extrato M-Pesa ou e-Mola)
create or replace function public.admin_registar_pagamento(p_empresa uuid, p_metodo text, p_meses int, p_codigo text)
returns bigint language plpgsql security definer set search_path = public as $$
declare e perfis%rowtype; novo bigint; tel text;
begin
  if not sou_admin() then raise exception 'só o administrador'; end if;
  select * into e from perfis where id = p_empresa and type = 'empresa';
  if not found then raise exception 'Empresa não encontrada.' using errcode = 'P0001'; end if;
  tel := coalesce(nullif(btrim(e.whatsapp), ''), nullif(btrim(e.phone), ''), 'sem telefone');
  insert into pagamentos (empresa_id, metodo, meses, telefone, codigo_transacao, estado, nota_admin)
  values (e.id, p_metodo, greatest(1, least(coalesce(p_meses, 1), 12)), left(tel, 20), btrim(coalesce(p_codigo, '')), 'pendente',
          'Registado pela Equipa (código recebido por WhatsApp)')
  returning id into novo;
  update pagamentos set estado = 'confirmado' where id = novo;   -- estende a mensalidade e numera o recibo
  insert into cobrancas_registo (empresa_id, por, nota)
  values (e.id, auth.uid(), 'Pagamento registado e confirmado pela Equipa: ' || p_metodo || ', código ' || btrim(p_codigo));
  return novo;
end $$;
revoke all on function public.admin_registar_pagamento(uuid, text, int, text) from public, anon;
grant execute on function public.admin_registar_pagamento(uuid, text, int, text) to authenticated;
