-- 092: "Apagar a minha conta" confirmava a palavra-passe com um início de sessão no servidor,
-- que o captcha (Cloudflare Turnstile) passou a recusar: ninguém conseguia apagar a conta.
-- Agora a palavra-passe confere-se aqui, diretamente (bcrypt), só a pedido da função apagar-conta
-- (service_role), com no máximo 5 tentativas erradas por hora por conta.
create table if not exists public.tentativas_senha (
  user_id uuid not null,
  quando  timestamptz not null default now()
);
create index if not exists tentativas_senha_user on public.tentativas_senha (user_id, quando);
alter table public.tentativas_senha enable row level security;
revoke all on public.tentativas_senha from anon, authenticated;

create or replace function public.senha_certa(p_uid uuid, p_senha text)
returns text language plpgsql security definer set search_path = '' as $$
declare h text; erradas int;
begin
  select count(*) into erradas from public.tentativas_senha where user_id = p_uid and quando > now() - interval '1 hour';
  if erradas >= 5 then return 'bloqueado'; end if;
  select encrypted_password into h from auth.users where id = p_uid;
  if h is not null and p_senha is not null and h = extensions.crypt(p_senha, h) then
    delete from public.tentativas_senha where user_id = p_uid;
    return 'ok';
  end if;
  insert into public.tentativas_senha (user_id) values (p_uid);
  delete from public.tentativas_senha where quando < now() - interval '1 day';
  return 'errada';
end $$;
revoke all on function public.senha_certa(uuid, text) from public, anon, authenticated;
grant execute on function public.senha_certa(uuid, text) to service_role;
