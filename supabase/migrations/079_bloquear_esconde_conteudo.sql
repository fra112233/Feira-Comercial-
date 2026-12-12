-- 079 — Bloquear passa a valer em toda a app (requisito da App Store e da Google Play)
--
-- Antes, bloquear só impedia mensagens. Agora, quem bloqueia deixa de ver as publicações,
-- comentários, vídeos, comentários de vídeos, stories e Lives da conta bloqueada,
-- e a conta bloqueada deixa de poder comentar nas publicações e vídeos de quem a bloqueou.
-- As funções da Equipa (security definer) não são afetadas.

-- verdadeiro se EU bloqueei esta conta (usa o índice bloqueios_pkey)
create or replace function public.bloqueei(p_uid uuid)
returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from public.bloqueios b where b.blocker_id = (select auth.uid()) and b.blocked_id = p_uid);
$$;

-- verdadeiro se esta conta ME bloqueou
create or replace function public.bloqueou_me(p_uid uuid)
returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from public.bloqueios b where b.blocker_id = p_uid and b.blocked_id = (select auth.uid()));
$$;

revoke all on function public.bloqueei(uuid) from public, anon;
revoke all on function public.bloqueou_me(uuid) from public, anon;
grant execute on function public.bloqueei(uuid) to authenticated;
grant execute on function public.bloqueou_me(uuid) to authenticated;

-- ── ver: esconder o conteúdo de quem eu bloqueei ──
alter policy posts_ver on public.posts
  using (((not oculto) or (user_id = (select auth.uid())) or (select sou_suporte())) and not bloqueei(user_id));

alter policy comments_ver on public.comments
  using (((not oculto) or (user_id = (select auth.uid())) or (select sou_suporte())) and not bloqueei(user_id));

alter policy videos_ver on public.videos
  using (((not oculto) or (user_id = (select auth.uid())) or (select sou_suporte())) and not bloqueei(user_id));

alter policy vcom_ver on public.video_comments
  using (((not oculto) or (user_id = (select auth.uid())) or (select sou_suporte())) and not bloqueei(user_id));

alter policy stories_ver on public.stories
  using (not bloqueei(user_id));

alter policy lives_ver on public.lives
  using (not bloqueei(user_id));

-- ── comentar: quem foi bloqueado não comenta no conteúdo de quem o bloqueou ──
alter policy comments_criar on public.comments
  with check ((user_id = (select auth.uid()))
    and not exists (select 1 from public.posts p where p.id = comments.post_id and bloqueou_me(p.user_id)));

alter policy vcom_comentar on public.video_comments
  with check ((user_id = (select auth.uid()))
    and not exists (select 1 from public.videos v where v.id = video_comments.video_id and bloqueou_me(v.user_id)));
