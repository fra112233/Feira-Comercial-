-- 081 — Lembretes da mensalidade que respeitam as regras da App Store e da Google Play
--
-- 1) Link pessoal de pagamento: www.feira-comercial.com/pagar.html?c=<código>
--    Abre a página de pagamento DA empresa, sem palavra-passe. Serve só para ver os dados
--    de pagamento e registar o código da transação (nada mais). Vale 10 dias.
--    Vai nos lembretes FORA da app (WhatsApp da Equipa, e-mail).
-- 2) Mensagens da Equipa sobre a mensalidade ficam marcadas (messages.aviso = 'mensalidade'):
--    na app Android aparecem só como texto (sem links); na app iPhone ficam escondidas.
-- 3) Os textos indicam só os meios de pagamento configurados (M-Pesa, e-Mola, banco).

create table if not exists public.links_pagamento (
  token      text primary key,
  empresa_id uuid not null references public.perfis(id) on delete cascade,
  criado     timestamptz not null default now(),
  expira     timestamptz not null default now() + interval '10 days'
);
create index if not exists links_pagamento_empresa_idx on public.links_pagamento (empresa_id);
alter table public.links_pagamento enable row level security;
revoke all on public.links_pagamento from anon, authenticated;

-- link válido da empresa (reutiliza um que ainda dure 3+ dias; senão cria outro)
create or replace function public.link_pagamento(p_empresa uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text;
begin
  delete from links_pagamento where expira < now() - interval '30 days';
  select token into t from links_pagamento
   where empresa_id = p_empresa and expira > now() + interval '3 days' order by criado desc limit 1;
  if t is null then
    t := encode(extensions.gen_random_bytes(18), 'hex');
    insert into links_pagamento (token, empresa_id) values (t, p_empresa);
  end if;
  return 'https://www.feira-comercial.com/pagar.html?c=' || t;
end $$;
revoke all on function public.link_pagamento(uuid) from public, anon, authenticated;

-- "M-Pesa, e-Mola ou transferência bancária" — só os meios configurados
create or replace function public.meios_pagamento_texto(p_en boolean default false)
returns text language sql stable security definer set search_path = public as $$
  with m as (
    select 1 o, 'M-Pesa' n where coalesce((select btrim(valor) from config where chave = 'mpesa_numero'), '') <> ''
    union all select 2, 'e-Mola' where coalesce((select btrim(valor) from config where chave = 'emola_numero'), '') <> ''
    union all select 3, case when p_en then 'bank transfer' else 'transferência bancária' end
      where coalesce((select btrim(valor) from config where chave = 'banco_nib'), '') <> ''
  ), l as (select array_agg(n order by o) a from m)
  select case
    when a is null then case when p_en then 'bank transfer' else 'transferência bancária' end
    when cardinality(a) = 1 then a[1]
    else array_to_string(a[1:cardinality(a) - 1], ', ') || case when p_en then ' or ' else ' ou ' end || a[cardinality(a)]
  end from l;
$$;
revoke all on function public.meios_pagamento_texto(boolean) from public, anon, authenticated;

-- ── o que a página pagar.html mostra (sem sessão: só com o código do link) ──
create or replace function public.pagamento_link_info(p_c text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l links_pagamento%rowtype; e perfis%rowtype; c jsonb; pend int;
begin
  if p_c is null or p_c !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into l from links_pagamento where token = p_c and expira > now();
  if not found then return null; end if;
  select * into e from perfis where id = l.empresa_id;
  if not found or e.type <> 'empresa' then return null; end if;
  select coalesce(jsonb_object_agg(chave, valor), '{}'::jsonb) into c from config
   where chave in ('banco_nome', 'banco_titular', 'banco_nib', 'mpesa_numero', 'mpesa_nome', 'emola_numero', 'emola_nome', 'mensalidade_valor');
  select count(*) into pend from pagamentos where empresa_id = e.id and estado = 'pendente';
  return jsonb_build_object(
    'empresa', e.full_name,
    'referencia', 'FC-' || upper(left(replace(e.id::text, '-', ''), 6)),
    'ate', e.assinatura_ate,
    'pendentes', pend,
    'idioma', coalesce(e.idioma, 'pt'),
    'expira', l.expira,
    'config', c);
end $$;
revoke all on function public.pagamento_link_info(text) from public;
grant execute on function public.pagamento_link_info(text) to anon, authenticated;

-- ── registar "já paguei" a partir do link (fica pendente até a Equipa confirmar) ──
create or replace function public.pagamento_link_registar(p_c text, p_metodo text, p_meses int, p_telefone text, p_codigo text)
returns bigint language plpgsql security definer set search_path = public as $$
declare l links_pagamento%rowtype; e perfis%rowtype; novo bigint;
begin
  if p_c is null or p_c !~ '^[0-9a-f]{36}$' then
    raise exception 'Este link de pagamento não é válido.' using errcode = 'P0001';
  end if;
  select * into l from links_pagamento where token = p_c and expira > now();
  if not found then
    raise exception 'Este link de pagamento já expirou. Peça um novo à Equipa ou entre na sua conta no site.' using errcode = 'P0001';
  end if;
  select * into e from perfis where id = l.empresa_id;
  if not found or e.type <> 'empresa' then raise exception 'Esta conta não é de empresa.' using errcode = 'P0001'; end if;
  if coalesce(e.bloqueado, false) then raise exception 'Conta suspensa: contacte a equipa da Feira Comercial.' using errcode = 'P0001'; end if;
  insert into pagamentos (empresa_id, metodo, meses, telefone, codigo_transacao, estado)
  values (e.id, p_metodo, greatest(1, least(coalesce(p_meses, 1), 12)), btrim(coalesce(p_telefone, '')), btrim(coalesce(p_codigo, '')), 'pendente')
  returning id into novo;
  return novo;
end $$;
revoke all on function public.pagamento_link_registar(text, text, int, text, text) from public;
grant execute on function public.pagamento_link_registar(text, text, int, text, text) to anon, authenticated;

-- ── mensagens da Equipa marcadas como aviso de mensalidade ──
alter table public.messages add column if not exists aviso text check (aviso is null or aviso in ('mensalidade'));

-- só o servidor/Equipa (funções) marca mensagens; os utilizadores nunca
create or replace function public.proteger_aviso_mensagem()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' then
    if TG_OP = 'INSERT' then new.aviso := null; else new.aviso := old.aviso; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_proteger_aviso on public.messages;
create trigger trg_proteger_aviso before insert or update on public.messages
  for each row execute function proteger_aviso_mensagem();

-- ── texto para WhatsApp e e-mail (FORA da app): com o link pessoal ──
create or replace function public.texto_lembrete_mensalidade(e perfis)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  preco text := coalesce(nullif((select valor from config where chave = 'mensalidade_valor'), ''), '100');
  nome text := left(trim(coalesce(e.full_name, '')), 60);
  d int := case when e.assinatura_ate is null then null else dia_maputo(e.assinatura_ate) - hoje_maputo() end;
  acabou boolean := e.assinatura_ate is null or e.assinatura_ate <= now();
  data text := to_char(e.assinatura_ate at time zone 'Africa/Maputo', 'DD/MM/YYYY');
  link text := link_pagamento(e.id);
  en boolean := e.idioma = 'en';
begin
  if en then
    return 'Hello' || case when nome <> '' then ' ' || nome else '' end || '! 👋' || chr(10) || chr(10) ||
      case when acabou then 'Your Feira Comercial monthly plan has ended' || case when data is not null then ' (' || data || ')' else '' end || '.'
           when d = 0 then 'Your Feira Comercial monthly plan ends today.'
           when d = 1 then 'Your Feira Comercial monthly plan ends tomorrow (' || data || ').'
           else 'Your Feira Comercial monthly plan ends on ' || data || '.' end ||
      ' To keep posting, running ads and Lives, pay ' || preco || ' MT by ' || meios_pagamento_texto(true) || '.' || chr(10) || chr(10) ||
      '👉 Your payment page (no password needed): ' || link || chr(10) || chr(10) ||
      'If you have already paid, reply to this message and we will confirm it. Thank you! 💛' || chr(10) || 'Feira Comercial Team';
  end if;
  return 'Olá' || case when nome <> '' then ' ' || nome else '' end || '! 👋' || chr(10) || chr(10) ||
    case when acabou then 'A sua mensalidade da Feira Comercial terminou' || case when data is not null then ' (' || data || ')' else '' end || '.'
         when d = 0 then 'A sua mensalidade da Feira Comercial termina hoje.'
         when d = 1 then 'A sua mensalidade da Feira Comercial termina amanhã (' || data || ').'
         else 'A sua mensalidade da Feira Comercial termina a ' || data || '.' end ||
    ' Para continuar a publicar, fazer anúncios e Lives, pague ' || preco || ' MT por ' || meios_pagamento_texto(false) || '.' || chr(10) || chr(10) ||
    '👉 A sua página de pagamento (não precisa de palavra-passe): ' || link || chr(10) || chr(10) ||
    'Se já pagou, responda a esta mensagem e confirmamos. Obrigado! 💛' || chr(10) || 'Equipa Feira Comercial';
end $$;

revoke all on function public.texto_lembrete_mensalidade(perfis) from public, anon, authenticated;

-- ── texto para o chat DENTRO da app: sem links nem botões (regra da Google Play) ──
create or replace function public.texto_lembrete_app(e perfis)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  nome text := left(trim(coalesce(e.full_name, '')), 60);
  d int := case when e.assinatura_ate is null then null else dia_maputo(e.assinatura_ate) - hoje_maputo() end;
  acabou boolean := e.assinatura_ate is null or e.assinatura_ate <= now();
  data text := to_char(e.assinatura_ate at time zone 'Africa/Maputo', 'DD/MM/YYYY');
begin
  if e.idioma = 'en' then
    return 'Hello' || case when nome <> '' then ' ' || nome else '' end || '! 👋' || chr(10) || chr(10) ||
      case when acabou then 'Your Feira Comercial monthly plan has ended.' when d = 0 then 'Your monthly plan ends today.'
           when d = 1 then 'Your monthly plan ends tomorrow (' || data || ').' else 'Your monthly plan ends on ' || data || '.' end ||
      ' You can renew it on our website, feira-comercial.com (Menu → Monthly plan).' || chr(10) || chr(10) ||
      'If you have already paid, reply to this message and we will confirm it. 💛' || chr(10) || 'Feira Comercial Team';
  end if;
  return 'Olá' || case when nome <> '' then ' ' || nome else '' end || '! 👋' || chr(10) || chr(10) ||
    case when acabou then 'A sua mensalidade da Feira Comercial terminou.' when d = 0 then 'A sua mensalidade termina hoje.'
         when d = 1 then 'A sua mensalidade termina amanhã (' || data || ').' else 'A sua mensalidade termina a ' || data || '.' end ||
    ' Pode renová-la no nosso site, feira-comercial.com (Menu → Mensalidade).' || chr(10) || chr(10) ||
    'Se já pagou, responda a esta mensagem e confirmamos. 💛' || chr(10) || 'Equipa Feira Comercial';
end $$;
revoke all on function public.texto_lembrete_app(perfis) from public, anon, authenticated;

-- "Lembrar todas" no painel: mensagem no chat sem link, marcada como aviso de mensalidade
create or replace function public.admin_lembrar_mensalidades(p_estado text default 'em_atraso')
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not sou_admin() then raise exception 'só o administrador'; end if;
  if p_estado not in ('em_atraso', 'a_terminar') then raise exception 'Estado inválido.' using errcode = 'P0001'; end if;
  with alvo as (
    select e.* from perfis e
    where e.type = 'empresa' and coalesce(e.role, 'user') not in ('admin', 'equipa') and not coalesce(e.bloqueado, false)
      and not exists (select 1 from pagamentos p where p.empresa_id = e.id and p.estado = 'pendente')
      and case when p_estado = 'em_atraso' then e.assinatura_ate is null or e.assinatura_ate <= now()
               else e.assinatura_ate > now() and dia_maputo(e.assinatura_ate) - hoje_maputo() <= 5 end
      and not exists (select 1 from cobrancas_registo r where r.empresa_id = e.id and r.nota like 'Lembrete enviado%' and r.criado > now() - interval '3 days')
  ), env as (
    insert into messages (sender_id, receiver_id, content, aviso)
    select 'a73d8f73-5b2c-4f03-9deb-17aa890287dd', p.id, texto_lembrete_app(p), 'mensalidade'
    from alvo a join perfis p on p.id = a.id
    returning receiver_id
  )
  insert into cobrancas_registo (empresa_id, por, nota)
  select receiver_id, auth.uid(), 'Lembrete enviado pela Equipa (mensagem automática)' from env;
  get diagnostics n = row_count;
  return n;
end $$;

-- o texto do WhatsApp do painel passa a criar o link pessoal: a função deixa de ser "só leitura"
alter function public.admin_texto_lembrete(uuid) volatile;
