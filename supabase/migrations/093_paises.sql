-- 093: país em cada perfil (a Feira Comercial passa a aceitar pessoas e empresas de qualquer país).
-- "country" = código ISO de 2 letras (MZ, PT, ZA, ...). As contas que já existem ficam em Moçambique.
-- "province" continua a ser a província (Moçambique) ou a região/estado (outros países).
alter table public.perfis add column if not exists country text not null default 'MZ';
do $$ begin
  alter table public.perfis add constraint perfis_country_check check (country ~ '^[A-Z]{2}$');
exception when duplicate_object then null; end $$;
grant select (country), insert (country), update (country) on public.perfis to authenticated;
create index if not exists perfis_pais_regiao on public.perfis (country, province);

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  tipo text := case when m->>'type' = 'empresa' then 'empresa' else 'singular' end;
  quem uuid := null;
begin
  if coalesce(m->>'convidado_por', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select id into quem from public.perfis where id = (m->>'convidado_por')::uuid and id <> new.id;
  end if;
  insert into public.perfis (
    id, username, full_name, email, type,
    phone, whatsapp, gender, morada, city, province, country,
    sector, nuit, bio, website, latitude, longitude, opening_hours, convidado_por
  )
  values (
    new.id,
    split_part(new.email, '@', 1) || '_' || substr(new.id::text, 1, 6),
    coalesce(nullif(m->>'full_name', ''), split_part(new.email, '@', 1)),
    new.email,
    tipo,
    nullif(m->>'phone', ''),
    nullif(m->>'whatsapp', ''),
    nullif(m->>'gender', ''),
    nullif(m->>'morada', ''),
    nullif(m->>'city', ''),
    nullif(m->>'province', ''),
    case when upper(m->>'country') ~ '^[A-Z]{2}$' then upper(m->>'country') else 'MZ' end,
    nullif(m->>'sector', ''),
    nullif(m->>'nuit', ''),
    nullif(m->>'bio', ''),
    nullif(m->>'website', ''),
    nullif(m->>'latitude', '')::double precision,
    nullif(m->>'longitude', '')::double precision,
    case when jsonb_typeof(m->'opening_hours') = 'object' then m->'opening_hours' end,
    quem
  )
  on conflict (id) do nothing;
  if quem is not null then
    perform public.criar_notificacao(quem, new.id, 'convite_aceite');
  end if;
  return new;
end;
$function$;

drop function if exists public.descobrir_perfis(text, text, text, text, int, int);
CREATE OR REPLACE FUNCTION public.descobrir_perfis(p_termo text DEFAULT NULL::text, p_provincia text DEFAULT NULL::text, p_setor text DEFAULT NULL::text, p_tipo text DEFAULT NULL::text, p_desde integer DEFAULT 0, p_limite integer DEFAULT 30, p_pais text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, full_name text, username text, type text, sector text, bio text, city text, province text, country text, avatar_url text, created_at timestamp with time zone, seguidores bigint, verificada boolean, amigos_comum bigint, amigo_nome text, mesma_cidade boolean, segue_me boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with eu as (
    select p.id, fc_sem_acentos(p.city) as cidade, p.province, p.country from perfis p where p.id = (select auth.uid())
  ),
  termo as (
    select nullif(fc_sem_acentos(btrim(regexp_replace(coalesce(p_termo, ''), '^\s*@', ''))), '') as t
  ),
  base as (
    select p.*,
           (select count(*) from followers f where f.following_id = p.id) as n_seg,
           (select count(*) from followers a join followers b on b.follower_id = a.following_id
              where a.follower_id = eu.id and b.following_id = p.id) as n_comum,
           exists (select 1 from followers f where f.follower_id = p.id and f.following_id = eu.id) as me_segue,
           exists (select 1 from followers f where f.follower_id = eu.id and f.following_id = p.id) as sigo,
           (eu.cidade <> '' and fc_sem_acentos(p.city) = eu.cidade and p.country = eu.country) as cidade_igual,
           (p.country = eu.country) as pais_igual,
           (p.province is not null and p.province = eu.province and p.country = eu.country) as prov_igual,
           (p.verificada_em is not null) as coroa
      from perfis p, eu, termo
     where p.id <> eu.id
       and coalesce(p.visibility, 'publico') = 'publico'
       and coalesce(p.bloqueado, false) = false
       and not exists (select 1 from bloqueios b
                        where (b.blocker_id = eu.id and b.blocked_id = p.id)
                           or (b.blocker_id = p.id and b.blocked_id = eu.id))
       and (nullif(p_pais, '') is null or p.country = upper(p_pais))
       and (nullif(p_provincia, '') is null or p.province = p_provincia)
       and (nullif(p_setor, '') is null or p.sector = p_setor)
       and (nullif(p_tipo, '') is null or p.type = p_tipo)
       and (termo.t is null
            or strpos(fc_sem_acentos(p.full_name), termo.t) > 0
            or strpos(lower(coalesce(p.username, '')), termo.t) > 0
            or strpos(fc_sem_acentos(p.sector), termo.t) > 0
            or strpos(fc_sem_acentos(p.city), termo.t) > 0
            or strpos(fc_sem_acentos(p.province), termo.t) > 0
            or lower(p.country) = termo.t)
  )
  select b.id, b.full_name, b.username, b.type, b.sector, b.bio, b.city, b.province, b.country, b.avatar_url, b.created_at,
         b.n_seg, b.coroa, b.n_comum,
         (select a2.full_name from followers a join followers x on x.follower_id = a.following_id
            join perfis a2 on a2.id = a.following_id
           where a.follower_id = (select id from eu) and x.following_id = b.id
           order by (select count(*) from followers z where z.following_id = a2.id) desc, a2.id
           limit 1),
         b.cidade_igual, b.me_segue
    from base b, termo
   -- sem pesquisa são sugestões: quem já sigo não aparece
   where termo.t is not null or not b.sigo
   order by
     -- na pesquisa: primeiro os nomes que começam pelo que se escreveu
     case when termo.t is not null then
       (left(fc_sem_acentos(b.full_name), length(termo.t)) = termo.t
         or left(lower(coalesce(b.username, '')), length(termo.t)) = termo.t)::int
     else 0 end desc,
     -- sugestões: amigos em comum, mesmo país/cidade/província, coroa, quem me segue, mais seguidos
     (least(b.n_comum, 5) * 3 + b.cidade_igual::int * 4 + b.prov_igual::int * 2 + b.pais_igual::int * 3 + b.coroa::int * 3
       + (b.me_segue and not b.sigo)::int * 5 + least(b.n_seg, 50) / 10) desc,
     b.n_seg desc,
     b.created_at desc nulls last,
     b.id
   offset greatest(coalesce(p_desde, 0), 0)
   limit greatest(1, least(coalesce(p_limite, 30), 60));
$function$;
revoke all on function public.descobrir_perfis(text, text, text, text, int, int, text) from public, anon;
grant execute on function public.descobrir_perfis(text, text, text, text, int, int, text) to authenticated;

drop function if exists public.lojas_publicas(text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.lojas_publicas(p_q text DEFAULT NULL::text, p_provincia text DEFAULT NULL::text, p_limite integer DEFAULT 24, p_offset integer DEFAULT 0, p_pais text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with base as (
    select p.id, p.full_name, p.avatar_url, p.sector, p.city, p.province, p.country, p.verificada_em, p.created_at,
           (select count(*) from followers f where f.following_id = p.id) seguidores,
           (select count(*) from produtos x where x.user_id = p.id and x.disponivel) produtos,
           (select max(x.created_at) from posts x where x.user_id = p.id and not x.oculto) ultima
      from perfis p
     where p.type = 'empresa'
       and coalesce(p.bloqueado, false) = false
       and coalesce(p.visibility, 'publico') = 'publico'
       and coalesce(p.role, '') not in ('admin', 'equipa')
       and (nullif(btrim(p_pais), '') is null or p.country = upper(btrim(p_pais)))
       and (nullif(btrim(p_provincia), '') is null or p.province = p_provincia)
       and (nullif(btrim(p_q), '') is null
            or normalizar_texto(coalesce(p.full_name, '') || ' ' || coalesce(p.sector, '') || ' ' || coalesce(p.city, ''))
               like '%' || normalizar_texto(left(btrim(p_q), 60)) || '%')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'nome', full_name, 'logo', avatar_url, 'setor', sector, 'cidade', city, 'provincia', province, 'pais', country,
           'verificada', verificada_em is not null, 'seguidores', seguidores, 'produtos', produtos)
         order by (verificada_em is not null) desc, seguidores desc, ultima desc nulls last, created_at desc), '[]'::jsonb)
    from (select * from base
           order by (verificada_em is not null) desc, seguidores desc, ultima desc nulls last, created_at desc
           limit least(greatest(coalesce(p_limite, 24), 1), 48) offset greatest(coalesce(p_offset, 0), 0)) t;
$function$;
revoke all on function public.lojas_publicas(text, text, integer, integer, text) from public;
grant execute on function public.lojas_publicas(text, text, integer, integer, text) to anon, authenticated;

drop function if exists public.procurar_produtos(text, text, numeric, numeric, text, integer, integer);
CREATE OR REPLACE FUNCTION public.procurar_produtos(p_q text DEFAULT ''::text, p_provincia text DEFAULT ''::text, p_min numeric DEFAULT NULL::numeric, p_max numeric DEFAULT NULL::numeric, p_ordem text DEFAULT 'relevancia'::text, p_limite integer DEFAULT 30, p_offset integer DEFAULT 0, p_pais text DEFAULT ''::text)
 RETURNS TABLE(id bigint, nome text, descricao text, preco numeric, foto_url text, empresa_id uuid, empresa text, logo text, cidade text, provincia text, pais text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare q text := translate(lower(btrim(coalesce(p_q, ''))), 'áàâãéêíóôõúç', 'aaaaeeiooouc');
begin
  if auth.uid() is null then raise exception 'sem sessão'; end if;
  return query
  select x.id, x.nome, left(x.descricao, 200), x.preco, x.foto_url, e.id, e.full_name, e.avatar_url, e.city, e.province, e.country
  from produtos x join perfis e on e.id = x.user_id
  where x.disponivel
    and e.type = 'empresa' and coalesce(e.bloqueado, false) = false
    and (q = '' or translate(lower(x.nome || ' ' || coalesce(x.descricao, '') || ' ' || coalesce(e.full_name, '') || ' ' || coalesce(e.sector, '')),
                             'áàâãéêíóôõúç', 'aaaaeeiooouc') like '%' || q || '%')
    and (coalesce(p_pais, '') = '' or e.country = upper(p_pais))
    and (coalesce(p_provincia, '') = '' or e.province = p_provincia)
    and (p_min is null or x.preco >= p_min)
    and (p_max is null or x.preco <= p_max)
  order by
    case when p_ordem = 'preco_asc' then x.preco end asc nulls last,
    case when p_ordem = 'preco_desc' then x.preco end desc nulls last,
    case when p_ordem = 'relevancia' and q <> '' then (translate(lower(x.nome), 'áàâãéêíóôõúç', 'aaaaeeiooouc') like q || '%') end desc,
    x.criado desc
  limit greatest(1, least(coalesce(p_limite, 30), 60)) offset greatest(0, coalesce(p_offset, 0));
end $function$;
revoke all on function public.procurar_produtos(text, text, numeric, numeric, text, integer, integer, text) from public, anon;
grant execute on function public.procurar_produtos(text, text, numeric, numeric, text, integer, integer, text) to authenticated;

CREATE OR REPLACE FUNCTION public.perfil_completo(pid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.perfis; r jsonb;
begin
  if auth.uid() is null then return null; end if;
  select * into p from public.perfis where id = pid;
  if not found then return null; end if;
  if p.id = auth.uid() or public.sou_admin() then return to_jsonb(p); end if;

  r := jsonb_build_object(
    'id', p.id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url,
    'type', p.type, 'sector', p.sector, 'bio', p.bio, 'visibility', p.visibility,
    'created_at', p.created_at, 'gender', p.gender, 'city', p.city, 'province', p.province, 'country', p.country,
    'website', p.website, 'facebook', p.facebook, 'instagram', p.instagram,
    'opening_hours', p.opening_hours, 'bloqueado', coalesce(p.bloqueado, false));
  if p.type = 'empresa' then
    r := r || jsonb_build_object('phone', p.phone, 'whatsapp', p.whatsapp, 'email', p.email,
      'morada', p.morada, 'latitude', p.latitude, 'longitude', p.longitude);
  end if;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.montra_publica(pid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', p.id, 'nome', p.full_name, 'logo', p.avatar_url, 'setor', p.sector, 'bio', left(p.bio, 600),
    'cidade', p.city, 'provincia', p.province, 'pais', p.country, 'horario', p.opening_hours, 'desde', p.created_at,
    'oficial', p.role in ('admin', 'equipa'), 'verificada', p.verificada_em,
    'seguidores', (select count(*) from followers f where f.following_id = p.id),
    'avaliacao', (select jsonb_build_object('media', round(avg(estrelas)::numeric, 1), 'total', count(*))
                    from avaliacoes a where a.empresa_id = p.id),
    'produtos', coalesce((select jsonb_agg(jsonb_build_object('nome', x.nome, 'descricao', left(x.descricao, 200),
                                   'preco', x.preco, 'foto', x.foto_url) order by x.ordem, x.criado desc)
                          from (select * from produtos where user_id = p.id and disponivel
                                 order by ordem, criado desc limit 24) x), '[]'::jsonb),
    'fotos', coalesce((select jsonb_agg(u) from (
                 select m->>'url' as u
                   from (select media, created_at from posts where user_id = p.id and not oculto order by created_at desc limit 30) po,
                        jsonb_array_elements(case when jsonb_typeof(po.media) = 'array' then po.media else '[]'::jsonb end) m
                  where coalesce(m->>'type', 'image') <> 'video' and (m->>'url') like 'https://%'
                  limit 12) f), '[]'::jsonb))
  from perfis p
  where p.id = pid
    and p.type = 'empresa'
    and coalesce(p.bloqueado, false) = false
    and coalesce(p.visibility, 'publico') = 'publico';
$function$;

CREATE OR REPLACE FUNCTION public.sugestoes_seguir(p_limite integer DEFAULT 6)
 RETURNS TABLE(id uuid, full_name text, avatar_url text, city text, province text, sector text, seguidores bigint, oficial boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with eu as (select id, province, country from perfis where id = auth.uid())
  select p.id, p.full_name, p.avatar_url, p.city, p.province, p.sector,
         (select count(*) from followers f where f.following_id = p.id) as seguidores,
         p.role in ('admin', 'equipa') as oficial
  from perfis p, eu
  where p.id <> eu.id
    and (p.type = 'empresa' or p.role = 'equipa')
    and coalesce(p.bloqueado, false) = false
    and coalesce(p.visibility, 'publico') = 'publico'
    and not exists (select 1 from followers f where f.follower_id = eu.id and f.following_id = p.id)
    and not exists (select 1 from bloqueios b where (b.blocker_id = eu.id and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = eu.id))
  order by (p.role = 'equipa') desc,
           (p.country = eu.country) desc,
           (p.province is not distinct from eu.province) desc,
           seguidores desc,
           (select max(created_at) from posts x where x.user_id = p.id) desc nulls last
  limit greatest(1, least(coalesce(p_limite, 6), 12));
$function$;

-- países (e regiões de cada país) com contas públicas: enche os filtros "País" e "Província / Região"
-- p_empresas = true: só lojas e empresas (páginas Produtos e Lojas)
create or replace function public.locais_perfis(p_empresas boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('pais', c.country, 'n', c.n, 'regioes', c.regioes) order by c.n desc, c.country), '[]'::jsonb)
  from (select p.country, count(*) n,
               coalesce(jsonb_agg(distinct btrim(p.province)) filter (where nullif(btrim(p.province), '') is not null), '[]'::jsonb) regioes
          from perfis p
         where coalesce(p.bloqueado, false) = false
           and coalesce(p.visibility, 'publico') = 'publico'
           and (not coalesce(p_empresas, false) or (p.type = 'empresa' and coalesce(p.role, '') not in ('admin', 'equipa')))
         group by p.country) c;
$$;
revoke all on function public.locais_perfis(boolean) from public;
grant execute on function public.locais_perfis(boolean) to anon, authenticated;
