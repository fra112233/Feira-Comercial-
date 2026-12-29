-- Notificações de ofertas no telemóvel só com autorização (App Store, regra 4.5.4).
--
-- push_ofertas: null = ainda não respondeu, true = quer, false = não quer.
-- Sem "true", os avisos promocionais (ofertas, resumo da semana e Lives de quem não segue)
-- continuam no sino do site e da app, mas não vão como notificação do telemóvel.
-- Mensagens, comentários, gostos e novidades de quem segue não mudam.
alter table public.perfis add column if not exists push_ofertas boolean;
comment on column public.perfis.push_ofertas is 'Autorizou receber ofertas como notificação do telemóvel (null = ainda não respondeu)';

create or replace function public.push_promocional(p_tipo text, p_user uuid, p_autor uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select p_tipo in ('oferta_loja', 'oferta_guardado', 'resumo_semanal')
      or (p_tipo = 'live' and not exists (select 1 from followers f where f.follower_id = p_user and f.following_id = p_autor));
$$;
revoke all on function public.push_promocional(text, uuid, uuid) from public, anon, authenticated;

-- o gatilho do sino passa a perguntar primeiro; o resto da função push_notificacao fica igual
do $mig$
declare d text := pg_get_functiondef('public.push_notificacao()'::regprocedure);
        marca text := 'if new.tipo = ''gosto_retirado'' then return null; end if;';
begin
  if position('push_promocional' in d) > 0 then return; end if;
  if position(marca in d) = 0 then raise exception 'push_notificacao mudou: rever a migração 099'; end if;
  execute replace(d, marca, marca || '
  if push_promocional(new.tipo, new.user_id, new.autor_id)
     and not coalesce((select p.push_ofertas from perfis p where p.id = new.user_id), false) then return null; end if;');
end $mig$;
