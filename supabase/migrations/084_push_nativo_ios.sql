-- 084: notificações nativas da app iPhone (Apple Push Notification service).
-- No iPhone, dentro da app, as notificações "web" não funcionam: a app regista o aparelho na Apple
-- e guarda aqui o código do aparelho (token). A função "push" envia para os dois tipos.

create table if not exists public.push_nativos (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  token       text not null unique,
  plataforma  text not null default 'ios' check (plataforma in ('ios', 'android')),
  criado      timestamptz not null default now()
);
create index if not exists push_nativos_user_idx on public.push_nativos(user_id);
alter table public.push_nativos enable row level security;
revoke all on public.push_nativos from anon, authenticated;
-- sem políticas: só as funções abaixo (e o servidor) mexem nesta tabela

-- guardar o aparelho desta conta (se o aparelho era de outra conta, passa a ser desta)
create or replace function public.guardar_push_nativo(p_token text, p_plataforma text default 'ios')
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sem sessão'; end if;
  if p_token is null or p_token !~ '^[0-9a-fA-F]{32,200}$' then raise exception 'código do aparelho inválido'; end if;
  if p_plataforma not in ('ios', 'android') then raise exception 'plataforma inválida'; end if;
  insert into push_nativos (user_id, token, plataforma)
  values (auth.uid(), lower(p_token), p_plataforma)
  on conflict (token) do update set user_id = excluded.user_id, plataforma = excluded.plataforma, criado = now();
end $$;

-- ao sair da conta: este aparelho deixa de receber avisos desta conta
create or replace function public.apagar_push_nativo(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from push_nativos where token = lower(p_token) and user_id = auth.uid();
$$;

revoke all on function public.guardar_push_nativo(text, text) from public, anon;
revoke all on function public.apagar_push_nativo(text) from public, anon;
grant execute on function public.guardar_push_nativo(text, text) to authenticated;
grant execute on function public.apagar_push_nativo(text) to authenticated;

-- a pessoa tem algum aparelho para avisar (navegador ou app)?
create or replace function public.tem_push(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from push_subscricoes where user_id = p_user)
      or exists (select 1 from push_nativos where user_id = p_user);
$$;
revoke all on function public.tem_push(uuid) from public, anon, authenticated;

-- os dois gatilhos de aviso passam a contar também com os aparelhos da app
create or replace function public.notificar_mensagem()
returns trigger language plpgsql security definer set search_path = public as $function$
declare tok text;
begin
  if coalesce(new.deleted, false) then return new; end if;
  if not tem_push(new.receiver_id) then return new; end if;
  select token into tok from push_segredo where id = 1;
  if tok is null then return new; end if;
  perform net.http_post(
    url := 'https://bljnkwrhqnpawclybqrw.supabase.co/functions/v1/push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJsam5rd3JocW5wYXdjbHlicXJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3Njg1OTMsImV4cCI6MjA5MTM0NDU5M30.CX2UVsuUllQuqDWDfTop2Bb3f8IM9OzdGM3jUKToO78',
      'x-push-token', tok),
    body := jsonb_build_object('mensagem', new.id),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  return new;   -- um aviso que falha nunca impede a mensagem de ser enviada
end $function$;

create or replace function public.push_notificacao()
returns trigger language plpgsql security definer set search_path = public as $function$
declare tok text;
begin
  if new.tipo = 'gosto_retirado' then return null; end if;
  if not tem_push(new.user_id) then return null; end if;
  select token into tok from push_segredo where id = 1;
  if tok is null then return null; end if;
  perform net.http_post(
    url := 'https://bljnkwrhqnpawclybqrw.supabase.co/functions/v1/push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJsam5rd3JocW5wYXdjbHlicXJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3Njg1OTMsImV4cCI6MjA5MTM0NDU5M30.CX2UVsuUllQuqDWDfTop2Bb3f8IM9OzdGM3jUKToO78',
      'x-push-token', tok),
    body := jsonb_build_object('notificacao', new.id),
    timeout_milliseconds := 10000
  );
  return null;
exception when others then
  return null;
end $function$;
