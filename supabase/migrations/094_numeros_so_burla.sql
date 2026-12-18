-- Suspender uma conta já não proíbe sempre os números dela.
-- Só quando a Equipa o pede (burla, golpes, pedidos de códigos): uma suspensão por insultos
-- não deve pôr um aviso vermelho de burla no número da pessoa.
drop function if exists public.admin_suspender(uuid, boolean, text);

create or replace function public.admin_suspender(p_uid uuid, p_suspender boolean, p_motivo text default null, p_proibir_numeros boolean default false)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not sou_admin() then raise exception 'só o administrador'; end if;
  if p_uid = auth.uid() then raise exception 'não pode suspender a própria conta'; end if;
  update perfis set bloqueado = p_suspender,
         bloqueio_motivo = case when p_suspender then left(nullif(trim(p_motivo), ''), 300) else null end,
         revisto_em = case when p_suspender then revisto_em else now() end
  where id = p_uid;
  if p_suspender then
    if p_proibir_numeros then
      perform proibir_numeros_de(p_uid, coalesce(nullif(trim(p_motivo), ''), 'Conta suspensa'));
    end if;
  else
    delete from numeros_proibidos where conta = p_uid;
  end if;
end $function$;

revoke all on function public.admin_suspender(uuid, boolean, text, boolean) from public, anon;
grant execute on function public.admin_suspender(uuid, boolean, text, boolean) to authenticated;
