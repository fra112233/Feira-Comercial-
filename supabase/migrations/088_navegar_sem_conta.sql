-- 088: ver a Feira sem conta — lista de lojas e publicação partilhada (para quem chega por um link do WhatsApp).
-- Só empresas com perfil público e não suspensas; nunca contactos, e-mail ou dados de pessoas singulares.

-- lista de lojas: pesquisa por nome/setor/cidade e província; verificadas e mais seguidas primeiro
create or replace function public.lojas_publicas(p_q text default null, p_provincia text default null,
                                                 p_limite integer default 24, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  with base as (
    select p.id, p.full_name, p.avatar_url, p.sector, p.city, p.province, p.verificada_em, p.created_at,
           (select count(*) from followers f where f.following_id = p.id) seguidores,
           (select count(*) from produtos x where x.user_id = p.id and x.disponivel) produtos,
           (select max(x.created_at) from posts x where x.user_id = p.id and not x.oculto) ultima
      from perfis p
     where p.type = 'empresa'
       and coalesce(p.bloqueado, false) = false
       and coalesce(p.visibility, 'publico') = 'publico'
       and coalesce(p.role, '') not in ('admin', 'equipa')
       and (nullif(btrim(p_provincia), '') is null or p.province = p_provincia)
       and (nullif(btrim(p_q), '') is null
            or normalizar_texto(coalesce(p.full_name, '') || ' ' || coalesce(p.sector, '') || ' ' || coalesce(p.city, ''))
               like '%' || normalizar_texto(left(btrim(p_q), 60)) || '%')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'nome', full_name, 'logo', avatar_url, 'setor', sector, 'cidade', city, 'provincia', province,
           'verificada', verificada_em is not null, 'seguidores', seguidores, 'produtos', produtos)
         order by (verificada_em is not null) desc, seguidores desc, ultima desc nulls last, created_at desc), '[]'::jsonb)
    from (select * from base
           order by (verificada_em is not null) desc, seguidores desc, ultima desc nulls last, created_at desc
           limit least(greatest(coalesce(p_limite, 24), 1), 48) offset greatest(coalesce(p_offset, 0), 0)) t;
$$;

-- uma publicação de uma loja (para o link partilhado www.feira-comercial.com/p/<id>)
create or replace function public.publicacao_publica(pid bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', x.id, 'texto', left(x.content, 1000), 'criado', x.created_at,
    'media', coalesce((select jsonb_agg(jsonb_build_object('url', m->>'url', 'tipo', coalesce(m->>'type', 'image')))
                         from jsonb_array_elements(case when jsonb_typeof(x.media) = 'array' then x.media else '[]'::jsonb end) m
                        where (m->>'url') like 'https://%'),
                      case when x.image_url like 'https://%' then jsonb_build_array(jsonb_build_object('url', x.image_url, 'tipo', 'image')) else '[]'::jsonb end),
    'oferta', case when x.oferta_ate > now() then jsonb_build_object('preco', x.oferta_preco, 'antes', x.oferta_preco_antigo, 'ate', x.oferta_ate) end,
    'empresa', jsonb_build_object('id', p.id, 'nome', p.full_name, 'logo', p.avatar_url, 'verificada', p.verificada_em is not null))
  from posts x join perfis p on p.id = x.user_id
  where x.id = pid
    and not coalesce(x.oculto, false)
    and coalesce(x.privacidade, 'publico') = 'publico'
    and p.type = 'empresa'
    and coalesce(p.bloqueado, false) = false
    and coalesce(p.visibility, 'publico') = 'publico';
$$;

revoke all on function public.lojas_publicas(text, text, integer, integer) from public;
revoke all on function public.publicacao_publica(bigint) from public;
grant execute on function public.lojas_publicas(text, text, integer, integer) to anon, authenticated;
grant execute on function public.publicacao_publica(bigint) to anon, authenticated;
