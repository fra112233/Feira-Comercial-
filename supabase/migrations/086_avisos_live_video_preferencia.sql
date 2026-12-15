-- 086: avisos de Lives e de vídeos novos respeitam a escolha "Avisos de lojas" do sino
--      ("Nenhum aviso de lojas. Mensagens e comentários continuam.").
-- Antes, uma Live avisava TODAS as pessoas da Feira, sem limite: com muitas lojas a fazer Lives,
-- cada pessoa receberia dezenas de notificações por dia (spam; Apple 4.5.4).
-- Agora: os seguidores da loja recebem sempre (exceto "Nenhum"); quem não segue a loja só recebe
-- com "Todos" e, no máximo, 2 avisos de Lives por dia.

create or replace function public.notificar_seguidores(p_autor uuid, p_tipo text, p_post bigint default null::bigint,
  p_video bigint default null::bigint, p_live uuid default null::uuid, p_texto text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare s record;
begin
  for s in select f.follower_id from followers f join perfis p on p.id = f.follower_id
            where f.following_id = p_autor and coalesce(p.avisos_lojas, 'todos') <> 'nenhum' loop
    perform criar_notificacao(s.follower_id, p_autor, p_tipo, p_post, p_video, p_live, p_texto);
  end loop;
end $function$;

create or replace function public.notif_live()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.estado is distinct from 'ao_vivo' then return null; end if;
  insert into notificacoes (user_id, autor_id, tipo, live_id, texto)
  select p.id, new.user_id, 'live', new.id, left(nullif(trim(new.titulo), ''), 140)
    from perfis p
   where p.id <> new.user_id
     and not coalesce(p.bloqueado, false)
     and coalesce(p.avisos_lojas, 'todos') <> 'nenhum'
     and not exists (select 1 from bloqueios b where b.blocker_id = p.id and b.blocked_id = new.user_id)
     and (
       exists (select 1 from followers f where f.follower_id = p.id and f.following_id = new.user_id)
       or (coalesce(p.avisos_lojas, 'todos') = 'todos'
           and (select count(*) from notificacoes n
                 where n.user_id = p.id and n.tipo = 'live' and n.criado > now() - interval '24 hours') < 2)
     );
  return null;
exception when others then
  return null;   -- um aviso que falha nunca impede a live de começar
end $function$;
